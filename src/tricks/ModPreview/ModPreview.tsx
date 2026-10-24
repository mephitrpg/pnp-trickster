import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocalization } from "../../LocalizationProvider";
import ModelViewer from "./ModelViewer";
import RuntimeBounds from "./RuntimeBounds";
import ImagePreview, { ImageThumbnail } from "./ImagePreview";
import ScaleReference from "./ScaleReference";
import { createThumbnailer } from "./geometry";
import { findMeasurement, findCalibratedMeasurement, mergeMeasurements, measuredModelMetrics, type TtsMeasurement } from "./measurements";
import { processing } from "./workers/client";
import { useAutomaticMeasurements } from "./useAutomaticMeasurements";
import { assetType, compareAssetSources, inspectFolder, isColliderFile, isImageFile, isModelFile, matchImages, matchRawTextures, printMetrics, type Axes, type ModelReference, type TtsObjectKind } from "./model";
import "./styles.css";

type Thumbnailer = ReturnType<typeof createThumbnailer>;
type Entry = ModelReference & { candidates: File[]; file?: File; status: string; local?: boolean };
const pathOf = (file: File) => file.webkitRelativePath || file.name;
const directoryProps = { webkitdirectory: "", directory: "" };
const localEntry = (file: File): Entry => ({ id: pathOf(file), name: file.name, url: pathOf(file), role: isImageFile(file) ? "image" : "mesh", scale: [1, 1, 1], count: 1, candidates: [file], file, status: "found", local: true });
const thumbnailKey = (entry: Pick<Entry, "id" | "file" | "scale">) => `${entry.id}\u0000${entry.file ? pathOf(entry.file) : ""}\u0000${entry.scale.join(",")}`;

function AssetTypeBadge({ entry }: { entry: ModelReference }) {
  const { t } = useLocalization();
  const token = entry.imageType === "token";
  return <span className="mp-badge mp-type-badge">{t(token ? "mpTokenImage" : entry.role === "image" ? "mpImage" : entry.role === "collider" ? "mpCollider" : "mpMesh")}</span>;
}

function ContextBadges({ entry }: { entry: ModelReference }) {
  const { t } = useLocalization();
  const typeLabels: Record<TtsObjectKind, string> = { object: "mpTtsObject", deck: "mpDeck", generic: "mpGeneric", figurine: "mpFigurine", dice: "mpDice", coin: "mpCoin", board: "mpBoard", chip: "mpChip", bag: "mpBag", infinite: "mpInfinite" };
  const type = entry.ttsObjectKind || (entry.containerKind === "deck" ? "deck" : entry.containerKind === "bag" ? "bag" : undefined);
  return <>{type && <span className="mp-badge mp-context-badge">{t(typeLabels[type])}</span>}{entry.contained && <span className="mp-badge mp-context-badge">{t("mpContained")}</span>}</>;
}

function Thumbnail({ file, scale, thumbnails, renderCycle, onReady }: { file?: File; scale: Axes; thumbnails: Thumbnailer; renderCycle: number; onReady: () => void }) {
  const image = useRef<HTMLImageElement>(null);
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);
  const onReadyRef = useRef(onReady);
  const readyCycle = useRef(-1);
  const { t } = useLocalization();
  const markReady = useCallback(() => {
    if (readyCycle.current === renderCycle) return;
    readyCycle.current = renderCycle;
    onReadyRef.current();
  }, [renderCycle]);
  useEffect(() => { onReadyRef.current = onReady; }, [onReady]);
  useEffect(() => {
    setSrc(""); setFailed(false);
    if (!file) { markReady(); return; }
    let cancelled = false;
    thumbnails.render(file, scale).then(url => { if (!cancelled) setSrc(url); }).catch(() => { if (!cancelled) { setFailed(true); markReady(); } });
    return () => { cancelled = true; };
  }, [file, scale, thumbnails, markReady]);
  useEffect(() => {
    if (failed || (src && image.current?.complete)) markReady();
  }, [failed, src, markReady]);
  return <span className="mp-thumbnail">{src ? <img ref={image} src={src} alt="" loading="eager" onLoad={markReady} onError={() => { setFailed(true); markReady(); }} /> : <span>{failed ? t("mpThumbError") : file ? "◇" : "⌕"}</span>}</span>;
}

export default function ModPreview() {
  const { t, locale } = useLocalization();
  const [jsonFiles, setJsonFiles] = useState<File[]>([]);
  const [jsonTitles, setJsonTitles] = useState<Record<string, string>>({});
  const [jsonPath, setJsonPath] = useState("");
  const [title, setTitle] = useState("");
  const [references, setReferences] = useState<ModelReference[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [rawTextures, setRawTextures] = useState<File[]>([]);
  const [mode, setMode] = useState<"mod" | "folder" | null>(null);
  const [folderName, setFolderName] = useState("");
  const folderInput = useRef<HTMLInputElement>(null);
  const [assigned, setAssigned] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState("");
  const initialSelectionPending = useRef(false);
  const [initialLoadComplete, setInitialLoadComplete] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [thumbnailCycle, setThumbnailCycle] = useState(0);
  const [renderedThumbnails, setRenderedThumbnails] = useState<Set<string>>(() => new Set());
  const [renderedPreviewKey, setRenderedPreviewKey] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [kind, setKind] = useState("images");
  const [large, setLarge] = useState(false);
  const [tokenScalePercent, setTokenScalePercent] = useState(100);
  const [scaleReferenceSelection, setScaleReferenceSelection] = useState<{ id: string; scalePercent: number } | null>(null);
  const [automaticMeasurements, setAutomaticMeasurements] = useState(false);
  const { measurements, setMeasurements, liveMeasurements, measuring, measurementError, setMeasurementError, resetMeasurements, measurementRevision } = useAutomaticMeasurements(mode === "mod" && automaticMeasurements, jsonPath);
  const runningModDetected = automaticMeasurements && liveMeasurements !== null;
  const runningModStatus = runningModDetected ? "mpRunningModDetected" : !automaticMeasurements ? "mpRunningModDetectionDisabled" : "mpDetectingRunningMod";
  const [thumbnails] = useState(createThumbnailer);
  const request = useRef(0);
  useEffect(() => () => { request.current++; thumbnails.dispose(); processing.dispose(); }, [thumbnails]);
  const beginThumbnailRender = useCallback(() => {
    setRenderedThumbnails(new Set());
    setThumbnailCycle(current => current + 1);
  }, []);
  const [matches, setMatches] = useState<{ references: ModelReference[]; files: File[]; candidates: number[][] }>();
  useEffect(() => {
    if (mode !== "mod" || !references.length) return;
    let cancelled = false;
    processing.request("match", { references, files: files.map(file => ({ name: file.name })) }).then(candidates => {
      if (!cancelled) setMatches({ references, files, candidates });
    }).catch(() => {
      if (!cancelled) { setReferences([]); setSelected(""); setError("mpInvalidJson"); }
    });
    return () => { cancelled = true; };
  }, [references, files, mode]);
  const matching = mode === "mod" && references.length > 0 && (matches?.references !== references || matches.files !== files);
  const entries = useMemo<Entry[]>(() => {
    if (mode === "folder") return files.map(localEntry);
    if (references.length && (matches?.references !== references || matches.files !== files)) return [];
    const byPath = new Map(files.map(file => [pathOf(file), file]));
    const matched = references.map((ref, index) => {
      const candidates = matches!.candidates[index].map(index => files[index]);
      const assignedFile = byPath.get(assigned[ref.id]);
      const acceptsManualFile = ref.role === "image" ? isImageFile : ref.role === "collider" ? isColliderFile : isModelFile;
      const manual = assignedFile && acceptsManualFile(assignedFile) ? assignedFile : undefined;
      const file = manual || (candidates.length === 1 ? candidates[0] : undefined);
      return { ...ref, candidates, file, status: file ? "found" : candidates.length > 1 ? "ambiguous" : "missing" };
    });
    return matched;
  }, [references, files, assigned, mode, matches]);
  const visible = entries.filter(entry => (filter === "all" || entry.status === filter) && (kind === "all" || kind === assetType(entry)) && `${entry.name} ${entry.url} ${entry.file?.name || ""}`.toLowerCase().includes(query.toLowerCase())).sort(compareAssetSources);
  const visibleThumbnailKeys = visible.map(thumbnailKey);
  const allVisibleThumbnailsRendered = visibleThumbnailKeys.every(key => renderedThumbnails.has(key));
  const firstVisibleThumbnailRendered = !visibleThumbnailKeys.length || renderedThumbnails.has(visibleThumbnailKeys[0]);
  useEffect(() => {
    if (!initialSelectionPending.current || mode !== "mod" || matching || !entries.length || !firstVisibleThumbnailRendered) return;
    if (visible.length) setSelected(visible[0].id);
    initialSelectionPending.current = false;
  }, [mode, matching, entries.length, firstVisibleThumbnailRendered, visible]);
  const entry = entries.find(item => item.id === selected);
  const processingItems = busy || matching;
  const previewKey = entry?.file ? `${entry.id}\u0000${pathOf(entry.file)}\u0000${measurementRevision}` : "";
  const previewRendered = !previewKey || renderedPreviewKey === previewKey;
  const loading = processingItems || (!!mode && (!allVisibleThumbnailsRendered || !previewRendered));
  useEffect(() => {
    if (initialLoadComplete || !mode || loading || busy || matching) return;
    const hasInitialSelection = mode === "folder" ? !!selected || !entries.length : !!selected || !visible.length;
    if (hasInitialSelection && (mode === "folder" || !!jsonPath)) setInitialLoadComplete(true);
  }, [initialLoadComplete, mode, loading, busy, matching, selected, entries.length, visible.length, jsonPath]);
  const markThumbnailRendered = useCallback((key: string, cycle: number) => {
    if (cycle !== thumbnailCycle) return;
    setRenderedThumbnails(current => {
      if (current.has(key)) return current;
      const next = new Set(current); next.add(key);
      return next;
    });
  }, [thumbnailCycle]);
  const markPreviewRendered = useCallback(() => {
    if (previewKey) setRenderedPreviewKey(previewKey);
  }, [previewKey]);
  const scaleReference = entries.find(item => item.id === scaleReferenceSelection?.id);
  const counts = { total: entries.length, found: entries.filter(e => e.status === "found").length, missing: entries.filter(e => e.status === "missing").length, ambiguous: entries.filter(e => e.status === "ambiguous").length };
  const measuredEntry = entry ? findMeasurement(entry, measurements) : undefined;
  const containedEntry = entry?.guids?.some(guid => liveMeasurements?.contained?.some(item => item.guid === guid));
  const calibratedEntry = entry && !measuredEntry ? findCalibratedMeasurement(entry, measurements) : undefined;
  const shapeCandidates = entry?.imageType === "token" ? matchImages(entry.tokenShapeUrl || entry.url, files) : [];
  const shapeFile = entry?.tokenShapeUrl === entry?.url && entry?.file ? entry.file : shapeCandidates.length === 1 ? shapeCandidates[0] : undefined;
  const rawCandidates = entry?.imageType === "token" ? matchRawTextures(entry.tokenShapeUrl || entry.url, rawTextures) : [];
  const rawFile = rawCandidates.length === 1 ? rawCandidates[0] : undefined;
  async function importMeasurements(file: File, token: number) {
    setMeasurementError("");
    try { const next = await processing.request("measurements", file); if (token === request.current) setMeasurements(current => mergeMeasurements(current, next)); }
    catch { if (token === request.current) setMeasurementError("mpInvalidMeasurements"); }
  }
  async function openJson(file: File) {
    const token = ++request.current;
    setBusy(true); beginThumbnailRender(); setRenderedPreviewKey(""); setError(""); setReferences([]); setSelected(""); initialSelectionPending.current = true; setAssigned({}); setTitle(""); setJsonPath(pathOf(file));
    setScaleReferenceSelection(null); setTokenScalePercent(100);
    try {
      const { references: refs, title } = await processing.request("save", file);
      if (token !== request.current) return;
      setReferences(refs); setTitle(title); setJsonTitles(current => ({ ...current, [pathOf(file)]: title }));
    } catch { if (token === request.current) setError("mpInvalidJson"); }
    finally { if (token === request.current) setBusy(false); }
  }
  async function openFolder(chosen: File[]) {
    if (!chosen.length) return;
    const folderRequest = ++request.current;
    const folder = inspectFolder(chosen);
    const assets = [...folder.models, ...folder.images];
    if (folder.mode !== "mod") setAutomaticMeasurements(false);
    setRawTextures(folder.rawTextures);
    setMode(folder.mode); setFolderName(folder.name); setFiles(assets); setJsonFiles(folder.jsonFiles); setJsonTitles({}); setInitialLoadComplete(false);
    setReferences([]); setAssigned({}); setSelected(""); setJsonPath(""); setError(""); setBusy(false); beginThumbnailRender(); setRenderedPreviewKey("");
    setScaleReferenceSelection(null); setTokenScalePercent(100);
    setQuery(""); setFilter("all"); setKind("images"); setTitle(folder.name);
    const savedMeasurements = chosen.find(file => file.name === "tts-measurements.json");
    if (savedMeasurements) await importMeasurements(savedMeasurements, folderRequest);
    if (folderRequest !== request.current) return;
    if (folder.mode === "mod") {
      await openJson(folder.jsonFiles[0]);
      const jsonRequest = request.current;
      void Promise.all(folder.jsonFiles.slice(1).map(async file => {
        try { return [pathOf(file), await processing.request("title", file)] as const; }
        catch { return [pathOf(file), undefined] as const; }
      })).then(titles => {
        if (jsonRequest !== request.current) return;
        const resolvedTitles: Record<string, string> = {};
        for (const [path, title] of titles) if (title) resolvedTitles[path] = title;
        setJsonTitles(current => ({ ...current, ...resolvedTitles }));
      });
    }
    else setSelected(folder.images[0] ? pathOf(folder.images[0]) : assets[0] ? pathOf(assets[0]) : "");
  }
  return <section className="tool-page mp-page">
    <header className="mp-header">
      <div className="mp-header-intro"><p className="eyebrow">{t("mpEyebrow")}</p><h1>Mod Preview</h1><p className="lede">{t("mpIntro")}</p></div>
    </header>
    <div className="mp-import panel">
      <div className="mp-actions">
        <label className="action-button">{t(mode ? "mpChangeFolder" : "mpOpenFolder")}<input ref={folderInput} type="file" multiple {...directoryProps} onChange={event => { void openFolder(Array.from(event.target.files || [])); event.target.value = ""; }} /></label>
      </div>
      <p>{t("mpHelp")}</p><small>{t("mpLocal")}</small>
      {jsonFiles.length > 1 && <label className="mp-mod-select">{t("mpChooseMod")}<select value={jsonPath} onChange={event => { const file = jsonFiles.find(file => pathOf(file) === event.target.value); if (file) void openJson(file); }}>{jsonFiles.map(file => { const path = pathOf(file), name = jsonTitles[path]; return <option key={path} value={path}>{name && name !== file.name ? `${path} — ${name}` : path}</option>; })}</select></label>}
      {jsonFiles.length === 1 && <p className="mp-detected-json">{t("mpDetectedJson")}: {jsonPath}</p>}
    </div>
    {mode && <div className="mp-measurement-modes panel" role="group" aria-label={t.text("mpMeasurementMode")}>
      <section className={`mp-measurement-mode mp-print-reference${!automaticMeasurements ? " is-selected" : ""}`} aria-label={t.text("mpScaleReference")}>
        <h2><label className="mp-measurement-mode-selector">
          <input type="radio" name="mp-measurement-mode" value="reference" checked={!automaticMeasurements} onChange={() => setAutomaticMeasurements(false)} />
          <span>{t("mpScaleReference")}</span>
        </label></h2>
        <ScaleReference reference={scaleReference} imageScalePercent={scaleReferenceSelection?.scalePercent ?? 100} value={tokenScalePercent} onChange={value => { setAutomaticMeasurements(false); setTokenScalePercent(value); }} />
      </section>
      <section className={`mp-measurement-mode mp-runtime-measurements${automaticMeasurements ? " is-selected" : ""}${mode !== "mod" ? " is-unavailable" : ""}`} aria-label={t.text("mpRuntimeTitle")}>
        <h2><label className="mp-measurement-mode-selector">
          <input type="radio" name="mp-measurement-mode" value="measured" checked={automaticMeasurements} disabled={mode !== "mod"} onChange={() => setAutomaticMeasurements(true)} />
          <span>{t("mpRuntimeTitle")}</span>
          <span className={`mp-measurement-spinner${automaticMeasurements && measuring ? " is-active" : ""}`} aria-hidden="true" />
        </label></h2>
        {mode === "mod" ? <>
        <p>{t(import.meta.env.DEV ? "mpRuntimeAutoHelp" : "mpRuntimeSavedHelp")}</p>
        <p className={`mp-measurement-status${!automaticMeasurements ? " is-disabled" : runningModDetected ? " is-online" : " is-offline"}`} role="status">{t(runningModStatus)}</p>
        <div className="mp-measurement-actions">
        <button type="button" className="action-button secondary" onClick={resetMeasurements}>{t("mpRecalculate")}</button>
        </div>
        <p className="mp-note">{t("mpRecalculateHelp")}</p>
        {measurements && <p role="status">{t("mpMeasurementsLoaded", { count: measurements.objects.length, matched: entries.filter(ref => findMeasurement(ref, measurements)).length })}</p>}
        <p className="mp-note">{t("mpRuntimeObserverHelp")}</p>
        {!!liveMeasurements?.contained?.length && <p className="mp-note">{t("mpContainedMeasurements", { count: liveMeasurements.contained.length })}</p>}
        {!!liveMeasurements?.errors?.length && <details><summary>{t("mpMeasurementErrors", { count: liveMeasurements.errors.length })}</summary>
          <ul>{liveMeasurements.errors.map((error, index) => <li key={`${error.guid}:${index}`}>{error.guid}: {t(error.reason === "loading" ? "mpMeasurementLoading" : error.reason === "empty_bounds" ? "mpMeasurementEmpty" : "mpMeasurementReadFailed")}</li>)}</ul>
        </details>}
        {measurementError && <p className="mp-note" role="status">{t(["TTS_NOT_RUNNING", "TTS_TIMEOUT", "TTS_SCRIPT_ERROR", "TTS_EDITOR_BUSY", "TTS_NO_SCRIPT_CONTEXT", "mpInvalidMeasurements"].includes(measurementError) ? measurementError : "TTS_CONNECTION_ERROR")} {t("mpAutoRetry")}</p>}
        <details><summary>{t("mpMeasurementsOffline")}</summary><p>{t("mpMeasurementsCommand")}</p><p>{t("mpMeasurementsFile")}</p></details>
        </> : <p className="mp-note">{t("mpMeasurementsRequireMod")}</p>}
      </section>
    </div>}
    {error && <p className="mp-error" role="alert">{t(error)}</p>}
    {!busy && mode && files.length === 0 && <div className="mp-folder-notice" role="status">
      <div><h2>{t("mpEmptyFolderTitle")}</h2><p>{t("mpEmptyFolderHelp")}</p></div>
      <button type="button" className="action-button" onClick={() => folderInput.current?.click()}>{t("mpChangeFolder")}</button>
    </div>}
    {mode && <div className="mp-explorer">
      <div className="mp-folder-heading" role={loading ? "status" : undefined} aria-live="polite" aria-label={loading ? t.text("mpLoadingFolder", { folder: folderName }) : undefined}>
        <span className="mp-folder-icon" aria-hidden="true"><svg viewBox="0 0 32 32" fill="none"><path d="M3.5 8.5a3 3 0 0 1 3-3h7l3 3H25a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H6.5a3 3 0 0 1-3-3v-17Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M3.5 13h24.5" stroke="currentColor" strokeWidth="1.8"/>{mode === "mod" && <text x="16" y="23" textAnchor="middle" fontSize="8.5" fontWeight="800" letterSpacing=".4" fill="currentColor">MOD</text>}</svg></span>
        <div className="mp-folder-heading-copy">
          <h2>{title || t("mpEmpty")}</h2>
          <div className="mp-folder-heading-details"><small>{t("mpFiles", { count: files.length })}</small>{folderName && <span className="mp-folder-heading-meta"><span>{t("mpFolderLabel")}</span><strong title={folderName}>{folderName}</strong></span>}</div>
        </div>
        {loading && <span className="mp-folder-spinner" aria-hidden="true" />}
      </div>
      <div className="mp-browser">
        <div className="mp-toolbar">
          <input type="search" disabled={!initialLoadComplete} placeholder={t.text("mpSearch")} aria-label={t.text("mpSearch")} value={query} onChange={e => { initialSelectionPending.current = false; beginThumbnailRender(); setQuery(e.target.value); }} />
          <select disabled={!initialLoadComplete} aria-label={t.text("mpFilter")} value={filter} onChange={e => { initialSelectionPending.current = false; beginThumbnailRender(); setFilter(e.target.value); }}>{[ ["all", "mpAll"], ["found", "mpFound"], ["missing", "mpMissing"], ["ambiguous", "mpAmbiguous"] ].map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}</select>
          <select disabled={!initialLoadComplete} aria-label={t.text("mpFileType")} value={kind} onChange={e => { initialSelectionPending.current = false; beginThumbnailRender(); setKind(e.target.value); }}><option value="all">{t("mpAllTypes")}</option><option value="images">{t("mpImagesOnly")}</option><option value="models">{t("mpModelsOnly")}</option><option value="tokens">{t("mpTokenImages")}</option></select>
          <button type="button" disabled={!initialLoadComplete} aria-label={t.text("mpThumbSize")} aria-pressed={large} onClick={() => { beginThumbnailRender(); setLarge(!large); }}>{t(large ? "mpExtraLarge" : "mpLarge")}</button>
        </div>
        <p className="mp-summary" role="status">{mode ? t(mode === "mod" ? "mpSummary" : "mpFiles", mode === "mod" ? counts : { count: files.length }) : t("mpEmpty")}</p>
        <div className={`mp-grid${large ? " mp-grid-large" : ""}`}>
          {visible.map(item => <button type="button" key={item.id} className={`mp-file${findMeasurement(item, measurements) ? " mp-measurements-detected" : " mp-measurements-estimated"}${selected === item.id ? " is-selected" : ""}`} aria-pressed={selected === item.id} onPointerDown={() => { initialSelectionPending.current = false; }} onClick={() => { initialSelectionPending.current = false; setSelected(item.id); }} title={item.file ? pathOf(item.file) : item.name}>
            {item.file && item.role === "image" ? <ImageThumbnail key={pathOf(item.file)} file={item.file} renderCycle={thumbnailCycle} onReady={() => markThumbnailRendered(thumbnailKey(item), thumbnailCycle)} /> : <Thumbnail file={item.file} scale={item.scale} thumbnails={thumbnails} renderCycle={thumbnailCycle} onReady={() => markThumbnailRendered(thumbnailKey(item), thumbnailCycle)} />}
            <strong>{item.name}</strong>
            <span className={`mp-badge ${item.status}`}>{t(item.status === "found" ? "mpFound" : item.status === "ambiguous" ? "mpAmbiguous" : "mpMissing")} · {item.role === "collider" ? t("mpCollider") : item.file?.name.split(".").pop()?.toUpperCase() || t(item.role === "image" ? "mpImage" : "mpMesh")}</span>
            <AssetTypeBadge entry={item} />
            <ContextBadges entry={item} />
            {findMeasurement(item, measurements) && <span className="mp-badge mp-measured-badge">{t("mpRuntimeAvailable")}</span>}
            {mode === "mod" && !item.local && <small>{t("mpUses", { count: item.count })}</small>}
          </button>)}
        </div>
        {!busy && !matching && !visible.length && <p className="mp-empty">{t(entries.length ? "mpNoResults" : mode === "mod" ? "mpNoRefs" : mode === "folder" ? "mpEmptyFolderTitle" : "mpEmpty")}</p>}
      </div>
      <aside className={`mp-inspector ${measuredEntry ? "mp-measurements-detected" : "mp-measurements-estimated"}`} aria-label={t.text("mpPreview")}>
        <h2>{t("mpPreview")}</h2>
        {entry ? <><div className="mp-entry-heading"><div className="mp-entry-identity"><h3>{entry.name}</h3>
          {entry.sourceName && <p className="mp-summary">{t("mpOriginalName")}: {entry.sourceName}</p>}
          {!!entry.guids?.length && <p className="mp-summary">{t("mpGuid")}: {entry.guids.join(", ")}</p>}
        </div>
        </div>
          {containedEntry && <p className="mp-note">{t(measuredEntry ? "mpContainedSaved" : "mpContainedEstimate")}</p>}
          {!containedEntry && measuredEntry && !findMeasurement(entry, liveMeasurements) && <p className="mp-note">{t("mpMeasurementSaved")}</p>}
          {!entry.file && measuredEntry && <RuntimeBounds key={entry.id} measurement={measuredEntry} printAxes={entry.role === "image"} />}
          {entry.imageType === "token" ? <div className="mp-token-info"><AssetTypeBadge entry={entry} /><p className="mp-note">{t("mpTokenImageNote")}</p></div> : <AssetTypeBadge entry={entry} />}
          {mode === "mod" && !entry.local && files.length > 0 && <label>{t("mpMatch")}<select value={assigned[entry.id] || ""} onChange={event => setAssigned(current => ({ ...current, [entry.id]: event.target.value }))}>
            <option value="">{t("mpAutomatic")}{entry.candidates.length > 1 ? ` (${entry.candidates.length})` : ""}</option>
            {files.filter(file => entry.role === "image" ? isImageFile(file) : entry.role === "collider" ? isColliderFile(file) : isModelFile(file)).map(file => <option key={pathOf(file)} value={pathOf(file)}>{pathOf(file)}</option>)}
          </select></label>}
          {entry.file ? entry.role === "image" ? <ImagePreview key={entry.id + pathOf(entry.file) + measurementRevision} file={entry.file} runtime={measuredEntry} columns={entry.columns} rows={entry.rows} cardScale={entry.scale} onUseScaleReference={percent => { setAutomaticMeasurements(false); setScaleReferenceSelection({ id: entry.id, scalePercent: percent }); setTokenScalePercent(percent); }} token={entry.imageType === "token" ? { thickness: entry.tokenThickness, scale: entry.scale, scalePercent: tokenScalePercent, onScalePercentChange: setTokenScalePercent, runtime: measuredEntry, calibrated: calibratedEntry, mergeDistance: entry.tokenMergeDistance, hasCapture: !!measurements, standUp: entry.tokenStandUp, shapeFile, rawFile } : undefined} onReady={markPreviewRendered} /> : <ModelDetails key={mode + entry.id + pathOf(entry.file) + measurementRevision} entry={entry} locale={locale} isMod={mode === "mod"} runtime={measuredEntry} onReady={markPreviewRendered} /> : <div className="mp-empty"><p>{t(entry.status === "ambiguous" ? "mpAmbiguousHelp" : "mpMissingHelp")}</p><button type="button" className="action-button secondary" onClick={() => folderInput.current?.click()}>{t("mpChangeFolder")}</button></div>}
          {entry.local ? <details><summary>{t("mpFilePath")}</summary><p className="mp-source">{entry.url}</p></details> : <>{entry.file && <div className="mp-json-reference"><span>{t("mpFileName")}</span><p className="mp-source">{entry.file.name}</p></div>}<div className="mp-json-reference"><span>{t("mpSource")}</span><p className="mp-source">{entry.url}</p></div></>}
        </> : <p className="mp-empty">{t("mpSelect")}</p>}
      </aside>
    </div>}
  </section>;
}

function ModelDetails({ entry, locale, isMod, runtime, onReady }: { entry: Entry; locale: string; isMod: boolean; runtime?: TtsMeasurement; onReady: () => void }) {
  const { t } = useLocalization();
  const [raw, setRaw] = useState<Axes | null>(null);
  const [mmPerUnit, setMmPerUnit] = useState(isMod ? 25.4 : 1);
  const [slicerUnit, setSlicerUnit] = useState(1);
  const [multiplier, setMultiplier] = useState(1);
  const [view, setView] = useState(0);
  const [download, setDownload] = useState("");
  const onSize = useCallback((size: Axes) => setRaw(size), []);
  useEffect(() => { const url = URL.createObjectURL(entry.file!); setDownload(url); return () => URL.revokeObjectURL(url); }, [entry.file]);
  const metrics = raw ? runtime ? measuredModelMetrics(raw, runtime, mmPerUnit, multiplier, slicerUnit) : printMetrics(raw, entry.scale, mmPerUnit, multiplier, slicerUnit) : null;
  const format = (number: number) => number.toLocaleString(locale, { maximumFractionDigits: 3 });
  return <>
    <ModelViewer key={view} file={entry.file!} scale={entry.scale} onSize={onSize} onReady={onReady} />
    <p className="mp-controls">{t("mpControls")}</p>
    <div className="mp-preview-actions"><button type="button" onClick={() => setView(view + 1)}>{t("mpResetView")}</button><a href={download} download={entry.file!.name}>{t("mpDownload")}</a></div>
    {metrics && <><h3>{t("mpDimensions")}</h3>
      {runtime && <><span className="mp-badge mp-measured-badge">{t("mpRuntimeAvailable")}</span><p className="mp-note">{t("mpRuntimeDimensions")}</p></>}
      <div className="mp-table-wrap"><table><thead><tr>{["mpAxis", "mpRaw", "mpMm", "mpInch", "mpPercent"].map(key => <th key={key}>{t(key)}</th>)}</tr></thead><tbody>{["X", "Y", "Z"].map((axis, i) => <tr key={axis}><th>{axis}</th><td>{format(raw![i])}</td><td>{format(metrics.mm[i])}</td><td>{format(metrics.mm[i] / 25.4)}</td><td className="mp-percent">{format(metrics.percent[i])}%</td></tr>)}</tbody></table></div>
      <div className="mp-settings"><label>{t("mpSizePercent")}<input type="number" min="0.001" step="any" value={Number((multiplier * 100).toPrecision(10))} onChange={e => { const n = e.target.valueAsNumber; if (n > 0 && Number.isFinite(n)) setMultiplier(n / 100); }} /></label>
        {(["X", "Y", "Z"] as const).map((axis, i) => <label key={axis}>{t("mpTarget")} · {axis}<input type="number" min="0.001" step="any" disabled={metrics.mm[i] <= 0} value={Number(metrics.mm[i].toPrecision(10))} onChange={e => { const n = e.target.valueAsNumber; if (n > 0 && Number.isFinite(n)) setMultiplier(multiplier * n / metrics.mm[i]); }} /></label>)}
      </div>
      <p className="mp-note">{t("mpSlicerNote")}</p>
    </>}
    <div className="mp-settings"><label>{t(isMod ? "mpConversion" : "mpFileConversion")}<input type="number" min="0.001" step="any" value={mmPerUnit} onChange={e => { const n = e.target.valueAsNumber; if (n > 0 && Number.isFinite(n)) setMmPerUnit(n); }} /></label><label>{t("mpSlicerUnit")}<input type="number" min="0.001" step="any" value={slicerUnit} onChange={e => { const n = e.target.valueAsNumber; if (n > 0 && Number.isFinite(n)) setSlicerUnit(n); }} /></label></div>
    <p className="mp-note">{t(runtime ? "mpMeasuredModelNote" : isMod ? "mpUnitsNote" : "mpFileUnitsNote")}</p><p className="mp-note">{t(runtime ? "mpMeasuredModelFormula" : isMod ? "mpFormula" : "mpFileFormula")}</p>
  </>;
}

