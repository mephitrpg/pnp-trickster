import { useEffect, useState } from "react";
import { useLocalization } from "../../../LocalizationProvider.tsx";
import RemoveIcon from "../utils/RemoveIcon.tsx";
import type { Sprite } from "../logic/model.ts";
import type { CardPrinterController } from "../logic/useCardPrinter.ts";
import { Input } from "../../../components/Input/Input.tsx";
import { imagePrintSize } from "../utils/image-dpi.ts";
import DpiDropdown from "../../../components/DpiDropdown/DpiDropdown.tsx";
import Dropdown from "../../../components/Dropdown/Dropdown.tsx";
import { PsdLayerTree } from "./PsdLayerTree.tsx";

export function CardFront({ sprite, controller, instances = [sprite], instanceIndex = 0 }: { sprite: Sprite; controller: CardPrinterController; instances?: Sprite[]; instanceIndex?: number }) {
  const { t } = useLocalization();
  const [confirmed, setConfirmed] = useState("");
  const [fileExpanded, setFileExpanded] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [name, setName] = useState(sprite.name);
  const [configuring, setConfiguring] = useState(false);
  useEffect(() => setName(sprite.name), [sprite.id, sprite.name]);
  const fallbackName = t.text("spritePlaceholder").replace("{number}", String(sprite.gridNumber));
  const displayName = controller.spriteName(sprite);
  const total = sprite.columns * sprite.rows;
  const updating = configuring || instances.some(instance => instance.isGridLoading || instance.isLayerRendering) || Boolean(controller.copyingDocumentId && controller.copyingDocumentId === sprite.psdDocument?.id);
  const originalDpi = Math.round(sprite.dpi?.x ?? 72);
  const { width, height } = imagePrintSize(sprite.image.naturalWidth, sprite.image.naturalHeight, { x: sprite.printDpi, y: sprite.printDpi }, sprite.columns, sprite.rows);
  const showEstimate = sprite.gridType !== "detect";
  const confirm = (key: string) => { setConfirmed(key); window.setTimeout(() => setConfirmed(""), 700); };
  const progress = sprite.gridProgress;
  useEffect(() => {
    if (!sprite.isGridLoading) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [sprite.isGridLoading]);
  const elapsed = now - (sprite.loadingStartedAt || now);
  const slow = elapsed >= 30000 ? t("detectStalled") : elapsed >= 10000 ? t("detectSlow") : "";
  async function configureInstances(change: (instance: Sprite) => Promise<void>) {
    setConfiguring(true);
    try { for (const instance of instances) await change(instance); }
    finally { setConfiguring(false); }
  }
  function selectInstances(value: boolean) {
    controller.mutate(state => {
      instances.forEach(instance => instance.cards.forEach(card => { card.backSelected = value && !card.isBack; }));
      state.selectionAnchorId = null;
    });
  }
  function applyFileBack() {
    controller.mutate(state => {
      const firstBack = state.backs.find(back => back.kind === "sprite-grid-card" && back.spriteId === sprite.id);
      if (!firstBack) return;
      controller.selectedTargets.forEach(target => {
        const ownBack = instances.includes(target.sprite) ? state.backs.find(back => back.kind === "sprite-grid-card" && back.spriteId === target.sprite.id) : null;
        target.sprite.cards[target.index].backId = ownBack?.id || firstBack.id;
      });
    });
  }
  return <article className={`sprite-editor${sprite.gridType === "detect" ? " sprite-editor-detect" : ""}${sprite.psdDocument ? " psd-file-group" : ""}`} data-sprite-editor={sprite.id}>
    <div className="sprite-editor-top-bar"><span>{sprite.psdDocument && instanceIndex > 0 ? t.text("psdInstance", { number: instanceIndex + 1 }) : <>{t("spriteGrid")} {sprite.gridNumber}</>}</span>
      <button type="button" className="remove-sprite" disabled={updating} aria-label={`${t("removeSprite")}: ${displayName}`} onClick={() => instanceIndex > 0 ? controller.removeSprite(sprite.id) : instances.forEach(instance => controller.removeSprite(instance.id))}><RemoveIcon /></button>
    </div>
    <div className="sprite-thumbnail"><img src={sprite.image.src} alt={displayName} loading="lazy" onClick={() => controller.setLightbox({ src: sprite.image.src, alt: displayName })} /></div>
    <div>
      <div className="sprite-editor-heading">
        <label>{t("spriteName")}<input value={name} placeholder={fallbackName} onChange={(event) => setName(event.target.value)} onBlur={() => { const value = name.trim(); setName(value); controller.mutate(() => { instances.forEach(instance => { instance.name = value; }); }); }} /></label>
        <label className="grid-type-field">{t("gridType")}
          <select value={sprite.gridType} disabled={updating} onChange={(event) => { const type = event.target.value as "sprite" | "detect"; void configureInstances(instance => controller.updateGridType(instance.id, type)); }}>
            <option value="sprite">{t("sprite")}</option><option value="detect">{t("detect")}</option>
          </select>
        </label>
      </div>
      {sprite.gridType === "detect" && <div className="detect-controls">
        <button className="action-button secondary" type="button" onClick={() => sprite.detectRequestId ? void controller.cancelDetection(sprite.id) : void configureInstances(async instance => {
          if (instance === sprite) await controller.detect(instance.id);
          else if (sprite.detectedRegions?.length) await controller.saveDetectionAreas(instance.id, sprite.detectedRegions.map((region, index) => ({ ...region, originalIndex: index })));
        })} disabled={Boolean(updating && !sprite.detectRequestId)}>{sprite.detectRequestId ? t("stopDetect") : t("startDetect")}</button>
        <button className="action-button secondary" type="button" disabled={updating} onClick={() => controller.setEditingSpriteId(sprite.id)}>{t("editDetectedAreas")}</button>
        <span className="detect-status" aria-live="polite">{progress !== undefined ? t.text("detecting").replace("{percent}", String(progress)) : t("detectIdle")}</span>
        <small className="detect-message">{slow}</small>
      </div>}
      <div className={`grid-inputs${instanceIndex > 0 ? " copy-grid-inputs" : ""}`}>
        {instanceIndex === 0 && sprite.gridType !== "detect" && <>
          <label>{t("horizontalCards")}<Input type="number" value={sprite.columns} max={12} disabled={updating} onChange={(value) => void configureInstances(instance => controller.updateGrid(instance.id, "columns", value))} /></label>
          <label>{t("verticalCards")}<Input type="number" value={sprite.rows} max={12} disabled={updating} onChange={(value) => void configureInstances(instance => controller.updateGrid(instance.id, "rows", value))} /></label>
        </>}
        <div className="automatic-back-field"><span>{t("automaticBack")}</span>
          <Dropdown value={sprite.backIndex === null ? "" : String(sprite.backIndex)} defaultValue="" label={t.text("automaticBack")} disabled={updating}
            options={["", ...Array.from({ length: total }, (_, index) => String(index))]}
            renderOption={value => value === "" ? t.text("none") : `${t.text("card")} ${Number(value) + 1}`}
            onChange={value => void configureInstances(instance => controller.updateAutomaticBack(instance.id, value === "" ? null : Number(value)))} />
        </div>
        {instanceIndex === 0 && <div className="sprite-dpi-field"><span>{t("printDpi")}</span>
          <DpiDropdown value={sprite.printDpi} defaultValue={originalDpi} onChange={(value) => controller.mutate(() => { instances.forEach(instance => { instance.printDpi = value; }); })}
            resetLabel={t.text("resetImageDpi", { dpi: originalDpi })} originalLabel={t.text("originalDpi")} estimatedLabel={t.text("estimatedDpi")} />
          <small>{sprite.dpi ? t.text("embeddedDpi", { dpi: Math.round(sprite.dpi.x) === Math.round(sprite.dpi.y) ? String(Math.round(sprite.dpi.x)) : `${Math.round(sprite.dpi.x)} × ${Math.round(sprite.dpi.y)}` }) : t.text("missingDpi")}</small>
        </div>}
        {instanceIndex === 0 && showEstimate && <small className="card-size-estimate"><span className="card-size-estimate-title">{t("cardSize")}</span><strong>{width.toFixed(1)} × {height.toFixed(1)} mm</strong></small>}
      </div>
      <div className="grid-card-actions">
        <button className={`action-button secondary deselect-grid-cards${confirmed === "deselect" ? " is-confirmed" : ""}`} type="button" onClick={() => { selectInstances(false); confirm("deselect"); }}>{t("deselectCards")}</button>
        <button className={`action-button secondary select-grid-cards${confirmed === "select" ? " is-confirmed" : ""}`} type="button" onClick={() => { selectInstances(true); confirm("select"); }}>{t("selectCards")}</button>
        <button className={`action-button secondary apply-grid-back${confirmed === "apply" ? " is-confirmed" : ""}`} type="button" disabled={!controller.selectedTargets.length || !controller.state.backs.some((back) => back.kind === "sprite-grid-card" && back.spriteId === sprite.id)} onClick={() => { applyFileBack(); confirm("apply"); }}>{t("applyBackToSelectedCards")}</button>
      </div>
      <small className={fileExpanded ? "has-expanded-file" : ""}><span>{t(total === 1 ? "totalCard" : "totalCards", { count: total })}</span><span className="sprite-file-name" title={sprite.fileName} onClick={() => setFileExpanded((value) => !value)}>{t("file")}: {sprite.fileName}</span></small>
    </div>
    {sprite.psdDocument && instanceIndex === 0 && <><label className="psd-copies-field">{t("psdCopies")}<Input type="number" value={instances.length} min={1} max={99} precision={0}
      aria-label={t.text("psdCopies")} disabled={updating || Boolean(controller.copyingDocumentId)} onChange={value => void controller.setPsdCopies(sprite.psdDocument.id, value)} /></label><p className="psd-copies-help">{t("psdCopiesHelp")}</p></>}
    {sprite.psdDocument && <PsdLayerTree sprite={sprite} controller={controller} disabled={updating} />}
  </article>;
}
