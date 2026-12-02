// Public brand and the existing PUBLIC_APP_URL setting.
// Legal and billing copy keeps the name ROOK Careers. The statement
// descriptor is not stored in this repo, so checkout does not invent one.

const FULL_NAME = "Health Rep Careers by ROOK";
const SHORT_NAME = "Health Rep Careers";
const LEGAL_NAME = "ROOK Careers";
const LAUNCH_ORIGIN = "https://healthrepcareers.com";
const LEGACY_HOSTS = new Set(["rookcareers.com", "www.rookcareers.com"]);
// These must answer on the host Stripe or Resend calls. A 301 would
// drop the signed raw body.
const WEBHOOK_PATHS = new Set([
  "/api/stripe/webhook",
  "/api/acquisition/stripe-webhook",
  "/api/acquisition/email-webhook",
]);

function publicOrigin(env = process.env) {
  return String(env.PUBLIC_APP_URL || "https://rookcareers.com").replace(/\/$/, "");
}

function legacyRedirectEnabled(env = process.env) {
  return env.ENABLE_LEGACY_DOMAIN_REDIRECT === "true";
}

function legacyRedirectTarget(req, env = process.env) {
  if (!legacyRedirectEnabled(env)) return null;
  const host = String(req.hostname || "").toLowerCase();
  if (!LEGACY_HOSTS.has(host)) return null;
  const path = req.path || "/";
  if (WEBHOOK_PATHS.has(path)) return null;
  let origin;
  try {
    origin = new URL(publicOrigin(env));
  } catch {
    return null;
  }
  if (origin.hostname === host) return null;
  return origin.origin + (req.originalUrl || "/");
}

module.exports = {
  FULL_NAME,
  SHORT_NAME,
  LEGAL_NAME,
  LAUNCH_ORIGIN,
  LEGACY_HOSTS,
  WEBHOOK_PATHS,
  publicOrigin,
  legacyRedirectEnabled,
  legacyRedirectTarget,
};
