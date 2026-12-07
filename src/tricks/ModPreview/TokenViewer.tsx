import { useCallback, useEffect, useState } from "react";
import { useLocalization } from "../../LocalizationProvider";
import ModelViewer from "./ModelViewer";
import type { Axes } from "./model";
import type { TokenMeasurements } from "./TokenDimensions";
import { processing } from "./workers/client";
import type { PackedModel } from "./mesh-transfer";

const unitScale: Axes = [1, 1, 1];

export default function TokenViewer({ token, textureSrc }: { token: TokenMeasurements; textureSrc: string }) {
  const { t } = useLocalization();
  const [model, setModel] = useState<PackedModel>();
  const [failed, setFailed] = useState(false);
  const onSize = useCallback((_size: Axes) => {}, []);
  const units = token.offline?.units;
  const dimensionsKey = units?.join(",");
  useEffect(() => {
    setModel(undefined); setFailed(false);
    if (!units || (!token.shapeFile && !token.rawFile)) return;
    let cancelled = false;
    // A missing or zero thickness still needs a visible surface in the viewer.
    const dimensions = units.map(value => value && value > 0 ? value : 0.01) as Axes;
    processing.request("tokenPreview", { file: token.shapeFile, rawFile: token.offline?.rawFallback ? undefined : token.rawFile, dimensions, standUp: token.standUp }).then(result => {
      if (!cancelled) setModel(result);
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [token.shapeFile, token.rawFile, token.offline?.rawFallback, token.standUp, dimensionsKey]);
  if (!units || failed) return null;
  return <>
    {model && textureSrc ? <><ModelViewer model={model} textureSrc={textureSrc} scale={unitScale} rotateX={-Math.PI / 2} onSize={onSize} />
      <p className="mp-controls">{t("mpControls")}</p></> : <p role="status">{t("processing")}</p>}
  </>;
}
