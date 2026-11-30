import { describe, expect, test } from "vitest";
import { brevoError, createBrevoTransport } from "../src/adapters/brevo.js";
import {
  classifySmtpError,
  createMailTransport,
  mailSettings,
} from "../src/adapters/mailTransport.js";
import { parseConfig } from "../src/config/env.js";
import { logoCid } from "../src/services/emailTemplates.js";

const base = {
  JWT_ACCESS_SECRET: "a".repeat(40),
  JWT_REFRESH_SECRET: "b".repeat(40),
  NODE_ENV: "test",
  CLIENT_ORIGIN: "http://localhost:5173",
  APP_BASE_URL: "http://localhost:5173",
  MONGODB_URI: "mongodb://127.0.0.1:27017/one_step_ahead_demo",
};

/** A fake fetch that records calls and answers with `status` and `body`. */
function fakeFetch(status, body = {}) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
    return { ok: status < 300, status, json: async () => body };
  };
  fn.calls = calls;
  return fn;
}
const message = {
  from: { name: "One Step Ahead", address: "school@example.com" },
  to: "parent@example.com",
  subject: "Homework",
  html: `<img src="cid:${logoCid}"><p>Hi</p>`,
  text: "Hi",
  attachments: [{ cid: logoCid, content: Buffer.from("png") }],
};
const transport = (fetch) =>
  createBrevoTransport({
    apiKey: "xkeysib-test",
    logoUrl: "https://school.example/email-logo.png",
    fetch,
  });

describe("Brevo transport", () => {
  test("sends over HTTPS with the key in a header and the logo as a URL", async () => {
    const fetch = fakeFetch(201, { messageId: "<m1@brevo>" });
    const info = await transport(fetch).sendMail(message);
    const [call] = fetch.calls;
    expect(call.url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(call.init.method).toBe("POST");
    expect(call.init.headers["api-key"]).toBe("xkeysib-test");
    expect(call.url).not.toContain("xkeysib");
    expect(call.body).toEqual({
      sender: { name: "One Step Ahead", email: "school@example.com" },
      to: [{ email: "parent@example.com" }],
      subject: "Homework",
      htmlContent: '<img src="https://school.example/email-logo.png"><p>Hi</p>',
      textContent: "Hi",
    });
    expect(info).toEqual({
      accepted: ["parent@example.com"],
      rejected: [],
      messageId: "<m1@brevo>",
      response: "201 Brevo accepted",
    });
  });

  test("verify checks the account without sending", async () => {
    const fetch = fakeFetch(200, { email: "owner@example.com" });
    await expect(transport(fetch).verify()).resolves.toBe(true);
    expect(fetch.calls[0].url).toBe("https://api.brevo.com/v3/account");
    expect(fetch.calls[0].init.method).toBeUndefined();
  });

  test.each([
    [401, { code: "unauthorized", message: "Key not found" }, "auth"],
    [403, { code: "permission_denied", message: "Unauthorised IP" }, "auth"],
    [
      400,
      { code: "invalid_parameter", message: "Sender is not valid" },
      "auth",
    ],
    [402, { code: "not_enough_credits", message: "No credits" }, "ratelimit"],
    [429, { code: "too_many_requests", message: "Slow down" }, "ratelimit"],
    [503, { message: "Unavailable" }, "transient"],
    [
      400,
      { code: "invalid_parameter", message: "email is not valid" },
      "permanent",
    ],
  ])(
    "HTTP %i is treated as %s by the email queue",
    async (status, body, kind) => {
      const error = await transport(fakeFetch(status, body))
        .sendMail(message)
        .catch((e) => e);
      expect(classifySmtpError(error)).toBe(kind);
      expect(error.response).toContain("Brevo " + status);
      expect(error.response).not.toContain("xkeysib");
    },
  );

  test("network failure and timeout are retried later", async () => {
    const down = async () => {
      throw new TypeError("fetch failed");
    };
    const slow = async () => {
      throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
    };
    for (const fetch of [down, slow]) {
      const error = await transport(fetch)
        .sendMail(message)
        .catch((e) => e);
      expect(classifySmtpError(error)).toBe("transient");
    }
    expect(
      (
        await transport(slow)
          .verify()
          .catch((e) => e)
      ).code,
    ).toBe("ETIMEDOUT");
  });

  test("brevoError keeps details short", () => {
    const error = brevoError(400, { code: "x", message: "y".repeat(500) });
    expect(error.response.length).toBeLessThan(200);
  });
});

describe("choosing the provider", () => {
  test("Brevo needs only the API key and a sender", () => {
    const missing = mailSettings(
      parseConfig({ ...base, SMTP_ENABLED: "true", EMAIL_PROVIDER: "brevo" }),
    );
    expect(missing).toMatchObject({
      state: "unavailable",
      missing: ["BREVO_API_KEY", "SMTP_FROM_EMAIL"],
    });
    const config = parseConfig({
      ...base,
      SMTP_ENABLED: "true",
      EMAIL_PROVIDER: "brevo",
      BREVO_API_KEY: "xkeysib-test",
      SMTP_FROM_EMAIL: "school@example.com",
    });
    expect(mailSettings(config)).toMatchObject({
      state: "configured",
      provider: "brevo",
    });
    const t = createMailTransport(config);
    expect(typeof t.sendMail).toBe("function");
    expect(typeof t.verify).toBe("function");
  });

  test("SMTP stays the default and email stays off unless enabled", () => {
    expect(parseConfig({ ...base }).EMAIL_PROVIDER).toBe("smtp");
    expect(parseConfig({ ...base, EMAIL_PROVIDER: "" }).EMAIL_PROVIDER).toBe(
      "smtp",
    );
    expect(() => parseConfig({ ...base, EMAIL_PROVIDER: "postmark" })).toThrow(
      /EMAIL_PROVIDER/,
    );
    expect(
      mailSettings(parseConfig({ ...base, EMAIL_PROVIDER: "brevo" })).state,
    ).toBe("disabled");
  });
});

describe("startup message", () => {
  test("names the provider in use", async () => {
    const { describeEmail } = await import("../src/jobs/emailWorker.js");
    const ready = { state: () => "ready" };
    expect(describeEmail(ready, [], "brevo")).toBe(
      "Email delivery: Brevo API configured.",
    );
    expect(describeEmail(ready, [], "smtp")).toBe(
      "Email delivery: Gmail SMTP configured.",
    );
  });
});
