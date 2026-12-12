import { useRef } from "react";
import type { Audition } from "../hooks/useAudition";
import { noteName } from "../functions/notes";

export function PerformanceBar({ audition }: { audition: Audition }) {
  const input = useRef<HTMLInputElement>(null);
  const { layer, performance: take, ready, supported } = audition;
  const saving = take.capture === "finishing" || take.capture === "arming";
  const recording = take.capture === "recording";

  return (
    <section aria-label="Sound and recording" className="shrink-0 border-t border-ink/25 bg-ivory px-5 py-2.5 text-sm sm:px-8">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <label className="flex items-center gap-3">
          <span className="text-xs uppercase tracking-[0.14em] text-ink/70">Source</span>
          <select
            className="max-w-[11rem] border-b border-ink bg-ivory py-1.5 pr-1 font-medium"
            value={layer.source}
            onChange={e => layer.choose(e.target.value)}
            disabled={layer.importing}
          >
            <option value="upright">VS Upright</option>
            <option value="synth">Synth only</option>
            {layer.files.length > 0 && <option value="import">My WAVs ({layer.files.length})</option>}
          </select>
        </label>
        <input
          type="file" accept=".wav,audio/wav" multiple hidden ref={input} aria-label="Choose WAV recordings"
          onChange={e => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = "";
            void layer.load(files);
          }}
        />
        <button type="button" disabled={layer.importing} onClick={() => input.current?.click()}
          title="Choose one WAV or a local set named like Piano_C4_v78.wav. Stays in this tab."
          className="py-1.5 underline underline-offset-4 hover:decoration-2 disabled:opacity-50">
          {layer.importing ? "Decoding…" : "Load WAVs"}
        </button>
        {layer.source === "import" && layer.files.length === 1 && (
          <label className="flex items-center gap-2">
            Root
            <select className="bg-ivory py-1.5" value={layer.files[0].root} onChange={e => layer.retune(Number(e.target.value))}>
              {Array.from({ length: 128 }, (_, midi) => <option key={midi} value={midi}>{noteName(midi)}</option>)}
            </select>
          </label>
        )}
        {layer.source !== "synth" && (
          <label className="flex min-w-44 flex-1 items-center gap-3 sm:max-w-72">
            <span>Sample</span>
            <input type="range" min="0" max="100" step="1" aria-label="Sample blend" aria-valuetext={`${layer.blend}% sample`}
              className="w-20 min-w-12 flex-1 accent-ink" disabled={!ready} value={layer.blend}
              onChange={e => layer.setBlend(Number(e.target.value))} />
            <span className="w-10 text-right font-mono tabular-nums">{layer.blend}%</span>
          </label>
        )}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 sm:ml-auto">
          <button type="button" disabled={!ready || !supported} aria-pressed={take.playing} onClick={take.phrase}
            className="bg-ink px-4 py-2 font-medium text-ivory hover:bg-ink/80 disabled:opacity-50">
            {layer.loading ? "Loading piano…" : take.playing ? "Stop phrase" : "Play phrase"}
          </button>
          <button type="button" disabled={saving || !supported || (!recording && !ready)} aria-pressed={recording}
            className="flex items-center gap-2 py-2 font-medium disabled:opacity-50" onClick={() => void take.record()}
            title="Record up to 90 seconds of this instrument. Microphone access is never needed.">
            <span aria-hidden="true" className={recording ? "size-3 animate-pulse bg-alert" : "size-3 rounded-full bg-alert"} />
            {saving ? "Preparing…" : recording ? "Stop recording" : "Record"}
          </button>
          {take.take && <a className="py-1.5 underline underline-offset-4" href={take.take} download="ai-synth-take.wav">Save WAV</a>}
        </div>
      </div>
      {layer.source === "import" && <p className="pt-1 text-xs text-ink/70">Local to this tab. Saved patches contain synth settings only.</p>}
      {layer.unavailable && <p role="alert" className="pt-1 text-alert">Piano unavailable. <button type="button" onClick={layer.retry} className="underline">Retry piano</button> or choose another source.</p>}
      {layer.error && <p role="alert" className="pt-1 text-alert">{layer.error}</p>}
      {take.capture === "error" && <p role="alert" className="pt-1 text-alert">Recording failed. Try a browser with AudioWorklet on localhost or HTTPS.</p>}
    </section>
  );
}
