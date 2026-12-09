import {test,expect} from '@playwright/test';
test('rep QR requests and releases wake lock and uses available mobile width',async({page})=>{
 await page.addInitScript(()=>{window.wakes=0;window.releases=0;Object.defineProperty(navigator,'wakeLock',{value:{request:async()=>{window.wakes++;return {release:async()=>{window.releases++;},addEventListener(){}};}}});});
 await page.setViewportSize({width:375,height:812});await page.goto('/rep/');await page.getByRole('button',{name:'Show Survey QR Code'}).click();await expect.poll(()=>page.evaluate(()=>window.wakes)).toBe(1);
 expect(await page.locator('#qr').evaluate(e=>e.getBoundingClientRect().width)).toBeGreaterThan(300);
 await page.getByRole('button',{name:'Close QR Code',exact:true}).click();await expect.poll(()=>page.evaluate(()=>window.releases)).toBe(1);
});
