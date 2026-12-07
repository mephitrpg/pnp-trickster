import type { Translator } from "./localization";

declare global {
  interface Window {
    tr: Translator;
    boardGeneratorTranslate: Translator;
    withLoading: <T>(task: () => T | Promise<T>, message?: string) => Promise<T>;
    lockPageScroll: (allowedElement?: Element | null) => () => void;
    showPdfPreview: (bytes: Uint8Array | ArrayBuffer, filename?: string, options?: { pageLabels?: string[] }) => Promise<void>;
  }
}
