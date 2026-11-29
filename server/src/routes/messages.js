import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { messagesController } from "../controllers/messages.js";
import { authenticate, noQuery, sameOrigin } from "../middleware/auth.js";

export function messageRoutes(config, accounts, email) {
  const router = Router();
  const c = messagesController(email);
  const auth = authenticate(accounts);
  const write = [
    sameOrigin(config),
    noQuery,
    rateLimit({
      windowMs: 60 * 1000,
      limit: 20,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "too_many_requests" },
    }),
    auth,
  ];
  router.get("/announcements", noQuery, auth, c.list);
  router.post("/announcements", write, c.create);
  router.get("/email/status", noQuery, auth, c.emailStatus);
  return router;
}
