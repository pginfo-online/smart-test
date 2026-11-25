import type { Request, Response } from "express";
import type { AuthService } from "../services/auth.js";
import type { AssetStore } from "../services/assets.js";
import { ApiError, json, success } from "../utils/http.js";
import * as forms from "../validators/index.js";
import { cleanUploads, receivedFiles } from "../middleware/upload.js";
import { sendAsset } from "./content.js";

export function authController(auth: AuthService, assets: AssetStore) {
  function setCookie(res: Response, session: Awaited<ReturnType<AuthService["login"]>>, message: string, status = 200) {
    res.cookie(auth.cookieName, session.token, { ...auth.cookieOptions, expires: session.expires });
    success(res, session.user, message, status);
  }
  return {
    register: json(async (req, res) => setCookie(res, await auth.register(forms.register.parse(req.body)), "Account created", 201)),
    login: json(async (req, res) => setCookie(res, await auth.login(forms.login.parse(req.body)), "Signed in")),
    logout: json(async (req, res) => {
      await auth.logout(req);
      res.clearCookie(auth.cookieName, auth.cookieOptions);
      success(res, null, "Signed out");
    }),
    me: json(async (req, res) => success(res, auth.view(req.user))),
    changePassword: json(async (req, res) => setCookie(res, await auth.changePassword(req.user._id, forms.changePassword.parse(req.body)), "Password changed")),
    updateProfile: json(async (req, res) => success(res, await auth.updateProfile(req.user._id, forms.profile.parse(req.body).name), "Profile updated")),
    updateAvatar: json(async (req: Request, res) => {
      try { success(res, await auth.updateAvatar(req.user._id, req.file), "Profile image updated"); }
      finally { await cleanUploads(receivedFiles(req)); }
    }),
    avatar: json(async (req, res) => {
      if (!req.user.profileImage || !req.user.profileMime) throw new ApiError(404, "Profile image not found.");
      await sendAsset(req, res, assets, { key: req.user.profileImage, mime: req.user.profileMime, name: "Profile image" }, true);
    }),
  };
}
