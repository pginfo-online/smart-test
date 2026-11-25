import { z } from "zod";
import { categories } from "../models/index.js";

export const id = z.string().regex(/^[a-f\d]{24}$/i, "Invalid resource ID").transform((value) => value.toLowerCase());
const email = z.string().trim().max(254).pipe(z.email()).transform((value) => value.toLowerCase());
export const password = z.string().min(8, "Password must contain at least 8 characters").max(72).refine((value) => Buffer.byteLength(value) <= 72, "Password must be at most 72 bytes");
export const fullName = z.string().trim().min(2, "Enter your full name").max(100).regex(/^[^\p{Cc}\p{Cf}]+$/u);
export const register = z.object({ name: fullName, email, password, confirmPassword: z.string() })
  .refine((data) => data.password === data.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" });
export const login = z.object({ email, password: z.string().min(1).max(72).refine((value) => Buffer.byteLength(value) <= 72) });
export const changePassword = z.object({ currentPassword: login.shape.password, password, confirmPassword: z.string() })
  .refine((data) => data.password === data.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" });
export const profile = z.object({ name: fullName });

const name = z.string().trim().min(1).max(180).regex(/^[^./\\\p{Cc}\p{Cf}][^/\\\p{Cc}\p{Cf}]*$/u, "Enter a name without path separators or control characters");
const target = id.nullable();
export const fileName = z.object({ name });
export const folderName = z.object({ name: name.max(100) });
export const createFolder = folderName.extend({ parentFolderId: target.default(null) });
export const moveFile = z.object({ folderId: target });
export const moveFolder = z.object({ parentFolderId: target });
export const upload = z.object({ folderId: z.union([id, z.literal("")]).optional().transform((value) => value || null) });
export const favorite = z.object({ isFavorite: z.boolean().optional() }).default({});
export const deleteFolder = z.object({ confirm: z.literal("true").optional() });
export const bulk = z.discriminatedUnion("action", [
  z.object({ action: z.literal("move"), ids: z.array(id).min(1).max(50), folderId: target }),
  z.object({ action: z.literal("delete"), ids: z.array(id).min(1).max(50) }),
  z.object({ action: z.literal("favorite"), ids: z.array(id).min(1).max(50), isFavorite: z.boolean() }),
]);
export const sorts = ["name-asc", "name-desc", "newest", "oldest", "largest", "smallest", "modified", "deleted"] as const;
const page = z.coerce.number().int().min(1).max(10_000).default(1);
const limit = z.coerce.number().int().min(1).max(50).default(20);
const nonnegative = z.coerce.number().int().nonnegative().optional();
export const list = z.object({
  page, limit,
  q: z.string().trim().max(120).optional(),
  folderId: z.union([id, z.literal("root")]).optional(),
  sort: z.enum(sorts).optional(),
  category: z.enum(categories).optional(),
  extension: z.string().trim().toLowerCase().regex(/^\.?[a-z\d]{1,12}$/).transform((value) => value.replace(/^\./, "")).optional(),
  minSize: nonnegative,
  maxSize: nonnegative,
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  favorite: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
}).refine((query) => query.minSize === undefined || query.maxSize === undefined || query.minSize <= query.maxSize, { path: ["maxSize"], message: "Maximum size must be at least the minimum size" })
  .refine((query) => !query.from || !query.to || query.from <= query.to, { path: ["to"], message: "End date must be on or after the start date" });
export const folderList = z.object({ page, limit, q: z.string().trim().max(120).optional(), parentFolderId: z.union([id, z.literal("root")]).optional(), sort: z.enum(sorts).optional() });
export const activityList = z.object({ page, limit });
export const searchPages = z.object({ folderPage: page });
export type ListQuery = z.output<typeof list>;
export type FolderQuery = z.output<typeof folderList>;
