import type { Translator } from "./localization";
import type { PdfGenerationProgress } from "./components/PdfPreview/types";

declare global {
  interface Window {
    tr: Translator;
    boardGeneratorTranslate: Translator;
    withLoading: <T>(task: () => T | Promise<T>, message?: string) => Promise<T>;
    lockPageScroll: (allowedElement?: Element | null) => () => void;
    showPdfPreview: (bytes: Uint8Array | ArrayBuffer | ((onProgress: (progress: PdfGenerationProgress) => void, onPage: (bytes: Uint8Array) => void, signal: AbortSignal) => Promise<Uint8Array | ArrayBuffer>), filename?: string, options?: { pageLabels?: string[]; createLayered?: (format: "psd" | "ora", signal: AbortSignal) => Promise<Uint8Array> }) => Promise<void>;
  }
}
