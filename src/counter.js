import brand from './brands/rimari.json';
import {api} from './db.js';
import {staffCounter} from './sales.js';
import './prototype.css';
import './routes.css';
import './sales.css';
import './rep-access.css';
const theme=document.createElement('style');theme.textContent=brand.themeCSS;document.head.append(theme);
async function open(){
 const admin=location.pathname.startsWith('/admin/'),session=await api('/api/admin/session').catch(()=>null);
 if(!session){location.replace((admin?'/admin':'/rep/')+'?next='+encodeURIComponent(location.pathname+location.search));return;}
 const token=new URLSearchParams(location.hash.slice(1)).get('token');
 if(token){await staffCounter(token);return;}
 try{
  const e=new URLSearchParams(location.search).get('e'),event=await api((admin?'/api/admin/event':'/api/rep/event')+(e?'?e='+encodeURIComponent(e):''));
  const access=await api('/api/admin/sales/access?event='+encodeURIComponent(event.id),{method:'POST',body:{}});
  history.replaceState(null,'',location.pathname+location.search+'#token='+encodeURIComponent(access.token));await staffCounter(access.token);
 }catch{document.body.innerHTML='<main class="login"><h1>Sales counter unavailable</h1><p>Check your assigned event and reload to try again.</p><a href="'+(admin?'/admin':'/rep/')+'">'+(admin?'Back to Dashboard':'Back to Rep Home')+'</a></main>';}
}
open();
