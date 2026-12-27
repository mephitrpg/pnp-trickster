import { useEffect, useMemo, useState } from "react";
import { useLocalization } from "../../../LocalizationProvider.tsx";
import RemoveIcon from "../utils/RemoveIcon.tsx";
import type { Sprite } from "../logic/model.ts";
import type { CardPrinterController } from "../logic/useCardPrinter.ts";
import { Input } from "../../../components/Input/Input.tsx";
import { imagePrintSize } from "../utils/image-dpi.ts";
import DpiDropdown from "../../../components/DpiDropdown/DpiDropdown.tsx";
import Dropdown from "../../../components/Dropdown/Dropdown.tsx";

export function CardFront({ sprite, controller }: { sprite: Sprite; controller: CardPrinterController }) {
  const { t } = useLocalization();
  const [confirmed, setConfirmed] = useState("");
  const [fileExpanded, setFileExpanded] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [name, setName] = useState(sprite.name);
  const fallbackName = t.text("spritePlaceholder").replace("{number}", String(sprite.gridNumber));
  const displayName = controller.spriteName(sprite);
  const total = sprite.columns * sprite.rows;
  const backOptions = useMemo(() => ["", ...Array.from({ length: total }, (_, index) => String(index))], [total]);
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
  return <article className={`sprite-editor${sprite.gridType === "detect" ? " sprite-editor-detect" : ""}`} data-sprite-editor={sprite.id}>
    <div className="sprite-editor-top-bar"><span>{t("spriteGrid")} {sprite.gridNumber}</span>
      <button type="button" className="remove-sprite" aria-label={`${t("removeSprite")}: ${displayName}`} onClick={() => controller.removeSprite(sprite.id)}><RemoveIcon /></button>
    </div>
    <div className="sprite-thumbnail"><img src={sprite.image.src} alt={displayName} loading="lazy" onClick={() => controller.setLightbox({ src: sprite.image.src, alt: displayName })} /></div>
    <div>
      <div className="sprite-editor-heading">
        <label>{t("spriteName")}<input value={name} placeholder={fallbackName} onChange={(event) => setName(event.target.value)} onBlur={() => { const value = name.trim(); setName(value); controller.mutate(() => { sprite.name = value; }); }} /></label>
        <label className="grid-type-field">{t("gridType")}
          <select value={sprite.gridType} disabled={sprite.isGridLoading} onChange={(event) => void controller.updateGridType(sprite.id, event.target.value as "sprite" | "detect")}>
            <option value="sprite">{t("sprite")}</option><option value="detect">{t("detect")}</option>
          </select>
        </label>
      </div>
      {sprite.gridType === "detect" && <div className="detect-controls">
        <button className="action-button secondary" type="button" onClick={() => sprite.detectRequestId ? void controller.cancelDetection(sprite.id) : void controller.detect(sprite.id)} disabled={Boolean(sprite.isGridLoading && !sprite.detectRequestId)}>{sprite.detectRequestId ? t("stopDetect") : t("startDetect")}</button>
        <button className="action-button secondary" type="button" disabled={sprite.isGridLoading} onClick={() => controller.setEditingSpriteId(sprite.id)}>{t("editDetectedAreas")}</button>
        <span className="detect-status" aria-live="polite">{progress !== undefined ? t.text("detecting").replace("{percent}", String(progress)) : t("detectIdle")}</span>
        <small className="detect-message">{slow}</small>
      </div>}
      <div className="grid-inputs">
        {sprite.gridType !== "detect" && <>
          <label>{t("horizontalCards")}<Input type="number" value={sprite.columns} max={12} disabled={sprite.isGridLoading} onChange={(value) => void controller.updateGrid(sprite.id, "columns", value)} /></label>
          <label>{t("verticalCards")}<Input type="number" value={sprite.rows} max={12} disabled={sprite.isGridLoading} onChange={(value) => void controller.updateGrid(sprite.id, "rows", value)} /></label>
        </>}
        <div className="sprite-dpi-field"><span>{t("printDpi")}</span>
          <DpiDropdown value={sprite.printDpi} defaultValue={originalDpi} onChange={(value) => controller.mutate(() => { sprite.printDpi = value; })}
            resetLabel={t.text("resetImageDpi", { dpi: originalDpi })} originalLabel={t.text("originalDpi")} estimatedLabel={t.text("estimatedDpi")} />
          <small>{sprite.dpi ? t.text("embeddedDpi", { dpi: Math.round(sprite.dpi.x) === Math.round(sprite.dpi.y) ? String(Math.round(sprite.dpi.x)) : `${Math.round(sprite.dpi.x)} × ${Math.round(sprite.dpi.y)}` }) : t.text("missingDpi")}</small>
        </div>
        <div className="automatic-back-field"><span>{t("automaticBack")}</span>
          <Dropdown value={sprite.backIndex === null ? "" : String(sprite.backIndex)} defaultValue="" options={backOptions}
            label={t.text("automaticBack")} disabled={sprite.isGridLoading}
            renderOption={value => value === "" ? t.text("none") : `${t.text("card")} ${Number(value) + 1}`}
            onChange={value => void controller.updateAutomaticBack(sprite.id, value === "" ? null : Number(value))} />
        </div>
        {showEstimate && <small className="card-size-estimate"><span className="card-size-estimate-title">{t("cardSize")}</span><strong>{width.toFixed(1)} × {height.toFixed(1)} mm</strong></small>}
      </div>
      <div className="grid-card-actions">
        <button className={`action-button secondary deselect-grid-cards${confirmed === "deselect" ? " is-confirmed" : ""}`} type="button" onClick={() => { controller.selectGrid(sprite.id, false); confirm("deselect"); }}>{t("deselectCards")}</button>
        <button className={`action-button secondary select-grid-cards${confirmed === "select" ? " is-confirmed" : ""}`} type="button" onClick={() => { controller.selectGrid(sprite.id, true); confirm("select"); }}>{t("selectCards")}</button>
        <button className={`action-button secondary apply-grid-back${confirmed === "apply" ? " is-confirmed" : ""}`} type="button" disabled={!controller.selectedTargets.length || !controller.state.backs.some((back) => back.kind === "sprite-grid-card" && back.spriteId === sprite.id)} onClick={() => { const back = controller.state.backs.find((entry) => entry.kind === "sprite-grid-card" && entry.spriteId === sprite.id); if (back) { controller.applyBack(back.id); confirm("apply"); } }}>{t("applyBackToSelectedCards")}</button>
      </div>
      <small className={fileExpanded ? "has-expanded-file" : ""}><span>{t(total === 1 ? "totalCard" : "totalCards", { count: total })}</span><span className="sprite-file-name" title={sprite.fileName} onClick={() => setFileExpanded((value) => !value)}>{t("file")}: {sprite.fileName}</span></small>
    </div>
  </article>;
}
