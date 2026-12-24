import { useRef, useState, type DragEvent } from "react";

// A dragleave also fires when the pointer moves between descendants. Track all
// entered elements so the drop target remains highlighted until it is left.
export function useFileDrop(onFiles: (files: FileList) => void) {
  const depth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const reset = () => { depth.current = 0; setDragging(false); };
  return {
    dragging,
    onDragEnter(event: DragEvent<HTMLElement>) {
      event.preventDefault();
      depth.current++;
      setDragging(true);
    },
    onDragOver(event: DragEvent<HTMLElement>) { event.preventDefault(); },
    onDragLeave(event: DragEvent<HTMLElement>) {
      event.preventDefault();
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setDragging(false);
    },
    onDrop(event: DragEvent<HTMLElement>) {
      event.preventDefault();
      reset();
      onFiles(event.dataTransfer.files);
    }
  };
}
