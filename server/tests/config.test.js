import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { parseConfig } from "../src/config/env.js";
import { checkSeedTarget } from "../src/seeds/school.js";
import { Subject, Teacher, User } from "../src/models/school.js";

const env = {
  JWT_ACCESS_SECRET: randomBytes(48).toString("hex"),
  JWT_REFRESH_SECRET: randomBytes(48).toString("hex"),
  CLIENT_ORIGIN: "http://127.0.0.1:5173",
  APP_BASE_URL: "http://127.0.0.1:5173",
  MONGODB_URI:
    "mongodb://127.0.0.1:27018/one_step_ahead_demo?replicaSet=osa-dev",
};
describe("foundation configuration", () => {
  it("loads the development defaults", () => {
    expect(parseConfig(env)).toMatchObject({
      SCHOOL_TIMEZONE: "Asia/Kolkata",
      PORT: 4000,
      BCRYPT_COST: 12,
    });
  });
  it("accepts a comma-separated list of client origins", () => {
    const c = parseConfig({
      ...env,
      CLIENT_ORIGIN: "https://a.example, https://b.example",
    });
    expect(c.CLIENT_ORIGIN).toBe("https://a.example");
    expect(c.CLIENT_ORIGINS).toEqual([
      "https://a.example",
      "https://b.example",
    ]);
  });
  it.each([
    ["PORT", "0"],
    ["CLIENT_ORIGIN", "https://a.example,*"],
    ["MONGODB_URI", "private-value"],
    ["CLIENT_ORIGIN", "*"],
    ["APP_BASE_URL", "https://example.invalid/path"],
    ["SCHOOL_TIMEZONE", "unknown"],
    ["NODE_ENV", "prod"],
    ["BCRYPT_COST", 4],
  ])("rejects invalid %s without echoing the value", (key, value) => {
    expect(() => parseConfig({ ...env, [key]: value })).toThrow(
      "Invalid configuration: " + key,
    );
  });
  it.each([
    { NODE_ENV: "production" },
    { MONGODB_URI: "mongodb://localhost/school" },
    { MONGODB_URI: "mongodb+srv://external.example/one_step_ahead_demo" },
  ])("refuses unsafe seed destinations", (override) => {
    expect(() =>
      checkSeedTarget({ ...parseConfig(env), ...override }, "123456789012"),
    ).toThrow(/local/);
  });
  it.each(["", "short", "界".repeat(25)])(
    "enforces seed password length",
    (password) => {
      expect(() => checkSeedTarget(parseConfig(env), password)).toThrow(
        /DEMO_SEED_PASSWORD/,
      );
    },
  );
  it("restricts roles and subject codes, including teacher assignments", async () => {
    await expect(
      new User({ role: "principal" }).validate(),
    ).rejects.toHaveProperty("errors.role");
    await expect(
      new Subject({ code: "ART", name: "Art" }).validate(),
    ).rejects.toHaveProperty("errors.code");
    await expect(
      new Teacher({ assignments: [{ subjectCode: "ART" }] }).validate(),
    ).rejects.toHaveProperty(["errors", "assignments.0.subjectCode"]);
  });
});
