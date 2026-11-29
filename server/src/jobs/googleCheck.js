// `npm run google:check`: checks the Google OAuth client against Google
// without signing anyone in. Prints only verdicts, never IDs, secrets or tokens.
import { loadConfig } from "../config/env.js";
import {
  googleAdapter,
  googleSettings,
  scopesFor,
} from "../adapters/google.js";

const config = loadConfig();
const settings = googleSettings(config);
if (!settings.available) {
  console.error("Google is off. Missing: " + settings.missing.join(", "));
  process.exit(1);
}
const adapter = googleAdapter(config);

// 1. Authorization request: Google answers 302 (to sign-in) when the client ID
//    and redirect URI are accepted, or an error page (400) when they aren't.
const { url } = await adapter.authUrl({
  state: "live-check",
  scopes: scopesFor("student"),
});
const auth = await fetch(url, { redirect: "manual" });
const location = auth.headers.get("location") || "";
const body = auth.status === 200 ? await auth.text() : "";
const err =
  (location.match(/[?&]error=([a-z_]+)/) || [])[1] ||
  (body.match(
    /(redirect_uri_mismatch|invalid_client|deleted_client|unauthorized_client|invalid_request|disallowed_useragent)/,
  ) || [])[1] ||
  (location.match(/authError=/) ? "authError" : "");
console.log(
  "authorization request:",
  auth.status,
  err
    ? "REJECTED (" + err + ")"
    : /accounts\.google\.com\/(v3\/signin|ServiceLogin|o\/oauth2|signin)/.test(
          location,
        ) || auth.status === 200
      ? "accepted (Google shows its sign-in page)"
      : "unclear: " + location.replace(/\?.*/, ""),
);

// 2. Token endpoint with a made-up code: invalid_grant = client ID + secret OK;
//    invalid_client = wrong secret.
const res = await fetch("https://oauth2.googleapis.com/token", {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({
    grant_type: "authorization_code",
    code: "4/made-up-code-for-a-credential-check",
    client_id: config.GOOGLE_CLIENT_ID,
    client_secret: config.GOOGLE_CLIENT_SECRET,
    redirect_uri: config.GOOGLE_REDIRECT_URI,
    code_verifier: "x".repeat(50),
  }),
});
const data = await res.json().catch(() => ({}));
if (err || data.error !== "invalid_grant") process.exitCode = 1;
console.log(
  "token endpoint:",
  res.status,
  data.error === "invalid_grant"
    ? "client ID and secret accepted (made-up code rejected as expected)"
    : "PROBLEM: " + (data.error || "unexpected response"),
);
