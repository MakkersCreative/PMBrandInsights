import {test,expect} from '@playwright/test';
const adminPassword=process.env.ADMIN_PASSWORD||'local-smoke-test-password';
const viewerPassword=process.env.VIEWER_PASSWORD||'local-viewer-test-password';
const id=()=>crypto.randomUUID().replaceAll('-','');
test('admin guest list deduplicates contacts, filters future updates by opt-in, and previews a Gmail draft without sending',async({page,request,browser})=>{
 const event='rimari_communications';await request.post('/api/admin/login',{data:{password:adminPassword}});await request.post('/api/admin/events',{data:{id:event,name:'Communications Test',venue:'Atlanta'}});
 for(const record of [{name:'Guest One',email:'ONE@example.com',marketing_opt_in:true},{name:'Guest One Again',email:'one@example.com'},{name:'Guest Two',email:'two@example.com'}])expect((await request.post('/api/responses',{data:{event_id:event,...record}})).status()).toBe(201);
 await page.goto('/admin?e='+event);await page.locator('#password').fill(adminPassword);await page.getByRole('button',{name:'Sign In',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Guest List',exact:true})).toBeVisible();await page.getByLabel('View Events',{exact:true}).selectOption(event);await expect(page.locator('.comms-summary')).toContainText('2 guests · 2 selected');
 await expect(page.getByText('Gmail Draft Mode',{exact:true})).toBeVisible();await expect(page.locator('.comms-from')).toContainText('mrtequilashotofficial@gmail.com');
 await page.locator('.contact-details>summary').click();await expect(page.locator('.contact-row')).toHaveCount(2);
 await page.getByLabel('Email Subject',{exact:true}).fill('Thank You From Rimari');await page.getByLabel('Email Message',{exact:true}).fill('Thank you for joining our tasting. We hope to see you again.');
 await page.getByRole('button',{name:'Preview Email',exact:true}).click();await expect(page.getByRole('dialog',{name:'Preview Email',exact:true})).toContainText('2 recipients');await expect(page.getByRole('dialog')).toContainText('Thank You From Rimari');await expect(page.getByRole('button',{name:'Open Gmail Draft',exact:true})).toBeVisible();
 await page.screenshot({path:'screenshots/rimari-email-preview.png',fullPage:true});await page.getByRole('button',{name:'Back To Message',exact:true}).click();
 await page.getByLabel('Email Type',{exact:true}).selectOption('updates');await expect(page.locator('.comms-summary')).toContainText('1 selected');await expect(page.getByLabel('Select two@example.com',{exact:true})).toBeDisabled();
 for(const width of [320,430]){await page.setViewportSize({width,height:932});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
 await page.screenshot({path:'screenshots/rimari-guest-list-email.png',fullPage:true});
 const csv=page.waitForEvent('download');await page.getByRole('button',{name:'Export Guest List',exact:true}).click();expect((await csv).suggestedFilename()).toBe('rimari-guest-list.csv');
 const viewer=await browser.newContext();await viewer.request.post('/api/admin/login',{data:{password:viewerPassword}});expect((await viewer.request.put('/api/admin/config',{data:{current_event:event}})).status()).toBe(403);
 const results=await(await viewer.request.get('/api/admin/responses?event='+event)).json();expect(JSON.stringify(results)).not.toContain('one@example.com');await viewer.close();
});
test('email drafts are scoped and idempotent; disconnected delivery never reports success',async({request,browser})=>{
 const guest=await browser.newContext();expect((await guest.request.get('/api/admin/contacts')).status()).toBe(401);await guest.close();
 await request.post('/api/admin/login',{data:{password:adminPassword}});
 const contacts=await(await request.get('/api/admin/contacts?event=rimari_communications')).json();expect(contacts.guests).toHaveLength(2);
 const job={id:id(),event_id:'rimari_communications',purpose:'event',subject:'A Test Draft',body:'This draft is not sent.',recipients:['one@example.com','ONE@example.com','two@example.com'],delivery:'draft'};
 const created=await request.post('/api/admin/email/campaigns',{data:job});expect(created.status()).toBe(201);expect((await created.json()).total).toBe(2);
 const repeated=await request.post('/api/admin/email/campaigns',{data:job});expect(repeated.status()).toBe(200);expect((await repeated.json()).total).toBe(2);
 expect((await request.post('/api/admin/email/campaigns',{data:{...job,subject:'Changed'}})).status()).toBe(409);
 expect((await request.post('/api/admin/email/campaigns',{data:{...job,id:id(),purpose:'updates'}})).status()).toBe(400);
 expect((await request.post('/api/admin/email/campaigns',{data:{...job,id:id(),recipients:['outside@example.com']}})).status()).toBe(400);
 expect((await request.post('/api/admin/email/campaigns/'+job.id+'/send',{data:{}})).status()).toBe(503);
 const history=await(await request.get('/api/admin/email/campaigns')).json();const saved=history.find(x=>x.id===job.id);expect(saved.sent).toBe(0);expect(saved.pending).toBe(2);expect(saved.delivery).toBe('draft');
});
test('bridge validates confirmations without sending a real email',async()=>{
 const {callEmailBridge,bridgeReady}=await import('../server/email.js');const env={EMAIL_BRIDGE_SECRET:'test-only-bridge-secret-at-least-32-characters',EMAIL_BRIDGE_URL:'https://script.google.com/macros/s/test/exec'};
 expect(bridgeReady(env)).toBe(true);expect(bridgeReady({...env,EMAIL_BRIDGE_URL:'https://untrusted.example/send'})).toBe(false);
 const payload={from:'test@example.com',subject:'Test',recipients:[{id:'1'.repeat(64),email:'guest@example.com',body:'test'}]};let called=0;
 const result=await callEmailBridge(env,payload,async(url,init)=>{called++;expect(url).toBe(env.EMAIL_BRIDGE_URL);expect(JSON.parse(init.body).secret).toBe(env.EMAIL_BRIDGE_SECRET);return Response.json({ok:true,results:[{id:'1'.repeat(64),status:'sent'}]});});expect(result.results[0].status).toBe('sent');expect(called).toBe(1);
 await expect(callEmailBridge(env,payload,async()=>Response.json({ok:true,results:[]}))).rejects.toThrow('incomplete confirmation');
});
test('rep domain shows the handoff and survey-domain rep links redirect without changing survey URLs',async()=>{
 const {onRequest}=await import('../functions/_middleware.js');let asset;
 const response=await onRequest({request:new Request('https://rimarirep.proofandmarket.com/'),env:{ASSETS:{fetch:async request=>{asset=new URL(request.url).pathname;return new Response('REP HANDOFF');}}}});expect(response.status).toBe(200);expect(asset).toBe('/rep/');
 const redirect=await onRequest({request:new Request('https://rimaritequila.proofandmarket.com/admin?e=rimari_first'),env:{REP_DOMAIN_ENABLED:'1'}});expect(redirect.status).toBe(302);expect(redirect.headers.get('Location')).toBe('https://rimarirep.proofandmarket.com/admin?e=rimari_first');
 const fs=await import('node:fs/promises');const routes=JSON.parse(await fs.readFile(new URL('../public/_routes.json',import.meta.url),'utf8'));expect(routes.exclude).not.toContain('/admin/*');
});
test('black rep icon and its phone manifest are separate from the guest survey icon',async({page,request})=>{
 await page.goto('/rep/');await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href',/rimari-rep-180/);
 const rep=await(await request.get('/rep.webmanifest')).json();expect(rep.start_url).toBe('/rep/');expect(rep.icons[0].src).toContain('rimari-rep');
 const svg=await(await request.get('/icons/rimari-rep-icon.svg')).text();expect(svg).toContain('fill="#000000"');expect(svg).toContain('#E5B77F');
 const guest=await(await request.get('/icons/rimari-icon.svg')).text();expect(guest).toContain('#00666B');
});
test('admin removal excludes a guest from later emails; rep event management stays blocked',async({request})=>{
 await request.post('/api/admin/login',{data:{password:adminPassword}});
 expect((await request.post('/api/admin/contacts/unsubscribe',{data:{email:'two@example.com'}})).status()).toBe(200);
 const contacts=await(await request.get('/api/admin/contacts?event=rimari_communications')).json();expect(contacts.guests.find(g=>g.email==='two@example.com').unsubscribed).toBe(true);
 expect((await request.post('/api/admin/email/campaigns',{data:{id:id(),event_id:'rimari_communications',purpose:'event',subject:'Do Not Send',body:'This must be rejected',recipients:['two@example.com'],delivery:'draft'}})).status()).toBe(400);
 await request.post('/api/admin/login',{data:{password:viewerPassword}});expect((await request.post('/api/admin/events',{data:{id:'blocked_guest_editor',name:'Blocked'}})).status()).toBe(403);
});
test('unsubscribe links require confirmation and apply without a survey password',async()=>{
 const {handleUnsubscribe}=await import('../server/email.js');let updates=0;const env={DB:{prepare:()=>({bind:()=>({first:async()=>({email:'guest@example.com'}),run:async()=>{updates++;}})})}};
 const url=new URL('https://survey.example/api/email/unsubscribe?token='+'a'.repeat(64));
 const page=await handleUnsubscribe(new Request(url),env,url);expect(page.status).toBe(200);expect(updates).toBe(0);expect(await page.text()).toContain('Unsubscribe');
 const done=await handleUnsubscribe(new Request(url,{method:'POST'}),env,url);expect(done.status).toBe(200);expect(updates).toBe(1);expect(await done.text()).toContain('You’re Unsubscribed');
});
test('optional guest opt-in is recorded and retrying an old survey cannot undo an unsubscribe',async({page})=>{
 const event=await(await page.request.get('/api/rep/event?e=rimari_first')).json();const url=new URL('/?e=rimari_first',test.info().project.use.baseURL);if(event.survey_invite)url.searchParams.set('invite',event.survey_invite);
 await page.goto(url.href);await expect(page.locator('#marketingOptIn')).not.toBeChecked();await page.locator('#name').fill('Opt In Guest');await page.locator('#email').fill('consent-retry@example.com');await page.locator('#marketingOptIn').check();
 const post=page.waitForRequest(r=>new URL(r.url()).pathname==='/api/responses'&&r.method()==='POST');await page.locator('#welcome button[type=submit]').click();const sent=(await post).postDataJSON();expect(sent.marketing_opt_in).toBe(true);
 await page.request.post('/api/admin/login',{data:{password:adminPassword}});
 await expect.poll(async()=>{const r=await(await page.request.get('/api/admin/contacts?event=rimari_first')).json();return r.guests.find(g=>g.email==='consent-retry@example.com')?.opted_in;}).toBe(true);
 expect((await page.request.post('/api/admin/contacts/unsubscribe',{data:{email:'consent-retry@example.com'}})).status()).toBe(200);
 expect((await page.request.post('/api/responses',{data:sent})).status()).toBe(201);
 const contacts=await(await page.request.get('/api/admin/contacts?event=rimari_first')).json();expect(contacts.guests.find(g=>g.email==='consent-retry@example.com').unsubscribed).toBe(true);
});
test('Google sender script suppresses duplicate and uncertain deliveries using a fake mail service',async()=>{
 const fs=await import('node:fs/promises'),vm=await import('node:vm');const code=await fs.readFile(new URL('../google-apps-script/Code.gs',import.meta.url),'utf8');
 const values=new Map([['BRIDGE_SECRET','test-secret-with-at-least-32-characters'],['EMAIL_FROM','test@example.com']]);let calls=0,quota=2,shouldFail=false;
 const properties={getProperty:k=>values.get(k),setProperty:(k,v)=>values.set(k,v),getProperties:()=>Object.fromEntries(values),deleteProperty:k=>values.delete(k)};
 const context=vm.createContext({console:{log(){}},PropertiesService:{getScriptProperties:()=>properties},Session:{getEffectiveUser:()=>({getEmail:()=> 'test@example.com'})},ContentService:{MimeType:{JSON:'json'},createTextOutput:data=>({data,setMimeType(){return this;}})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},MailApp:{getRemainingDailyQuota:()=>quota,sendEmail(){calls++;if(shouldFail)throw Error('Uncertain provider response');}}});vm.runInContext(code,context);
 const payload={secret:values.get('BRIDGE_SECRET'),from:'test@example.com',subject:'Mocked Test',recipients:[{id:'a'.repeat(64),email:'guest@example.com',body:'Only a fake mail service receives this.'}]};const invoke=b=>JSON.parse(context.doPost({postData:{contents:JSON.stringify(b)}}).data);
 expect(invoke(payload).results[0].status).toBe('sent');expect(invoke(payload).results[0].status).toBe('sent');expect(calls).toBe(1);
 shouldFail=true;payload.recipients[0].id='b'.repeat(64);expect(invoke(payload).results[0].status).toBe('review');expect(invoke(payload).results[0].status).toBe('review');expect(calls).toBe(2);
 quota=0;payload.recipients[0].id='c'.repeat(64);expect(invoke(payload).results[0].status).toBe('quota');expect(calls).toBe(2);expect(invoke({...payload,secret:'incorrect'}).ok).toBe(false);
});

test('an unavailable guest list keeps sending disabled and can recover on refresh',async({page})=>{
 await page.route('**/api/admin/contacts*',route=>route.fulfill({status:503,json:{error:'Offline'}}));
 await page.goto('/admin?e=rimari_first');await page.locator('#password').fill(adminPassword);await page.getByRole('button',{name:'Sign In',exact:true}).click();
 await expect(page.locator('.comms-summary')).toContainText('could not load');await expect(page.getByRole('button',{name:'Preview Email',exact:true})).toBeDisabled();
 await page.unroute('**/api/admin/contacts*');await page.getByRole('button',{name:'Refresh Guest List',exact:true}).click();await expect(page.locator('.comms-summary')).toContainText('selected');
});
