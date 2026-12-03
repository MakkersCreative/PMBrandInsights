import {test,expect} from '@playwright/test';
test('event sales are scoped, idempotent, undoable and restricted; mobile dashboard exports',async({page,request,browser})=>{
 await request.post('/api/admin/login',{data:{password:process.env.ADMIN_PASSWORD}});
 const event='sales_test';await request.post('/api/admin/events',{data:{id:event,name:'Sales Test',date:'2026-12-03',venue:'Atlanta',url:'https://rotundotequila.proofandmarket.com'}});
 expect((await request.put(`/api/admin/sales/prices?event=${event}`,{data:{cocktail:1500,blanco:4000,reposado:4500}})).ok()).toBe(true);
 const access=await(await request.post(`/api/admin/sales/access?event=${event}`,{data:{}})).json();
 const headers={'X-Staff-Token':access.token};const sale={id:crypto.randomUUID().replaceAll('-',''),product:'cocktail',quantity:2,tasted:true};
 expect((await request.post('/api/staff/sales',{headers,data:sale})).status()).toBe(201);
 expect((await request.post('/api/staff/sales',{headers,data:sale})).status()).toBe(201);
 expect((await request.post('/api/staff/sales',{headers,data:{...sale,quantity:3}})).status()).toBe(409);
 let result=await(await request.get(`/api/admin/sales?event=${event}`)).json();expect(result.rows).toHaveLength(1);expect(result.rows[0].unit_cents).toBe(1500);
 expect((await request.get('/api/staff/event')).status()).toBe(403);
 const guest=await browser.newContext();expect((await guest.request.get(`/api/admin/sales?event=${event}`)).status()).toBe(401);
 await page.goto('/?staff='+encodeURIComponent(access.token));await expect(page.getByRole('heading',{name:'Sales Test'})).toBeVisible();
 await page.getByRole('button',{name:'Sold: Tasting Event Today',exact:true}).click();await expect(page.locator('.sales-status')).toContainText('recorded');
 await page.getByRole('button',{name:'Undo last sale'}).click();await expect(page.locator('.sales-status')).toContainText('removed');
 for(const width of [320,430]){await page.setViewportSize({width,height:932});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);}
 await page.goto('/admin');await page.locator('#password').fill(process.env.ADMIN_PASSWORD);await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await page.getByLabel('View Events',{exact:true}).selectOption(event);await page.getByRole('button',{name:'Event Sales',exact:true}).click();await expect(page.locator('.sales-panel')).toContainText('$30.00');
 for(const width of [320,430]){await page.setViewportSize({width,height:932});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);}
 await page.screenshot({path:'screenshots/rotundo-sales-mobile.png',fullPage:true});
 const download=page.waitForEvent('download');await page.getByRole('button',{name:'Export CSV',exact:true}).click();expect((await download).suggestedFilename()).toContain(event);
 await page.getByRole('button',{name:'Present Insights',exact:true}).click();await expect(page.locator('#deck')).toBeVisible();await expect(page.locator('#deckScale')).toContainText('Tasting-linked units');await page.getByRole('button',{name:'Close presentation',exact:true}).click();
 await page.getByRole('link',{name:'Create QR Code',exact:true}).click();await page.getByRole('button',{name:'Staff Sales Counter · Staff only'}).click();await expect(page.locator('dialog canvas')).toBeVisible();await page.getByRole('button',{name:'Close',exact:true}).click();
 await page.getByRole('button',{name:'Customer Feedback',exact:true}).click();await expect(page.locator('#rpBody')).toBeVisible();
 await request.post(`/api/admin/sales/access?event=${event}`,{data:{reset:true}});expect((await request.post('/api/staff/sales',{headers,data:{...sale,id:crypto.randomUUID().replaceAll('-','')}})).status()).toBe(403);
 await guest.request.post('/api/admin/login',{data:{password:process.env.VIEWER_PASSWORD}});expect((await guest.request.get(`/api/admin/sales?event=${event}`)).status()).toBe(200);expect((await guest.request.post(`/api/admin/sales/access?event=${event}`,{data:{}})).status()).toBe(403);await guest.close();
});
