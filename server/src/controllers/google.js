import { z } from "zod";
import { verifyToken } from "../services/tokens.js";
import { validate } from "../validators/account.js";

const cookieName = "osa_google_oauth";
// Google adds extra parameters (scope, authuser, prompt…); only these are read.
const callbackQuery = z.looseObject({
  state: z.string().max(200).optional(),
  code: z.string().max(2000).optional(),
  error: z.string().max(100).optional(),
});

export function googleController(config, google) {
  const cookie = {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    // Lax: the browser must send it on the top-level redirect back from Google.
    sameSite: "lax",
    path: "/api/v1",
  };
  return {
    status: async (req, res) =>
      res.json({ google: await google.status(req.account) }),
    authorize: async (req, res) => {
      const { sid } = verifyToken(config, "access", req.cookies.osa_access);
      const { url, nonce } = await google.authorize(req.account, sid);
      res.cookie(cookieName, nonce, { ...cookie, maxAge: 10 * 60 * 1000 });
      res.json({ url });
    },
    callback: async (req, res) => {
      const query = validate(callbackQuery, req.query);
      const path = await google.callback(query, req.cookies[cookieName]);
      res.clearCookie(cookieName, cookie);
      res.redirect(303, config.APP_BASE_URL + path);
    },
    disconnect: async (req, res) =>
      res.json({ google: await google.disconnect(req.account) }),
    resync: async (req, res) =>
      res.json({ google: await google.resync(req.account) }),
  };
}
