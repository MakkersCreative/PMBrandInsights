import {test,expect} from '@playwright/test';
test('admins correct audited sales and archive-reset only one event; reps cannot modify reports',async({page,request,browser})=>{
 await request.post('/api/admin/login',{data:{password:process.env.ADMIN_PASSWORD||'local-smoke-test-password'}});
 const event='management_test',sale='management_sale';
 await request.post('/api/admin/events',{data:{id:event,name:'Reset Test Event',date:'2026-12-09',venue:'Test',url:'https://rimaritequila.proofandmarket.com'}});
 const access=await(await request.post('/api/admin/sales/access?event='+event,{data:{}})).json();
 await request.put('/api/admin/sales/prices?event='+event,{data:{blanco:4000,reposado:4500}});
 await request.post('/api/staff/sales',{headers:{'X-Staff-Token':access.token},data:{id:sale,product:'blanco',quantity:2,tasted:true,channel:'off_premise'}});
 const correction={id:sale,revision:0,quantity:3,unit_cents:4200,voided:false,reason:'Correct imported quantity'};
 const viewer=await browser.newContext();await viewer.request.post('/api/admin/login',{data:{password:process.env.VIEWER_PASSWORD||'local-viewer-test-password'}});
 expect((await viewer.request.put('/api/admin/report/sale?event='+event,{data:correction})).status()).toBe(403);
 expect((await viewer.request.post('/api/admin/report/reset?event='+event,{data:{}})).status()).toBe(403);
 expect((await request.put('/api/admin/report/sale?event='+event,{data:correction})).status()).toBe(200);
 expect((await request.put('/api/admin/report/sale?event='+event,{data:correction})).status()).toBe(409);
 let data=await(await request.get('/api/admin/sales?event='+event)).json();expect(data.rows[0]).toMatchObject({quantity:3,unit_cents:4200,revision:1});
 await page.goto('/admin');await page.locator('#password').fill(process.env.ADMIN_PASSWORD||'local-smoke-test-password');await page.getByRole('button',{name:'Sign In',exact:true}).click();await page.getByLabel('View Events',{exact:true}).selectOption(event);await page.getByText('Manage Event Report',{exact:true}).click();await page.getByRole('button',{name:'Correct Sales',exact:true}).click();await expect(page.getByRole('button',{name:'Edit Sale',exact:true})).toBeVisible();await page.getByRole('button',{name:'Edit Sale',exact:true}).click();await expect(page.getByLabel('Quantity',{exact:true})).toHaveValue('3');await page.getByRole('button',{name:'Cancel',exact:true}).last().click();await page.getByRole('button',{name:'Cancel',exact:true}).click();
 for(const width of [320,430]){await page.setViewportSize({width,height:932});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);}
 const reset={id:'abcdef0123456789abcdef0123456789',confirm:'Reset Test Event',reason:'Clear practice records'};
 expect((await request.post('/api/admin/report/reset?event='+event,{data:{...reset,confirm:'wrong'}})).status()).toBe(400);
 const result=await request.post('/api/admin/report/reset?event='+event,{data:reset});expect(result.status()).toBe(200);const archive=(await result.json()).archive;
 expect((await request.post('/api/admin/report/reset?event='+event,{data:reset})).status()).toBe(200);
 data=await(await request.get('/api/admin/sales?event='+event)).json();expect(data.rows).toHaveLength(0);expect(data.prices.blanco).toBe(4000);
 data=await(await request.get('/api/admin/sales?event='+archive)).json();expect(data.rows[0]).toMatchObject({quantity:3,unit_cents:4200});
 expect((await request.get('/api/staff/event',{headers:{'X-Staff-Token':access.token}})).status()).toBe(403);
 await viewer.close();
});
