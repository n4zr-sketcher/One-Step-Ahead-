import nodemailer from "nodemailer";
export function resetMailer(config) {
  if (!config.SMTP_HOST || !config.MAIL_FROM) return null;
  const port = Number(config.SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: config.SMTP_USER
      ? { user: config.SMTP_USER, pass: config.SMTP_PASS }
      : undefined,
    connectionTimeout: 8000,
    socketTimeout: 10000,
  });
  return ({ to, link }) =>
    transport.sendMail({
      from: config.MAIL_FROM,
      to,
      subject: "Reset your One Step Ahead password",
      text:
        "Use this link within 15 minutes to choose a new password.\n\n" +
        link +
        "\n\nIf you did not request this change, you can ignore this email.",
    });
}
