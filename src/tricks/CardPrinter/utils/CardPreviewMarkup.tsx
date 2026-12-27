import { useMemo } from "react";
import { Input } from "../../../components/Input/Input.tsx";
import Dropdown from "../../../components/Dropdown/Dropdown.tsx";
import type { Translator } from "../../../localization.ts";
import type { CardScale } from "../logic/model.ts";

const faceOptions = ["front", "back"] as const;
const scaleOptions: readonly CardScale[] = ["stretch", "cover", "contain", "crop"];
const scaleLabel = (value: CardScale) => ({ stretch: "Stretch", cover: "Cover", contain: "Contain", crop: "Canvas" })[value];

export type FacePreview = { scale: CardScale; cropSize?: { width: number; height: number }; canvasColor: string; cardWidth: number; cardHeight: number };

export function CardFaceImage({ src, alt, scale, cropSize, canvasColor, backgroundColor, onOpenImage }: { src: string; alt: string; scale: CardScale; cropSize?: { width: number; height: number }; canvasColor: string; backgroundColor?: string; onOpenImage?: () => void }) {
  return <div className="card-face-image" data-scale={scale} style={{ backgroundColor: scale === "crop" ? canvasColor : backgroundColor }}>
    <img src={src} alt={alt} style={scale === "crop" && cropSize ? { width: `${cropSize.width * 100}%`, height: `${cropSize.height * 100}%` } : undefined} loading="lazy" onClick={onOpenImage} />
  </div>;
}

export function CardPreviewMarkup({ sprite, index, id, copyIndex, card, backs, selectedBack, frontUrl, backUrl, frontScale, backScale, frontCropSize, backCropSize, canvasColor, cardWidth, cardHeight, spriteName, t, backDisplayName, onSelect, onCopies, onIsBack, onBack, onFrontScale, onBackScale, onOpenImage, onScrollGrid, onDragStart, onDragMove, onDragEnd, dragging, dropTarget }: {
  sprite: { id: string }; index: number; id: string; copyIndex: number;
  card: { copies: number; selected: boolean; isBack: boolean; backSelected: boolean; backId?: string | null };
  backs: Array<{ id: string }>; selectedBack?: { id: string }; frontUrl: string; backUrl: string; frontScale: CardScale; backScale: CardScale; spriteName: string;
  canvasColor: string; cardWidth: number; cardHeight: number;
  frontCropSize: { width: number; height: number }; backCropSize?: { width: number; height: number };
  t: Translator; backDisplayName: (back: { id: string }) => string;
  onSelect: (event: React.MouseEvent | React.PointerEvent) => void;
  onCopies: (value: number) => void; onIsBack: (value: string) => void; onBack: (value: string) => void;
  onFrontScale: (value: CardScale) => void; onBackScale: (value: CardScale) => void;
  onOpenImage: (src: string, alt: string, face: FacePreview, side: "front" | "back") => void; onScrollGrid: () => void;
  onDragStart: (event: React.PointerEvent<HTMLButtonElement>) => void;
  onDragMove: (event: React.PointerEvent<HTMLButtonElement>) => void;
  onDragEnd: (event: React.PointerEvent<HTMLButtonElement>) => void;
  dragging?: boolean; dropTarget?: boolean;
}) {
  const backOptions = useMemo(() => ["", ...backs.map(back => back.id)], [backs]);
  const marginNote = (scale: CardScale, size?: { width: number; height: number }) => {
    if (scale !== "crop" || !size || (size.width >= 1 && size.height >= 1)) return null;
    return <small className="canvas-margin-note">{t("canvasMargins", { x: (Math.max(0, 1 - size.width) * cardWidth / 2).toFixed(1), y: (Math.max(0, 1 - size.height) * cardHeight / 2).toFixed(1) })}</small>;
  };
  const isCopy = copyIndex > 0;
  const selectable = card.backSelected && !card.isBack;
  const printable = card.selected && !card.isBack;
  return <article className={`card-preview${isCopy ? " is-copy" : ""} ${printable ? "" : "is-off"}${card.isBack ? " is-back" : ""} ${selectable ? "is-selected" : ""}${dragging ? " is-dragging" : ""}${dropTarget ? " is-drop-target" : ""}`} data-card-selectable={id}
    onPointerDown={(event) => { if (event.button !== 0 || (event.target as Element).closest("button, select, input, label, img, .dpi-select")) return; event.preventDefault(); onSelect(event); }}>
    <div className="card-preview-actions"><div className="card-selection-bar">
      <button className="card-selection-button" type="button" aria-pressed={selectable} disabled={card.isBack} onPointerDown={(event) => { if (event.button === 0) { event.preventDefault(); onSelect(event); } }} onClick={(event) => { if (event.detail === 0) onSelect(event); }}>{t("selectCard")}</button>
      <button className="card-drag-handle" type="button" aria-label={t("dragCards")} title={t("dragCards")} hidden={!selectable} onPointerDown={onDragStart} onPointerMove={onDragMove} onPointerUp={onDragEnd}>⠿</button>
    </div></div>
    <div className="card-flags">
      <strong className="sprite-card-label">{isCopy ? <span className="sprite-card-copy-name" title={spriteName}>{spriteName}</span> : <button className="back-grid-link sprite-card-link" type="button" title={spriteName} onClick={onScrollGrid}>{spriteName}</button>}<span>, {t("card")} {index + 1}{card.copies > 1 && ` · ${t("copy")} ${copyIndex + 1}`}</span></strong>
      <label className="card-copies" title={card.isBack ? t("printDisabledBack") : undefined}>{t("copies")} <Input type="number" size="small" min={0} max={999} step={1} precision={0} live value={card.copies} disabled={card.isBack || isCopy} onChange={onCopies} /></label>
    </div>
    <div className="card-faces">
      <figure><CardFaceImage src={frontUrl} alt={`${t("front")} ${t("card")} ${index + 1}`} scale={frontScale} cropSize={frontCropSize} canvasColor={canvasColor} onOpenImage={isCopy ? undefined : () => onOpenImage(frontUrl, `${t("front")} ${t("card")} ${index + 1}`, { scale: frontScale, cropSize: frontCropSize, canvasColor, cardWidth, cardHeight }, "front")} />
        {!isCopy && <><div className="card-is-back"><Dropdown size="small" label={`${t("front")} / ${t("back")}`} disabled={selectable} value={card.isBack ? "back" : "front"} defaultValue="front" options={faceOptions} renderOption={value => t(value)} onChange={onIsBack} /></div>
        <div className="card-scale-select" title={t("cropHelp")}><Dropdown size="small" label={`${t("front")} ${t("scale")}`} value={frontScale} defaultValue="stretch" options={scaleOptions} renderOption={scaleLabel} disabled={!printable} onChange={onFrontScale} /></div></>}
        {marginNote(frontScale, frontCropSize)}
      </figure>
      <figure>
        {backUrl ? <CardFaceImage src={backUrl} alt={`${t("back")} ${selectedBack ? backDisplayName(selectedBack) : ""}`} scale={backScale} cropSize={backCropSize} canvasColor={canvasColor} onOpenImage={isCopy ? undefined : () => onOpenImage(backUrl, `${t("back")} ${selectedBack ? backDisplayName(selectedBack) : ""}`, { scale: backScale, cropSize: backCropSize, canvasColor, cardWidth, cardHeight }, "back")} /> : <div className="missing-back">{t("noBack")}</div>}
        {!isCopy && <><div className="card-back-select"><Dropdown size="small" label={t("back")} disabled={card.isBack} value={card.backId || ""} defaultValue="" options={backOptions} renderOption={value => { const back = backs.find(entry => entry.id === value); return back ? backDisplayName(back) : t("noBack"); }} onChange={onBack} /></div>
        <div className="card-scale-select" title={t("cropHelp")}><Dropdown size="small" label={`${t("back")} ${t("scale")}`} value={backScale} defaultValue="stretch" options={scaleOptions} renderOption={scaleLabel} disabled={!backUrl || !printable} onChange={onBackScale} /></div></>}
        {backUrl && marginNote(backScale, backCropSize)}
      </figure>
    </div>
  </article>;
}
