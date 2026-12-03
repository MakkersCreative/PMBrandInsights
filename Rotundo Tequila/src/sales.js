import {api,downloads} from './db.js';
const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const button=(text,fn,cls='btn ghost')=>{const b=node('button',cls,text);b.type='button';b.onclick=fn;return b;};
const uid=()=>crypto.randomUUID().replaceAll('-','');
const money=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
const names={cocktail:'Cocktail',blanco:'Blanco bottle',reposado:'Reposado bottle'};
function message(error){return error.status===403?'Staff access expired or reset. Ask the event manager for a new QR code.':'Couldn’t connect. Try again; a retry won’t count the sale twice.';}
export async function staffCounter(token){
 document.body.replaceChildren();document.body.dataset.route='staff';
 const main=node('main','sales-counter');document.body.append(main);
 const title=node('h1',null,'Rotundo'),meta=node('p','sub'),status=node('p','sales-status');status.setAttribute('role','status');
 main.append(node('p','sales-eyebrow','STAFF SALES COUNTER'),title,meta);
 const req=(path,options={})=>api('/api/staff/'+path,{...options,headers:{'X-Staff-Token':token}});
 try{const e=await req('event');title.textContent=e.name;meta.textContent=[e.date,e.venue].filter(Boolean).join(' · ');}catch(e){status.textContent=message(e);main.append(status);return;}
 let product='cocktail',quantity=1,pending=null,busy=false,last=null;
 const products=node('div','sales-products');
 for(const [key,label] of Object.entries(names))products.append(button(label,()=>{product=key;products.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.product===key)));},'btn ghost'));
 [...products.children].forEach((b,i)=>{b.dataset.product=Object.keys(names)[i];b.setAttribute('aria-pressed',String(i===0));});
 const qty=node('div','sales-quantity'),input=node('input');input.type='number';input.min='1';input.max='99';input.value='1';input.setAttribute('aria-label','Quantity');
 const change=n=>{quantity=Math.min(99,Math.max(1,(Number(input.value)||1)+n));input.value=quantity;};
 qty.append(node('span',null,'Quantity'),button('−',()=>change(-1)),input,button('+',()=>change(1)));
 const actions=node('div','sales-actions');
 const undo=button('Undo last sale',async()=>{if(!last||busy)return;busy=true;undo.disabled=true;try{await req('undo',{method:'POST',body:{id:last}});status.textContent='Sale removed ✓';last=null;undo.hidden=true;}catch(e){status.textContent=message(e);}finally{busy=false;undo.disabled=false;}});undo.hidden=true;
 async function record(tasted){
  if(busy)return;
  const q=Number(input.value);if(!Number.isInteger(q)||q<1||q>99){status.textContent='Choose a quantity from 1 to 99.';return;}
  // Persist an unresolved request so reloads/retries cannot silently duplicate it.
  pending ||= {id:uid(),product,quantity:q,tasted};
  sessionStorage.setItem('rotundo_sale_'+token,JSON.stringify(pending));
  busy=true;[...actions.children,...products.children,...qty.querySelectorAll('button,input')].forEach(b=>b.disabled=true);
  status.textContent='Recording…';
  try{await req('sales',{method:'POST',body:pending});last=pending.id;status.textContent=`${pending.quantity} ${names[pending.product].toLowerCase()}${pending.quantity>1?'s':''} recorded ✓`;pending=null;sessionStorage.removeItem('rotundo_sale_'+token);input.value='1';undo.hidden=false;}
  catch(e){status.textContent=message(e);}
  finally{busy=false;[...actions.children,...products.children,...qty.querySelectorAll('button,input')].forEach(b=>b.disabled=false);retry.hidden=!pending;actions.hidden=!!pending;}
 }
 actions.append(button('Sold: Tasting Event Today',()=>record(true),'btn sales-primary'));
 const retry=button('Retry unsaved sale',()=>record(false),'btn sales-primary');retry.hidden=true;
 try{pending=JSON.parse(sessionStorage.getItem('rotundo_sale_'+token));}catch{}
 if(pending){actions.hidden=true;retry.hidden=false;status.textContent='One sale is waiting to save. Retry it before recording another.';}
 main.append(products,qty,actions,retry,status,undo,node('p','sub','Record completed purchases only. “Tasted today” means the buyer participated in this event’s tasting.'));
}
export function salesDashboard({report,body,canManage,qr,surveyLink,presentEvent}){
 let mode='feedback',event=null,feedback=[],generation=0,data=null;
 const tabs=node('div','sales-tabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Dashboard view');
 const fb=button('Customer Feedback',()=>switchMode('feedback')),sales=button('Event Sales',()=>switchMode('sales'));
 tabs.append(fb,sales);body.before(tabs);
 const panel=node('section','sales-panel');panel.hidden=true;body.after(panel);
 const exportAction=button('Export CSV',exportCSV,'chip sales-header-action');
 exportAction.id='salesCsvBtn';
 report.querySelector('#rpCsvBtn').after(exportAction);
 const presentAction=report.querySelector('#rpPresentBtn').cloneNode(true);
 presentAction.id='salesPresentBtn';presentAction.classList.add('sales-header-action');presentAction.onclick=present;
 report.querySelector('#rpPresentBtn').after(presentAction);
 function switchMode(value){mode=value;updateVisibility();if(mode==='sales')load();}
 function updateVisibility(){exportAction.hidden=mode!=='sales'||!canManage;presentAction.hidden=mode!=='sales';exportAction.disabled=presentAction.disabled=!data;body.hidden=mode==='sales';panel.hidden=mode!=='sales';report.classList.toggle('sales-active',mode==='sales');fb.setAttribute('aria-pressed',String(mode==='feedback'));sales.setAttribute('aria-pressed',String(mode==='sales'));}
 async function load(){
  const seq=++generation,id=event?.id;if(!id||id==='unassigned'){panel.replaceChildren(node('p','notice','Create an event to begin recording sales.'));return;}
  if(!data)panel.replaceChildren(node('p','sub','Loading event sales…'));
  try{const result=await api('/api/admin/sales?event='+encodeURIComponent(id));if(seq!==generation)return;data=result;updateVisibility();render();}
  catch(e){if(seq===generation)panel.replaceChildren(node('p','notice','Sales couldn’t be loaded. Check your connection.'),button('Try again',load));}
 }
 function totals(){const rows=data.rows.filter(r=>!r.voided_at);return{rows,cocktails:rows.filter(r=>r.product==='cocktail').reduce((n,r)=>n+r.quantity,0),bottles:rows.filter(r=>r.product!=='cocktail').reduce((n,r)=>n+r.quantity,0),tasted:rows.filter(r=>r.tasted).reduce((n,r)=>n+r.quantity,0),value:rows.reduce((n,r)=>n+(r.unit_cents||0)*r.quantity,0),unpriced:rows.filter(r=>r.unit_cents===null).reduce((n,r)=>n+r.quantity,0)};}
 function render(){
  panel.replaceChildren();const t=totals(),kpis=node('div','kpis');
  for(const [label,value] of [['Cocktails sold',t.cocktails],['Bottles sold',t.bottles],['Tasting-linked units',t.tasted],['Estimated retail sales',money(t.value)]]){const c=node('div','card');c.append(node('p','sub',label),node('h2',null,String(value)));kpis.append(c);}
  panel.append(kpis,node('p','sub','Staff-recorded purchases. Tasting-linked units are included in total sales. Retail value is an estimate, not brand revenue.'+(t.unpriced?` ${t.unpriced} units have no price recorded.`:'')));
  const controls=node('div','btnrow');
  if(canManage)controls.append(button('Open Sales Counter',()=>openCounter()));
  const refresh=button('Refresh sales',load,'btn ghost sales-refresh');
  panel.append(controls);
  if(canManage){
   const form=node('form','card sales-prices');form.append(node('h3',null,'Event prices'),node('p','sub','Optional · USD per unit. Prices apply to new sales; earlier entries keep their recorded price.'));
   for(const [key,label] of Object.entries(names)){const l=node('label',null,label),i=node('input');i.name=key;i.type='number';i.min='0';i.max='10000';i.step='0.01';i.placeholder='Not set';i.value=data.prices[key]===null?'':data.prices[key]/100;l.append(i);form.append(l);}
   const save=button('Save prices',()=>{});save.type='submit';const notice=node('p','sub');notice.setAttribute('role','status');form.append(save,notice);form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{const prices={};for(const key of Object.keys(names)){const v=form.elements[key].value;prices[key]=v===''?null:Math.round(Number(v)*100);}await api('/api/admin/sales/prices?event='+event.id,{method:'PUT',body:prices});notice.textContent='Prices saved';await load();form.closest('dialog')?.close();}catch{notice.textContent='Couldn’t save prices. Try again.';}finally{save.disabled=false;}};controls.append(button('Set event prices',()=>{const {content}=sheet('Set event prices');content.append(form);},'btn ghost sales-price-button'));
  }
  controls.append(refresh);
  const recent=node('div','card sales-history');recent.append(node('h3',null,'Recent sales'));
  if(!t.rows.length)recent.append(node('p','sub','No sales recorded for this event yet.'));
  for(const r of t.rows.slice(0,30)){const line=node('div','sales-line');line.append(node('strong',null,`${r.quantity} × ${names[r.product]}`),node('span','sub',`${r.tasted?'Tasted today':'No / Unsure'} · ${new Date(r.created_at).toLocaleString()}`));recent.append(line);}panel.append(recent);
 }
 async function access(reset=false){return api('/api/admin/sales/access?event='+event.id,{method:'POST',body:{reset}});}
 const staffURL=token=>location.origin+'/?staff='+encodeURIComponent(token);
 async function openCounter(){try{const a=await access();location.assign(staffURL(a.token));}catch{alert('Couldn’t open the counter. Try again.');}}
 function sheet(title){const d=node('dialog','sales-sheet'),h=node('h2',null,title),content=node('div');d.append(h,content,button('Close',()=>d.close()));document.body.append(d);d.addEventListener('close',()=>d.remove());d.showModal();return{d,content};}
 function chooseQR(){const {content}=sheet('Create QR Code');content.append(button('Customer Survey · For guests',()=>showQR('customer',content)),button('Staff Sales Counter · Staff only',()=>showQR('staff',content)));}
 async function showQR(type,content){
  const selected={...event};content.replaceChildren(node('p','sub','Preparing QR code…'));
  try{const a=type==='staff'?await access():null,link=a?staffURL(a.token):surveyLink(selected),label=a?'STAFF ONLY · RECORD SALES':'SCAN TO GIVE FEEDBACK';
   const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=1250;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,1000,1250);ctx.fillStyle=a?'#b16d12':'#00666b';ctx.textAlign='center';ctx.font='bold 35px sans-serif';ctx.fillText(label,500,75);ctx.fillStyle='#151515';ctx.font='30px sans-serif';ctx.fillText(selected.name||'Rotundo event',500,140,900);ctx.font='24px sans-serif';ctx.fillText([selected.date,selected.venue].filter(Boolean).join(' · '),500,190,900);const q=qr(document.createElement('canvas'),link,12,4);ctx.drawImage(q,100,230,800,800);ctx.font='24px sans-serif';ctx.fillText(a?'Staff access expires in 7 days':'Rotundo Tequila · Customer Survey',500,1120);
   const download=()=>canvas.toBlob(async blob=>{const file=new File([blob],`rotundo-${type}-${selected.id}.png`,{type:'image/png'});if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file],title:label});return;}catch(e){if(e.name==='AbortError')return;}}await downloads.save({filename:file.name,data:blob});},'image/png');
   content.replaceChildren(node('p','sub',label),canvas,button('Share / Download QR',download),button('Copy link',async()=>{try{await navigator.clipboard.writeText(link);}catch{alert('Copy unavailable. Use Share / Download QR.');}}));
   if(a)content.append(node('p','sub','Anyone with this QR can record sales for this event. Share with staff only.'),button('Reset staff access',async()=>{if(!confirm('Disable all existing staff QR codes for this event?'))return;await access(true);await showQR(type,content);}));
  }catch{content.replaceChildren(node('p','sub','Couldn’t create QR code. Try again.'));}
 }
 function exportCSV(){const header=['event_id','event_name','date','venue','sale_id','product','quantity','tasted_today','unit_price_usd','recorded_at','voided_at'];const rows=data.rows.map(r=>[event.id,event.name,event.date,event.venue,r.id,r.product,r.quantity,r.tasted?'Yes':'No / Unsure',r.unit_cents===null?'':(r.unit_cents/100).toFixed(2),r.created_at,r.voided_at||'']);const csv=[header,...rows].map(r=>r.map(v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n');downloads.save({filename:`rotundo-sales-${event.id}.csv`,data:new Blob([csv],{type:'text/csv;charset=utf-8'})});}
 function present(){
  const t=totals(),escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const metrics=[['Cocktails sold',t.cocktails],['Bottles sold',t.bottles],['Tasting-linked units',t.tasted],['Estimated retail sales',money(t.value)]];
  const slide=`<section class="dk-slide"><div class="dk-eyebrow">Event sales · Staff recorded</div><div class="dk-title">${escape(event.name)}</div><div class="dk-meta">${escape([event.date,event.venue].filter(Boolean).join(' · '))}</div><div class="dk-stats" style="display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-top:36px">${metrics.map(([label,value])=>`<div class="dk-stat"><div class="l">${label}</div><div class="v">${escape(value)}</div></div>`).join('')}</div><p style="font-size:18px;color:#6e6e73;margin-top:24px">Tasting-linked units are included in total sales. Retail value is an estimate, not brand revenue. ${t.unpriced?escape(t.unpriced)+' units have no recorded price.':''}</p><div class="dk-foot"><span>Rotundo Tequila · Proof+Market</span><span>Staff-recorded event sales</span></div></section>`;
  presentEvent([slide]);
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&mode==='sales')load();});
 return{update(e,list){const changed=event?.id!==e.id;event=e;feedback=list;if(changed){data=null;++generation;}updateVisibility();if(mode==='sales' && !document.activeElement?.closest('.sales-prices'))load();},chooseQR};
}
