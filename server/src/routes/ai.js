import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { aiController } from "../controllers/ai.js";
import { authenticate, noQuery, sameOrigin } from "../middleware/auth.js";

export function aiRoutes(config, accounts, ai) {
  const router = Router();
  const c = aiController(ai);
  const auth = authenticate(accounts);
  // Short-term burst limit; the daily per-person limit is AI_DAILY_LIMIT.
  const write = [
    sameOrigin(config),
    noQuery,
    rateLimit({
      windowMs: 60 * 1000,
      limit: config.AI_RATE_LIMIT,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "too_many_requests" },
    }),
    auth,
  ];
  router.get("/ai/status", noQuery, auth, c.status);
  router.post("/ai/chat", write, c.chat);
  router.post("/ai/summarize", write, c.summarize);
  router.post("/ai/rewrite", write, c.rewrite);
  return router;
}
