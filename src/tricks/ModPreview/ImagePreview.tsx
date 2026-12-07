import { useEffect, useState, type ReactNode } from "react";
import { Button } from "../../components/Button/Button";
import { processing, thumbnailProcessing } from "./workers/client";
import ImageLightbox from "../../components/ImagePreview/ImagePreview";
import { useLocalization } from "../../LocalizationProvider";
import { readImageDpi } from "../CardPrinter/utils/image-dpi";
import { imagePrintSize, printMetrics, type Axes, type ModelReference } from "./model";
import TokenDimensions, { type TokenMeasurements } from "./TokenDimensions";
import type { OfflineToken } from "./offline-token";
import type { AssemblyBounds } from "./assembly-bounds";
import { offlineCardUnits } from "./card-image-scale";
import { measuredModelMetrics, measuredPrintDimensions, type TtsMeasurement } from "./measurements";
import { formatRoundedInteger } from "./display-units";
import DimensionValue from "./DimensionValue";
import TtsDimensionsTable from "./TtsDimensionsTable";
import { DimensionsHeading, useDimensionsScale } from "./DimensionsScale";
import { surfaceMeshFactors } from "./surface-scale";
import Formula from "./Formula";
import DpiDropdown from "../../components/DpiDropdown/DpiDropdown";
import ThumbnailImage from "./ThumbnailImage";
import cardGridToCard from "./assets/card-grid-to-card.png";
import CardPrinterAction from "./CardPrinterAction";
import TokenViewer from "./TokenViewer";
import { useThumbnailVisibility } from "./useThumbnailVisibility";

function useImageSource(file: File, enabled: boolean) {
  const [state, setState] = useState<{ src: string; error: boolean }>({ src: "", error: false });
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false, url = "";
    setState({ src: "", error: false });
    // Browser-supported images can load independently of queued worker jobs.
    const source = ["image/tiff", "image/tif"].includes(file.type.toLowerCase()) || /\.tiff?$/i.test(file.name)
      ? processing.request("image", { file }).then(result => result.source)
      : Promise.resolve(file);
    source.then(source => {
      if (cancelled) return;
      url = URL.createObjectURL(source);
      setState({ src: url, error: false });
    }).catch(() => { if (!cancelled) setState({ src: "", error: true }); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [file, enabled]);
  return state;
}

export function ImageThumbnail({ file }: { file: File }) {
  const { ref, visible } = useThumbnailVisibility();
  const [state, setState] = useState<{ src: string; error: boolean }>({ src: "", error: false });
  useEffect(() => {
    if (!visible) return;
    let cancelled = false, url = "";
    setState({ src: "", error: false });
    thumbnailProcessing.request("imageThumbnail", file).then(blob => {
      if (cancelled) return;
      url = URL.createObjectURL(blob);
      setState({ src: url, error: false });
    }).catch(() => { if (!cancelled) setState({ src: "", error: true }); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [file, visible]);
  const { t } = useLocalization();
  return <ThumbnailImage containerRef={ref} image src={visible ? state.src : ""} pending={visible && !state.src && !state.error} error={visible && state.error} errorLabel={t.text("mpImageError")} />;
}

export default function ImagePreview({ file, columns = 1, rows = 1, token, runtime, assembly, assemblyViewer, cardScale = [1, 1, 1], card = false, deck = false, modelTexture = false, modelFile, surface, onReady }: { file: File; columns?: number; rows?: number; token?: TokenMeasurements; runtime?: TtsMeasurement; assembly?: AssemblyBounds; assemblyViewer?: ReactNode; cardScale?: Axes; card?: boolean; deck?: boolean; modelTexture?: boolean; modelFile?: File; surface?: Pick<ModelReference, "surfaceKind" | "scale" | "tileThickness" | "tileStretch" | "tableKind">; onReady?: () => void }) {
  const { t, locale } = useLocalization();
  const { setAll } = useDimensionsScale();
  const { src, error } = useImageSource(file, true);
  const [pixels, setPixels] = useState<{ width: number; height: number } | null>(null);
  const [dpi, setDpi] = useState<{ x: number; y: number } | null>(null);
  const [dpiStatus, setDpiStatus] = useState<"loading" | "loaded" | "error">("loading");
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [printDpi, setPrintDpi] = useState(300);
  const [slicerUnit, setSlicerUnit] = useState(1);
  const [download, setDownload] = useState("");
  const [offline, setOffline] = useState<OfflineToken | undefined>();
  const [offlineError, setOfflineError] = useState("");
  const [modelSize, setModelSize] = useState<Axes | null>(null);
  const shapeFile = token?.shapeFile;
  const rawFile = token?.rawFile;
  const scaleKey = token?.scale.join(",");
  const isToken = !!token;
  useEffect(() => {
    let cancelled = false;
    setDpi(null);
    setDpiStatus("loading");
    setPrintDpi(300);
    readImageDpi(file).then(value => {
      if (cancelled) return;
      setDpi(value);
      setDpiStatus("loaded");
    }).catch(() => {
      if (!cancelled) setDpiStatus("error");
    });
    return () => { cancelled = true; };
  }, [file]);
  useEffect(() => { if (error) onReady?.(); }, [error, onReady]);
  useEffect(() => {
    setOffline(undefined); setOfflineError("");
    if (!token) return;
    if (!shapeFile && !rawFile) { setOfflineError("mpOfflineMissingShape"); return; }
    let cancelled = false;
    processing.request("token", { file: shapeFile, settings: { scale: token.scale, thickness: token.thickness, standUp: token.standUp, mergeDistance: token.mergeDistance }, rawFile }).then(result => {
      if (!cancelled) setOffline(result);
    }).catch(error => { if (!cancelled) setOfflineError(error instanceof Error && ["mpOfflineNoContour", "mpOfflineMissingShape"].includes(error.message) ? error.message : "mpImageError"); });
    return () => { cancelled = true; };
  }, [isToken, shapeFile, rawFile, scaleKey, token?.thickness, token?.standUp, token?.mergeDistance]);
  useEffect(() => { const url = URL.createObjectURL(file); setDownload(url); return () => URL.revokeObjectURL(url); }, [file]);
  useEffect(() => {
    let cancelled = false;
    setModelSize(null);
    if (!modelTexture || !modelFile) return;
    processing.request("modelSize", modelFile).then(size => { if (!cancelled) setModelSize(size); }).catch(() => { if (!cancelled) setModelSize(null); });
    return () => { cancelled = true; };
  }, [modelTexture, modelFile]);
  const format = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 2 });
  const formattedDpi = dpi ? { x: formatRoundedInteger(dpi.x, locale), y: formatRoundedInteger(dpi.y, locale) } : null;
  const originalPrintDpi = dpi?.x ?? 72;
  const cell = pixels && imagePrintSize(pixels.width, pixels.height, columns, rows, printDpi);
  const measured = runtime && measuredPrintDimensions(runtime, 1);
  const cardUnits = pixels && card ? offlineCardUnits(pixels, columns, rows, cardScale) : null;
  const usingMeasured = !!measured;
  const modelMetrics = modelTexture && modelSize ? runtime ? measuredModelMetrics(modelSize, runtime, 25.4, slicerUnit) : printMetrics(modelSize, cardScale, 25.4, slicerUnit) : null;
  // Match the width/depth/thickness axis order used by image previews.
  const modelUnits = modelMetrics ? [modelMetrics.units[0], modelMetrics.units[2], modelMetrics.units[1]] : null;
  const slicerPercent = modelMetrics ? [modelMetrics.percent[0], modelMetrics.percent[2], modelMetrics.percent[1]] : undefined;
  const assemblyUnits = assembly?.complete ? [assembly.units[0], assembly.units[2], assembly.units[1]] : null;
  const objectDimensions = usingMeasured ? measured
    : assemblyUnits ? { units: assemblyUnits }
    : cardUnits ? { units: [cardUnits.width, cardUnits.height, null] }
    : modelUnits ? { units: modelUnits } : null;
  // Use unscaled object dimensions so repeated clicks do not compound the scale.
  const widthUnits = objectDimensions?.units[0];
  const heightUnits = objectDimensions?.units[1];
  const widthScale = cell && widthUnits ? cell.width / (widthUnits * 25.4) * 100 : null;
  const heightScale = cell && heightUnits ? cell.height / (heightUnits * 25.4) * 100 : null;
  const canMatchImageSize = !failed && widthScale !== null && heightScale !== null
    && Number.isFinite(widthScale) && widthScale > 0 && Number.isFinite(heightScale) && heightScale > 0;
  const surfaceFactors = pixels && surface ? surfaceMeshFactors(surface, pixels.width, pixels.height) : null;
  const dimensionsFormula = !usingMeasured && assemblyUnits ? t.text("mpTtsAssemblyFormula") : card ? t.text("mpTtsCardFormula")
    : usingMeasured ? t.text("mpTtsMeasuredImageFormula")
    : t.text("mpTtsTextureModelFormula");
  const cardFormulaGrids = card && pixels ? [{
    formula: t.text("mpTtsCardFormulaX"),
    values: t.text("mpTtsCardValuesFormulaX", { jsonScaleX: cardScale[0], pixelRatio: (pixels.width / columns) / (pixels.height / rows) }),
  }, {
    formula: t.text("mpTtsCardFormulaY"),
    values: t.text("mpTtsCardValuesFormulaY", { jsonScaleZ: cardScale[2] }),
  }] : undefined;
  const imageInfo = pixels && !failed && <p className="mp-image-pixels">{pixels.width} × {pixels.height} px · {dpiStatus === "error" ? t("mpDpiReadError") : dpiStatus === "loading" ? t("mpDpiLoading") : formattedDpi ? `${formattedDpi.x}${formattedDpi.x === formattedDpi.y ? "" : ` × ${formattedDpi.y}`} ${t("mpDpi")}` : t("mpDpiUnavailable")}</p>;
  return <div className="mp-image-details">
    {assemblyViewer || (token && <TokenViewer token={{ ...token, offline }} textureSrc={src} />)}
    {error || failed ? <p role="alert" className="mp-error">{t("mpImageError")}</p> : src ? token ? <img hidden src={src} alt="" onLoad={e => { setPixels({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight }); onReady?.(); }} onError={() => { setFailed(true); onReady?.(); }} /> : <Button variant="unstyled" className="mp-image-preview" aria-label={t.text("mpExpandImage")} onClick={() => setExpanded(true)}><img src={src} alt={file.name} onLoad={e => { setPixels({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight }); onReady?.(); }} onError={() => { setFailed(true); onReady?.(); }} /></Button> : <p role="status">{t("processing")}</p>}
    {expanded && src && <ImageLightbox src={src} alt={file.name} closeLabel={t.text("mpCloseImage")} onClose={() => setExpanded(false)} />}
    {token ? <TokenDimensions token={{ ...token, offline, offlineError }} image={file} originalDownload={{ url: download, name: file.name }} imageInfo={imageInfo} imageAction={<CardPrinterAction file={file} columns={columns} rows={rows} />} /> : <div className="mp-image-meta">
      {imageInfo}
      <div className="mp-preview-actions mp-image-actions"><CardPrinterAction file={file} columns={columns} rows={rows} /><Button as="a" size="small" variant="secondary" href={download} download={file.name} title={file.name}>{t("mpDownload", { extension: /\.([^.]+)$/.exec(file.name)?.[1].toUpperCase() || "" })}</Button></div>
    </div>}
    {!token && (pixels || modelTexture) && (objectDimensions || surface || modelTexture) && <div className="mp-object-dimensions mp-dimensions-wrapper">
      <DimensionsHeading>{objectDimensions && <span className={`mp-badge ${usingMeasured ? "mp-measured-badge" : "mp-token-badge"}`}>{t(usingMeasured ? "mpRuntimeAvailable" : "mpOfflineEstimate")}</span>}</DimensionsHeading>
      {objectDimensions ? <TtsDimensionsTable matchPrintSize={{
        disabled: !canMatchImageSize,
        title: t.text(canMatchImageSize ? "mpMatchImageSizeHelp" : "mpMatchImageSizeUnavailable"),
        onClick: () => { if (canMatchImageSize && widthScale !== null && heightScale !== null) setAll([widthScale, heightScale, (widthScale + heightScale) / 2]); },
      }} units={objectDimensions.units} slicerPercent={slicerPercent} formula={dimensionsFormula} formulaGrids={cardFormulaGrids} formulaContent={card && !usingMeasured && <img className="mp-card-formula-image" src={cardGridToCard} alt={t.text("mpOfflineCardDiagramAlt")} />} /> : <p className="mp-note">{t(modelTexture ? "mpModelTextureMissingBounds" : "mpSurfaceBaseMissing")}</p>}
      {modelMetrics && <><p className="mp-note">{t("mpSlicerNote")}</p><div className="mp-settings"><label>{t("mpSlicerUnit")}<input type="number" min="0.001" step="any" value={slicerUnit} onChange={e => { const n = e.target.valueAsNumber; if (n > 0 && Number.isFinite(n)) setSlicerUnit(n); }} /></label></div></>}
      {surface && <p className="mp-note">{surfaceFactors ? t(surface.surfaceKind === "tile" ? "mpTileFactors" : "mpBoardFactors", { x: format(surfaceFactors[0]), y: format(surfaceFactors[1]), z: format(surfaceFactors[2]) }) : t("mpSurfaceSettingsMissing")}</p>}
      {deck && usingMeasured && <p className="mp-note">{t("mpMeasuredDeckNote")}</p>}
      {surface && !usingMeasured && <p className="mp-note">{t("mpSurfaceRuntimeNote")}</p>}
    </div>}
    {!token && pixels && !failed && <div className="mp-dimensions-wrapper">
      <h3>{t("mpSourceImageDimensions")}</h3>
      <div className="mp-table-wrap mp-image-table-wrap"><table className="mp-image-measures"><thead><tr><th>{t("mpUnit")}</th><th>{t("mpWidth")}</th><th aria-hidden="true"></th><th>{t("mpHeight")}</th></tr></thead><tbody>
        <tr><th className="mp-image-unit">mm</th><td><DimensionValue value={cell!.width} unit="mm" /></td><td className="mp-measure-separator">&times;</td><td><DimensionValue value={cell!.height} unit="mm" /></td></tr>
        <tr><th className="mp-image-unit">in</th><td><DimensionValue value={cell!.width / 25.4} unit="in" /></td><td className="mp-measure-separator">&times;</td><td><DimensionValue value={cell!.height / 25.4} unit="in" /></td></tr>
        <tr>
          <th className="mp-image-unit">{t("mpImageGrid")}</th><td>{columns}</td><td className="mp-measure-separator">&times;</td><td>{rows}</td>
        </tr>
      </tbody></table></div>
      <div className="mp-image-settings"><span>{t("mpImageDpi")}</span><DpiDropdown value={printDpi} defaultValue={originalPrintDpi} onChange={setPrintDpi} resetLabel={t.text("mpResetDpi", { dpi: formatRoundedInteger(originalPrintDpi, locale) })} originalLabel={t.text("mpDpiOriginal")} estimatedLabel={t.text("mpDpiEstimated")} /></div>
      <Formula formula={t.text("mpCardPrintFormula")}><p className="mp-note">{t("mpImageSizeNote")}</p></Formula>
    </div>}
  </div>;
}
