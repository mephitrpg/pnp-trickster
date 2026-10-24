import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { useLocalization } from "../../LocalizationProvider";
import { createStage, disposeModel, loadModel, stageModel } from "./geometry";
import type { Axes } from "./model";

export default function ModelViewer({ file, scale, onSize, onReady }: { file: File; scale: Axes; onSize: (size: Axes) => void; onReady?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState("processing");
  const { t } = useLocalization();
  useEffect(() => {
    let cancelled = false;
    let cleanup = () => {};
    setStatus("processing");
    loadModel(file).then(({ object, size }) => {
      if (cancelled) { disposeModel(object); return; }
      let renderer: THREE.WebGLRenderer;
      try { renderer = new THREE.WebGLRenderer({ antialias: true }); }
      catch { disposeModel(object); setStatus("mpWebglError"); onReady?.(); return; }
      const element = host.current!;
      const { scene, camera } = createStage();
      scene.add(stageModel(object, scale));
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.domElement.tabIndex = 0;
      element.appendChild(renderer.domElement);
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.minDistance = 1.2;
      controls.maxDistance = 20;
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
      element.addEventListener("dblclick", reset);
      cleanup = () => {
        resize.disconnect(); element.removeEventListener("dblclick", reset);
        controls.dispose(); disposeModel(object); renderer.dispose(); renderer.forceContextLoss();
        renderer.domElement.remove();
      };
      onSize(size);
      render();
      setStatus("");
    }).catch(() => { if (!cancelled) { setStatus("mpGeometryError"); onReady?.(); } });
    return () => { cancelled = true; cleanup(); };
  }, [file, scale, onSize, onReady]);
  return <div className="mp-viewer" aria-label={t.text("mpViewerLabel")}>
    <div className="mp-canvas" ref={host} />
    {status && <p role="status">{t(status)}</p>}
  </div>;
}
