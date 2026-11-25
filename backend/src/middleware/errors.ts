import type { ErrorRequestHandler } from "express";
import { MulterError } from "multer";
import { ZodError } from "zod";
import { ApiError, isDuplicate } from "../utils/http.js";

export const errors: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof ApiError) {
    res.status(error.status).json({ success: false, message: error.message, errors: [] });
  } else if (error instanceof ZodError) {
    res.status(400).json({ success: false, message: error.issues[0]?.message || "Review your input.", errors: error.issues.map(({ path, message }) => ({ field: path.join("."), message })) });
  } else if (error instanceof MulterError) {
    const tooLarge = error.code === "LIMIT_FILE_SIZE";
    res.status(tooLarge ? 413 : 400).json({ success: false, message: tooLarge ? "The file exceeds the upload size limit." : "The upload contains too many files or invalid fields.", errors: [] });
  } else if (isDuplicate(error)) {
    res.status(409).json({ success: false, message: "An item with this name already exists.", errors: [] });
  } else if (error?.status === 400 || error?.status === 413) {
    res.status(error.status).json({ success: false, message: "Invalid or oversized request body.", errors: [] });
  } else {
    console.error("Unhandled API error", error instanceof Error ? error.name : "Unknown error");
    res.status(500).json({ success: false, message: "The request could not be completed. Please try again.", errors: [] });
  }
};
