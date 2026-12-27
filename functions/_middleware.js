import { hasSurveyAccess, hasSurveyInvite, issueSurveyToken, SURVEY_COOKIE, SURVEY_MAX_AGE } from '../server/survey-access.js';
const gate = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#00666B"><title>Private survey | Rimari</title><link rel="icon" href="/icons/rimari-32.png?v=5"><link rel="apple-touch-icon" href="/apple-touch-icon.png?v=5"><style>*{box-sizing:border-box}body{margin:0;min-height:100svh;padding:32px 20px;display:grid;place-items:center;background:#0b1718;color:#fff0d9;font:16px -apple-system,BlinkMacSystemFont,sans-serif}.access{width:100%;max-width:380px;padding:32px 24px;border:1px solid #e5b77f44;border-radius:28px;background:#12282a;text-align:center}img{width:64px;height:64px;border-radius:16px}h1{font-size:28px;letter-spacing:-.04em;margin:20px 0 10px}p{color:#c6ceca;line-height:1.5}label{display:block;text-align:left;margin:24px 0 8px}input{width:100%;padding:14px;border-radius:12px;border:1px solid #e5b77f55;background:#0b1718;color:#fff;font:inherit}button{width:100%;margin-top:14px;padding:14px;border:0;border-radius:12px;background:#e5b77f;color:#171718;font:600 16px -apple-system,BlinkMacSystemFont,sans-serif;cursor:pointer}button:disabled{opacity:.6}input:focus-visible,button:focus-visible{outline:3px solid #38c5b5;outline-offset:3px}#error{font-size:14px;margin-bottom:0}</style><script src="/survey-access.js" defer></script></head><body><main class="access"><img src="/icons/rimari-180.png?v=5" alt="Rimari"><h1>This survey is private.</h1><p>Enter the access password to continue.</p><form id="surveyAccess"><label for="surveyPassword">Survey password</label><input id="surveyPassword" name="password" type="password" autocomplete="current-password" autocapitalize="none" spellcheck="false" required maxlength="512"><button type="submit">Unlock Survey</button><p id="error" role="alert"></p></form></main></body></html>`;
export async function onRequest(context) {
  const { request,env }=context;
  const pageURL=new URL(request.url),repHost='rimarirep.proofandmarket.com';
  if(['GET','HEAD'].includes(request.method)) {
    if(env.REP_DOMAIN_ENABLED==='1' && pageURL.hostname==='rimaritequila.proofandmarket.com' && /^\/(admin|sales|rep)(?:\/|$)/.test(pageURL.pathname)) {
      pageURL.hostname=repHost;if(/^\/rep(?:\/|$)/.test(pageURL.pathname))pageURL.pathname='/';
      return new Response(null,{status:302,headers:{Location:pageURL.href,'Cache-Control':'no-store'}});
    }
    if(pageURL.hostname===repHost && /^\/rep\/?$/.test(pageURL.pathname)) {pageURL.pathname='/';return new Response(null,{status:302,headers:{Location:pageURL.href,'Cache-Control':'no-store'}});}
    if(pageURL.hostname===repHost && pageURL.pathname==='/') {
      const assetURL=new URL('/rep/',request.url);const response=await env.ASSETS.fetch(new Request(assetURL,request));const result=new Response(response.body,response);result.headers.set('Cache-Control','no-store');return result;
    }
  }
  if (pageURL.pathname.startsWith('/api/rep-account/'))return context.next();
  if (!env.SURVEY_PASSWORD) return context.next();
  const path=new URL(request.url).pathname;
  // Dashboard authentication is independent. Gate assets contain no survey data.
  if (/^\/api\/email\/unsubscribe\/?$/.test(path) || /^\/sales(?:\/|$)/.test(path) || /^\/api\/staff\//.test(path) || /^\/rep(?:\/|$)/.test(path) || path==='/api/rep/event' || /^\/admin(?:\/|$)/.test(path) || /^\/api\/(admin|survey)\//.test(path) || path==='/survey-access.js' || /^\/(assets|fonts|icons|images)\//.test(path) || ['/favicon.ico','/apple-touch-icon.png','/site.webmanifest','/admin.webmanifest','/rep.webmanifest','/sales.webmanifest'].includes(path)) return context.next();
  try {
    const url=new URL(request.url);
    if(path==='/' && ['GET','HEAD'].includes(request.method) && await hasSurveyInvite(url,env)) {
      url.searchParams.delete('invite');
      return new Response(null,{status:303,headers:{
        'Location':url.pathname+url.search,
        'Set-Cookie':`${SURVEY_COOKIE}=${await issueSurveyToken(env)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SURVEY_MAX_AGE}`,
        'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'
      }});
    }
    if (await hasSurveyAccess(request,env)) {
      const response=await context.next();
      const secured=new Response(response.body,response);
      secured.headers.set('Cache-Control','private, no-store');
      secured.headers.append('Vary','Cookie');
      return secured;
    }
  } catch { return new Response('Survey temporarily unavailable',{status:503,headers:{'Cache-Control':'no-store'}}); }
  if (path.startsWith('/api/')) return new Response(JSON.stringify({error:'Survey password required'}),{status:401,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Cookie'}});
  return new Response(request.method==='HEAD'?null:gate,{status:401,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"}});
}
