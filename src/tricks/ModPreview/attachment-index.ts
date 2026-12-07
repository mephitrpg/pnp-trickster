import type { ModelReference } from "./model";

// A child is owned by the primary asset of its immediate parent. Leave
// unresolved children visible in the list rather than dropping their assets.
export function attachmentIndex<T extends ModelReference>(entries: T[]) {
  const owners = new Map<string, T>();
  const key = (guid: string, contained?: boolean) => `${contained ? "1" : "0"}:${guid}`;
  const rank = (entry: T) => entry.sourceKey === "ImageURL" ? 0 : entry.role === "mesh" ? 1 : 2;
  for (const entry of entries) if (entry.hasAttachments) for (const guid of entry.guids || []) {
    const id = key(guid, entry.contained), current = owners.get(id);
    if (!current || rank(entry) < rank(current)) owners.set(id, entry);
  }
  const parentOf = new Map<string, T>(), childrenOf = new Map<string, T[]>();
  for (const entry of entries) {
    const guid = entry.attachedTo?.guid;
    const parent = guid && owners.get(key(guid, entry.contained));
    if (!parent || parent.id === entry.id) continue;
    parentOf.set(entry.id, parent);
    const children = childrenOf.get(parent.id) || [];
    children.push(entry); childrenOf.set(parent.id, children);
  }
  function descendants(root: T): T[] {
    const result: T[] = [], seen = new Set([root.id]);
    function visit(parent: T) {
      for (const child of childrenOf.get(parent.id) || []) {
        if (seen.has(child.id)) continue;
        seen.add(child.id); result.push(child); visit(child);
      }
    }
    visit(root);
    return result;
  }
  function rootOf(entry: T): T {
    const seen = new Set<string>();
    while (parentOf.has(entry.id) && !seen.has(entry.id)) {
      seen.add(entry.id); entry = parentOf.get(entry.id)!;
    }
    return entry;
  }
  return { roots: entries.filter(entry => !parentOf.has(entry.id)), parentOf, descendants, rootOf };
}
