export interface PeopleTopFolderItem {
  id: string;
  name: string;
  parentId?: string | null;
  isPersonalDefault?: boolean;
}

const PEOPLE_TOP_FOLDERS_KEY = "marhhub_people_top_folders_v1";

export const DEFAULT_PEOPLE_TOP_FOLDERS: PeopleTopFolderItem[] = [
  {
    id: "__personal__",
    name: "Personal Mail",
    parentId: null,
    isPersonalDefault: true,
  },
];

export function loadPeopleTopFolders(): PeopleTopFolderItem[] {
  try {
    const raw = localStorage.getItem(PEOPLE_TOP_FOLDERS_KEY);
    if (!raw) return DEFAULT_PEOPLE_TOP_FOLDERS.map((f) => ({ ...f }));
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return DEFAULT_PEOPLE_TOP_FOLDERS.map((f) => ({ ...f }));
    }
    return parsed
      .filter(
        (item): item is PeopleTopFolderItem =>
          Boolean(
            item &&
              typeof item.id === "string" &&
              item.id.trim() &&
              typeof item.name === "string" &&
              item.name.trim()
          )
      )
      .map((item) => ({
        id: item.id.trim(),
        name: item.name.trim(),
        parentId:
          typeof item.parentId === "string" && item.parentId.trim()
            ? item.parentId.trim()
            : null,
        isPersonalDefault: Boolean(item.isPersonalDefault || item.id === "__personal__"),
      }));
  } catch {
    return DEFAULT_PEOPLE_TOP_FOLDERS.map((f) => ({ ...f }));
  }
}

export function savePeopleTopFolders(items: PeopleTopFolderItem[]): void {
  try {
    localStorage.setItem(PEOPLE_TOP_FOLDERS_KEY, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

export function resetPeopleTopFolders(): PeopleTopFolderItem[] {
  const defaults = DEFAULT_PEOPLE_TOP_FOLDERS.map((f) => ({ ...f }));
  savePeopleTopFolders(defaults);
  return defaults;
}

export function getTopFolderDescendantIds(
  folders: PeopleTopFolderItem[],
  rootId: string
): Set<string> {
  const out = new Set<string>([rootId]);
  let changed = true;
  let guard = 0;
  while (changed && guard < 32) {
    changed = false;
    guard++;
    for (const f of folders) {
      if (f.parentId && out.has(f.parentId) && !out.has(f.id)) {
        out.add(f.id);
        changed = true;
      }
    }
  }
  return out;
}

export function buildTopFolderDepthList(
  folders: PeopleTopFolderItem[]
): Array<{ folder: PeopleTopFolderItem; depth: number; parentName: string | null }> {
  const idSet = new Set(folders.map((f) => f.id));
  const byId = new Map(folders.map((f) => [f.id, f]));
  const result: Array<{
    folder: PeopleTopFolderItem;
    depth: number;
    parentName: string | null;
  }> = [];
  const visited = new Set<string>();

  const walk = (parentId: string | null, depth: number) => {
    const children = folders.filter((f) => {
      const effectiveParent =
        f.parentId && idSet.has(f.parentId) && f.parentId !== f.id ? f.parentId : null;
      return effectiveParent === parentId;
    });
    for (const child of children) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      const pName =
        child.parentId && byId.has(child.parentId)
          ? byId.get(child.parentId)!.name
          : null;
      result.push({ folder: child, depth, parentName: pName });
      walk(child.id, depth + 1);
    }
  };

  walk(null, 0);
  // Safety fallback for any cyclic/orphaned nodes
  for (const f of folders) {
    if (!visited.has(f.id)) {
      result.push({ folder: f, depth: 0, parentName: null });
    }
  }
  return result;
}
