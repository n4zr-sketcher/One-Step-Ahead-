// `npm run email:test`: verify the Gmail login, then send ONE email to
// SMTP_TEST_RECIPIENT. Never point it at a real student or parent.
import mongoose from "mongoose";
import { loadConfig } from "../config/env.js";
import { connectDatabase } from "../config/database.js";
import { mailSettings } from "../adapters/mailTransport.js";
import { createEmailService } from "../services/email.js";

const config = loadConfig();
const settings = mailSettings(config);
if (settings.state !== "configured") {
  console.error(
    settings.state === "disabled"
      ? "Email is disabled. Set SMTP_ENABLED=true in .env."
      : "Email settings missing: " + settings.missing.join(", "),
  );
  process.exit(1);
}
await connectDatabase(config.MONGODB_URI);
const email = createEmailService(config);
try {
  const check = await email.verify();
  if (!check.ok) {
    console.error(
      (settings.provider === "brevo"
        ? "Brevo rejected the API key or sender ("
        : "Gmail SMTP login failed (") +
        check.code +
        (settings.provider === "brevo"
          ? "). Check BREVO_API_KEY and that SMTP_FROM_EMAIL is a verified sender in Brevo."
          : "). Check SMTP_USER and the App Password."),
    );
    process.exitCode = 1;
  } else if (!config.SMTP_TEST_RECIPIENT) {
    console.info(
      (settings.provider === "brevo" ? "Brevo API key" : "Gmail SMTP login") +
        " verified. Set SMTP_TEST_RECIPIENT to also send a test email.",
    );
  } else {
    const result = await email.sendTest(config.SMTP_TEST_RECIPIENT);
    const ok = result.accepted.length > 0 && !result.rejected.length;
    console.info(
      ok
        ? (settings.provider === "brevo" ? "Brevo" : "Gmail") +
            " accepted the test email (" +
            String(result.response || "").slice(0, 3) +
            "). Check the test inbox (and spam) to confirm it arrived."
        : "The test recipient was not accepted.",
    );
    if (!ok) process.exitCode = 1;
  }
} catch (error) {
  console.error("Test email failed: " + (error.code || error.message));
  process.exitCode = 1;
} finally {
  email.close();
  await mongoose.disconnect();
}
