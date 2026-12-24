import { createBooklet, inspectPdf, splitPages } from "./operations.ts";
import type { BookletOptions, SplitOptions } from "./model.ts";

export type PdfWorkerRequest =
  | { type: "inspect"; file: File }
  | { type: "split"; file: File; split: SplitOptions }
  | { type: "booklet"; file: File; split: SplitOptions; booklet: BookletOptions; preserveOriginalAspect?: boolean };

const scope = self as unknown as {
  addEventListener(type: "message", handler: (event: MessageEvent<PdfWorkerRequest>) => void): void;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};

scope.addEventListener("message", async ({ data }) => {
  try {
    if (data.type === "inspect") {
      scope.postMessage({ result: await inspectPdf(data.file) });
      return;
    }
    const bytes = data.type === "booklet"
      ? await createBooklet(data.file, data.booklet, data.split, data.preserveOriginalAspect)
      : await splitPages(data.file, data.split);
    scope.postMessage({ result: bytes }, [bytes.buffer]);
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
});
