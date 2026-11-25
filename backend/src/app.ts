import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import type { Config } from "./config/env.js";
import { errors } from "./middleware/errors.js";
import { apiRoutes } from "./routes/index.js";
import type { AssetStore } from "./services/assets.js";
import { ApiError } from "./utils/http.js";

export function createApp(config: Config, assets: AssetStore) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.TRUST_PROXY);
  app.use(helmet({ crossOriginResourcePolicy: { policy: "same-site" } }));
  app.use(cors({ origin: config.CLIENT_URL, credentials: true }));
  app.use("/api/v1", (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  app.use("/api/v1", rateLimit({
    windowMs: 60_000, limit: 360, standardHeaders: "draft-8", legacyHeaders: false,
    message: { success: false, message: "Too many requests. Try again shortly.", errors: [] },
  }));
  app.use((req, _res, next) => {
    const origin = req.get("origin");
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && origin && origin !== config.CLIENT_URL) {
      return next(new ApiError(403, "This request origin is not allowed."));
    }
    next();
  });
  app.use(express.json({ limit: "32kb" }), cookieParser());
  app.use("/api/v1", apiRoutes(config, assets));
  app.use((_req, _res, next) => next(new ApiError(404, "Endpoint not found.")));
  app.use(errors);
  return app;
}
