import { createHash, randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { unauthorized } from "../utils/http.js";
export const accessSeconds = 15 * 60,
  familySeconds = 7 * 24 * 60 * 60;
export const digest = (text) => createHash("sha256").update(text).digest("hex");
const issuer = "one-step-ahead";
function key(config, kind) {
  return kind === "access"
    ? config.JWT_ACCESS_SECRET
    : config.JWT_REFRESH_SECRET;
}
export function issuePair(config, family, expiresAt) {
  const remaining =
    Math.floor(expiresAt.getTime() / 1000) - Math.floor(Date.now() / 1000);
  if (remaining <= 0) throw unauthorized();
  function sign(kind, seconds) {
    return jwt.sign({ sid: String(family._id) }, key(config, kind), {
      algorithm: "HS256",
      issuer,
      audience: issuer + "/" + kind,
      subject: String(family.userId),
      jwtid: randomUUID(),
      expiresIn: seconds,
    });
  }
  const accessLife = Math.min(accessSeconds, remaining);
  return {
    access: sign("access", accessLife),
    refresh: sign("refresh", remaining),
    accessLife,
    refreshLife: remaining,
  };
}
export function verifyToken(config, kind, raw) {
  try {
    const claims = jwt.verify(raw, key(config, kind), {
      algorithms: ["HS256"],
      issuer,
      audience: issuer + "/" + kind,
    });
    if (
      !Number.isInteger(claims.exp) ||
      !/^[a-f\d]{24}$/i.test(claims.sid) ||
      !/^[a-f\d]{24}$/i.test(claims.sub)
    )
      throw unauthorized();
    return claims;
  } catch {
    throw unauthorized();
  }
}
