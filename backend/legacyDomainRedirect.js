const { legacyRedirectTarget } = require("./brand");

function legacyDomainRedirect(req, res, next) {
  const target = legacyRedirectTarget(req);
  if (!target) return next();
  res.set("Cache-Control", "no-store");
  return res.redirect(301, target);
}

module.exports = legacyDomainRedirect;
