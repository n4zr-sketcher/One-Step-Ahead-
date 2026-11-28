import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { attendanceController } from "../controllers/attendance.js";
import { authenticate, noQuery, sameOrigin } from "../middleware/auth.js";

// Per-route middleware: this router sits in front of the account routes.
export function attendanceRoutes(config, accounts) {
  const router = Router();
  const c = attendanceController(config);
  const auth = authenticate(accounts);
  const write = [
    sameOrigin(config),
    noQuery,
    rateLimit({
      windowMs: 60 * 1000,
      limit: 60,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "too_many_requests" },
    }),
    auth,
  ];
  router.get("/attendance/roster", auth, c.roster);
  router.put("/attendance/roster", write, c.save);
  router.get("/attendance/summary", auth, c.summary);
  router.get("/attendance/class-summary", auth, c.classSummary);
  return router;
}
