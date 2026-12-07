import { appStore } from "../../app-core";

const SAVED_FOLDER_KEY = "mod-preview.folder";

type DirectoryEntry = DirectoryHandle | FileHandle;
export type FileHandle = { kind: "file"; getFile(): Promise<File> };
export type DirectoryHandle = {
  kind: "directory";
  name: string;
  entries(): AsyncIterableIterator<[string, DirectoryEntry]>;
  queryPermission?(descriptor?: { mode: "read" }): Promise<PermissionState>;
  requestPermission?(descriptor?: { mode: "read" }): Promise<PermissionState>;
};

type PickerWindow = Window & { showDirectoryPicker?: () => Promise<DirectoryHandle> };

function picker() {
  return typeof window === "undefined" ? undefined : (window as PickerWindow).showDirectoryPicker;
}

export function canRememberFolder() {
  return !!picker();
}

export async function chooseDirectory() {
  const select = picker();
  return select ? select.call(window) : undefined;
}

export async function saveDirectory(directory: DirectoryHandle | null) {
  try { await appStore.set(SAVED_FOLDER_KEY, directory); } catch { /* Some browsers cannot persist directory handles. */ }
}

export async function savedDirectory() {
  try { return await appStore.get<DirectoryHandle>(SAVED_FOLDER_KEY); } catch { return undefined; }
}

export async function directoryPermission(directory: DirectoryHandle, request = false) {
  const method = request ? directory.requestPermission : directory.queryPermission;
  if (!method) return "prompt" as PermissionState;
  try { return await method.call(directory, { mode: "read" }); } catch { return "denied" as PermissionState; }
}

function withRelativePath(file: File, path: string) {
  try {
    Object.defineProperty(file, "webkitRelativePath", { value: path, configurable: true });
    return file;
  } catch {
    const copy = new File([file], file.name, { type: file.type, lastModified: file.lastModified });
    Object.defineProperty(copy, "webkitRelativePath", { value: path, configurable: true });
    return copy;
  }
}

export async function readDirectory(directory: DirectoryHandle) {
  const files: File[] = [];
  const visit = async (current: DirectoryHandle, path: string[]): Promise<void> => {
    for await (const [name, entry] of current.entries()) {
      const nextPath = [...path, name];
      if (entry.kind === "directory") await visit(entry, nextPath);
      else files.push(withRelativePath(await entry.getFile(), nextPath.join("/")));
    }
  };
  await visit(directory, [directory.name]);
  return files;
}
