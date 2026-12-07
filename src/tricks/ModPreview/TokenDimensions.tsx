import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocalization } from "../../LocalizationProvider";
import { Button } from "../../components/Button/Button";
import { tokenDimensions, type Axes } from "./model";
import { measuredPrintDimensions, type TtsMeasurement } from "./measurements";
import type { OfflineToken } from "./offline-token";
import type { AssemblyBounds } from "./assembly-bounds";
import { processing } from "./workers/client";
import TtsDimensionsTable from "./TtsDimensionsTable";
import Formula from "./Formula";
import { DimensionsHeading, useDimensionsScale } from "./DimensionsScale";
import DimensionValue from "./DimensionValue";

export type TokenMeasurements = { assembly?: AssemblyBounds; thickness?: number; scale: Axes; runtime?: TtsMeasurement; calibrated?: TtsMeasurement; hasCapture?: boolean; hasAttachments?: boolean; standUp?: boolean; mergeDistance?: number; shapeFile?: File; rawFile?: File; offline?: OfflineToken; offlineError?: string };

export default function TokenDimensions({ token, image, originalDownload, imageInfo, imageAction }: { token: TokenMeasurements; image: File; originalDownload: { url: string; name: string }; imageInfo?: ReactNode; imageAction?: ReactNode }) {
  const { t, locale } = useLocalization();
  const { scales } = useDimensionsScale();
  const mmPerUnit = 25.4;
  const [exporting, setExporting] = useState<"stl" | "obj" | null>(null);
  const [exportError, setExportError] = useState<"stl" | "obj" | null>(null);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const fromRaw = token.offline?.source === "rawt";
  const calibrated = fromRaw ? undefined : token.calibrated;
  const captured = token.runtime || calibrated;
  const isolatedUnits = token.offline?.units || tokenDimensions(token.thickness, token.scale, 1, [null, null], token.standUp).units;
  const assemblyUnits = token.assembly?.complete ? [token.assembly.units[0], token.assembly.units[2], token.assembly.units[1]] : undefined;
  const estimatedUnits = assemblyUnits || isolatedUnits;
  const ttsUnits = captured ? measuredPrintDimensions(captured, 1).units : estimatedUnits;
  const dimensionsMm = ttsUnits.map((value, index) => value === null ? null : value * scales[index] / 100 * mmPerUnit);
  // The exported mesh is the source token. Giving it the full assembly bounds
  // would stretch its contour to include empty space and other objects.
  const exportDimensionsMm = (token.hasAttachments ? isolatedUnits : ttsUnits).map((value, index) => value === null ? null : value * scales[index] / 100 * mmPerUnit);
  const format = (n: number | null) => n === null ? t.text("mpToMeasure") : <DimensionValue value={n} unit="mm" display={n.toLocaleString(locale, { maximumFractionDigits: 3 })} />;
  const canExport = !!(token.shapeFile || token.rawFile) && !!(captured || token.offline) && exportDimensionsMm.every(value => value !== null && Number.isFinite(value) && value > 0);
  async function downloadModel(format: "stl" | "obj") {
    if (!canExport || exporting) return;
    setExporting(format); setExportError(null);
    try {
      const params = { file: token.shapeFile, rawFile: token.offline?.rawFallback ? undefined : token.rawFile, dimensions: exportDimensionsMm as Axes, standUp: !!token.standUp };
      const blob = format === "stl" ? await processing.request("stl", params) : await processing.request("obj", { ...params, image, metadata: { dimensionsMm: exportDimensionsMm, objectBoundsMm: dimensionsMm, assembly: token.assembly, virtualScalePercent: scales, scale: token.scale, thickness: token.thickness, standUp: token.standUp, mergeDistance: token.mergeDistance, measurement: captured, offline: token.offline, hasAttachments: token.hasAttachments, image: image.name, shapeImage: token.shapeFile?.name, rawTexture: token.rawFile?.name } });
      if (!active.current) return;
      const url = URL.createObjectURL(blob), link = document.createElement("a");
      link.href = url; link.download = (token.shapeFile || token.rawFile)!.name.replace(/\.[^.]+$/, "") + (format === "stl" ? ".stl" : "-obj.zip");
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { if (active.current) setExportError(format); }
    finally { if (active.current) setExporting(null); }
  }
  return <>
    <div className="mp-image-meta">{imageInfo}<div className="mp-preview-actions mp-token-downloads">
      {imageAction}
      <Button variant="secondary" size="small" disabled={!canExport || !!exporting} onClick={() => void downloadModel("stl")}>{t(exporting === "stl" ? "mpStlGenerating" : "mpExportStl")}</Button>
      <Button variant="secondary" size="small" disabled={!canExport || !!exporting} onClick={() => void downloadModel("obj")}>{t(exporting === "obj" ? "mpObjGenerating" : "mpExportObj")}</Button>
      <a href={originalDownload.url} download={originalDownload.name} title={originalDownload.name}>{t("mpDownload", { extension: /\.([^.]+)$/.exec(originalDownload.name)?.[1].toUpperCase() || "" })}</a>
    </div></div>
    {exportError && <p className="mp-error" role="alert">{t(exportError === "obj" ? "mpObjError" : "mpStlError")}</p>}
    <p className="mp-note">{t("mpObjNote")}</p>
    <div className="mp-token-dimensions">
    <DimensionsHeading>{(captured || token.offline) && <span className={`mp-badge ${captured ? "mp-measured-badge" : "mp-token-badge"}`}>{t(token.runtime ? "mpRuntimeAvailable" : calibrated ? "mpCalibratedEstimate" : fromRaw ? "mpRawTokenEstimate" : "mpOfflineEstimate")}</span>}</DimensionsHeading>
    <TtsDimensionsTable units={ttsUnits} formula={t.text(!captured && assemblyUnits ? "mpTtsAssemblyFormula" : token.standUp ? "mpTokenStandUpOfflineFormula" : "mpTokenOfflineFormula")} />
    {(!fromRaw || token.runtime) && (!assemblyUnits || token.runtime) && <p className="mp-note">{t(token.runtime ? "mpRuntimeDimensions" : calibrated ? "mpCalibratedNote" : token.offline ? "mpOfflineTokenNote" : token.offlineError || "mpOfflineCalculating")}</p>}
    {token.hasAttachments && <p className="mp-note">{t(token.runtime ? "mpAttachedMeasured" : assemblyUnits ? "mpAttachedBoundsEstimated" : "mpAttachedEstimate")}</p>}
    {token.runtime && token.offline && <details><summary>{t("mpCompareOffline")}</summary><div className="mp-table-wrap"><table><thead><tr><th>{t("mpAxis")}</th><th>{t(fromRaw ? "mpRawTokenEstimate" : "mpOfflineEstimate")} (mm)</th><th>{t("mpRuntimeAvailable")} (mm)</th><th>Δ mm</th></tr></thead><tbody>{["X", "Y", "Z"].map((axis, i) => {
      const estimate = estimatedUnits[i];
      const actual = ttsUnits[i];
      return <tr key={axis}><th>{axis}</th><td>{format(estimate === null ? null : estimate * mmPerUnit)}</td><td>{format(actual === null ? null : actual * mmPerUnit)}</td><td>{format(estimate === null || actual === null ? null : (actual - estimate) * mmPerUnit)}</td></tr>;
    })}</tbody></table></div><Formula formula={t.text("mpTokenComparisonFormula")} /></details>}
  </div></>;
}

