import nodemailer from "nodemailer";
import { createBrevoTransport } from "./brevo.js";

/**
 * Whether email can be sent with this configuration, without contacting Gmail.
 * state: "disabled" (SMTP_ENABLED is not true), "unavailable" (settings
 * missing) or "configured". `missing` names variables, never their values.
 */
export function mailSettings(config) {
  const fromEmail = config.SMTP_FROM_EMAIL || config.MAIL_FROM;
  if (!config.SMTP_ENABLED)
    return { state: "disabled", reason: "smtp_disabled", missing: [] };
  const brevo = config.EMAIL_PROVIDER === "brevo";
  const missing = (
    brevo
      ? [
          ["BREVO_API_KEY", config.BREVO_API_KEY],
          ["SMTP_FROM_EMAIL", fromEmail],
        ]
      : [
          ["SMTP_HOST", config.SMTP_HOST],
          ["SMTP_USER", config.SMTP_USER],
          ["SMTP_PASS", config.SMTP_PASS],
          ["SMTP_FROM_EMAIL", fromEmail],
        ]
  )
    .filter(([, value]) => !value)
    .map(([name]) => name);
  if (missing.length)
    return { state: "unavailable", reason: "missing_credentials", missing };
  const secure = config.SMTP_SECURE ?? config.SMTP_PORT === 465;
  return {
    state: "configured",
    reason: null,
    missing: [],
    provider: brevo ? "brevo" : "smtp",
    from: { name: config.SMTP_FROM_NAME, address: fromEmail },
    secure,
  };
}

/** The configured sender: Brevo over HTTPS, or Nodemailer SMTP for Gmail
 *  (null when email can't be sent). */
export function createMailTransport(config) {
  const settings = mailSettings(config);
  if (settings.state !== "configured") return null;
  if (settings.provider === "brevo")
    return createBrevoTransport({
      apiKey: config.BREVO_API_KEY,
      logoUrl: new URL("/email-logo.png", config.APP_BASE_URL).href,
    });
  return nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: settings.secure,
    requireTLS: !settings.secure,
    auth: { user: config.SMTP_USER, pass: config.SMTP_PASS },
    // One connection, reused: gentle on Gmail's anti-abuse checks.
    pool: true,
    maxConnections: 1,
    maxMessages: 50,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    tls: { minVersion: "TLSv1.2" },
  });
}

const authCodes = new Set(["EAUTH", "ENOAUTH"]);
const networkCodes = new Set([
  "ECONNECTION",
  "ETIMEDOUT",
  "ESOCKET",
  "EDNS",
  "ECONNRESET",
  "ECONNREFUSED",
  "EAI_AGAIN",
  "ENOTFOUND",
  "EPIPE",
]);

/**
 * Sort an SMTP error into what the queue should do next:
 * - "auth":      credentials rejected; pause sending, keep the email queued
 * - "ratelimit": Gmail is throttling or the daily quota is used; pause, keep queued
 * - "transient": try this email again later (network, 4xx)
 * - "permanent": don't retry (bad address, 5xx rejection)
 */
export function classifySmtpError(error) {
  const code = error?.code;
  const status = Number(error?.responseCode) || 0;
  const text = String(error?.response || error?.message || "");
  if (
    authCodes.has(code) ||
    status === 535 ||
    status === 534 ||
    /5\.7\.[89]/.test(text)
  )
    return "auth";
  // 421/454 4.7.0 temporary throttling, 550/552 5.4.5 daily sending quota exceeded,
  // 4.7.28 unusual rate of mail.
  if (
    /[45]\.4\.5|4\.7\.0|4\.7\.28|rate limit|sending (quota|limit)/i.test(
      text,
    ) ||
    status === 421
  )
    return "ratelimit";
  if (networkCodes.has(code) || (status >= 400 && status < 500))
    return "transient";
  if (status >= 500) return "permanent";
  if (code === "EENVELOPE" || code === "EMESSAGE") return "permanent";
  return "transient";
}

/** A short, log-safe description of an SMTP error (no credentials, no body). */
export function errorCode(error) {
  const status = Number(error?.responseCode) || "";
  const enhanced = String(error?.response || "").match(
    /\b[245]\.\d{1,3}\.\d{1,3}\b/,
  );
  return [error?.code || "ERROR", status, enhanced?.[0]]
    .filter(Boolean)
    .join(" ");
}
