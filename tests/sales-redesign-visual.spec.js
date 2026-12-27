import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
test('sales redesign visual baseline and regression capture',async({browser,request})=>{
 test.skip(!process.env.RIMARI_VISUAL_SET,'Explicit visual capture only');test.setTimeout(240000);
 const root='/private/tmp/rimari-sales-review/'+process.env.RIMARI_VISUAL_SET;await mkdir(root,{recursive:true});
 const password=process.env.ADMIN_PASSWORD||'local-smoke-test-password',event='visual_beso';await request.post('/api/admin/login',{data:{password}});
 await request.post('/api/admin/events',{data:{id:event,name:'Rimari Tequila Tasting',date:'2026-12-09',venue:'Beso Buckhead'}});
 await request.post('/api/admin/events',{data:{id:'visual_survey',name:'Survey Review',date:'2026-12-09',venue:'Beso Buckhead'}});
 const answers={first_time_rimari:'First time tonight',favorite_cocktail:'Margarita',favorite_expression:'Blanco',rimari_favorite:'Rimari Blanco',purchase_intent:'Probably',typical_price:'Under $30',favorite_place:'Social events'};
 for(let i=0;i<16;i++)await request.post('/api/responses',{data:{event_id:event,name:'Guest '+(i+1),email:'visual'+i+'@example.com',answers,completed:true}});
 await request.put('/api/admin/sales/drink-prices?event='+event,{data:{blanco_cocktail:1200,reposado_cocktail:1400}});
 const {token}=await(await request.post('/api/admin/sales/access?event='+event,{data:{}})).json();
 for(const [expression,quantity]of [['blanco',4],['reposado',6]])await request.post('/api/admin/staff/sales',{headers:{'X-Staff-Token':token},data:{id:'visual_'+expression,channel:'on_premise',expression,product:'cocktail',quantity,tasted:true}});
 const apiData={};for(const path of ['sales?event='+event,'events','responses?event='+event,'contacts?event='+event,'stock-requests?event='+event,'config'])apiData[path]=await(await request.get('/api/admin/'+path)).json();await writeFile(root+'/api.json',JSON.stringify(apiData,null,2));
 const normalizeRows=rows=>rows.map((r,i)=>({...r,rid:'visual'+i,startedAt:'2026-12-09T21:00:00.000Z',completedAt:'2026-12-09T21:01:00.000Z'}));
 for(const colorScheme of ['light','dark'])for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
 const context=await browser.newContext({colorScheme,viewport,timezoneId:'America/New_York'}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));const consoleErrors=[];page.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text());});
 await page.addInitScript(()=>{const Real=Date;window.Date=class extends Real{constructor(...args){super(...(args.length?args:['2026-12-12T17:00:00.000Z']));}static now(){return 1797094800000;}};});
 await page.route('**/api/admin/responses*',async route=>{const res=await route.fetch(),json=await res.json();json.rows=normalizeRows(json.rows);await route.fulfill({response:res,json});});
 await page.route('**/api/admin/sales?*',async route=>{const res=await route.fetch(),json=await res.json();json.rows=json.rows.map((r,i)=>({...r,created_at:'2026-12-11T19:27:19.000Z'}));await route.fulfill({response:res,json});});
 const prefix=viewport.width+'-'+colorScheme+'-',snap=async name=>{await page.screenshot({path:root+'/'+prefix+name+'.png',fullPage:!name.includes('-slide-'),animations:'disabled',style:'#welcome.down{display:none!important}*{caret-color:transparent!important;animation:none!important;transition:none!important}'});};
 await page.goto('/?e=visual_survey');await page.locator('#grab').waitFor();await snap('guest-welcome');await page.locator('#grab').click();await page.locator('#name').fill('Visual Guest');await page.locator('#email').fill('flow'+viewport.width+colorScheme+'@example.com');await page.getByRole('button',{name:'Submit',exact:true}).click();await expect(page.locator('#survey')).toBeVisible();await page.waitForTimeout(600);
 for(let i=1;i<=7;i++){await expect(page.locator('#qn')).toHaveText(i+' of 7');await snap('guest-question-'+i);await page.locator('.opt').first().click();await page.locator('#next').click();}await page.locator('#done').waitFor();await snap('guest-thanks');
 await page.goto('/admin?e='+event);await page.locator('#password').waitFor();await snap('login');await page.locator('#password').fill(password);await page.getByRole('button',{name:'Sign In',exact:true}).click();await page.getByLabel('View Events',{exact:true}).selectOption(event);await expect(page.locator('#rpBody')).toContainText('were new to Rimari');await page.locator('.guest-communications').waitFor();await page.waitForTimeout(500);await snap('feedback');
 await page.locator('#rpPresentBtn').click();for(let i=1;i<=3;i++){await expect(page.locator('#deckNum')).toHaveText(i+' of 3');await snap('feedback-slide-'+i);if(i<3)await page.locator('#deckNext').click();}await page.locator('#deckClose').click();
 await page.getByRole('button',{name:'Event Sales',exact:true}).click();await page.locator('.drink-value-card').waitFor();await snap('sales');await page.locator('.sales-history').screenshot({path:root+'/'+prefix+'recent-sales.png',animations:'disabled'});await page.locator('#salesPresentBtn').click();const count=await page.locator('#deckPrintArea .dk-slide').count();for(let i=1;i<=count;i++){await snap('sales-slide-'+i);if(i<count)await page.locator('#deckNext').click();}await page.locator('#deckClose').click();
 await page.request.post('/api/admin/login',{data:{password:process.env.ADMIN_PASSWORD||'local-smoke-test-password'}});await page.goto('/admin/sales/#token='+encodeURIComponent(token));await page.locator('.sales-counter').waitFor();await expect(page.locator('.sales-counter h1')).toHaveText('Rimari Tequila Tasting');await snap('counter');
 await page.goto('/rep/?e='+event);await page.locator('#showQR:enabled').waitFor();await snap('rep-home');expect(errors).toEqual([]);await writeFile(root+'/'+prefix+'console.json',JSON.stringify(consoleErrors));await context.close();
 }
});
