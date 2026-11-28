import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { homeworkController } from "../controllers/homework.js";
import { authenticate, noQuery, sameOrigin } from "../middleware/auth.js";

// Per-route middleware: this router sits in front of the account routes.
export function homeworkRoutes(config, accounts) {
  const router = Router();
  const c = homeworkController(config);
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
  router.get("/homework", auth, c.list);
  router.get("/homework/:id", auth, c.read);
  router.post("/homework", write, c.create);
  router.patch("/homework/:id", write, c.edit);
  router.post("/homework/:id/remove", write, c.remove);
  router.put("/homework/:id/progress", write, c.progress);
  return router;
}
