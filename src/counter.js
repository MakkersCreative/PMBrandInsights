import brand from './brands/rimari.json';
import {api} from './db.js';
import {repSignIn,personalLoginRequired} from './rep-access.js';
import {staffCounter} from './sales.js';
import './prototype.css';
import './routes.css';
import './sales.css';
const theme=document.createElement('style');theme.textContent=brand.themeCSS;document.head.append(theme);
async function open(){
 const token=new URLSearchParams(location.hash.slice(1)).get('token');
 if(token){await staffCounter(token);return;}
 const session=await api('/api/admin/session').catch(()=>null);
 if(!session){
  if(await personalLoginRequired()){document.body.innerHTML=brand.symbols+'<main class="login"><svg class="mark" aria-hidden="true"><use href="#mark"/></svg><div id="individualSignIn"></div></main>';repSignIn(document.getElementById('individualSignIn'));return;}
  document.body.innerHTML=brand.symbols+'<main class="login sales-login"><svg class="mark" aria-hidden="true"><use href="#mark"/></svg><p class="sales-eyebrow">RIMARI · EVENT SALES</p><h1>Every pour. Every purchase.</h1><p>Sign in to record sales for your tasting.</p><form id="counterLogin"><label for="password">Rep password</label><input id="password" type="password" autocomplete="current-password" autocapitalize="none" spellcheck="false" required><button class="btn" type="submit">Open Sales Counter</button><p id="counterError" role="alert"></p></form><a class="sales-back" href="/rep/">‹ Tasting home</a></main>';
  document.getElementById('counterLogin').onsubmit=async e=>{e.preventDefault();const button=e.target.querySelector('button');button.disabled=true;try{await api('/api/admin/login',{method:'POST',body:{password:document.getElementById('password').value,access:'viewer'}});await open();}catch(error){document.getElementById('counterError').textContent=error.status===401?'That password wasn’t recognized. Please try again.':error.status===429?'Too many attempts. Please try again in a few minutes.':'Couldn’t connect. Please try again.';}finally{button.disabled=false;}};
  return;
 }
 try{
  const e=new URLSearchParams(location.search).get('e');const event=await api('/api/rep/event'+(e?'?e='+encodeURIComponent(e):''));
  const access=await api('/api/admin/sales/access?event='+encodeURIComponent(event.id),{method:'POST',body:{}});
  history.replaceState(null,'',location.pathname+location.search+'#token='+encodeURIComponent(access.token));
  await staffCounter(access.token);
 }catch{
  document.body.innerHTML='<main class="login"><h1>Sales counter unavailable</h1><p>Check your connection, then reload to try again.</p><a href="/rep/">Back to tasting home</a></main>';
 }
}
open();
