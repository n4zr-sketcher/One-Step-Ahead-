import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { authenticate, noQuery, sameOrigin } from "../middleware/auth.js";
import { adminService } from "../services/admin.js";
import { validate } from "../validators/account.js";
import {
  accountInput,
  accountQuery,
  passwordInput,
} from "../validators/admin.js";

/** /api/v1/admin/*: admins only. Every change is audited. */
export function adminRoutes(config, accounts) {
  const router = Router();
  const service = adminService(config, accounts);
  const admin = authenticate(accounts, "admin");
  const write = [
    sameOrigin(config),
    noQuery,
    rateLimit({
      windowMs: 60 * 1000,
      limit: 30,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "too_many_requests" },
    }),
    admin,
  ];
  router.get("/admin/accounts", admin, async (req, res) =>
    res.json({
      accounts: await service.listAccounts(validate(accountQuery, req.query)),
    }),
  );
  router.get("/admin/options", noQuery, admin, async (_req, res) =>
    res.json({ options: await service.formOptions() }),
  );
  router.post("/admin/accounts", write, async (req, res) =>
    res
      .status(201)
      .json(
        await service.createAccount(
          req.account,
          validate(accountInput, req.body),
        ),
      ),
  );
  router.post("/admin/accounts/:id/password", write, async (req, res) =>
    res.json(
      await service.resetPassword(
        req.account,
        req.params.id,
        validate(passwordInput, req.body).mode,
      ),
    ),
  );
  return router;
}
