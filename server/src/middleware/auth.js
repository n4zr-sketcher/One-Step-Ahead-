import { HttpError } from "../utils/http.js";

const safeMethods = ["GET", "HEAD", "OPTIONS"];

/**
 * Attach the signed-in account (401 when the access cookie is missing or
 * invalid). `access` decides who may continue (403 otherwise):
 * "school" (default) teachers, students and parents; "admin" admins only;
 * "any" every signed-in account (session and own profile).
 */
export const authenticate =
  (accounts, access = "school") =>
  async (req, _res, next) => {
    req.account = await accounts.identity(req.cookies.osa_access);
    const admin = req.account.role === "admin";
    if ((access === "school" && admin) || (access === "admin" && !admin))
      throw new HttpError(403, "forbidden");
    next();
  };

/** CSRF: state changes must come from the school origin with the school header. */
export const sameOrigin = (config) => (req, _res, next) => {
  if (
    !safeMethods.includes(req.method) &&
    (!(config.CLIENT_ORIGINS ?? [config.CLIENT_ORIGIN]).includes(
      req.get("origin"),
    ) ||
      req.get("x-school-request") !== "1")
  )
    throw new HttpError(403, "request_not_allowed");
  next();
};

/** Reject query strings on routes that take none. */
export const noQuery = (req, _res, next) => {
  if (Object.keys(req.query).length) throw new HttpError(422, "invalid_input");
  next();
};
