import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { lockPageScroll } from "../../tricks/scroll-lock.ts";
import "./ImagePreview.css";

type ImagePreviewProps = {
  src: string;
  alt: string;
  closeLabel: string;
  onClose: () => void;
  children?: ReactNode;
};

export default function ImagePreview({ src, alt, closeLabel, onClose, children }: ImagePreviewProps) {
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const unlock = lockPageScroll();
    closeButton.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKeyDown);
    return () => { unlock(); document.removeEventListener("keydown", onKeyDown); };
  }, [onClose]);

  return createPortal(<div className="image-preview" role="dialog" aria-modal="true" aria-label={alt} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <button ref={closeButton} className="image-preview-close" type="button" aria-label={closeLabel} onClick={onClose}>×</button>
    {children ?? <img src={src} alt={alt} />}
  </div>, document.body);
}
