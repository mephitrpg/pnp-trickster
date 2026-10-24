import { useEffect, useRef, useState } from "react";
import { processing } from "./workers/client";
import ImageLightbox from "../../components/ImageLightbox";
import { useLocalization } from "../../LocalizationProvider";
import { readImageDpi } from "../CardPrinter/utils/image-dpi";
import { imagePrintSize, type Axes } from "./model";
import TokenDimensions, { type TokenMeasurements } from "./TokenDimensions";
import type { OfflineToken } from "./offline-token";
import { tokenImageScalePercent } from "./token-image-scale";
import { offlineCardReference } from "./card-image-scale";
import { measuredPrintDimensions, type TtsMeasurement } from "./measurements";
import { formatInchDecimal, formatInchFraction, formatRoundedInteger, formatRoundedMillimeters } from "./display-units";

function useImageSource(file: File, enabled: boolean) {
  const [state, setState] = useState<{ src: string; error: boolean }>({ src: "", error: false });
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false, url = "";
    setState({ src: "", error: false });
    processing.request("image", { file }).then(({ source }) => {
      if (cancelled) return;
      url = URL.createObjectURL(source);
      setState({ src: url, error: false });
    }).catch(() => { if (!cancelled) setState({ src: "", error: true }); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [file, enabled]);
  return state;
}

export function ImageThumbnail({ file, renderCycle = 0, onReady = () => {} }: { file: File; renderCycle?: number; onReady?: () => void }) {
  const image = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);
  const { src, error } = useImageSource(file, true);
  const onReadyRef = useRef(onReady);
  const readyCycle = useRef(-1);
  const { t } = useLocalization();
  const markReady = () => {
    if (readyCycle.current === renderCycle) return;
    readyCycle.current = renderCycle;
    onReadyRef.current();
  };
  useEffect(() => { onReadyRef.current = onReady; }, [onReady]);
  useEffect(() => {
    if (error || failed || (src && image.current?.complete)) markReady();
  }, [error, failed, src, renderCycle]);
  return <span className="mp-thumbnail mp-image-thumbnail">{error || failed ? <span>{t("mpImageError")}</span> : src ? <img ref={image} src={src} alt="" loading="eager" onLoad={markReady} onError={() => { setFailed(true); markReady(); }} /> : <span>▧</span>}</span>;
}

export default function ImagePreview({ file, columns: initialColumns = 1, rows: initialRows = 1, token, runtime, cardScale = [1, 1, 1], onUseScaleReference, onReady }: { file: File; columns?: number; rows?: number; token?: TokenMeasurements; runtime?: TtsMeasurement; cardScale?: Axes; onUseScaleReference: (value: number) => void; onReady?: () => void }) {
  const { t, locale } = useLocalization();
  const { src, error } = useImageSource(file, true);
  const [pixels, setPixels] = useState<{ width: number; height: number } | null>(null);
  const [dpi, setDpi] = useState<{ x: number; y: number } | null>(null);
  const [dpiStatus, setDpiStatus] = useState<"loading" | "loaded" | "error">("loading");
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [mmPerUnit, setMmPerUnit] = useState(25.4);
  const [columns, setColumns] = useState(initialColumns), [rows, setRows] = useState(initialRows);
  const [download, setDownload] = useState("");
  const MeasurementContainer = token ? "details" : "div";
  const [offline, setOffline] = useState<OfflineToken | undefined>();
  const [offlineError, setOfflineError] = useState("");
  const shapeFile = token?.shapeFile;
  const rawFile = token?.rawFile;
  const scaleKey = token?.scale.join(",");
  const isToken = !!token;
  useEffect(() => {
    let cancelled = false;
    setDpi(null);
    setDpiStatus("loading");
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
  const format = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 2 });
  const formatMm = (n: number) => formatRoundedMillimeters(n, locale);
  const formattedDpi = dpi ? { x: formatRoundedInteger(dpi.x, locale), y: formatRoundedInteger(dpi.y, locale) } : null;
  const size = pixels && imagePrintSize(pixels.width, pixels.height);
  const cell = pixels && imagePrintSize(pixels.width, pixels.height, columns, rows);
  const measured = runtime && measuredPrintDimensions(runtime, mmPerUnit);
  const scaleReference = measured && columns === initialColumns && rows === initialRows
    ? { width: measured.mm[0], height: measured.mm[1] }
    : pixels ? offlineCardReference(pixels, columns, rows, cardScale, mmPerUnit) : null;
  const scalePercent = cell && scaleReference ? tokenImageScalePercent(cell, scaleReference) : null;
  return <div className="mp-image-details">
    {error || failed ? <p role="alert" className="mp-error">{t("mpImageError")}</p> : src ? <button type="button" className="mp-image-preview" aria-label={t.text("mpExpandImage")} onClick={() => setExpanded(true)}><img src={src} alt={file.name} onLoad={e => { setPixels({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight }); onReady?.(); }} onError={() => { setFailed(true); onReady?.(); }} /></button> : <p role="status">{t("processing")}</p>}
    {expanded && src && <ImageLightbox src={src} alt={file.name} closeLabel={t.text("mpCloseImage")} onClose={() => setExpanded(false)} />}
    <div className="mp-preview-actions"><a href={download} download={file.name}>{t("mpDownload")}</a></div>
    {pixels && !failed && <>
      <p className="mp-image-pixels">{pixels.width} × {pixels.height} px · {dpiStatus === "error" ? t("mpDpiReadError") : dpiStatus === "loading" ? t("mpDpiLoading") : formattedDpi ? `${formattedDpi.x}${formattedDpi.x === formattedDpi.y ? "" : ` × ${formattedDpi.y}`} ${t("mpDpi")}` : t("mpDpiUnavailable")}</p>
      {token && <TokenDimensions token={{ ...token, offline, offlineError }} mmPerUnit={mmPerUnit} onMmPerUnitChange={setMmPerUnit} />}
      {!token && measured && <div className="mp-runtime-measurements">
        <h3>{t("mpRuntimeTitle")}</h3><span className="mp-badge mp-measured-badge">{t("mpRuntimeAvailable")}</span>
        <div className="mp-table-wrap"><table><thead><tr><th>{t("mpAxis")}</th><th>{t("mpTtsUnits")}</th><th>mm</th><th>{t("mpInches")}</th></tr></thead><tbody>
          {["X", "Y", "Z"].map((axis, i) => <tr key={axis}><th>{axis}</th><td>{format(measured.units[i])}</td><td>{format(measured.mm[i])}</td><td>{format(measured.mm[i] / 25.4)}</td></tr>)}
        </tbody></table></div><p className="mp-note">{t("mpMeasuredImageNote")}</p><p className="mp-note">{t("mpTokenAxes")}</p>
        <label>{t("mpConversion")}<input type="number" min="0.001" step="any" value={mmPerUnit} onChange={event => { const value = event.target.valueAsNumber; if (value > 0 && Number.isFinite(value)) setMmPerUnit(value); }} /></label>
      </div>}
      <MeasurementContainer className={token ? "mp-source-image-dimensions" : undefined}>
      {token && <summary>{t("mpSourceImageDimensions")}</summary>}
      <h3>{t("mpDimensions")}</h3>
      <div className="mp-table-wrap"><table className="mp-image-measures"><thead><tr><th>{t("mpImagePart")}</th><th>{t("mpUnit")}</th><th>{t("mpWidth")}</th><th>{t("mpHeight")}</th></tr></thead><tbody>
        <tr><th rowSpan={3}>{t("mpWholeImage")}</th><th className="mp-image-unit">mm</th><td>{formatMm(size!.width)}</td><td>{formatMm(size!.height)}</td></tr>
        <tr><th className="mp-image-unit">{t("mpDecimalInch")}</th><td>{formatInchDecimal(size!.width / 25.4, locale)}</td><td>{formatInchDecimal(size!.height / 25.4, locale)}</td></tr>
        <tr><th className="mp-image-unit">{t("mpFractionalInch")}</th><td>{formatInchFraction(size!.width / 25.4, locale)}</td><td>{formatInchFraction(size!.height / 25.4, locale)}</td></tr>
        {(columns > 1 || rows > 1) && <><tr><th rowSpan={3}>{t("mpCellSize")}</th><th className="mp-image-unit">mm</th><td>{formatMm(cell!.width)}</td><td>{formatMm(cell!.height)}</td></tr>
        <tr><th className="mp-image-unit">{t("mpDecimalInch")}</th><td>{formatInchDecimal(cell!.width / 25.4, locale)}</td><td>{formatInchDecimal(cell!.height / 25.4, locale)}</td></tr>
        <tr><th className="mp-image-unit">{t("mpFractionalInch")}</th><td>{formatInchFraction(cell!.width / 25.4, locale)}</td><td>{formatInchFraction(cell!.height / 25.4, locale)}</td></tr></>}
      </tbody></table></div>
      {!token && <div className="mp-preview-actions mp-set-scale-action"><button type="button" disabled={scalePercent === null || failed || error} onClick={() => onUseScaleReference(scalePercent!)}>{t("mpSetScaleFromCard")}</button></div>}
      {!token && <p className="mp-note" role="status">{scalePercent === null ? t("mpCardMeasurementNeeded") : t("mpCardScaleExample", { width: format(cell!.width), height: format(cell!.height), referenceWidth: format(scaleReference!.width), referenceHeight: format(scaleReference!.height), percent: format(scalePercent) })}</p>}
      <div className="mp-settings">
        {!token && <label>{t("mpConversion")}<input type="number" min="0.001" step="any" value={mmPerUnit} onChange={event => { const value = event.target.valueAsNumber; if (value > 0 && Number.isFinite(value)) setMmPerUnit(value); }} /></label>}
        <label>{t("mpImageColumns")}<input type="number" min="1" step="1" value={columns} onChange={e => { const n = e.target.valueAsNumber; if (Number.isInteger(n) && n > 0) setColumns(n); }} /></label>
        <label>{t("mpImageRows")}<input type="number" min="1" step="1" value={rows} onChange={e => { const n = e.target.valueAsNumber; if (Number.isInteger(n) && n > 0) setRows(n); }} /></label>
      </div>
      <p className="mp-note">{t(token ? "mpTokenSizeNote" : "mpImageSizeNote")}</p>
      </MeasurementContainer>
    </>}
  </div>;
}
