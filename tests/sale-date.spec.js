import {personalRep} from './rep-fixture.js';
import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {saleDateError} from '../server/sale-date.js';
import {saleDateLabel,compareSaleDates} from '../src/sale-date.js';
test('sale date validation and display preserve event dates and original entry times',()=>{
 expect(saleDateError('2026-12-09','2026-12-09','2026-12-12')).toBeNull();for(const date of ['2026-02-30','2026-13-01','2026-12-13','2025-12-08','bad',null])expect(saleDateError(date,'2026-12-09','2026-12-12')).toBeTruthy();expect(saleDateError('2025-12-09','2026-12-09','2026-12-12')).toBeNull();
 expect(saleDateLabel({created_at:'2026-12-11T14:27:19'}, {date:'2026-12-09'})).toBe('Dec 9, 2026 · added Dec 11');expect(saleDateLabel({created_at:'2026-12-09T21:04:00'}, {date:'2026-12-09'})).toBe('Dec 9, 2026 · 9:04 PM');
 const rows=[{id:'a',sale_date:'2026-12-08',created_at:'2026-12-12T12:00:00Z'},{id:'b',sale_date:null,created_at:'2026-12-11T12:00:00Z'},{id:'c',sale_date:'2026-12-09',created_at:'2026-12-12T12:00:00Z'}];expect(rows.sort(compareSaleDates({date:'2026-12-09'})).map(r=>r.id)).toEqual(['c','b','a']);
});
test('the additive migration leaves every historical value intact and sale dates null',()=>{
 const result=execFileSync('python3',['-c',`import sqlite3,pathlib,json
c=sqlite3.connect(':memory:')
for p in sorted(pathlib.Path('migrations').glob('*.sql')):
 if p.name<'0008':c.executescript(p.read_text())
c.execute("INSERT INTO event_sales(id,brand_id,event_id,product,quantity,tasted,unit_cents,created_at,access_version,channel,expression) VALUES('old','rimari','event','cocktail',4,1,NULL,'2026-12-11T19:27:19Z',1,'on_premise','blanco')")
before=c.execute('SELECT * FROM event_sales').fetchall()
c.executescript(pathlib.Path('migrations/0008_sale_date.sql').read_text())
after=c.execute('SELECT * FROM event_sales').fetchall()
assert [r[:-1] for r in after]==before and all(r[-1] is None for r in after)
print('unchanged')`],{encoding:'utf8'});expect(result.trim()).toBe('unchanged');
});
test('sale dates default, validate, edit for both logins, export and never change quantities or timestamps',async({page,request})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await request.post('/api/admin/login',{data:{password:process.env.ADMIN_PASSWORD||'local-smoke-test-password'}});const event='sale_date_review';await request.post('/api/admin/events',{data:{id:event,name:'Sale Date Review',date:'2026-12-09',venue:'Beso Buckhead'}});const credentials=await personalRep(request,[event]);const {token}=await(await request.post('/api/rep/sales/access?event='+event,{data:{}})).json(),headers={'X-Staff-Token':token};
 const body={id:'date_review_sale',channel:'on_premise',expression:'blanco',product:'cocktail',quantity:4,tasted:true};const saved=await request.post('/api/rep/staff/sales',{headers,data:body});expect(saved.status()).toBe(201);expect((await saved.json()).sale_date).toBe('2026-12-09');
 const future=new Date(Date.now()+2*86400000).toISOString().slice(0,10);for(const sale_date of ['2026-02-30',future,'2025-12-08']){const bad=await request.post('/api/rep/staff/sales',{headers,data:{...body,id:crypto.randomUUID().replaceAll('-',''),sale_date}});expect(bad.status()).toBe(400);expect((await bad.json()).error).toContain('date');}
 const original=(await(await request.get('/api/rep/sales?event='+event)).json()).rows[0];
 expect((await request.patch('/api/rep/sales/date?event='+event,{data:{id:body.id,sale_date:'2026-12-08'}})).status()).toBe(200);
 expect((await request.post('/api/rep/staff/sales',{headers,data:body})).status()).toBe(201);expect((await request.post('/api/rep/staff/sales',{headers,data:{...body,sale_date:'2026-12-09'}})).status()).toBe(409);
 await request.post('/api/rep/logout',{data:{}});expect((await request.patch('/api/rep/sales/date?event='+event,{data:{id:body.id,sale_date:'2026-12-09'}})).status()).toBe(401);
 await page.request.post('/api/rep-account/login',{data:{email:credentials.email,password:credentials.password}});await page.setViewportSize({width:390,height:844});await page.goto('/rep/dashboard/?e='+event);await expect(page.locator('#rpTitle')).toHaveText('Sale Date Review');await page.getByRole('button',{name:'Event Sales',exact:true}).click();await expect(page.locator('.sales-history')).toContainText('Dec 8, 2026');await page.getByRole('button',{name:'Edit date',exact:true}).click();await page.getByLabel('Sale date',{exact:true}).fill('2026-12-09');await page.getByRole('button',{name:'Save Date',exact:true}).click();await expect(page.locator('.sales-history')).toContainText('Dec 9, 2026');
 const after=(await(await page.request.get('/api/rep/sales?event='+event)).json()).rows[0];expect(after).toEqual({...original,sale_date:'2026-12-09'});
 const pending=page.waitForEvent('download');await page.locator('#salesCsvBtn').click();const csv=await readFile(await(await pending).path(),'utf8');expect(csv.split('\r\n')[0]).toMatch(/"estimated_drink_value_usd","sale_date","rep_id","rep_name","brand_review","recorded_by","current_owner_id","current_owner_name"$/);expect(csv).toContain('2026-12-09');expect(csv).toContain(original.created_at);
 await page.goto('/rep/sales/#token='+encodeURIComponent(token));await expect(page.getByLabel('Sale date',{exact:true})).toHaveValue('2026-12-09');await page.getByLabel('Sale date',{exact:true}).fill('2026-12-08');await page.getByRole('button',{name:'Blanco',exact:true}).click();await page.getByRole('button',{name:'Cocktail',exact:true}).click();await page.getByRole('button',{name:'Record Sale',exact:true}).click();await expect(page.locator('.sales-status')).toContainText('recorded.');const all=(await(await page.request.get('/api/rep/sales?event='+event)).json()).rows;expect(all.some(r=>r.sale_date==='2026-12-08')).toBe(true);expect(errors).toEqual([]);
});
