import type { ClientSession } from "mongoose";
import { FileRecord, Folder } from "../models/index.js";
import { ApiError, objectId, pagination } from "../utils/http.js";
import { nameKey, prefixRange, searchTerms } from "../utils/names.js";
import type { FolderQuery } from "../validators/index.js";
import { recordActivity, workspace, type Owner } from "./workspace.js";

const maxDepth = 32;
const maxFolders = 2_000;
type FolderRecord = NonNullable<Awaited<ReturnType<typeof find>>>;
type FolderFields = Pick<FolderRecord, "_id" | "name" | "parentFolderId" | "createdAt" | "updatedAt">;

export function folderView(folder: FolderFields, fileCount = 0) {
  return { id: folder._id.toString(), name: folder.name, parentFolderId: folder.parentFolderId ?? null, fileCount, createdAt: folder.createdAt, updatedAt: folder.updatedAt };
}

export async function find(ownerId: Owner, id: string, session?: ClientSession) {
  const query = Folder.findOne({ _id: objectId(id), ownerId });
  if (session) query.session(session);
  const folder = await query;
  if (!folder) throw new ApiError(404, "Folder not found.");
  return folder;
}

export async function browseFolders(ownerId: Owner, query: FolderQuery) {
  const filter = {
    ownerId,
    ...(query.parentFolderId && { parentFolderId: query.parentFolderId === "root" ? null : objectId(query.parentFolderId) }),
    ...(query.q && { searchTerms: prefixRange(query.q) }),
  };
  const sorts = {
    "name-asc": { nameKey: 1 }, "name-desc": { nameKey: -1 }, newest: { createdAt: -1 }, oldest: { createdAt: 1 },
    largest: { nameKey: 1 }, smallest: { nameKey: 1 }, modified: { updatedAt: -1 }, deleted: { createdAt: -1 },
  } as const;
  const [folders, total] = await Promise.all([
    Folder.find(filter).sort({ ...sorts[query.sort ?? "name-asc"], _id: 1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    Folder.countDocuments(filter),
  ]);
  const counts = await FileRecord.aggregate<{ _id: Owner; count: number }>([
    { $match: { ownerId, isDeleted: false, folderId: { $in: folders.map((item) => item._id) } } },
    { $group: { _id: "$folderId", count: { $sum: 1 } } },
  ]);
  const countById = new Map(counts.map(({ _id, count }) => [_id.toString(), count]));
  return { data: folders.map((item) => folderView(item, countById.get(item._id.toString()))), pagination: pagination(query.page, query.limit, total) };
}

async function ancestors(ownerId: Owner, id: string | null, session?: ClientSession) {
  const path: FolderRecord[] = [];
  while (id) {
    if (path.length >= maxDepth || path.some((item) => item.id === id)) throw new ApiError(409, "Invalid folder hierarchy.");
    const current = await find(ownerId, id, session);
    path.unshift(current);
    id = current.parentFolderId?.toString() ?? null;
  }
  return path;
}

async function tree(ownerId: Owner, root: FolderRecord, session?: ClientSession) {
  const query = Folder.find({ ownerId }).select("_id parentFolderId").limit(maxFolders + 1).lean();
  if (session) query.session(session);
  const folders = await query;
  const children = new Map<string, Owner[]>();
  for (const folder of folders) {
    const key = folder.parentFolderId?.toString() ?? "";
    const group = children.get(key) ?? [];
    group.push(folder._id);
    children.set(key, group);
  }
  const items = [root._id];
  const visited = new Set([root.id]);
  let queue = [root._id];
  let depth = 0;
  while (queue.length) {
    depth++;
    const next: Owner[] = [];
    for (const id of queue) {
      for (const child of children.get(id.toString()) ?? []) {
        if (visited.has(child.toString())) throw new ApiError(409, "Invalid folder hierarchy.");
        visited.add(child.toString());
        next.push(child);
      }
    }
    items.push(...next);
    queue = next;
  }
  return { ids: items, depth };
}

export async function details(ownerId: Owner, id: string) {
  const path = await ancestors(ownerId, id);
  const current = path.at(-1)!;
  const { ids } = await tree(ownerId, current);
  const [direct, nested] = await Promise.all([
    FileRecord.countDocuments({ ownerId, isDeleted: false, folderId: current._id }),
    FileRecord.countDocuments({ ownerId, isDeleted: false, folderId: { $in: ids } }),
  ]);
  return { ...folderView(current, direct), ancestors: path.map((item) => ({ id: item.id, name: item.name })), descendantFolders: ids.length - 1, descendantFiles: nested };
}

export function create(ownerId: Owner, name: string, parentFolderId: string | null) {
  return workspace(ownerId, async (session) => {
    const [parentCount, folderCount] = [
      (await ancestors(ownerId, parentFolderId, session)).length,
      await Folder.countDocuments({ ownerId }).session(session),
    ];
    if (parentCount >= maxDepth || folderCount >= maxFolders) throw new ApiError(409, "The workspace has reached its folder or nesting limit.");
    const [folder] = await Folder.create([{ ownerId, parentFolderId: parentFolderId ? objectId(parentFolderId) : null, name, nameKey: nameKey(name), searchTerms: searchTerms(name) }], { session });
    await recordActivity(session, ownerId, "create", `Created “${name}”`, { folderId: folder._id });
    return folderView(folder);
  });
}

export function rename(ownerId: Owner, id: string, name: string) {
  return workspace(ownerId, async (session) => {
    const folder = await find(ownerId, id, session);
    if (folder.name !== name) {
      folder.name = name;
      folder.nameKey = nameKey(name);
      folder.searchTerms = searchTerms(name);
      await folder.save({ session });
      await recordActivity(session, ownerId, "rename", `Renamed folder to “${name}”`, { folderId: folder._id });
    }
    return folderView(folder);
  });
}

export function move(ownerId: Owner, id: string, parentFolderId: string | null) {
  return workspace(ownerId, async (session) => {
    const folder = await find(ownerId, id, session);
    const path = await ancestors(ownerId, parentFolderId, session);
    if (path.some((item) => item.id === id)) throw new ApiError(409, "A folder cannot be moved into itself or a subfolder.");
    if ((folder.parentFolderId?.toString() ?? null) === parentFolderId) return folderView(folder);
    if (path.length + (await tree(ownerId, folder, session)).depth > maxDepth) throw new ApiError(409, "The destination is nested too deeply.");
    folder.parentFolderId = parentFolderId ? objectId(parentFolderId) : null;
    await folder.save({ session });
    await recordActivity(session, ownerId, "move", `Moved folder “${folder.name}”`, { folderId: folder._id });
    return folderView(folder);
  });
}

export function remove(ownerId: Owner, id: string, confirmed: boolean) {
  return workspace(ownerId, async (session) => {
    const folder = await find(ownerId, id, session);
    const { ids } = await tree(ownerId, folder, session);
    const filter = { ownerId, folderId: { $in: ids }, isDeleted: false };
    if (!confirmed && (ids.length > 1 || await FileRecord.exists(filter).session(session))) {
      throw new ApiError(409, "Confirm deletion of this folder and its contents.");
    }
    const files = await FileRecord.updateMany(filter, { isDeleted: true, deletedAt: new Date() }, { session });
    await Folder.deleteMany({ ownerId, _id: { $in: ids } }, { session });
    await recordActivity(session, ownerId, "delete", `Deleted folder “${folder.name}”`, { folderId: folder._id });
    return { folders: ids.length, files: files.modifiedCount };
  });
}
