import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { resultsController } from "../controllers/results.js";
import { authenticate, noQuery, sameOrigin } from "../middleware/auth.js";

// Per-route middleware: this router sits in front of the account routes.
export function resultsRoutes(config, accounts) {
  const router = Router();
  const c = resultsController(config);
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
  router.get("/assessments", auth, c.list);
  router.get("/assessments/:id", noQuery, auth, c.read);
  router.post("/assessments", write, c.create);
  router.patch("/assessments/:id", write, c.edit);
  router.put("/assessments/:id/marks", write, c.marks);
  router.post("/assessments/:id/publish", write, c.publish);
  router.post("/assessments/:id/delete", write, c.remove);
  router.get("/results", auth, c.results);
  router.get("/results/report", auth, c.report);
  return router;
}
