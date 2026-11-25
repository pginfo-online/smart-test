import { createReadStream } from "node:fs";
import { v2 as cloudinary } from "cloudinary";
import type { Config } from "../config/env.js";
import { ApiError } from "../utils/http.js";

export interface AssetStore {
  put(path: string, key: string): Promise<string>;
  remove(key: string): Promise<void>;
  read(key: string, range?: string): Promise<Response>;
}

export function cloudAssets(config: Config): AssetStore {
  cloudinary.config({
    cloud_name: config.CLOUDINARY_CLOUD_NAME, api_key: config.CLOUDINARY_API_KEY,
    api_secret: config.CLOUDINARY_API_SECRET, secure: true,
  });
  return {
    async put(path, key) {
      try {
        return await new Promise<string>((resolve, reject) => {
          const target = cloudinary.uploader.upload_stream({
            public_id: key, resource_type: "raw", type: "authenticated", overwrite: false, timeout: 60_000,
          }, (error, asset) => {
            if (error || !asset?.secure_url) reject(error);
            else resolve(asset.secure_url);
          });
          target.on("error", reject);
          const source = createReadStream(path);
          source.on("error", (error) => { target.destroy(); reject(error); });
          source.pipe(target);
        });
      } catch (error) {
        if (typeof error === "object" && error && "http_code" in error && error.http_code === 413) {
          throw new ApiError(413, "The file exceeds the storage provider’s upload limit.");
        }
        throw new ApiError(502, "Storage could not save the file. Please retry.");
      }
    },
    async remove(key) {
      try {
        const response = await cloudinary.uploader.destroy(key, {
          resource_type: "raw", type: "authenticated", invalidate: true,
        });
        if (!["ok", "not found"].includes(response.result)) throw new Error("Unexpected storage response");
      } catch {
        throw new ApiError(502, "Storage could not delete the file. Please retry.");
      }
    },
    async read(key, range) {
      const url = cloudinary.utils.private_download_url(key, "", {
        resource_type: "raw", type: "authenticated", expires_at: Math.floor(Date.now() / 1000) + 90,
      });
      try {
        return await fetch(url, { headers: range ? { Range: range, "Accept-Encoding": "identity" } : { "Accept-Encoding": "identity" }, signal: AbortSignal.timeout(120_000) });
      } catch {
        throw new ApiError(502, "Storage could not open the file. Please retry.");
      }
    },
  };
}
