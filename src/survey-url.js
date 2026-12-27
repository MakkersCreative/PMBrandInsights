export function surveyURL(value,origin=location.origin){
 const saved=new URL(value||'/survey/',origin),url=new URL('/survey/',origin);
 if(url.hostname==='rimarirep.proofandmarket.com')url.hostname='rimaritequila.proofandmarket.com';
 url.search=saved.search;url.hash=saved.hash;return url;
}
