import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { authController } from "../controllers/auth.js";
import {
  listChildren,
  readAssignment,
  readProfile,
  readStudent,
  saveProfile,
} from "../controllers/profile.js";
import { listSubjects, readDashboard } from "../controllers/dashboard.js";
import { accountService } from "../services/accounts.js";
import { HttpError } from "../utils/http.js";
export function accountRoutes(config, sendReset) {
  const router = Router();
  const service = accountService(config, sendReset);
  const auth = authController(config, service);
  const limit = (max) =>
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: max,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "too_many_requests" },
    });
  const loginLimit = limit(20),
    resetLimit = limit(10);
  async function identify(req, _res, next) {
    req.account = await service.identity(req.cookies.osa_access);
    next();
  }
  router.use((req, _res, next) => {
    if (Object.keys(req.query).length)
      throw new HttpError(422, "invalid_input");
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      (req.get("origin") !== config.CLIENT_ORIGIN ||
        req.get("x-school-request") !== "1")
    )
      throw new HttpError(403, "request_not_allowed");
    next();
  });
  router.post("/auth/login", loginLimit, auth.login);
  router.post("/auth/refresh", limit(120), auth.refresh);
  router.post("/auth/logout", auth.logout);
  router.get("/auth/me", identify, auth.me);
  router.post("/auth/forgot-password", resetLimit, auth.forgot);
  router.post("/auth/reset-password", resetLimit, auth.reset);
  router.get("/profile", identify, readProfile);
  router.patch("/profile", identify, saveProfile);
  router.get("/children", identify, listChildren);
  router.get("/students/:id", identify, readStudent);
  router.get("/classes/:id/subjects/:code", identify, readAssignment);
  router.get("/dashboard", identify, readDashboard);
  router.get("/subjects", identify, listSubjects);
  return router;
}
