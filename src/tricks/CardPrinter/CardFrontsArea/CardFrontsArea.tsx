import type { ReactNode } from "react";
import { useLocalization } from "../../../LocalizationProvider.tsx";
import { CardFront } from "./CardFront.tsx";
import { DetectionEditor } from "./DetectionEditor.tsx";
import type { CardPrinterController } from "../logic/useCardPrinter.ts";
import type { Sprite } from "../logic/model.ts";

export function CardFrontsArea({ controller, dropZone }: { controller: CardPrinterController; dropZone: ReactNode }) {
  const { t } = useLocalization();
  const editingSprite = controller.state.sprites.find((sprite) => sprite.id === controller.editingSpriteId);
  const groups = new Map<string, Sprite[]>();
  controller.state.sprites.forEach(sprite => {
    const key = sprite.psdDocument?.id || sprite.id;
    const group = groups.get(key) || [];
    group.push(sprite); groups.set(key, group);
  });
  return <section className="sprite-workflow-area" aria-label={t.text("spriteGrids")}>
    <div className="sprite-section-title"><div><h2>{t("spriteGrids")}</h2><p>{t("spriteGridsHelp")}</p></div></div>
    {dropZone}
    <div className="sprite-editors">{[...groups.values()].flatMap(instances => instances.map((sprite, index) => <CardFront key={sprite.id} sprite={sprite} instances={instances} instanceIndex={index} controller={controller} />))}</div>
    {editingSprite && <DetectionEditor key={editingSprite.id} sprite={editingSprite} onSave={async areas => {
      const instances = groups.get(editingSprite.psdDocument?.id || editingSprite.id) || [editingSprite];
      for (const instance of instances) await controller.saveDetectionAreas(instance.id, areas);
    }} onClose={() => controller.setEditingSpriteId(null)} />}
  </section>;
}
