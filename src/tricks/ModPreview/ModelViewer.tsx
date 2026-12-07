import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { useLocalization } from "../../LocalizationProvider";
import { createStage, disposeModel, loadModel, stageModel } from "./geometry";
import type { Axes } from "./model";
import { unpackModel, type PackedModel } from "./mesh-transfer";
import { Button } from "../../components/Button/Button";
import { processing } from "./workers/client";

export default function ModelViewer({ file, model, textureSrc, textureFile, loadObject, scale, onSize, onReady, rotateX = 0, viewFrame }: { file?: File; model?: PackedModel; textureSrc?: string; textureFile?: File; loadObject?: () => Promise<{ object: THREE.Object3D; size: Axes; dispose?: () => void }>; scale: Axes; onSize: (size: Axes) => void; onReady?: () => void; rotateX?: number; viewFrame?: { direction: Axes; up: Axes } }) {
  const host = useRef<HTMLDivElement>(null);
  const resetView = useRef<() => void>(() => {});
  const [status, setStatus] = useState("processing");
  const { t } = useLocalization();
  useEffect(() => {
    let cancelled = false;
    let cleanup = () => {};
    setStatus("processing");
    const source = loadObject ? loadObject() : model ? Promise.resolve(unpackModel(model)) : file ? loadModel(file) : Promise.reject(new Error("Missing model"));
    source.then(async ({ object, size, dispose: disposeExtra }: { object: THREE.Object3D; size: Axes; dispose?: () => void }) => {
      let texture: THREE.Texture | undefined;
      if (textureSrc || textureFile) {
        try {
          const url = textureFile ? URL.createObjectURL((await processing.request("image", { file: textureFile })).source) : undefined;
          try { texture = await new THREE.TextureLoader().loadAsync(url || textureSrc!); }
          finally { if (url) URL.revokeObjectURL(url); }
          texture.colorSpace = THREE.SRGBColorSpace;
          if (textureFile) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
          object.traverse(child => {
            if (!(child instanceof THREE.Mesh) || !child.geometry.getAttribute("uv")) return;
            (Array.isArray(child.material) ? child.material : [child.material]).forEach(material => material.dispose());
            child.material = new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, roughness: .8 });
          });
        } catch { disposeModel(object); if (!cancelled) { setStatus("mpImageError"); onReady?.(); } return; }
      }
      if (cancelled) { disposeModel(object); texture?.dispose(); disposeExtra?.(); return; }
      let renderer: THREE.WebGLRenderer;
      try { renderer = new THREE.WebGLRenderer({ antialias: true }); }
      catch { disposeModel(object); texture?.dispose(); disposeExtra?.(); setStatus("mpWebglError"); onReady?.(); return; }
      const element = host.current!;
      object.traverse(child => {
        if (!(child instanceof THREE.Mesh)) return;
        for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
          if (material instanceof THREE.MeshStandardMaterial && material.map) material.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
        }
      });
      const { scene, camera } = createStage();
      if (viewFrame) {
        const distance = camera.position.length();
        camera.position.set(...viewFrame.direction).normalize().multiplyScalar(distance);
        camera.up.set(...viewFrame.up).normalize();
        camera.lookAt(0, 0, 0);
      }
      object.rotation.x = rotateX;
      scene.add(stageModel(object, scale));
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.domElement.tabIndex = 0;
      element.appendChild(renderer.domElement);
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.minDistance = 1.2;
      controls.maxDistance = 20;
      controls.saveState();
      let firstRender = true;
      const render = () => {
        renderer.render(scene, camera);
        if (firstRender) { firstRender = false; onReady?.(); }
      };
      controls.addEventListener("change", render);
      const resize = new ResizeObserver(() => {
        const width = element.clientWidth, height = element.clientHeight;
        if (!width || !height) return;
        renderer.setSize(width, height);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        render();
      });
      resize.observe(element);
      const reset = () => { controls.reset(); render(); };
      resetView.current = reset;
      element.addEventListener("dblclick", reset);
      cleanup = () => {
        resetView.current = () => {};
        resize.disconnect(); element.removeEventListener("dblclick", reset);
        controls.dispose(); disposeModel(object); texture?.dispose(); disposeExtra?.(); renderer.dispose(); renderer.forceContextLoss();
        renderer.domElement.remove();
      };
      onSize(size);
      render();
      setStatus("");
    }).catch(() => { if (!cancelled) { setStatus("mpGeometryError"); onReady?.(); } });
    return () => { cancelled = true; cleanup(); };
  }, [file, model, textureSrc, textureFile, loadObject, scale, onSize, onReady, rotateX, viewFrame]);
  return <div className="mp-viewer" aria-label={t.text("mpViewerLabel")}>
    <div className="mp-canvas" ref={host} />
    {status && <p role="status">{t(status)}</p>}
    <Button className="mp-viewer-reset" variant="secondary" size="small" disabled={!!status} onClick={() => resetView.current()}>{t("mpResetView")}</Button>
  </div>;
}
