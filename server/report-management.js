import {invalidateReview} from './rep-accounts.js';
const json=(b,s=200)=>new Response(JSON.stringify(b),{status:s,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
export async function manageReport(request,env,url,role){
 if(role!=='admin')return json({error:'Admin access required'},403);
 const event=url.searchParams.get('event');
 const e=await env.DB.prepare('SELECT * FROM events WHERE brand_id=? AND id=?').bind('rimari',event||'').first();
 if(!e)return json({error:'Event not found'},404);
 let b;try{b=await request.json();}catch{return json({error:'Invalid request'},400);}
 const reason=typeof b.reason==='string'?b.reason.trim():'';
 if(!reason||reason.length>300)return json({error:'Add a reason, up to 300 characters'},400);
 const now=new Date().toISOString(),uid=()=>crypto.randomUUID().replaceAll('-','');
 if(url.pathname==='/api/admin/report/reset'&&request.method==='POST'){
  if(b.confirm!==e.name||!/^\w{32}$/.test(b.id||''))return json({error:'Confirm the event name'},400);
  const saved=await env.DB.prepare('SELECT target_id FROM report_audit WHERE id=? AND brand_id=? AND event_id=? AND action=?').bind(b.id,'rimari',event,'reset').first();
  if(saved)return json({ok:true,archive:saved.target_id});
  const archive='archive_'+b.id;
  await env.DB.batch([
   env.DB.prepare('INSERT INTO report_audit VALUES(?,?,?,?,?,?,?,?,?)').bind(b.id,'rimari',event,'reset',archive,JSON.stringify(e),'{}',reason,now),
   env.DB.prepare('INSERT INTO events(id,brand_id,name,date,venue,url,created_at,updated_at,blanco_cocktail_price,blanco_neat_price,reposado_cocktail_price,reposado_neat_price) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').bind(archive,'rimari',('Archive · '+e.name+' · '+now.slice(0,16)).slice(0,120),e.date,e.venue,e.url,now,now,e.blanco_cocktail_price??null,e.blanco_neat_price??null,e.reposado_cocktail_price??null,e.reposado_neat_price??null),
   ...['responses','event_sales','stock_requests','email_campaigns'].map(table=>env.DB.prepare(`UPDATE ${table} SET event_id=? WHERE brand_id=? AND event_id=?`).bind(archive,'rimari',event)),
   env.DB.prepare('INSERT INTO sales_access(brand_id,event_id,version) VALUES(?,?,2) ON CONFLICT(brand_id,event_id) DO UPDATE SET version=version+1').bind('rimari',event)
  ]);
  return json({ok:true,archive});
 }
 if(url.pathname==='/api/admin/report/sale'&&request.method==='PUT'){
  if(!Number.isInteger(b.quantity)||b.quantity<1||b.quantity>99||typeof b.voided!=='boolean'||!Number.isInteger(b.revision))return json({error:'Invalid correction'},400);
  const old=await env.DB.prepare('SELECT * FROM event_sales WHERE id=? AND brand_id=? AND event_id=?').bind(b.id||'','rimari',event).first();
  if(!old)return json({error:'Sale not found'},404);
  if(old.revision!==b.revision)return json({error:'This sale changed. Refresh and try again.'},409);
  const price=old.channel==='off_premise'?b.unit_cents:null;
  if(price!==null&&(!Number.isInteger(price)||price<0||price>1000000))return json({error:'Invalid bottle price'},400);
  const after={quantity:b.quantity,unit_cents:price,voided_at:b.voided?(old.voided_at||now):null,revision:old.revision+1};
  const r=await env.DB.batch([
   env.DB.prepare('INSERT INTO report_audit SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM event_sales WHERE id=? AND brand_id=? AND event_id=? AND revision=?)').bind(uid(),'rimari',event,'sale_correction',old.id,JSON.stringify(old),JSON.stringify(after),reason,now,old.id,'rimari',event,b.revision),
   env.DB.prepare('UPDATE event_sales SET quantity=?,unit_cents=?,voided_at=?,revision=revision+1 WHERE id=? AND brand_id=? AND event_id=? AND revision=?').bind(after.quantity,price,after.voided_at,old.id,'rimari',event,b.revision)
  ]);
  if(r[1].meta.changes)await invalidateReview(env,old.id);
  return r[1].meta.changes?json({ok:true}):json({error:'Sale changed. Refresh and try again.'},409);
 }
 return json({error:'Not found'},404);
}
