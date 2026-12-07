import { useCallback, useMemo, useState } from "react";
import * as THREE from "three";
import { useLocalization } from "../../LocalizationProvider";
import { attachmentCameraFrame, type ObjectGeometry } from "./assembly-bounds";
import { disposeModel } from "./geometry";
import { unpackModel } from "./mesh-transfer";
import { matchImages, matchModels, matchRawTextures, type Axes } from "./model";
import ModelViewer from "./ModelViewer";
import { processing } from "./workers/client";

const unitScale: Axes = [1, 1, 1];
const ignoreSize = () => {};

export default function AssemblyViewer({ geometry, scale, files, rawTextures, onReady, focusGuid }: { geometry: ObjectGeometry; scale: Axes; files: File[]; rawTextures: File[]; onReady?: () => void; focusGuid?: string }) {
  const { t } = useLocalization();
  const [missing, setMissing] = useState<string[]>([]);
  const viewFrame = useMemo(() => focusGuid ? attachmentCameraFrame(geometry, scale, focusGuid) : undefined, [geometry, scale, focusGuid]);
  const loadObject = useCallback(async () => {
    const root = new THREE.Group(), scaled = new THREE.Group(), textures: THREE.Texture[] = [], missingParts: string[] = [];
    scaled.scale.set(...scale); root.add(scaled);
    async function addPart(part: ObjectGeometry, parent: THREE.Group, isRoot = false): Promise<void> {
      const group = new THREE.Group();
      if (!isRoot) {
        group.position.set(...part.position);
        group.rotation.set(...part.rotation.map(value => value * Math.PI / 180) as Axes, "YXZ");
        group.scale.set(...part.scale);
      }
      parent.add(group);
      // Transparent container meshes can overlap visible attached objects.
      if (part.opacity === 0) {
        await Promise.all(part.children.map(child => addPart(child, group)));
        return;
      }
      try {
        if (!part.url) throw new Error("Missing asset");
        let object: THREE.Object3D;
        if (part.kind === "token") {
          const file = matchImages(part.url, files), rawFile = matchRawTextures(part.url, rawTextures);
          const settings = { scale: unitScale, thickness: part.thickness, standUp: part.standUp, mergeDistance: part.mergeDistance };
          const bounds = await processing.request("token", { file, rawFile, settings });
          const dimensions = bounds.units.map(value => value && value > 0 ? value : .01) as Axes;
          const packed = await processing.request("tokenPreview", { file, rawFile: bounds.rawFallback ? undefined : rawFile, dimensions, standUp: part.standUp });
          object = unpackModel(packed).object;
          const box = new THREE.Box3().setFromObject(object);
          object.position.sub(box.getCenter(new THREE.Vector3()));
          const oriented = new THREE.Group();
          oriented.rotation.x = -Math.PI / 2;
          oriented.add(object);
          group.add(oriented);
        } else if (part.kind === "mesh") {
          const file = matchModels(part.url, files);
          if (!file) throw new Error("Missing mesh");
          object = unpackModel(await processing.request("model", file)).object;
          group.add(object);
        } else throw new Error("Unsupported object");
        const imageFile = part.textureUrl && matchImages(part.textureUrl, files);
        if (imageFile) {
          try {
            const image = (await processing.request("image", { file: imageFile })).source;
            const url = URL.createObjectURL(image);
            let texture: THREE.Texture;
            try { texture = await new THREE.TextureLoader().loadAsync(url); } finally { URL.revokeObjectURL(url); }
            textures.push(texture); texture.colorSpace = THREE.SRGBColorSpace;
            if (part.kind === "mesh") texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
            object.traverse(child => {
              if (!(child instanceof THREE.Mesh) || !child.geometry.getAttribute("uv")) return;
              (Array.isArray(child.material) ? child.material : [child.material]).forEach(material => material.dispose());
              const material = new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, roughness: .8 });
              child.material = material;
            });
          } catch { missingParts.push(part.name || part.guid || part.url); }
        } else if (part.textureUrl) missingParts.push(part.name || part.guid || part.url);
      } catch { missingParts.push(part.name || part.guid || part.url || "?"); }
      await Promise.all(part.children.map(child => addPart(child, group)));
    }
    await addPart(geometry, scaled, true);
    const box = new THREE.Box3().setFromObject(root);
    if (box.isEmpty()) { disposeModel(root); textures.forEach(texture => texture.dispose()); throw new Error("No preview geometry"); }
    setMissing(missingParts);
    return { object: root, size: box.getSize(new THREE.Vector3()).toArray() as Axes, dispose: () => textures.forEach(texture => texture.dispose()) };
  }, [geometry, scale, files, rawTextures]);
  return <><ModelViewer loadObject={loadObject} scale={unitScale} onSize={ignoreSize} onReady={onReady} viewFrame={viewFrame} />
    <p className="mp-controls">{t("mpControls")}</p>
    {!!missing.length && <p className="mp-note" role="status">{t("mpAssemblyPreviewPartial", { count: missing.length })}</p>}
  </>;
}
