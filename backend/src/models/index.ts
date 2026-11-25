import { model, Schema } from "mongoose";

const owner = { type: Schema.Types.ObjectId, ref: "User", required: true };
const folder = { type: Schema.Types.ObjectId, ref: "Folder", default: null };
export const categories = ["documents", "images", "videos", "audio", "other"] as const;
export type Category = typeof categories[number];

const userSchema = new Schema({
  name: { type: String, required: true, maxlength: 100 },
  email: { type: String, required: true, unique: true, lowercase: true, maxlength: 254 },
  password: { type: String, required: true, select: false },
  profileImage: { type: String, default: null },
  profileMime: { type: String, default: null },
  storageLimit: { type: Number, required: true, min: 1 },
  storageUsed: { type: Number, default: 0, min: 0 },
  authVersion: { type: Number, default: 0 },
  workspaceVersion: { type: Number, default: 0 },
}, { timestamps: true });

const fileSchema = new Schema({
  ownerId: owner,
  folderId: folder,
  name: { type: String, required: true, maxlength: 180 },
  nameKey: { type: String, required: true },
  searchTerms: { type: [String], required: true, select: false },
  originalName: { type: String, required: true },
  extension: { type: String, required: true },
  mimeType: { type: String, required: true },
  category: { type: String, enum: categories, required: true },
  size: { type: Number, min: 1, required: true },
  cloudinaryPublicId: { type: String, required: true, unique: true },
  cloudinaryUrl: { type: String, required: true },
  thumbnailUrl: { type: String, default: null },
  isFavorite: { type: Boolean, default: false },
  isDeleted: { type: Boolean, default: false },
  deletedAt: { type: Date, default: null },
  purging: { type: Boolean, default: false },
}, { timestamps: true });

fileSchema.index({ ownerId: 1, folderId: 1, nameKey: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } });
fileSchema.index({ ownerId: 1, isDeleted: 1, createdAt: -1, _id: 1 });
fileSchema.index({ ownerId: 1, isDeleted: 1, updatedAt: -1, _id: 1 });
fileSchema.index({ ownerId: 1, isDeleted: 1, category: 1, createdAt: -1 });
fileSchema.index({ ownerId: 1, isDeleted: 1, isFavorite: 1, createdAt: -1 });
fileSchema.index({ ownerId: 1, isDeleted: 1, deletedAt: -1 });
fileSchema.index({ ownerId: 1, isDeleted: 1, size: -1 });
fileSchema.index({ ownerId: 1, isDeleted: 1, extension: 1 });
fileSchema.index({ ownerId: 1, isDeleted: 1, searchTerms: 1 });

const folderSchema = new Schema({
  ownerId: owner,
  parentFolderId: folder,
  name: { type: String, required: true, maxlength: 100 },
  nameKey: { type: String, required: true },
  searchTerms: { type: [String], required: true, select: false },
}, { timestamps: true });
folderSchema.index({ ownerId: 1, parentFolderId: 1, nameKey: 1 }, { unique: true });
folderSchema.index({ ownerId: 1, searchTerms: 1 });

const activitySchema = new Schema({
  ownerId: owner,
  fileId: { type: Schema.Types.ObjectId, ref: "File", default: null },
  folderId: folder,
  action: { type: String, enum: ["upload", "create", "rename", "move", "delete", "restore"], required: true },
  description: { type: String, required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });
activitySchema.index({ ownerId: 1, createdAt: -1, _id: 1 });

const sessionSchema = new Schema({
  _id: { type: String, required: true },
  ownerId: owner,
  expiresAt: { type: Date, required: true },
});
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
sessionSchema.index({ ownerId: 1 });

export const User = model("User", userSchema);
export const FileRecord = model("File", fileSchema);
export const Folder = model("Folder", folderSchema);
export const Activity = model("Activity", activitySchema);
export const LoginSession = model("LoginSession", sessionSchema);
export const models = [User, FileRecord, Folder, Activity, LoginSession];
