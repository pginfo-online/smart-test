import { Activity, categories, FileRecord, User, type Category } from "../models/index.js";
import { pagination } from "../utils/http.js";
import { fileView } from "./files.js";
import type { Owner } from "./workspace.js";

export async function storage(ownerId: Owner, includeLargest = true) {
  const [user, groups, largestFiles] = await Promise.all([
    User.findById(ownerId).select("storageLimit").orFail(),
    FileRecord.aggregate<{ _id: { category: Category; isDeleted: boolean }; count: number; size: number }>([
      { $match: { ownerId } },
      { $group: { _id: { category: "$category", isDeleted: "$isDeleted" }, count: { $sum: 1 }, size: { $sum: "$size" } } },
    ]),
    includeLargest ? FileRecord.find({ ownerId, isDeleted: false }).sort({ size: -1, _id: 1 }).limit(10).lean() : [],
  ]);
  const breakdown = categories.map((category) => {
    const active = groups.find((group) => group._id.category === category && !group._id.isDeleted);
    return { category, count: active?.count ?? 0, bytes: active?.size ?? 0 };
  });
  const storageUsed = groups.reduce((total, group) => total + group.size, 0);
  return {
    totalFiles: breakdown.reduce((total, group) => total + group.count, 0),
    storageUsed, storageLimit: user.storageLimit, usagePercent: storageUsed / user.storageLimit * 100,
    trashBytes: groups.filter((group) => group._id.isDeleted).reduce((total, group) => total + group.size, 0),
    breakdown, largestFiles: largestFiles.map(fileView),
  };
}

export async function activity(ownerId: Owner, page: number, limit: number) {
  const [items, total] = await Promise.all([
    Activity.find({ ownerId }).sort({ createdAt: -1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Activity.countDocuments({ ownerId }),
  ]);
  return { data: items.map(({ _id, action, description, createdAt }) => ({ id: _id.toString(), action, description, createdAt })), pagination: pagination(page, limit, total) };
}
