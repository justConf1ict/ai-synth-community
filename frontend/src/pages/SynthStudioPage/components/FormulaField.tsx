import { useLayoutEffect, useRef, type RefObject } from "react";
import { errorSpan, type FormulaError } from "../functions/formula";

interface Props {
  id: string;
  value: string;
  error: FormulaError | null;
  describedBy: string;
  inputRef: RefObject<HTMLInputElement | null>;
  onChange(value: string): void;
  onSubmit(): void;
}

/**
 * A single-line formula input. A mirrored copy of the text sits behind it with transparent glyphs so the
 * diagnostic span can be underlined in place without touching the editable text.
 */
export function FormulaField({ id, value, error, describedBy, inputRef, onChange, onSubmit }: Props) {
  const mirror = useRef<HTMLDivElement>(null);
  const span = error ? errorSpan(value, error) : null;

  const sync = () => {
    if (mirror.current && inputRef.current) mirror.current.scrollLeft = inputRef.current.scrollLeft;
  };
  useLayoutEffect(sync);

  return (
    <div className="formula-box relative mt-3 border-[1.5px] border-ink bg-ivory">
      <div ref={mirror} aria-hidden="true" className="formula-text pointer-events-none absolute inset-0 overflow-hidden whitespace-pre text-transparent">
        {span ? (
          <>
            {value.slice(0, span.start)}
            <span className="formula-error-mark">{value.slice(span.start, span.end)}</span>
            {value.slice(span.end)}
          </>
        ) : value}
      </div>
      <input
        ref={inputRef}
        id={id}
        type="text"
        value={value}
        onChange={event => onChange(event.currentTarget.value)}
        onKeyDown={event => {
          if (event.key === "Enter") {
            event.preventDefault();
            onSubmit();
          }
        }}
        onScroll={sync}
        onSelect={sync}
        onKeyUp={sync}
        onPointerUp={sync}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        spellCheck={false}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        placeholder="sin(x + 2*w*sin(3*x))"
        className="formula-text relative block w-full bg-transparent text-ink placeholder:text-ink/30 focus:outline-none"
      />
    </div>
  );
}
