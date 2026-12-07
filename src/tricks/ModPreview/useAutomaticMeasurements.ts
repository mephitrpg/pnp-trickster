import { useCallback, useEffect, useRef, useState } from "react";
import { mergeMeasurements, parseMeasurements, type TtsMeasurements } from "./measurements";

const CACHE_KEY = "pnp-trickster-tts-measurements-v1";
export const MEASUREMENT_INTERVAL_MS = 2000;
const projectExports = import.meta.glob("../../../artifacts/local/tts-measurements.json", { eager: true, import: "default" });
export function useAutomaticMeasurements(enabled: boolean, scope: string) {
  const [measurements, setMeasurements] = useState<TtsMeasurements | null>(() => {
    let project: TtsMeasurements | null = null;
    try { const exported = Object.values(projectExports)[0]; if (exported) project = parseMeasurements(exported); }
    catch { /* An invalid optional export must not prevent loading the preview. */ }
    try {
      const saved = localStorage.getItem(CACHE_KEY);
      if (!saved) return project;
      const cached = parseMeasurements(JSON.parse(saved));
      return project && project.capturedAt > cached.capturedAt ? mergeMeasurements(cached, project) : mergeMeasurements(project, cached);
    } catch { return project; }
  });
  const [measuring, setMeasuring] = useState(false);
  const [nextReadAt, setNextReadAt] = useState<number | null>(null);
  const [readingStartedAt, setReadingStartedAt] = useState<number | null>(null);
  const [measurementError, setMeasurementError] = useState("");
  const [liveMeasurements, setLiveMeasurements] = useState<TtsMeasurements | null>(null);
  const [measurementRevision, setMeasurementRevision] = useState(0);
  const resetPending = useRef(false);
  const boundsRefreshRequest = useRef<{ scope: string; guids: string[] } | undefined>(undefined);
  const generation = useRef(0);
  const resetMeasurements = useCallback(() => {
    generation.current++;
    resetPending.current = true;
    try { localStorage.removeItem(CACHE_KEY); } catch { /* Reset still works in memory. */ }
    setMeasurements(null); setLiveMeasurements(null); setMeasurementError("");
    setMeasurementRevision(revision => revision + 1);
  }, []);
  const refreshRuntimeBounds = useCallback((guids: string[]) => {
    if (!guids.length) return;
    generation.current++;
    boundsRefreshRequest.current = { scope, guids: [...guids] };
    setMeasurementError("");
    setMeasurementRevision(revision => revision + 1);
  }, [scope]);
  useEffect(() => {
    if (!measurements) return;
    const { runtimeObjects, observed, ...saved } = measurements;
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(saved)); } catch { /* Live measurements still work without storage. */ }
  }, [measurements]);
  useEffect(() => {
    setMeasuring(false); setNextReadAt(null); setReadingStartedAt(null); setMeasurementError(""); setLiveMeasurements(null);
    if (boundsRefreshRequest.current?.scope !== scope) boundsRefreshRequest.current = undefined;
    if (!enabled || !import.meta.env.DEV) return;
    let cancelled = false, pending = false;
    const activeGeneration = generation.current;
    let timer: ReturnType<typeof setTimeout>;
    let controller: AbortController | undefined;
    async function refresh() {
      clearTimeout(timer);
      setNextReadAt(null);
      if (cancelled || pending || document.hidden) return;
      pending = true; controller = new AbortController(); setReadingStartedAt(Date.now()); setMeasuring(true);
      try {
        const reset = resetPending.current;
        const refreshBounds = boundsRefreshRequest.current?.scope === scope ? boundsRefreshRequest.current : undefined;
        // A failed HTTP response must not silently repeat a geometry refresh.
        // Normal polling can still collect the resulting fresh bounds.
        if (refreshBounds) boundsRefreshRequest.current = undefined;
        const query = refreshBounds ? `?refreshBounds=${encodeURIComponent(refreshBounds.guids.join(","))}` : reset ? "?reset=1" : "";
        const response = await fetch(`${import.meta.env.BASE_URL}api/tts-measurements${query}`, { method: "POST", signal: controller.signal });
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
          setReadingStartedAt(null);
          if (!document.hidden) {
            setNextReadAt(Date.now() + MEASUREMENT_INTERVAL_MS);
            timer = setTimeout(() => void refresh(), MEASUREMENT_INTERVAL_MS);
          }
        }
      }
    }
    const visibilityChanged = () => {
      clearTimeout(timer);
      setNextReadAt(null);
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", visibilityChanged);
    void refresh();
    return () => { cancelled = true; clearTimeout(timer); controller?.abort(); document.removeEventListener("visibilitychange", visibilityChanged); };
  }, [enabled, scope, measurementRevision]);
  return { measurements, setMeasurements, liveMeasurements, measuring, nextReadAt, readingStartedAt, measurementError, setMeasurementError, resetMeasurements, refreshRuntimeBounds, measurementRevision };
}
