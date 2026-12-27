import { useEffect, useRef } from "react";
import { CardFrontsArea } from "./CardFrontsArea/CardFrontsArea.tsx";
import { CardBacksArea } from "./CardBacksArea/CardBacksArea.tsx";
import { PrintSettingsArea } from "./PrintSettingsArea/PrintSettingsArea.tsx";
import { CardsArea } from "./CardsArea/CardsArea.tsx";
import ImagePreview from "../../components/ImagePreview/ImagePreview.tsx";
import { useCardPrinter } from "./logic/useCardPrinter.ts";
import { IMAGE_ACCEPT } from "./logic/model.ts";
import { useLocalization } from "../../LocalizationProvider.tsx";
import { useFileDrop } from "./utils/useFileDrop.ts";
import { pasteSpriteImages } from "./utils/pasteSpriteImages.ts";
import { CardFaceImage } from "./utils/CardPreviewMarkup.tsx";

export default function CardPrinter() {
  const { t } = useLocalization();
  const controller = useCardPrinter(t.text);
  const addSprites = useRef(controller.addSprites);
  addSprites.current = controller.addSprites;
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => pasteSpriteImages(event, files => { void addSprites.current(files); });
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);
  const fileInput = useRef<HTMLInputElement>(null);
  const { dragging, ...dropHandlers } = useFileDrop(files => { void controller.addSprites(files); });
  const dropZone = <div className={`drop-zone${dragging ? " dragging" : ""}`} {...dropHandlers}>
    <div>
      <div className="sprite-grid">{Array.from({ length: 24 }, (_, index) => <i className="sprite-cell" key={index} />)}</div>
      <h2>{t("dropSprites")}</h2><p>{t("imageTypes")}</p>
      <button className="browse-button" type="button" onClick={() => fileInput.current?.click()}>{t("addSprites")}</button>
      <p className="file-note">{controller.state.sprites.length ? t(controller.state.sprites.length === 1 ? "spriteLoaded" : "spritesLoaded", { count: controller.state.sprites.length }) : t("selectImages")}</p>
      <input ref={fileInput} className="file-picker-input" id="sprite-file-input" type="file" accept={IMAGE_ACCEPT} multiple
        onChange={(event) => { if (event.target.files) void controller.addSprites(event.target.files); event.target.value = ""; }} />
    </div>
  </div>;
  return <section className="tool-page sprites-page">
    <div className={`panel sprites-panel${controller.state.sprites.length ? " has-sprites" : ""}`}>
      <div data-workspace="" data-view={controller.state.view}>
        <div className="workspace-columns">
          <div className="workflow-column">
            <div className="workspace-header-row">
              <p className="eyebrow">{t("spritesEyebrow")}</p>
              <label className="workspace-view-selector">{t("view")}
                <select value={controller.state.view} onChange={(event) => controller.mutate((s) => { s.view = event.target.value as typeof s.view; })}>
                  <option value="two-columns">{t("twoColumns")}</option>
                  <option value="single-column">{t("singleColumn")}</option>
                </select>
              </label>
            </div>
            <h1>{t("toolTitle")}</h1>
            <p className="lede">{t("spritesLede")}</p>
            <aside className="how-it-works" aria-label={t.text("howItWorks")}>
              <h2>{t("howItWorks")}</h2><p>{t("howItWorksText")}</p>
            </aside>
            {controller.state.sprites.length === 0 && dropZone}
            {controller.state.sprites.length > 0 && <div>
              <CardFrontsArea controller={controller} dropZone={dropZone} />
              <CardBacksArea controller={controller} />
              <PrintSettingsArea controller={controller} />
            </div>}
          </div>
          {controller.state.sprites.length > 0 && <div className="workflow-column"><CardsArea controller={controller} /></div>}
        </div>
      </div>
    </div>
    {controller.lightbox && <ImagePreview src={controller.lightbox.src} alt={controller.lightbox.alt} closeLabel={t.text("closePreview")} onClose={() => controller.setLightbox(null)}>
      {controller.lightbox.face && (() => {
        const face = controller.lightbox.face;
        const bleed = controller.state.bleed;
        const outerWidth = face.cardWidth + 2 * bleed, outerHeight = face.cardHeight + 2 * bleed;
        return <div className="card-lightbox-face" style={{ width: `min(92vw, 1100px, ${88 * outerWidth / outerHeight}vh)`, aspectRatio: `${outerWidth} / ${outerHeight}`, backgroundColor: controller.state.bleedColor }}>
          <div className="card-lightbox-trim" style={{ left: `${100 * bleed / outerWidth}%`, top: `${100 * bleed / outerHeight}%`, width: `${100 * face.cardWidth / outerWidth}%`, "--card-aspect-ratio": `${face.cardWidth} / ${face.cardHeight}` } as React.CSSProperties}>
            <CardFaceImage src={controller.lightbox.src} alt={controller.lightbox.alt} {...face} backgroundColor={face.scale === "stretch" && bleed > 0 ? controller.state.bleedColor : "#fff"} />
          </div>
        </div>;
      })()}
    </ImagePreview>}
  </section>;
}
