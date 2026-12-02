require("dotenv").config();
const express = require("express");
const path = require("path");

const app = express();
app.set('trust proxy',1);
app.use(require("./backend/legacyDomainRedirect"));
const publicSeo = require("./backend/publicSeo");
app.use(publicSeo.headers);
app.use(require('./backend/socialShortLinks').createRouter());
app.get("/index.html", (req,res) => res.redirect(301,"/" + (req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "")));
const PORT = process.env.PORT || 8080;

// Safety net: on Node 18+, an unhandled promise rejection ANYWHERE in the
// app crashes the entire process by default — not just the one request
// that caused it. That's what took the server down when a single
// unprotected Supabase call failed in the /apply route (see jobs.js).
// That specific spot is now fixed, but this catch-all means the same
// class of mistake anywhere else in the codebase logs an error instead
// of killing the whole site for every candidate/recruiter using it at
// that moment.
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled promise rejection (server stayed up):", reason);
});

// Additive acquisition sidecar: absent master flag means no clients, routes or workers.
const acquisitionRuntime = require('./backend/organicAcquisition/startup').startSafely();
if (acquisitionRuntime) { app.use(acquisitionRuntime.webhooks); app.use(acquisitionRuntime.emailWebhooks); }

// Stripe webhooks need the RAW body to verify the signature, so this
// route is wired BEFORE express.json() and given raw() explicitly.
const stripeRoutes = require("./backend/routes/stripe");
app.use(
  "/api/stripe/webhook",
  express.raw({ type: "application/json" })
);
// All other Stripe routes need normal JSON parsing
app.use(express.json());
if (acquisitionRuntime) app.use(acquisitionRuntime.router);
app.use("/api", stripeRoutes);
app.use("/api/v7", require("./backend/routes/onboardingV7"));
app.use("/api/v8", require("./backend/routes/onboardingV8"));
app.use("/api", require("./backend/routes/digest"));
// V9's retired API could still activate a free trial when called directly,
// even though its HTML entry points now redirect. Retire the API as well so
// an old client cannot bypass the current paid-membership funnel.
app.use("/api/v9", (req,res) => res.status(410).json({error:'This offer is retired. Use the current ROOK membership flow.'}));

app.use("/api", require("./backend/routes/profile"));
app.use("/api", require("./backend/routes/jobs"));
app.use("/api", require("./backend/routes/admin"));
app.use("/api", require("./backend/routes/applications"));
app.use("/api", require("./backend/routes/applicationPackage"));
app.use("/api", require("./backend/routes/careerIntelligence"));
app.use("/api", require("./backend/routes/geocode"));
app.use("/api", require("./backend/routes/recruiterPostings"));
app.use("/api", require("./backend/routes/automation"));
app.use("/api", require("./backend/admanager/conversions"));

// Industry News is entirely opt-in. With the master flag absent (the default),
// no routes, database clients, polling, generation, publishing, or distribution
// behavior is introduced.
const industryNewsFlags = require('./backend/industryNews/config').getFlags(process.env);
let industryNewsWorker = null;
if (industryNewsFlags.industryNews) {
  const { SupabaseNewsStore } = require('./backend/industryNews/store');
  const newsStore = new SupabaseNewsStore(require('./backend/resources/store').db());
  app.use(require('./backend/industryNews/routes').createRouter({ store: newsStore }));
  app.use(require('./backend/industryNews/adminRoutes').createAdminRouter({ store: newsStore }));
  industryNewsWorker = require('./backend/industryNews/worker');
}

// Keep legacy ad URLs and links opened under /medical-sales/ on real pages.
// Preserve the original query string verbatim for Google Ads attribution.
app.get("/medical-sales/free-trial", (req, res) => {
  const queryStart = req.originalUrl.indexOf("?");
  const query = queryStart === -1 ? "" : req.originalUrl.slice(queryStart);
  res.set("Cache-Control", "no-store");
  return res.redirect(302, "/rook-onboarding-v8.html" + query);
});
app.get("/medical-sales/:page", (req, res, next) => {
  const page = req.params.page;
  if (!/^rook-[a-z0-9-]+\.html$/.test(page) ||
      !require("fs").existsSync(path.join(__dirname, "public", page))) return next();
  const queryStart = req.originalUrl.indexOf("?");
  const query = queryStart === -1 ? "" : req.originalUrl.slice(queryStart);
  res.set("Cache-Control", "no-store");
  if (/^rook-onboarding(?:-v[2-7])?\.html$/.test(page) &&
      !(page === "rook-onboarding-v2.html" && (req.query.ob === "resume_upload" || req.query.edit === "preferences"))) {
    return res.redirect(302, "/rook-onboarding-v8.html" + query);
  }
  return res.redirect(302, "/" + page + query);
});

// Server-rendered public pages (real per-job SEO meta tags + sitemap) —
// registered before the static file server and the SPA catch-all below,
// since /jobs/:id and /sitemap.xml aren't real files in /public.
app.use(require("./backend/resources/routes").createRouter());
app.get('/medreps-alternative', (req,res) => {
  res.set('Cache-Control','no-cache, no-store, must-revalidate');
  res.sendFile(path.join(__dirname,'public','medreps-alternative.html'));
});
app.get('/meta/v9', (req,res) => {
  res.set('Cache-Control','no-cache, no-store, must-revalidate');
  res.set('X-Robots-Tag','noindex, follow');
  const queryStart=req.originalUrl.indexOf('?');
  const query=queryStart===-1?'':req.originalUrl.slice(queryStart);
  res.redirect(302,'/rook-onboarding-v8.html'+query);
});
app.get('/rook-onboarding-v8.html',(req,res)=>{
  res.set('Cache-Control','no-cache, no-store, must-revalidate');
  res.sendFile(path.join(__dirname,'public','rook-acquisition.html'));
});
app.get('/rook-checkout-v8.html',(req,res)=>{
  res.set('Cache-Control','no-cache, no-store, must-revalidate');
  res.sendFile(path.join(__dirname,'public','rook-checkout-current.html'));
});
app.get('/rook-pricing.html',(req,res)=>{
  res.set('Cache-Control','no-cache, no-store, must-revalidate');
  res.sendFile(path.join(__dirname,'public','rook-pricing-current.html'));
});
app.get('/rook-keep-access.html',(req,res)=>{
  const query=req.originalUrl.includes('?')?req.originalUrl.slice(req.originalUrl.indexOf('?')):'';
  res.set('Cache-Control','no-store');
  return res.redirect(302,'/rook-checkout-v8.html'+query);
});
app.use("/", require("./backend/routes/publicPages"));

// Static frontend (the UI prototype pages).
// HTML files must revalidate on every request — no stale cached
// layouts served after a deployment. JS/CSS/images can be cached
// safely since they're content-addressed by filename.
// All legacy onboarding entry URLs go directly to V8. Keep the original
// query string for ad attribution and avoid a cached permanent redirect.
app.get(["/rook-onboarding.html", ...[2, 3, 4, 5, 6, 7].map(v => `/rook-onboarding-v${v}.html`)], (req, res) => {
  const queryStart = req.originalUrl.indexOf("?");
  const query = queryStart === -1 ? "" : req.originalUrl.slice(queryStart);
  res.set("Cache-Control", "no-store");
  if (req.path === "/rook-onboarding-v2.html" && (req.query.ob === "resume_upload" || req.query.edit === "preferences")) {
    const params = new URLSearchParams(query.slice(1));
    params.set("rook_v8", "1");
    const destination = req.query.ob === "resume_upload" ? "/rook-resume.html" : "/rook-settings.html";
    return res.redirect(302, destination + "?" + params.toString());
  }
  return res.redirect(302, "/rook-onboarding-v8.html" + query);
});

app.get(['/rook-onboarding-v9.html','/rook-onboarding-v9-signup.html','/rook-checkout-v9.html'],(req,res)=>{
  const query=req.originalUrl.includes('?')?req.originalUrl.slice(req.originalUrl.indexOf('?')):'';
  const destination=req.path.includes('signup')?'/rook-onboarding-v8-signup.html':req.path.includes('checkout')?'/rook-checkout-v8.html':'/rook-onboarding-v8.html';
  res.set('Cache-Control','no-store');
  return res.redirect(302,destination+query);
});

// Retire the legacy card-first acquisition endpoints. Existing members use
// member pages; prospective users preserve attribution and enter the current
// verified-email, no-card V8 flow instead.
app.get(["/rook-checkout.html", "/rook-checkout-v7.html", "/rook-onboarding-v6-signup.html", "/rook-onboarding-v7-signup.html"], (req, res) => {
  const queryStart = req.originalUrl.indexOf("?");
  const query = queryStart === -1 ? "" : req.originalUrl.slice(queryStart);
  res.set("Cache-Control", "no-store");
  return res.redirect(302, "/rook-onboarding-v8.html" + query);
});

// Serve rook-config.js dynamically so STRIPE_PUBLISHABLE_KEY is injected
// from env without being hardcoded in the static file.
app.get("/rook-config.js", (req, res) => {
  res.type("application/javascript");
  res.send(`window.ROOK_CONFIG = {
  SUPABASE_URL: ${JSON.stringify(process.env.SUPABASE_URL || "")},
  SUPABASE_ANON_KEY: ${JSON.stringify(process.env.SUPABASE_ANON_KEY || "")},
  API_BASE: "/api",
  STRIPE_PUBLISHABLE_KEY: ${JSON.stringify(process.env.STRIPE_PUBLISHABLE_KEY || "")},
};`);
});

app.use(publicSeo.pages);
app.use(express.static(path.join(__dirname, "public"), {
  setHeaders(res, filePath) {
    publicSeo.staticHeaders(res,filePath);
    if (filePath.endsWith(".html")) {
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.setHeader("Pragma", "no-cache");
    }
  },
}));

app.get("*", (req, res) => {
  res.status(404).set("X-Robots-Tag","noindex").send('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page Not Found | Health Rep Careers</title></head><body><main><h1>Page not found</h1><p>This address is not available.</p><a href="/">Health Rep Careers home</a> · <a href="/jobs">Browse job previews</a></main></body></html>');
});

app.listen(PORT, () => {
  console.log(`ROOK server running on port ${PORT}`);
  if (acquisitionRuntime) acquisitionRuntime.start();
  require('./backend/ingestionWatchdog').startIngestionWatchdog();
  require('./backend/resources/worker').start();
  if (industryNewsWorker) industryNewsWorker.start({ store: new (require('./backend/industryNews/store').SupabaseNewsStore)(require('./backend/resources/store').db()) });
  // Pre-warm the active-jobs cache 5 s after boot so the first onboarding
  // preview request hits the cache instead of waiting 40+ s for a cold fetch.
  const { fetchActiveJobs } = require("./backend/scoring/precompute");
  const { createClient } = require("@supabase/supabase-js");
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const supabaseAdmin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    // An acquisition deployment must never mutate protected job records on boot.
    require('./backend/bootMaintenance').runCoordinateRepair(supabaseAdmin)
      .then(result => console.log('[location-repair]', JSON.stringify(result)))
      .catch(err => console.error('[location-repair] failed:', err.message));
    setTimeout(() => {
      fetchActiveJobs(supabaseAdmin)
        .then(jobs => console.log(`[boot] active-jobs cache warmed: ${jobs.length} jobs`))
        .catch(err => console.warn(`[boot] cache warm failed: ${err.message}`));
    }, 5000);
  }
  // Warm SEO inventory + sitemap immediately so category/sitemap cold hits
  // are not the first request after a deploy (shared bottleneck: inventory IO).
  setImmediate(() => {
    const publicPages = require("./backend/routes/publicPages");
    if (typeof publicPages.warmPublicCaches === "function") {
      publicPages.warmPublicCaches()
        .then(() => console.log("[boot] public SEO/sitemap caches warmed"))
        .catch(err => console.warn(`[boot] public cache warm failed: ${err.message}`));
    }
  });
});
