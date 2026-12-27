import {request as client,test,expect} from '@playwright/test';
export async function personalRep(target,events=['rimari_first']){
 const owner=await client.newContext({baseURL:test.info().project.use.baseURL});
 try{
  expect((await owner.post('/api/admin/login',{data:{password:process.env.ADMIN_PASSWORD||'local-smoke-test-password'}})).status()).toBe(200);
  const email=crypto.randomUUID()+'@example.com',password='a private rep testing passphrase';
  const response=await owner.post('/api/admin/reps',{data:{name:'Test Rep',email,event_ids:events}});expect(response.status()).toBe(201);const info=await response.json(),token=new URLSearchParams(new URL(info.setup_url).hash.slice(1)).get('setup');
  await target.post('/api/admin/logout',{data:{}});expect((await target.post('/api/rep-account/activate',{data:{token,password}})).status()).toBe(200);
  return {...info,email,password};
 }finally{await owner.dispose();}
}
