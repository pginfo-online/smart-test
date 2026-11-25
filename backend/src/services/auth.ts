import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";
import type { CookieOptions, Request } from "express";
import type { z } from "zod";
import type { Config } from "../config/env.js";
import { LoginSession, User } from "../models/index.js";
import { ApiError, isDuplicate, objectId } from "../utils/http.js";
import type * as forms from "../validators/index.js";
import { workspace, type Owner } from "./workspace.js";
import type { AssetStore } from "./assets.js";
import { inspectFile } from "./content-type.js";

const cost = 12;
const fallbackHash = "$2b$12$jNSyHK.MvPPrUEg6wfX4VO7JJ6aZx0FmTqHoSC37B9SuPXrBeKMrq";
type UserRecord = NonNullable<Awaited<ReturnType<typeof findUser>>>;
const findUser = (id: Owner) => User.findById(id).exec();

export function userView(user: UserRecord, maxFileBytes: number) {
  return {
    id: user.id, name: user.name, email: user.email, profileImage: user.profileImage ? "/profile/image" : null,
    storageLimit: user.storageLimit, storageUsed: user.storageUsed, maxFileBytes, createdAt: user.createdAt,
  };
}

export function authService(config: Config, assets: AssetStore) {
  const cookieName = config.NODE_ENV === "production" ? "__Host-smart_file" : "smart_file";
  const cookieOptions: CookieOptions = { httpOnly: true, sameSite: "lax", secure: config.NODE_ENV === "production", path: "/" };
  const maxFileBytes = config.MAX_FILE_MB * 1024 * 1024;
  const view = (user: UserRecord) => userView(user, maxFileBytes);

  async function issue(user: UserRecord) {
    const sessionId = randomUUID();
    const token = jwt.sign({ ver: user.authVersion }, config.JWT_SECRET, {
      expiresIn: config.JWT_EXPIRES_IN as SignOptions["expiresIn"],
      subject: user.id, jwtid: sessionId, algorithm: "HS256", issuer: "smart-file",
    });
    const decoded = jwt.decode(token) as JwtPayload;
    const expires = new Date(decoded.exp! * 1000);
    await LoginSession.create({ _id: sessionId, ownerId: user._id, expiresAt: expires });
    return { token, expires, user: view(user) };
  }

  function claims(req: Request) {
    try {
      const payload = jwt.verify(req.cookies[cookieName] ?? "", config.JWT_SECRET, { issuer: "smart-file", algorithms: ["HS256"] });
      if (typeof payload === "string" || !payload.sub || !payload.jti || typeof payload.ver !== "number" || !/^[\da-f]{24}$/i.test(payload.sub)) throw new Error();
      return { ownerId: objectId(payload.sub), sessionId: payload.jti, version: payload.ver as number };
    } catch {
      throw new ApiError(401, "Sign in to continue.");
    }
  }

  return {
    cookieName, cookieOptions, view,
    async authenticate(req: Request) {
      const { ownerId, sessionId, version } = claims(req);
      const [user, session] = await Promise.all([
        User.findOne({ _id: ownerId, authVersion: version }),
        LoginSession.exists({ _id: sessionId, ownerId, expiresAt: { $gt: new Date() } }),
      ]);
      if (!user || !session) throw new ApiError(401, "Your session has ended. Sign in again.");
      return user;
    },
    async register(input: z.output<typeof forms.register>) {
      if (await User.exists({ email: input.email })) throw new ApiError(409, "An account already uses this email address.");
      try {
        return await issue(await User.create({
          name: input.name, email: input.email, password: await bcrypt.hash(input.password, cost),
          storageLimit: config.STORAGE_LIMIT_MB * 1024 * 1024,
        }));
      } catch (error) {
        if (isDuplicate(error)) throw new ApiError(409, "An account already uses this email address.");
        throw error;
      }
    },
    async login(input: z.output<typeof forms.login>) {
      const user = await User.findOne({ email: input.email }).select("+password");
      if (!await bcrypt.compare(input.password, user?.password ?? fallbackHash) || !user) throw new ApiError(401, "Email or password is incorrect.");
      return issue(user);
    },
    async logout(req: Request) {
      const session = validClaims(req);
      if (session) await LoginSession.deleteOne({ _id: session.sessionId, ownerId: session.ownerId });
    },
    async changePassword(ownerId: Owner, input: z.output<typeof forms.changePassword>) {
      const user = await User.findById(ownerId).select("+password");
      if (!user || !await bcrypt.compare(input.currentPassword, user.password)) throw new ApiError(400, "Current password is incorrect.");
      if (input.currentPassword === input.password) throw new ApiError(400, "Choose a password different from your current one.");
      const hash = await bcrypt.hash(input.password, cost);
      const updated = await workspace(ownerId, async (session) => {
        const record = await User.findOneAndUpdate({ _id: ownerId, authVersion: user.authVersion },
          { password: hash, $inc: { authVersion: 1 } }, { session, returnDocument: "after" });
        if (!record) throw new ApiError(409, "The password changed in another session. Sign in again.");
        await LoginSession.deleteMany({ ownerId }, { session });
        return record;
      });
      return issue(updated);
    },
    async updateProfile(ownerId: Owner, name: string) {
      const user = await User.findByIdAndUpdate(ownerId, { name }, { returnDocument: "after", runValidators: true });
      if (!user) throw new ApiError(401, "Sign in to continue.");
      return view(user);
    },
    async updateAvatar(ownerId: Owner, file?: Express.Multer.File) {
      if (!file) throw new ApiError(400, "Choose a profile image.");
      const extension = file.originalname.split(".").pop()?.toLowerCase() ?? "";
      if (!["jpg", "jpeg", "png", "webp", "gif"].includes(extension)) throw new ApiError(415, "Choose a JPEG, PNG, WebP, or GIF image.");
      const { mimeType } = await inspectFile(file.path, extension);
      const key = `smart-file/profiles/${ownerId}/${randomUUID()}.${extension}`;
      let previous;
      try {
        await assets.put(file.path, key);
        previous = await User.findByIdAndUpdate(ownerId, { profileImage: key, profileMime: mimeType });
        if (!previous) throw new ApiError(401, "Sign in to continue.");
      } catch (error) {
        await assets.remove(key).catch(() => console.error("Profile upload cleanup failed"));
        throw error;
      }
      if (previous.profileImage) await assets.remove(previous.profileImage).catch(() => console.error("Old profile image cleanup failed"));
      return view(await User.findById(ownerId).orFail());
    },
  };

  function validClaims(req: Request) {
    try { return claims(req); }
    catch { return null; }
  }
}

export type AuthService = ReturnType<typeof authService>;
export type AuthUser = Awaited<ReturnType<AuthService["authenticate"]>>;
