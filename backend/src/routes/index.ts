import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import type { Config } from "../config/env.js";
import { authController } from "../controllers/auth.js";
import { libraryController } from "../controllers/library.js";
import { requireAuth } from "../middleware/auth.js";
import { multipart } from "../middleware/upload.js";
import type { AssetStore } from "../services/assets.js";
import { authService } from "../services/auth.js";
import { fileService } from "../services/files.js";
import { success } from "../utils/http.js";

export function apiRoutes(config: Config, assets: AssetStore) {
  const router = Router();
  const auth = authService(config, assets);
  const session = authController(auth, assets);
  const library = libraryController(fileService(assets));
  const uploads = multipart(config.MAX_FILE_MB * 1024 * 1024, 5);
  const avatar = multipart(2 * 1024 * 1024, 1);
  const response = { success: false, message: "Too many requests. Try again shortly.", errors: [] };
  const loginLimit = rateLimit({ windowMs: 15 * 60_000, limit: 30, skipSuccessfulRequests: true, standardHeaders: "draft-8", legacyHeaders: false, message: response });
  const uploadLimit = rateLimit({ windowMs: 60_000, limit: 36, keyGenerator: (req) => req.user.id, standardHeaders: "draft-8", legacyHeaders: false, message: response });

  router.get("/health", (_req, res) => success(res, { status: "ok" }));
  router.post("/auth/register", loginLimit, session.register);
  router.post("/auth/login", loginLimit, session.login);
  router.post("/auth/logout", session.logout);
  router.use(requireAuth(auth));
  router.get("/auth/me", session.me);
  router.put("/auth/change-password", loginLimit, session.changePassword);
  router.get("/profile", session.me);
  router.put("/profile", session.updateProfile);
  router.put("/profile/image", uploadLimit, avatar.single("image"), session.updateAvatar);
  router.get("/profile/image", session.avatar);

  router.get("/files", library.browse());
  router.post("/files/upload", uploadLimit, uploads.single("file"), library.upload(false));
  router.post("/files/upload/multiple", uploadLimit, uploads.array("files", 5), library.upload(true));
  router.post("/files/bulk", library.bulk);
  router.get("/files/:id", library.file);
  router.patch("/files/:id", library.renameFile);
  router.delete("/files/:id", library.trashFile);
  router.post("/files/:id/restore", library.restore);
  router.delete("/files/:id/permanent", library.purge);
  router.get("/files/:id/download", library.content(false));
  router.get("/files/:id/preview", library.content(true));
  router.post("/files/:id/favorite", library.favorite);
  router.post("/files/:id/move", library.moveFile);

  router.get("/folders", library.folders);
  router.post("/folders", library.createFolder);
  router.get("/folders/:id", library.folder);
  router.get("/folders/:id/files", library.folderFiles);
  router.patch("/folders/:id", library.renameFolder);
  router.delete("/folders/:id", library.deleteFolder);
  router.post("/folders/:id/move", library.moveFolder);

  router.get("/dashboard/overview", library.storage(false));
  router.get("/dashboard/recent-files", library.recentFiles);
  router.get("/dashboard/storage", library.storage(false));
  router.get("/dashboard/activity", library.activity);
  router.get("/search", library.search);
  router.get("/favorites", library.browse("favorites"));
  router.get("/recent", library.browse("recent"));
  router.get("/trash", library.browse("trash"));
  router.delete("/trash/empty", library.emptyTrash);
  router.get("/storage", library.storage(true));
  return router;
}
