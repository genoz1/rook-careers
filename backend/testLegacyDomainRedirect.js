const test = require("node:test");
const assert = require("node:assert/strict");
const { legacyRedirectTarget, publicOrigin, LAUNCH_ORIGIN } = require("./brand");

test("public pages keep using PUBLIC_APP_URL", () => {
  assert.equal(publicOrigin({ PUBLIC_APP_URL: "https://rookcareers.com/" }), "https://rookcareers.com");
  assert.equal(publicOrigin({ PUBLIC_APP_URL: LAUNCH_ORIGIN }), LAUNCH_ORIGIN);
});

test("legacy redirects stay off until the launch flag is set", () => {
  const req = { hostname: "rookcareers.com", path: "/jobs/job-1", originalUrl: "/jobs/job-1?ref=email" };
  assert.equal(legacyRedirectTarget(req, { PUBLIC_APP_URL: LAUNCH_ORIGIN }), null);
});

test("a flagged redirect keeps the path and query and skips signed webhooks", () => {
  const env = { ENABLE_LEGACY_DOMAIN_REDIRECT: "true", PUBLIC_APP_URL: LAUNCH_ORIGIN };
  const job = { hostname: "www.rookcareers.com", path: "/jobs/job-1", originalUrl: "/jobs/job-1?utm_source=digest" };
  assert.equal(legacyRedirectTarget(job, env), "https://healthrepcareers.com/jobs/job-1?utm_source=digest");
  const hook = { hostname: "rookcareers.com", path: "/api/stripe/webhook", originalUrl: "/api/stripe/webhook" };
  assert.equal(legacyRedirectTarget(hook, env), null);
  const email = { hostname: "rookcareers.com", path: "/api/acquisition/email-webhook", originalUrl: "/api/acquisition/email-webhook" };
  assert.equal(legacyRedirectTarget(email, env), null);
});

test("redirect does not loop when the public URL is still the old domain", () => {
  const env = { ENABLE_LEGACY_DOMAIN_REDIRECT: "true", PUBLIC_APP_URL: "https://rookcareers.com" };
  const req = { hostname: "rookcareers.com", path: "/", originalUrl: "/" };
  assert.equal(legacyRedirectTarget(req, env), null);
});
