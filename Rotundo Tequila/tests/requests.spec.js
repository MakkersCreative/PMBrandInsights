import {test,expect} from '@playwright/test';
test('guests request Rotundo locally, retries deduplicate, and requests appear under their event',async({page,request})=>{
  let submitted;
  page.on('request',r=>{if(r.url().endsWith('/api/stock-requests')&&r.method()==='POST')submitted=r.postDataJSON();});
  await page.goto('/?e=rotundo_first');
  await page.locator('#grab').click();
  await page.locator('#name').fill('Request Guest');
  await page.locator('#email').fill('request@example.com');
  await page.getByRole('button',{name:'Submit',exact:true}).click();
  for(let i=0;i<5;i++){await page.locator('.opt').first().click();await page.locator('#next').click();}
  await expect(page.locator('#done')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Want Rotundo near you?'})).toBeVisible();
  await page.locator('#requestRotundoOpen').click();
  await page.getByRole('button',{name:'Bar',exact:true}).click();
  await page.locator('#requestBusiness').fill('Neighborhood Bar');
  await page.locator('#requestCity').fill('Atlanta');
  await page.locator('#requestRotundoSubmit').click();
  await expect(page.locator('#requestRotundoStatus')).toHaveText('Thanks! We’ll share your request with Rotundo.');
  expect(submitted.event_id).toBe('rotundo_first');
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
  await expect(page.locator('.stock-request-list li')).toHaveCount(3);
  await page.locator('.stock-request-card').screenshot({path:'screenshots/rotundo-requests.png'});
});
