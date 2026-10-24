import { useEffect, useRef, useState } from "react";
import { useLocalization } from "../../LocalizationProvider";
import { tokenDimensions, type Axes } from "./model";
import { measuredPrintDimensions, type TtsMeasurement } from "./measurements";
import type { OfflineToken } from "./offline-token";
import { processing } from "./workers/client";

export type TokenMeasurements = { thickness?: number; scale: Axes; scalePercent: number; onScalePercentChange: (value: number) => void; runtime?: TtsMeasurement; calibrated?: TtsMeasurement; hasCapture?: boolean; standUp?: boolean; mergeDistance?: number; shapeFile?: File; rawFile?: File; offline?: OfflineToken; offlineError?: string };

const inputValue = (value: number) => String(Number(value.toPrecision(10)));

export function DimensionInput({ value, label, onChange, stepper = false }: { value: number; label: string; onChange: (value: number) => void; stepper?: boolean }) {
  const { t } = useLocalization();
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(() => inputValue(value));
  useEffect(() => {
    if (document.activeElement !== input.current) setDraft(inputValue(value));
  }, [value]);
  const change = (next: number) => {
    if (next > 0 && Number.isFinite(next)) onChange(next);
  };
  return <span className={`mp-dimension-input${stepper ? " mp-scale-stepper" : ""}`}>
    <input ref={input} type="number" aria-label={label} min="0" step={stepper ? 1 : "any"} value={draft} onChange={event => {
      setDraft(event.target.value); change(event.target.valueAsNumber);
    }} onBlur={() => setDraft(inputValue(value))} onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
    {stepper && <span className="mp-scale-arrows">
      <button type="button" aria-label={t.text("mpIncreaseScale")} onClick={() => change(value + 1)}><svg viewBox="0 0 12 12" aria-hidden="true"><path d="m3 7 3-3 3 3" /></svg></button>
      <button type="button" aria-label={t.text("mpDecreaseScale")} disabled={value <= 0.001} onClick={() => change(Math.max(0.001, value - 1))}><svg viewBox="0 0 12 12" aria-hidden="true"><path d="m3 5 3 3 3-3" /></svg></button>
    </span>}
  </span>;
}

export default function TokenDimensions({ token, mmPerUnit, onMmPerUnitChange: setMmPerUnit }: { token: TokenMeasurements; mmPerUnit: number; onMmPerUnitChange: (value: number) => void }) {
  const { t, locale } = useLocalization();
  const scalePercent = token.scalePercent;
  const printMmPerUnit = mmPerUnit * scalePercent / 100;
  const [measured, setMeasured] = useState<[number | null, number | null]>([null, null]);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const fromRaw = token.offline?.source === "rawt";
  const calibrated = fromRaw ? undefined : token.calibrated;
  const captured = token.runtime || calibrated;
  const printDimensions = captured ? measuredPrintDimensions(captured, printMmPerUnit) : token.offline
    ? { units: token.offline.units, mm: token.offline.units.map(value => value === null ? null : value * printMmPerUnit) }
    : tokenDimensions(token.thickness, token.scale, printMmPerUnit, measured);
  const dimensions = { ...printDimensions, units: printDimensions.units.map(value => value === null ? null : value * scalePercent / 100) };
  const format = (n: number | null) => n === null ? t.text("mpToMeasure") : n.toLocaleString(locale, { maximumFractionDigits: 3 });
  const canExport = !!(token.shapeFile || token.rawFile) && !!(captured || token.offline) && dimensions.mm.every(value => value !== null && Number.isFinite(value) && value > 0);
  async function downloadStl() {
    if (!canExport || exporting) return;
    setExporting(true); setExportError(false);
    try {
      const blob = await processing.request("stl", { file: token.shapeFile, rawFile: token.offline?.rawFallback ? undefined : token.rawFile, dimensions: dimensions.mm as Axes, standUp: token.standUp });
      if (!active.current) return;
      const url = URL.createObjectURL(blob), link = document.createElement("a");
      link.href = url; link.download = (token.shapeFile || token.rawFile)!.name.replace(/\.[^.]+$/, "") + ".stl";
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { if (active.current) setExportError(true); }
    finally { if (active.current) setExporting(false); }
  }
  return <div className="mp-token-dimensions">
    <div className="mp-token-dimensions-heading">
      <h3>{t("mpTokenDimensions")}</h3>
    </div>
    {(captured || token.offline) && <span className={`mp-badge ${captured ? "mp-measured-badge" : "mp-token-badge"}`}>{t(token.runtime ? "mpRuntimeAvailable" : calibrated ? "mpCalibratedEstimate" : fromRaw ? "mpRawTokenEstimate" : "mpOfflineEstimate")}</span>}
    <div className="mp-table-wrap"><table className="mp-token-measures"><thead><tr>{["mpAxis", "mpTtsUnits", "mpMm", "mpInch"].map(key => <th key={key}>{t(key)}</th>)}</tr></thead><tbody>
      {(["X", "Y", "Z"] as const).map((axis, index) => <tr key={axis} className={axis === "Z" ? "mp-token-thickness" : ""}>
        <th>{axis}</th><td>{format(dimensions.units[index])}</td>{[1, 25.4].map(conversion => {
          const mm = dimensions.mm[index];
          const unit = conversion === 1 ? "mm" : "in";
          return <td key={unit}>{mm !== null && mm > 0 ? <DimensionInput value={mm / conversion} label={`${axis} (${unit})`} onChange={value => {
            const nextScale = scalePercent * (value / (mm / conversion));
            if (nextScale > 0 && Number.isFinite(nextScale)) token.onScalePercentChange(nextScale);
          }} /> : format(mm === null ? null : mm / conversion)}</td>;
        })}
      </tr>)}
    </tbody></table></div>
    <div className="mp-preview-actions"><button type="button" disabled={!canExport || exporting} onClick={() => void downloadStl()}>{t(exporting ? "mpStlGenerating" : "mpDownloadStl")}</button></div>
    <p className="mp-note">{t(canExport ? "mpStlNote" : "mpStlDimensions")}</p>
    {exportError && <p className="mp-error" role="alert">{t("mpStlError")}</p>}
    <p className="mp-note">{t("mpTokenAxes")}</p>
    <p className="mp-note">{t(token.runtime ? "mpRuntimeDimensions" : calibrated ? "mpCalibratedNote" : fromRaw ? "mpRawTokenNote" : token.offline ? "mpOfflineTokenNote" : token.offlineError || "mpOfflineCalculating")}</p>
    {!token.runtime && !fromRaw && token.offline && <p className="mp-note">{t(token.offline.rawFallback ? "mpRawTextureUnsupported" : "mpRawTextureMissing")}</p>}
    {token.runtime && token.offline && <details><summary>{t("mpCompareOffline")}</summary><div className="mp-table-wrap"><table><thead><tr><th>{t("mpAxis")}</th><th>{t(fromRaw ? "mpRawTokenEstimate" : "mpOfflineEstimate")} (mm)</th><th>{t("mpRuntimeAvailable")} (mm)</th><th>Δ mm</th></tr></thead><tbody>{["X", "Y", "Z"].map((axis, i) => {
      const estimate = token.offline!.units[i];
      return <tr key={axis}><th>{axis}</th><td>{format(estimate === null ? null : estimate * printMmPerUnit)}</td><td>{format(dimensions.mm[i])}</td><td>{format(estimate === null ? null : dimensions.mm[i]! - estimate * printMmPerUnit)}</td></tr>;
    })}</tbody></table></div>{!fromRaw && token.offline.simplifiedUnits && <p className="mp-note">{t("mpSimplifiedComparison", { dimensions: token.offline.simplifiedUnits.map(value => format(value === null ? null : value * printMmPerUnit)).join(" × ") })}</p>}</details>}
    <div className="mp-settings">
      {!captured && !token.offline && (["X", "Z"] as const).map((axis, i) => <label key={axis}>{t("mpMeasuredTokenAxis", { axis })}<input type="number" min="0" step="any" placeholder={t.text("mpToMeasure")} value={measured[i] ?? ""} onChange={event => {
        const value = event.target.valueAsNumber;
        setMeasured(previous => { const next = [...previous] as typeof previous; next[i] = Number.isFinite(value) && value >= 0 ? value : null; return next; });
      }} /></label>)}
      <label>{t("mpConversion")}<input type="number" min="0.001" step="any" value={mmPerUnit} onChange={event => { const value = event.target.valueAsNumber; if (value > 0 && Number.isFinite(value)) setMmPerUnit(value); }} /></label>
    </div>
    {!captured && !token.offline && <><p className="mp-note">{token.thickness === undefined ? t("mpMissingThickness") : t("mpTokenThicknessFormula", { thickness: format(token.thickness), scale: format(token.scale[1]), conversion: format(printMmPerUnit) })}</p>
    <p className="mp-note">{t("mpTokenThicknessNote")}</p></>}
  </div>;
}

