import { cropImageSize } from "../utils/crop-size.ts";
import { useLocalization } from "../../../LocalizationProvider.tsx";
import { CardPreviewMarkup, type FacePreview } from "../utils/CardPreviewMarkup.tsx";
import { LoadingCardMarkup } from "../utils/LoadingCardMarkup.tsx";
import type { CardPrinterController } from "../logic/useCardPrinter.ts";

type Props = {
  controller: CardPrinterController;
  sprite: CardPrinterController["entries"][number]["sprite"];
  index: number;
  id: string;
  copyIndex: number;
  dragging: boolean;
  dropTarget: boolean;
  onOpenImage: (src: string, alt: string, face: FacePreview) => void;
  onScrollGrid: (id: string) => void;
  onDragStart: (event: React.PointerEvent<HTMLButtonElement>, id: string, card: NonNullable<CardPrinterController["entries"][number]["sprite"]["cards"][number]>) => void;
  onDragMove: (event: React.PointerEvent<HTMLButtonElement>) => void;
  onDragEnd: (event: React.PointerEvent<HTMLButtonElement>) => void;
};

export function CardAreaItem({ controller, sprite, index, id, copyIndex, dragging, dropTarget, onOpenImage, onScrollGrid, onDragStart, onDragMove, onDragEnd }: Props) {
  const { t } = useLocalization();
  const card = sprite.cards[index];
  if (sprite.isGridLoading || !card) {
    const progress = Number.isFinite(sprite.gridProgress) ? sprite.gridProgress! : null;
    return <LoadingCardMarkup key={id} isBack={sprite.backIndex === index} label={progress === null ? t.text("processing") : t.text("detecting").replace("{percent}", String(progress))} progress={progress} />;
  }
  const selectedBack = controller.state.backs.find((back) => back.id === card.backId);
  const frontUrl = controller.preview.tile(sprite, index);
  const backUrl = controller.preview.back(controller.state, selectedBack);
  const sizeFor = (source: typeof sprite, tileIndex: number) => {
    const tile = source.detectedTiles?.[tileIndex]?.image;
    const rect = source.detectedRects?.[tileIndex];
    const width = tile?.naturalWidth || rect?.width || Math.floor(source.image.naturalWidth / source.columns);
    const height = tile?.naturalHeight || rect?.height || Math.floor(source.image.naturalHeight / source.rows);
    return cropImageSize(width, height, { x: source.printDpi, y: source.printDpi }, controller.state.width, controller.state.height);
  };
  const backSprite = controller.state.sprites.find((entry) => entry.id === selectedBack?.spriteId);
  const backSize = selectedBack?.kind === "file" && selectedBack.image
    ? cropImageSize(selectedBack.image.naturalWidth, selectedBack.image.naturalHeight, selectedBack.dpi, controller.state.width, controller.state.height)
    : backSprite ? sizeFor(backSprite, selectedBack?.kind === "sprite-grid-card" ? backSprite.backIndex ?? 0 : selectedBack?.index ?? 0) : undefined;
  const fullTileUrl = (source: typeof sprite, tileIndex: number) => {
    const tile = source.detectedTiles?.[tileIndex];
    if (tile) return tile.image.src;
    const width = Math.floor(source.image.naturalWidth / source.columns), height = Math.floor(source.image.naturalHeight / source.rows);
    const rect = source.detectedRects?.[tileIndex] ?? { x: (tileIndex % source.columns) * width, y: Math.floor(tileIndex / source.columns) * height, width, height };
    const canvas = document.createElement("canvas");
    canvas.width = rect.width; canvas.height = rect.height;
    canvas.getContext("2d")!.drawImage(source.image, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height);
    return canvas.toDataURL();
  };
  return <CardPreviewMarkup key={id} sprite={sprite} index={index} id={id} copyIndex={copyIndex} card={card} backs={controller.state.backs}
    canvasColor={controller.state.canvasColor} cardWidth={controller.state.width} cardHeight={controller.state.height} frontCropSize={sizeFor(sprite, index)} backCropSize={backSize} selectedBack={selectedBack} frontUrl={frontUrl} backUrl={backUrl} frontScale={card.frontScale} backScale={card.backScale} spriteName={controller.spriteName(sprite)} t={t.text} backDisplayName={controller.backName}
    onSelect={(event) => controller.selectCard(id, event)}
    onCopies={(value) => controller.setCardCopies(id, value)}
    onIsBack={(value) => void controller.updateAutomaticBack(sprite.id, value === "back" ? index : null)}
    onBack={(value) => controller.setCardBack(id, value || null)} onOpenImage={(src, alt, face, side) => {
      const fullUrl = side === "front" ? fullTileUrl(sprite, index)
        : selectedBack?.kind === "file" ? selectedBack.image?.src
        : backSprite ? fullTileUrl(backSprite, selectedBack?.kind === "sprite-grid-card" ? backSprite.backIndex ?? 0 : selectedBack?.index ?? 0) : undefined;
      onOpenImage(fullUrl || src, alt, face);
    }} onScrollGrid={() => onScrollGrid(sprite.id)}
    onFrontScale={(value) => controller.setCardScale(id, "front", value)}
    onBackScale={(value) => controller.setCardScale(id, "back", value)}
    onDragStart={(event) => onDragStart(event, id, card)} onDragMove={onDragMove} onDragEnd={onDragEnd} dragging={dragging} dropTarget={dropTarget} />;
}
