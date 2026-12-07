import { useLayoutEffect, useRef, useState, type Ref } from "react";
import { useLocalization } from "../../LocalizationProvider";

export default function ThumbnailImage({ src, pending, error, errorLabel, image = false, containerRef }: { src: string; pending: boolean; error: boolean; errorLabel: string; image?: boolean; containerRef?: Ref<HTMLSpanElement> }) {
  const element = useRef<HTMLImageElement>(null);
  const [settled, setSettled] = useState({ src: "", failed: false });
  const { t } = useLocalization();
  const failed = error || (settled.src === src && settled.failed);
  const loading = !failed && (pending || (!!src && settled.src !== src));

  // Cached images may finish before their load event handler is attached.
  useLayoutEffect(() => {
    if (src && element.current?.complete) {
      setSettled({ src, failed: element.current.naturalWidth === 0 });
    }
  }, [src]);

  return <span ref={containerRef} className={`mp-thumbnail${image ? " mp-image-thumbnail" : ""}`} aria-busy={loading}>
    {failed ? <span>{errorLabel}</span> : src ? <img key={src} ref={element} src={src} alt="" loading="eager" onLoad={() => setSettled({ src, failed: false })} onError={() => setSettled({ src, failed: true })} /> : !pending && <span>⌕</span>}
    {loading && <span className="mp-item-loader" role="status" aria-label={t.text("processing")}><span className="loading-spinner" aria-hidden="true" /></span>}
  </span>;
}
