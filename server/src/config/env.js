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
// One or more origins, comma-separated (e.g. the Vercel and Render addresses).
const originList = z
  .string()
  .transform((v) =>
    v
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  )
  .pipe(z.array(origin).min(1).max(5));
const flag = z.enum(["true", "false"]).transform((v) => v === "true");
const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || undefined);
// e.g. "gemini-2.5-flash" or "nvidia/llama-3.3-nemotron-super-49b-v1".
const modelId = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._\-/:]*$/)
  .optional()
  .transform((v) => v || undefined);
const optionalEmail = z
  .union([z.literal(""), z.string().trim().toLowerCase().pipe(z.email())])
  .optional()
  .transform((v) => v || undefined);

// "Label:minimum%" pairs, e.g. "A:80,B:60,C:40,D:0". Demo default only; the
// school's real scale belongs in .env. Returns null when the text is invalid.
export const defaultGradeScale = "A1:91,A2:81,B1:71,B2:61,C1:51,C2:41,D:33,E:0";
export function parseGradeScale(text) {
  const bands = text.split(",").map((part) => {
    const [label, min] = part.split(":").map((s) => s?.trim());
    return { label, min: Number(min) };
  });
  const valid =
    bands.length > 0 &&
    bands.every(
      (b) =>
        /^[A-Za-z0-9+\- ]{1,8}$/.test(b.label ?? "") &&
        Number.isFinite(b.min) &&
        b.min >= 0 &&
        b.min <= 100,
    ) &&
    bands.some((b) => b.min === 0) &&
    new Set(bands.map((b) => b.min)).size === bands.length;
  return valid ? bands.sort((a, b) => b.min - a.min) : null;
}
const gradeScale = z
  .string()
  .optional()
  .transform((v, ctx) => {
    const scale = parseGradeScale(v || defaultGradeScale);
    if (!scale) {
      ctx.addIssue({ code: "custom", message: "invalid grade scale" });
      return z.NEVER;
    }
    return scale;
  });
const schema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\/[^\s]+$/),
    CLIENT_ORIGIN: originList,
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    // Email. Off unless SMTP_ENABLED=true (the switch for either provider).
    SMTP_ENABLED: flag.default(false),
    // "smtp" (Gmail with an App Password) or "brevo" (HTTPS API, for hosts
    // that block outgoing SMTP).
    EMAIL_PROVIDER: z
      .union([z.literal("").transform(() => "smtp"), z.enum(["smtp", "brevo"])])
      .default("smtp"),
    BREVO_API_KEY: z.string().trim().optional(),
    SMTP_HOST: z
      .string()
      .trim()
      .optional()
      .transform((v) => v || "smtp.gmail.com"),
    SMTP_PORT: z
      .union([z.literal("").transform(() => 465), z.coerce.number().int()])
      .pipe(z.number().int().min(1).max(65535))
      .default(465),
    SMTP_SECURE: z.union([z.literal(""), flag]).optional(),
    SMTP_USER: z.string().trim().optional(),
    // Google shows App Passwords in groups of four; spaces are removed.
    SMTP_PASS: z
      .string()
      .optional()
      .transform((v) => v?.replace(/\s+/g, "") || undefined),
    SMTP_FROM_NAME: z
      .string()
      .trim()
      .max(60)
      .regex(/^[^<>"\r\n]*$/)
      .default("One Step Ahead"),
    SMTP_FROM_EMAIL: optionalEmail,
    // Earlier name for the sender address; still read when SMTP_FROM_EMAIL is blank.
    MAIL_FROM: optionalEmail,
    // Only used by `npm run email:test`. Never a real student or parent.
    SMTP_TEST_RECIPIENT: optionalEmail,
    // Recipients per rolling 24 hours (application safety limit, not Gmail's).
    EMAIL_DAILY_LIMIT: z.coerce.number().int().min(1).max(2000).default(400),
    // Part of the daily limit kept free for password-reset email.
    EMAIL_SECURITY_RESERVE: z.coerce.number().int().min(0).max(200).default(20),
    EMAIL_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
    EMAIL_RETRY_BASE_SECONDS: z.coerce
      .number()
      .int()
      .min(5)
      .max(3600)
      .default(60),
    EMAIL_WORKER: flag.default(true),
    EMAIL_WORKER_INTERVAL_SECONDS: z.coerce
      .number()
      .int()
      .min(5)
      .max(3600)
      .default(30),
    EMAIL_BATCH_SIZE: z.coerce.number().int().min(1).max(50).default(10),
    // Pause between messages so Gmail doesn't see a burst.
    EMAIL_SEND_GAP_MS: z.coerce.number().int().min(0).max(60000).default(1500),
    // Reminder lead times in hours (0 turns the reminder off).
    // Google Calendar and Tasks (optional; all four values turn it on).
    TOKEN_ENCRYPTION_KEY: z
      .string()
      .trim()
      .optional()
      .refine(
        (v) => !v || Buffer.from(v, "base64").length === 32 || v.length >= 32,
        "must be 32 random bytes in base64, or a secret of 32+ characters",
      )
      .transform((v) => v || undefined),
    GOOGLE_CLIENT_ID: z
      .string()
      .trim()
      .optional()
      .transform((v) => v || undefined),
    GOOGLE_CLIENT_SECRET: z
      .string()
      .trim()
      .optional()
      .transform((v) => v || undefined),
    GOOGLE_REDIRECT_URI: z
      .union([z.literal(""), z.url({ protocol: /^https?$/ })])
      .optional()
      .refine(
        (v) => !v || new URL(v).pathname.startsWith("/api/v1/"),
        "must point at /api/v1/...",
      )
      .transform((v) => v || undefined),
    // How often connected students' Google Tasks are checked for completions.
    GOOGLE_TASKS_POLL_MINUTES: z.coerce
      .number()
      .int()
      .min(1)
      .max(1440)
      .default(5),
    // How far ahead classes are copied to Google Calendar when someone connects.
    GOOGLE_CALENDAR_DAYS_AHEAD: z.coerce
      .number()
      .int()
      .min(1)
      .max(366)
      .default(90),
    // AI assistant (Phase 10). A provider is on when its key and model are set.
    GEMINI_API_KEY: optionalText,
    GEMINI_MODEL: modelId,
    // Gemini 3 "thinking" models spend output tokens on thinking first, which can
    // cut answers short. "minimal" suits gemini-3.5-flash; blank sends nothing
    // (some models, e.g. gemini-3.8-flash, reject "minimal" and need "low").
    GEMINI_THINKING_LEVEL: z
      .union([
        z.literal("").transform(() => undefined),
        z.enum(["minimal", "low", "medium", "high"]),
      ])
      .optional(),
    NVIDIA_API_KEY: optionalText,
    NVIDIA_MODEL: modelId,
    NVIDIA_BASE_URL: z
      .url({ protocol: /^https$/ })
      .default("https://integrate.api.nvidia.com/v1"),
    AI_TIMEOUT_MS: z.coerce.number().int().min(2000).max(120000).default(20000),
    // Assistant requests per address per minute (burst limit).
    AI_RATE_LIMIT: z.coerce.number().int().min(1).max(10000).default(10),
    // Assistant requests per person per day (school time zone).
    AI_DAILY_LIMIT: z.coerce.number().int().min(1).max(1000).default(40),
    AI_MAX_OUTPUT_TOKENS: z.coerce
      .number()
      .int()
      .min(64)
      .max(4096)
      .default(700),
    SESSION_REMINDER_HOURS: z.coerce.number().min(0).max(168).default(24),
    HOMEWORK_REMINDER_HOURS: z.coerce.number().min(0).max(168).default(24),
    REMINDER_SCAN_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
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
    // Proxy hops in front of the API (Render + Vercel = 2), so rate limits see
    // the visitor's address. 0 locally.
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
    // Sign-in attempts per address per 15 minutes. Raise only for automated test servers.
    LOGIN_RATE_LIMIT: z.coerce.number().int().min(1).max(10000).default(20),
    // Attendance policy (demo defaults; set to the school's real policy).
    ATTENDANCE_LATE_COUNTS_PRESENT: flag.default(true),
    ATTENDANCE_LEAVE_POLICY: z.enum(["exclude", "absent"]).default("exclude"),
    ATTENDANCE_LOW_THRESHOLD: z.coerce.number().min(1).max(100).default(75),
    ATTENDANCE_LOW_MIN_DAYS: z.coerce.number().int().min(1).max(60).default(5),
    ATTENDANCE_NOTIFY: flag.default(true),
    // Results policy (demo defaults; set to the school's real policy).
    GRADE_SCALE: gradeScale,
    RESULT_PASS_PERCENT: z.coerce.number().min(0).max(100).default(33),
    RESULT_ABSENT_POLICY: z.enum(["exclude", "zero"]).default("exclude"),
  })
  .refine((c) => c.JWT_ACCESS_SECRET !== c.JWT_REFRESH_SECRET, {
    path: ["JWT_REFRESH_SECRET"],
  })
  .refine(
    (c) =>
      c.NODE_ENV !== "production" ||
      [c.APP_BASE_URL, ...c.CLIENT_ORIGIN].every((o) =>
        o.startsWith("https://"),
      ),
    { path: ["APP_BASE_URL"] },
  )
  // CLIENT_ORIGIN stays the first (main) address; CLIENT_ORIGINS lists all allowed.
  .transform((c) => ({
    ...c,
    CLIENT_ORIGIN: c.CLIENT_ORIGIN[0],
    CLIENT_ORIGINS: c.CLIENT_ORIGIN,
  }));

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
