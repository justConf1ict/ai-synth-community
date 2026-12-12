import { useCallback, useEffect, useRef, useState } from "react";
import type { AuditionEngine } from "../functions/audio";
import { pianoPhrase } from "../functions/phrase";

type CaptureState = "idle" | "arming" | "recording" | "finishing" | "error";

export function usePerformance(
  engine: () => AuditionEngine,
  noteOn: (id: string, midi: number, velocity: number) => void,
  noteOff: (id: string) => void,
) {
  const [playing, setPlaying] = useState(false);
  const [capture, setCapture] = useState<CaptureState>("idle");
  const [take, setTake] = useState<string | null>(null);
  const timers = useRef<number[]>([]);
  const active = useRef(new Set<string>());
  const generation = useRef(0);

  const stop = useCallback(() => {
    timers.current.forEach(window.clearTimeout);
    timers.current = [];
    for (const id of active.current) noteOff(id);
    active.current.clear();
    setPlaying(false);
  }, [noteOff]);

  function phrase() {
    if (playing) return stop();
    setPlaying(true);
    const notes = pianoPhrase();
    notes.forEach(({ midi, velocity, start, duration }, i) => {
      const id = `phrase:${i}`;
      const press = () => {
        active.current.add(id);
        noteOn(id, midi, velocity);
      };
      // Open the context in the initiating user gesture.
      if (!start) press();
      else timers.current.push(window.setTimeout(press, start * 1000));
      timers.current.push(window.setTimeout(() => {
        active.current.delete(id);
        noteOff(id);
      }, (start + duration) * 1000));
    });
    const end = Math.max(...notes.map(n => n.start + n.duration));
    timers.current.push(window.setTimeout(stop, (end + 0.4) * 1000));
  }

  async function record() {
    if (capture === "recording") {
      setCapture("finishing");
      engine().finishRecording();
      return;
    }
    if (capture === "arming" || capture === "finishing") return;
    const id = ++generation.current;
    setCapture("arming");
    try {
      await engine().record(blob => {
        if (id !== generation.current) return;
        if (blob) setTake(URL.createObjectURL(blob));
        setCapture(blob ? "idle" : "error");
      });
      if (id === generation.current) setCapture("recording");
    } catch {
      if (id === generation.current) setCapture("error");
    }
  }

  useEffect(() => () => { if (take) URL.revokeObjectURL(take); }, [take]);
  useEffect(() => () => {
    generation.current++;
    timers.current.forEach(window.clearTimeout);
  }, []);

  return { phrase, stop, playing, capture, take, record };
}
