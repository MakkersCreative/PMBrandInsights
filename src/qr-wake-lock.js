// Keep QR screens awake where supported, without blocking unsupported browsers.
export function keepQRScreenAwake(dialog){
 let lock=null,pending=false;
 async function sync(){
  if(!dialog.open||document.visibilityState!=='visible'){const old=lock;lock=null;try{await old?.release();}catch{}return;}
  if(lock||pending||!navigator.wakeLock)return;
  pending=true;
  try{const next=await navigator.wakeLock.request('screen');if(!dialog.open||document.visibilityState!=='visible')await next.release();else{lock=next;next.addEventListener('release',()=>{if(lock===next)lock=null;});}}catch{}finally{pending=false;}
 }
 new MutationObserver(sync).observe(dialog,{attributes:true,attributeFilter:['open']});
 dialog.addEventListener('close',sync);document.addEventListener('visibilitychange',sync);
}
