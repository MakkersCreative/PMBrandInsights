import {personalRep} from './rep-fixture.js';
import {test,expect} from '@playwright/test';
test('old root QR links and new survey QR links preserve event details and guest password behavior',async({request,browser,baseURL})=>{
 test.skip(!process.env.SURVEY_PASSWORD,'Runs with the existing survey password enabled');
 await request.post('/api/admin/login',{data:{password:process.env.ADMIN_PASSWORD||'local-smoke-test-password'}});const event=await(await request.get('/api/admin/event?e=rimari_first')).json();expect(event.survey_invite).toMatch(/^[a-f0-9]{64}$/);
 for(const path of ['/','/survey/']){const c=await browser.newContext({baseURL}),p=await c.newPage();try{const link=new URL(path,baseURL);for(const [key,value]of Object.entries({e:event.id,invite:event.survey_invite,n:'Beso Tasting',d:'2026-12-09',v:'Beso Buckhead'}))link.searchParams.set(key,value);link.hash='share=guest';await p.goto(link.href);await expect(p.locator('#welcome')).toBeVisible();await expect(p.locator('#surveyPassword')).toHaveCount(0);const url=new URL(p.url());expect(url.pathname).toBe('/survey/');expect(url.searchParams.get('e')).toBe(event.id);expect(url.searchParams.get('n')).toBe('Beso Tasting');expect(url.searchParams.get('d')).toBe('2026-12-09');expect(url.searchParams.get('v')).toBe('Beso Buckhead');expect(url.hash).toBe('#share=guest');expect(url.searchParams.has('invite')).toBe(false);expect((await p.request.get('/api/admin/session')).status()).toBe(401);expect((await p.request.get('/api/rep/session')).status()).toBe(401);expect((await p.request.get('/api/config')).status()).toBe(200);}finally{await c.close();}}
 expect((await request.get('/api/config')).status()).toBe(401);
});
test('survey password protects the page, event data, and submissions while leaving admin login available',async({page,request})=>{
  test.skip(!process.env.SURVEY_PASSWORD,'Runs with the survey gate enabled');
  expect((await request.get('/?e=rimari_first')).status()).toBe(401);
  expect((await request.get('/api/config')).status()).toBe(401);
  expect((await request.get('/api/events/rimari_first')).status()).toBe(401);
  expect((await request.post('/api/stock-requests',{data:{}})).status()).toBe(401);
  expect((await request.post('/api/responses',{data:{event_id:'rimari_first',name:'Blocked',email:'blocked@example.com'}})).status()).toBe(401);
  expect((await request.patch('/api/responses/previous_guest',{data:{name:'Blocked'}})).status()).toBe(401);
  expect((await request.post('/api/survey/login',{data:{password:'wrong-survey-password'}})).status()).toBe(401);
  expect((await request.get('/api/admin/session')).status()).toBe(401);
  expect((await request.post('/api/admin/login',{data:{password:process.env.ADMIN_PASSWORD||'local-smoke-test-password'}})).ok()).toBe(true);
  expect((await request.get('/api/admin/responses')).ok()).toBe(true);
  expect((await request.get('/api/admin/config')).ok()).toBe(true);
  // A dashboard login does not silently unlock the public survey.
  expect((await request.get('/api/config')).status()).toBe(401);
  await page.goto('/?e=rimari_first&n=Private%20Tasting');
  await expect(page.getByRole('heading',{name:'This survey is private.'})).toBeVisible();
  await expect(page.locator('#name')).toHaveCount(0);
  await page.getByLabel('Survey password',{exact:true}).fill('wrong-survey-password');
  await page.getByRole('button',{name:'Unlock Survey'}).click();
  await expect(page.getByRole('alert')).toContainText('not recognized');
  await page.getByLabel('Survey password',{exact:true}).fill(process.env.SURVEY_PASSWORD);
  await page.getByRole('button',{name:'Unlock Survey'}).click();
  await expect(page.locator('#welcome')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('e')).toBe('rimari_first');
  expect((await page.request.get('/api/config')).ok()).toBe(true);
  expect((await page.request.post('/api/stock-requests',{data:{event_id:'rimari_first',submission_key:'gatedbusinessrequest',category:'restaurant',business_name:'Beso',city:'Atlanta'}})).status()).toBe(201);
  expect((await request.get('/api/admin/stock-requests')).ok()).toBe(true);
  const created=await page.request.post('/api/responses',{data:{event_id:'rimari_first',name:'Unlocked Guest',email:'unlocked@example.com'}});
  expect(created.status()).toBe(201);
  const credentials=await created.json();
  expect((await page.request.patch('/api/responses/'+credentials.rid,{data:{edit_token:credentials.edit_token,answers:{favorite_cocktail:'Margarita'}}})).ok()).toBe(true);
  const cookie=(await page.context().cookies()).find(c=>c.name==='rimari_survey_access');
  expect(cookie.httpOnly).toBe(true);expect(cookie.secure).toBe(true);expect(cookie.sameSite).toBe('Strict');
  expect(cookie.value).not.toContain(process.env.SURVEY_PASSWORD);
  const tampered=cookie.value.slice(0,-1)+(cookie.value.endsWith('0')?'1':'0');
  expect((await request.get('/api/config',{headers:{Cookie:'rimari_survey_access='+tampered}})).status()).toBe(401);
  expect((await request.get('/api/config',{headers:{Cookie:'rimari_survey_access=1:abc.def'}})).status()).toBe(401);
});

test('survey sessions are invalidated by a password change and reject expired or forged cookies',async()=>{
  const {issueSurveyToken,hasSurveyAccess}=await import('../server/survey-access.js');
  const env={SESSION_SECRET:'local-test-session-key-with-at-least-32-characters',SURVEY_PASSWORD:'first-test-password'};
  const token=await issueSurveyToken(env);
  const req=value=>new Request('https://survey.example/',{headers:{Cookie:'rimari_survey_access='+value}});
  expect(await hasSurveyAccess(req(token),env)).toBe(true);
  expect(await hasSurveyAccess(req(token),{...env,SURVEY_PASSWORD:'changed-test-password'})).toBe(false);
  expect(await hasSurveyAccess(req(token+'.extra'),env)).toBe(false);
  expect(await hasSurveyAccess(req('1:'+token.split(':')[1]),env)).toBe(false);
  expect(await hasSurveyAccess(new Request('https://survey.example/'),env)).toBe(false);
  expect(await hasSurveyAccess(new Request('https://survey.example/'),{...env,SURVEY_PASSWORD:''})).toBe(true);
});

test('a fresh guest can scan the rep QR and submit without a password, while dashboard access stays protected',async({page,request})=>{
  test.skip(!process.env.SURVEY_PASSWORD,'Runs with survey gate enabled');
  await personalRep(page.request);await page.goto('/rep/?e=rimari_first');
  await expect(page.locator('#showQR')).toBeEnabled();await page.locator('#showQR').click();
  const link=await page.locator('#surveyLink').getAttribute('href');const invite=new URL(link);
  expect(invite.searchParams.get('invite')).toMatch(/^[a-f0-9]{64}$/);
  expect(link).not.toContain(process.env.SURVEY_PASSWORD);
  const forged=new URL(link);forged.searchParams.set('invite','0'.repeat(64));
  expect((await request.get(forged.href)).status()).toBe(401);
  const differentEvent=new URL(link);differentEvent.searchParams.set('e','not_this_event');
  expect((await request.get(differentEvent.href)).status()).toBe(401);
  await page.request.post('/api/rep-account/logout',{data:{}});await page.goto(link);
  await expect(page.locator('#welcome')).toBeVisible();
  await expect(page.locator('#surveyPassword')).toHaveCount(0);
  expect(new URL(page.url()).searchParams.has('invite')).toBe(false);
  expect(new URL(page.url()).searchParams.get('e')).toBe('rimari_first');
  expect((await page.request.get('/api/config')).status()).toBe(200);
  const saved=await page.request.post('/api/responses',{data:{event_id:'rimari_first',name:'QR Guest',email:'qrguest@example.com'}});
  expect(saved.status()).toBe(201);
  expect((await page.request.get('/api/admin/session')).status()).toBe(401);
  expect((await page.request.get('/api/admin/responses')).status()).toBe(401);
  const cookie=(await page.context().cookies()).find(c=>c.name==='rimari_survey_access');
  expect(cookie.httpOnly).toBe(true);expect(cookie.secure).toBe(true);expect(cookie.sameSite).toBe('Lax');
  expect(cookie.value).not.toContain(process.env.SURVEY_PASSWORD);
});

test('QR invitations are bound to the event and revoked by password rotation',async()=>{
  const {issueSurveyInvite,hasSurveyInvite}=await import('../server/survey-access.js');
  const env={SESSION_SECRET:'local-test-session-key-with-at-least-32-characters',SURVEY_PASSWORD:'qr-test-password'};
  const token=await issueSurveyInvite(env,'rimari_first');
  const url=new URL('https://survey.example/?e=rimari_first&invite='+token);
  expect(await hasSurveyInvite(url,env)).toBe(true);
  expect(await hasSurveyInvite(url,{...env,SURVEY_PASSWORD:'changed-password'})).toBe(false);
  url.searchParams.set('e','other_event');expect(await hasSurveyInvite(url,env)).toBe(false);
  url.searchParams.set('invite','forged');expect(await hasSurveyInvite(url,env)).toBe(false);
});
