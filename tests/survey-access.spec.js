import {test,expect} from '@playwright/test';
test('survey password protects the page, event data, and submissions while leaving admin login available',async({page,request})=>{
  test.skip(!process.env.SURVEY_PASSWORD,'Runs with the survey gate enabled');
  expect((await request.get('/?e=rimari_first')).status()).toBe(401);
  expect((await request.get('/api/config')).status()).toBe(401);
  expect((await request.get('/api/events/rimari_first')).status()).toBe(401);
  expect((await request.post('/api/responses',{data:{event_id:'rimari_first',name:'Blocked',email:'blocked@example.com'}})).status()).toBe(401);
  expect((await request.patch('/api/responses/previous_guest',{data:{name:'Blocked'}})).status()).toBe(401);
  expect((await request.post('/api/survey/login',{data:{password:'wrong-survey-password'}})).status()).toBe(401);
  expect((await request.get('/api/admin/session')).status()).toBe(401);
  expect((await request.post('/api/admin/login',{data:{password:process.env.ADMIN_PASSWORD||'local-smoke-test-password'}})).ok()).toBe(true);
  expect((await request.get('/api/admin/responses')).ok()).toBe(true);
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
