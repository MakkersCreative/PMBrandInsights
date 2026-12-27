import {test,expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
const owner=process.env.ADMIN_PASSWORD||'local-smoke-test-password';
const pass='a private tasting passphrase';
const uid=()=>crypto.randomUUID().replaceAll('-','');
async function account(request,name,email,events){const r=await request.post('/api/admin/reps',{data:{name,email,kind:name.includes('Ambassador')?'ambassador':'rep',event_ids:events}});expect(r.status()).toBe(201);const data=await r.json();return {...data,token:new URLSearchParams(new URL(data.setup_url).hash.slice(1)).get('setup')};}
async function staff(request,event){const r=await request.post('/api/admin/sales/access?event='+event,{data:{}});expect(r.status()).toBe(200);return (await r.json()).token;}
const sale=(id=uid())=>({id,channel:'on_premise',expression:'blanco',product:'cocktail',quantity:2,tasted:true});
test('individual reps are scoped, attributable, reviewable and immediately revocable',async({request,playwright,baseURL})=>{
 test.setTimeout(90000);await request.post('/api/admin/login',{data:{password:owner}});
 const A='rep_account_a',B='rep_account_b',C='rep_account_c';for(const id of [A,B,C])expect((await request.post('/api/admin/events',{data:{id,name:'Assigned Event '+id.at(-1),date:'2026-12-09',venue:'Beso Buckhead'}})).status()).toBe(201);
 for(const [event,email]of [[A,'assigned-a@example.com'],[B,'assigned-b@example.com']])expect((await request.post('/api/responses',{data:{event_id:event,name:'Private Guest',email}})).status()).toBe(201);
 const first=await account(request,'Sample Rep','rep-account-one@example.com',[A]),second=await account(request,'Sample Ambassador','rep-account-two@example.com',[B]);
 const a=await playwright.request.newContext({baseURL}),b=await playwright.request.newContext({baseURL}),anonymous=await playwright.request.newContext({baseURL});
 try{
  expect((await a.post('/api/rep-account/activate',{data:{token:first.token,password:'short'}})).status()).toBe(400);
  const active=await a.post('/api/rep-account/activate',{data:{token:first.token,password:pass}});expect(active.status()).toBe(200);expect(active.headers()['set-cookie']).toContain('HttpOnly');expect(active.headers()['set-cookie']).toContain('Secure');
  expect((await a.post('/api/rep-account/activate',{data:{token:first.token,password:pass}})).status()).toBe(410);
  expect((await b.post('/api/rep-account/activate',{data:{token:second.token,password:pass}})).status()).toBe(200);
  expect((await anonymous.post('/api/rep-account/login',{data:{email:'rep-account-one@example.com',password:'wrong'}})).status()).toBe(401);
  const events=await(await a.get('/api/admin/events')).json();expect(events.map(e=>e.id)).toEqual([A]);expect((await(await a.get('/api/admin/config')).json()).id).toBe(A);
  for(const path of ['/api/admin/sales?event='+B,'/api/admin/responses?event='+B,'/api/admin/contacts?event='+B,'/api/admin/stock-requests?event='+B,'/api/rep/event?e='+B])expect((await a.get(path)).status()).toBe(403);
  expect((await(await a.get('/api/admin/responses')).json()).rows.map(r=>r.event)).toEqual([A]);expect((await(await a.get('/api/admin/contacts')).json()).guests.map(g=>g.email)).toEqual(['assigned-a@example.com']);
  expect((await a.get('/api/admin/reps')).status()).toBe(403);expect((await a.get('/api/admin/email')).status()).toBe(403);expect((await a.post('/api/admin/events',{data:{id:'rep_cannot_create',name:'No'}})).status()).toBe(403);
  const tokenA=await staff(a,A),headers={'X-Staff-Token':tokenA},entry=sale();
  const saved=await a.post('/api/staff/sales',{headers,data:{...entry,rep_id:second.id,rep_name:'Spoofed'}});expect(saved.status()).toBe(201);expect(await saved.json()).toMatchObject({rep_id:first.id,rep_name:'Sample Rep'});
  expect((await a.post('/api/staff/sales',{headers,data:entry})).status()).toBe(201);
  expect((await anonymous.post('/api/staff/sales',{headers,data:sale()})).status()).toBe(403);expect((await b.post('/api/staff/sales',{headers,data:sale()})).status()).toBe(403);
  let profile=await(await request.get('/api/admin/reps/'+first.id+'/report')).json();expect(profile.metrics.drinks).toBe(2);expect(profile.sales).toHaveLength(1);expect(profile.activity.filter(r=>r.action==='sale_recorded')).toHaveLength(1);expect(profile.events[0].event_guests).toBe(1);
  expect(JSON.stringify(await(await request.get('/api/admin/reps')).json())).not.toMatch(/password_hash|password_salt|token_hash|setup_url/);
  expect((await request.post('/api/admin/reps/'+first.id+'/sales/'+entry.id+'/review',{data:{status:'verified'}})).status()).toBe(409);
  await request.post('/api/admin/reps/'+first.id+'/verify',{data:{}});expect((await request.post('/api/admin/reps/'+first.id+'/sales/'+entry.id+'/review',{data:{status:'verified'}})).status()).toBe(200);
  expect((await(await request.get('/api/admin/reps/'+first.id+'/report')).json()).metrics.verified_sales).toBe(1);
  const before=profile.sales[0];expect((await a.patch('/api/admin/sales/date?event='+A,{data:{id:entry.id,sale_date:'2026-12-08'}})).status()).toBe(200);
  profile=await(await request.get('/api/admin/reps/'+first.id+'/report')).json();expect(profile.sales[0]).toMatchObject({created_at:before.created_at,quantity:2,rep_id:first.id,rep_name:'Sample Rep',review_status:'unreviewed'});
  expect((await request.post('/api/admin/reps/'+first.id+'/sales/'+entry.id+'/review',{data:{status:'flagged',note:''}})).status()).toBe(400);await request.post('/api/admin/reps/'+first.id+'/sales/'+entry.id+'/review',{data:{status:'flagged',note:'Confirm quantity with venue.'}});
  await request.put('/api/admin/reps/'+second.id+'/assignments',{data:{event_id:A,active:true}});const tokenB=await staff(b,A),other=sale();const colleagueView=await(await b.get('/api/admin/sales?event='+A)).json();expect(colleagueView.rows.find(r=>r.id===entry.id).review_note).toBeNull();await b.post('/api/staff/sales',{headers:{'X-Staff-Token':tokenB},data:other});expect((await a.patch('/api/admin/sales/date?event='+A,{data:{id:other.id,sale_date:'2026-12-08'}})).status()).toBe(403);expect((await a.post('/api/staff/undo',{headers,data:{id:other.id}})).status()).toBe(403);
  await request.put('/api/admin/reps/'+first.id+'/assignments',{data:{event_id:A,active:false}});expect((await a.get('/api/admin/sales?event='+A)).status()).toBe(403);expect((await a.get('/api/staff/event',{headers})).status()).toBe(403);expect((await(await a.get('/api/admin/events')).json())).toEqual([]);expect((await(await a.get('/api/admin/contacts')).json()).guests).toEqual([]);
  expect((await(await request.get('/api/admin/reps/'+first.id+'/report')).json()).metrics.drinks).toBe(2);
  await request.put('/api/admin/reps/'+first.id+'/assignments',{data:{event_id:A,active:true}});await request.patch('/api/admin/reps/'+first.id,{data:{name:'Renamed Rep',disabled:true}});expect((await a.get('/api/admin/session')).status()).toBe(401);expect((await a.get('/api/staff/event',{headers})).status()).toBe(403);
  await request.patch('/api/admin/reps/'+first.id,{data:{disabled:false}});expect((await a.get('/api/admin/session')).status()).toBe(401);expect((await a.post('/api/rep-account/login',{data:{email:'rep-account-one@example.com',password:pass}})).status()).toBe(200);
  profile=await(await request.get('/api/admin/reps/'+first.id+'/report')).json();expect(profile.sales[0].rep_name).toBe('Sample Rep');
  const reset=await(await request.post('/api/admin/reps/'+first.id+'/invite',{data:{}})).json();expect((await a.get('/api/admin/session')).status()).toBe(401);expect((await a.post('/api/rep-account/login',{data:{email:'rep-account-one@example.com',password:pass}})).status()).toBe(401);
  const setup=new URLSearchParams(new URL(reset.setup_url).hash.slice(1)).get('setup');expect((await a.post('/api/rep-account/activate',{data:{token:setup,password:pass}})).status()).toBe(200);
  const oldShared=await staff(request,A);const shared=await playwright.request.newContext({baseURL,extraHTTPHeaders:{'CF-Connecting-IP':'192.0.2.61'}});await shared.post('/api/admin/login',{data:{password:process.env.VIEWER_PASSWORD||'local-viewer-test-password'}});
  await request.put('/api/admin/reps/settings',{data:{required:true}});expect((await shared.get('/api/admin/session')).status()).toBe(401);expect((await shared.post('/api/admin/login',{data:{password:process.env.VIEWER_PASSWORD||'local-viewer-test-password'}})).status()).toBe(401);expect((await anonymous.get('/api/rep/event?e='+A)).status()).toBe(401);expect((await request.get('/api/staff/event',{headers:{'X-Staff-Token':oldShared}})).status()).toBe(403);expect((await request.get('/api/admin/session')).status()).toBe(200);
  const ownerToken=await staff(request,A);expect((await request.get('/api/staff/event',{headers:{'X-Staff-Token':ownerToken}})).status()).toBe(200);await shared.dispose();
 }finally{await request.put('/api/admin/reps/settings',{data:{required:false}});await a.dispose();await b.dispose();await anonymous.dispose();}
});

test('rep account migration preserves historical sales and survey data without assigning a rep',()=>{
 const result=execFileSync('python3',['-c',`import sqlite3,pathlib
c=sqlite3.connect(':memory:')
for p in sorted(pathlib.Path('migrations').glob('*.sql')):
 if p.name<'0009':c.executescript(p.read_text())
c.execute("INSERT INTO event_sales(id,brand_id,event_id,product,quantity,tasted,created_at,access_version,channel,expression,sale_date) VALUES('legacy','rimari','rimari_first','cocktail',4,1,'2026-12-11T19:27:19Z',1,'on_premise','blanco',NULL)")
before=c.execute('SELECT * FROM event_sales').fetchall()
events=c.execute('SELECT * FROM events').fetchall()
c.executescript(pathlib.Path('migrations/0009_rep_accounts.sql').read_text())
after=c.execute('SELECT * FROM event_sales').fetchall()
assert [r[:-2] for r in after]==before and all(r[-2:]==(None,None) for r in after)
assert c.execute('SELECT * FROM events').fetchall()==events
assert c.execute("SELECT value FROM app_config WHERE key='rep_accounts_required'").fetchone()[0]=='0'
print('preserved')`],{encoding:'utf8'});expect(result.trim()).toBe('preserved');
});
