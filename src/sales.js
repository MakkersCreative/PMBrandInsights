import {displaySaleDate,saleDateLabel,compareSaleDates} from './sale-date.js';
import {salesPresentation} from './sales-presentation.js';
import {drinkPriceLabels,hasDrinkPrices,drinkUnitPrice,drinkTotals} from './drink-pricing.js';
import {eventSubtitle} from "./event-subtitle.js";
import "./rep-navigation.css";
import {api,downloads} from './db.js';
const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const button=(text,fn,cls='btn ghost')=>{const b=node('button',cls,text.replace(/\b[a-z]/g,c=>c.toUpperCase()));b.type='button';b.onclick=fn;return b;};
const uid=()=>crypto.randomUUID().replaceAll('-','');
const money=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
const names={blanco:'Blanco Bottle',reposado:'Reposado Bottle',cocktail:'Cocktail',pour:'Neat Pour'};
const expressions={blanco:'Blanco',reposado:'Reposado'};
const saleLabel=r=>r.channel==='on_premise'?(expressions[r.expression]||'Expression Not Recorded')+' · '+names[r.product]:names[r.product];
const channels={off_premise:'Off-premise',on_premise:'On-premise'};
function message(error){if(error.status===403&&error.detail&&/sign in|assigned|your own/i.test(error.detail))return error.detail;return error.status===409?'This entry conflicts with an existing sale. Refresh the counter before recording another.':error.status===403?'Staff access expired or reset. Ask the event manager for a new QR code.':'Couldn’t connect. Try again; a retry won’t count the sale twice.';}
function bottlePriceForm(prices,onSave){
 const form=node('form','sales-prices bottle-prices');form.append(node('h3',null,'Bottle Prices'),node('p','sub','Shelf price per bottle, before tax. Used only for store bottle sales. New prices apply to future entries.'));
 for(const [key,name]of Object.entries(expressions)){const label=node('label',null,name+' Bottle Price'),input=node('input');input.name=key;input.type='number';input.inputMode='decimal';input.min='0';input.max='10000';input.step='0.01';input.placeholder='Not set';input.value=prices[key]==null?'':(prices[key]/100).toFixed(2);label.append(input);form.append(label);}
 const save=button('Save Bottle Prices',()=>{},'btn sales-primary');save.type='submit';const notice=node('p','sales-price-status');notice.setAttribute('role','status');form.append(save,notice);
 form.onsubmit=async e=>{e.preventDefault();save.disabled=true;notice.textContent='Saving…';try{const values={};for(const key of Object.keys(expressions)){const value=form.elements[key].value;values[key]=value===''?null:Math.round(Number(value)*100);}await onSave(values);notice.textContent='Bottle prices saved. Future store sales will use these prices.';}catch{notice.textContent='Couldn’t save bottle prices. Please try again.';}finally{save.disabled=false;}};
 return form;
}
function drinkPriceForm(prices,onSave){
 const form=node('form','sales-prices drink-prices');form.append(node('p','sub','Optional prices estimate value for all recorded drinks in this event. Leave a price blank to keep quantity only.'));
 for(const [key,label]of Object.entries(drinkPriceLabels)){const row=node('label',null,label),input=node('input');input.name=key;input.type='number';input.inputMode='decimal';input.min='0';input.max='999.99';input.step='.01';input.placeholder='Not set';input.setAttribute('aria-label',label+' Price');input.value=prices?.[key]==null?'':(prices[key]/100).toFixed(2);const control=node('span','drink-price-input');control.append(node('span',null,'$'),input);row.append(control);form.append(row);}
 const save=button('Save Drink Prices',()=>{},'btn sales-primary');save.type='submit';const status=node('p','sales-price-status');status.setAttribute('role','status');form.append(save,status);
 form.onsubmit=async e=>{e.preventDefault();save.disabled=true;status.textContent='Saving…';try{const values=Object.fromEntries(Object.keys(drinkPriceLabels).map(key=>[key,form.elements[key].value===''?null:Math.round(Number(form.elements[key].value)*100)]));await onSave(values);status.textContent='Drink prices saved for this event.';}catch{status.textContent='Could not save drink prices. Please try again.';}finally{save.disabled=false;}};return form;
}
export async function staffCounter(token){
 document.body.replaceChildren();document.body.dataset.route='staff';
 const main=node('main','sales-counter');document.body.append(main);
 const owner=location.pathname.startsWith('/admin/'),back=node('a','sales-back rep-home-link',owner?'‹ Dashboard':'‹ Rep Home');back.href=owner?'/admin':'/rep/';
 const title=node('h1',null,'Rimari'),meta=node('p','sub'),status=node('p','sales-status');status.setAttribute('role','status');
 main.append(back,node('p','sales-eyebrow','RIMARI · EVENT SALES'),title,meta);
 const req=(path,options={})=>api('/api/staff/'+path,{...options,headers:{'X-Staff-Token':token}});
 let event;
 try{event=await req('event');title.textContent=event.name;meta.textContent=eventSubtitle(event);back.href=(owner?'/admin?e=':'/rep/?e=')+encodeURIComponent(event.id);if(event.rep)main.append(node('p','rep-account-note','Recording as '+event.rep.name));}catch(e){status.textContent=message(e);main.append(status,node('a','btn ghost',owner?'Open Dashboard':'Open Rep Home'));main.lastChild.href=owner?'/admin':'/rep/';return;}
 const key='rimari_sale_'+token;
 let confirming=false,confirmationTimer=null;
 function clearConfirmation(){clearTimeout(confirmationTimer);confirmationTimer=null;confirming=false;main.querySelector('.sales-actions button')?.classList.remove('sale-confirmed');updateAction();}
 let channel=/\b(bar|restaurant|beso|lounge|tavern|bistro)\b/i.test(event.venue||'')?'on_premise':null,expression=null,product=null,pending=null,busy=false,last=null;
 const card=node('section','counter-card');
 const channelGroup=node('div','sales-channels');channelGroup.setAttribute('role','group');channelGroup.setAttribute('aria-label','Purchase Location');
 const expressionGroup=node('div','sales-products');expressionGroup.setAttribute('role','group');expressionGroup.setAttribute('aria-label','Expression');
 const servingSection=node('section','sales-serving'),servings=node('div','sales-products');servings.setAttribute('role','group');servings.setAttribute('aria-label','Serving Type');servingSection.append(node('h2',null,'How was it served?'),servings);
 const expressionSection=node('section');const expressionTitle=node('h2');expressionSection.append(expressionTitle,expressionGroup);
 const priceSection=node('details','counter-prices');priceSection.id='bottlePrices';priceSection.append(node('summary',null,'Bottle Prices'));priceSection.open=false;
 const drinkSection=node('details','counter-prices');drinkSection.append(node('summary',null,'Optional Drink Prices'));let counterNote;const estimate=node('p','counter-drink-value');estimate.setAttribute('role','status');estimate.hidden=true;servingSection.append(drinkSection);
 function updateEstimate(){const unit=drinkUnitPrice({channel,expression,product},event.drink_prices);estimate.hidden=unit===null||!product;estimate.textContent=unit===null?'':`${input.value||1} × ${money(unit)} = ${money((Number(input.value)||1)*unit)}`;if(counterNote)counterNote.textContent=hasDrinkPrices(event.drink_prices)?'Optional drink value estimates recorded quantities using event prices. Store bottle value uses the saved shelf price. Undo is available for two minutes.':'Record completed purchases only. Store bottles use the saved shelf price; bar and restaurant drinks are counted without prices. Undo is available for two minutes.';}
 function ready(){return !!(channel&&expression&&product);}
 function updateAction(){
  const action=main.querySelector('.sales-actions button');if(!action)return;
  action.disabled=busy||confirming||!ready();action.classList.toggle('sale-ready',!busy&&!confirming&&ready());
  if(confirming)return;
  action.textContent=busy&&pending?'Recording…':!channel?'Choose Purchase Location':!expression?'Choose Expression':channel==='on_premise'&&!product?'Choose Serving':'Record Sale';
 }

 function sync(){
  channelGroup.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.channel===channel)));
  expressionTitle.textContent=channel==='off_premise'?'Which expression was purchased?':'Which expression was used?';
  expressionSection.hidden=!channel;servingSection.hidden=channel!=='on_premise'||!expression;priceSection.hidden=channel!=='off_premise';
  expressionGroup.replaceChildren();servings.replaceChildren();
  for(const [value,name]of Object.entries(expressions)){const b=button(name,()=>{clearConfirmation();expression=value;product=channel==='off_premise'?value:null;sync();});b.setAttribute('aria-pressed',String(expression===value));expressionGroup.append(b);}
  for(const [value,name]of [['cocktail','Cocktail'],['pour','Neat Pour']]){const b=button(name,()=>{clearConfirmation();product=value;sync();});b.setAttribute('aria-pressed',String(product===value));servings.append(b);}
  updateAction();updateEstimate();
 }
 for(const [value,name]of [['off_premise','Liquor Store / Bottle Shop'],['on_premise','Bar / Restaurant']]){const b=button(name,()=>{clearConfirmation();channel=value;expression=null;product=null;sync();});b.dataset.channel=value;channelGroup.append(b);}
 const qty=node('div','sales-quantity'),input=node('input');input.type='number';input.inputMode='numeric';input.min='1';input.max='99';input.value='1';input.setAttribute('aria-label','Quantity');
 const change=n=>{input.value=Math.min(99,Math.max(1,(Number(input.value)||1)+n));updateEstimate();};
 input.addEventListener('input',updateEstimate);
 const minus=button('−',()=>change(-1)),plus=button('+',()=>change(1));minus.setAttribute('aria-label','Decrease Quantity');plus.setAttribute('aria-label','Increase Quantity');qty.append(node('span',null,'Quantity'),minus,input,plus);
 const dateField=node('div','sales-date sales-prices'),dateLabel=node('label',null,'Sale date'),dateInput=node('input');dateInput.type='date';dateInput.value=event.date;dateInput.max=new Date().toISOString().slice(0,10);if(event.date)dateInput.min=new Date(Date.parse(event.date+'T12:00:00Z')-365*86400000).toISOString().slice(0,10);dateLabel.append(dateInput);dateField.append(dateLabel,node('p','sales-price-status','Defaults to the event date.'));
 const actions=node('div','sales-actions');
 const undo=button('Undo Last Sale',async()=>{if(!last||busy)return;clearConfirmation();delete status.dataset.state;busy=true;updateAction();undo.disabled=true;try{await req('undo',{method:'POST',body:{id:last}});status.textContent='Sale removed.';last=null;undo.hidden=true;}catch(e){status.textContent=e.status===409?'Undo is available for two minutes after recording.':message(e);}finally{busy=false;updateAction();undo.disabled=false;}});undo.hidden=true;
 function disable(value){busy=value;main.querySelectorAll('button,input').forEach(b=>b.disabled=value);updateAction();}
 const priceForm=bottlePriceForm(event.prices||{},async values=>{disable(true);try{await req('prices',{method:'PUT',body:values});event.prices=values;}finally{disable(false);}});priceSection.append(priceForm);
 drinkSection.append(drinkPriceForm(event.drink_prices,async values=>{disable(true);try{await req('drink-prices',{method:'PUT',body:values});event.drink_prices=values;updateEstimate();}finally{disable(false);}}));
 async function record(){
  if(busy||confirming)return;
  if(!pending&&!ready()){status.textContent='Choose the purchase location, expression, and serving type first.';return;}
  const quantity=Number(input.value);if(!Number.isInteger(quantity)||quantity<1||quantity>99){status.textContent='Choose a quantity from 1 to 99.';return;}
  if(pending&&!pending.expression&&expression)pending.expression=expression;
    if(!dateInput.value||!dateInput.checkValidity()){status.textContent='Choose a valid sale date, no later than today and within 365 days before the event.';dateInput.reportValidity();return;}
  pending ||= {id:uid(),product,expression,quantity,tasted:true,channel,sale_date:dateInput.value};
  try{sessionStorage.setItem(key,JSON.stringify(pending));}catch{}
  clearConfirmation();disable(true);delete status.dataset.state;status.textContent='Recording…';actions.firstChild.textContent='Recording…';
  try{
   const saved=await req('sales',{method:'POST',body:pending}),recorded={...pending,expression:saved.expression??null};last=recorded.id;
   const unit=drinkUnitPrice(recorded,event.drink_prices),label=saleLabel(recorded),confirmation=node('strong',null,`✓ ${recorded.quantity} × ${label} recorded.`);
   status.replaceChildren(confirmation);status.dataset.state='success';if(unit!==null)status.append(node('span','sales-confirm-value',`${money(unit*recorded.quantity)} added to estimated drink value.`));
   pending=null;try{sessionStorage.removeItem(key);}catch{}expression=null;product=null;input.value='1';drinkSection.open=false;confirming=true;sync();
   actions.firstChild.textContent=`✓ ${recorded.quantity} ${label.replace(' · ',' ')}${recorded.quantity===1?'':'s'} Recorded`;actions.firstChild.classList.add('sale-confirmed');
   confirmationTimer=setTimeout(clearConfirmation,1800);undo.hidden=false;
   requestAnimationFrame(()=>{status.setAttribute('tabindex','-1');status.focus({preventScroll:true});status.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});});
  }
  catch(e){actions.firstChild.textContent='Record Sale';status.textContent=e.status===400?'Choose a valid sale date, no later than today and within 365 days before the event.':message(e);}
  finally{disable(false);retry.hidden=!pending;actions.hidden=!!pending;undo.hidden=!!pending||!last;}
 }
 actions.append(button('Record Sale',record,'btn sales-primary'));actions.firstChild.disabled=true;
 const retry=button('Retry Unsaved Sale',record,'btn sales-primary');retry.hidden=true;
 try{pending=JSON.parse(sessionStorage.getItem(key));}catch{}
 if(pending){channel=pending.channel;expression=pending.expression||(channel==='off_premise'?pending.product:null);product=pending.product;input.value=pending.quantity;dateInput.value=pending.sale_date||event.date;actions.hidden=true;retry.hidden=false;status.textContent='One sale is waiting to save. Retry it before recording another.';}
 card.append(node('h2',null,'Where was it bought?'),channelGroup,expressionSection,servingSection,priceSection,qty,dateField,estimate,actions,retry,status,undo);counterNote=node('p','counter-note');main.append(card,counterNote);sync();
}
export function salesDashboard({report,body,canManage,qr,surveyLink,presentEvent,repId=null}){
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
 function updateVisibility(){exportAction.hidden=mode!=='sales';presentAction.hidden=mode!=='sales';exportAction.disabled=presentAction.disabled=!data;body.hidden=mode==='sales';panel.hidden=mode!=='sales';report.classList.toggle('sales-active',mode==='sales');report.classList.toggle('rep-sales-view',mode==='sales'&&!canManage);fb.setAttribute('aria-pressed',String(mode==='feedback'));sales.setAttribute('aria-pressed',String(mode==='sales'));}
 let refreshing=false;
 async function load(force=false){
  if(refreshing && !force)return;
  const seq=++generation,id=event?.id;if(!id||id==='unassigned'){panel.replaceChildren(node('p','notice','Create an event to begin recording sales.'));return;}
  if(!data)panel.replaceChildren(node('p','sub','Loading event sales…'));
  refreshing=true;
  try{const result=await api('/api/admin/sales?event='+encodeURIComponent(id));if(seq!==generation)return;data=result;updateVisibility();render();}
  catch(e){if(seq===generation)panel.replaceChildren(node('p','notice','Sales couldn’t be loaded. Check your connection.'),button('Try again',()=>load(true)));}finally{refreshing=false;}
 }
 function totals(){
  const rows=data.rows.filter(r=>!r.voided_at),store=rows.filter(r=>r.channel==='off_premise'),drinks=rows.filter(r=>r.channel==='on_premise');
  const unpriced=store.filter(r=>r.unit_cents===null).reduce((n,r)=>n+r.quantity,0),bottles=store.reduce((n,r)=>n+r.quantity,0),value=store.reduce((n,r)=>n+(r.unit_cents||0)*r.quantity,0);
  return {rows,store,drinks,bottles,value,unpriced,valueLabel:unpriced&&unpriced===bottles?'—':money(value),cocktails:drinks.filter(r=>r.product==='cocktail').reduce((n,r)=>n+r.quantity,0),pours:drinks.filter(r=>r.product==='pour').reduce((n,r)=>n+r.quantity,0),tasted:rows.filter(r=>r.tasted).reduce((n,r)=>n+r.quantity,0)};
 }
 function render(){
  panel.replaceChildren();const t=totals(),kpis=node('div','kpis');
  for(const [label,value] of [['Store Bottles Sold',t.bottles],['Bottle Retail Sales',t.valueLabel],['Neat Pours Sold',t.pours],['Cocktails Sold',t.cocktails]]){const c=node('div','card');c.append(node('p','sub',label),node('h2',null,String(value)));kpis.append(c);}
  panel.append(kpis,node('p','sub','Store bottle value uses the shelf price recorded at the time of sale, before tax. '+(hasDrinkPrices(data.drink_prices)?'Optional drink value is estimated separately.':'Drinks are counted by expression and serving type, without prices.')+' This is retail sales value, not brand revenue.'+(t.unpriced?` ${t.unpriced} store ${t.unpriced===1?'bottle has':'bottles have'} no recorded price and ${t.unpriced===1?'is':'are'} excluded from the value.`:'')));
  if(hasDrinkPrices(data.drink_prices)){
   const d=drinkTotals(data.rows,data.drink_prices),c=node('section','card drink-value-card');c.append(node('h3',null,'Estimated Drink Value'),node('h2',null,d.value===null?'No priced drinks recorded yet':money(d.value)),node('p','sub','Recorded quantity multiplied by the optional event price. This is an estimate, not brand revenue.'));
   const table=node('table','drink-value-table'),head=node('tr');for(const name of ['Serving','Price','Qty','Value'])head.append(node('th',null,name));const thead=node('thead');thead.append(head);table.append(thead);const tbody=node('tbody');
   for(const g of d.groups.filter(g=>g.unit!==null||g.quantity)){const row=node('tr');row.append(node('th',null,g.label),node('td',null,g.unit===null?'Not set':money(g.unit)),node('td',null,String(g.quantity)),node('td',null,g.value===null?'Not priced':money(g.value)));tbody.append(row);}table.append(tbody);c.append(table);
   if(d.unpriced)c.append(node('p','sub',`${d.unpriced} drink${d.unpriced===1?' has':'s have'} no matching price and ${d.unpriced===1?'is':'are'} excluded.`));panel.append(c);
  }
  const split=node('div','sales-channel-summary');
  for(const [channel,label]of Object.entries(channels)){const rows=t.rows.filter(r=>r.channel===channel),units=rows.reduce((n,r)=>n+r.quantity,0),c=node('div','card');c.append(node('h3',null,label),node('p','sales-channel-total',String(units)+' units'),node('p','sub',channel==='off_premise'?'Liquor stores & bottle shops · '+t.valueLabel:(hasDrinkPrices(data.drink_prices)&&drinkTotals(data.rows,data.drink_prices).value!==null?'Restaurants & bars · '+money(drinkTotals(data.rows,data.drink_prices).value)+' estimated':'Restaurants & bars · Unit counts only')));split.append(c);}panel.append(split);
  const breakdown=node('section','card sales-expression-summary');breakdown.append(node('h3',null,'On-Premise By Expression'));
  const table=node('table');const head=node('tr');for(const label of ['Expression','Cocktails','Neat Pours'])head.append(node('th',null,label));const thead=node('thead');thead.append(head);table.append(thead);const tbody=node('tbody');
  for(const [value,label]of [...Object.entries(expressions),[null,'Not Recorded']]){const rows=t.drinks.filter(r=>r.expression===value||(!r.expression&&value===null));if(value===null&&!rows.length)continue;const tr=node('tr');tr.append(node('th',null,label));for(const product of ['cocktail','pour'])tr.append(node('td',null,String(rows.filter(r=>r.product===product).reduce((n,r)=>n+r.quantity,0))));tbody.append(tr);}table.append(tbody);breakdown.append(table);panel.append(breakdown);
  if(canManage){
  const controls=node('div','btnrow');
  controls.append(button('Open Sales Counter',()=>openCounter()));
  const refresh=button('Refresh sales',()=>load(true),'btn ghost sales-refresh');
  panel.append(controls);
  const prices=button('Set Bottle Prices',()=>{const {content}=sheet('Bottle Prices');content.append(bottlePriceForm(data.prices,async values=>{await api('/api/admin/sales/prices?event='+event.id,{method:'PUT',body:values});await load();}));},'btn ghost sales-price-button');controls.append(prices);
  controls.append(refresh);
  controls.append(button('Set Drink Prices',()=>{const {content}=sheet('Optional Drink Prices');content.append(drinkPriceForm(data.drink_prices,async values=>{await api('/api/admin/sales/drink-prices?event='+event.id,{method:'PUT',body:values});await load();}));},'btn ghost sales-price-button'));
  }
  const recent=node('div','card sales-history');recent.append(node('h3',null,'Recent sales'));
  if(!t.rows.length)recent.append(node('p','sub','No sales recorded for this event yet.'));
  for(const r of [...t.rows].sort(compareSaleDates(event)).slice(0,30)){const line=node('div','sales-line'),edit=button('Edit date',()=>editDate(r),'sales-edit-date');edit.textContent='Edit date';line.title=channels[r.channel]+' · '+(r.tasted?'Tasting linked':'No / Unsure');edit.hidden=!!repId&&(r.rep_id!==repId||r.owner_rep_id!==repId);line.append(node('strong',null,`${r.quantity} × ${saleLabel(r)}`),node('span','sub',saleDateLabel(r,event)),edit,node('span','sub sales-attribution',`${r.recorded_by==='Recorded before rep accounts'?r.recorded_by:'Recorded by '+(r.recorded_by||r.rep_name||'Recorded before rep accounts')} · Managed by ${r.owner_name||'Brand Admin'}`));recent.append(line);}panel.append(recent);
 }
 function editDate(sale){
  const {d,content}=sheet('Edit date'),form=node('form','sales-prices'),label=node('label',null,'Sale date'),input=node('input');input.type='date';input.required=true;input.value=displaySaleDate(sale,event);input.max=new Date().toISOString().slice(0,10);if(event.date)input.min=new Date(Date.parse(event.date+'T12:00:00Z')-365*86400000).toISOString().slice(0,10);label.append(input);
  const save=button('Save date',()=>{},'btn sales-primary');save.type='submit';const status=node('p','sales-price-status');status.setAttribute('role','status');form.append(label,save,status);content.append(form);
  form.onsubmit=async ev=>{ev.preventDefault();save.disabled=true;try{await api('/api/admin/sales/date?event='+encodeURIComponent(event.id),{method:'PATCH',body:{id:sale.id,sale_date:input.value}});d.close();await load(true);}catch(error){status.textContent=error.status===400?'Choose a valid sale date, no later than today and within 365 days before the event.':'Could not save the date. Please try again.';}finally{save.disabled=false;}};
 }
 async function access(reset=false){return api('/api/admin/sales/access?event='+event.id,{method:'POST',body:{reset}});}
 const staffURL=token=>location.origin+(canManage?'/admin/sales/':'/rep/sales/')+'#token='+encodeURIComponent(token);
 async function openCounter(){try{const a=await access();location.assign(staffURL(a.token));}catch{alert('Couldn’t open the counter. Try again.');}}
 function sheet(title){const d=node('dialog','sales-sheet'),h=node('h2',null,title),content=node('div');d.append(h,content,button('Close',()=>d.close()));document.body.append(d);d.addEventListener('close',()=>d.remove());d.showModal();return{d,content};}
 function chooseQR(){const {content}=sheet('Create QR Code');content.append(button('Customer Survey · For guests',()=>showQR('customer',content)),button('Admin Sales Counter',()=>showQR('staff',content)));}
 async function showQR(type,content){
  const selected={...event};content.replaceChildren(node('p','sub','Preparing QR code…'));
  try{const a=type==='staff'?await access():null,link=a?staffURL(a.token):surveyLink(selected),label=a?'BRAND ADMIN · RECORD SALES':'SCAN TO GIVE FEEDBACK';
   const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=1250;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,1000,1250);ctx.fillStyle=a?'#b16d12':'#00666b';ctx.textAlign='center';ctx.font='bold 35px sans-serif';ctx.fillText(label,500,75);ctx.fillStyle='#151515';ctx.font='30px sans-serif';ctx.fillText(selected.name||'Rimari event',500,140,900);ctx.font='24px sans-serif';ctx.fillText([selected.date,selected.venue].filter(Boolean).join(' · '),500,190,900);const q=qr(document.createElement('canvas'),link,12,4);ctx.drawImage(q,100,230,800,800);ctx.font='24px sans-serif';ctx.fillText(a?'Brand admin sign in required':'Rimari Tequila · Customer Survey',500,1120);
   const download=()=>canvas.toBlob(async blob=>{const file=new File([blob],`rimari-${type}-${selected.id}.png`,{type:'image/png'});if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file],title:label});return;}catch(e){if(e.name==='AbortError')return;}}await downloads.save({filename:file.name,data:blob});},'image/png');
   content.replaceChildren(node('p','sub',label),canvas,button('Share / Download QR',download),button('Copy link',async()=>{try{await navigator.clipboard.writeText(link);}catch{alert('Copy unavailable. Use Share / Download QR.');}}));
   if(a)content.append(node('p','sub','This code requires the brand admin session. Reps record sales from their own Rep Home.'),button('Reset Counter Links',async()=>{if(!confirm('Invalidate all existing counter links for this event?'))return;await access(true);await showQR(type,content);}));
  }catch{content.replaceChildren(node('p','sub','Couldn’t create QR code. Try again.'));}
 }
 function exportCSV(){const header=['event_id','event_name','date','venue','sale_id','product','quantity','tasted_today','unit_price_usd','recorded_at','voided_at','purchase_location','expression','event_drink_price_usd','estimated_drink_value_usd','sale_date','rep_id','rep_name','brand_review','recorded_by','current_owner_id','current_owner_name'];const rows=data.rows.map(r=>[event.id,event.name,event.date,event.venue,r.id,r.product,r.quantity,r.tasted?'Yes':'No / Unsure',r.channel!=='off_premise'||r.unit_cents===null?'':(r.unit_cents/100).toFixed(2),r.created_at,r.voided_at||'',channels[r.channel],expressions[r.expression]||'Not Recorded',drinkUnitPrice(r,data.drink_prices)===null?'':(drinkUnitPrice(r,data.drink_prices)/100).toFixed(2),r.voided_at||drinkUnitPrice(r,data.drink_prices)===null?'':(drinkUnitPrice(r,data.drink_prices)*r.quantity/100).toFixed(2),displaySaleDate(r,event),r.rep_id||'',r.rep_name||'Legacy / shared entry',r.review_status||'unreviewed',r.recorded_by||r.rep_name||'Recorded before rep accounts',r.owner_rep_id||'',r.owner_name||'Brand Admin']);const csv=[header,...rows].map(r=>r.map(v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n');downloads.save({filename:`rimari-sales-${event.id}.csv`,data:new Blob([csv],{type:'text/csv;charset=utf-8'})});}
 function present(){
  const mark=document.getElementById('mark');
  const logo=mark?'<div class="dk-brand"><svg class="dk-brand-mark" viewBox="40 45 300 265" aria-hidden="true">'+mark.innerHTML+'</svg><span>TEQUILA RIMARI</span></div>':'';
  presentEvent([salesPresentation(event,data.rows,data.drink_prices,feedback,logo)]);
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&mode==='sales')load();});
 return{update(e,list){const changed=event?.id!==e.id;event=e;feedback=list;if(changed){data=null;++generation;refreshing=false;}updateVisibility();if(mode==='sales' && !document.activeElement?.closest('.sales-prices'))load();},chooseQR};
}
