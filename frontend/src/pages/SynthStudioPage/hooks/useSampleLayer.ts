import { useEffect, useRef, useState } from "react";
import { importWavs, loadUpright, type Recording } from "../functions/samples";

type Source = "upright" | "synth" | "import";
type Piano = { status: "loading" } | { status: "ready"; data: Recording[] } | { status: "error" };
const empty: Recording[] = [];

export function useSampleLayer(patch: string) {
  const [source, setSource] = useState<Source>(patch === "upright" ? "upright" : "synth");
  const [piano, setPiano] = useState<Piano>({ status: "loading" });
  const [files, setFiles] = useState<Recording[]>(empty);
  const [blend, setBlend] = useState(94);
  const [retry, setRetry] = useState(0);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    setPiano({ status: "loading" });
    void loadUpright(controller.signal).then(data => {
      if (!controller.signal.aborted) setPiano({ status: "ready", data });
    }).catch(() => {
      if (!controller.signal.aborted) setPiano({ status: "error" });
    });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => {
    setSource(patch === "upright" ? "upright" : "synth");
    setBlend(94);
    setError("");
    setImporting(false);
    return () => { request.current++; };
  }, [patch]);

  async function load(files: File[]) {
    if (!files.length) return;
    const id = ++request.current;
    setImporting(true);
    setError("");
    try {
      const data = await importWavs(files);
      if (request.current !== id) return;
      setFiles(data);
      setSource("import");
      setBlend(100);
    } catch (cause) {
      if (request.current === id) setError(cause instanceof Error ? cause.message : "Could not decode this WAV.");
    } finally {
      if (request.current === id) setImporting(false);
    }
  }

  const recordings = source === "import" ? files
    : source === "upright" && piano.status === "ready" ? piano.data : empty;
  return {
    source, recordings, blend, setBlend, load, importing, error, files,
    choose(value: string) {
      if (value === "synth" || value === "upright" || (value === "import" && files.length)) {
        setSource(value);
        setError("");
      }
    },
    retune(root: number) {
      if (files.length === 1 && Number.isInteger(root) && root >= 0 && root < 128) setFiles([{ ...files[0], root }]);
    },
    retry: () => setRetry(n => n + 1),
    loading: source === "upright" && piano.status === "loading",
    unavailable: source === "upright" && piano.status === "error",
  };
}
