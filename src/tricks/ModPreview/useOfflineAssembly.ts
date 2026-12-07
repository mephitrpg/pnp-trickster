import { useEffect, useState } from "react";
import type { ObjectGeometry, AssemblyBounds } from "./assembly-bounds";
import type { Axes } from "./model";
import { processing } from "./workers/client";

export function useOfflineAssembly(geometry: ObjectGeometry | undefined, scale: Axes | undefined, files: File[], rawTextures: File[]) {
  const [state, setState] = useState<{ geometry: ObjectGeometry; result: AssemblyBounds }>();
  useEffect(() => {
    if (!geometry || !scale) return;
    let cancelled = false;
    processing.request("assembly", { geometry, scale, files, rawTextures }).then(result => {
      if (!cancelled) setState({ geometry, result });
    }).catch(() => { if (!cancelled) setState(undefined); });
    return () => { cancelled = true; };
  }, [geometry, scale, files, rawTextures]);
  return state?.geometry === geometry ? state?.result : undefined;
}
