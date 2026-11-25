import mongoose, { type ClientSession, type Types } from "mongoose";
import { Activity, User } from "../models/index.js";
import { ApiError } from "../utils/http.js";

export type Owner = Types.ObjectId;
export type Action = "upload" | "create" | "rename" | "move" | "delete" | "restore";

export function workspace<T>(ownerId: Owner, operation: (session: ClientSession) => Promise<T>) {
  return mongoose.connection.transaction(async (session) => {
    // Serialize mutations for an owner so quota, filenames and folder topology stay consistent.
    const result = await User.updateOne({ _id: ownerId }, { $inc: { workspaceVersion: 1 } }, { session, timestamps: false });
    if (!result.matchedCount) throw new ApiError(401, "Sign in to continue.");
    return operation(session);
  });
}

export function recordActivity(session: ClientSession, ownerId: Owner, action: Action, description: string, references: { fileId?: Owner; folderId?: Owner } = {}) {
  return Activity.create([{ ownerId, action, description, ...references }], { session });
}
