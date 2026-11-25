import { ApiError } from "./http.js";

export function nameKey(value: string) {
  return value.normalize("NFKC").toLowerCase();
}

export function searchTerms(...values: string[]) {
  const terms = values.flatMap((value) => {
    const normalized = nameKey(value);
    return [normalized, ...normalized.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []];
  });
  return [...new Set(terms.filter(Boolean))];
}

export function prefixRange(value: string) {
  const prefix = nameKey(value);
  const characters = Array.from(prefix);
  const last = characters.pop()?.codePointAt(0);
  if (last === undefined || last === 0x10ffff) return { $eq: prefix };
  const next = last === 0xd7ff ? 0xe000 : last + 1;
  return { $gte: prefix, $lt: characters.join("") + String.fromCodePoint(next) };
}

export function safeUploadName(value: string) {
  const name = value.normalize("NFC").trim();
  if (!name || name.length > 180 || /[/\\\p{Cc}\p{Cf}]/u.test(name) || name.startsWith(".")) {
    throw new ApiError(400, "Choose a visible filename under 181 characters without path separators or control characters.");
  }
  return name;
}
