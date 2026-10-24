import "../../../../vendor/pako.min.js";
import "../../../../vendor/utif/UTIF.js";
import { operations } from "./operations";
import { modelTransfers, type PackedModel } from "../mesh-transfer";

const scope = self as unknown as {
  addEventListener(type: "message", handler: (event: MessageEvent) => void): void;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};
scope.addEventListener("message", async ({ data: { id, type, payload } }) => {
  try {
    if (!Object.hasOwn(operations, type)) throw new Error("Unknown Mod Preview operation");
    const result = await operations[type as keyof typeof operations](payload);
    scope.postMessage({ id, result }, type === "model" ? modelTransfers(result as PackedModel) : []);
  } catch (error) {
    scope.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
});
