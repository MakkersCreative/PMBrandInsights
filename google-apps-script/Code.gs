/* Rimari outbound-only sender. No mailbox reads. Set BRIDGE_SECRET and EMAIL_FROM in Script Properties. */
function authorizeSender(){
 const result={account:Session.getEffectiveUser().getEmail(),remainingRecipients:MailApp.getRemainingDailyQuota()};
 console.log(JSON.stringify(result));return result;
}
function doGet(){return ContentService.createTextOutput('Rimari email sender. Requests must come from the event platform.');}
function doPost(e){
 const output=value=>ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
 const properties=PropertiesService.getScriptProperties(),expected=properties.getProperty('BRIDGE_SECRET');
 let b;try{b=JSON.parse(e.postData.contents);}catch{return output({ok:false});}if(!b||typeof b!=='object'||Array.isArray(b))return output({ok:false});
 let diff=(expected||'').length^String(b.secret||'').length;for(let i=0;i<(expected||'').length;i++)diff|=expected.charCodeAt(i)^String(b.secret||'').charCodeAt(i);
 if(!expected||expected.length<32||diff)return output({ok:false});
 const from=properties.getProperty('EMAIL_FROM');
 if(!from||String(b.from).toLowerCase()!==from.toLowerCase()||Session.getEffectiveUser().getEmail().toLowerCase()!==from.toLowerCase())return output({ok:false});
 if(typeof b.subject!=='string'||!b.subject||b.subject.length>160||/[\r\n]/.test(b.subject)||!Array.isArray(b.recipients)||b.recipients.length>10)return output({ok:false});
 for(const r of b.recipients)if(!/^[a-f0-9]{64}$/.test(r.id)||typeof r.email!=='string'||!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(r.email)||typeof r.body!=='string'||r.body.length>10000)return output({ok:false});
 const lock=LockService.getScriptLock();if(!lock.tryLock(25000))return output({ok:false});
 try{
  let quota=MailApp.getRemainingDailyQuota();const results=[];
  for(const recipient of b.recipients){const key='delivery:'+recipient.id;let saved;try{saved=JSON.parse(properties.getProperty(key)||'null');}catch{}
   if(saved){results.push({id:recipient.id,status:saved.status==='sent'?'sent':'review'});continue;}
   if(quota<=0){results.push({id:recipient.id,status:'quota'});continue;}
   // A crash between sending and confirmation is held for review, never blindly resent.
   properties.setProperty(key,JSON.stringify({status:'processing',at:Date.now()}));
   try{MailApp.sendEmail({to:recipient.email,subject:b.subject,body:recipient.body,name:'Tequila Rimari',replyTo:from});properties.setProperty(key,JSON.stringify({status:'sent',at:Date.now()}));results.push({id:recipient.id,status:'sent'});quota--;}
   catch{properties.setProperty(key,JSON.stringify({status:'review',at:Date.now()}));results.push({id:recipient.id,status:'review'});}
  }
  const cutoff=Date.now()-45*86400000;for(const [key,value]of Object.entries(properties.getProperties()))if(key.startsWith('delivery:')){try{if(JSON.parse(value).at<cutoff)properties.deleteProperty(key);}catch{}}
  return output({ok:true,results,remainingRecipients:quota});
 }finally{lock.releaseLock();}
}
