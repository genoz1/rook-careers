const path=require('path'),fs=require('fs');
const {FULL_NAME,SHORT_NAME,publicOrigin}=require('./brand');
const PUBLIC_PATHS=new Set(['/', '/index.html','/rook-browse.html','/rook-about.html','/rook-pricing.html','/rook-employers.html','/rook-companies.html','/rook-privacy.html','/rook-terms.html','/rook-cookies.html']);
const TRACKING=/^(utm_[a-z_]+|gclid|gbraid|wbraid|fbclid|ref|referral)$/;
function headers(req,res,next) {
  if(/^\/rook-[a-z0-9-]+\.html$/.test(req.path)&&!PUBLIC_PATHS.has(req.path))res.set('X-Robots-Tag','noindex, follow');
  if(req.path.startsWith('/api/')) res.set('X-Robots-Tag','noindex');
  if(PUBLIC_PATHS.has(req.path)&&Object.keys(req.query).some(k=>!TRACKING.test(k))) res.set('X-Robots-Tag','noindex, follow');
  next();
}
function staticHeaders(res,filePath) {
  if(filePath.endsWith('.html')&&!PUBLIC_PATHS.has('/'+path.basename(filePath)))res.setHeader('X-Robots-Tag','noindex, follow');
}
// Add public metadata without duplicating or rewriting large static templates.
// Only a fixed allowlist can reach the filesystem; there is no user-derived path.
const rendered=new Map();
function pages(req,res,next) {
  if(!['GET','HEAD'].includes(req.method)||!PUBLIC_PATHS.has(req.path))return next();
  const file=req.path==='/'?'index.html':req.path.slice(1);
  try {
    const origin=publicOrigin();
    const cacheKey=origin+'|'+file;
    if(!rendered.has(cacheKey)) {
      let html=fs.readFileSync(path.join(__dirname,'../public',file),'utf8');
      const canonical=origin+'/'+(file==='index.html'?'':file);
      if(!html.includes('rel="canonical"'))html=html.replace('</title>','</title>\n<link rel="canonical" href="'+canonical+'">');
      if(file==='index.html'&&!html.includes('property="og:title"')){
        const titleMatch=html.match(/<title>([^<]*)<\/title>/);
        const title=titleMatch?titleMatch[1]:FULL_NAME;
        const descriptionMatch=html.match(/<meta name="description" content="([^"]*)">/);
        const description=descriptionMatch?descriptionMatch[1]:SHORT_NAME;
        html=html.replace('</title>','</title>\n<meta property="og:type" content="website">\n<meta property="og:site_name" content="'+FULL_NAME+'">\n<meta property="og:title" content="'+title+'">\n<meta property="og:description" content="'+description+'">\n<meta property="og:url" content="'+canonical+'">\n<meta property="og:image" content="'+origin+'/assets/health-rep-careers-logo.png">\n<meta name="twitter:card" content="summary_large_image">');
      }
      if(file==='index.html'&&!html.includes('"@type":"WebSite"')&&!html.includes('"@type": "WebSite"')){
        const schema=JSON.stringify({
          '@context':'https://schema.org',
          '@type':'WebSite',
          name:FULL_NAME,
          alternateName:SHORT_NAME,
          url:origin+'/',
        }).replace(/</g,'\\u003c');
        html=html.replace('</head>','<script type="application/ld+json">'+schema+'</script>\n</head>');
      }
      if(file==='index.html') {
        const anchor='<li><a href="/jobs/category/veterinary-sales-jobs">Veterinary Sales Jobs</a></li>';
        const links=[['medical-device-sales-jobs','Medical Device Sales Jobs'],['diagnostics-sales-jobs','Diagnostics &amp; Laboratory Sales Jobs'],['capital-equipment-sales-jobs','Capital Equipment Sales Jobs']];
        html=html.replace(anchor,anchor+links.map(([slug,label])=>'<li><a href="/jobs/category/'+slug+'">'+label+'</a></li>').join(''));
      }
      rendered.set(cacheKey,html);
    }
    res.set('Cache-Control','no-cache, no-store, must-revalidate').set('Pragma','no-cache').type('html').send(rendered.get(cacheKey));
  }catch(error){next(error);}
}
module.exports={headers,staticHeaders,pages,PUBLIC_PATHS};
