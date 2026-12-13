import {drinkTotals} from './drink-pricing.js';
import {eventSubtitle} from './event-subtitle.js';
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:Number.isInteger(cents/100)?0:2,maximumFractionDigits:2}).format(cents/100);
export function salesPresentationData(rows,prices,feedback){
 const sales=rows.filter(r=>!r.voided_at),drinks=sales.filter(r=>r.channel==='on_premise'),total=drinks.reduce((n,r)=>n+r.quantity,0),guests=feedback.length;
 const d=drinkTotals(sales,prices),value=d.value>0?d.value:null;
 const expressions=['blanco','reposado'].map(key=>({key,name:key==='blanco'?'Blanco':'Reposado',count:drinks.filter(r=>r.expression===key).reduce((n,r)=>n+r.quantity,0)})).filter(r=>r.count).sort((a,b)=>b.count-a.count);
 const unknown=drinks.some(r=>!['blanco','reposado'].includes(r.expression));
 const groups=d.groups.filter(g=>g.quantity).sort((a,b)=>b.quantity-a.quantity),top=unknown?[]:groups.filter(g=>g.quantity===groups[0]?.quantity);
 const bottles=sales.filter(r=>r.channel==='off_premise'),bottleCount=bottles.reduce((n,r)=>n+r.quantity,0),retail=bottles.reduce((n,r)=>n+(r.unit_cents||0)*r.quantity,0);
 const favorites=['Blanco','Reposado'].map(name=>({name,count:feedback.filter(r=>r.answers?.rimari_favorite==='Rimari '+name).length})).sort((a,b)=>b.count-a.count);
 const both=feedback.filter(r=>r.answers?.rimari_favorite==='Both equally').length;
 const favorite=favorites[0].count>Math.max(favorites[1].count,both)?favorites[0].name:null,leader=!unknown&&expressions.length&&expressions[0].count>(expressions[1]?.count||0)?expressions[0].name:null;
 const insight=favorite&&leader?(favorite===leader?`${favorite} was the favorite and the top seller.`:`Guests named ${favorite} their favorite, but ${leader} led the orders.`):'';
 return {empty:!sales.length,total,guests,value,expressions,top,bottleCount,retail,insight,cocktails:drinks.filter(r=>r.product==='cocktail').reduce((n,r)=>n+r.quantity,0),pours:drinks.filter(r=>r.product==='pour').reduce((n,r)=>n+r.quantity,0)};
}
export function salesPresentation(event,rows,prices,feedback,logo){
 const d=salesPresentationData(rows,prices,feedback),e=escape;
 const header=`<div class="dk-top"><div><div class="dk-eyebrow">Event sales</div><div class="dk-title">${e(event.name)}</div><div class="dk-meta">${e(eventSubtitle(event))}</div></div>${logo}</div>`;
 const footer=`<div class="dk-foot"><span>Tequila Rimari · Tasting survey by Proof+Market${d.value!==null?'<br>Drink sales estimated from event prices.':''}</span><span>1 of 1</span></div>`;
 if(d.empty)return `<section class="dk-slide dk-sales dk-sales-summary">${header}<p>No sales recorded for this event yet.</p>${footer}</section>`;
 const tiles=[];
 if(d.total&&d.guests)tiles.push(['Drinks per guest',(d.total/d.guests).toFixed(1),`${d.guests} guest${d.guests===1?'':'s'} at the tasting`]);
 if(d.value!==null&&d.guests)tiles.push(['Sales per guest',money(d.value/d.guests),'estimated drink sales']);
 if(d.top.length)tiles.push(['Top seller',d.top.length===1?d.top[0].label:'Tied top sellers',d.top.length===1?`${d.top[0].quantity} of ${d.total} drink${d.total===1?'':'s'}`:d.top.map(g=>g.label).join(' · ')]);
 if(d.bottleCount)tiles.push(['Store bottles',d.bottleCount,retailLabel()]);
 function retailLabel(){return d.retail>0?money(d.retail)+' at shelf price':'Shelf price not recorded';}
 const max=Math.max(1,...d.expressions.map(r=>r.count)),bars=d.expressions.map(r=>`<div class="dk-bar${r.count===max?' top':''}"><span class="lb">Rimari ${r.name}</span><span class="t"><span class="f" style="width:${r.count/max*100}%"></span></span><span class="n"><b>${r.count}</b>  ${Math.round(r.count/d.total*100)}%</span></div>`).join('');
 const serving=d.cocktails&&d.pours?`${d.cocktails} cocktail${d.cocktails===1?'':'s'} · ${d.pours} neat pour${d.pours===1?'':'s'}`:d.cocktails?'All cocktails':'All neat pours';
 const hero=d.total?`<div class="dk-card sales-hero"><div class="k">Rimari sold</div><div class="h"><em>${d.total} drink${d.total===1?'':'s'}</em>${d.value!==null?' · '+e(money(d.value))+' in drink sales':''}</div>${bars?'<div class="dk-bars">'+bars+'</div>':''}<p>${serving}</p></div>`:'';
 return `<section class="dk-slide dk-sales dk-sales-summary">${header}${hero}<div class="dk-stats">${tiles.map(([label,value,sub])=>`<div class="dk-stat"><div class="l">${label}</div><div class="v${label==='Top seller'?' sales-top-seller':''}">${e(value)}</div><div class="s">${e(sub)}</div></div>`).join('')}</div>${d.insight?'<p class="sales-insight">'+d.insight+'</p>':''}${footer}</section>`;
}
