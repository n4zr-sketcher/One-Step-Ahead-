import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const rootEnv = fileURLToPath(new URL("../../../.env", import.meta.url));
const origin = z.url({ protocol: /^https?$/ }).refine((v) => {
  try {
    return new URL(v).origin === v;
  } catch {
    return false;
  }
});
const flag = z.enum(["true", "false"]).transform((v) => v === "true");
const schema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\/[^\s]+$/),
    CLIENT_ORIGIN: origin,
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z
      .union([z.literal(""), z.coerce.number().int().min(1).max(65535)])
      .optional(),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    MAIL_FROM: z.union([z.literal(""), z.email()]).optional(),
    APP_BASE_URL: origin,
    SCHOOL_TIMEZONE: z
      .string()
      .default("Asia/Kolkata")
      .refine((zone) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: zone });
          return true;
        } catch {
          return false;
        }
      }),
    BCRYPT_COST: z.coerce.number().int().min(10).max(15).default(12),
    // Sign-in attempts per address per 15 minutes. Raise only for automated test servers.
    LOGIN_RATE_LIMIT: z.coerce.number().int().min(1).max(10000).default(20),
    // Attendance policy (demo defaults; set to the school's real policy).
    ATTENDANCE_LATE_COUNTS_PRESENT: flag.default(true),
    ATTENDANCE_LEAVE_POLICY: z.enum(["exclude", "absent"]).default("exclude"),
    ATTENDANCE_LOW_THRESHOLD: z.coerce.number().min(1).max(100).default(75),
    ATTENDANCE_LOW_MIN_DAYS: z.coerce.number().int().min(1).max(60).default(5),
    ATTENDANCE_NOTIFY: flag.default(true),
  })
  .refine((c) => c.JWT_ACCESS_SECRET !== c.JWT_REFRESH_SECRET, {
    path: ["JWT_REFRESH_SECRET"],
  })
  .refine(
    (c) =>
      c.NODE_ENV !== "production" ||
      [c.APP_BASE_URL, c.CLIENT_ORIGIN].every((o) => o.startsWith("https://")),
    { path: ["APP_BASE_URL"] },
  );

export function parseConfig(environment) {
  const result = schema.safeParse(environment);
  if (!result.success) {
    const keys = result.error.issues.map((issue) => issue.path.join("."));
    throw new Error("Invalid configuration: " + [...new Set(keys)].join(", "));
  }
  return result.data;
}

export function loadConfig() {
  dotenv.config({ path: rootEnv, quiet: true });
  return parseConfig(process.env);
}
