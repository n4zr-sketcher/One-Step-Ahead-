import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { sessionController } from "../controllers/sessions.js";
import { authenticate, noQuery, sameOrigin } from "../middleware/auth.js";

// Middleware is attached per route: this router sits in front of the account
// routes, so router-level middleware would also run for /auth requests.
export function sessionRoutes(config, accounts) {
  const router = Router();
  const c = sessionController(config);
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
  router.get("/sessions", auth, c.list);
  router.get("/sessions/:id", noQuery, auth, c.read);
  router.post("/sessions", write, c.create);
  router.patch("/sessions/:id", write, c.edit);
  router.post("/sessions/:id/cancel", write, c.cancel);
  return router;
}
