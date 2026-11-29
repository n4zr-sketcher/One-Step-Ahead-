// Reusable, responsive email layout with a plain-text twin. Every value from a
// teacher, student or parent is escaped before it reaches the HTML.

export const logoCid = "logo@onestepahead";
const brand = {
  navy: "#0f1f4b",
  blue: "#1565d8",
  orange: "#f7931e",
  ink: "#1f2937",
  muted: "#5b6472",
  line: "#e5e7eb",
  page: "#f3f5f9",
};

const entities = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => entities[c]);
}
// Subject lines and text bodies: no control characters or header breaks.
export function plain(value, max = 200) {
  return (
    String(value ?? "")
      // eslint-disable-next-line no-control-regex -- strip header-breaking characters
      .replace(/[\u0000-\u001f\u007f]+/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim()
      .slice(0, max)
  );
}
const paragraph = (text) => escapeHtml(text).replace(/\r?\n/g, "<br>");

/** "Monday, 30 November 2026" for a YYYY-MM-DD school date. */
export function formatDate(dateKey) {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}
/** "9:00 AM" for an HH:MM school clock time. */
export function formatTime(clock) {
  const [h, m] = clock.split(":").map(Number);
  return (
    ((h + 11) % 12) +
    1 +
    ":" +
    String(m).padStart(2, "0") +
    (h < 12 ? " AM" : " PM")
  );
}
/** "Monday, 30 November 2026, 9:00 AM" for an instant, in the school timezone. */
export function formatInstant(instant, zone) {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: zone,
  })
    .format(instant)
    .replace(" at ", ", ")
    .replace(/\b(am|pm)\b/, (s) => s.toUpperCase());
}

/**
 * @param {object} p
 * @param {string} p.title      heading and fallback preheader
 * @param {string} p.greeting   e.g. "Hello Anu,"
 * @param {string} p.intro      one or two plain sentences
 * @param {Array<[string,string]>} [p.details] label/value rows
 * @param {string} [p.message]  longer text (e.g. a teacher's message)
 * @param {{label:string,url:string}} p.action  "View details" button
 * @param {string} [p.note]     small print above the footer
 * @param {string} p.footer     why the person received this email
 * @param {string} p.settingsUrl link to email preferences (omit for security email)
 */
export function renderEmail({
  title,
  greeting,
  intro,
  details = [],
  message,
  action,
  note,
  footer,
  settingsUrl,
}) {
  const rows = details
    .filter(([, value]) => value)
    .map(
      ([label, value]) =>
        `<tr><td style="padding:8px 12px 8px 0;color:${brand.muted};font-size:14px;vertical-align:top;white-space:nowrap">${escapeHtml(label)}</td>` +
        `<td style="padding:8px 0;color:${brand.ink};font-size:15px;font-weight:600">${escapeHtml(value)}</td></tr>`,
    )
    .join("");
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(title)}</title>
<style>
@media (max-width:620px){.card{padding:24px 16px!important}.wrap{padding:12px 8px!important}}
a.button:hover{background:${brand.navy}!important}
</style>
</head>
<body style="margin:0;padding:0;background:${brand.page};font-family:'DM Sans',Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${brand.ink}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(intro)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${brand.page}">
<tr><td class="wrap" align="center" style="padding:24px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid ${brand.line}">
<tr><td align="center" style="padding:24px 24px 16px;border-bottom:4px solid ${brand.orange}">
<img src="cid:${logoCid}" width="176" height="110" alt="One Step Ahead" style="display:block;border:0;width:176px;height:auto">
</td></tr>
<tr><td class="card" style="padding:32px">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:${brand.navy}">${escapeHtml(title)}</h1>
<p style="margin:0 0 8px;font-size:16px;line-height:1.5">${escapeHtml(greeting)}</p>
<p style="margin:0 0 24px;font-size:16px;line-height:1.5">${paragraph(intro)}</p>
${rows ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px;border-top:1px solid ${brand.line};border-bottom:1px solid ${brand.line};width:100%">${rows}</table>` : ""}
${message ? `<div style="margin:0 0 24px;padding:16px;border-left:4px solid ${brand.blue};background:#f5f8ff;border-radius:8px;font-size:15px;line-height:1.6">${paragraph(message)}</div>` : ""}
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:12px;background:${brand.blue}">
<a class="button" href="${escapeHtml(action.url)}" style="display:inline-block;padding:12px 24px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px">${escapeHtml(action.label)}</a>
</td></tr></table>
${note ? `<p style="margin:24px 0 0;font-size:14px;line-height:1.5;color:${brand.muted}">${paragraph(note)}</p>` : ""}
</td></tr>
<tr><td style="padding:16px 32px 24px;background:#fafbfd;border-top:1px solid ${brand.line};font-size:12px;line-height:1.6;color:${brand.muted}">
<strong style="color:${brand.navy}">One Step Ahead</strong> &middot; School communication<br>
${escapeHtml(footer)}${settingsUrl ? `<br><a href="${escapeHtml(settingsUrl)}" style="color:${brand.blue}">Manage email settings</a>` : ""}<br>
This is an automated message. Please don't reply to this email.
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  const text = [
    "ONE STEP AHEAD",
    "",
    plain(title, 300),
    "",
    plain(greeting, 300),
    "",
    String(intro),
    ...(rows
      ? ["", ...details.filter(([, v]) => v).map(([l, v]) => l + ": " + v)]
      : []),
    ...(message ? ["", "Message:", String(message)] : []),
    "",
    action.label + ": " + action.url,
    ...(note ? ["", String(note)] : []),
    "",
    "--",
    "One Step Ahead · School communication",
    footer,
    ...(settingsUrl ? ["Manage email settings: " + settingsUrl] : []),
    "This is an automated message. Please don't reply to this email.",
  ].join("\n");
  return { html, text };
}
