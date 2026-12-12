import type { Adsr, CompiledDspGraph, OscSlot } from "@/objects/synth";
import { midiToHz } from "./notes";
import type { Harmonics } from "./tables";
import { WorkletPlayback } from "./workletPlayback";
import { SamplePlayer, type Recording } from "./samples";
import { Recorder } from "./recorder";

/** One oscillator as heard: the band-limited spectrum of the current table position plus its mix settings. */
export interface OscVoice {
  slot: OscSlot;
  /** Identifies the spectrum (table + position) so unchanged waves are not rebuilt. */
  key: string;
  harmonics: Harmonics;
  level: number;
  pan: number;
  pitch: number;
}

export interface VoiceSettings {
  oscs: OscVoice[];
  graph: CompiledDspGraph;
  cutoffHz: number;
  resonance: number;
  envelope: Adsr;
}

interface Source {
  slot: OscSlot;
  key: string;
  osc: OscillatorNode;
  gain: GainNode;
  pan: StereoPannerNode;
}

interface Voice {
  midi: number;
  velocity: number;
  start: number;
  envelope: Adsr;
  sources: Source[];
  filter: BiquadFilterNode;
  amp: GainNode;
}

const masterLevel = 0.2;
const oscTrim = 0.5;
const maxHeldVoices = 8;
const maxReleasingVoices = 16;
const minAttack = 0.004;
const minRelease = 0.02;
const maxRelease = 8;

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(Number.isFinite(value) ? value : low, low), high);

type ContextClass = typeof AudioContext;

function contextClass(): ContextClass | null {
  if (typeof window === "undefined") return null;
  const scope = window as typeof window & { webkitAudioContext?: ContextClass };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

/** Linear A/H/D/S segments as defined by the graph contract; used to start a release from the current level. */
function envelopeLevel(envelope: Adsr, elapsed: number) {
  const attack = Math.max(envelope.attackSeconds, minAttack);
  if (elapsed <= 0) return 0;
  if (elapsed < attack) return elapsed / attack;
  const afterHold = elapsed - attack - envelope.holdSeconds;
  if (afterHold < 0) return 1;
  if (envelope.decaySeconds > 0 && afterHold < envelope.decaySeconds) {
    return 1 + (envelope.sustain - 1) * (afterHold / envelope.decaySeconds);
  }
  return envelope.sustain;
}

/**
 * Uses native Web Audio oscillators for static patches and an AudioWorklet for routed modulation.
 */
export class AuditionEngine {
  static get supported() {
    return contextClass() !== null;
  }

  private context: AudioContext | null = null;
  private output: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private sampler: SamplePlayer | null = null;
  private sampleBus: GainNode | null = null;
  private recordings: Recording[] = [];
  private blend = 0;
  private recorder: Recorder | null = null;
  private settings: VoiceSettings | null = null;
  private modulation: WorkletPlayback | null = null;
  private readonly held = new Map<string, Voice>();
  private readonly releasing = new Set<Voice>();
  private readonly waves = new Map<string, PeriodicWave>();

  constructor(private readonly onFailure: () => void = () => {}) {}

  /** Creates or resumes the context. The first call must happen inside a user gesture. */
  private ensure(): AudioContext | null {
    if (this.context) {
      if (this.context.state === "suspended") void this.context.resume().catch(() => undefined);
      return this.context;
    }
    const Context = contextClass();
    if (!Context) return null;
    try {
      const context = new Context({ latencyHint: "interactive" });
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.25;
      const output = context.createGain();
      output.gain.value = masterLevel * Math.cos(this.blend * Math.PI / 2);
      output.connect(limiter);
      this.sampleBus = context.createGain();
      this.sampleBus.gain.value = Math.sin(this.blend * Math.PI / 2);
      this.sampleBus.connect(limiter);
      this.sampler = new SamplePlayer(context, this.sampleBus);
      this.limiter = limiter;
      limiter.connect(context.destination);
      this.context = context;
      this.output = output;
      return context;
    } catch {
      return null;
    }
  }

  setLayer(recordings: Recording[], blend: number) {
    if (this.recordings !== recordings) this.sampler?.allOff();
    this.recordings = recordings;
    this.blend = recordings.length ? clamp(blend, 0, 1) : 0;
    const now = this.context?.currentTime ?? 0;
    const angle = this.blend * Math.PI / 2;
    this.output?.gain.setTargetAtTime(masterLevel * Math.cos(angle), now, 0.012);
    this.sampleBus?.gain.setTargetAtTime(Math.sin(angle), now, 0.012);
  }

  async record(onFinish: (blob: Blob | null) => void) {
    const context = this.ensure();
    if (!context?.audioWorklet || !this.limiter) throw new Error("Recording requires Web Audio on HTTPS or localhost.");
    this.recorder ??= new Recorder(context, this.limiter);
    await this.recorder.start(blob => {
      if (!blob) {
        this.recorder?.dispose();
        this.recorder = null;
      }
      onFinish(blob);
    });
  }

  finishRecording() {
    this.recorder?.stop();
  }

  update(settings: VoiceSettings | null) {
    const usedModulation = Boolean(this.settings?.graph.routes.length);
    const usesModulation = Boolean(settings?.graph.routes.length);
    const revoice = settings && usedModulation !== usesModulation
      ? [...this.held].map(([id, voice]) => [id, voice.midi, voice.velocity] as const).concat(this.modulation?.activeNotes() ?? [])
      : [];
    if (!settings || usedModulation !== usesModulation) this.allOff();
    this.settings = settings;
    if (settings && usesModulation) this.modulation?.update(settings.graph);
    for (const [id, midi, velocity] of revoice) if (!this.noteOn(id, midi, velocity)) this.onFailure();
    const context = this.context;
    if (!context || !settings) return;
    const now = context.currentTime;
    for (const voice of this.held.values()) {
      for (const source of voice.sources) {
        const osc = settings.oscs.find(candidate => candidate.slot === source.slot);
        if (!osc) {
          source.gain.gain.setTargetAtTime(0, now, 0.015);
          continue;
        }
        if (osc.key !== source.key) {
          const wave = this.waveFor(context, osc);
          if (wave) {
            source.osc.setPeriodicWave(wave);
            source.key = osc.key;
          }
        }
        source.gain.gain.setTargetAtTime(clamp(osc.level, 0, 1) * oscTrim, now, 0.015);
        source.pan.pan.setTargetAtTime(clamp(osc.pan, -1, 1), now, 0.015);
        source.osc.frequency.setTargetAtTime(this.frequency(context, voice.midi, osc.pitch), now, 0.01);
      }
      voice.filter.frequency.setTargetAtTime(this.cutoff(context, settings.cutoffHz), now, 0.015);
      voice.filter.Q.setTargetAtTime(1 + 17 * clamp(settings.resonance, 0, 1), now, 0.015);
    }
  }

  /** Starts a voice. Returns false when audio is unavailable. */
  noteOn(id: string, midi: number, velocity = 84): boolean {
    const context = this.ensure();
    const output = this.output;
    const settings = this.settings;
    if (!context || !output || !settings) return false;
    this.noteOff(id, 0.02);
    velocity = clamp(velocity, 1, 127);
    if (this.recordings.length) this.sampler?.noteOn(id, this.recordings, midi, velocity);
    if (settings.graph.routes.length) {
      this.modulation ??= new WorkletPlayback(context, output, this.onFailure);
      this.modulation.update(settings.graph);
      return this.modulation.noteOn(id, midi, velocity);
    }
    if (this.held.size >= maxHeldVoices) {
      const oldest = this.held.keys().next().value;
      if (oldest !== undefined) this.noteOff(oldest, 0.03);
    }
    try {
      const start = context.currentTime;
      const envelope = settings.envelope;
      const amp = context.createGain();
      const strike = velocity / 100;
      const attack = Math.max(envelope.attackSeconds, minAttack);
      const sustain = clamp(envelope.sustain, 0, 1);
      amp.gain.setValueAtTime(0, start);
      amp.gain.linearRampToValueAtTime(strike, start + attack);
      if (envelope.holdSeconds > 0) amp.gain.setValueAtTime(strike, start + attack + envelope.holdSeconds);
      amp.gain.linearRampToValueAtTime(strike * sustain, start + attack + envelope.holdSeconds + Math.max(envelope.decaySeconds, 0.001));

      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = this.cutoff(context, settings.cutoffHz);
      filter.Q.value = 1 + 17 * clamp(settings.resonance, 0, 1);
      filter.connect(amp);
      amp.connect(output);

      const sources: Source[] = [];
      for (const osc of settings.oscs) {
        const wave = this.waveFor(context, osc);
        if (!wave) continue;
        const node = context.createOscillator();
        node.setPeriodicWave(wave);
        node.frequency.value = this.frequency(context, midi, osc.pitch);
        const gain = context.createGain();
        gain.gain.value = clamp(osc.level, 0, 1) * oscTrim;
        const pan = context.createStereoPanner();
        pan.pan.value = clamp(osc.pan, -1, 1);
        node.connect(gain);
        gain.connect(pan);
        pan.connect(filter);
        node.start(start);
        sources.push({ slot: osc.slot, key: osc.key, osc: node, gain, pan });
      }
      this.held.set(id, { midi, velocity, start, envelope: { ...envelope, sustain }, sources, filter, amp });
      return true;
    } catch {
      return false;
    }
  }

  /** Releases a voice with the patch release time (capped) and disconnects its nodes once silent. */
  noteOff(id: string, fadeSeconds?: number) {
    this.sampler?.noteOff(id, fadeSeconds);
    this.modulation?.noteOff(id, fadeSeconds);
    const voice = this.held.get(id);
    const context = this.context;
    if (!voice || !context) return;
    this.held.delete(id);
    const now = context.currentTime;
    const release = fadeSeconds ?? clamp(voice.envelope.releaseSeconds, minRelease, maxRelease);
    const gain = voice.amp.gain;
    if (typeof gain.cancelAndHoldAtTime === "function") gain.cancelAndHoldAtTime(now);
    else {
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(voice.velocity / 100 * envelopeLevel(voice.envelope, now - voice.start), now);
    }
    gain.linearRampToValueAtTime(0, now + release);

    this.releasing.add(voice);
    let remaining = voice.sources.length;
    if (remaining === 0) this.disconnect(voice);
    for (const source of voice.sources) {
      source.osc.onended = () => {
        remaining -= 1;
        if (remaining === 0) this.disconnect(voice);
      };
      source.osc.stop(now + release + 0.05);
    }
    if (this.releasing.size > maxReleasingVoices) {
      const oldest = this.releasing.values().next().value;
      if (oldest) this.silence(oldest);
    }
  }

  allOff() {
    this.sampler?.allOff();
    this.modulation?.allOff();
    for (const id of [...this.held.keys()]) this.noteOff(id);
  }

  dispose() {
    this.recorder?.dispose();
    this.sampler?.allOff();
    this.recorder = null;
    this.sampler = null;
    this.sampleBus = null;
    this.limiter = null;
    this.modulation?.dispose();
    this.modulation = null;
    for (const id of [...this.held.keys()]) this.noteOff(id, 0.02);
    for (const voice of [...this.releasing]) this.disconnect(voice);
    const context = this.context;
    this.context = null;
    this.output = null;
    this.waves.clear();
    if (context) void context.close().catch(() => undefined);
  }

  private silence(voice: Voice) {
    const context = this.context;
    if (!context) return;
    // The voice still disconnects itself from onended; it no longer counts against the cap.
    this.releasing.delete(voice);
    const now = context.currentTime;
    voice.amp.gain.cancelScheduledValues(now);
    voice.amp.gain.setTargetAtTime(0, now, 0.005);
    for (const source of voice.sources) {
      try {
        source.osc.stop(now + 0.03);
      } catch {
        /* already stopped */
      }
    }
  }

  private disconnect(voice: Voice) {
    this.releasing.delete(voice);
    for (const source of voice.sources) {
      source.osc.onended = null;
      source.osc.disconnect();
      source.gain.disconnect();
      source.pan.disconnect();
    }
    voice.filter.disconnect();
    voice.amp.disconnect();
  }

  private waveFor(context: AudioContext, osc: OscVoice): PeriodicWave | null {
    const cached = this.waves.get(osc.key);
    if (cached) return cached;
    const { real, imag } = osc.harmonics;
    if (real.length < 2 || real.length !== imag.length) return null;
    try {
      const wave = context.createPeriodicWave(real, imag, { disableNormalization: true });
      this.waves.set(osc.key, wave);
      if (this.waves.size > 48) {
        const oldest = this.waves.keys().next().value;
        if (oldest !== undefined) this.waves.delete(oldest);
      }
      return wave;
    } catch {
      return null;
    }
  }

  private frequency(context: AudioContext, midi: number, pitch: number) {
    return Math.min(midiToHz(midi) * 2 ** (pitch / 12), context.sampleRate / 2 - 1);
  }

  private cutoff(context: AudioContext, cutoffHz: number) {
    return clamp(cutoffHz, 20, Math.min(20000, context.sampleRate / 2 - 100));
  }
}
