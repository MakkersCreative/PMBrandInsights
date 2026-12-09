import {keepQRScreenAwake} from "./qr-wake-lock.js";
import brand from './brands/rimari.json';
import {qrcode} from './qr.js';
import {api,downloads} from './db.js';
import './rep.css';
document.body.innerHTML=brand.symbols+`<main class="handoff"><header><svg class="mark" aria-hidden="true"><use href="#mark"/></svg><p class="eyebrow">TEQUILA</p><h1>Rimari</h1><p class="tagline">A beautiful dream in every sip.</p></header><section class="rep-panel" aria-labelledby="repTitle"><p class="eyebrow">YOUR TASTING, AT A TAP</p><h2 id="repTitle">Ready for a little Rimari?</h2><div id="eventInfo" role="status"><h3 id="repEventName">Loading your event…</h3><p id="repEventMeta"></p></div><button id="showQR" disabled>Show Survey QR Code <span aria-hidden="true">↗</span></button><a id="dashboard" class="secondary" aria-disabled="true">View Dashboard <span aria-hidden="true">↗</span></a><a id="recordSales" class="secondary" aria-disabled="true">Record Sales <span aria-hidden="true">↗</span></a><p class="access-note">Live results · CSV export · Share & present insights<br>Dashboard & sales use your rep password.</p><button id="retry" class="text-button" hidden>Try Again</button></section></main><dialog id="qrDialog" aria-labelledby="qrTitle"><button id="closeQR" class="close" aria-label="Close QR Code">×</button><svg class="mark" aria-hidden="true"><use href="#mark"/></svg><h2 id="qrTitle">Scan. Sip. Share.</h2><p>Tell us what you think of Rimari.</p><canvas id="qr" role="img" aria-label="QR Code for the tasting survey"></canvas><a id="surveyLink">Open Survey</a><div class="qr-actions"><button id="shareQR">Share QR Code</button><button id="copyLink" class="secondary">Copy Survey Link</button></div><p id="qrStatus" role="status"></p></dialog>`;
keepQRScreenAwake(document.getElementById('qrDialog'));
const $=id=>document.getElementById(id);let surveyURL,eventName;
async function load(){
 $('retry').hidden=true;
 try{
 const e=new URLSearchParams(location.search).get('e');
 const event=await api('/api/rep/event'+(e?'?e='+encodeURIComponent(e):''));
 eventName=event.name||'Rimari Tasting';
 $('repEventName').textContent=eventName;
 $('repEventMeta').textContent=[event.venue,event.date?new Date(event.date+'T12:00:00').toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'}):''].filter(Boolean).join(' · ');
 const url=new URL('/',location.hostname==='rimarirep.proofandmarket.com'?brand.surveyBase:location.origin);url.searchParams.set('e',event.id);if(event.survey_invite)url.searchParams.set('invite',event.survey_invite);surveyURL=url.href;
 const dashboard=new URL('/admin/rep',location.origin);dashboard.searchParams.set('e',event.id);$('dashboard').href=dashboard.href;$('dashboard').removeAttribute('aria-disabled');const counter=new URL('/sales/',location.origin);counter.searchParams.set('e',event.id);$('recordSales').href=counter.href;$('recordSales').removeAttribute('aria-disabled');$('showQR').disabled=false;
 $('surveyLink').href=surveyURL;
 const q=qrcode(0,'M');q.addData(surveyURL);q.make();const n=q.getModuleCount(),scale=12,margin=4,canvas=$('qr');canvas.width=canvas.height=(n+margin*2)*scale;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#000';for(let row=0;row<n;row++)for(let col=0;col<n;col++)if(q.isDark(row,col))ctx.fillRect((col+margin)*scale,(row+margin)*scale,scale,scale);
 }catch{$('repEventName').textContent='Your event could not load.';$('repEventMeta').textContent='Check your connection and try again.';$('retry').hidden=false;}
}
$('retry').onclick=load;
$('showQR').onclick=()=>{$('qrStatus').textContent='';$('qrDialog').showModal();};
$('closeQR').onclick=()=>$('qrDialog').close();
$('qrDialog').addEventListener('click',event=>{if(event.target===$('qrDialog')){const r=$('qrDialog').getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)$('qrDialog').close();}});
$('copyLink').onclick=async()=>{try{await navigator.clipboard.writeText(surveyURL);$('qrStatus').textContent='Survey link copied.';}catch{$('qrStatus').textContent='Touch and hold Open survey to copy the link.';}};
$('shareQR').onclick=async()=>{try{const blob=await new Promise(resolve=>$('qr').toBlob(resolve,'image/png'));const file=new File([blob],'Rimari-Survey-QR-Code.png',{type:'image/png'});if(navigator.share&&navigator.canShare?.({files:[file]}))await navigator.share({title:eventName,files:[file]});else await downloads.save({filename:file.name,data:blob});}catch(error){if(error.name!=='AbortError')$('qrStatus').textContent='Could not share. You can take a screenshot of this QR Code.';}};
load();
