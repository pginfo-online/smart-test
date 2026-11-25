import type { Request, Response } from "express";
import { cleanUploads, receivedFiles } from "../middleware/upload.js";
import * as files from "../services/files.js";
import * as folders from "../services/folders.js";
import * as overview from "../services/overview.js";
import { ApiError, json, success, type Pagination } from "../utils/http.js";
import * as inputs from "../validators/index.js";
import { sendAsset } from "./content.js";

function id(req: Request) {
  return inputs.id.parse(req.params.id);
}

function list(res: Response, result: { data: unknown; pagination: Pagination }) {
  success(res, result.data, "Results retrieved", 200, result.pagination);
}

export function libraryController(service: ReturnType<typeof files.fileService>) {
  const browse = (mode: Parameters<typeof files.browse>[2] = "files") => json(async (req, res) => {
    list(res, await files.browse(req.user._id, inputs.list.parse(req.query), mode));
  });
  const content = (inline: boolean) => json(async (req, res) => {
    const file = await files.find(req.user._id, id(req));
    if (file.isDeleted || file.purging) throw new ApiError(404, "File not found.");
    const previewable = ["pdf", "jpg", "jpeg", "png", "gif", "webp", "svg", "mp4", "webm", "mov", "avi", "mkv", "mp3", "wav", "aac", "m4a", "ogg", "txt", "csv", "json", "md", "log"];
    if (inline && !previewable.includes(file.extension)) throw new ApiError(415, "This format is available for download.");
    await sendAsset(req, res, service.assets, { key: file.cloudinaryPublicId, mime: file.mimeType, name: file.name, size: file.size }, inline);
  });

  return {
    browse, content,
    upload: (multiple: boolean) => json(async (req, res) => {
      const uploads = receivedFiles(req);
      const abort = new AbortController();
      const onClose = () => { if (!res.writableEnded) abort.abort(); };
      res.on("close", onClose);
      try {
        const { folderId } = inputs.upload.parse(req.body ?? {});
        const added = await service.upload(req.user._id, uploads, folderId, abort.signal);
        success(res, multiple ? added : added[0], "Upload complete", 201);
      } finally {
        res.off("close", onClose);
        await cleanUploads(uploads);
      }
    }),
    file: json(async (req, res) => success(res, files.fileView(await files.find(req.user._id, id(req))))),
    renameFile: json(async (req, res) => success(res, await files.rename(req.user._id, id(req), inputs.fileName.parse(req.body).name), "File renamed")),
    trashFile: json(async (req, res) => success(res, (await files.mutate(req.user._id, { action: "delete", ids: [id(req)] }))[0], "Moved to Trash")),
    restore: json(async (req, res) => success(res, await files.restore(req.user._id, id(req)), "File restored")),
    purge: json(async (req, res) => {
      await service.purge(req.user._id, id(req));
      success(res, null, "File permanently deleted");
    }),
    emptyTrash: json(async (req, res) => success(res, await service.emptyTrash(req.user._id), "Trash emptied")),
    favorite: json(async (req, res) => success(res, await files.favorite(req.user._id, id(req), inputs.favorite.parse(req.body).isFavorite))),
    moveFile: json(async (req, res) => success(res, (await files.mutate(req.user._id, { action: "move", ids: [id(req)], ...inputs.moveFile.parse(req.body) }))[0], "File moved")),
    bulk: json(async (req, res) => success(res, await files.mutate(req.user._id, inputs.bulk.parse(req.body)), "Files updated")),
    folders: json(async (req, res) => list(res, await folders.browseFolders(req.user._id, inputs.folderList.parse(req.query)))),
    folder: json(async (req, res) => success(res, await folders.details(req.user._id, id(req)))),
    folderFiles: json(async (req, res) => list(res, await files.browse(req.user._id, inputs.list.parse({ ...req.query, folderId: id(req) })))),
    createFolder: json(async (req, res) => {
      const { name, parentFolderId } = inputs.createFolder.parse(req.body);
      success(res, await folders.create(req.user._id, name, parentFolderId), "Folder created", 201);
    }),
    renameFolder: json(async (req, res) => success(res, await folders.rename(req.user._id, id(req), inputs.folderName.parse(req.body).name), "Folder renamed")),
    moveFolder: json(async (req, res) => success(res, await folders.move(req.user._id, id(req), inputs.moveFolder.parse(req.body).parentFolderId), "Folder moved")),
    deleteFolder: json(async (req, res) => success(res, await folders.remove(req.user._id, id(req), !!inputs.deleteFolder.parse(req.query).confirm), "Folder deleted")),
    search: json(async (req, res) => {
      const query = inputs.list.parse(req.query);
      const { folderPage } = inputs.searchPages.parse(req.query);
      const [fileResults, folderResults] = await Promise.all([
        files.browse(req.user._id, query),
        folders.browseFolders(req.user._id, { page: folderPage, limit: query.limit, q: query.q, parentFolderId: query.folderId, sort: query.sort }),
      ]);
      success(res, { files: fileResults.data, folders: folderResults.data, folderPagination: folderResults.pagination }, "Search results retrieved", 200, fileResults.pagination);
    }),
    storage: (largest: boolean) => json(async (req, res) => success(res, await overview.storage(req.user._id, largest))),
    recentFiles: json(async (req, res) => list(res, await files.browse(req.user._id, inputs.list.parse({ limit: 6, sort: "newest", ...req.query })))),
    activity: json(async (req, res) => {
      const { page, limit } = inputs.activityList.parse(req.query);
      list(res, await overview.activity(req.user._id, page, limit));
    }),
  };
}
