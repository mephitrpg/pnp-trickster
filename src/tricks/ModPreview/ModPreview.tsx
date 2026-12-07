import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useLocalization } from "../../LocalizationProvider";
import { LoadingOverlay } from "../../components/LoadingOverlay/LoadingOverlay";
import { Button } from "../../components/Button/Button";
import Tooltip from "../../components/Tooltip/Tooltip";
import ModelViewer from "./ModelViewer";
import AssemblyViewer from "./AssemblyViewer";
import RuntimeBounds from "./RuntimeBounds";
import ImagePreview, { ImageThumbnail } from "./ImagePreview";
import ThumbnailImage from "./ThumbnailImage";
import { createThumbnailer } from "./geometry";
import { findMeasurement, findCalibratedMeasurement, matchesRunningMod, measurementIndex, mergeMeasurements, measuredModelMetrics, type TtsMeasurement } from "./measurements";
import { processing, thumbnailProcessing } from "./workers/client";
import { useAutomaticMeasurements } from "./useAutomaticMeasurements";
import MeasurementSchedule from "./MeasurementSchedule";
import { compareAssetSources, customObjectKinds, inspectFolder, matchImages, matchModels, matchRawTextures, printMetrics, type Axes, type CustomObjectKind, type ModelReference } from "./model";
import TtsDimensionsTable from "./TtsDimensionsTable";
import { useOfflineAssembly } from "./useOfflineAssembly";
import { assemblyGroupKey, type AssemblyBounds } from "./assembly-bounds";
import { attachmentIndex } from "./attachment-index";
import { DimensionsHeading, DimensionsScaleProvider } from "./DimensionsScale";
import { canRememberFolder, chooseDirectory, directoryPermission, readDirectory, saveDirectory, savedDirectory, type DirectoryHandle } from "./folder-access";
import "./styles.css";
import { useThumbnailVisibility } from "./useThumbnailVisibility";

type Thumbnailer = ReturnType<typeof createThumbnailer>;
type Entry = ModelReference & { file?: File; status: "found" | "missing"; local?: boolean };
const pathOf = (file: File) => file.webkitRelativePath || file.name;
const directoryProps = { webkitdirectory: "", directory: "" };
const PROJECT_JSON_STORAGE_KEY = "pnp-trickster.mod-preview.project-json";
const PROJECT_JSON_NAME_STORAGE_KEY = "pnp-trickster.mod-preview.project-json-name";
const INSPECTOR_WIDTH_STORAGE_KEY = "pnp-trickster.mod-preview.inspector-width";
const FILTERS_STORAGE_KEY = "pnp-trickster.mod-preview.filters";
const customObjectLabels: Record<CustomObjectKind, string> = { assetbundle: "mpCustomAssetBundle", board: "mpCustomBoard", card: "mpCustomCard", deck: "mpCustomDeck", dice: "mpCustomDice", figurine: "mpCustomFigurine", model: "mpCustomModel", tile: "mpCustomTile", token: "mpCustomToken", other: "mpOtherTtsObject" };

function WorkspaceLoadingOverlay({ message }: { message: string }) {
  const workspace = document.querySelector("main.workspace");
  return workspace ? createPortal(<LoadingOverlay contained message={message} />, workspace) : null;
}

function savedProject() {
  try {
    const text = localStorage.getItem(PROJECT_JSON_STORAGE_KEY);
    if (!text) return;
    const json = JSON.parse(text);
    if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("Invalid project JSON");
    const name = localStorage.getItem(PROJECT_JSON_NAME_STORAGE_KEY) || "project.json";
    return { name, text };
  } catch {
    // A stale or malformed saved project must not prevent opening the preview.
    try {
      localStorage.removeItem(PROJECT_JSON_STORAGE_KEY);
      localStorage.removeItem(PROJECT_JSON_NAME_STORAGE_KEY);
    } catch { /* Browser storage may be unavailable. */ }
  }
}

function saveProjectFile(name: string, text: string) {
  try {
    localStorage.setItem(PROJECT_JSON_STORAGE_KEY, text);
    localStorage.setItem(PROJECT_JSON_NAME_STORAGE_KEY, name);
  } catch { /* The selected project remains open if browser storage is unavailable or full. */ }
}

async function rememberedProjectFile(files: File[]) {
  const saved = savedProject();
  if (!saved) return files[0];
  const namedFile = files.find(file => pathOf(file) === saved.name) || files.find(file => file.name === saved.name);
  if (namedFile) return namedFile;
  for (const file of files) if (await file.text() === saved.text) return file;
  return files[0];
}

function assetRoleLabel(entry: ModelReference) {
  if (entry.role === "collider") return "mpAssetCollider";
  if (entry.role === "mesh") return "mpAssetMesh";
  switch (entry.sourceKey?.toLowerCase()) {
    case "faceurl": return entry.cardSheet ? "mpCardSheetFront" : "mpCardFront";
    case "backurl": return entry.cardSheet ? "mpCardSheetBack" : "mpCardBack";
    case "diffuseurl": return "mpDiffuseTexture";
    case "normalurl": return "mpNormalMap";
    case "imagesecondaryurl": return "mpSecondaryImage";
    default: return entry.imageType === "token" ? "mpTokenSourceImage" : "mpImage";
  }
}

function AssetTypeBadge({ entry, file }: { entry: ModelReference; file?: File }) {
  const { t } = useLocalization();
  const extension = file?.name.match(/\.([^.]+)$/)?.[1].toUpperCase();
  return <span className="mp-asset-role">{t(assetRoleLabel(entry))}{extension && <span className="mp-asset-format"> · {extension}</span>}</span>;
}

function EntryName({ entry }: { entry: ModelReference }) {
  const { t } = useLocalization();
  return <>{entry.name === entry.sourceName && entry.customObjectKind !== "other" ? t(customObjectLabels[entry.customObjectKind]) : entry.name}</>;
}

function Thumbnail({ file, scale, geometry, files, rawTextures, textureFile, thumbnails }: { file?: File; scale: Axes; geometry?: ModelReference["geometry"]; files: File[]; rawTextures: File[]; textureFile?: File; thumbnails: Thumbnailer }) {
  const { ref, visible } = useThumbnailVisibility();
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);
  const { t } = useLocalization();
  useEffect(() => {
    setSrc(""); setFailed(false);
    if (!file || !visible) return;
    let cancelled = false;
    thumbnails.render(file, scale, geometry, files, rawTextures, textureFile).then(url => { if (!cancelled) setSrc(url); }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [file, scale, geometry, files, rawTextures, textureFile, thumbnails, visible]);
  return <ThumbnailImage containerRef={ref} src={visible ? src : ""} pending={visible && !!file && !src && !failed} error={visible && failed} errorLabel={t.text("mpThumbError")} />;
}

export default function ModPreview() {
  const { t, locale } = useLocalization();
  const [inspectorWidth, setInspectorWidth] = useState(() => {
    try {
      const saved = localStorage.getItem(INSPECTOR_WIDTH_STORAGE_KEY);
      const width = saved === null || saved.trim() === "" ? NaN : Number(saved);
      return Number.isFinite(width) && width >= 25 && width <= 65 ? width : 28;
    } catch { return 28; }
  });
  useEffect(() => {
    try { localStorage.setItem(INSPECTOR_WIDTH_STORAGE_KEY, String(inspectorWidth)); }
    catch { /* Resizing still works when browser storage is unavailable. */ }
  }, [inspectorWidth]);
  const [resizingInspector, setResizingInspector] = useState(false);
  const page = useRef<HTMLElement>(null);
  const [jsonFiles, setJsonFiles] = useState<File[]>([]);
  const [jsonTitles, setJsonTitles] = useState<Record<string, string>>({});
  const [modThumbnails, setModThumbnails] = useState<Record<string, File>>({});
  const [choosingMod, setChoosingMod] = useState(false);
  const [jsonPath, setJsonPath] = useState("");
  const [modRevision, setModRevision] = useState(0);
  const [title, setTitle] = useState("");
  const [references, setReferences] = useState<ModelReference[]>([]);
  const [selectedObjectGuids, setSelectedObjectGuids] = useState<string[]>([]);
  const [allFiles, setFiles] = useState<File[]>([]);
  const [allRawTextures, setRawTextures] = useState<File[]>([]);
  const prioritizeNearby = useCallback((candidates: File[]) => {
    const selectedParts = jsonPath.replace(/\\/g, "/").toLowerCase().split("/");
    const proximity = (file: File) => {
      const parts = pathOf(file).replace(/\\/g, "/").toLowerCase().split("/");
      let common = 0;
      while (common < parts.length - 1 && common < selectedParts.length - 1 && parts[common] === selectedParts[common]) common++;
      return common;
    };
    return candidates.map(file => ({ file, proximity: proximity(file) }))
      .sort((a, b) => b.proximity - a.proximity).map(item => item.file);
  }, [jsonPath]);
  const files = useMemo(() => prioritizeNearby(allFiles), [allFiles, prioritizeNearby]);
  const rawTextures = useMemo(() => prioritizeNearby(allRawTextures), [allRawTextures, prioritizeNearby]);
  const [mode, setMode] = useState<"mod" | null>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const rememberedFolder = useRef<DirectoryHandle | undefined>(undefined);
  const [savedFolderAvailable, setSavedFolderAvailable] = useState(false);
  const [restoringFolder, setRestoringFolder] = useState(false);
  const [selected, setSelected] = useState("");
  const [galleryFocusRevision, setGalleryFocusRevision] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRelatedTo = useRef<string | null>(null);
  const initialSelectionPending = useRef(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [renderedPreviewKey, setRenderedPreviewKey] = useState("");
  const [savedFilters] = useState(() => {
    try {
      const value = JSON.parse(localStorage.getItem(FILTERS_STORAGE_KEY) || "null");
      return value && typeof value === "object" ? value : {};
    } catch { return {}; }
  });
  const hasCustomObjectPreference = useRef(savedFilters.customObjectFilter === "all" || customObjectKinds.includes(savedFilters.customObjectFilter));
  const [query, setQuery] = useState<string>(typeof savedFilters.query === "string" ? savedFilters.query : "");
  const [filter, setFilter] = useState<string>(["all", "found", "missing"].includes(savedFilters.filter) ? savedFilters.filter : "all");
  const [customObjectFilter, setCustomObjectFilter] = useState<"all" | CustomObjectKind>(hasCustomObjectPreference.current ? savedFilters.customObjectFilter : "card");
  const [large, setLarge] = useState(savedFilters.large === true);
  const [grouped, setGrouped] = useState(true);
  useEffect(() => {
    try { localStorage.setItem(FILTERS_STORAGE_KEY, JSON.stringify({ query, filter, customObjectFilter, large })); }
    catch { /* Filters still work when browser storage is unavailable. */ }
  }, [query, filter, customObjectFilter, large]);
  // Direct reads execute code in a running TTS game, so keep them opt-in for
  // each selected mod. Offline estimates and saved readings remain available.
  const [runtimeMeasurementsEnabled, setRuntimeMeasurementsEnabled] = useState(false);
  const sourcePath = jsonPath;
  const { measurements, setMeasurements, liveMeasurements, measuring, nextReadAt, readingStartedAt, measurementError, setMeasurementError, resetMeasurements, refreshRuntimeBounds, measurementRevision } = useAutomaticMeasurements(mode === "mod" && runtimeMeasurementsEnabled, jsonPath);
  const runningModDetected = runtimeMeasurementsEnabled && matchesRunningMod(selectedObjectGuids, liveMeasurements?.runtimeObjects);
  const runningModStatus = !runtimeMeasurementsEnabled ? "mpRuntimeDisabled" : runningModDetected ? "mpRunningModDetected" : "mpDetectingRunningMod";
  const [thumbnails] = useState(createThumbnailer);
  const request = useRef(0);
  useEffect(() => () => { request.current++; thumbnails.dispose(); processing.dispose(); thumbnailProcessing.dispose(); }, [thumbnails]);
  useEffect(() => {
    let cancelled = false;
    setJsonTitles({});
    void (async () => {
      const titles: Record<string, string> = {};
      for (const file of jsonFiles) {
        if (cancelled) return;
        try {
          const title = await processing.request("saveTitle", file);
          if (title) titles[pathOf(file)] = title;
        } catch { /* Ignore invalid saves when listing titles. */ }
      }
      if (!cancelled) setJsonTitles(titles);
    })();
    return () => { cancelled = true; };
  }, [jsonFiles]);
  const [matches, setMatches] = useState<{ references: ModelReference[]; files: File[]; fileIndices: (number | null)[] }>();
  useEffect(() => {
    if (mode !== "mod" || !references.length) return;
    let cancelled = false;
    processing.request("match", { references, files: files.map(file => ({ name: file.name })) }).then(fileIndices => {
      if (!cancelled) setMatches({ references, files, fileIndices });
    }).catch(() => {
      if (!cancelled) { setReferences([]); setSelected(""); setError("mpInvalidJson"); }
    });
    return () => { cancelled = true; };
  }, [references, files, mode]);
  const matching = mode === "mod" && references.length > 0 && (matches?.references !== references || matches.files !== files);
  const entries = useMemo<Entry[]>(() => {
    if (references.length && (matches?.references !== references || matches.files !== files)) return [];
    const matched = references.map((ref, index) => {
      const fileIndex = matches!.fileIndices[index];
      const file = fileIndex === null ? undefined : files[fileIndex];
      return { ...ref, file, status: file ? "found" as const : "missing" as const };
    });
    return matched;
  }, [references, files, matches]);
  const attachments = useMemo(() => attachmentIndex(entries), [entries]);
  const entryMeasurements = useMemo(() => {
    const result = new Map<string, TtsMeasurement>();
    if (!measurements) return result;
    const index = measurementIndex(measurements);
    for (const ref of references) {
      const match = findMeasurement(ref, measurements, index);
      if (match) result.set(ref.id, match);
    }
    return result;
  }, [references, measurements]);
  const searchText = useMemo(() => new Map(entries.map(entry => [entry.id, `${entry.name} ${entry.sourceName || ""} ${(entry.guids || []).join(" ")} ${t.text(customObjectLabels[entry.customObjectKind])} ${t.text(assetRoleLabel(entry))} ${entry.url} ${entry.file?.name || ""}`.toLowerCase()])), [entries, t]);
  const visible = useMemo(() => {
    const normalizedQuery = query.toLowerCase();
    const matches = (entry: Entry) => (filter === "all" || entry.status === filter) && (customObjectFilter === "all" || customObjectFilter === entry.customObjectKind) && (searchText.get(entry.id) || "").includes(normalizedQuery);
    return attachments.roots.filter(entry => matches(entry) || attachments.descendants(entry).some(matches)).sort(compareAssetSources);
  }, [attachments, filter, customObjectFilter, query, searchText]);
  const visibleGroups = useMemo(() => {
    if (!grouped) return visible.map(item => [item]);
    const groups = new Map<string, Entry[]>();
    for (const item of visible) {
      // Preserve different attachment geometry while allowing equivalent copies
      // to share a tile. The inspector still uses each selected copy's readings.
      const key = JSON.stringify([item.url, item.textureUrl, item.role, item.name, item.customObjectKind, item.sourceKey, !!item.contained, item.scale, item.columns, item.rows,
        item.measurementKind, item.measurementUrl, item.containerKind, item.imageType, item.tokenThickness,
        item.tokenStandUp, item.tokenMergeDistance, item.tokenShapeUrl, item.surfaceKind,
        item.tileThickness, item.tileStretch, item.tileType, item.tableKind,
        item.hasAttachments ? item.geometry ? assemblyGroupKey(item.geometry) : item.id : null, !!item.attachedTo]);
      const group = groups.get(key);
      if (group) group.push(item); else groups.set(key, [item]);
    }
    return [...groups.values()];
  }, [grouped, visible]);
  const selectedEntry = entries.find(item => item.id === selected);
  const selectedRoot = selectedEntry && attachments.rootOf(selectedEntry);
  const rootGroup = grouped ? visibleGroups.find(group => group.some(item => item.id === selectedRoot?.id)) : undefined;
  // Child copies follow the same parent-copy ordering and retain their own GUIDs.
  const selectedGroup = selectedEntry && selectedRoot && selectedEntry.id !== selectedRoot.id && rootGroup
    ? rootGroup.flatMap(root => attachments.descendants(root).filter(child => child.url === selectedEntry.url && child.sourceKey === selectedEntry.sourceKey && child.role === selectedEntry.role))
    : rootGroup;
  const selectedGroupIndex = selectedGroup?.findIndex(item => item.id === selected) ?? -1;
  useEffect(() => {
    if (!selected || scrollRelatedTo.current !== selected) return;
    const selectedItem = gridRef.current?.querySelector<HTMLElement>(".mp-file.is-selected");
    if (selectedItem) {
      selectedItem.scrollIntoView({ block: "nearest", inline: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
      scrollRelatedTo.current = null;
    }
  }, [selected, visibleGroups]);
  useEffect(() => {
    if (!initialSelectionPending.current || mode !== "mod" || matching || !entries.length) return;
    if (visible.length) setSelected(visible[0].id);
    initialSelectionPending.current = false;
  }, [mode, matching, entries.length, visible]);
  const entry = selectedEntry;
  const openRelated = (guid: string, parentGuid?: string) => {
    const candidates = entries.filter(item => item.guids?.includes(guid) && (!parentGuid || item.attachedTo?.guid === parentGuid));
    const target = candidates.find(item => item.sourceKey === "ImageURL") || candidates.find(item => item.role === "mesh") || candidates[0];
    if (!target) return;
    initialSelectionPending.current = false;
    scrollRelatedTo.current = target.id;
    setQuery(""); setFilter("all"); setCustomObjectFilter("all"); setSelected(target.id);
  };
  const previewParent = entry?.attachedTo?.guid && entries.find(item => item.guids?.includes(entry.attachedTo!.guid) && item.geometry);
  const previewAssembly = entry?.geometry ? entry : previewParent || undefined;
  const offlineAssembly = useOfflineAssembly(entry?.geometry, entry?.scale, files, rawTextures);
  const processingItems = busy || matching;
  const previewKey = entry?.file ? `${entry.id}\u0000${pathOf(entry.file)}\u0000${measurementRevision}` : "";
  const previewRendered = !previewKey || renderedPreviewKey === previewKey;
  const workspaceLoading = restoringFolder || processingItems;
  const markPreviewRendered = useCallback(() => {
    if (previewKey) setRenderedPreviewKey(previewKey);
  }, [previewKey]);
  const { counts, customObjectCounts } = useMemo(() => {
    const customObjectCounts = Object.fromEntries(customObjectKinds.map(kind => [kind, 0])) as Record<CustomObjectKind, number>;
    let found = 0;
    for (const item of entries) { if (item.status === "found") found++; customObjectCounts[item.customObjectKind]++; }
    return { counts: { total: entries.length, found, missing: entries.length - found }, customObjectCounts };
  }, [entries]);
  const measuredEntry = entry ? entryMeasurements.get(entry.id) : undefined;
  const containedEntry = entry?.guids?.some(guid => liveMeasurements?.contained?.some(item => item.guid === guid));
  const calibratedEntry = entry && !measuredEntry && !entry.hasAttachments ? findCalibratedMeasurement(entry, measurements) : undefined;
  const shapeFile = entry?.imageType === "token" ? entry.tokenShapeUrl === entry.url && entry.file ? entry.file : matchImages(entry.tokenShapeUrl || entry.url, files) : undefined;
  const rawFile = entry?.imageType === "token" ? matchRawTextures(entry.tokenShapeUrl || entry.url, rawTextures) : undefined;
  const imageModelFile = entry?.measurementKind === "mesh" && entry.measurementUrl ? matchModels(entry.measurementUrl, files) : undefined;
  const importMeasurements = useCallback(async (file: File, token: number) => {
    setMeasurementError("");
    try { const next = await processing.request("measurements", file); if (token === request.current) setMeasurements(current => mergeMeasurements(current, next)); }
    catch { if (token === request.current) setMeasurementError("mpInvalidMeasurements"); }
  }, [setMeasurementError, setMeasurements]);
  async function openJson(file: File) {
    const token = ++request.current;
    setModRevision(revision => revision + 1);
    setBusy(true); setRenderedPreviewKey(""); setError(""); setReferences([]); setSelectedObjectGuids([]); setSelected(""); initialSelectionPending.current = true; setTitle(""); setJsonPath(pathOf(file)); setRuntimeMeasurementsEnabled(false);
    try {
      const [projectJson, saved] = await Promise.all([file.text(), processing.request("save", file)]);
      if (token !== request.current) return;
      const { references: refs, objectGuids, title } = saved;
      if (!hasCustomObjectPreference.current) {
        setCustomObjectFilter(refs.some(ref => ref.customObjectKind === "card") ? "card" : customObjectKinds.find(kind => refs.some(ref => ref.customObjectKind === kind)) ?? "card");
        hasCustomObjectPreference.current = true;
      }
      setReferences(refs); setSelectedObjectGuids(objectGuids); setTitle(title);
      if (title !== file.name) setJsonTitles(current => ({ ...current, [pathOf(file)]: title }));
      saveProjectFile(pathOf(file), projectJson);
    } catch { if (token === request.current) setError("mpInvalidJson"); }
    finally { if (token === request.current) setBusy(false); }
  }
  const openFolder = useCallback(async (chosen: File[]) => {
    if (!chosen.length) return;
    const folderRequest = ++request.current;
    const folder = inspectFolder(chosen);
    if (folder.mode !== "mod") {
      setMode(null); setFiles([]); setJsonFiles([]); setRawTextures([]); setReferences([]); setSelectedObjectGuids([]); setSelected(""); setJsonPath(""); setTitle(""); setRuntimeMeasurementsEnabled(false); setError("mpNotTtsMod");
      return;
    }
    const assets = [...folder.models, ...folder.images];
    const allPaths = new Map(chosen.map(file => [pathOf(file).replace(/\\/g, "/").toLowerCase(), file]));
    setModThumbnails(Object.fromEntries(folder.jsonFiles.flatMap(file => {
      const stem = pathOf(file).replace(/\\/g, "/").replace(/\.json$/i, "").toLowerCase();
      const thumbnail = [".png", ".jpg", ".jpeg", ".webp"].map(ext => allPaths.get(stem + ext)).find(Boolean);
      return thumbnail ? [[pathOf(file), thumbnail]] : [];
    })));
    setChoosingMod(false);
    setRawTextures(folder.rawTextures);
    setMode("mod"); setFiles(assets); setJsonFiles(folder.jsonFiles); setRuntimeMeasurementsEnabled(false);
    setReferences([]); setSelectedObjectGuids([]); setSelected(""); setJsonPath(""); setError(""); setBusy(false); setRenderedPreviewKey("");
    setTitle(folder.name);
    const savedMeasurements = chosen.find(file => file.name === "tts-measurements.json");
    if (savedMeasurements) await importMeasurements(savedMeasurements, folderRequest);
    if (folderRequest !== request.current) return;
    const selectedJson = await rememberedProjectFile(folder.jsonFiles);
    if (folderRequest !== request.current) return;
    await openJson(selectedJson);
  }, [importMeasurements]);
  const restoreSavedFolder = useCallback(async (requestAccess = false) => {
    const directory = rememberedFolder.current || await savedDirectory();
    if (!directory) return;
    rememberedFolder.current = directory;
    const permission = await directoryPermission(directory, requestAccess);
    if (permission !== "granted") { setSavedFolderAvailable(permission === "prompt"); return; }
    setRestoringFolder(true); setSavedFolderAvailable(false);
    try { await openFolder(await readDirectory(directory)); }
    catch { setError("mpReadError"); }
    finally { setRestoringFolder(false); }
  }, [openFolder]);
  useEffect(() => {
    let cancelled = false;
    void savedDirectory().then(async directory => {
      if (!directory || cancelled) return;
      rememberedFolder.current = directory;
      const permission = await directoryPermission(directory);
      if (cancelled) return;
      if (permission === "granted") void restoreSavedFolder();
      else if (permission === "prompt") setSavedFolderAvailable(true);
    });
    return () => { cancelled = true; };
  }, [restoreSavedFolder]);
  const chooseFolder = useCallback(async () => {
    if (!canRememberFolder()) { folderInput.current?.click(); return; }
    try {
      const directory = await chooseDirectory();
      if (!directory) return;
      rememberedFolder.current = directory;
      await saveDirectory(directory);
      setSavedFolderAvailable(false); setRestoringFolder(true);
      await openFolder(await readDirectory(directory));
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === "AbortError")) setError("mpReadError");
    } finally { setRestoringFolder(false); }
  }, [openFolder]);
  const updateInspectorWidth = useCallback((clientX: number) => {
    const bounds = page.current?.getBoundingClientRect();
    if (!bounds || !bounds.width) return;
    setInspectorWidth(Math.min(65, Math.max(25, ((bounds.right - clientX) / bounds.width) * 100)));
  }, []);
  const resetPreview = () => {
    request.current++;
    rememberedFolder.current = undefined;
    initialSelectionPending.current = false;
    hasCustomObjectPreference.current = false;
    setSavedFolderAvailable(false);
    void saveDirectory(null);
    try {
      localStorage.removeItem(PROJECT_JSON_STORAGE_KEY);
      localStorage.removeItem(PROJECT_JSON_NAME_STORAGE_KEY);
      if (jsonPath) localStorage.removeItem(`pnp-trickster.mod-preview.virtual-scale:${jsonPath}`);
    } catch { /* Reset still works when browser storage is unavailable. */ }
    setMode(null); setFiles([]); setRawTextures([]); setJsonFiles([]); setJsonTitles({}); setModThumbnails({}); setChoosingMod(false);
    setReferences([]); setSelectedObjectGuids([]); setMatches(undefined);
    setSelected(""); setJsonPath(""); setTitle(""); setError(""); setBusy(false); setRenderedPreviewKey("");
    setQuery(""); setFilter("all"); setCustomObjectFilter("card"); setLarge(false); setGrouped(true);
    setRuntimeMeasurementsEnabled(false);
    resetMeasurements();
    setModRevision(revision => revision + 1);
    if (folderInput.current) folderInput.current.value = "";
  };
  const resizeInspectorByKey = (key: string) => {
    if (key === "ArrowLeft") setInspectorWidth(width => Math.min(65, width + 2));
    else if (key === "ArrowRight") setInspectorWidth(width => Math.max(25, width - 2));
    else if (key === "Home") setInspectorWidth(25);
    else if (key === "End") setInspectorWidth(65);
    else return false;
    return true;
  };
  return <DimensionsScaleProvider key={modRevision} modKey={jsonPath}><section ref={page} className={`tool-page mp-page${resizingInspector ? " mp-resizing" : ""}`} style={{ "--mp-inspector-width": `${inspectorWidth}%` } as CSSProperties}>
    {workspaceLoading && <WorkspaceLoadingOverlay message={sourcePath ? t.text("mpLoadingFolder", { folder: sourcePath }) : t.text("processing")} />}
    <div className="mp-main">
      <header className="mp-header">
        <div className="mp-header-intro"><p className="eyebrow">{t("mpEyebrow")}</p><h1>Mod Preview</h1><p className="lede">{t("mpIntro")}</p><p className="mp-dimensions-note" role="note"><svg className="mp-dimensions-note-icon" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M10 9v5M10 6.5v.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>{t("mpOriginalDimensionsWarning")}</p></div>
      </header>
      <div className="mp-import panel">
        <div className="mp-actions">
          <Button disabled={restoringFolder} onClick={() => void chooseFolder()}>{t(mode ? "mpChangeFolder" : "mpOpenFolder")}</Button>
          <Button variant="secondary" disabled={workspaceLoading} onClick={resetPreview}>{t("mpReset")}</Button>
          <input ref={folderInput} type="file" multiple {...directoryProps} onChange={event => { void openFolder(Array.from(event.target.files || [])); event.target.value = ""; }} />
          {savedFolderAvailable && <Button variant="secondary" disabled={restoringFolder} onClick={() => void restoreSavedFolder(true)}>{t("mpOpenSavedFolder")}</Button>}
        </div>
        <p>{t("mpHelp")}</p><small>{t(canRememberFolder() ? "mpSavedFolderHelp" : "mpLocal")}</small>
        {jsonPath && <div className="mp-mod-picker">
          <div className="mp-mod-card">
            <div className="mp-mod-thumb">{modThumbnails[jsonPath] ? <ImageThumbnail file={modThumbnails[jsonPath]} /> : <span aria-hidden="true">▧</span>}</div>
            <div className="mp-mod-details"><strong>{jsonTitles[jsonPath] || title || jsonPath.split(/[\\/]/).pop()}</strong><small>{jsonPath}</small></div>
            {jsonFiles.length > 1 && <Button variant="secondary" size="small" aria-expanded={choosingMod} aria-controls="mp-mod-list" onClick={() => setChoosingMod(value => !value)}>{t(choosingMod ? "mpCancelMod" : "mpChangeMod")}</Button>}
          </div>
          {choosingMod && <div id="mp-mod-list" className="mp-mod-list" aria-label={t.text("mpChooseMod")}>{jsonFiles.map(file => <button type="button" className={`mp-mod-card mp-mod-option${pathOf(file) === jsonPath ? " is-selected" : ""}`} key={pathOf(file)} aria-pressed={pathOf(file) === jsonPath} onClick={() => { setChoosingMod(false); if (pathOf(file) !== jsonPath) void openJson(file); }}>
            <div className="mp-mod-thumb">{modThumbnails[pathOf(file)] ? <ImageThumbnail file={modThumbnails[pathOf(file)]} /> : <span aria-hidden="true">▧</span>}</div><span className="mp-mod-details"><strong>{jsonTitles[pathOf(file)] || file.name}</strong><small>{pathOf(file)}</small></span>
          </button>)}</div>}
        </div>}
      {mode === "mod" && <div className="mp-runtime-measurements">
          <div className="mp-runtime-heading"><h2>{t("mpRuntimeTitle")}</h2><Button variant={runtimeMeasurementsEnabled ? "accent" : "secondary"} size="small" aria-expanded={runtimeMeasurementsEnabled} aria-controls="mp-runtime-content" aria-describedby="mp-read-mod-description" onClick={() => setRuntimeMeasurementsEnabled(enabled => !enabled)}>{t(runtimeMeasurementsEnabled ? "mpStopReadingMod" : "mpReadRunningMod")}</Button></div>
          <p id="mp-read-mod-description" className="mp-runtime-description">{t("mpReadRunningModHelp")}</p>
          <div id="mp-runtime-content" className="mp-measurement-content" hidden={!runtimeMeasurementsEnabled}>
          <div className="mp-measurement-live-status">
          <p className={`mp-measurement-status${!runtimeMeasurementsEnabled ? " is-disabled" : runningModDetected ? " is-online" : " is-offline"}`} role="status">{t(runningModStatus)}</p>
          {runtimeMeasurementsEnabled && <MeasurementSchedule measuring={measuring} nextReadAt={nextReadAt} readingStartedAt={readingStartedAt} />}
          </div>
          <div className="mp-measurement-actions">
          <div className="mp-measurement-action-row">
          <Button variant="secondary" title={t.text("mpRecalculateHelp")} aria-describedby="mp-recalculate-description" onClick={resetMeasurements}>{t("mpRecalculate")}</Button>
          <p id="mp-recalculate-description">{t("mpRecalculateHelp")}</p>
          </div>
          {import.meta.env.DEV && runtimeMeasurementsEnabled && <div className="mp-measurement-action-row">
          <Button variant="secondary" title={t.text("mpRefreshRuntimeBoundsHelp")} aria-describedby="mp-refresh-bounds-description" disabled={measuring || !runningModDetected || !entry?.hasAttachments || !!containedEntry} onClick={() => refreshRuntimeBounds(entry?.guids || [])}>{t("mpRefreshRuntimeBounds")}</Button>
          <p id="mp-refresh-bounds-description">{t("mpRefreshRuntimeBoundsDescription")}</p>
          </div>}
          </div>
          {(measurements || !!liveMeasurements?.contained?.length) && <hr className="mp-measurement-divider" />}
          {measurements && <p role="status">{t("mpMeasurementsLoaded", { count: measurements.objects.length, matched: entries.reduce((count, ref) => count + Number(entryMeasurements.has(ref.id)), 0) })}</p>}
          {!!liveMeasurements?.contained?.length && <p className="mp-note">{t("mpContainedMeasurements", { count: liveMeasurements.contained.length })}</p>}
          {!!liveMeasurements?.errors?.length && <details><summary>{t("mpMeasurementErrors", { count: liveMeasurements.errors.length })}</summary>
            <ul>{liveMeasurements.errors.map((error, index) => <li key={`${error.guid}:${index}`}>{error.guid}: {t(error.reason === "loading" ? "mpMeasurementLoading" : error.reason === "empty_bounds" ? "mpMeasurementEmpty" : "mpMeasurementReadFailed")}</li>)}</ul>
          </details>}
          {measurementError && <p className="mp-note" role="status">{t(["TTS_NOT_RUNNING", "TTS_TIMEOUT", "TTS_SCRIPT_ERROR", "TTS_EDITOR_BUSY", "TTS_NO_SCRIPT_CONTEXT", "mpInvalidMeasurements"].includes(measurementError) ? measurementError : "TTS_CONNECTION_ERROR")} {t("mpAutoRetry")}</p>}
          </div>
      </div>}
      </div>
      {error && <p className="mp-error" role="alert">{t(error)}</p>}
      {!busy && mode && files.length === 0 && <div className="mp-folder-notice" role="status">
        <div><h2>{t("mpEmptyFolderTitle")}</h2><p>{t("mpEmptyFolderHelp")}</p></div>
        <Button onClick={() => folderInput.current?.click()}>{t("mpChangeFolder")}</Button>
      </div>}
      {mode && <div className="mp-explorer">
        <div className="mp-folder-heading">
          <span className="mp-folder-icon" aria-hidden="true"><svg viewBox="0 0 32 32" fill="none"><path d="M3.5 8.5a3 3 0 0 1 3-3h7l3 3H25a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H6.5a3 3 0 0 1-3-3v-17Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M3.5 13h24.5" stroke="currentColor" strokeWidth="1.8"/>{mode === "mod" && <text x="16" y="23" textAnchor="middle" fontSize="8.5" fontWeight="800" letterSpacing=".4" fill="currentColor">MOD</text>}</svg></span>
          <div className="mp-folder-heading-copy">
            <h2>{title || t("mpEmpty")}</h2>
            <div className="mp-folder-heading-details"><small>{t("mpFiles", { count: files.length })}</small>{sourcePath && <span className="mp-folder-heading-meta"><span>{t("mpFolderLabel")}</span><strong title={sourcePath}>{sourcePath}</strong></span>}</div>
          </div>
        </div>
        <div className="mp-browser">
          <div className="mp-toolbar">
            <input type="search" disabled={processingItems} placeholder={t.text("mpSearch")} aria-label={t.text("mpSearch")} value={query} onChange={e => { initialSelectionPending.current = false; setQuery(e.target.value); }} />
            <select disabled={processingItems} aria-label={t.text("mpCustomObject")} value={customObjectFilter} onChange={e => { initialSelectionPending.current = false; hasCustomObjectPreference.current = true; setCustomObjectFilter(e.target.value as "all" | CustomObjectKind); }}>{([ ["all", "mpAllCustomObjects", entries.length], ...customObjectKinds.map(kind => [kind, customObjectLabels[kind], customObjectCounts[kind]] as const) ] as const).map(([value, key, count]) => <option key={value} value={value} disabled={count === 0}>{t(key)} - {count}</option>)}</select>
            <select disabled={processingItems} aria-label={t.text("mpFilter")} value={filter} onChange={e => { initialSelectionPending.current = false; setFilter(e.target.value); }}>{[ ["all", "mpAll", counts.total], ["found", "mpFound", counts.found], ["missing", "mpMissing", counts.missing] ].map(([value, key, count]) => <option key={value} value={value} disabled={count === 0}>{t(key as string)} - {count}</option>)}</select>
            <select disabled={processingItems} aria-label={t.text("mpGrouping")} value={grouped ? "grouped" : "separate"} onChange={e => setGrouped(e.target.value === "grouped")}><option value="grouped">{t("mpGroupedItems")}</option><option value="separate">{t("mpSeparateItems")}</option></select>
            <select disabled={processingItems} aria-label={t.text("mpThumbSize")} value={large ? "large" : "medium"} onChange={e => setLarge(e.target.value === "large")}><option value="medium">{t("mpMedium")}</option><option value="large">{t("mpLarge")}</option></select>
          </div>
          <p className="mp-summary" role="status">{mode ? t("mpSummary", counts) : t("mpEmpty")}</p>
          <div ref={gridRef} className={`mp-grid${large ? " mp-grid-large" : ""}`}>
            {visibleGroups.map(group => {
              const item = group.find(candidate => candidate.id === selectedRoot?.id) || group[0];
              const children = attachments.descendants(item);
              const unresolvedParts: { guid?: string; name?: string }[] = [];
              const collectUnresolved = (parts: NonNullable<ModelReference["geometry"]>["children"]) => {
                for (const part of parts) {
                  if (!part.guid || !children.some(child => child.guids?.includes(part.guid))) unresolvedParts.push(part);
                  collectUnresolved(part.children);
                }
              };
              if (item.geometry) collectUnresolved(item.geometry.children);
              const isSelected = group.some(candidate => candidate.id === selectedRoot?.id);
              const mainSelected = item.id === selected;
              return <div key={group[0].id} className={`mp-file${item.hasAttachments ? " mp-file-assembly" : ""}${entryMeasurements.has(item.id) ? " mp-measurements-detected" : " mp-measurements-estimated"}${isSelected ? " is-selected" : ""}`}>
                <Button variant="unstyled" className={`mp-file-main${mainSelected ? " is-selected" : ""}`} aria-pressed={mainSelected} onPointerDown={() => { initialSelectionPending.current = false; }} onClick={() => { initialSelectionPending.current = false; setSelected(item.id); }} title={item.file ? pathOf(item.file) : item.name}>
                  {item.file && item.role === "image" ? <ImageThumbnail key={pathOf(item.file)} file={item.file} /> : <Thumbnail file={item.file} scale={item.scale} geometry={item.role === "mesh" ? item.geometry : undefined} files={files} rawTextures={rawTextures} textureFile={item.textureUrl ? matchImages(item.textureUrl, files) : undefined} thumbnails={thumbnails} />}
                  <span className="mp-file-identity"><strong><EntryName entry={item} /></strong>{item.name !== item.sourceName && <span className="mp-object-type">{t(customObjectLabels[item.customObjectKind])}</span>}</span>
                  <AssetTypeBadge entry={item} file={item.file} />
                  <span className="mp-file-badges">
                    {item.status === "missing" && <span className="mp-badge missing">{t("mpFileMissing")}</span>}
                    {item.hasAttachments && <span className="mp-badge mp-context-badge">{t("mpHasAttachedParts")}</span>}
                    {item.contained && <span className="mp-badge mp-context-badge mp-contained-badge"><Tooltip content={t("mpInContainerHelp")}>{t("mpInContainer")}</Tooltip></span>}
                    {entryMeasurements.has(item.id) && <span className="mp-badge mp-measured-badge">{t("mpRuntimeAvailable")}</span>}
                    {group.reduce((count, reference) => count + reference.count, 0) > 1 && <span className="mp-badge mp-reference-count">{t("mpReferenceCount", { count: group.reduce((count, reference) => count + reference.count, 0) })}</span>}
                  </span>
                </Button>
                {(!!children.length || !!unresolvedParts.length) && <div className="mp-attachment-gallery" aria-label={t.text("mpAttachedObjects")}><span className="mp-attachment-gallery-label">{t("mpAttachedObjects")}</span><div className="mp-attachment-gallery-items">{children.map(child => <Button variant="unstyled" key={child.id} className={`mp-attachment-item${child.id === selected ? " is-selected" : ""}`} aria-pressed={child.id === selected} aria-label={`${t.text("mpAttachedPart")}: ${child.name}${child.guids?.length ? ` · GUID: ${child.guids.join(", ")}` : ""} · ${t.text(assetRoleLabel(child))}`} title={`${child.name}${child.guids?.length ? ` · GUID: ${child.guids.join(", ")}` : ""}`} onClick={() => { initialSelectionPending.current = false; setSelected(child.id); setGalleryFocusRevision(value => value + 1); }}>
                  {child.file && child.role === "image" ? <ImageThumbnail file={child.file} /> : <Thumbnail file={child.file} scale={child.scale} geometry={child.role === "mesh" ? child.geometry : undefined} files={files} rawTextures={rawTextures} textureFile={child.textureUrl ? matchImages(child.textureUrl, files) : undefined} thumbnails={thumbnails} />}
                </Button>)}{unresolvedParts.map((part, index) => <span key={`missing:${part.guid || index}`} className="mp-attachment-item mp-attachment-unavailable" title={`${part.name || t.text("mpAttachedPart")}${part.guid ? ` · GUID: ${part.guid}` : ""} · ${t.text("mpNotProvided")}`} aria-label={`${part.name || t.text("mpAttachedPart")}${part.guid ? ` · GUID: ${part.guid}` : ""} · ${t.text("mpNotProvided")}`}><ThumbnailImage src="" pending={false} error={true} errorLabel={t.text("mpNotProvided")} /></span>)}</div></div>}
              </div>;
            })}
          </div>
          {!busy && !matching && !visible.length && <p className="mp-empty">{t(entries.length ? "mpNoResults" : "mpNoRefs")}</p>}
        </div>
      </div>}
    </div>
    <div
      className="mp-inspector-resize"
      role="separator"
      aria-label={t.text("mpResizePreview")}
      aria-orientation="vertical"
      aria-valuemin={25}
      aria-valuemax={65}
      aria-valuenow={Math.round(inspectorWidth)}
      tabIndex={0}
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        setResizingInspector(true);
      }}
      onPointerMove={event => { if (resizingInspector) updateInspectorWidth(event.clientX); }}
      onPointerUp={() => setResizingInspector(false)}
      onPointerCancel={() => setResizingInspector(false)}
      onLostPointerCapture={() => setResizingInspector(false)}
      onKeyDown={event => { if (resizeInspectorByKey(event.key)) event.preventDefault(); }}
    />
    <aside className={`mp-inspector ${measuredEntry ? "mp-measurements-detected" : "mp-measurements-estimated"}`} aria-label={t.text("mpPreview")}>
      <h2>{t("mpPreview")}</h2>
      {entry ? <><div className="mp-entry-heading"><div className="mp-entry-identity"><h3><EntryName entry={entry} /></h3>
        {entry.name !== entry.sourceName && <p className="mp-summary">{t(customObjectLabels[entry.customObjectKind])}</p>}
        {entry.sourceName && <p className="mp-summary">{t("mpTtsInternalType")}: {entry.sourceName}</p>}
        {!!entry.guids?.length && <p className="mp-summary">{t("mpGuid")}: {entry.guids.join(", ")}</p>}
        {entry.attachedTo && <div className="mp-summary">{t("mpAttachedTo")}:<p className="mp-summary"><Button variant="unstyled" className="mp-related-link" disabled={!entries.some(item => item.guids?.includes(entry.attachedTo!.guid))} onClick={() => openRelated(entry.attachedTo!.guid)}>{entry.attachedTo.name}{entry.attachedTo.guid && ` · GUID: ${entry.attachedTo.guid}`}</Button></p></div>}
        {!!entry.attachedObjects?.length && <div className="mp-summary">{t("mpAttachedObjects")}:{entry.attachedObjects.map((object, index) => <p className="mp-summary" key={`${object.guid}:${index}`}><Button variant="unstyled" className="mp-related-link" disabled={!entries.some(item => item.guids?.includes(object.guid) && item.attachedTo?.guid === entry.guids?.[0])} onClick={() => openRelated(object.guid, entry.guids?.[0])}>{object.name}{object.guid && ` · GUID: ${object.guid}`}</Button></p>)}</div>}
        {!!measuredEntry?.attachedObjects?.length && !entry.attachedObjects?.length && <div className="mp-summary">{t("mpAttachedObjects")}:{measuredEntry.attachedObjects.map((object, index) => <p className="mp-summary" key={`${object.guid}:${index}`}>{object.name}{object.guid && ` · GUID: ${object.guid}`}</p>)}</div>}
      </div>
      </div>
        {selectedGroup && selectedGroup.length > 1 && <div className="mp-copy-navigation" aria-label={t.text("mpCopies")}>
          <Button variant="secondary" size="small" disabled={selectedGroupIndex === 0} onClick={() => setSelected(selectedGroup[selectedGroupIndex - 1].id)}>{t("mpPreviousCopy")}</Button>
          <span aria-live="polite">{t("mpCopyPosition", { current: selectedGroupIndex + 1, total: selectedGroup.length })}</span>
          <Button variant="secondary" size="small" disabled={selectedGroupIndex === selectedGroup.length - 1} onClick={() => setSelected(selectedGroup[selectedGroupIndex + 1].id)}>{t("mpNextCopy")}</Button>
        </div>}
        {containedEntry && <p className="mp-note">{t(measuredEntry ? "mpContainedSaved" : "mpContainedEstimate")}</p>}
        {!containedEntry && measuredEntry && !findMeasurement(entry, liveMeasurements) && <p className="mp-note">{t("mpMeasurementSaved")}</p>}
        {!entry.file && measuredEntry && <RuntimeBounds key={entry.id} measurement={measuredEntry} printAxes={entry.role === "image"} />}
        <AssetTypeBadge entry={entry} file={entry.file} />
        <div className="mp-preview-content" aria-busy={!previewRendered}>
        {!previewRendered && <LoadingOverlay contained className="mp-preview-loader" message={t.text("processing")} />}
        {previewParent && !entry.geometry && entry.imageType === "token" && <p className="mp-note">{t("mpAttachedPreviewContext", { name: previewParent.name, guid: entry.attachedTo!.guid })}</p>}
        {!entry.file && previewAssembly?.geometry && <AssemblyViewer key={`${entry.id}:${galleryFocusRevision}`} geometry={previewAssembly.geometry} scale={previewAssembly.scale} files={files} rawTextures={rawTextures} focusGuid={entry.attachedTo ? entry.guids?.[0] : undefined} />}
        {entry.file ? entry.role === "image" ? <ImagePreview key={entry.id + pathOf(entry.file) + measurementRevision} file={entry.file} runtime={measuredEntry} assembly={offlineAssembly} assemblyViewer={previewAssembly?.geometry && (entry.geometry || entry.imageType === "token") ? <AssemblyViewer key={`${entry.id}:${galleryFocusRevision}`} geometry={previewAssembly.geometry} scale={previewAssembly.scale} files={files} rawTextures={rawTextures} focusGuid={entry.attachedTo ? entry.guids?.[0] : undefined} /> : undefined} columns={entry.columns} rows={entry.rows} cardScale={entry.scale} card={entry.measurementKind === "card"} deck={entry.containerKind === "deck"} modelTexture={entry.measurementKind === "mesh"} modelFile={imageModelFile} surface={entry.surfaceKind ? { surfaceKind: entry.surfaceKind, scale: entry.scale, tileThickness: entry.tileThickness, tileStretch: entry.tileStretch, tableKind: entry.tableKind } : undefined} token={entry.imageType === "token" ? { thickness: entry.tokenThickness, scale: entry.scale, runtime: measuredEntry, calibrated: calibratedEntry, mergeDistance: entry.tokenMergeDistance, hasCapture: !!measurements, standUp: entry.tokenStandUp, shapeFile, rawFile, assembly: offlineAssembly, hasAttachments: entry.hasAttachments } : undefined} onReady={markPreviewRendered} /> : <ModelDetails key={mode + entry.id + pathOf(entry.file) + measurementRevision} entry={entry} locale={locale} runtime={measuredEntry} assembly={offlineAssembly} files={files} rawTextures={rawTextures} onReady={markPreviewRendered} /> : <div className="mp-empty"><p>{t("mpMissingHelp")}</p><Button variant="secondary" onClick={() => folderInput.current?.click()}>{t("mpChangeFolder")}</Button></div>}
        {entry.role === "mesh" && entry.textureUrl && <TextureDownload file={matchImages(entry.textureUrl, files)} />}
        </div>
        {entry.local ? <details><summary>{t("mpFilePath")}</summary><p className="mp-source">{entry.url}</p></details> : <div className="mp-json-reference">{entry.file && <><span>{t("mpFileName")}</span><p className="mp-source">{entry.file.name}</p></>}<span>{t("mpSource")}</span><p className="mp-source">{entry.url}</p></div>}
      </> : <p className="mp-empty">{t("mpSelect")}</p>}
    </aside>
  </section></DimensionsScaleProvider>;
}

function TextureDownload({ file }: { file?: File }) {
  const { t } = useLocalization();
  const [url, setUrl] = useState("");
  useEffect(() => { if (!file) { setUrl(""); return; } const next = URL.createObjectURL(file); setUrl(next); return () => URL.revokeObjectURL(next); }, [file]);
  return file && url ? <div className="mp-preview-actions"><a href={url} download={file.name} title={file.name}>{t("mpDownloadTexture", { extension: /\.([^.]+)$/.exec(file.name)?.[1].toUpperCase() || "" })}</a></div> : null;
}

function ModelDetails({ entry, locale, runtime, assembly, files, rawTextures, onReady }: { entry: Entry; locale: string; runtime?: TtsMeasurement; assembly?: AssemblyBounds; files: File[]; rawTextures: File[]; onReady: () => void }) {
  const { t } = useLocalization();
  const [raw, setRaw] = useState<Axes | null>(null);
  const mmPerUnit = 25.4;
  const [slicerUnit, setSlicerUnit] = useState(1);
  const [download, setDownload] = useState("");
  const onSize = useCallback((size: Axes) => setRaw(size), []);
  useEffect(() => {
    if (!entry.geometry) return;
    let cancelled = false;
    processing.request("modelSize", entry.file!).then(size => { if (!cancelled) setRaw(size); }).catch(() => {});
    return () => { cancelled = true; };
  }, [entry.geometry, entry.file]);
  useEffect(() => { const url = URL.createObjectURL(entry.file!); setDownload(url); return () => URL.revokeObjectURL(url); }, [entry.file]);
  const metrics = raw ? runtime ? measuredModelMetrics(raw, runtime, mmPerUnit, slicerUnit) : assembly?.complete ? {
    units: assembly.units,
    mm: assembly.units.map(value => value * mmPerUnit),
    percent: assembly.units.map((value, axis) => raw[axis] > 0 ? value * mmPerUnit / raw[axis] / slicerUnit * 100 : 0),
  } : printMetrics(raw, entry.scale, mmPerUnit, slicerUnit) : null;
  return <>
    {entry.geometry ? <AssemblyViewer geometry={entry.geometry} scale={entry.scale} files={files} rawTextures={rawTextures} onReady={onReady} /> : <><ModelViewer file={entry.file!} textureFile={entry.textureUrl ? matchImages(entry.textureUrl, files) : undefined} scale={entry.scale} onSize={onSize} onReady={onReady} />
    <p className="mp-controls">{t("mpControls")}</p></>}
    <div className="mp-preview-actions"><a href={download} download={entry.file!.name} title={entry.file!.name}>{t("mpDownload", { extension: /\.([^.]+)$/.exec(entry.file!.name)?.[1].toUpperCase() || "" })}</a></div>
    {metrics && <><DimensionsHeading>{runtime && <span className="mp-badge mp-measured-badge">{t("mpRuntimeAvailable")}</span>}</DimensionsHeading><TtsDimensionsTable units={metrics.units} slicerPercent={metrics.percent} formula={t.text(runtime ? "mpTtsMeasuredFormula" : assembly?.complete ? "mpTtsAssemblyFormula" : "mpTtsModelFormula")} />
      {runtime && <p className="mp-note">{t("mpRuntimeDimensions")}</p>}
      <p className="mp-note">{t("mpSlicerNote")}</p>
    </>}
    <div className="mp-settings"><label>{t("mpSlicerUnit")}<input type="number" min="0.001" step="any" value={slicerUnit} onChange={e => { const n = e.target.valueAsNumber; if (n > 0 && Number.isFinite(n)) setSlicerUnit(n); }} /></label></div>
    {runtime && <p className="mp-note">{t("mpMeasuredModelNote")}</p>}
  </>;
}
