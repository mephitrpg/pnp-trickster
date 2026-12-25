import { useLocalization } from "../../../LocalizationProvider.tsx";
import { layerIsVisible, type PsdLayerNode } from "../logic/psd-layers.ts";
import type { Sprite } from "../logic/model.ts";
import type { CardPrinterController } from "../logic/useCardPrinter.ts";

export function PsdLayerTree({ sprite, controller, disabled }: { sprite: Sprite; controller: CardPrinterController; disabled: boolean }) {
  const { t } = useLocalization();
  const document = sprite.psdDocument;
  if (!document) return null;
  const renderLayers = (layers: PsdLayerNode[], parentVisible = true) => <ul className="psd-layer-tree">
    {[...layers].reverse().map(layer => {
      const visible = layerIsVisible(layer, sprite.layerVisibility);
      const name = layer.name || t.text("psdUnnamedLayer");
      const toggle = <label className="psd-layer-toggle" onClick={event => event.stopPropagation()}>
        <input type="checkbox" role="switch" checked={visible} disabled={disabled} onChange={event => void controller.setLayerVisibility(sprite.id, layer.id, event.target.checked)} />
        <span title={name}>{name}</span>
      </label>;
      return <li key={layer.id} className={parentVisible ? "" : "psd-layer-parent-hidden"}>
        {layer.children ? <details>
          <summary>{toggle}</summary>
          {renderLayers(layer.children, parentVisible && visible)}
        </details> : <div className="psd-layer-leaf">{toggle}</div>}
      </li>;
    })}
  </ul>;
  return <details className="psd-layers" aria-label={t.text("psdLayers")} aria-busy={Boolean(sprite.isLayerRendering)}>
    <summary className="psd-layers-heading"><h3>{t("psdLayers")}</h3>{sprite.isLayerRendering && <span role="status">{t("psdUpdating")}</span>}</summary>
    <p className="psd-layers-note">{t("psdLayersHelp")}</p>
    {renderLayers(document.layers)}
    {document.approximate && <p className="psd-layers-note">{t("psdApproximate")}</p>}
    {sprite.layerError && <p role="alert" className="psd-layers-error">{sprite.layerError}</p>}
  </details>;
}
