import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { messagesController } from "../controllers/messages.js";
import { inboxController as inbox } from "../controllers/inbox.js";
import { authenticate, noQuery, sameOrigin } from "../middleware/auth.js";

export function messageRoutes(config, accounts, email) {
  const router = Router();
  const c = messagesController(email);
  const auth = authenticate(accounts);
  const limited = (limit) => [
    sameOrigin(config),
    noQuery,
    rateLimit({
      windowMs: 60 * 1000,
      limit,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "too_many_requests" },
    }),
    auth,
  ];
  const write = limited(20);
  const mark = limited(120);
  router.get("/announcements", noQuery, auth, c.list);
  router.post("/announcements", write, c.create);
  router.get("/email/status", noQuery, auth, c.emailStatus);
  // The bell: each person sees and changes only their own notifications.
  router.get("/notifications", auth, inbox.list);
  router.post("/notifications/read-all", mark, inbox.readAll);
  router.post("/notifications/:id/read", mark, inbox.read);
  return router;
}
