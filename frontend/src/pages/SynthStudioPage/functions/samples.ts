/** A sample zone is one original take. Multiple takes can share a pitch and velocity. */
export interface Zone {
  root: number;
  velocity: number;
  file: string;
}

export interface Recording extends Zone {
  buffer: AudioBuffer;
}

export function fileZone(file: string, fallback?: number): Zone {
  const name = file.replace(/\.wav$/i, "");
  const pitch = name.match(/(?:^|[ _.-])([a-g])([#b♯♭]?)(-1|[0-9])(?=$|[ _.-])/i);
  const semitones: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  let root = fallback;
  if (pitch) {
    const alteration = /[#♯]/.test(pitch[2]) ? 1 : /[b♭]/i.test(pitch[2]) ? -1 : 0;
    root = 12 * (Number(pitch[3]) + 1) + semitones[pitch[1].toUpperCase()] + alteration;
  } else {
    const midi = name.match(/(?:^|[ _.-])(?:midi)?(\d{1,3})(?=$|[ _.-])/i);
    if (midi) root = Number(midi[1]);
  }
  const layer = name.match(/(?:^|[ _.-])(?:v(\d{1,3})|(pp|mf|f))(?=$|[ _.-])/i);
  const labels: Record<string, number> = { pp: 38, mf: 78, f: 116 };
  const velocity = layer?.[1] ? Number(layer[1]) : labels[layer?.[2]?.toLowerCase() ?? ""] ?? 78;
  if (root === undefined || root < 0 || root > 127 || velocity < 1 || velocity > 127) {
    throw new Error(`Name each WAV with its root, e.g. Piano_C4_v78.wav. Check ${file}.`);
  }
  return { file, root, velocity };
}

export function takesFor<T extends Zone>(zones: readonly T[], midi: number, velocity: number): T[] {
  // A one-semitone difference matters more than any difference in velocity.
  const score = (zone: Zone) => Math.abs(zone.root - midi) * 128 + Math.abs(zone.velocity - velocity);
  const best = zones.reduce<T | null>((a, b) => !a || score(b) < score(a) ? b : a, null);
  return best ? zones.filter(z => z.root === best.root && z.velocity === best.velocity) : [];
}

function checkWav(bytes: ArrayBuffer, name: string) {
  const data = new DataView(bytes);
  if (data.byteLength < 44 || data.getUint32(0) !== 0x52494646 || data.getUint32(8) !== 0x57415645) {
    throw new Error(`${name} is not a RIFF WAV file.`);
  }
  let bytesPerSecond = 0;
  for (let offset = 12; offset + 8 <= bytes.byteLength;) {
    const id = data.getUint32(offset);
    const size = data.getUint32(offset + 4, true);
    offset += 8;
    if (offset + size > bytes.byteLength) break;
    if (id === 0x666d7420 && size >= 16) {
      const format = data.getUint16(offset, true);
      const channels = data.getUint16(offset + 2, true);
      const rate = data.getUint32(offset + 4, true);
      const bits = data.getUint16(offset + 14, true);
      if (![1, 3, 65534].includes(format) || ![1, 2].includes(channels) || ![8, 16, 24, 32].includes(bits)
        || rate < 8000 || rate > 192000) break;
      bytesPerSecond = rate * channels * bits / 8;
    }
    if (id === 0x64617461 && size && bytesPerSecond && size <= 15 * bytesPerSecond) return;
    offset += size + (size % 2);
  }
  throw new Error(`Use mono or stereo PCM WAVs up to 15 seconds. Check ${name}.`);
}

export async function importWavs(files: File[]): Promise<Recording[]> {
  if (!files.length || files.length > 48 || files.reduce((sum, f) => sum + f.size, 0) > 96 * 1024 * 1024) {
    throw new Error("Select up to 48 WAV files, 96 MB total.");
  }
  const zones = files.map(f => fileZone(f.name, files.length === 1 ? 60 : undefined));
  const context = new OfflineAudioContext(2, 1, 44100);
  const result: Recording[] = [];
  let frames = 0;
  for (const [index, file] of files.entries()) {
    const bytes = await file.arrayBuffer();
    checkWav(bytes, file.name);
    const buffer = await context.decodeAudioData(bytes);
    frames += buffer.length * buffer.numberOfChannels;
    if (frames > 32 * 1024 * 1024 || buffer.duration > 15.01 || buffer.numberOfChannels > 2) {
      throw new Error("Choose a smaller set of short mono or stereo notes.");
    }
    let peak = 0;
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const data = buffer.getChannelData(c);
      for (const value of data) peak = Math.max(peak, Math.abs(value));
    }
    if (!Number.isFinite(peak) || peak < 1e-6) throw new Error(`${file.name} contains no usable audio.`);
    if (peak > 1) {
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        const data = buffer.getChannelData(c);
        for (let i = 0; i < data.length; i++) data[i] /= peak;
      }
    }
    result.push({ ...zones[index], buffer });
  }
  return result;
}

export async function loadUpright(signal: AbortSignal): Promise<Recording[]> {
  const base = import.meta.env.BASE_URL + "upright/";
  const get = async (file: string) => {
    const response = await fetch(base + encodeURIComponent(file), { signal });
    if (!response.ok) throw new Error("Missing piano recording");
    return response;
  };
  const zones: Zone[] = await (await get("bank.json")).json();
  if (!zones.length) throw new Error("Empty piano");
  const context = new OfflineAudioContext(2, 1, 32000);
  const result: Recording[] = [];
  // Bound concurrent network and decoder work on phones. Preserve round-robin order.
  for (let index = 0; index < zones.length; index += 6) {
    const batch = zones.slice(index, index + 6);
    result.push(...await Promise.all(batch.map(async zone => ({
      ...zone, buffer: await context.decodeAudioData(await (await get(zone.file)).arrayBuffer()),
    }))));
  }
  return result;
}

interface Playing {
  node: AudioBufferSourceNode;
  amp: GainNode;
  start: number;
  end: number;
  level: number;
}

export class SamplePlayer {
  private readonly held = new Map<string, Playing>();
  private readonly tails = new Set<Playing>();
  private readonly rounds = new Map<string, number>();

  constructor(private readonly context: AudioContext, private readonly bus: GainNode) {}

  noteOn(id: string, recordings: Recording[], midi: number, velocity: number) {
    const choices = takesFor(recordings, midi, velocity);
    if (!choices.length) return;
    const key = `${choices[0].root}/${choices[0].velocity}`;
    const round = this.rounds.get(key) ?? 0;
    const take = choices[round % choices.length];
    this.rounds.set(key, round + 1);
    this.noteOff(id, 0.018);
    if (this.held.size >= 16) this.noteOff(this.held.keys().next().value!, 0.04);
    const node = this.context.createBufferSource();
    node.buffer = take.buffer;
    const rate = 2 ** ((midi - take.root) / 12);
    node.playbackRate.value = rate;
    const amp = this.context.createGain();
    const start = this.context.currentTime;
    const duration = take.buffer.duration / rate;
    const end = start + duration;
    const level = 0.89 * (velocity / 127) ** 1.2;
    amp.gain.setValueAtTime(0, start);
    amp.gain.linearRampToValueAtTime(level, start + Math.min(0.002, duration / 4));
    amp.gain.setValueAtTime(level, end - Math.min(0.025, duration / 4));
    amp.gain.linearRampToValueAtTime(0, end);
    node.connect(amp).connect(this.bus);
    const voice = { node, amp, start, end, level };
    this.held.set(id, voice);
    node.onended = () => {
      if (this.held.get(id) === voice) this.held.delete(id);
      this.tails.delete(voice);
      node.disconnect();
      amp.disconnect();
    };
    node.start(start);
  }

  noteOff(id: string, seconds = 0.29) {
    const voice = this.held.get(id);
    if (!voice) return;
    this.held.delete(id);
    this.release(voice, seconds);
    this.tails.add(voice);
    if (this.tails.size > 24) {
      const oldest = this.tails.values().next().value!;
      this.tails.delete(oldest);
      this.release(oldest, 0.015);
    }
  }

  private release(voice: Playing, seconds: number) {
    const now = this.context.currentTime;
    if (voice.end <= now) return;
    const gain = voice.amp.gain;
    if (typeof gain.cancelAndHoldAtTime === "function") gain.cancelAndHoldAtTime(now);
    else {
      const level = voice.level * Math.min(1, (now - voice.start) / 0.002, (voice.end - now) / 0.025);
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(Math.max(0, level), now);
    }
    const end = Math.min(now + seconds, voice.end);
    gain.setTargetAtTime(0, now, seconds / 5);
    gain.linearRampToValueAtTime(0, end);
    voice.node.stop(end);
  }

  allOff() {
    for (const id of this.held.keys()) this.noteOff(id, 0.05);
    this.rounds.clear();
  }
}
