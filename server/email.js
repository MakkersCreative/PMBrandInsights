const BRAND='rimari';
const encoder=new TextEncoder();
const emailRE=/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const sha=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(text))),x=>x.toString(16).padStart(2,'0')).join('');
async function input(request){const text=await request.text();if(text.length>100000)fail(413,'Message is too large');let b;try{b=JSON.parse(text);}catch{fail(400,'Invalid request');}if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'Invalid request');return b;}
const sender=env=>env.EMAIL_FROM||'mrtequilashotofficial@gmail.com';
export function bridgeReady(env){return !!(env.EMAIL_BRIDGE_SECRET?.length>=32&&/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(env.EMAIL_BRIDGE_URL||''));}
export async function registerEmailPreference(env,email,optedIn=false,consentAt=new Date().toISOString()){
 email=email.trim().toLowerCase();
 await env.DB.prepare('INSERT OR IGNORE INTO email_preferences(brand_id,email,unsubscribe_token) VALUES(?,?,?)').bind(BRAND,email,crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','')).run();
 if(optedIn)await env.DB.prepare('UPDATE email_preferences SET opted_in=1,opted_in_at=?,unsubscribed_at=NULL WHERE brand_id=? AND email=? AND (unsubscribed_at IS NULL OR unsubscribed_at<?) AND (opted_in_at IS NULL OR opted_in_at<=?)').bind(consentAt,BRAND,email,consentAt,consentAt).run();
}
async function contacts(env,event,scope=null){
 if(event&&!/^[A-Za-z0-9_]{1,80}$/.test(event))fail(400,'Invalid event');
 const rows=await env.DB.prepare('SELECT r.answers,r.name,r.email,r.event_id,r.started_at,r.completed,e.name AS event_name,p.opted_in,p.unsubscribed_at FROM responses r LEFT JOIN events e ON e.id=r.event_id AND e.brand_id=r.brand_id LEFT JOIN email_preferences p ON p.brand_id=r.brand_id AND p.email=lower(trim(r.email)) WHERE r.brand_id=?'+(event?' AND r.event_id=?':'')+(scope?' AND r.event_id IN ('+scope.map(()=>'?').join(',')+')':'')+' ORDER BY r.started_at DESC LIMIT 20001').bind(...(event?[BRAND,event]:[BRAND]),...(scope||[])).all();
 if(rows.results.length>20000)fail(413,'Choose a single event to narrow the guest list');
 const groups=new Map();
 for(const r of rows.results){const email=r.email.trim().toLowerCase();if(!emailRE.test(email))continue;let g=groups.get(email);if(!g){g={email,name:r.name,events:[],event_ids:[],last_seen:r.started_at,completed:false,opted_in:!!r.opted_in,unsubscribed:!!r.unsubscribed_at};groups.set(email,g);}const answers=JSON.parse(r.answers||'{}');g.first_time_rimari ||= answers.first_time_rimari||'';g.purchase_intent ||= answers.purchase_intent||'';g.completed||=!!r.completed;if(!g.event_ids.includes(r.event_id)){g.event_ids.push(r.event_id);g.events.push(r.event_name||'Tasting');}}
 return [...groups.values()];
}
async function campaignStatus(env,id){
 const job=await env.DB.prepare('SELECT id,event_id,purpose,subject,from_email,created_at,delivery FROM email_campaigns WHERE brand_id=? AND id=?').bind(BRAND,id).first();if(!job)fail(404,'Email not found');
 const stats=await env.DB.prepare('SELECT status,count(*) AS n FROM email_recipients WHERE campaign_id=? GROUP BY status').bind(id).all();const counts={pending:0,sent:0,skipped:0,review:0};for(const r of stats.results)counts[r.status]=r.n;return {...job,...counts,total:Object.values(counts).reduce((a,b)=>a+b,0)};
}
export async function callEmailBridge(env,payload,fetcher=fetch){
 if(!bridgeReady(env))fail(503,'Connect the sender account before sending from the dashboard');
 const response=await fetcher(env.EMAIL_BRIDGE_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,secret:env.EMAIL_BRIDGE_SECRET}),signal:AbortSignal.timeout(90000)});
 let data;try{data=await response.json();}catch{fail(502,'The email service did not confirm this batch. Retry the same email to check its status.');}
 if(!response.ok||!data.ok||!Array.isArray(data.results))fail(502,'The email service is not ready. Check the sender connection.');
 const ids=new Set(payload.recipients.map(r=>r.id));if(data.results.length!==ids.size||new Set(data.results.map(r=>r.id)).size!==ids.size||data.results.some(r=>!ids.has(r.id)||!['sent','review','quota'].includes(r.status)))fail(502,'The email service returned an incomplete confirmation. Retry the same email to check its status.');
 return data;
}
export async function handleCommunications(request,env,url,path,scope=null){
 try{
 const method=request.method,event=url.searchParams.get('event')||null;
 if(path==='/api/admin/contacts'&&method==='GET')return json({guests:await contacts(env,event,scope)});
 if(path==='/api/admin/contacts/unsubscribe'&&method==='POST'){
  const b=await input(request),email=typeof b.email==='string'?b.email.trim().toLowerCase():'';
  if(!(await contacts(env,null)).some(g=>g.email===email))fail(404,'Guest not found');
  await registerEmailPreference(env,email,false);await env.DB.prepare('UPDATE email_preferences SET opted_in=0,unsubscribed_at=? WHERE brand_id=? AND email=?').bind(new Date().toISOString(),BRAND,email).run();return json({ok:true});
 }

 if(path==='/api/admin/email'&&method==='GET')return json({from:sender(env),connected:bridgeReady(env),batch_size:10});
 if(path==='/api/admin/email/campaigns'&&method==='GET'){
  const rows=await env.DB.prepare('SELECT id FROM email_campaigns WHERE brand_id=? ORDER BY created_at DESC LIMIT 10').bind(BRAND).all();return json(await Promise.all(rows.results.map(r=>campaignStatus(env,r.id))));
 }
 const detail=path.match(/^\/api\/admin\/email\/campaigns\/([a-f0-9]{32})$/);
 if(detail&&method==='GET'){const job=await campaignStatus(env,detail[1]);const recipients=await env.DB.prepare('SELECT name,email,status,sent_at FROM email_recipients WHERE campaign_id=?').bind(job.id).all();return json({...job,recipients:recipients.results});}
 if(path==='/api/admin/email/campaigns'&&method==='POST'){
  const b=await input(request);if(!/^[a-f0-9]{32}$/.test(b.id||'')||!['event','updates'].includes(b.purpose))fail(400,'Invalid email');
  if(typeof b.subject!=='string'||!b.subject.trim()||b.subject.length>160||/[\r\n]/.test(b.subject)||typeof b.body!=='string'||!b.body.trim()||b.body.length>8000)fail(400,'Add a subject and message');
  if(!Array.isArray(b.recipients)||!b.recipients.length||b.recipients.length>500||b.recipients.some(x=>typeof x!=='string'||!emailRE.test(x)))fail(400,'Choose between 1 and 500 guests');
  if(!['draft','dashboard'].includes(b.delivery))fail(400,'Choose an email delivery mode');if(b.delivery==='dashboard'&&!bridgeReady(env))fail(503,'Connect the sender before sending from the dashboard');
  const selected=[...new Set(b.recipients.map(x=>x.trim().toLowerCase()))].sort(),eventId=b.event_id||null;if(b.purpose==='event'&&!eventId)fail(400,'Choose an event for a thank-you email');
  const digest=await sha(JSON.stringify([eventId,b.purpose,b.subject.trim(),b.body.trim(),selected,sender(env),b.delivery]));
  const previous=await env.DB.prepare('SELECT payload_hash FROM email_campaigns WHERE id=? AND brand_id=?').bind(b.id,BRAND).first();if(previous){if(previous.payload_hash!==digest)fail(409,'This draft changed. Preview it again before sending.');return json(await campaignStatus(env,b.id));}
  const allowed=new Map((await contacts(env,eventId)).filter(g=>!g.unsubscribed&&(b.purpose==='event'||g.opted_in)).map(g=>[g.email,g]));if(selected.some(email=>!allowed.has(email)))fail(400,'Some recipients are not eligible for this email. Refresh the guest list.');
  const now=new Date().toISOString(),statements=[env.DB.prepare('INSERT INTO email_campaigns(id,brand_id,event_id,purpose,subject,body,from_email,payload_hash,created_at,delivery) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(b.id,BRAND,eventId,b.purpose,b.subject.trim(),b.body.trim(),sender(env),digest,now,b.delivery)];
  for(let i=0;i<selected.length;i+=25){const chunk=selected.slice(i,i+25),placeholders=chunk.map(()=>'(?,?,?)').join(',');statements.push(env.DB.prepare('INSERT OR IGNORE INTO email_preferences(brand_id,email,unsubscribe_token) VALUES'+placeholders).bind(...chunk.flatMap(email=>[BRAND,email,crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','')])));statements.push(env.DB.prepare('INSERT INTO email_recipients(campaign_id,email,name) VALUES'+placeholders).bind(...chunk.flatMap(email=>[b.id,email,allowed.get(email).name])));} 
  await env.DB.batch(statements);return json(await campaignStatus(env,b.id),201);
 }
 const match=path.match(/^\/api\/admin\/email\/campaigns\/([a-f0-9]{32})\/send$/);
 if(match&&method==='POST'){
  if(!bridgeReady(env))fail(503,'Connect the sender account before sending from the dashboard');
  const id=match[1],job=await env.DB.prepare('SELECT * FROM email_campaigns WHERE brand_id=? AND id=?').bind(BRAND,id).first();if(!job)fail(404,'Email not found');
  if(job.delivery!=='dashboard')fail(409,'This is a Gmail draft. Preview a new email before sending from the dashboard.');
  if(Date.parse(job.created_at)<Date.now()-30*86400000)fail(409,'This email draft has expired. Create a new preview.');
  if(job.from_email!==sender(env))fail(409,'The sender changed. Create a new preview.');
  const now=Date.now(),locked=await env.DB.prepare('UPDATE email_campaigns SET send_lock_until=? WHERE brand_id=? AND id=? AND send_lock_until<? RETURNING id').bind(now+120000,BRAND,id,now).first();if(!locked)fail(409,'This email is already being sent. Wait before resuming.');
  try{
   const batch=(await env.DB.prepare('SELECT r.email,r.name,p.unsubscribe_token,p.opted_in,p.unsubscribed_at FROM email_recipients r LEFT JOIN email_preferences p ON p.brand_id=? AND p.email=r.email WHERE r.campaign_id=? AND r.status=\'pending\' LIMIT 10').bind(BRAND,id).all()).results;
   const recipients=[];
   for(const r of batch){if(r.unsubscribed_at||(job.purpose==='updates'&&!r.opted_in)){await env.DB.prepare("UPDATE email_recipients SET status='skipped' WHERE campaign_id=? AND email=?").bind(id,r.email).run();continue;}recipients.push({id:await sha(id+':'+r.email),email:r.email,body:job.body+'\n\n—\nTequila Rimari\nTo stop receiving emails: '+url.origin+'/api/email/unsubscribe?token='+encodeURIComponent(r.unsubscribe_token)});}
   let quota=false;
   if(recipients.length){const result=await callEmailBridge(env,{from:sender(env),subject:job.subject,recipients});const map=new Map(recipients.map(r=>[r.id,r.email]));for(const r of result.results){if(r.status==='quota'){quota=true;continue;}await env.DB.prepare('UPDATE email_recipients SET status=?,sent_at=? WHERE campaign_id=? AND email=?').bind(r.status,r.status==='sent'?new Date().toISOString():null,id,map.get(r.id)).run();}}
   return json({...await campaignStatus(env,id),quota_limited:quota});
  }finally{await env.DB.prepare('UPDATE email_campaigns SET send_lock_until=0 WHERE brand_id=? AND id=?').bind(BRAND,id).run();}
 }
 return json({error:'Not found'},404);
 }catch(error){return json({error:error.status?error.message:'Guest communications are temporarily unavailable'},error.status||503);}
}
export async function handleUnsubscribe(request,env,url){
 const token=url.searchParams.get('token');if(!/^[a-f0-9]{48,64}$/.test(token||''))return new Response('Link not found',{status:404});
 const preference=await env.DB.prepare('SELECT email FROM email_preferences WHERE brand_id=? AND unsubscribe_token=?').bind(BRAND,token).first();if(!preference)return new Response('Link not found',{status:404});
 const done=request.method==='POST';if(done)await env.DB.prepare('UPDATE email_preferences SET opted_in=0,unsubscribed_at=? WHERE brand_id=? AND unsubscribe_token=?').bind(new Date().toISOString(),BRAND,token).run();
 return new Response(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Rimari Email Preferences</title><style>body{margin:0;min-height:100svh;display:grid;place-items:center;background:#0b1718;color:#fff;font:16px/1.5 -apple-system,sans-serif}main{max-width:340px;text-align:center;padding:32px}h1{font-size:28px}button{border:0;border-radius:14px;padding:16px 24px;background:#e5b77f;color:#171718;font:600 16px -apple-system,sans-serif}</style><main><h1>${done?'You’re Unsubscribed':'Rimari Email Preferences'}</h1><p>${done?'You will no longer receive emails through this Rimari event platform.':'Confirm below to stop receiving emails through this Rimari event platform.'}</p>${done?'':`<form method="post"><button>Unsubscribe</button></form>`}</main></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex'}});
}
