import {personalRep} from './rep-fixture.js';
import {test,expect} from '@playwright/test';
test('rep QR requests and releases wake lock and uses available mobile width',async({page})=>{
 await page.addInitScript(()=>{window.wakes=0;window.releases=0;Object.defineProperty(navigator,'wakeLock',{value:{request:async()=>{window.wakes++;return {release:async()=>{window.releases++;},addEventListener(){}};}}});});
 await personalRep(page.request);await page.setViewportSize({width:375,height:812});await page.goto('/rep/');await page.getByRole('button',{name:'Show Survey QR Code'}).click();await expect.poll(()=>page.evaluate(()=>window.wakes)).toBe(1);
 expect(await page.locator('#qr').evaluate(e=>e.getBoundingClientRect().width)).toBeGreaterThan(300);
 await page.getByRole('button',{name:'Close QR Code',exact:true}).click();await expect.poll(()=>page.evaluate(()=>window.releases)).toBe(1);
});
test('compact contact sheet stays collapsed until Start Survey is tapped',async({page})=>{
 await page.setViewportSize({width:375,height:812});await page.goto('/');await expect(page.locator('#welcome')).toHaveClass(/peek/);await expect(page.locator('#grab')).toContainText('Start Survey');
 await expect.poll(()=>page.locator('#welcome').evaluate(e=>innerHeight-e.getBoundingClientRect().top),{timeout:900}).toBeGreaterThanOrEqual(125);
 await page.waitForTimeout(1500);await expect(page.locator('#welcome')).toHaveClass(/peek/);await page.locator('#grab').click();await expect(page.locator('#welcome')).not.toHaveClass(/peek/);await expect(page.getByLabel('Name',{exact:true})).toBeVisible();
 await page.screenshot({path:'screenshots/rimari-contact-night-375.png',fullPage:true});
});
