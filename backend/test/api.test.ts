import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { createApp } from "../src/app.js";
import { models } from "../src/models/index.js";
import type { Config } from "../src/config/env.js";
import type { AssetStore } from "../src/services/assets.js";

const secret = "test-secret-that-is-long-enough-for-the-suite";
const origin = "http://localhost:3000";
let mongo: MongoMemoryReplSet;
let server: ReturnType<ReturnType<typeof createApp>["listen"]>;
let base: string;
let directory: string;
const objects = new Map<string, string>();
let failDelete = false;
let nextAsset = 0;

const assets: AssetStore = {
  async put(path, key) {
    const destination = join(directory, String(++nextAsset));
    await writeFile(destination, await readFile(path));
    objects.set(key, destination);
    return "https://example.invalid/asset";
  },
  async remove(key) {
    if (failDelete) {
      const { ApiError } = await import("../src/utils/http.js");
      throw new ApiError(502, "Storage could not delete the file.");
    }
    const path = objects.get(key);
    if (path) await rm(path, { force: true });
    objects.delete(key);
  },
  async read(key) {
    const path = objects.get(key);
    return path ? new Response(new Uint8Array(await readFile(path))) : new Response(null, { status: 404 });
  },
};

before(async () => {
  directory = await mkdtemp(join(tmpdir(), "smart-file-test-"));
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
  await Promise.all(models.map((model) => model.init()));
  const config: Config = {
    NODE_ENV: "test", MONGODB_URI: mongo.getUri(), JWT_SECRET: secret, JWT_EXPIRES_IN: "1h",
    CLOUDINARY_CLOUD_NAME: "unused", CLOUDINARY_API_KEY: "unused", CLOUDINARY_API_SECRET: "unused",
    CLIENT_URL: origin, PORT: 4000, STORAGE_LIMIT_MB: 2, MAX_FILE_MB: 1, TRUST_PROXY: 0,
  };
  server = createApp(config, assets).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address === "object");
  base = `http://127.0.0.1:${address.port}/api/v1`;
}, { timeout: 120_000 });

after(async () => {
  server?.close();
  await mongoose.disconnect();
  await mongo?.stop();
  if (directory) await rm(directory, { recursive: true, force: true });
});

async function request(path: string, { cookie, method = "GET", body, status = 200, requestOrigin = origin }: {
  cookie?: string; method?: string; body?: Record<string, unknown> | FormData; status?: number; requestOrigin?: string;
} = {}) {
  const headers = new Headers({ Origin: requestOrigin });
  if (cookie) headers.set("Cookie", cookie);
  if (body && !(body instanceof FormData)) headers.set("Content-Type", "application/json");
  const response = await fetch(base + path, { method, headers, body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined });
  const result = await response.json();
  assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(result)}`);
  assert.equal(result.success, status < 400);
  return { result, response };
}

const credentials = { name: "Asha Rao", email: "asha@example.com", password: "strongpassword", confirmPassword: "strongpassword" };
const cookieFrom = (response: Response) => response.headers.get("set-cookie")!.split(";")[0];
const post = "POST";

test("registration, login, revocation, expiration and password change", async () => {
  const { response, result } = await request("/auth/register", { method: post, body: credentials, status: 201 });
  const cookie = cookieFrom(response);
  assert.match(response.headers.get("set-cookie")!, /HttpOnly.*SameSite=Lax/);
  assert.equal(result.data.email, credentials.email);
  assert.equal(result.data.password, undefined);
  await request("/auth/register", { method: post, body: credentials, status: 409 });
  await request("/auth/login", { method: post, body: { ...credentials, password: "incorrect" }, status: 401 });
  await request("/auth/me", { status: 401 });
  await request("/auth/me", { cookie: "smart_file=invalid", status: 401 });
  const expired = jwt.sign({ ver: 0 }, secret, { issuer: "smart-file", subject: result.data.id, jwtid: "expired", expiresIn: -1 });
  await request("/auth/me", { cookie: `smart_file=${expired}`, status: 401 });
  await request("/auth/me", { cookie });
  await request("/profile", { cookie, method: "PUT", body: { name: "Changed Name" }, requestOrigin: "https://another.example", status: 403 });
  const profile = await request("/profile", { cookie, method: "PUT", body: { name: "Asha Sharma" } });
  assert.equal(profile.result.data.name, "Asha Sharma");
  const changed = await request("/auth/change-password", { cookie, method: "PUT", body: { currentPassword: credentials.password, password: "anotherpassword", confirmPassword: "anotherpassword" } });
  await request("/auth/me", { cookie, status: 401 });
  const freshCookie = cookieFrom(changed.response);
  await request("/auth/me", { cookie: freshCookie });
  const avatar = new FormData();
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS7sAAAAASUVORK5CYII=", "base64");
  avatar.set("image", new Blob([png]), "avatar.png");
  const uploaded = await request("/profile/image", { method: "PUT", cookie: freshCookie, body: avatar });
  assert.equal(uploaded.result.data.profileImage, "/profile/image");
  const avatarResponse = await fetch(base + "/profile/image", { headers: { Cookie: freshCookie } });
  assert.equal(avatarResponse.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await avatarResponse.arrayBuffer()), png);
  const login = await request("/auth/login", { method: post, body: { email: credentials.email, password: "anotherpassword" } });
  const secondCookie = cookieFrom(login.response);
  await request("/auth/logout", { method: post, cookie: secondCookie });
  await request("/auth/me", { cookie: secondCookie, status: 401 });
  await request("/auth/me", { cookie: freshCookie });
});

test("folder lifecycle, owned search and files through upload, preview, move, trash and purge", async () => {
  const owner = await request("/auth/register", { method: post, body: { ...credentials, email: "files@example.com" }, status: 201 });
  const cookie = cookieFrom(owner.response);
  const other = await request("/auth/register", { method: post, body: { ...credentials, email: "other@example.com" }, status: 201 });
  const stranger = cookieFrom(other.response);
  const root = (await request("/folders", { method: post, cookie, body: { name: "School Projects" }, status: 201 })).result.data.id;
  const child = (await request("/folders", { method: post, cookie, body: { name: "Design", parentFolderId: root }, status: 201 })).result.data.id;
  await request(`/folders/${root}/move`, { method: post, cookie, body: { parentFolderId: child }, status: 409 });
  await request(`/folders/${root.toUpperCase()}/move`, { method: post, cookie, body: { parentFolderId: child.toUpperCase() }, status: 409 });
  await request(`/folders/${root}`, { cookie: stranger, status: 404 });
  await request(`/folders/${root}`, { method: "PATCH", cookie, body: { name: "Campus Projects" } });

  const activeSvg = new FormData();
  activeSvg.set("file", new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><foreignObject/></svg>']), "unsupported.svg");
  await request("/files/upload", { method: post, cookie, body: activeSvg, status: 415 });

  const invalid = new FormData();
  invalid.set("file", new Blob(["text disguised as an image"], { type: "image/png" }), "bad.png");
  await request("/files/upload", { method: post, cookie, body: invalid, status: 415 });
  const oversized = new FormData();
  oversized.set("file", new Blob([new Uint8Array(1_048_577)]), "large.txt");
  await request("/files/upload", { method: post, cookie, body: oversized, status: 413 });

  const form = new FormData();
  form.set("folderId", child);
  form.append("files", new Blob(["works with content"], { type: "application/octet-stream" }), "Résumé.txt");
  form.append("files", new Blob(["a,b\n1,2"], { type: "text/csv" }), "sheet.csv");
  const upload = await request("/files/upload/multiple", { method: post, cookie, body: form, status: 201 });
  const [file, second] = upload.result.data;
  assert.equal(file.name, "Résumé.txt");
  assert.equal(file.category, "documents");
  assert.equal(file.cloudinaryPublicId, undefined);
  const duplicate = new FormData();
  duplicate.set("folderId", child);
  duplicate.set("file", new Blob(["second version"]), "Résumé.txt");
  const duplicateFile = (await request("/files/upload", { method: post, cookie, body: duplicate, status: 201 })).result.data;
  assert.equal(duplicateFile.name, "Résumé (1).txt");

  assert.equal((await request(`/folders/${child}/files`, { cookie })).result.pagination.total, 3);
  for (const term of ["Résumé", "txt", "documents", "design", ""]) {
    const result = await request(`/search?q=${encodeURIComponent(term)}&limit=1`, { cookie });
    assert.equal(result.result.data.files.length, 1);
    assert(result.result.pagination.total >= 2);
  }
  const page2 = await request("/search?q=txt&limit=1&page=2", { cookie });
  assert.equal(page2.result.pagination.total, 2);
  const searchOther = await request("/search?q=documents", { cookie: stranger });
  assert.equal(searchOther.result.pagination.total, 0);

  await request(`/files/${file.id}`, { cookie: stranger, status: 404 });
  await request(`/files/${file.id}/move`, { method: post, cookie: stranger, body: { folderId: null }, status: 404 });
  assert.equal((await fetch(`${base}/files/${file.id}/preview`, { headers: { Cookie: stranger } })).status, 404);
  const preview = await fetch(`${base}/files/${file.id}/preview`, { headers: { Cookie: cookie, Range: "bytes=1-4" } });
  assert.equal(preview.status, 206);
  assert.equal(await preview.text(), "orks");
  const download = await fetch(`${base}/files/${file.id}/download`, { headers: { Cookie: cookie } });
  assert.match(download.headers.get("content-disposition")!, /^attachment/);
  assert.equal(await download.text(), "works with content");

  await request(`/files/${file.id}`, { cookie, method: "PATCH", body: { name: "Design notes" } });
  const original = await request("/search?q=Résumé&limit=50", { cookie });
  assert(original.result.data.files.some((item: { id: string }) => item.id === file.id));
  await request(`/files/${file.id}/favorite`, { cookie, method: post, body: { isFavorite: true } });
  assert.equal((await request("/favorites?category=documents", { cookie })).result.pagination.total, 1);
  await request(`/files/${file.id}/move`, { cookie, method: post, body: { folderId: root } });
  await request(`/files/${file.id}`, { cookie, method: "DELETE" });
  assert.equal((await request("/trash", { cookie })).result.pagination.total, 1);
  let restored = (await request(`/files/${file.id}/restore`, { cookie, method: post })).result.data;
  assert.equal(restored.folderId, root);
  await request(`/folders/${root}`, { cookie, method: "DELETE", status: 409 });
  await request(`/folders/${root}?confirm=true`, { cookie, method: "DELETE" });
  assert.equal((await request("/trash", { cookie })).result.pagination.total, 3);
  restored = (await request(`/files/${file.id}/restore`, { cookie, method: post })).result.data;
  assert.equal(restored.folderId, null);
  await request(`/files/${second.id}/permanent`, { cookie: stranger, method: "DELETE", status: 404 });

  const bytes = (await request("/storage", { cookie })).result.data.storageUsed;
  failDelete = true;
  try { await request(`/files/${second.id}/permanent`, { cookie, method: "DELETE", status: 502 }); }
  finally { failDelete = false; }
  assert.equal((await request("/storage", { cookie })).result.data.storageUsed, bytes);
  await request(`/files/${second.id}/permanent`, { cookie, method: "DELETE" });
  await request("/trash/empty", { cookie, method: "DELETE" });
  const overview = (await request("/dashboard/overview", { cookie })).result.data;
  assert.equal(overview.totalFiles, 1);
  assert.equal(overview.storageUsed, file.size);
  assert((await request("/dashboard/activity", { cookie })).result.pagination.total >= 8);
});

test("concurrent uploads enforce storage quotas and retain distinct filenames", async () => {
  const user = await request("/auth/register", { method: post, body: { ...credentials, email: "quota@example.com" }, status: 201 });
  const cookie = cookieFrom(user.response);
  const before = objects.size;
  const body = new Blob(["a".repeat(1_048_576)], { type: "text/plain" });
  const responses = await Promise.all(Array.from({ length: 3 }, () => {
    const form = new FormData();
    form.set("file", body, "limit.txt");
    return fetch(base + "/files/upload", { method: post, headers: { Cookie: cookie, Origin: origin }, body: form });
  }));
  assert.deepEqual(responses.map((response) => response.status).sort(), [201, 201, 413]);
  const saved = (await request("/files?sort=name-asc", { cookie })).result.data;
  assert.deepEqual(new Set(saved.map((file: { name: string }) => file.name)), new Set(["limit.txt", "limit (1).txt"]));
  assert.equal(objects.size - before, 2);
  const usage = (await request("/storage", { cookie })).result.data;
  const session = (await request("/auth/me", { cookie })).result.data;
  assert.equal(usage.usagePercent, 100);
  assert.equal(session.storageUsed, usage.storageUsed);
  const svg = new FormData();
  svg.set("file", new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h10"/></svg>']), "shape.svg");
  const other = await request("/auth/register", { method: post, body: { ...credentials, email: "svg@example.com" }, status: 201 });
  const image = await request("/files/upload", { method: post, cookie: cookieFrom(other.response), body: svg, status: 201 });
  assert.equal(image.result.data.mimeType, "image/svg+xml");
});
