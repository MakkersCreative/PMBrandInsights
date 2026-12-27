import {personalRep} from './rep-fixture.js';
import {test,expect} from '@playwright/test';
test('rep handoff loads without survey access, displays event QR, and opens a restricted dashboard',async({page,request})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await personalRep(page.request);await page.goto('/rep/?e=rimari_first');
 await expect(page.getByRole('button',{name:'Show Survey QR Code'})).toBeEnabled();
 await expect(page.locator('#dashboard')).toHaveAttribute('href',/\/rep\/dashboard\/\?e=rimari_first$/);
 expect((await page.request.get('/api/rep/event?e=rimari_first')).status()).toBe(200);
 expect((await request.get('/api/admin/responses')).status()).toBe(401);
 await page.screenshot({path:'screenshots/rep-handoff.png'});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.locator('#showQR').click();
 await expect(page.getByRole('dialog')).toBeVisible();
 await expect(page.locator('#surveyLink')).toHaveAttribute('href',/\/survey\/\?e=rimari_first(?:&invite=[a-f0-9]{64})?$/);
 expect(await page.locator('#qr').evaluate(c=>c.width)).toBeGreaterThan(300);
 await page.screenshot({path:'screenshots/rep-qr.png'});
 await page.locator('#closeQR').click();await expect(page.getByRole('dialog')).not.toBeVisible();
 await page.locator('#dashboard').click();

 await expect(page.getByText('Rep Access',{exact:true})).toBeVisible();
 await expect(page.locator('#rpEditBtn')).toBeHidden();
 await expect(page.locator('#rpCsvBtn')).toBeVisible();
 await expect(page.getByRole('button',{name:'Share Results',exact:true})).toBeVisible();
 expect((await page.request.put('/api/rep/config',{data:{current_event:'rimari_first'}})).status()).toBe(403);
 expect(errors).toEqual([]);
});
test('rep login cannot mint an admin session with the admin password',async({request})=>{
 const r=await request.post('/api/admin/login',{headers:{'CF-Connecting-IP':'192.0.2.22'},data:{password:process.env.ADMIN_PASSWORD||'local-smoke-test-password',access:'viewer'}});
 expect(r.status()).toBe(401);
});
