import { describe, expect, test } from "vitest";
import {
  escapeHtml,
  formatDate,
  formatInstant,
  formatTime,
  plain,
  renderEmail,
} from "../src/services/emailTemplates.js";
import {
  classifySmtpError,
  errorCode,
  mailSettings,
} from "../src/adapters/mailTransport.js";
import { retryDelay } from "../src/services/email.js";
import { undeliverable, wantsEmail } from "../src/services/notifications.js";
import { parseConfig } from "../src/config/env.js";

const base = {
  JWT_ACCESS_SECRET: "a".repeat(40),
  JWT_REFRESH_SECRET: "b".repeat(40),
  CLIENT_ORIGIN: "http://localhost:5173",
  APP_BASE_URL: "http://localhost:5173",
  MONGODB_URI: "mongodb://127.0.0.1:27018/one_step_ahead_demo",
};
const smtp = {
  SMTP_ENABLED: "true",
  SMTP_USER: "sender@gmail.com",
  SMTP_PASS: "abcd efgh ijkl mnop",
  SMTP_FROM_EMAIL: "sender@gmail.com",
};

describe("email templates", () => {
  const email = renderEmail({
    title: "Homework <b>due</b>",
    greeting: "Hello Anu & Dev,",
    intro: "Line one\nLine two",
    details: [
      ["Subject", "Mathematics"],
      ["Empty", ""],
      ["Topic", '<img src=x onerror="alert(1)">'],
    ],
    message: "<script>alert('x')</script>",
    action: {
      label: "View details",
      url: "http://localhost:5173/workspace/homework",
    },
    footer: "Footer text",
    settingsUrl: "http://localhost:5173/workspace/profile",
  });
  test("escapes all user content", () => {
    expect(email.html).not.toMatch(/<script>|<img src=x|<b>due/);
    expect(email.html).toContain(
      "&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;",
    );
    expect(email.html).toContain("Homework &lt;b&gt;due&lt;/b&gt;");
    expect(email.html).toContain("Hello Anu &amp; Dev,");
    expect(escapeHtml(`"'<>&`)).toBe("&quot;&#39;&lt;&gt;&amp;");
  });
  test("has header logo, button, footer and settings link", () => {
    expect(email.html).toContain('src="cid:logo@onestepahead"');
    expect(email.html).toContain(
      'href="http://localhost:5173/workspace/homework"',
    );
    expect(email.html).toContain("Manage email settings");
    expect(email.html).toContain('name="viewport"');
    expect(email.html).toContain("max-width:600px");
    expect(email.html).not.toContain("Empty");
  });
  test("plain-text fallback carries the same content", () => {
    expect(email.text).toContain("ONE STEP AHEAD");
    expect(email.text).toContain("Subject: Mathematics");
    expect(email.text).toContain(
      "View details: http://localhost:5173/workspace/homework",
    );
    expect(email.text).toContain(
      "Manage email settings: http://localhost:5173/workspace/profile",
    );
    expect(email.text).not.toContain("Empty:");
  });
  test("subject text has no header-breaking characters", () => {
    expect(plain("Hi\r\nBcc: x@y.z\tthere")).toBe("Hi Bcc: x@y.z there");
    expect(plain("x".repeat(300), 10)).toHaveLength(10);
  });
  test("dates and times read clearly", () => {
    expect(formatDate("2026-11-30")).toBe("Monday, 30 November 2026");
    expect(formatTime("09:05")).toBe("9:05 AM");
    expect(formatTime("00:00")).toBe("12:00 AM");
    expect(formatTime("12:30")).toBe("12:30 PM");
    expect(formatTime("23:59")).toBe("11:59 PM");
    expect(
      formatInstant(new Date("2026-11-30T03:30:00Z"), "Asia/Kolkata"),
    ).toMatch(/^Monday, 30 November 2026, 9:00 AM$/i);
  });
});

describe("SMTP settings and errors", () => {
  test("Gmail defaults; App Password spaces removed", () => {
    const c = parseConfig({ ...base, ...smtp });
    expect(c.SMTP_HOST).toBe("smtp.gmail.com");
    expect(c.SMTP_PORT).toBe(465);
    expect(c.SMTP_PASS).toBe("abcdefghijklmnop");
    expect(c.SMTP_FROM_NAME).toBe("One Step Ahead");
    expect(c.EMAIL_DAILY_LIMIT).toBe(400);
    const s = mailSettings(c);
    expect(s.state).toBe("configured");
    expect(s.secure).toBe(true);
    expect(s.from).toEqual({
      name: "One Step Ahead",
      address: "sender@gmail.com",
    });
  });
  test("disabled and missing credentials are reported, without values", () => {
    expect(mailSettings(parseConfig(base)).state).toBe("disabled");
    const missing = mailSettings(
      parseConfig({
        ...base,
        SMTP_ENABLED: "true",
        SMTP_USER: "sender@gmail.com",
      }),
    );
    expect(missing.state).toBe("unavailable");
    expect(missing.missing).toEqual(["SMTP_PASS", "SMTP_FROM_EMAIL"]);
    // Older MAIL_FROM still works as the sender.
    const legacy = mailSettings(
      parseConfig({
        ...base,
        ...smtp,
        SMTP_FROM_EMAIL: "",
        MAIL_FROM: "old@gmail.com",
      }),
    );
    expect(legacy.from.address).toBe("old@gmail.com");
    // Port 587 uses STARTTLS.
    expect(
      mailSettings(parseConfig({ ...base, ...smtp, SMTP_PORT: "587" })).secure,
    ).toBe(false);
  });
  test("invalid settings are rejected at startup", () => {
    expect(() =>
      parseConfig({ ...base, SMTP_FROM_EMAIL: "not-an-email" }),
    ).toThrow(/SMTP_FROM_EMAIL/);
    expect(() =>
      parseConfig({ ...base, SMTP_FROM_NAME: "Evil\r\nBcc: x" }),
    ).toThrow(/SMTP_FROM_NAME/);
    expect(() => parseConfig({ ...base, EMAIL_DAILY_LIMIT: "0" })).toThrow(
      /EMAIL_DAILY_LIMIT/,
    );
  });
  test("SMTP errors are classified for retry", () => {
    const e = (code, responseCode, response) => ({
      code,
      responseCode,
      response,
    });
    expect(
      classifySmtpError(
        e("EAUTH", 535, "535-5.7.8 Username and Password not accepted"),
      ),
    ).toBe("auth");
    expect(
      classifySmtpError(
        e("EMESSAGE", 550, "550 5.4.5 Daily user sending limit exceeded"),
      ),
    ).toBe("ratelimit");
    expect(
      classifySmtpError(e("EENVELOPE", 421, "421 4.7.0 Try again later")),
    ).toBe("ratelimit");
    expect(classifySmtpError(e("ETIMEDOUT"))).toBe("transient");
    expect(
      classifySmtpError(
        e("EENVELOPE", 452, "452 4.2.2 The recipient's inbox is over quota"),
      ),
    ).toBe("transient");
    expect(
      classifySmtpError(
        e("EENVELOPE", 550, "550 5.1.1 The email account does not exist"),
      ),
    ).toBe("permanent");
    expect(
      errorCode(
        e("EAUTH", 535, "535-5.7.8 Username and Password not accepted"),
      ),
    ).toBe("EAUTH 535 5.7.8");
  });
  test("backoff grows exponentially and is capped", () => {
    const mid = () => 0.5;
    expect(retryDelay(1, 60, mid)).toBe(60000);
    expect(retryDelay(2, 60, mid)).toBe(120000);
    expect(retryDelay(3, 60, mid)).toBe(240000);
    expect(retryDelay(20, 60, mid)).toBe(6 * 3600 * 1000);
    expect(retryDelay(1, 60, () => 0)).toBe(48000);
  });
});

describe("recipients", () => {
  test("preferences: master switch, topics, security always", () => {
    expect(wantsEmail({}, "homework")).toBe(true);
    expect(wantsEmail({ emailUpdates: false }, "homework")).toBe(false);
    expect(
      wantsEmail({ emailPreferences: { homework: false } }, "homework"),
    ).toBe(false);
    expect(
      wantsEmail({ emailPreferences: { homework: false } }, "results"),
    ).toBe(true);
    expect(wantsEmail({ emailUpdates: false }, "security")).toBe(true);
  });
  test("reserved demo domains are never sent to", () => {
    expect(undeliverable("anu@example.invalid")).toBe(true);
    expect(undeliverable("x@example.com")).toBe(true);
    expect(undeliverable("x@school.test")).toBe(true);
    expect(undeliverable("parent@gmail.com")).toBe(false);
  });
});
