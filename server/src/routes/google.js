import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { googleController } from "../controllers/google.js";
import { authenticate, noQuery, sameOrigin } from "../middleware/auth.js";

const limit = (max) =>
  rateLimit({
    windowMs: 60 * 1000,
    limit: max,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "too_many_requests" },
  });

export function googleRoutes(config, accounts, google) {
  const router = Router();
  const c = googleController(config, google);
  const auth = authenticate(accounts);
  const write = (max) => [sameOrigin(config), noQuery, limit(max), auth];
  router.get("/integrations/google/status", noQuery, auth, c.status);
  router.post("/integrations/google/authorize", write(30), c.authorize);
  router.post("/integrations/google/disconnect", write(10), c.disconnect);
  router.post("/integrations/google/resync", write(6), c.resync);
  // Google redirects the browser here (the exact GOOGLE_REDIRECT_URI path).
  // No school cookie is needed: the one-time state is bound to the user,
  // their sign-in session and the browser's OAuth cookie.
  const callbackPath = config.GOOGLE_REDIRECT_URI
    ? new URL(config.GOOGLE_REDIRECT_URI).pathname.replace(/^\/api\/v1/, "")
    : "/integrations/google/callback";
  router.get(callbackPath, limit(60), c.callback);
  return router;
}
