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
import { authenticate, noQuery, sameOrigin } from "../middleware/auth.js";
export function accountRoutes(config, service) {
  const router = Router();
  const auth = authController(config, service);
  const limit = (max) =>
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: max,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "too_many_requests" },
    });
  const loginLimit = limit(config.LOGIN_RATE_LIMIT),
    resetLimit = limit(10);
  const identify = authenticate(service);
  // Admins may use their session and own profile, nothing else here.
  const anyone = authenticate(service, "any");
  router.use(noQuery, sameOrigin(config));
  router.post("/auth/login", loginLimit, auth.login);
  router.post("/auth/refresh", limit(120), auth.refresh);
  router.post("/auth/logout", auth.logout);
  router.get("/auth/me", anyone, auth.me);
  router.post("/auth/forgot-password", resetLimit, auth.forgot);
  router.post("/auth/reset-password", resetLimit, auth.reset);
  router.get("/profile", anyone, readProfile);
  router.patch("/profile", anyone, saveProfile);
  router.get("/children", identify, listChildren);
  router.get("/students/:id", identify, readStudent);
  router.get("/classes/:id/subjects/:code", identify, readAssignment);
  router.get("/dashboard", identify, readDashboard);
  router.get("/subjects", identify, listSubjects);
  return router;
}
