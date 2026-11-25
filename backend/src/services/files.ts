import { randomUUID } from "node:crypto";
import { extname } from "node:path";
import type { ClientSession, QueryFilter } from "mongoose";
import type { z } from "zod";
import { FileRecord, Folder, User } from "../models/index.js";
import { ApiError, objectId, pagination } from "../utils/http.js";
import { nameKey, prefixRange, safeUploadName, searchTerms } from "../utils/names.js";
import type { bulk, ListQuery } from "../validators/index.js";
import type { AssetStore } from "./assets.js";
import { inspectFile } from "./content-type.js";
import { find as folderById } from "./folders.js";
import { recordActivity, workspace, type Owner } from "./workspace.js";

type FileRecordType = NonNullable<Awaited<ReturnType<typeof find>>>;
type FileFields = Pick<FileRecordType, "_id" | "folderId" | "name" | "originalName" | "extension" | "mimeType" | "category" | "size" | "isFavorite" | "isDeleted" | "deletedAt" | "purging" | "createdAt" | "updatedAt">;
const sorts = {
  "name-asc": { nameKey: 1 }, "name-desc": { nameKey: -1 }, newest: { createdAt: -1 }, oldest: { createdAt: 1 },
  largest: { size: -1 }, smallest: { size: 1 }, modified: { updatedAt: -1 }, deleted: { deletedAt: -1 },
} as const;

export function fileView(file: FileFields) {
  return {
    id: file._id.toString(), name: file.name, originalName: file.originalName, extension: file.extension,
    mimeType: file.mimeType, category: file.category, size: file.size, folderId: file.folderId ?? null,
    isFavorite: file.isFavorite, isDeleted: file.isDeleted, deletedAt: file.deletedAt ?? null,
    purging: file.purging, createdAt: file.createdAt, updatedAt: file.updatedAt,
  };
}

export async function find(ownerId: Owner, id: string, session?: ClientSession) {
  const query = FileRecord.findOne({ _id: objectId(id), ownerId });
  if (session) query.session(session);
  const file = await query;
  if (!file) throw new ApiError(404, "File not found.");
  return file;
}

export async function browse(ownerId: Owner, query: ListQuery, mode: "files" | "favorites" | "recent" | "trash" = "files") {
  const filter: QueryFilter<FileRecordType> = { ownerId, isDeleted: mode === "trash" };
  if (query.folderId) {
    if (query.folderId !== "root") await folderById(ownerId, query.folderId);
    filter.folderId = query.folderId === "root" ? null : objectId(query.folderId);
  }
  if (mode === "favorites" || query.favorite !== undefined) filter.isFavorite = mode === "favorites" || query.favorite;
  if (query.category) filter.category = query.category;
  if (query.extension) filter.extension = query.extension;
  if (query.minSize !== undefined || query.maxSize !== undefined) {
    filter.size = { $gte: query.minSize ?? 0, $lte: query.maxSize ?? Number.MAX_SAFE_INTEGER };
  }
  if (query.from || query.to) {
    filter.createdAt = {
      ...(query.from && { $gte: new Date(query.from) }),
      ...(query.to && { $lt: new Date(Date.parse(query.to) + 86_400_000) }),
    };
  }
  if (query.q) {
    const range = prefixRange(query.q);
    const matchingFolders = mode === "trash" ? [] : (await Folder.find({ ownerId, searchTerms: range }).select("_id").limit(2_000).lean()).map((folder) => folder._id);
    filter.$or = [{ searchTerms: range }, ...(matchingFolders.length ? [{ folderId: { $in: matchingFolders } }] : [])];
  }
  const sort = query.sort ?? (mode === "trash" ? "deleted" : mode === "recent" ? "modified" : "newest");
  const [files, total] = await Promise.all([
    FileRecord.find(filter).sort({ ...sorts[sort], _id: 1 }).limit(query.limit).skip((query.page - 1) * query.limit).lean(),
    FileRecord.countDocuments(filter),
  ]);
  return { data: files.map(fileView), pagination: pagination(query.page, query.limit, total) };
}

async function distinctName(ownerId: Owner, folderId: Owner | null, base: string, extension: string, session: ClientSession, ignore?: Owner) {
  for (let i = 0; i < 10_000; i++) {
    const suffix = i ? ` (${i})` : "";
    const stem = base.slice(0, 179 - extension.length - suffix.length);
    const name = `${stem}${suffix}.${extension}`;
    const exists = await FileRecord.exists({ ownerId, folderId, nameKey: nameKey(name), isDeleted: false, ...(ignore && { _id: { $ne: ignore } }) }).session(session);
    if (!exists) return name;
  }
  throw new ApiError(409, "Choose a different filename.");
}

function updateName(file: FileRecordType, name: string) {
  file.name = name;
  file.nameKey = nameKey(name);
  file.searchTerms = searchTerms(name, file.originalName, file.extension, file.category);
}

function active(file: FileRecordType) {
  if (file.isDeleted || file.purging) throw new ApiError(404, "File not found.");
}

export function fileService(assets: AssetStore) {
  async function upload(ownerId: Owner, files: Express.Multer.File[], target: string | null, signal: AbortSignal) {
    if (!files.length) throw new ApiError(400, "Choose a file to upload.");
    if (target) await folderById(ownerId, target);
    const total = files.reduce((sum, file) => sum + file.size, 0);
    const quota = await User.findById(ownerId).select("storageUsed storageLimit").orFail();
    if (quota.storageUsed + total > quota.storageLimit) throw new ApiError(413, "This upload exceeds your storage limit.");

    const prepared = [];
    for (const file of files) {
      const originalName = safeUploadName(file.originalname);
      const extension = extname(originalName).slice(1).toLowerCase();
      const type = await inspectFile(file.path, extension);
      prepared.push({ ...type, originalName, extension, size: file.size, path: file.path, key: `smart-file/files/${ownerId}/${randomUUID()}.${extension}` });
    }

    const stored: { file: typeof prepared[number]; url: string }[] = [];
    const attempted: string[] = [];
    try {
      for (const file of prepared) {
        signal.throwIfAborted();
        attempted.push(file.key);
        stored.push({ file, url: await assets.put(file.path, file.key) });
      }
      signal.throwIfAborted();
      return await workspace(ownerId, async (session) => {
        const folderId = target ? (await folderById(ownerId, target, session))._id : null;
        const usage = await User.updateOne({ _id: ownerId, $expr: { $lte: [{ $add: ["$storageUsed", total] }, "$storageLimit"] } },
          { $inc: { storageUsed: total } }, { session, timestamps: false });
        if (!usage.modifiedCount) throw new ApiError(413, "This upload exceeds your storage limit.");
        const added = [];
        for (const { file, url } of stored) {
          const name = await distinctName(ownerId, folderId, file.originalName.slice(0, -(file.extension.length + 1)), file.extension, session);
          const [record] = await FileRecord.create([{
            ownerId, folderId, name, nameKey: nameKey(name), searchTerms: searchTerms(name, file.originalName, file.extension, file.category),
            originalName: file.originalName, extension: file.extension, mimeType: file.mimeType, size: file.size, category: file.category,
            cloudinaryPublicId: file.key, cloudinaryUrl: url,
          }], { session });
          await recordActivity(session, ownerId, "upload", `Uploaded “${name}”`, { fileId: record._id });
          added.push(fileView(record));
        }
        return added;
      });
    } catch (error) {
      const cleanup = await Promise.allSettled(attempted.map(async (key) => {
        if (!await FileRecord.exists({ ownerId, cloudinaryPublicId: key })) await assets.remove(key);
      }));
      if (cleanup.some((result) => result.status === "rejected")) console.error("Failed to clean up interrupted uploads");
      if (signal.aborted) throw new ApiError(400, "Upload cancelled.");
      throw error;
    }
  }

  async function purge(ownerId: Owner, id: string) {
    const asset = await workspace(ownerId, async (session) => {
      const file = await FileRecord.findOne({ _id: objectId(id), ownerId }).session(session);
      if (!file) throw new ApiError(404, "File not found.");
      if (!file.isDeleted) throw new ApiError(409, "Move the file to Trash before permanently deleting it.");
      if (!file.purging) await FileRecord.updateOne({ _id: file._id }, { purging: true }, { session, timestamps: false });
      return file.cloudinaryPublicId;
    });
    await assets.remove(asset);
    await workspace(ownerId, async (session) => {
      const file = await FileRecord.findOneAndDelete({ _id: objectId(id), ownerId, isDeleted: true, purging: true }, { session });
      if (file) await User.updateOne({ _id: ownerId }, { $inc: { storageUsed: -file.size } }, { session, timestamps: false });
    });
  }

  async function emptyTrash(ownerId: Owner) {
    let deleted = 0;
    let last: Owner | undefined;
    for (;;) {
      const items: { _id: Owner }[] = await FileRecord.find({ ownerId, isDeleted: true, ...(last && { _id: { $gt: last } }) }).select("_id").sort({ _id: 1 }).limit(50).lean();
      if (!items.length) return { deleted };
      for (const file of items) {
        try {
          await purge(ownerId, file._id.toString());
          deleted++;
        } catch (error) {
          if (error instanceof ApiError && [404, 409].includes(error.status)) continue;
          if (error instanceof ApiError && error.status === 502) throw new ApiError(502, `Removed ${deleted} file(s) before storage stopped responding. Retry to delete the remaining files.`);
          throw error;
        }
      }
      last = items.at(-1)!._id;
    }
  }

  return { upload, purge, emptyTrash, assets };
}

export function rename(ownerId: Owner, id: string, label: string) {
  return workspace(ownerId, async (session) => {
    const file = await find(ownerId, id, session);
    active(file);
    const suffix = `.${file.extension}`;
    const stem = label.toLowerCase().endsWith(suffix) ? label.slice(0, -suffix.length).trim() : label;
    const name = `${stem}${suffix}`;
    if (!stem || name.length > 180) throw new ApiError(400, "Enter a shorter filename.");
    if (file.name === name) return fileView(file);
    updateName(file, name);
    await file.save({ session });
    await recordActivity(session, ownerId, "rename", `Renamed file to “${name}”`, { fileId: file._id });
    return fileView(file);
  });
}

async function apply(file: FileRecordType, operation: z.output<typeof bulk>, target: Owner | null, session: ClientSession) {
  active(file);
  if (operation.action === "favorite") {
    file.isFavorite = operation.isFavorite;
    await file.save({ session });
    return;
  }
  if (operation.action === "move") {
    if ((file.folderId?.toString() ?? null) === (target?.toString() ?? null)) return;
    const stem = file.name.slice(0, -(file.extension.length + 1));
    updateName(file, await distinctName(file.ownerId, target, stem, file.extension, session, file._id));
    file.folderId = target;
  } else {
    file.isDeleted = true;
    file.deletedAt = new Date();
  }
  await file.save({ session });
  await recordActivity(session, file.ownerId, operation.action, `${operation.action === "move" ? "Moved" : "Moved to Trash"} “${file.name}”`, { fileId: file._id });
}

export function mutate(ownerId: Owner, operation: z.output<typeof bulk>) {
  return workspace(ownerId, async (session) => {
    const target = operation.action === "move" && operation.folderId ? (await folderById(ownerId, operation.folderId, session))._id : null;
    const changed = [];
    for (const id of new Set(operation.ids)) {
      const file = await find(ownerId, id, session);
      await apply(file, operation, target, session);
      changed.push(fileView(file));
    }
    return changed;
  });
}

export function favorite(ownerId: Owner, id: string, value?: boolean) {
  return workspace(ownerId, async (session) => {
    const file = await find(ownerId, id, session);
    await apply(file, { action: "favorite", ids: [id], isFavorite: value ?? !file.isFavorite }, null, session);
    return fileView(file);
  });
}

export function restore(ownerId: Owner, id: string) {
  return workspace(ownerId, async (session) => {
    const file = await find(ownerId, id, session);
    if (!file.isDeleted) return fileView(file);
    if (file.purging) throw new ApiError(409, "Permanent deletion has started. Retry deletion to finish removing this file.");
    const folder = file.folderId && await Folder.exists({ _id: file.folderId, ownerId }).session(session);
    file.folderId = folder ? folder._id : null;
    const stem = file.name.slice(0, -(file.extension.length + 1));
    updateName(file, await distinctName(ownerId, file.folderId, stem, file.extension, session));
    file.isDeleted = false;
    file.deletedAt = null;
    await file.save({ session });
    await recordActivity(session, ownerId, "restore", `Restored “${file.name}”`, { fileId: file._id });
    return fileView(file);
  });
}
