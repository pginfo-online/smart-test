import { readFile } from "node:fs/promises";
import { fileTypeFromBuffer } from "file-type";
import { fromBuffer } from "yauzl";
import { SaxesParser } from "saxes";
import type { Category } from "../models/index.js";
import { ApiError } from "../utils/http.js";

const officeMime = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
const binary: Record<string, [Category, string, ...string[]]> = {
  jpg: ["images", "image/jpeg", "jpg"], jpeg: ["images", "image/jpeg", "jpg"],
  png: ["images", "image/png", "png", "apng"], gif: ["images", "image/gif", "gif"], webp: ["images", "image/webp", "webp"],
  pdf: ["documents", "application/pdf", "pdf"],
  mp4: ["videos", "video/mp4", "mp4"], avi: ["videos", "video/x-msvideo", "avi"], mov: ["videos", "video/quicktime", "mov"],
  mkv: ["videos", "video/x-matroska", "mkv"], webm: ["videos", "video/webm", "webm"],
  mp3: ["audio", "audio/mpeg", "mp3"], wav: ["audio", "audio/wav", "wav"], aac: ["audio", "audio/aac", "aac"],
  m4a: ["audio", "audio/mp4", "m4a"], ogg: ["audio", "audio/ogg", "ogg", "oga", "opus", "spx"],
  zip: ["other", "application/zip", "zip", "docx", "xlsx", "pptx"], gz: ["other", "application/gzip", "gz"],
  "7z": ["other", "application/x-7z-compressed", "7z"], rar: ["other", "application/vnd.rar", "rar"],
};

function officePackage(buffer: Buffer, part: string): Promise<boolean> {
  return new Promise((resolve) => {
    fromBuffer(buffer, { lazyEntries: true }, (error, zip) => {
      if (error || !zip) return resolve(false);
      const required = new Set(["[Content_Types].xml", "_rels/.rels", part]);
      let inspected = 0;
      zip.on("error", () => { zip.close(); resolve(false); });
      zip.on("end", () => resolve(required.size === 0));
      zip.on("entry", (entry) => {
        required.delete(entry.fileName);
        if (++inspected > 10_000 || (entry.generalPurposeBitFlag & 1)) {
          zip.close();
          resolve(false);
        } else {
          zip.readEntry();
        }
      });
      zip.readEntry();
    });
  });
}

export async function inspectFile(path: string, extension: string): Promise<{ category: Category; mimeType: string }> {
  const buffer = await readFile(path);
  if (!buffer.length) throw new ApiError(400, "Empty files cannot be uploaded.");
  const detected = await fileTypeFromBuffer(buffer).catch(() => undefined);
  const definition = Object.hasOwn(binary, extension) ? binary[extension] : undefined;
  if (definition && detected && definition.slice(2).includes(detected.ext)) {
    return { category: definition[0], mimeType: definition[1] };
  }

  if (extension === "docx" || extension === "xlsx" || extension === "pptx") {
    const part = { docx: "word/document.xml", xlsx: "xl/workbook.xml", pptx: "ppt/presentation.xml" }[extension];
    if (await officePackage(buffer, part)) return { category: "documents", mimeType: officeMime[extension] };
  }
  if (extension === "doc" || extension === "xls" || extension === "ppt") {
    const streams = { doc: ["WordDocument"], xls: ["Workbook", "Book"], ppt: ["PowerPoint Document"] }[extension];
    const mimeType = { doc: "application/msword", xls: "application/vnd.ms-excel", ppt: "application/vnd.ms-powerpoint" }[extension];
    const compoundHeader = Buffer.from("d0cf11e0a1b11ae1", "hex");
    if (buffer.length >= 512 && buffer.subarray(0, 8).equals(compoundHeader) && streams.some((name) => buffer.includes(Buffer.from(name + "\0", "utf16le")))) {
      return { category: "documents", mimeType };
    }
  }

  if (["txt", "csv", "svg", "json", "md", "log"].includes(extension) && !detected) {
    const text = decodeText(buffer);
    if (text !== null && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) {
      if (extension === "svg") {
        if (staticSvg(text)) return { category: "images", mimeType: "image/svg+xml" };
      } else if (extension === "json") {
        try {
          JSON.parse(text);
          return { category: "other", mimeType: "application/json" };
        } catch { /* Report a type mismatch below. */ }
      } else {
        return { category: extension === "txt" || extension === "csv" ? "documents" : "other", mimeType: extension === "csv" ? "text/csv" : "text/plain" };
      }
    }
  }
  throw new ApiError(415, "This file type is unsupported or its contents do not match its extension.");
}

function decodeText(buffer: Buffer) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buffer); }
  catch { return null; }
}

const svgNamespace = "http://www.w3.org/2000/svg";
const activeElements = /^(script|foreignobject|animate|animatemotion|animatetransform|set|discard|iframe|object|embed)$/i;
const activeCss = /@import|url\s*\(/i;

function staticSvg(text: string) {
  const parser = new SaxesParser({ xmlns: true });
  let valid = true;
  let rootSeen = false;
  let styleDepth = 0;
  parser.on("doctype", () => { valid = false; });
  parser.on("processinginstruction", () => { valid = false; });
  parser.on("error", () => { valid = false; });
  parser.on("opentag", (tag) => {
    if ((!rootSeen && tag.local !== "svg") || tag.uri !== svgNamespace || activeElements.test(tag.local)) valid = false;
    rootSeen = true;
    if (tag.local === "style") styleDepth++;
    for (const { local, value } of Object.values(tag.attributes)) {
      const name = local.toLowerCase();
      if (name.startsWith("on") || name === "base" || ["href", "src"].includes(name) && !/^#[^\s]+$/.test(value.trim()) ||
          activeCss.test(value) && !/^url\(#[^\s)]+\)$/.test(value.trim())) valid = false;
    }
  });
  parser.on("closetag", (tag) => { if (tag.local === "style") styleDepth--; });
  const inspectCss = (css: string) => { if (styleDepth && activeCss.test(css)) valid = false; };
  parser.on("text", inspectCss);
  parser.on("cdata", inspectCss);
  parser.write(text).close();
  return valid && rootSeen;
}
