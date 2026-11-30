// Brevo transactional email over HTTPS (port 443), for hosts that block
// outgoing SMTP. It offers the same `sendMail` / `verify` / `close` methods as
// a Nodemailer transport and throws errors shaped like Nodemailer's
// (`code`, `responseCode`, `response`), so the email queue, retries, pausing
// and quota handling in services/email.js work unchanged.
import { logoCid } from "../services/emailTemplates.js";

const API = "https://api.brevo.com/v3";
const TIMEOUT_MS = 20000;

function failure(code, responseCode, response) {
  const error = new Error(response || code);
  error.code = code;
  if (responseCode) error.responseCode = responseCode;
  error.response = response;
  return error;
}

/** Turn a Brevo HTTP error into an SMTP-like error that classifySmtpError understands. */
export function brevoError(status, body = {}) {
  const detail = String(body.message || body.code || "").slice(0, 160);
  const text = `Brevo ${status} ${body.code || ""} ${detail}`.trim();
  // Key wrong or revoked, IP not authorised, sender not verified: settings
  // problems, so pause sending and keep the email queued.
  if (status === 401 || status === 403 || /sender/i.test(detail))
    return failure("EAUTH", 535, text);
  // Out of credits or sending too fast.
  if (status === 402) return failure("EMESSAGE", 452, "sending quota: " + text);
  if (status === 429) return failure("EMESSAGE", 421, "rate limit: " + text);
  // Brevo's own trouble: try again later.
  if (status >= 500) return failure("ESOCKET", 451, text);
  // Anything else (bad address, invalid request) won't succeed on retry.
  return failure("EENVELOPE", 550, text);
}

/**
 * @param {{apiKey: string, logoUrl: string, fetch?: typeof fetch}} options
 * `logoUrl` replaces the inline (cid) logo, which Brevo's API can't embed.
 */
export function createBrevoTransport({
  apiKey,
  logoUrl,
  fetch = globalThis.fetch,
}) {
  async function call(path, init = {}) {
    let res;
    try {
      res = await fetch(API + path, {
        ...init,
        headers: {
          "api-key": apiKey,
          accept: "application/json",
          ...(init.body ? { "content-type": "application/json" } : {}),
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      const timedOut =
        error?.name === "TimeoutError" || error?.name === "AbortError";
      throw failure(
        timedOut ? "ETIMEDOUT" : "ECONNECTION",
        0,
        "Brevo unreachable",
      );
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw brevoError(res.status, body);
    return { status: res.status, body };
  }

  return {
    async sendMail(message) {
      const to = String(message.to);
      const html = String(message.html || "").replaceAll(
        "cid:" + logoCid,
        logoUrl,
      );
      const { status, body } = await call("/smtp/email", {
        method: "POST",
        body: JSON.stringify({
          sender: { name: message.from?.name, email: message.from?.address },
          to: [{ email: to }],
          subject: message.subject,
          htmlContent: html,
          textContent: message.text,
        }),
      });
      return {
        accepted: [to],
        rejected: [],
        messageId: body.messageId,
        response: `${status} Brevo accepted`,
      };
    },
    /** Checks the API key without sending anything. */
    async verify() {
      await call("/account");
      return true;
    },
    close() {},
  };
}
