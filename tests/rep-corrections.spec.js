import {test,expect} from '@playwright/test';
test('rep has no email privileges and three equal mobile controls',async({page,request})=>{
 await request.post('/api/admin/login',{data:{password:process.env.VIEWER_PASSWORD||'local-viewer-test-password'}});
 expect((await request.get('/api/admin/email')).status()).toBe(403);
 expect((await request.post('/api/admin/email/campaigns',{data:{}})).status()).toBe(403);
 await page.setViewportSize({width:375,height:812});await page.goto('/admin/rep');await page.locator('#password').fill(process.env.VIEWER_PASSWORD||'local-viewer-test-password');await page.getByRole('button',{name:'Sign In',exact:true}).click();await expect(page).toHaveTitle('Rimari Rep Dashboard');await expect(page.getByRole('heading',{name:'Guest List',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Send Follow-Up',exact:true})).toHaveCount(0);await expect(page.locator('body')).not.toContainText('mrtequilashotofficial@gmail.com');
 const sizes=await page.locator('.rep-nav .admin-nav-controls>.chip').evaluateAll(es=>es.map(e=>({w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height})));expect(sizes).toHaveLength(3);expect(sizes.every(x=>x.h===48&&x.w===sizes[0].w)).toBe(true);
 await page.getByRole('button',{name:'Event Sales',exact:true}).click();await expect(page.locator('.sales-history')).toBeVisible();for(const name of ['Open Sales Counter','Set Bottle Prices','Set Drink Prices','Refresh Sales'])await expect(page.getByRole('button',{name,exact:true})).toHaveCount(0);await expect(page.getByRole('heading',{name:'Guest List',exact:true})).toBeHidden();await page.getByRole('button',{name:'Customer Feedback',exact:true}).click();await expect(page.getByRole('heading',{name:'Guest List',exact:true})).toBeVisible();
});
