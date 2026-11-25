import type { Request, RequestHandler, Response } from "express";
import { Types } from "mongoose";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function success(res: Response, data: unknown, message = "Request successful", status = 200, pagination?: Pagination) {
  res.status(status).json({ success: true, message, data, ...(pagination && { pagination }) });
}

export type Pagination = { page: number; limit: number; total: number; totalPages: number };

export function pagination(page: number, limit: number, total: number): Pagination {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}

export function json<T extends Request>(handler: (req: T, res: Response) => Promise<unknown>): RequestHandler {
  return async (req, res) => { await handler(req as T, res); };
}

export function objectId(id: string) {
  return new Types.ObjectId(id);
}

export function isDuplicate(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}
