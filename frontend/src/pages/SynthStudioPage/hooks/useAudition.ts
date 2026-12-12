import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AuditionEngine, type VoiceSettings } from "../functions/audio";
import { useSampleLayer } from "./useSampleLayer";
import { usePerformance } from "./usePerformance";

export const keyboardRange = { low: 24, high: 96 } as const; // C1 .. C7
const lowestBase = 24;
const highestBase = 72;

/** Layout-independent computer keys (KeyboardEvent.code) mapped to semitones above the base note. */
const computerKeys: Readonly<Record<string, number>> = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7,
  KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14,
};

function isTextEntry(target: EventTarget | null) {
  if (target instanceof HTMLInputElement) return !["range", "checkbox", "radio", "button", "submit", "reset"].includes(target.type);
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  return target instanceof HTMLElement && target.isContentEditable;
}

export interface Audition {
  layer: ReturnType<typeof useSampleLayer>;
  performance: ReturnType<typeof usePerformance>;
  ready: boolean;
  supported: boolean;
  failed: boolean;
  pressed: ReadonlySet<number>;
  auditioning: boolean;
  lastNote: number;
  baseNote: number;
  shiftOctave(direction: -1 | 1): void;
  noteOn(id: string, midi: number, velocity?: number): void;
  noteOff(id: string): void;
  toggleAudition(): void;
}

export function useAudition(settings: VoiceSettings | null, patch: string): Audition {
  const layer = useSampleLayer(patch);
  const ready = !layer.loading && !layer.unavailable;
  const engineRef = useRef<AuditionEngine | null>(null);
  const layerRef = useRef(layer);
  const settingsRef = useRef(settings);
  const [held, setHeld] = useState<ReadonlyMap<string, number>>(() => new Map());
  const [lastNote, setLastNote] = useState(60);
  const [baseNote, setBaseNote] = useState(48);
  const [failed, setFailed] = useState(false);
  const supported = AuditionEngine.supported;

  useEffect(() => {
    settingsRef.current = settings;
    engineRef.current?.update(settings);
  }, [settings]);

  useEffect(() => {
    layerRef.current = layer;
    engineRef.current?.setLayer(layer.recordings, layer.blend / 100);
  }, [layer.recordings, layer.blend]);

  const engine = useCallback(() => {
    if (!engineRef.current) {
      engineRef.current = new AuditionEngine(() => {
        const failedEngine = engineRef.current;
        engineRef.current = null;
        failedEngine?.dispose();
        setFailed(true);
        setHeld(new Map());
      });
      engineRef.current.update(settingsRef.current);
      const current = layerRef.current;
      engineRef.current.setLayer(current.recordings, current.blend / 100);
    }
    return engineRef.current;
  }, []);

  const noteOn = useCallback((id: string, midi: number, velocity = 84) => {
    if (!ready) return;
    if (!engine().noteOn(id, midi, velocity)) {
      setFailed(true);
      return;
    }
    setFailed(false);
    setHeld(previous => new Map(previous).set(id, midi));
    setLastNote(midi);
  }, [engine, ready]);

  const noteOff = useCallback((id: string) => {
    engineRef.current?.noteOff(id);
    setHeld(previous => {
      if (!previous.has(id)) return previous;
      const next = new Map(previous);
      next.delete(id);
      return next;
    });
  }, []);

  const performance = usePerformance(engine, noteOn, noteOff);
  const stop = performance.stop;
  useEffect(() => {
    stop();
    engineRef.current?.allOff();
    setHeld(new Map());
  }, [patch, layer.recordings, stop]);

  const auditioning = held.has("audition");
  const toggleAudition = useCallback(() => {
    if (auditioning) noteOff("audition");
    else noteOn("audition", lastNote);
  }, [auditioning, lastNote, noteOn, noteOff]);

  const shiftOctave = useCallback((direction: -1 | 1) => {
    setBaseNote(base => Math.min(Math.max(base + 12 * direction, lowestBase), highestBase));
  }, []);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || isTextEntry(event.target)) return;
      if (document.querySelector("dialog[open]")) return;
      if (event.code === "KeyZ" || event.code === "KeyX") {
        event.preventDefault();
        shiftOctave(event.code === "KeyZ" ? -1 : 1);
        return;
      }
      const offset = computerKeys[event.code];
      if (offset === undefined) return;
      event.preventDefault();
      noteOn(`key:${event.code}`, baseNote + offset, event.shiftKey ? 112 : 80);
    };
    const up = (event: KeyboardEvent) => {
      if (event.code in computerKeys) noteOff(`key:${event.code}`);
    };
    const releaseAll = () => {
      stop();
      engineRef.current?.allOff();
      setHeld(new Map());
    };
    const visibility = () => {
      if (document.visibilityState === "hidden") releaseAll();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", releaseAll);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", releaseAll);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [baseNote, noteOn, noteOff, shiftOctave, stop]);

  useEffect(() => () => {
    engineRef.current?.dispose();
    engineRef.current = null;
  }, []);

  const pressed = useMemo(() => new Set(held.values()), [held]);

  return { layer, performance, ready, supported, failed, pressed, auditioning, lastNote, baseNote,
    shiftOctave, noteOn, noteOff, toggleAudition };
}
