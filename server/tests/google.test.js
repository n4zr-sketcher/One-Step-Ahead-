import { randomBytes } from "node:crypto";
import { describe, expect, test } from "vitest";
import { tokenCipher } from "../src/utils/tokenCipher.js";
import {
  classifyGoogleError,
  googleErrorCode,
  googleSettings,
  scopesFor,
} from "../src/adapters/google.js";
import { parseConfig } from "../src/config/env.js";
import { eventIdFor } from "../src/services/google.js";

const base = {
  JWT_ACCESS_SECRET: "a".repeat(40),
  JWT_REFRESH_SECRET: "b".repeat(40),
  CLIENT_ORIGIN: "http://localhost:5173",
  APP_BASE_URL: "http://localhost:5173",
  MONGODB_URI: "mongodb://127.0.0.1:27018/one_step_ahead_demo",
};
const key = () => randomBytes(32).toString("base64");

describe("token encryption", () => {
  test("round-trips, uses a fresh IV, and hides the token", () => {
    const c = tokenCipher(key());
    const a = c.encrypt("1//refresh-token");
    const b = c.encrypt("1//refresh-token");
    expect(a).toMatch(/^v1\./);
    expect(a).not.toBe(b);
    expect(a).not.toContain("refresh");
    expect(c.decrypt(a)).toBe("1//refresh-token");
  });
  test("rejects tampering, a different key, and bad keys", () => {
    const c = tokenCipher(key());
    const sealed = c.encrypt("secret");
    const parts = sealed.split(".");
    parts[3] = Buffer.from("other").toString("base64url");
    expect(() => c.decrypt(parts.join("."))).toThrow();
    expect(() => tokenCipher(key()).decrypt(sealed)).toThrow();
    expect(() => c.decrypt("garbage")).toThrow();
    expect(() => tokenCipher("short")).toThrow(/32 bytes/);
  });
});

describe("Google settings", () => {
  const full = {
    ...base,
    GOOGLE_CLIENT_ID: "1-abc.apps.googleusercontent.com",
    GOOGLE_CLIENT_SECRET: "x",
    GOOGLE_REDIRECT_URI: "http://127.0.0.1:4000/api/v1/google/callback",
    TOKEN_ENCRYPTION_KEY: key(),
  };
  test("all four values turn it on; missing ones are named, not printed", () => {
    expect(googleSettings(parseConfig(full))).toEqual({
      available: true,
      missing: [],
    });
    const partial = parseConfig({
      ...full,
      GOOGLE_CLIENT_SECRET: "",
      TOKEN_ENCRYPTION_KEY: "",
    });
    expect(googleSettings(partial)).toEqual({
      available: false,
      missing: ["GOOGLE_CLIENT_SECRET", "TOKEN_ENCRYPTION_KEY"],
    });
    expect(googleSettings(parseConfig(base)).available).toBe(false);
  });
  test("bad key or redirect is rejected at startup", () => {
    expect(() => parseConfig({ ...full, TOKEN_ENCRYPTION_KEY: "abc" })).toThrow(
      /TOKEN_ENCRYPTION_KEY/,
    );
    expect(() =>
      parseConfig({
        ...full,
        GOOGLE_REDIRECT_URI: "http://127.0.0.1:4000/elsewhere",
      }),
    ).toThrow(/GOOGLE_REDIRECT_URI/);
    expect(() =>
      parseConfig({ ...full, GOOGLE_REDIRECT_URI: "javascript:alert(1)" }),
    ).toThrow(/GOOGLE_REDIRECT_URI/);
  });
  test("least-privilege scopes by role", () => {
    expect(scopesFor("parent")).toEqual([
      "openid",
      "email",
      "https://www.googleapis.com/auth/calendar.app.created",
    ]);
    expect(scopesFor("student")).toContain(
      "https://www.googleapis.com/auth/tasks",
    );
    expect(
      scopesFor("student").some((s) =>
        /auth\/calendar$|calendar\.events$/.test(s),
      ),
    ).toBe(false);
  });
  test("event IDs use only Google's allowed characters", () => {
    const id = eventIdFor("6929e5b5c0ffee0123456789");
    expect(id).toMatch(/^[a-v0-9]{5,1024}$/);
  });
});

describe("Google errors", () => {
  const e = (status, extra = {}) => ({
    status,
    response: { status, data: extra },
  });
  test("are sorted into reconnect, retry, not found, conflict and permanent", () => {
    expect(classifyGoogleError(e(400, { error: "invalid_grant" }))).toBe(
      "auth",
    );
    expect(classifyGoogleError(e(401))).toBe("auth");
    expect(
      classifyGoogleError(
        e(403, { error: { errors: [{ reason: "insufficientPermissions" }] } }),
      ),
    ).toBe("auth");
    expect(classifyGoogleError(e(429))).toBe("retry");
    expect(classifyGoogleError(e(503))).toBe("retry");
    expect(
      classifyGoogleError(
        e(403, { error: { errors: [{ reason: "userRateLimitExceeded" }] } }),
      ),
    ).toBe("retry");
    expect(classifyGoogleError({ code: "ETIMEDOUT", message: "timeout" })).toBe(
      "retry",
    );
    expect(classifyGoogleError(e(404))).toBe("notfound");
    expect(classifyGoogleError(e(410))).toBe("notfound");
    expect(classifyGoogleError(e(409))).toBe("conflict");
    expect(
      classifyGoogleError(
        e(400, { error: { errors: [{ reason: "invalid" }] } }),
      ),
    ).toBe("permanent");
  });
  test("error codes are short and carry no secrets", () => {
    const err = {
      status: 400,
      message: "token 1//secret-refresh rejected",
      response: { status: 400, data: { error: "invalid_grant" } },
    };
    expect(googleErrorCode(err)).toBe("400 invalid_grant");
  });
});
