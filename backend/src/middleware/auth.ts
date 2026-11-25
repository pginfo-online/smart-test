import type { RequestHandler } from "express";
import type { AuthService, AuthUser } from "../services/auth.js";

declare global {
  namespace Express {
    interface Request {
      user: AuthUser;
    }
  }
}

export function requireAuth(service: AuthService): RequestHandler {
  return async (req, _res, next) => {
    req.user = await service.authenticate(req);
    next();
  };
}
