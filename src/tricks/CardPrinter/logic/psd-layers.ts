export const PSD_RENDER_VERSION = 4;

export type PsdLayerNode = { id: string; name: string; visible: boolean; children?: PsdLayerNode[] };
export type LayerVisibility = Record<string, boolean>;
export type PsdDocument = {
  id: string;
  original: File;
  composite: Blob;
  layers: PsdLayerNode[];
  approximate: boolean;
};

export function layerIsVisible(layer: PsdLayerNode, visibility: LayerVisibility = {}): boolean {
  return visibility[layer.id] ?? layer.visible;
}

export function usesOriginalVisibility(layers: PsdLayerNode[], visibility: LayerVisibility): boolean {
  return layers.every(layer => layerIsVisible(layer, visibility) === layer.visible && usesOriginalVisibility(layer.children || [], visibility));
}
