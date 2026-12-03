import {test,expect} from '@playwright/test';
test('guests request Rotundo locally, retries deduplicate, and requests appear under their event',async({page,request})=>{
  let submitted;const sent=[];
  page.on('request',r=>{if(r.url().endsWith('/api/stock-requests')&&r.method()==='POST'){submitted=r.postDataJSON();sent.push(submitted);}});
  await page.goto('/?e=rotundo_first');
  await page.locator('#grab').click();
  await page.locator('#name').fill('Request Guest');
  await page.locator('#email').fill('request@example.com');
  await page.getByRole('button',{name:'Submit',exact:true}).click();
  for(let i=0;i<5;i++){await page.locator('.opt').first().click();await page.locator('#next').click();}
  await expect(page.locator('#qn')).toHaveText('6 of 6');
  await expect(page.getByRole('heading',{name:'Where would you like to see Rotundo near you?'})).toBeVisible();
  await page.getByRole('button',{name:'Bar',exact:true}).click();
  await page.locator('#local-business-0').fill('Neighborhood Bar');
  await page.locator('#local-city-0').fill('Atlanta');
  await page.getByRole('button',{name:'Add another business',exact:true}).click();
  await page.locator('#local-business-1').fill('Second Bar');
  await page.locator('#next').click();
  await expect(page.locator('#localRequestStatus')).toContainText('both the business name and city');
  await page.locator('#local-city-1').fill('Decatur');
  await page.locator('#back').click();
  await page.locator('#next').click();
  await expect(page.locator('#local-business-0')).toHaveValue('Neighborhood Bar');
  await expect(page.locator('#local-business-1')).toHaveValue('Second Bar');
  for(const width of [320,430]){
    await page.setViewportSize({width,height:932});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  // A retry must preserve the draft and must not finish the survey prematurely.
  let failed=false;
  await page.route('**/api/stock-requests',async route=>{
    if(!failed){failed=true;await route.fulfill({status:503,contentType:'application/json',body:'{"error":"Temporary outage"}'});}
    else await route.continue();
  });
  await page.locator('#next').click();
  await expect(page.locator('#localRequestStatus')).toContainText('couldn’t save');
  await expect(page.locator('#done')).toBeHidden();
  await page.locator('#next').click();
  await expect(page.locator('#done')).toBeVisible();
  await expect(page.locator('.request-rotundo')).toHaveCount(0);
  expect(submitted.event_id).toBe('rotundo_first');
  submitted=sent.findLast(r=>r.business_name==='Neighborhood Bar');
  expect((await page.request.get('/api/admin/stock-requests')).status()).toBe(401);
  const retry=await page.request.post('/api/stock-requests',{data:submitted});
  expect(retry.status()).toBe(201);
  expect((await page.request.post('/api/stock-requests',{data:{...submitted,city:'Decatur'}})).status()).toBe(409);
  for(const category of ['restaurant','liquor_store']){
    expect((await page.request.post('/api/stock-requests',{data:{...submitted,category,submission_key:crypto.randomUUID().replaceAll("-","")}})).status()).toBe(201);
  }
  expect((await page.request.post('/api/stock-requests',{data:{...submitted,category:'invalid'}})).status()).toBe(400);
  expect((await page.request.post('/api/stock-requests',{data:{...submitted,website:'spam'}})).status()).toBe(400);
  expect((await page.request.post('/api/stock-requests',{data:{...submitted,event_id:'missing_event'}})).status()).toBe(404);
  expect((await request.post('/api/admin/login',{data:{password:process.env.ADMIN_PASSWORD}})).ok()).toBe(true);
  const rows=await(await request.get('/api/admin/stock-requests?event=rotundo_first')).json();
  expect(rows.filter(r=>r.business_name==='Neighborhood Bar')).toHaveLength(3);
  expect(await(await request.get('/api/admin/stock-requests?event=missing_event')).json()).toEqual([]);
  await page.goto('/admin');
  await page.locator('#password').fill(process.env.ADMIN_PASSWORD);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByLabel('View Events',{exact:true}).selectOption('rotundo_first');
  await expect(page.locator('.stock-request-card')).toContainText('Rotundo requests');
  await expect(page.locator('.stock-request-list li')).toHaveCount(4);
  await page.locator('.stock-request-card').screenshot({path:'screenshots/rotundo-requests.png'});
});
