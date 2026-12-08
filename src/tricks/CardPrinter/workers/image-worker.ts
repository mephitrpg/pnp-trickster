import { imageOperations } from "./image-operations.ts";

const scope = self as unknown as {
  addEventListener(type: "message", handler: (event: MessageEvent) => void): void;
  postMessage(message: unknown): void;
};
// Serialize batches so restoring many large scans does not decode them all at once.
let queue = Promise.resolve();
scope.addEventListener("message", ({ data: { id, type, payload } }) => {
  queue = queue.then(async () => {
    try {
      if (!Object.hasOwn(imageOperations, type)) throw new Error("Unknown image operation");
      const result = await imageOperations[type as keyof typeof imageOperations](payload);
      scope.postMessage({ id, result });
    } catch (error) {
      scope.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
    }
  });
});
