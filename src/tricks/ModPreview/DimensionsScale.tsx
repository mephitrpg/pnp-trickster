import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { useLocalization } from "../../LocalizationProvider";
import { Button } from "../../components/Button/Button";

type Scales = [number, number, number];
const DimensionsScaleContext = createContext<{ scales: Scales; locked: boolean; setLocked: (value: boolean) => void; setAxis: (axis: number, value: number) => void; setAll: (values: Scales) => void; reset: () => void } | null>(null);

export function DimensionsScaleProvider({ modKey, children }: { modKey: string; children: ReactNode }) {
  const storageKey = `pnp-trickster.mod-preview.virtual-scale:${modKey}`;
  const [scales, setScales] = useState<Scales>(() => {
    try {
      const saved = modKey ? localStorage.getItem(storageKey) : null;
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (typeof parsed === "number" && Number.isFinite(parsed) && parsed > 0) return [parsed, parsed, parsed];
        if (Array.isArray(parsed) && parsed.length === 3 && parsed.every(n => typeof n === "number" && Number.isFinite(n) && n > 0)) return parsed as Scales;
      }
    } catch { /* Browser storage may be unavailable. */ }
    return [100, 100, 100];
  });
  const [locked, setLocked] = useState(true);
  const save = useCallback((next: Scales) => {
    setScales(next);
    try { if (modKey) localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Storage is optional. */ }
  }, [modKey, storageKey]);
  const setAxis = useCallback((axis: number, value: number) => {
    if (!Number.isFinite(value) || value <= 0) return;
    const ratio = value / scales[axis];
    const next = scales.map((scale, index) => index === axis ? value : locked ? scale * ratio : scale) as Scales;
    if (next.every(n => Number.isFinite(n) && n > 0)) save(next);
  }, [locked, save, scales]);
  return <DimensionsScaleContext.Provider value={{ scales, locked, setLocked, setAxis, setAll: values => { if (values.every(n => Number.isFinite(n) && n > 0)) save(values); }, reset: () => save([100, 100, 100]) }}>{children}</DimensionsScaleContext.Provider>;
}

export function useDimensionsScale() {
  const context = useContext(DimensionsScaleContext);
  if (!context) throw new Error("DimensionsScaleProvider is missing");
  return context;
}

export type DimensionsHeadingProps = {
  matchPrintSize?: { disabled: boolean; title: string; onClick: () => void };
};

export function DimensionsHeading({ children }: { children?: ReactNode }) {
  const { t } = useLocalization();
  return <div className="mp-dimensions-heading"><h3>{t("mpTtsDimensions")}</h3>{children}</div>;
}

export function DimensionsControls({ matchPrintSize }: DimensionsHeadingProps) {
  const { t } = useLocalization();
  const { scales, locked, setLocked, reset } = useDimensionsScale();
  return <div className="mp-dimensions-scale-control">
      <label className="mp-proportions"><input type="checkbox" checked={locked} onChange={event => setLocked(event.target.checked)} /> {t("mpKeepProportions")}</label>
      {matchPrintSize &&
        <Button size="small" variant="secondary" disabled={matchPrintSize.disabled} title={matchPrintSize.title} onClick={matchPrintSize.onClick}>{t("mpMatchImageSize")}</Button>
      }
      <Button size="small" variant="accent" disabled={scales.every(scale => scale === 100)} onClick={reset} aria-label={t.text("mpResetVirtualScale")} title={t.text("mpResetVirtualScale")}>
        {t("mpResetVirtualScale")}
      </Button>
    </div>;
}
