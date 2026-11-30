import { readFileSync } from "node:fs";
import {
  classifySmtpError,
  createMailTransport,
  errorCode,
  mailSettings,
} from "../adapters/mailTransport.js";
import {
  createDelivery,
  deliveryCounts,
  finishOutboxJob,
  leaseDelivery,
  leaseOutboxJob,
  mailerState,
  queueDeliveries,
  queueNotifications,
  quotaUsed,
  reserveQuota,
  saveMailerState,
  updateDelivery,
} from "../repositories/notifications.js";
import { logoCid, renderEmail } from "./emailTemplates.js";
import { notificationService, undeliverable } from "./notifications.js";

const logo = readFileSync(new URL("../assets/email-logo.png", import.meta.url));
const minute = 60 * 1000;

/** Exponential backoff with ±20% jitter, capped at six hours. */
export function retryDelay(attempt, baseSeconds, random = Math.random) {
  const raw = baseSeconds * 1000 * 2 ** Math.max(0, attempt - 1);
  return Math.round(Math.min(raw, 6 * 3600 * 1000) * (0.8 + 0.4 * random()));
}

/**
 * The application's single email service: outbox → delivery queue → Gmail.
 * `transport` may be injected (tests use a mock; null means no SMTP).
 */
export function createEmailService(config, options = {}) {
  const settings = mailSettings(config);
  const transport =
    options.transport !== undefined
      ? options.transport
      : createMailTransport(config);
  const clock = options.clock || (() => new Date());
  const sleep =
    options.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const log = options.log || console;
  const notifications = notificationService(config);
  // Other channels fed by the same outbox jobs (Google Calendar/Tasks).
  const jobHooks = options.jobHooks || [];
  const from = settings.from;
  const ready = settings.state === "configured" && Boolean(transport);
  const leaseMs = 2 * minute;
  // Ordinary notifications stop short of the limit so reset email still fits.
  const notificationLimit = Math.max(
    1,
    config.EMAIL_DAILY_LIMIT - config.EMAIL_SECURITY_RESERVE,
  );

  /** "ready", "disabled" (switched off) or "unavailable" (settings missing). */
  const state = () =>
    ready
      ? "ready"
      : settings.state === "disabled"
        ? "disabled"
        : "unavailable";

  function message(to, subject, html, text) {
    return {
      from,
      to,
      subject,
      html,
      text,
      attachments: [
        {
          filename: "one-step-ahead.png",
          content: logo,
          cid: logoCid,
          contentType: "image/png",
        },
      ],
    };
  }

  async function status() {
    const now = clock();
    const [used, saved, counts] = await Promise.all([
      quotaUsed(now),
      mailerState(),
      deliveryCounts(),
    ]);
    const paused = saved?.pausedUntil > now;
    return {
      state: state(),
      // "brevo" or "smtp" (null while email is off or incomplete).
      provider: settings.provider ?? null,
      reason: ready ? null : settings.reason || "transport_unavailable",
      missing: settings.missing,
      paused,
      pausedUntil: paused ? saved.pausedUntil : null,
      pauseReason: paused ? saved.reason : null,
      lastVerifiedAt: saved?.lastVerifiedAt ?? null,
      lastVerifyResult: saved?.lastVerifyResult ?? null,
      quota: {
        used,
        limit: config.EMAIL_DAILY_LIMIT,
        securityReserve: config.EMAIL_SECURITY_RESERVE,
        windowHours: 24,
      },
      deliveries: counts,
    };
  }

  /** Log in to Gmail without sending anything. */
  async function verify() {
    if (!ready)
      return { ok: false, code: settings.reason || "transport_unavailable" };
    try {
      await transport.verify();
      await saveMailerState({
        lastVerifiedAt: clock(),
        lastVerifyResult: "ok",
      });
      return { ok: true, code: "ok" };
    } catch (error) {
      const code = errorCode(error);
      const kind = classifySmtpError(error);
      await saveMailerState({
        lastVerifiedAt: clock(),
        lastVerifyResult: kind + ": " + code,
      });
      return { ok: false, code, kind };
    }
  }

  async function pause(ms, reason) {
    await saveMailerState({
      pausedUntil: new Date(clock().getTime() + ms),
      reason,
    });
    log.warn("Email sending paused (" + reason + ").");
  }

  /* ── Outbox → delivery queue ─────────────────────────────────────── */

  /** Store the bell entries, then queue the emails (in-app works without SMTP). */
  async function queue(all) {
    await queueNotifications(all.map((d) => d.inApp).filter(Boolean));
    const docs = all.map((d) => {
      const email = { ...d };
      delete email.inApp;
      return email;
    });
    // When email is off, record what would have been sent as skipped.
    const prepared = ready
      ? docs
      : docs.map((d) =>
          d.status === "pending"
            ? {
                ...d,
                status: "skipped",
                reason: "email_" + state(),
                html: undefined,
                text: undefined,
              }
            : d,
        );
    return queueDeliveries(prepared);
  }

  async function dispatchOutbox(max = 25) {
    let handled = 0;
    for (; handled < max; handled++) {
      const now = clock();
      const job = await leaseOutboxJob(now, leaseMs);
      if (!job) break;
      try {
        const docs = await notifications.forJob(job, now);
        if (docs) await queue(docs);
        for (const hook of jobHooks) await hook(job);
        await finishOutboxJob(job._id, {
          status: docs ? "done" : "superseded",
          lastError: null,
        });
      } catch (error) {
        const failed = job.attempts >= 8;
        await finishOutboxJob(job._id, {
          status: failed ? "failed" : "pending",
          availableAt: new Date(now.getTime() + retryDelay(job.attempts, 30)),
          lastError: (error?.name || "Error").slice(0, 60),
        });
        log.error("Notification job " + job.type + " could not be prepared.");
      }
    }
    return handled;
  }

  async function scanReminders() {
    return queue(await notifications.reminders(clock()));
  }

  /* ── Delivery queue → Gmail ──────────────────────────────────────── */

  async function sendOne(d) {
    const now = clock();
    const reservation = await reserveQuota(
      now,
      notificationLimit,
      "notification",
      d._id,
    );
    if (!reservation.ok) {
      await updateDelivery(
        d._id,
        {
          status: d.attempts ? "retrying" : "pending",
          nextAttemptAt: reservation.freesAt,
        },
        { at: now, status: "waiting", code: "app_daily_limit" },
      );
      return "quota";
    }
    try {
      const info = await transport.sendMail(
        message(d.to, d.subject, d.html, d.text),
      );
      const accepted = (info.accepted || [])
        .map(String)
        .map((a) => a.toLowerCase());
      if (!accepted.includes(d.to.toLowerCase())) {
        await updateDelivery(
          d._id,
          {
            status: "failed",
            reason: "recipient_rejected",
            response: String(info.response || "").slice(0, 120),
          },
          { at: now, status: "failed", code: "recipient_rejected" },
          { attempts: 1 },
        );
        return "failed";
      }
      await updateDelivery(
        d._id,
        {
          status: "accepted",
          reason: null,
          acceptedAt: now,
          messageId: info.messageId,
          response: String(info.response || "").slice(0, 120),
        },
        { at: now, status: "accepted", code: "smtp_250" },
        { attempts: 1 },
      );
      return "accepted";
    } catch (error) {
      const kind = classifySmtpError(error);
      const code = errorCode(error);
      const attempts = d.attempts + 1;
      if (kind === "auth" || kind === "ratelimit") {
        // Not the email's fault: keep it queued and pause the whole sender.
        const wait =
          kind === "auth"
            ? 30 * minute
            : /5\.4\.5/.test(code)
              ? 6 * 60 * minute
              : 60 * minute;
        await updateDelivery(
          d._id,
          {
            status: "retrying",
            nextAttemptAt: new Date(now.getTime() + wait),
            reason: kind,
          },
          { at: now, status: "retrying", code },
          { attempts: 1 },
        );
        await pause(
          wait,
          kind === "auth" ? "smtp_auth_failed" : "gmail_rate_limited",
        );
        return "paused";
      }
      if (kind === "permanent" || attempts >= config.EMAIL_MAX_ATTEMPTS) {
        await updateDelivery(
          d._id,
          {
            status: "failed",
            reason: kind === "permanent" ? "permanent_error" : "max_attempts",
          },
          { at: now, status: "failed", code },
          { attempts: 1 },
        );
        return "failed";
      }
      await updateDelivery(
        d._id,
        {
          status: "retrying",
          reason: "temporary_error",
          nextAttemptAt: new Date(
            now.getTime() +
              retryDelay(attempts, config.EMAIL_RETRY_BASE_SECONDS),
          ),
        },
        { at: now, status: "retrying", code },
        { attempts: 1 },
      );
      return "retrying";
    }
  }

  async function processQueue(max = config.EMAIL_BATCH_SIZE) {
    const results = [];
    if (!ready) return results;
    const saved = await mailerState();
    if (saved?.pausedUntil > clock()) return results;
    for (let i = 0; i < max; i++) {
      const d = await leaseDelivery(clock(), leaseMs);
      if (!d) break;
      if (i > 0 && config.EMAIL_SEND_GAP_MS)
        await sleep(config.EMAIL_SEND_GAP_MS);
      const result = await sendOne(d);
      results.push(result);
      if (result === "quota" || result === "paused") break;
    }
    return results;
  }

  /* ── Security email (sent now, body never stored) ────────────────── */

  async function sendPasswordReset({ to, userId, link }) {
    const now = clock();
    const delivery = await createDelivery({
      key: "security.password_reset:" + userId + ":" + now.getTime(),
      category: "security",
      event: "auth.password_reset",
      userId,
      to,
      subject: "Reset your One Step Ahead password",
      status: "processing",
    });
    const finish = (status, code, extra = {}) =>
      updateDelivery(
        delivery._id,
        { status, reason: status === "accepted" ? null : code, ...extra },
        { at: clock(), status, code },
      );
    if (undeliverable(to)) return finish("skipped", "undeliverable_address");
    const reservation = await reserveQuota(
      now,
      config.EMAIL_DAILY_LIMIT,
      "security",
      delivery._id,
    );
    if (!reservation.ok) {
      log.error(
        "Password reset email not sent: application daily limit reached.",
      );
      return finish("failed", "app_daily_limit");
    }
    const { html, text } = renderEmail({
      title: "Reset your password",
      greeting: "Hello,",
      intro:
        "We received a request to reset the password for your One Step Ahead account. Use the button below within 15 minutes to choose a new password.",
      action: { label: "Choose a new password", url: link },
      note: "If you did not ask for this, you can ignore this email. Your password will not change.",
      footer:
        "This is a security email. It is sent even when optional notifications are turned off.",
    });
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const info = await transport.sendMail(
          message(to, "Reset your One Step Ahead password", html, text),
        );
        const ok = (info.accepted || [])
          .map((a) => String(a).toLowerCase())
          .includes(to.toLowerCase());
        return finish(
          ok ? "accepted" : "failed",
          ok ? "smtp_250" : "recipient_rejected",
          {
            attempts: attempt,
            ...(ok ? { acceptedAt: clock(), messageId: info.messageId } : {}),
          },
        );
      } catch (error) {
        const kind = classifySmtpError(error);
        if (kind !== "transient" || attempt === 2) {
          log.error("Password reset email failed (" + errorCode(error) + ").");
          if (kind === "auth") await pause(30 * minute, "smtp_auth_failed");
          return finish("failed", errorCode(error), { attempts: attempt });
        }
        await sleep(2000);
      }
    }
  }

  /** One test message to an explicitly configured address (npm run email:test). */
  async function sendTest(to) {
    if (!ready) throw new Error("Email delivery is " + state() + ".");
    const now = clock();
    const reservation = await reserveQuota(
      now,
      config.EMAIL_DAILY_LIMIT,
      "test",
    );
    if (!reservation.ok)
      throw new Error("Application daily email limit reached.");
    const { html, text } = renderEmail({
      title: "Test email from One Step Ahead",
      greeting: "Hello,",
      intro: "This message confirms that the school's email settings work.",
      details: [["Sent", now.toISOString()]],
      action: { label: "Open One Step Ahead", url: config.APP_BASE_URL },
      footer: "Sent by an administrator with npm run email:test.",
    });
    const info = await transport.sendMail(
      message(to, "One Step Ahead test email", html, text),
    );
    return {
      accepted: info.accepted || [],
      rejected: info.rejected || [],
      response: info.response,
    };
  }

  function close() {
    transport?.close?.();
  }

  return {
    state,
    available: ready,
    status,
    verify,
    dispatchOutbox,
    scanReminders,
    processQueue,
    sendPasswordReset,
    sendTest,
    close,
  };
}
