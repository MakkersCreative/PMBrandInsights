import {handleManagedSales,ownerOf,ownershipFields,ownershipJoins,ownerExpr,changeSaleDate} from '../../server/rep-ownership.js';
import {saleDateError} from '../../server/sale-date.js';
import {getRepSession,assignedEventIds,requireAssignment,handleRepAccess,handleRepManagement,clearRepSession,repAudit,invalidateReview} from '../../server/rep-accounts.js';
import {readDrinkPrices,saveDrinkPrices} from "../../server/drink-prices.js";
import {manageReport} from "../../server/report-management.js";
import {handleCommunications,handleUnsubscribe,registerEmailPreference} from '../../server/email.js';
import { SURVEY_COOKIE, SURVEY_MAX_AGE, issueSurveyToken, hasSurveyAccess, issueSurveyInvite } from '../../server/survey-access.js';
const BRAND = "rimari";
const BASE = "https://rimaritequila.proofandmarket.com";
const COOKIE = "rimari_admin_session";
const encoder = new TextEncoder();
const allowedAnswers = {
 first_time_rimari:["First time tonight", "I've tried it before", "I already own a bottle"],
 purchase_intent:["Definitely","Probably","Not sure yet","Probably not"],
  favorite_cocktail: [
    "Margarita",
    "Paloma",
    "Ranch Water",
    "Tequila Sunrise",
    "Tequila Soda",
    "Old Fashioned",
    "Neat or sipping",
    "Other",
  ],
  favorite_expression: [
    "Blanco",
    "Reposado",
    "Añejo",
    "Extra Añejo",
    "Cristalino",
  ],
  rimari_favorite: ["Rimari Blanco", "Rimari Reposado", "Both equally"],
  typical_price: [
    "Under $30",
    "$30 to $49",
    "$50 to $79",
    "$80 to $119",
    "$120 or more",
  ],
  favorite_place: [
    "Social events",
    "Dinner tastings",
    "In-store tastings",
    "Cocktail-focused restaurants & bars",
  ],
};
const clickKeys = [
  "kenny18_site",
  "directions",
  "copy_address",
  "rimari_shop",
  "dram_bundle",
  "frootbat",
  "instagram",
  "facebook",
  "website",
];
// Accept complete legacy five-answer clients as well as the new seven-answer flow.
function completeAnswers(a){const legacy=['favorite_cocktail','favorite_expression','rimari_favorite','typical_price','favorite_place'];return legacy.every(k=>a[k])&&((!a.first_time_rimari&&!a.purchase_intent)||(a.first_time_rimari&&a.purchase_intent));}
function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}
function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
      ...extra,
    },
  });
}
function str(v, max = 120, required = false) {
  if (v === undefined && !required) return undefined;
  if (typeof v !== "string") fail(400, "Expected text");
  const t = v.trim();
  if (t.length > max || (required && !t)) fail(400, "Invalid text length");
  return t;
}
function id(v) {
  const t = str(v, 80, true);
  if (!/^[a-zA-Z0-9_]+$/.test(t)) fail(400, "Invalid identifier");
  return t;
}
function object(v) {
  if (!v || typeof v !== "object" || Array.isArray(v))
    fail(400, "Expected object");
  return v;
}
async function input(request) {
  if (!request.headers.get("Content-Type")?.startsWith("application/json"))
    fail(415, "JSON required");
  if (Number(request.headers.get("Content-Length")) > 16384)
    fail(413, "Request too large");
  const reader = request.body?.getReader();
  if (!reader) fail(400, "Body required");
  let chunks = [],
    length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > 16384) {
      await reader.cancel();
      fail(413, "Request too large");
    }
    chunks.push(value);
  }
  const all = new Uint8Array(length);
  let offset = 0;
  for (const c of chunks) {
    all.set(c, offset);
    offset += c.length;
  }
  try {
    return object(JSON.parse(new TextDecoder().decode(all)));
  } catch (e) {
    if (e.status) throw e;
    fail(400, "Invalid JSON");
  }
}
const hex = (b) =>
  Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join(
    "",
  );
async function hash(v) {
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(v)));
}
async function equal(a, b) {
  const x = new Uint8Array(
    await crypto.subtle.digest("SHA-256", encoder.encode(a)),
  );
  const y = new Uint8Array(
    await crypto.subtle.digest("SHA-256", encoder.encode(b)),
  );
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
async function sign(env, value) {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32)
    fail(503, "Session secret is not configured");
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(env.SESSION_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
}
async function legacyAdmin(request, env) {
  const token = request.headers
    .get("Cookie")
    ?.split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(COOKIE + "="))
    ?.slice(COOKIE.length + 1);
  if (!token || token.length > 300) return false;
  const [payload, sig] = token.split(".");
  if (!/^\d+:\d+:admin:[a-f0-9]+$/.test(payload || "") || !sig) return false;
  const [expiryText, issuedText, role] = payload.split(":");
  const expiry = Number(expiryText), issued = Number(issuedText);
  const password = env.ADMIN_PASSWORD;
  if (!password || expiry < Date.now() || issued > Date.now() + 60000 || expiry - issued > 30 * 86400000 || expiry <= issued) return false;
  return await equal(sig, await sign(env, BRAND + ":brand-admin:v2:" + payload + ":" + await hash(password))) ? role : false;
}
async function admin(request,env){return await legacyAdmin(request,env);}
async function limit(request, env, bucket, max, increment = true) {
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  const window = Math.floor(Date.now() / 3600000);
  const key = await hash(ip + ":" + bucket + ":" + window);
  let count;
  if (increment) {
    const result = await env.DB.prepare(
      "INSERT INTO rate_limits(brand_id,key,count,expires_at) VALUES(?,?,1,?) ON CONFLICT(brand_id,key) DO UPDATE SET count=count+1 RETURNING count",
    ).bind(BRAND, key, (window + 1) * 3600).first();
    count = result.count;
  } else {
    const result = await env.DB.prepare("SELECT count FROM rate_limits WHERE brand_id=? AND key=?").bind(BRAND,key).first();
    count = (result?.count || 0) + 1;
  }
  if (count > max) throw Object.assign(new Error("Too many requests. Try again later."), { status: 429, retryAfter: Math.max(1, Math.ceil((window + 1) * 3600 - Date.now() / 1000)) });
}
async function publicEvent(e,env) {
  return e
    ? { id: e.id, name: e.name, date: e.date, venue: e.venue, url: e.url, survey_invite: await issueSurveyInvite(env,e.id) }
    : null;
}
async function current(env) {
  return env.DB.prepare(
    "SELECT e.* FROM events e JOIN app_config c ON c.brand_id=e.brand_id AND c.value=e.id WHERE c.brand_id=? AND c.key='current_event'",
  )
    .bind(BRAND)
    .first();
}
function contact(b, create = false) {
  const result = {};
  for (const k of ["name", "email", "phone", "venue", "other"]) {
    if (b[k] !== undefined || (create && ["name", "email"].includes(k)))
      result[k] = str(
        b[k],
        k === "other" ? 500 : k === "email" ? 254 : k === "phone" ? 40 : 120,
        create && ["name", "email"].includes(k),
      );
  }
  if (
    result.email !== undefined &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(result.email)
  )
    fail(400, "Invalid email");
  if (result.name !== undefined && !result.name) fail(400, "Name required");
  if (
    result.phone &&
    (!/^[+\d\s().-]+$/.test(result.phone) ||
      result.phone.replace(/\D/g, "").length < 7 ||
      result.phone.replace(/\D/g, "").length > 15)
  )
    fail(400, "Invalid phone");
  return result;
}
function maps(b) {
  const result = {};
  if (b.answers !== undefined) {
    object(b.answers);
    result.answers = {};
    for (const [k, v] of Object.entries(b.answers)) {
      if (!allowedAnswers[k]?.includes(v)) fail(400, "Invalid answer");
      result.answers[k] = v;
    }
  }
  if (b.clicks !== undefined) {
    object(b.clicks);
    result.clicks = {};
    for (const [k, v] of Object.entries(b.clicks)) {
      if (!clickKeys.includes(k) || !Number.isInteger(v) || v < 0 || v > 10000)
        fail(400, "Invalid click count");
      result.clicks[k] = v;
    }
  }
  if (b.completed !== undefined && typeof b.completed !== "boolean")
    fail(400, "Invalid completion");
  return result;
}
function row(r) {
  return {
    rid: r.rid,
    name: r.name,
    email: r.email,
    phone: r.phone,
    venue: r.venue,
    event: r.event_id,
    eventName: r.event_name || "",
    eventDate: r.event_date || "",
    eventVenue: r.event_venue || "",
    answers: JSON.parse(r.answers),
    other: r.other,
    clicks: JSON.parse(r.clicks),
    completed: !!r.completed,
    startedAt: r.started_at,
    completedAt: r.finished_at,
    step: r.completed ? (Object.keys(JSON.parse(r.answers)).length + 1) : Object.keys(JSON.parse(r.answers)).length + 1,
  };
}
export async function onRequest({ request, env, waitUntil }) {
  try {
    const url = new URL(request.url),method = request.method;
    let path = url.pathname.replace(/\/$/, "");
    const repSite=path.startsWith("/api/rep/");
    if (!env.DB) fail(503, "Database not configured");
    if (!["GET", "HEAD"].includes(method)) {
      const origin = request.headers.get("Origin");
      if (origin && origin !== url.origin) fail(403, "Origin not allowed");
      if (request.headers.get("Sec-Fetch-Site") === "cross-site")
        fail(403, "Origin not allowed");
    }
    if (path === "/api/email/unsubscribe" && ["GET","POST"].includes(method)) return await handleUnsubscribe(request,env,url);
    if(path.startsWith('/api/rep-account/'))return await handleRepAccess(request,env,url,{input,limit,publicEvent});
    if (path === "/api/survey/session" && method === "GET") {
      if (!(await hasSurveyAccess(request,env))) fail(401,"Survey password required");
      return json({unlocked:true,protected:!!env.SURVEY_PASSWORD});
    }
    if (path === "/api/survey/login" && method === "POST") {
      if (!env.SURVEY_PASSWORD) return json({ok:true});
      await limit(request,env,"survey-login-failed",10,false);
      const b=await input(request), password=str(b.password,512,true);
      if (!(await equal(password,env.SURVEY_PASSWORD))) {
        await limit(request,env,"survey-login-failed",10);
        fail(401,"Invalid survey password");
      }
      return json({ok:true},200,{"Set-Cookie":`${SURVEY_COOKIE}=${await issueSurveyToken(env)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SURVEY_MAX_AGE}`});
    }
    // Rep handoff exposes only the public event identity, never results or contacts.
    if (path === "/api/rep/event" && method === "GET") {
      const eventId=url.searchParams.get("e");
      const rep=await getRepSession(request,env);if(!rep)fail(401,'Sign in with your rep account.');
      let selected=eventId||(await assignedEventIds(env,rep))[0];if(!selected)fail(404,'Your brand has not assigned an event yet.');await requireAssignment(env,rep,id(selected));
      const event=selected ? await env.DB.prepare("SELECT * FROM events WHERE brand_id=? AND id=?").bind(BRAND,id(selected)).first() : await current(env);
      if(!event) fail(404,"Event not found");
      return json(await publicEvent(event,env));
    }
    if(path.startsWith('/api/staff/'))fail(403,'Shared sales links have ended. Open Rep Home and sign in.');
    if(path.startsWith('/api/rep/staff/'))return await staffSales(request,env,url,path.replace('/api/rep/staff/','/api/staff/'),method,'rep');
    if(path.startsWith('/api/admin/staff/'))return await staffSales(request,env,url,path.replace('/api/admin/staff/','/api/staff/'),method,'admin');
    if(path.startsWith('/api/rep/managed-sales'))return await handleManagedSales(request,env,url,{input,rep:await getRepSession(request,env)});
    if(repSite){
      if(!await getRepSession(request,env))fail(401,'Sign in with your rep account.');
      const allowed={GET:['session','events','config','responses','contacts','stock-requests','sales'],POST:['logout','sales/access'],PATCH:['sales/date'],PUT:['sales/prices','sales/drink-prices']};
      if(!(allowed[method]||[]).includes(path.slice('/api/rep/'.length)))fail(403,'This action is available only to the brand admin.');
      path=path.replace('/api/rep/','/api/admin/');url.pathname=path;
    }
    // Defense in depth if this API is invoked without the Pages middleware.
    if (!path.startsWith('/api/admin/') && !(await hasSurveyAccess(request,env))) fail(401,"Survey password required");
    if (path === "/api/config" && method === "GET")
      return json(await publicEvent(await current(env),env));
    const match = path.match(/^\/api\/events\/([^/]+)$/);
    if (match && method === "GET") {
      const event = await env.DB.prepare(
        "SELECT * FROM events WHERE brand_id=? AND id=?",
      )
        .bind(BRAND, id(match[1]))
        .first();
      if (!event) fail(404, "Event not found");
      return json(await publicEvent(event,env));
    }
    if (path === "/api/admin/login" && method === "POST") {
      await limit(request, env, "login-failed", 10, false);
      const b = await input(request);
      const password = str(b.password, 512, true);
      if (!env.ADMIN_PASSWORD) fail(503, "Admin password not configured");
      const isAdmin = b.access !== "viewer" && await equal(password, env.ADMIN_PASSWORD);
      if (!isAdmin) {
        await limit(request, env, "login-failed", 10);
        fail(401, "Invalid password");
      }
      const role = "admin";
      const rolePassword = env.ADMIN_PASSWORD;
      const now = Date.now();
      const payload = `${now + 30 * 86400000}:${now}:${role}:${crypto.randomUUID().replaceAll("-", "")}`;
      const token =
        payload +
        "." +
        (await sign(
          env,
          BRAND + ":brand-admin:v2:" + payload + ":" + (await hash(rolePassword)),
        ));
      return json({ ok: true }, 200, {
        "Set-Cookie": `${COOKIE}=${token}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000`,
      });
    }
    if (path.startsWith("/api/admin/")) {
      const role = repSite?(await getRepSession(request,env)?"rep":false):await admin(request, env);
      if (!role) fail(401, "Sign in required");
      const rep=role==='rep'?await getRepSession(request,env):null;
      const scope=rep?await assignedEventIds(env,rep):null;
      if(rep&&url.searchParams.get('event'))await requireAssignment(env,rep,id(url.searchParams.get('event')));
      if (path === "/api/admin/session" && method === "GET")
        return json({ admin: role === "admin", role,...(rep?{rep:{id:rep.id,name:rep.name,email:rep.email,kind:rep.kind,verified:!!rep.verified_at}}:{}) });
      if (path === "/api/admin/logout" && method === "POST") {
        if(repSite)return clearRepSession(request,env,json({ok:true}));
        return json({ok:true},200,{'Set-Cookie':`${COOKIE}=; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=0`});
      }
      if(path==='/api/admin/event'&&method==='GET'){
        const selected=url.searchParams.get('e'),event=selected?await salesEvent(env,id(selected)):await current(env);return json(await publicEvent(event,env));
      }
      if(path.startsWith('/api/admin/rep-sales'))return await handleManagedSales(request,env,url,{input,admin:role==='admin'});
      if(path.startsWith('/api/admin/reps'))return await handleRepManagement(request,env,url,{role,input});
      if (path.startsWith("/api/admin/contacts") || path.startsWith("/api/admin/email")) {if(role!=="admin"&&(path.startsWith("/api/admin/email")||method!=="GET"))fail(403,"Admin access required");return await handleCommunications(request,env,url,path,scope);}
      if (path.startsWith("/api/admin/report/")) return await manageReport(request,env,url,role);
      if (path.startsWith("/api/admin/sales")) return await adminSales(request,env,url,path,method,role,rep);
      if (role !== "admin" && !["GET", "HEAD"].includes(method)) fail(403, "View-only access");
      if (path === "/api/admin/stock-requests" && method === "GET") {
        const event = url.searchParams.get("event");
        if (event) id(event);
        const result = await env.DB.prepare("SELECT id,event_id,category,business_name,city,created_at FROM stock_requests WHERE brand_id=?" + (event ? " AND event_id=?" : "") + (scope?" AND event_id IN ("+scope.map(()=>'?').join(',')+")":"") + " ORDER BY created_at DESC LIMIT 1000").bind(...(event ? [BRAND,event] : [BRAND]),...(scope||[])).all();
        return json(result.results);
      }
      if (path === "/api/admin/events" && method === "GET") {
        const r = await env.DB.prepare(
          "SELECT * FROM events WHERE brand_id=? ORDER BY created_at DESC LIMIT 1000",
        )
          .bind(BRAND)
          .all();
        return json(await Promise.all(r.results.filter(e=>scope?scope.includes(e.id):role==="admin"||(e.id!=="rimari_first"&&!e.id.startsWith("archive_")&&!/test/i.test(e.id+" "+e.name))).map(async e=>{const v=await publicEvent(e,env);if(e.id.startsWith("archive_"))v.name="Rimari Tequila Tasting (Archived "+new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(new Date(e.created_at)).replace(" at ",", ")+")";return v;})));
      }
      if (path === "/api/admin/events" && method === "POST") {
        const b = await input(request);
        const eventId = b.id
          ? id(b.id)
          : crypto.randomUUID().replaceAll("-", "");
        const name = str(b.name, 120, true),
          date = str(b.date ?? "", 10),
          venue = str(b.venue ?? "", 120);
        if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date))
          fail(400, "Invalid date");
        let link = str(b.url || BASE, 500, true);
        try {
          const u = new URL(link);
          if (u.protocol !== "https:" || u.username || u.password)
            fail(400, "HTTPS survey URL required");
        } catch {
          fail(400, "Invalid URL");
        }
        const now = new Date().toISOString();
        const owner = await env.DB.prepare(
          "SELECT brand_id FROM events WHERE id=?",
        )
          .bind(eventId)
          .first();
        if (owner && owner.brand_id !== BRAND)
          fail(409, "Event identifier unavailable");
        await env.DB.prepare(
          "INSERT INTO events(id,brand_id,name,date,venue,url,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,date=excluded.date,venue=excluded.venue,url=excluded.url,updated_at=excluded.updated_at WHERE events.brand_id=excluded.brand_id",
        )
          .bind(eventId, BRAND, name, date, venue, link, now, now)
          .run();
        return json({ id: eventId, name, date, venue, url: link }, 201);
      }
      if (path === "/api/admin/config" && method === "GET") return json(await publicEvent(scope?(scope[0]?await env.DB.prepare('SELECT * FROM events WHERE brand_id=? AND id=?').bind(BRAND,scope[0]).first():null):await current(env),env));
      if (path === "/api/admin/config" && method === "PUT") {
        const b = await input(request),
          eventId = id(b.current_event);
        const exists = await env.DB.prepare(
          "SELECT id FROM events WHERE brand_id=? AND id=?",
        )
          .bind(BRAND, eventId)
          .first();
        if (!exists) fail(404, "Event not found");
        await env.DB.prepare(
          "INSERT INTO app_config VALUES(?,'current_event',?) ON CONFLICT(brand_id,key) DO UPDATE SET value=excluded.value",
        )
          .bind(BRAND, eventId)
          .run();
        return json({ ok: true });
      }
      if (path === "/api/admin/responses" && method === "GET") {
        const event = url.searchParams.get("event"),
          cursor = url.searchParams.get("cursor") || "";
        if (event) id(event);
        if (cursor) id(cursor);
        const sql =
          "SELECT r.rid,r.name,r.email,r.phone,r.venue,r.event_id,r.answers,r.other,r.clicks,r.completed,r.started_at,r.finished_at,e.name AS event_name,e.date AS event_date,e.venue AS event_venue FROM responses r LEFT JOIN events e ON e.id=r.event_id AND e.brand_id=r.brand_id WHERE r.brand_id=? AND r.rid>?" +
          (event ? " AND r.event_id=?" : "") +
          (scope?" AND r.event_id IN ("+scope.map(()=>'?').join(',')+")":role!=="admin"?" AND r.event_id IN (SELECT id FROM events WHERE brand_id='rimari' AND id NOT LIKE 'archive_%' AND lower(id) NOT LIKE '%test%' AND lower(name) NOT LIKE '%test%')":"") + " ORDER BY r.rid LIMIT 501";
        const q = env.DB.prepare(sql);
        const r = await q
          .bind(...(event ? [BRAND, cursor, event] : [BRAND, cursor]),...(scope||[]))
          .all();
        const more = r.results.length > 500,
          rows = r.results.slice(0, 500);
        return json({
          rows: await Promise.all(rows.map(async r => {
            const value = row(r);
            if (role === "admin") return value;
            const { name, email, phone, venue, other, ...results } = value;
            return { ...results, email_key: email ? await sign(env, "email-count:" + BRAND + ":" + email.toLowerCase()) : "" };
          })),
          nextCursor: more ? rows.at(-1).rid : null,
        });
      }
      fail(404, "Not found");
    }
    if (path === "/api/stock-requests" && method === "POST") {
      await limit(request,env,"stock-request",60);
      const b=await input(request);
      if (b.website) fail(400,"Unable to submit");
      const category=str(b.category,30,true), business=str(b.business_name,120,true), city=str(b.city,80,true), event=id(b.event_id), key=id(b.submission_key);
      if (!["bar","restaurant","liquor_store"].includes(category)) fail(400,"Choose a business type");
      if (!(await env.DB.prepare("SELECT id FROM events WHERE brand_id=? AND id=?").bind(BRAND,event).first())) fail(404,"Event not found");
      const requestId=(await sign(env,"stock:"+BRAND+":"+key)).slice(0,32);
      await env.DB.prepare("INSERT OR IGNORE INTO stock_requests(id,brand_id,event_id,category,business_name,city,created_at) VALUES(?,?,?,?,?,?,?)").bind(requestId,BRAND,event,category,business,city,new Date().toISOString()).run();
      const saved=await env.DB.prepare("SELECT event_id,category,business_name,city FROM stock_requests WHERE brand_id=? AND id=?").bind(BRAND,requestId).first();
      if (!saved || saved.event_id!==event || saved.category!==category || saved.business_name!==business || saved.city!==city) fail(409,"Request already submitted with different details");
      return json({ok:true,id:requestId},201);
    }
    if (path === "/api/responses" && method === "POST") {
      await limit(request, env, "create", 60);
      const b = await input(request);
      if (b.website) fail(400, "Unable to submit");
      if(b.marketing_opt_in!==undefined && typeof b.marketing_opt_in!=="boolean")fail(400,"Invalid email preference");
      const fields = contact(b, true),
        m = maps(b),
        eventId = id(b.event_id);
      const event = await env.DB.prepare(
        "SELECT id FROM events WHERE brand_id=? AND id=?",
      )
        .bind(BRAND, eventId)
        .first();
      if (!event) fail(404, "Event not found");
      const key = id(
        b.submission_key || crypto.randomUUID().replaceAll("-", ""),
      );
      const rid = (await sign(env, "response:" + BRAND + ":" + key)).slice(
        0,
        32,
      );
      const token = await sign(env, "edit:" + BRAND + ":" + key);
      if (b.completed && !completeAnswers(m.answers || {}))
        fail(400, "All answers required");
      const now = new Date().toISOString();
      const inserted = await env.DB.prepare(
        "INSERT OR IGNORE INTO responses(rid,brand_id,event_id,edit_token,name,email,phone,venue,answers,other,clicks,completed,started_at,finished_at,user_agent,marketing_opt_in) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      )
        .bind(
          rid,
          BRAND,
          eventId,
          await hash(token),
          fields.name,
          fields.email,
          fields.phone || "",
          fields.venue || "",
          JSON.stringify(m.answers || {}),
          fields.other || "",
          JSON.stringify(m.clicks || {}),
          b.completed ? 1 : 0,
          now,
          b.completed ? now : null,
          (request.headers.get("User-Agent") || "").slice(0, 512),
          b.marketing_opt_in===true?1:0,
        )
        .run();
      const emailConsent=await env.DB.prepare('SELECT email,marketing_opt_in,started_at FROM responses WHERE brand_id=? AND rid=?').bind(BRAND,rid).first();
      if(emailConsent&&emailConsent.email.toLowerCase()===fields.email.toLowerCase())await registerEmailPreference(env,emailConsent.email,!!emailConsent.marketing_opt_in,emailConsent.started_at);
      waitUntil(
        env.DB.prepare(
          "DELETE FROM rate_limits WHERE rowid IN (SELECT rowid FROM rate_limits WHERE expires_at<? LIMIT 100)",
        )
          .bind(Math.floor(Date.now() / 1000))
          .run(),
      );
      return json(
        { rid, edit_token: token, existing: inserted.meta.changes === 0 },
        201,
      );
    }
    const responseMatch = path.match(/^\/api\/responses\/([^/]+)$/);
    if (responseMatch && method === "PATCH") {
      await limit(request, env, "patch", 600);
      const rid = id(responseMatch[1]),
        b = await input(request);
      const token = str(b.edit_token, 128, true);
      const old = await env.DB.prepare(
        "SELECT * FROM responses WHERE brand_id=? AND rid=?",
      )
        .bind(BRAND, rid)
        .first();
      if (!old || !(await equal(await hash(token), old.edit_token)))
        fail(403, "Invalid response credentials");
      const fields = contact(b),
        m = maps(b),
        answers = { ...JSON.parse(old.answers), ...m.answers };
      if (b.completed && !completeAnswers(answers))
        fail(400, "All answers required");
      const updates = [],
        values = [];
      for (const [k, v] of Object.entries(fields)) {
        updates.push(k + "=?");
        values.push(v);
      }
      if (m.answers) {
        updates.push("answers=json_patch(answers,?)");
        values.push(JSON.stringify(m.answers));
      }
      if (m.clicks && Object.keys(m.clicks).length) {
        let expr = "clicks";
        for (const [k, v] of Object.entries(m.clicks)) {
          expr =
            "json_set(" +
            expr +
            ",'$." +
            k +
            "',max(coalesce(json_extract(clicks,'$." +
            k +
            "'),0),?))";
          values.push(v);
        }
        updates.push("clicks=" + expr);
      }
      if (b.completed) {
        updates.push("completed=1", "finished_at=coalesce(finished_at,?)");
        values.push(new Date().toISOString());
      }
      if (updates.length)
        await env.DB.prepare(
          "UPDATE responses SET " +
            updates.join(",") +
            " WHERE brand_id=? AND rid=?",
        )
          .bind(...values, BRAND, rid)
          .run();
      return json({ ok: true });
    }
    fail(404, "Not found");
  } catch (e) {
    if (!e.status) console.error("API operation failed");
    return json(
      { error: e.status ? e.message : "Unable to process request" },
      e.status || 500,
      e.retryAfter ? { "Retry-After": String(e.retryAfter) } : {},
    );
  }
}

async function salesEvent(env,event) {
 const e=await env.DB.prepare("SELECT * FROM events WHERE brand_id=? AND id=?").bind(BRAND,id(event)).first();
 if(!e) fail(404,"Event not found"); return e;
}
async function accessVersion(env,event) {
 await env.DB.prepare("INSERT OR IGNORE INTO sales_access(brand_id,event_id) VALUES(?,?)").bind(BRAND,event).run();
 return (await env.DB.prepare("SELECT version FROM sales_access WHERE brand_id=? AND event_id=?").bind(BRAND,event).first()).version;
}
async function bottlePrices(env,event) {
 const prices=await env.DB.prepare("SELECT blanco,reposado FROM sales_prices WHERE brand_id=? AND event_id=?").bind(BRAND,event).first();
 return prices||{blanco:null,reposado:null};
}
async function saveBottlePrices(request,env,event) {
 const b=await input(request);
 if(Object.keys(b).some(k=>!["blanco","reposado"].includes(k)))fail(400,"Only bottle prices can be set");
 const values=["blanco","reposado"].map(k=>{const v=b[k];if(v!==null&&(!Number.isInteger(v)||v<0||v>1000000))fail(400,"Invalid bottle price");return v;});
 await env.DB.prepare("INSERT INTO sales_prices(brand_id,event_id,blanco,reposado) VALUES(?,?,?,?) ON CONFLICT(brand_id,event_id) DO UPDATE SET blanco=excluded.blanco,reposado=excluded.reposado").bind(BRAND,event,...values).run();
 return json({ok:true});
}
async function adminSales(request,env,url,path,method,role,rep=null) {
 const event=id(url.searchParams.get("event")),e=await salesEvent(env,event);
 if(path==="/api/admin/sales/access" && method==="POST") {
  const b=await input(request);
  if(b.reset && role!=="admin")fail(403,"Admin access required");
  if(b.reset) await env.DB.prepare("UPDATE sales_access SET version=version+1 WHERE brand_id=? AND event_id=?").bind(BRAND,event).run();
  const version=await accessVersion(env,event), expiry=Date.now()+7*86400000;
  const named=true;
  const payload=event+":"+version+":"+expiry+(named?":"+(rep?.id||'brand_admin')+":"+(rep?.auth_version||0):'');
  return json({token:payload+":"+await sign(env,(named?'staff-personal:':'staff:')+payload),expires_at:new Date(expiry).toISOString()});
 }
 if(path==="/api/admin/sales/drink-prices" && method==="PUT") return await saveDrinkPrices(request,env,event);
 if(path==="/api/admin/sales/prices" && method==="PUT") return await saveBottlePrices(request,env,event);
 if(path==="/api/admin/sales/date" && method==="PATCH") {
  const b=await input(request),error=saleDateError(b.sale_date,e.date);if(error)fail(400,error);
  const sale=await env.DB.prepare("SELECT id,rep_id FROM event_sales WHERE id=? AND brand_id=? AND event_id=?").bind(id(b.id),BRAND,event).first();if(!sale)fail(404,"Sale not found");
  if(rep&&(sale.rep_id!==rep.id||(await ownerOf(env,sale.id))?.owner_rep_id!==rep.id))fail(403,'You can only edit dates on your own sales.');
  await changeSaleDate(env,{...sale,event_date:e.date},b.sale_date,rep?.id||'brand_admin');
  return json({ok:true,sale_date:b.sale_date});
 }
 if(path==="/api/admin/sales" && method==="GET") {
  const rows=await env.DB.prepare("SELECT s.id,s.product,s.quantity,s.tasted,s.unit_cents,s.created_at,s.voided_at,s.channel,s.expression,s.revision,s.sale_date,s.rep_id,s.rep_name,coalesce(v.status,'unreviewed') AS review_status,v.note AS review_note"+ownershipFields+" FROM event_sales s LEFT JOIN rep_sale_reviews v ON v.sale_id=s.id AND v.brand_id=s.brand_id"+ownershipJoins+" WHERE s.brand_id=? AND s.event_id=? ORDER BY s.created_at DESC").bind(BRAND,event).all();
  return json({rows:rows.results.map(r=>rep&&r.rep_id!==rep.id&&r.owner_rep_id!==rep.id?{...r,review_note:null}:r),prices:await bottlePrices(env,event),drink_prices:await readDrinkPrices(env,event)});
 }
 fail(404,"Not found");
}
async function staffSales(request,env,url,path,method,site) {
 const token=request.headers.get("X-Staff-Token")||"",parts=token.split(':');
 if(token.length>400||parts.length!==6)fail(403,"Invalid staff link");
 const [event,ver,exp]=parts,named=parts.length===6,sig=parts.at(-1),actorId=named?parts[3]:null,actorVersion=named?parts[4]:null;
 if(!event||!/^\d+$/.test(ver||'')||!/^\d+$/.test(exp||'')||Number(exp)<Date.now()||Number(exp)>Date.now()+8*86400000||!sig)fail(403,"Staff link expired. Ask the event manager for a new QR code.");
 const payload=parts.slice(0,-1).join(':');if(!await equal(sig,await sign(env,(named?'staff-personal:':'staff:')+payload)))fail(403,"Invalid staff link");
 let actor=null;
 if(named){
  if(actorId==='brand_admin'){if(site!=='admin'||await legacyAdmin(request,env)!=='admin')fail(403,'Sign in as the brand admin to use this counter.');}
  else{actor=site==='rep'?await getRepSession(request,env):null;if(!actor||actor.id!==actorId||String(actor.auth_version)!==actorVersion)fail(403,'Sign in from Rep Home to record sales under your name.');await requireAssignment(env,actor,event);}
 }
 const e=await salesEvent(env,event);
 if(Number(ver)!==await accessVersion(env,event))fail(403,"This staff link was reset. Ask for the new QR code.");
 if(path==="/api/staff/event" && method==="GET")return json({...await publicEvent(e,env),prices:await bottlePrices(env,event),drink_prices:await readDrinkPrices(env,event),...(actor?{rep:{id:actor.id,name:actor.name,kind:actor.kind}}:{})});
 if(path==="/api/staff/drink-prices" && method==="PUT") return await saveDrinkPrices(request,env,event);
 if(path==="/api/staff/prices" && method==="PUT")return await saveBottlePrices(request,env,event);
 if(path==="/api/staff/sales" && method==="POST") {
  await limit(request,env,"staff-sales",1200);
  const b=await input(request),saleId=id(b.id), product=b.product,quantity=b.quantity,channel=b.channel,expression=channel==="off_premise"?product:b.expression;
  // Replays of entries saved before this upgrade remain safe and retain their original data.
  const previous=await env.DB.prepare("SELECT * FROM event_sales WHERE id=?").bind(saleId).first();
  if(previous){
    if(actor&&previous.rep_id!==actor.id)fail(409,'Sale identifier already used');
    if(previous.brand_id!==BRAND||previous.event_id!==event||previous.channel!==channel||previous.product!==product||previous.quantity!==quantity||previous.tasted!==(b.tasted?1:0)||(previous.expression!==null && expression!==undefined && previous.expression!==expression))fail(409,"Sale identifier already used");
    if(b.sale_date!==undefined&&b.sale_date!==(previous.sale_date||e.date))fail(409,"Sale identifier already used");
    if(actor)await repAudit(env,{repId:actor.id,event,actor:actor.id,action:'sale_recorded',target:saleId});
    return json({ok:true,id:saleId,expression:previous.expression,sale_date:previous.sale_date,...(actor?{rep_id:previous.rep_id,rep_name:previous.rep_name}:{})},201);
  }
  if(!["off_premise","on_premise"].includes(channel) || (channel==="off_premise" && !["blanco","reposado"].includes(product)) || (channel==="on_premise" && !["cocktail","pour"].includes(product)) || !["blanco","reposado"].includes(expression) || !["cocktail","blanco","reposado","pour"].includes(product)||!Number.isInteger(quantity)||quantity<1||quantity>99||typeof b.tasted!=="boolean")fail(400,"Invalid sale");
  const saleDate=b.sale_date===undefined?e.date:b.sale_date,error=saleDateError(saleDate,e.date);if(error)fail(400,error);
  const prices=await bottlePrices(env,event);
  await env.DB.prepare("INSERT OR IGNORE INTO event_sales(id,brand_id,event_id,product,quantity,tasted,unit_cents,created_at,voided_at,access_version,channel,expression,sale_date,rep_id,rep_name) SELECT ?,?,?,?,?,?,?,?,NULL,?,?,?,?,?,?"+(actor?" WHERE EXISTS(SELECT 1 FROM rep_accounts r JOIN rep_event_assignments a ON a.rep_id=r.id AND a.brand_id=r.brand_id WHERE r.brand_id=? AND r.id=? AND r.status='active' AND r.removed_at IS NULL AND r.auth_version=? AND a.event_id=? AND a.active=1)":"")).bind(saleId,BRAND,event,product,quantity,b.tasted?1:0,(channel==="off_premise"?prices[product]:null)??null,new Date().toISOString(),Number(ver),channel,expression,saleDate,actor?.id||null,actor?.name||(named?'Brand admin':null),...(actor?[BRAND,actor.id,actor.auth_version,event]:[])).run();
  const saved=await env.DB.prepare("SELECT * FROM event_sales WHERE id=?").bind(saleId).first();
  if(!saved)fail(403,'Event access has ended.');
  if(saved.brand_id!==BRAND||saved.event_id!==event||saved.channel!==channel||saved.expression!==expression||saved.product!==product||saved.quantity!==quantity||saved.tasted!==(b.tasted?1:0)||saved.sale_date!==saleDate||(saved.rep_id||null)!==(actor?.id||null))fail(409,"Sale identifier already used");
  if(actor)await repAudit(env,{repId:actor.id,event,actor:actor.id,action:'sale_recorded',target:saleId});
  return json({ok:true,id:saleId,expression:saved.expression,sale_date:saved.sale_date,...(actor?{rep_id:saved.rep_id,rep_name:saved.rep_name}:{})},201);
 }
 if(path==="/api/staff/undo" && method==="POST") {
  const b=await input(request);
  const sale=await env.DB.prepare("SELECT * FROM event_sales WHERE id=? AND brand_id=? AND event_id=? AND access_version=?").bind(id(b.id),BRAND,event,Number(ver)).first();
  if(!sale)fail(404,"Sale not found");
  if(actor&&(sale.rep_id!==actor.id||(await ownerOf(env,sale.id))?.owner_rep_id!==actor.id))fail(403,'You can only undo your own sales.');
  if(!sale.voided_at && Date.parse(sale.created_at)<Date.now()-120000)fail(409,"Undo is available for two minutes after recording");
  const result=await env.DB.prepare("UPDATE event_sales SET voided_at=coalesce(voided_at,?) WHERE id=? AND brand_id=? AND event_id=?"+(actor?" AND id IN (SELECT s.id FROM event_sales s"+ownershipJoins+" WHERE s.brand_id=? AND s.rep_id=? AND ("+ownerExpr+")=? AND EXISTS(SELECT 1 FROM rep_accounts r JOIN rep_event_assignments a ON a.rep_id=r.id AND a.brand_id=r.brand_id WHERE r.brand_id=s.brand_id AND r.id=? AND r.status='active' AND r.removed_at IS NULL AND r.auth_version=? AND a.active=1 AND a.event_id=s.event_id))":"")).bind(new Date().toISOString(),sale.id,BRAND,event,...(actor?[BRAND,actor.id,actor.id,actor.id,actor.auth_version]:[])).run();if(!result.meta.changes)fail(403,'This sale is no longer controlled by your account.');
  if(actor)await repAudit(env,{repId:actor.id,event,actor:actor.id,action:'sale_undone',target:sale.id});
  return json({ok:true});
 }
 fail(404,"Not found");
}
