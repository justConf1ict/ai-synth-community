import { useId, useMemo, type CSSProperties } from "react";
import type { OscSlot, Wavetable, WavetableSource } from "@/objects/synth";
import { frameAt, framePosition, tableName, waveAt } from "../functions/tables";

const width = 800;
const height = 560;
const left = 16;
const right = width - 16;
const points = 192;
const ink = "#10100f";
const ivory = "#faf2ef";

function trace(sample: (phase: number) => number, baseline: number, amplitude: number) {
  let d = "";
  for (let i = 0; i <= points; i++) {
    const phase = i / points;
    const value = Math.max(-1.25, Math.min(1.25, sample(phase)));
    d += `${i === 0 ? "M" : "L"}${(left + (right - left) * phase).toFixed(1)} ${(baseline - amplitude * value).toFixed(1)}`;
  }
  return d;
}

/** Frames are stacked top (frame 1) to bottom; neighbouring traces overlap like a printed wavetable. */
function layout(count: number) {
  const top = 64;
  const bottom = height - 64;
  if (count <= 1) return { baseline: () => height / 2, amplitude: 110 };
  const spacing = Math.min((bottom - top) / (count - 1), 120);
  const first = height / 2 - (spacing * (count - 1)) / 2;
  return { baseline: (index: number) => first + spacing * index, amplitude: Math.min(spacing * 1.6, 84) };
}

export function frameLabel(count: number, wtPos: number) {
  if (count <= 1) return "Single frame";
  const { lower, upper, mix } = framePosition(count, wtPos);
  return mix === 0 ? `Frame ${lower + 1} of ${count}` : `Between frames ${lower + 1} and ${upper + 1} of ${count}`;
}

interface Props {
  slot: OscSlot;
  source: WavetableSource;
  table: Wavetable | null;
  wtPos: number;
  draftHasError: boolean;
  onWtPos(value: number): void;
}

export function WaveDisplay({ slot, source, table, wtPos, draftHasError, onWtPos }: Props) {
  const titleId = useId();
  const count = table?.frames.length ?? 0;
  const geometry = layout(count);

  const frames = useMemo(() => {
    if (!table) return [];
    const { baseline, amplitude } = layout(table.frames.length);
    return table.frames.map((_, index) => trace(phase => frameAt(table, index, phase), baseline(index), amplitude));
  }, [table]);

  const position = framePosition(count, wtPos);
  const active = table ? trace(phase => waveAt(table, wtPos, phase), geometry.baseline(position.exact), geometry.amplitude) : "";
  const label = frameLabel(count, wtPos);
  const format = table ? (table.format === "cycleSamples" ? `${table.frames[0]?.length ?? 0} samples` : `${table.frames[0]?.length ?? 0} harmonics`) : "";
  const fill: CSSProperties & Record<"--fill", string> = { "--fill": `${(wtPos * 100).toFixed(1)}%` };

  return (
    <section aria-labelledby="wave-heading" className="flex min-h-[32rem] flex-col bg-vermilion px-5 pb-6 pt-7 text-ink sm:px-8 lg:min-h-0 lg:px-9 lg:pb-7 lg:pt-9">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="wave-heading" className="text-[1.3rem] font-semibold tracking-[-0.01em]">Last valid waveform</h2>
        <p className="text-sm">
          Osc {slot} · {tableName(source)}{table ? ` · ${count} frames × ${format}` : ""}
        </p>
      </div>
      <p className="mt-1 min-h-5 text-sm" aria-live="polite">
        {draftHasError ? "The formula draft has an error. You are hearing the last valid table." : ""}
      </p>

      <div className="relative mt-2 min-h-[16rem] flex-1">
        {table ? (
          <svg
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="none"
            role="img"
            aria-labelledby={titleId}
            data-frame-count={count}
            className="absolute inset-0 h-full w-full overflow-visible"
          >
            <title id={titleId}>{`Osc ${slot} ${tableName(source)} table with ${count} frames. Active trace: ${label.toLowerCase()}.`}</title>
            {frames.map((d, index) => (
              <path key={index} d={d} fill="none" stroke={ink} strokeWidth={1.6} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            ))}
            <path d={active} fill="none" stroke={ivory} strokeWidth={3.25} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
        ) : (
          <p className="grid h-full place-items-center text-center text-base">This table cannot be drawn in the browser.</p>
        )}
      </div>

      <div className="mt-5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-5 sm:gap-x-8">
        <label htmlFor="wt-position" className="text-[1.15rem] font-semibold">WT Position</label>
        <input
          id="wt-position"
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={wtPos}
          onChange={event => onWtPos(Number(event.currentTarget.value))}
          aria-valuetext={`${wtPos.toFixed(2)}, ${label}`}
          aria-describedby="wt-position-frame"
          className="wt-range"
          style={fill}
        />
        <output htmlFor="wt-position" className="min-w-[3.5ch] text-right text-[1.15rem] font-semibold tabular-nums">
          {wtPos.toFixed(2)}
        </output>
      </div>
      <p id="wt-position-frame" className="mt-1.5 text-right text-xs tracking-[0.02em]">{label}</p>
    </section>
  );
}
