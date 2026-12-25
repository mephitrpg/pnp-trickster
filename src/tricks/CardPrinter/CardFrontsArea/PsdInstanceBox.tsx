import { useLocalization } from "../../../LocalizationProvider.tsx";
import type { Sprite } from "../logic/model.ts";
import type { CardPrinterController } from "../logic/useCardPrinter.ts";
import RemoveIcon from "../utils/RemoveIcon.tsx";
import { PsdLayerTree } from "./PsdLayerTree.tsx";

export function PsdInstanceBox({ sprite, index, controller, disabled, canRemove }: {
  sprite: Sprite; index: number; controller: CardPrinterController; disabled: boolean; canRemove: boolean;
}) {
  const { t } = useLocalization();
  const title = t.text("psdInstance", { number: index + 1 });
  return <div className="psd-instance" data-sprite-editor={sprite.id}>
    <div className="sprite-editor-top-bar psd-instance-heading">
      <span>{title}</span>
      {canRemove && <button type="button" className="remove-sprite" disabled={disabled}
        aria-label={t.text("psdRemoveInstance", { number: index + 1 })} onClick={() => controller.removeSprite(sprite.id)}><RemoveIcon /></button>}
    </div>
    <img className="psd-instance-preview" src={sprite.image.src} alt={title} loading="lazy"
      onClick={() => controller.setLightbox({ src: sprite.image.src, alt: title })} />
    <PsdLayerTree sprite={sprite} controller={controller} disabled={disabled} />
  </div>;
}
