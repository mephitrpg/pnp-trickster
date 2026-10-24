import { useCallback, useEffect, useRef, useState } from "react";
import { mergeMeasurements, parseMeasurements, type TtsMeasurements } from "./measurements";

const CACHE_KEY = "pnp-trickster-tts-measurements-v1";
export function useAutomaticMeasurements(enabled: boolean, scope: string) {
  const [measurements, setMeasurements] = useState<TtsMeasurements | null>(() => {
    try { const saved = localStorage.getItem(CACHE_KEY); return saved ? parseMeasurements(JSON.parse(saved)) : null; }
    catch { return null; }
  });
  const [measuring, setMeasuring] = useState(false);
  const [measurementError, setMeasurementError] = useState("");
  const [liveMeasurements, setLiveMeasurements] = useState<TtsMeasurements | null>(null);
  const [measurementRevision, setMeasurementRevision] = useState(0);
  const resetPending = useRef(false);
  const generation = useRef(0);
  const resetMeasurements = useCallback(() => {
    generation.current++;
    resetPending.current = true;
    try { localStorage.removeItem(CACHE_KEY); } catch { /* Reset still works in memory. */ }
    setMeasurements(null); setLiveMeasurements(null); setMeasurementError("");
    setMeasurementRevision(revision => revision + 1);
  }, []);
  useEffect(() => {
    if (!measurements) return;
    const { runtimeObjects, observed, ...saved } = measurements;
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(saved)); } catch { /* Live measurements still work without storage. */ }
  }, [measurements]);
  useEffect(() => {
    setMeasuring(false); setMeasurementError(""); setLiveMeasurements(null);
    if (!enabled || !import.meta.env.DEV) return;
    let cancelled = false, pending = false;
    const activeGeneration = generation.current;
    let timer: ReturnType<typeof setTimeout>;
    let controller: AbortController | undefined;
    async function refresh() {
      clearTimeout(timer);
      if (cancelled || pending || document.hidden) return;
      pending = true; controller = new AbortController(); setMeasuring(true);
      try {
        const reset = resetPending.current;
        const response = await fetch(`${import.meta.env.BASE_URL}api/tts-measurements${reset ? "?reset=1" : ""}`, { method: "POST", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "TTS_CONNECTION_ERROR");
        const next = parseMeasurements(data);
        if (!cancelled && activeGeneration === generation.current) {
          if (reset) resetPending.current = false;
          setMeasurements(current => {
            const observed = next.observed?.length ? mergeMeasurements(current, { ...next, objects: next.observed }) : current;
            return mergeMeasurements(observed, next);
          });
          setLiveMeasurements(next); setMeasurementError("");
        }
      } catch (error) {
        if (!cancelled && activeGeneration === generation.current) { setLiveMeasurements(null); setMeasurementError(error instanceof Error ? error.message : "TTS_CONNECTION_ERROR"); }
      } finally {
        pending = false;
        if (!cancelled && activeGeneration === generation.current) {
          setMeasuring(false);
          if (!document.hidden) timer = setTimeout(() => void refresh(), 2000);
        }
      }
    }
    const visibilityChanged = () => {
      clearTimeout(timer);
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", visibilityChanged);
    void refresh();
    return () => { cancelled = true; clearTimeout(timer); controller?.abort(); document.removeEventListener("visibilitychange", visibilityChanged); };
  }, [enabled, scope, measurementRevision]);
  return { measurements, setMeasurements, liveMeasurements, measuring, measurementError, setMeasurementError, resetMeasurements, measurementRevision };
}
