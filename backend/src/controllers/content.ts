import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Request, Response as ExpressResponse } from "express";
import { create as disposition } from "content-disposition";
import { ApiError } from "../utils/http.js";
import type { AssetStore } from "../services/assets.js";

type Asset = { key: string; mime: string; name: string; size?: number };

function parseRange(header: string | undefined, size: number | undefined) {
  if (!header || !size) return undefined;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start <= end && end < size && start >= 0 ? { start, end } : null;
}

async function* slice(body: Readable, start: number, end: number) {
  let offset = 0;
  for await (const value of body) {
    const chunk = value as Buffer;
    const next = offset + chunk.length;
    if (next > start) yield chunk.subarray(Math.max(0, start - offset), Math.min(chunk.length, end + 1 - offset));
    offset = next;
    if (offset > end) break;
  }
}

export async function sendAsset(req: Request, res: ExpressResponse, assets: AssetStore, asset: Asset, inline: boolean) {
  const size = asset.size;
  const range = parseRange(req.get("range"), size);
  if (range === null) {
    res.set("Content-Range", `bytes */${size}`);
    throw new ApiError(416, "Requested byte range is unavailable.");
  }
  const upstream = await assets.read(asset.key, range && `bytes=${range.start}-${range.end}`);
  if (!upstream.ok || !upstream.body) {
    await upstream.body?.cancel();
    throw new ApiError(502, "Storage could not open the file. Please retry.");
  }
  const encoding = upstream.headers.get("content-encoding");
  const length = upstream.headers.get("content-length");
  res.set({
    "Content-Type": inline ? asset.mime : "application/octet-stream",
    "Content-Disposition": disposition(asset.name, { type: inline ? "inline" : "attachment" }),
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  if (size) res.set("Accept-Ranges", "bytes");
  if (range) {
    res.status(206).set({ "Content-Range": `bytes ${range.start}-${range.end}/${size}`, "Content-Length": String(range.end - range.start + 1) });
  } else if (size || (length && (!encoding || encoding === "identity"))) {
    res.set("Content-Length", String(size ?? length));
  }
  const stream = Readable.fromWeb(upstream.body as import("node:stream/web").ReadableStream<Uint8Array>);
  try {
    await pipeline(range && upstream.status !== 206 ? slice(stream, range.start, range.end) : stream, res);
  } catch (error) {
    if (!res.destroyed) throw error;
  }
}
