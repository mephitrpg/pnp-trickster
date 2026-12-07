import { useEffect, useRef, useState } from "react";

// Decode images and generate model previews only near the visible gallery.
export function useThumbnailVisibility() {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (typeof IntersectionObserver === "undefined") { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: "300px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, visible };
}
