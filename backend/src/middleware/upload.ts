import { tmpdir } from "node:os";
import { unlink } from "node:fs/promises";
import multer, { MulterError } from "multer";
import type { Request, RequestHandler } from "express";

export function multipart(maxBytes: number, files: number) {
  const parser = multer({
    dest: tmpdir(), preservePath: true, defParamCharset: "utf8",
    limits: { fileSize: maxBytes + 1, files, fields: 2, fieldSize: 128, parts: files + 3 },
  });

  function enforce(parse: RequestHandler): RequestHandler {
    return (req, res, next) => parse(req, res, (error) => {
      if (error) return next(error);
      const received = receivedFiles(req);
      if (received.some((file) => file.size > maxBytes)) {
        void cleanUploads(received).then(() => next(new MulterError("LIMIT_FILE_SIZE")));
      } else {
        next();
      }
    });
  }

  return {
    single: (name: string) => enforce(parser.single(name)),
    array: (name: string, maxCount: number) => enforce(parser.array(name, maxCount)),
  };
}

export function receivedFiles(req: Request) {
  return req.file ? [req.file] : Array.isArray(req.files) ? req.files : [];
}

export async function cleanUploads(files: Express.Multer.File[]) {
  await Promise.allSettled(files.map((file) => unlink(file.path)));
}
