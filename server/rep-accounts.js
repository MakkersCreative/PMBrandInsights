import {managedSelect,ownershipFields,ownershipJoins,ownerExpr,saleMetrics,removeRep} from './rep-ownership.js';
const BRAND='rimari';
export const REP_COOKIE='rimari_rep_session';
const encoder=new TextEncoder(),uid=()=>crypto.randomUUID().replaceAll('-','');
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",...headers}});
const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
const bytes=value=>Uint8Array.from(value.match(/../g),x=>parseInt(x,16));
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const sha=async value=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(value)));
const cookie=request=>request.headers.get('Cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(REP_COOKIE+'='))?.slice(REP_COOKIE.length+1);
const publicRep=r=>({id:r.id,name:r.name,email:r.email,kind:r.kind,status:r.removed_at?'removed':r.status,removed_at:r.removed_at||null,verified:!!r.verified_at,verified_at:r.verified_at,created_at:r.created_at,last_login_at:r.last_login_at});
const cache=new WeakMap();
export async function personalLoginsRequired(){return true;}
export async function getRepSession(request,env){
 if(cache.has(request))return cache.get(request);
 const promise=(async()=>{const token=cookie(request);if(!/^[a-f0-9]{64}$/.test(token||''))return null;
 return env.DB.prepare("SELECT r.* FROM rep_sessions s JOIN rep_accounts r ON r.id=s.rep_id AND r.brand_id=s.brand_id WHERE s.token_hash=? AND s.brand_id=? AND s.expires_at>? AND s.auth_version=r.auth_version AND r.status='active' AND r.removed_at IS NULL").bind(await sha(token),BRAND,new Date().toISOString()).first();})();cache.set(request,promise);return promise;
}
export async function assignedEventIds(env,rep){const r=await env.DB.prepare("SELECT a.event_id FROM rep_event_assignments a JOIN events e ON e.id=a.event_id AND e.brand_id=a.brand_id WHERE a.brand_id=? AND a.rep_id=? AND a.active=1 AND e.id NOT LIKE 'archive_%' ORDER BY e.date DESC,e.name").bind(BRAND,rep.id).all();return r.results.map(r=>r.event_id);}
export async function requireAssignment(env,rep,event){if(!rep||rep.removed_at||rep.status!=='active'||!await env.DB.prepare("SELECT 1 FROM rep_event_assignments a JOIN events e ON e.id=a.event_id AND e.brand_id=a.brand_id WHERE a.brand_id=? AND a.rep_id=? AND a.event_id=? AND a.active=1 AND e.id NOT LIKE 'archive_%'").bind(BRAND,rep.id,event).first())fail(403,'This event is not assigned to your account.');}
export async function repAudit(env,{repId=null,event=null,actor='brand_admin',action,target=null,details={}}){await env.DB.prepare('INSERT OR IGNORE INTO rep_activity(id,brand_id,rep_id,event_id,actor,action,target_id,details,created_at) VALUES(?,?,?,?,?,?,?,?,?)').bind(uid(),BRAND,repId,event,actor,action,target,JSON.stringify(details),new Date().toISOString()).run();}
export async function invalidateReview(env,saleId){await env.DB.prepare("UPDATE rep_sale_reviews SET status='unreviewed',note='Entry changed after review.',reviewed_at=NULL,reviewed_by=NULL WHERE brand_id=? AND sale_id=?").bind(BRAND,saleId).run();}
async function passwordHash(password,salt,iterations,env){
 if(!env.SESSION_SECRET||env.SESSION_SECRET.length<32)fail(503,'Account sign in is not configured.');
 const pepper=await crypto.subtle.importKey('raw',encoder.encode(env.SESSION_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const material=await crypto.subtle.sign('HMAC',pepper,encoder.encode('rimari:rep-password:v1:'+password));
 const key=await crypto.subtle.importKey('raw',material,'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:bytes(salt),iterations},key,256));
}
async function matching(a,b){const x=bytes(a),y=bytes(b);if(x.length!==y.length)return false;if(crypto.subtle.timingSafeEqual)return crypto.subtle.timingSafeEqual(x,y);let result=0;for(let i=0;i<x.length;i++)result|=x[i]^y[i];return result===0;}
async function accountLimit(env,email,increment=false){const hour=Math.floor(Date.now()/3600000),key=await sha('rep-login:'+BRAND+':'+email+':'+hour);const row=increment?await env.DB.prepare('INSERT INTO rate_limits(brand_id,key,count,expires_at) VALUES(?,?,1,?) ON CONFLICT(brand_id,key) DO UPDATE SET count=count+1 RETURNING count').bind(BRAND,key,(hour+1)*3600).first():await env.DB.prepare('SELECT count FROM rate_limits WHERE brand_id=? AND key=?').bind(BRAND,key).first();if((row?.count||0)>=10)fail(429,'Too many attempts. Please try again later.');}
async function sessionResponse(env,rep){const token=random(),now=new Date(),expiry=new Date(now.getTime()+7*86400000);await env.DB.batch([
 env.DB.prepare('INSERT INTO rep_sessions(token_hash,brand_id,rep_id,auth_version,expires_at,created_at) VALUES(?,?,?,?,?,?)').bind(await sha(token),BRAND,rep.id,rep.auth_version,expiry.toISOString(),now.toISOString()),
 env.DB.prepare('UPDATE rep_accounts SET last_login_at=? WHERE brand_id=? AND id=?').bind(now.toISOString(),BRAND,rep.id),
 env.DB.prepare('DELETE FROM rep_sessions WHERE brand_id=? AND expires_at<?').bind(BRAND,now.toISOString())
 ]);const result=json({ok:true,rep:publicRep(rep)});result.headers.append('Set-Cookie',`${REP_COOKIE}=${token}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=604800`);return result;}
export async function clearRepSession(request,env,response){const token=cookie(request);if(/^[a-f0-9]{64}$/.test(token||''))await env.DB.prepare('DELETE FROM rep_sessions WHERE brand_id=? AND token_hash=?').bind(BRAND,await sha(token)).run();response.headers.append('Set-Cookie',`${REP_COOKIE}=; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=0`);return response;}
export async function handleRepAccess(request,env,url,{input,limit,publicEvent}){
 const path=url.pathname,method=request.method;
 if(path==='/api/rep-account/options'&&method==='GET')return json({personal_logins_required:await personalLoginsRequired(env)});
 if(path==='/api/rep-account/request'&&method==='POST'){
  await limit(request,env,'rep-access-request',10);const b=await input(request),name=clean(b.name),email=clean(b.email,254).toLowerCase(),kind=b.kind;
  if(!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)||!['rep','ambassador'].includes(kind))fail(400,'Use a valid name, email and role.');
  const hour=Math.floor(Date.now()/3600000),key=await sha('rep-request:'+BRAND+':'+email+':'+hour),count=await env.DB.prepare('INSERT INTO rate_limits(brand_id,key,count,expires_at) VALUES(?,?,1,?) ON CONFLICT(brand_id,key) DO UPDATE SET count=count+1 RETURNING count').bind(BRAND,key,(hour+1)*3600).first();if(count.count>3)fail(429,'Too many requests. Please try again later.');
  await env.DB.prepare('INSERT OR IGNORE INTO rep_access_requests(id,brand_id,name,email,kind,requested_at) SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM rep_accounts WHERE brand_id=? AND email=?)').bind(uid(),BRAND,name,email,kind,new Date().toISOString(),BRAND,email).run();
  return json({ok:true,message:'Thanks. Your brand will review your request and send your private setup link.'},202);
 }
 if(path==='/api/rep-account/login'&&method==='POST'){
  await limit(request,env,'rep-login-failed',120,false);const b=await input(request),email=typeof b.email==='string'?b.email.trim().toLowerCase():'';await accountLimit(env,email);
  if(typeof b.password!=='string'||b.password.length>128||b.password.length<1)fail(401,'Email or password was not recognized.');
  const r=await env.DB.prepare('SELECT * FROM rep_accounts WHERE brand_id=? AND email=?').bind(BRAND,email).first();
  const derived=await passwordHash(b.password,r?.password_salt||'00'.repeat(16),r?.password_iterations||100000,env);
  if(!r||r.removed_at||r.status!=='active'||!r.password_hash||!await matching(derived,r.password_hash)){await limit(request,env,'rep-login-failed',120);await accountLimit(env,email,true);fail(401,'Email or password was not recognized.');}
  await repAudit(env,{repId:r.id,actor:r.id,action:'signed_in'});return sessionResponse(env,r);
 }
 if(path==='/api/rep-account/activate'&&method==='POST'){
  await limit(request,env,'rep-activate',30);const b=await input(request);if(typeof b.token!=='string'||!/^[a-f0-9]{64}$/.test(b.token))fail(410,'This setup link has expired or has already been used.');
  if(typeof b.password!=='string'||b.password.length<12||b.password.length>128)fail(400,'Use a password or passphrase with 12 to 128 characters.');
  const tokenHash=await sha(b.token),now=new Date().toISOString(),t=await env.DB.prepare('SELECT t.rep_id,r.status,r.removed_at FROM rep_account_tokens t JOIN rep_accounts r ON r.id=t.rep_id AND r.brand_id=t.brand_id WHERE t.brand_id=? AND t.token_hash=? AND t.used_at IS NULL AND t.expires_at>?').bind(BRAND,tokenHash,now).first();if(!t||t.removed_at||t.status==='disabled')fail(410,'This setup link has expired or has already been used.');
  const salt=hex(crypto.getRandomValues(new Uint8Array(16))),iterations=100000,digest=await passwordHash(b.password,salt,iterations,env);
  const results=await env.DB.batch([
   env.DB.prepare("UPDATE rep_accounts SET password_hash=?,password_salt=?,password_iterations=?,status='active',auth_version=auth_version+1 WHERE brand_id=? AND id=? AND status!='disabled' AND removed_at IS NULL AND EXISTS(SELECT 1 FROM rep_account_tokens WHERE brand_id=? AND token_hash=? AND used_at IS NULL AND expires_at>?)").bind(digest,salt,iterations,BRAND,t.rep_id,BRAND,tokenHash,now),
   env.DB.prepare('UPDATE rep_account_tokens SET used_at=? WHERE brand_id=? AND token_hash=? AND used_at IS NULL AND expires_at>?').bind(now,BRAND,tokenHash,now)
  ]);if(!results[0].meta.changes)fail(410,'This setup link has expired or has already been used.');
  const rep=await env.DB.prepare('SELECT * FROM rep_accounts WHERE brand_id=? AND id=?').bind(BRAND,t.rep_id).first();await repAudit(env,{repId:rep.id,actor:rep.id,action:'account_activated'});return sessionResponse(env,rep);
 }
 if(path==='/api/rep-account/logout'&&method==='POST')return clearRepSession(request,env,json({ok:true}));
 const rep=await getRepSession(request,env);if(!rep)fail(401,'Sign in with your rep account.');
 if(path==='/api/rep-account/session'&&method==='GET')return json({rep:publicRep(rep)});
 if(path==='/api/rep-account/events'&&method==='GET'){
  const rows=await env.DB.prepare("SELECT e.* FROM events e JOIN rep_event_assignments a ON a.event_id=e.id AND a.brand_id=e.brand_id WHERE a.brand_id=? AND a.rep_id=? AND a.active=1 AND e.id NOT LIKE 'archive_%' ORDER BY e.date DESC,e.name").bind(BRAND,rep.id).all();return json({rep:publicRep(rep),events:await Promise.all(rows.results.map(e=>publicEvent(e,env)))});
 }
 fail(404,'Not found');
}
const clean=(v,max=120)=>{if(typeof v!=='string'||!v.trim()||v.trim().length>max)fail(400,'Check the name and email fields.');return v.trim();};
async function invite(env,repId,origin){const token=random(),now=new Date(),expires=new Date(now.getTime()+48*3600000);await env.DB.batch([
 env.DB.prepare("UPDATE rep_accounts SET status='invited',password_hash=NULL,password_salt=NULL,password_iterations=NULL,auth_version=auth_version+1 WHERE brand_id=? AND id=?").bind(BRAND,repId),
 env.DB.prepare('UPDATE rep_account_tokens SET used_at=? WHERE brand_id=? AND rep_id=? AND used_at IS NULL').bind(now.toISOString(),BRAND,repId),
 env.DB.prepare('INSERT INTO rep_account_tokens(token_hash,brand_id,rep_id,expires_at,created_at) VALUES(?,?,?,?,?)').bind(await sha(token),BRAND,repId,expires.toISOString(),now.toISOString())
 ]);await repAudit(env,{repId,action:'setup_link_created',target:repId});return {setup_url:origin+'/rep/#setup='+token,expires_at:expires.toISOString()};}
async function assign(env,repId,eventId,active){const e=await env.DB.prepare("SELECT id FROM events WHERE brand_id=? AND id=? AND id NOT LIKE 'archive_%'").bind(BRAND,eventId).first();if(!e)fail(404,'Event not found.');const now=new Date().toISOString();await env.DB.prepare('INSERT INTO rep_event_assignments(brand_id,rep_id,event_id,active,assigned_at,revoked_at) VALUES(?,?,?,?,?,?) ON CONFLICT(brand_id,rep_id,event_id) DO UPDATE SET active=excluded.active,assigned_at=CASE WHEN excluded.active=1 THEN excluded.assigned_at ELSE rep_event_assignments.assigned_at END,revoked_at=excluded.revoked_at').bind(BRAND,repId,eventId,active?1:0,now,active?null:now).run();await repAudit(env,{repId,event:eventId,action:active?'event_assigned':'event_access_removed',target:eventId});}
const metrics=saleMetrics,saleSelect=managedSelect;
export async function handleRepManagement(request,env,url,{role,input}){
 if(role!=='admin')fail(403,'Brand admin access required.');const path=url.pathname,method=request.method;
 if(path==='/api/admin/reps/settings'&&method==='PUT'){const b=await input(request);if(b.required!==true)fail(400,'Personal rep accounts are always required.');return json({ok:true,personal_logins_required:true});}
 if(path==='/api/admin/reps/requests'&&method==='GET'){
  const rows=await env.DB.prepare('SELECT id,name,email,kind,status,requested_at,reviewed_at,rep_id FROM rep_access_requests WHERE brand_id=? ORDER BY requested_at DESC LIMIT 500').bind(BRAND).all();return json({requests:rows.results});
 }
 const accessRequest=path.match(/^\/api\/admin\/reps\/requests\/([a-f0-9]{32})\/(approve|decline)$/);
 if(accessRequest&&method==='POST'){
  const b=await input(request),requestId=accessRequest[1],r=await env.DB.prepare('SELECT * FROM rep_access_requests WHERE brand_id=? AND id=?').bind(BRAND,requestId).first();if(!r)fail(404,'Access request not found.');if(r.status!=='pending')fail(409,'This request has already been reviewed.');
  const now=new Date().toISOString();
  if(accessRequest[2]==='decline'){
   const result=await env.DB.prepare("UPDATE rep_access_requests SET status='declined',reviewed_at=? WHERE brand_id=? AND id=? AND status='pending'").bind(now,BRAND,requestId).run();if(!result.meta.changes)fail(409,'This request has already been reviewed.');await repAudit(env,{action:'access_request_declined',target:requestId});return json({ok:true});
  }
  const events=b.event_ids;if(!Array.isArray(events)||events.length>100||events.some(e=>typeof e!=='string'||!/^[a-zA-Z0-9_]{1,80}$/.test(e)))fail(400,'Choose valid events.');
  for(const event of events)if(!await env.DB.prepare("SELECT id FROM events WHERE brand_id=? AND id=? AND id NOT LIKE 'archive_%'").bind(BRAND,event).first())fail(404,'Event not found.');
  if(await env.DB.prepare('SELECT id FROM rep_accounts WHERE brand_id=? AND email=?').bind(BRAND,r.email).first())fail(409,'This email already has a rep account. Manage that account instead.');
  const repId=uid(),token=random(),expires=new Date(Date.now()+48*3600000).toISOString();
  const batch=[env.DB.prepare("INSERT OR IGNORE INTO rep_accounts(id,brand_id,name,email,kind,created_at) SELECT ?,brand_id,name,email,kind,? FROM rep_access_requests WHERE brand_id=? AND id=? AND status='pending'").bind(repId,now,BRAND,requestId),env.DB.prepare('INSERT INTO rep_account_tokens(token_hash,brand_id,rep_id,expires_at,created_at) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM rep_accounts WHERE brand_id=? AND id=?)').bind(await sha(token),BRAND,repId,expires,now,BRAND,repId)];
  for(const event of new Set(events))batch.push(env.DB.prepare('INSERT INTO rep_event_assignments(brand_id,rep_id,event_id,active,assigned_at) SELECT ?,?,?,1,? WHERE EXISTS(SELECT 1 FROM rep_accounts WHERE brand_id=? AND id=?)').bind(BRAND,repId,event,now,BRAND,repId));
  batch.push(env.DB.prepare("UPDATE rep_access_requests SET status='approved',reviewed_at=?,rep_id=? WHERE brand_id=? AND id=? AND status='pending' AND EXISTS(SELECT 1 FROM rep_accounts WHERE brand_id=? AND id=?)").bind(now,repId,BRAND,requestId,BRAND,repId));const result=await env.DB.batch(batch);if(!result[0].meta.changes)fail(409,'This request has already been reviewed or the email has a rep account.');
  await repAudit(env,{repId,action:'access_request_approved',target:requestId});return json({ok:true,id:repId,setup_url:url.origin+'/rep/#setup='+token,expires_at:expires},201);
 }
 if(path==='/api/admin/reps'&&method==='GET'){
  const reps=await env.DB.prepare('SELECT id,brand_id,name,email,kind,status,removed_at,verified_at,created_at,last_login_at FROM rep_accounts WHERE brand_id=? ORDER BY name').bind(BRAND).all(),sales=await env.DB.prepare(saleSelect+' ORDER BY s.created_at DESC LIMIT 20001').bind(BRAND).all(),assignments=await env.DB.prepare('SELECT rep_id,event_id,active FROM rep_event_assignments WHERE brand_id=?').bind(BRAND).all();if(sales.results.length>20000)fail(413,'Narrow the reporting period before loading the team.');
  return json({personal_logins_required:await personalLoginsRequired(env),metrics:metrics(sales.results),unassigned_metrics:metrics(sales.results.filter(s=>!s.owner_rep_id)),reps:reps.results.map(r=>({...publicRep(r),event_ids:assignments.results.filter(a=>a.rep_id===r.id&&a.active).map(a=>a.event_id),metrics:metrics(sales.results.filter(s=>s.rep_id===r.id)),managed_metrics:metrics(sales.results.filter(s=>s.owner_rep_id===r.id&&s.rep_id!==r.id))}))});
 }
 if(path==='/api/admin/reps'&&method==='POST'){
  const b=await input(request),name=clean(b.name),email=clean(b.email,254).toLowerCase(),kind=b.kind||'rep';if(!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)||!['rep','ambassador'].includes(kind))fail(400,'Use a valid email and role.');
  const existing=await env.DB.prepare('SELECT * FROM rep_accounts WHERE brand_id=? AND email=?').bind(BRAND,email).first();if(existing&&!existing.removed_at)fail(409,'This email already has a rep account.');
  const events=b.event_ids||[];if(!Array.isArray(events)||events.length>100||events.some(e=>typeof e!=='string'||!/^[a-zA-Z0-9_]{1,80}$/.test(e)))fail(400,'Choose valid events.');
  for(const e of events)if(!await env.DB.prepare("SELECT id FROM events WHERE brand_id=? AND id=? AND id NOT LIKE 'archive_%'").bind(BRAND,e).first())fail(404,'Event not found.');
  if(existing)return json({id:existing.id,...await restoreRep(env,existing,events,url.origin,{name,kind})},201);
  const id=uid(),now=new Date().toISOString();await env.DB.prepare('INSERT INTO rep_accounts(id,brand_id,name,email,kind,created_at) VALUES(?,?,?,?,?,?)').bind(id,BRAND,name,email,kind,now).run();for(const event of new Set(events))await assign(env,id,event,true);await repAudit(env,{repId:id,action:'account_created',target:id});return json({id,...await invite(env,id,url.origin)},201);
 }
 const match=path.match(/^\/api\/admin\/reps\/([a-f0-9]{32})(?:\/(.*))?$/);if(!match)fail(404,'Not found');const repId=match[1],action=match[2]||'',rep=await env.DB.prepare('SELECT * FROM rep_accounts WHERE brand_id=? AND id=?').bind(BRAND,repId).first();if(!rep)fail(404,'Rep not found.');
 if(action==='remove'&&method==='POST')return json(await removeRep(env,rep));
 if(action==='restore'&&method==='POST'){const b=await input(request);return json(await restoreRep(env,rep,b.event_ids,url.origin));}
 if(rep.removed_at&&!['report','view'].includes(action))fail(409,'Restore this account with new event assignments and a new setup link first.');
 if(action==='invite'&&method==='POST'){if(rep.status==='disabled')fail(409,'Enable this account before creating a setup link.');return json(await invite(env,repId,url.origin));}
 if(action==='verify'&&method==='POST'){await env.DB.prepare('UPDATE rep_accounts SET verified_at=? WHERE brand_id=? AND id=?').bind(new Date().toISOString(),BRAND,repId).run();await repAudit(env,{repId,action:'identity_verified',target:repId});return json({ok:true});}
 if(action==='assignments'&&method==='PUT'){const b=await input(request);if(typeof b.active!=='boolean'||typeof b.event_id!=='string')fail(400,'Choose an event and access setting.');await assign(env,repId,b.event_id,b.active);return json({ok:true});}
 if(!action&&method==='PATCH'){
  const b=await input(request);if(Object.keys(b).some(k=>!['name','email','kind','disabled'].includes(k)))fail(400,'Only name, email, role and account access can be changed here.');
  const name=b.name===undefined?rep.name:clean(b.name),email=b.email===undefined?rep.email:clean(b.email,254).toLowerCase(),kind=b.kind||rep.kind;
  if(!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)||!['rep','ambassador'].includes(kind)||b.disabled!==undefined&&typeof b.disabled!=='boolean')fail(400,'Use a valid email and account settings.');
  if(email!==rep.email&&await env.DB.prepare('SELECT id FROM rep_accounts WHERE brand_id=? AND email=? AND id!=?').bind(BRAND,email,repId).first())fail(409,'This email already has a rep account.');
  const status=b.disabled===undefined?rep.status:b.disabled?'disabled':rep.password_hash?'active':'invited';
  try{await env.DB.prepare('UPDATE rep_accounts SET name=?,email=?,kind=?,status=?,auth_version=auth_version+? WHERE brand_id=? AND id=?').bind(name,email,kind,status,b.disabled===undefined?0:1,BRAND,repId).run();}catch(error){if(/UNIQUE constraint failed.*rep_accounts/.test(error.message))fail(409,'This email already has a rep account.');throw error;}
  await repAudit(env,{repId,action:status==='disabled'?'account_disabled':'account_updated',target:repId});
  if(email!==rep.email)await repAudit(env,{repId,action:'email_changed',target:repId,details:{previous_email:rep.email,email}});
  return json({ok:true});
 }
 const review=action.match(/^sales\/([a-zA-Z0-9_]{1,80})\/review$/);
 if(review&&method==='POST'){const b=await input(request),status=b.status,note=typeof b.note==='string'?b.note.trim():'';if(!['verified','flagged','unreviewed'].includes(status)||note.length>400||status==='flagged'&&!note)fail(400,'Add a note when flagging an entry.');const sale=await env.DB.prepare('SELECT * FROM event_sales WHERE brand_id=? AND id=? AND rep_id=?').bind(BRAND,review[1],repId).first();if(!sale)fail(404,'Sale not found.');if(status==='verified'&&(!rep.verified_at||sale.voided_at))fail(409,sale.voided_at?'Voided sales cannot be verified.':'Verify this rep before verifying their sales.');const now=new Date().toISOString();await env.DB.prepare('INSERT INTO rep_sale_reviews(brand_id,sale_id,status,note,reviewed_at,reviewed_by) VALUES(?,?,?,?,?,?) ON CONFLICT(brand_id,sale_id) DO UPDATE SET status=excluded.status,note=excluded.note,reviewed_at=excluded.reviewed_at,reviewed_by=excluded.reviewed_by').bind(BRAND,sale.id,status,note,status==='unreviewed'?null:now,status==='unreviewed'?null:'brand_admin').run();await repAudit(env,{repId,event:sale.event_id,action:'sale_'+status,target:sale.id,details:{note}});return json({ok:true});}
 if(action==='view'&&method==='GET'){
  const selected=url.searchParams.get('event'),assigned=rep.status==='active'&&!rep.removed_at?await assignedEventIds(env,rep):[];if(selected&&!assigned.includes(selected))fail(403,'This event is not assigned to this rep.');
  const assignedEvents=[];for(const eventId of assigned){const e=await env.DB.prepare('SELECT id,name,date,venue FROM events WHERE brand_id=? AND id=?').bind(BRAND,eventId).first();assignedEvents.push(e);}
  const eventId=selected||assigned[0],feedback=eventId?await env.DB.prepare('SELECT answers,completed FROM responses WHERE brand_id=? AND event_id=?').bind(BRAND,eventId).all():{results:[]},sales=eventId?await env.DB.prepare(saleSelect+' AND s.event_id=? ORDER BY s.created_at DESC').bind(BRAND,eventId).all():{results:[]},managed=await env.DB.prepare(saleSelect+' AND ('+ownerExpr+')=? AND (s.rep_id IS NULL OR s.rep_id!=?) ORDER BY s.created_at DESC').bind(BRAND,repId,repId).all();
  return json({read_only:true,rep:publicRep(rep),events:assignedEvents,event_id:eventId||null,feedback:feedback.results,sales:sales.results,metrics:metrics(sales.results),managed_sales:managed.results,managed_metrics:metrics(managed.results)});
 }
 if(action==='report'&&method==='GET'){
  const selected=url.searchParams.get('event');if(selected&&!/^[a-zA-Z0-9_]{1,80}$/.test(selected))fail(400,'Invalid event.');const rows=await env.DB.prepare(saleSelect+' AND s.rep_id=?'+(selected?' AND s.event_id=?':'')+' ORDER BY s.created_at DESC LIMIT 5001').bind(BRAND,repId,...(selected?[selected]:[])).all();if(rows.results.length>5000)fail(413,'Choose a single event to export this rep.');
  const events=await env.DB.prepare('SELECT e.id,e.name,e.date,e.venue,coalesce(a.active,0) AS active,(SELECT count(*) FROM responses r WHERE r.brand_id=e.brand_id AND r.event_id=e.id) AS event_guests,(SELECT count(*) FROM responses r WHERE r.brand_id=e.brand_id AND r.event_id=e.id AND r.completed=1) AS completed_surveys FROM events e LEFT JOIN rep_event_assignments a ON a.event_id=e.id AND a.brand_id=e.brand_id AND a.rep_id=? WHERE e.brand_id=? AND (a.rep_id IS NOT NULL OR EXISTS(SELECT 1 FROM event_sales s WHERE s.event_id=e.id AND s.brand_id=e.brand_id AND s.rep_id=?)) ORDER BY e.date DESC').bind(repId,BRAND,repId).all();
  const managed=await env.DB.prepare(saleSelect+' AND ('+ownerExpr+')=? AND (s.rep_id IS NULL OR s.rep_id!=?)'+(selected?' AND s.event_id=?':'')+' ORDER BY s.created_at DESC LIMIT 5001').bind(BRAND,repId,repId,...(selected?[selected]:[])).all();
  const activity=await env.DB.prepare("SELECT actor,action,event_id,target_id,details,created_at FROM rep_activity WHERE brand_id=? AND (rep_id=? OR json_extract(details,'$.from_owner_rep_id')=? OR json_extract(details,'$.owner_rep_id')=?) ORDER BY created_at DESC LIMIT 100").bind(BRAND,repId,repId,repId).all();return json({managed_sales:managed.results,managed_metrics:metrics(managed.results),rep:publicRep(rep),events:events.results.map(e=>({...e,metrics:metrics(rows.results.filter(r=>r.event_id===e.id))})),metrics:metrics(rows.results),sales:rows.results,activity:activity.results});
 }
 fail(404,'Not found');
}

async function restoreRep(env,rep,events,origin,profile={}){
 if(!rep.removed_at)fail(409,'This account has not been removed.');
 if(!Array.isArray(events)||events.length>100||events.some(e=>typeof e!=='string'||!/^[a-zA-Z0-9_]{1,80}$/.test(e)))fail(400,'Choose valid events.');
 for(const event of events)if(!await env.DB.prepare("SELECT id FROM events WHERE brand_id=? AND id=? AND id NOT LIKE 'archive_%'").bind(BRAND,event).first())fail(404,'Event not found.');
 const token=random(),now=new Date().toISOString(),expires=new Date(Date.now()+48*3600000).toISOString(),operation=uid(),guard='EXISTS(SELECT 1 FROM rep_activity WHERE id=?)';
 const batch=[env.DB.prepare("INSERT INTO rep_activity(id,brand_id,rep_id,actor,action,target_id,details,created_at) SELECT ?,brand_id,id,'brand_admin','account_restored',id,?,? FROM rep_accounts WHERE brand_id=? AND id=? AND removed_at IS NOT NULL").bind(operation,JSON.stringify({event_ids:events}),now,BRAND,rep.id),
 env.DB.prepare("UPDATE rep_accounts SET removed_at=NULL,status='invited',name=?,kind=?,password_hash=NULL,password_salt=NULL,password_iterations=NULL,auth_version=auth_version+1 WHERE brand_id=? AND id=? AND "+guard).bind(profile.name||rep.name,profile.kind||rep.kind,BRAND,rep.id,operation),
 env.DB.prepare('DELETE FROM rep_sessions WHERE brand_id=? AND rep_id=? AND '+guard).bind(BRAND,rep.id,operation),
 env.DB.prepare('UPDATE rep_account_tokens SET used_at=? WHERE brand_id=? AND rep_id=? AND used_at IS NULL AND '+guard).bind(now,BRAND,rep.id,operation),
 env.DB.prepare('UPDATE rep_event_assignments SET active=0,revoked_at=? WHERE brand_id=? AND rep_id=? AND '+guard).bind(now,BRAND,rep.id,operation),
 env.DB.prepare('INSERT INTO rep_account_tokens(token_hash,brand_id,rep_id,expires_at,created_at) SELECT ?,?,?,?,? WHERE '+guard).bind(await sha(token),BRAND,rep.id,expires,now,operation)];
 for(const event of new Set(events))batch.push(env.DB.prepare('INSERT INTO rep_event_assignments(brand_id,rep_id,event_id,active,assigned_at,revoked_at) SELECT ?,?,?,1,?,NULL WHERE '+guard+' ON CONFLICT(brand_id,rep_id,event_id) DO UPDATE SET active=1,assigned_at=excluded.assigned_at,revoked_at=NULL').bind(BRAND,rep.id,event,now,operation));
 const result=await env.DB.batch(batch);if(!result[0].meta.changes)fail(409,'This account was already restored.');return {ok:true,setup_url:origin+'/rep/#setup='+token,expires_at:expires};
}
