const fields={blanco_cocktail:'blanco_cocktail_price',blanco_pour:'blanco_neat_price',reposado_cocktail:'reposado_cocktail_price',reposado_pour:'reposado_neat_price'};
export async function readDrinkPrices(env,event){
 const row=await env.DB.prepare('SELECT blanco_cocktail_price,blanco_neat_price,reposado_cocktail_price,reposado_neat_price FROM events WHERE brand_id=? AND id=?').bind('rimari',event).first();
 return Object.fromEntries(Object.entries(fields).map(([key,col])=>[key,row?.[col]??null]));
}
export async function saveDrinkPrices(request,env,event){
 if(!request.headers.get('Content-Type')?.startsWith('application/json'))return response({error:'JSON required'},415);
 let body;try{const text=await request.text();if(text.length>4096)return response({error:'Request too large'},413);body=JSON.parse(text);}catch{return response({error:'Invalid drink prices'},400);}
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!Object.hasOwn(fields,k)))return response({error:'Invalid drink prices'},400);
 const current=await readDrinkPrices(env,event);
 const values=Object.keys(fields).map(key=>!Object.hasOwn(body,key)?current[key]:body[key]===''?null:body[key]);
 if(values.some(v=>v!==null&&(!Number.isInteger(v)||v<0||v>99999)))return response({error:'Use prices from 0 to 999.99 or leave blank'},400);
 await env.DB.prepare('UPDATE events SET blanco_cocktail_price=?,blanco_neat_price=?,reposado_cocktail_price=?,reposado_neat_price=? WHERE brand_id=? AND id=?').bind(...values,'rimari',event).run();
 return response({ok:true});
}
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
