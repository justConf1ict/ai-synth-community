import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { formatHz, isBlackKey, midiToHz, noteName, spokenNoteName } from "../functions/notes";
import { keyboardRange, type Audition } from "../hooks/useAudition";

export function AuditionBar({ audition }: { audition: Audition }) {
  const { supported, failed, auditioning, lastNote, baseNote, toggleAudition, shiftOctave } = audition;
  const unavailable = !supported || failed;

  return (
    <footer className="on-dark sticky bottom-0 z-20 bg-ink text-ivory max-lg:order-2 lg:static">
      <div className="flex flex-col lg:h-[5.25rem] lg:flex-row lg:items-stretch">
        <div className="flex items-center gap-4 px-5 pb-2 pt-3 sm:gap-6 sm:px-8 lg:shrink-0 lg:py-0">
          <button
            type="button"
            aria-pressed={auditioning}
            onClick={toggleAudition}
            disabled={!supported || !audition.ready}
            className="flex items-center gap-3 py-1.5 pr-1 text-[1.2rem] font-medium hover:text-vermilion disabled:cursor-not-allowed disabled:text-ivory/40"
          >
            {auditioning ? (
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-7 fill-current"><rect x="5" y="5" width="14" height="14" /></svg>
            ) : (
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-7 fill-current"><path d="M6 3.5v17l14-8.5z" /></svg>
            )}
            Audition
          </button>
          <span aria-hidden="true" className="h-8 w-px bg-ivory/30" />
          <p className="whitespace-nowrap text-sm tabular-nums sm:text-[1.1rem]">
            <span className="sr-only">Last note: </span>
            {noteName(lastNote)}<span className="max-[400px]:hidden"> · {formatHz(midiToHz(lastNote))} Hz</span>
          </p>
          <div className="ml-auto flex items-center gap-1 lg:ml-2">
            <button type="button" onClick={() => shiftOctave(-1)} disabled={baseNote <= 24} aria-label="Octave down" className="grid size-9 place-items-center text-xl hover:text-vermilion disabled:text-ivory/30">−</button>
            <span className="min-w-[4.5ch] text-center text-xs uppercase tracking-[0.14em] text-ivory/70" title="Computer keys A to K play from this octave; Z and X shift it">
              {noteName(baseNote)}
            </span>
            <button type="button" onClick={() => shiftOctave(1)} disabled={baseNote >= 72} aria-label="Octave up" className="grid size-9 place-items-center text-xl hover:text-vermilion disabled:text-ivory/30">+</button>
          </div>
        </div>
        <Keyboard audition={audition} disabled={!supported || !audition.ready} />
      </div>
      {unavailable && (
        <p role="status" className="px-5 pb-3 text-sm text-vermilion sm:px-8">
          {supported ? "Audio could not start. Check the browser’s sound permissions and try again." : "Web Audio is not available in this browser, so keys are silent."}
        </p>
      )}
    </footer>
  );
}

function Keyboard({ audition, disabled }: { audition: Audition; disabled: boolean }) {
  const { pressed, baseNote, lastNote, noteOn, noteOff } = audition;
  const [focused, setFocused] = useState(lastNote);
  const keys = useRef(new Map<number, HTMLButtonElement>());
  const scroller = useRef<HTMLDivElement>(null);

  // Keep the computer-key octave visible when the keyboard scrolls (narrow screens).
  useEffect(() => {
    const box = scroller.current;
    const key = keys.current.get(baseNote);
    if (!box || !key || box.scrollWidth <= box.clientWidth) return;
    const offset = key.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft;
    box.scrollTo({ left: Math.max(0, offset - 24), behavior: "smooth" });
  }, [baseNote]);

  const whites: number[] = [];
  for (let midi = keyboardRange.low; midi <= keyboardRange.high; midi++) if (!isBlackKey(midi)) whites.push(midi);

  const move = (to: number) => {
    const next = Math.min(Math.max(to, keyboardRange.low), keyboardRange.high);
    setFocused(next);
    keys.current.get(next)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, midi: number) => {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat) noteOn(`focus:${midi}`, midi);
      return;
    }
    if (event.key === "ArrowRight" || event.key === "ArrowUp") move(midi + 1);
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown") move(midi - 1);
    else if (event.key === "Home") move(keyboardRange.low);
    else if (event.key === "End") move(keyboardRange.high);
    else return;
    event.preventDefault();
  };

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>, midi: number) => {
    if (event.button !== 0) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* capture is optional */
    }
    setFocused(midi);
    const rect = event.currentTarget.getBoundingClientRect();
    const depth = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    const strike = event.pointerType === "pen" && event.pressure > 0 ? event.pressure : depth;
    noteOn(`pointer:${event.pointerId}`, midi, Math.round(30 + 92 * strike));
  };
  const release = (event: PointerEvent<HTMLButtonElement>) => noteOff(`pointer:${event.pointerId}`);

  const key = (midi: number) => {
    const black = isBlackKey(midi);
    return (
      <button
        key={midi}
        ref={element => {
          if (element) keys.current.set(midi, element);
          else keys.current.delete(midi);
        }}
        type="button"
        aria-label={spokenNoteName(midi)}
        aria-pressed={pressed.has(midi)}
        tabIndex={midi === focused ? 0 : -1}
        disabled={disabled}
        onPointerDown={event => onPointerDown(event, midi)}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onKeyDown={event => onKeyDown(event, midi)}
        onKeyUp={event => {
          if (event.key === " " || event.key === "Enter") {
            event.preventDefault();
            noteOff(`focus:${midi}`);
          }
        }}
        onBlur={() => noteOff(`focus:${midi}`)}
        onContextMenu={event => event.preventDefault()}
        className={black ? "key key-black" : "key key-white"}
      >
        {!black && midi % 12 === 0 && <span aria-hidden="true" className="key-label">{noteName(midi)}</span>}
      </button>
    );
  };

  return (
    <div ref={scroller} className="keyboard-scroll min-w-0 flex-1 overflow-x-auto px-5 pb-3 sm:px-8 lg:py-3 lg:pl-2">
      <div role="group" aria-label="Keyboard" aria-describedby="keyboard-help" className="flex h-16 min-w-max lg:h-full lg:min-w-0">
        {whites.map(midi => (
          <div key={midi} className="relative min-w-[2rem] flex-1 lg:min-w-[1.1rem]">
            {key(midi)}
            {midi + 1 <= keyboardRange.high && isBlackKey(midi + 1) && key(midi + 1)}
          </div>
        ))}
      </div>
      <p id="keyboard-help" className="sr-only">
        Arrow keys choose a key. Hold Space or Enter to play. A to K play notes and Z and X change octave.
        Hold Shift or press near the front of a key for a stronger strike.
      </p>
    </div>
  );
}
