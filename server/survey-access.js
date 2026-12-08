export const SURVEY_COOKIE = 'rimari_survey_access';
export const SURVEY_MAX_AGE = 8 * 60 * 60;
const encoder = new TextEncoder();
const hex = value => Array.from(new Uint8Array(value), x => x.toString(16).padStart(2,'0')).join('');
async function signature(env, payload) {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) throw new Error('Session secret unavailable');
  const key = await crypto.subtle.importKey('raw',encoder.encode(env.SESSION_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const passwordHash = hex(await crypto.subtle.digest('SHA-256',encoder.encode(env.SURVEY_PASSWORD)));
  return hex(await crypto.subtle.sign('HMAC',key,encoder.encode('rimari:survey:'+payload+':'+passwordHash)));
}
export async function issueSurveyToken(env) {
  const payload = `${Date.now()+SURVEY_MAX_AGE*1000}:${crypto.randomUUID().replaceAll('-','')}`;
  return payload+'.'+await signature(env,payload);
}
export async function hasSurveyAccess(request,env) {
  if (!env.SURVEY_PASSWORD) return true;
  const cookie = request.headers.get('Cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(SURVEY_COOKIE+'='))?.slice(SURVEY_COOKIE.length+1);
  if (!cookie || cookie.length>200) return false;
  const parts=cookie.split('.');
  if (parts.length!==2 || !/^\d+:[a-f0-9]{32}$/.test(parts[0]) || !/^[a-f0-9]{64}$/.test(parts[1])) return false;
  const expiry=Number(parts[0].split(':')[0]);
  if (expiry<=Date.now() || expiry>Date.now()+SURVEY_MAX_AGE*1000+60000) return false;
  const expected=await signature(env,parts[0]);
  let diff=0;for(let i=0;i<expected.length;i++) diff|=expected.charCodeAt(i)^parts[1].charCodeAt(i);
  return diff===0;
}

// A QR invitation grants survey access only. It never carries a password or an admin session.
// Changing the survey password revokes previously shared invitations.
export async function issueSurveyInvite(env,eventId) {
  return env.SURVEY_PASSWORD ? signature(env,'invite:'+eventId) : '';
}
export async function hasSurveyInvite(url,env) {
  const eventId=url.searchParams.get('e'),token=url.searchParams.get('invite');
  if(!eventId || !/^[a-zA-Z0-9_-]{1,100}$/.test(eventId) || !token || !/^[a-f0-9]{64}$/.test(token))return false;
  const expected=await issueSurveyInvite(env,eventId);
  let diff=expected.length^token.length;for(let i=0;i<expected.length;i++)diff|=expected.charCodeAt(i)^token.charCodeAt(i);
  return diff===0;
}
