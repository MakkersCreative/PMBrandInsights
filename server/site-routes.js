export const PRIMARY_HOST='rimaritequila.proofandmarket.com';
export const OLD_REP_HOST='rimarirep.proofandmarket.com';
export function pageDestination(source){
 const url=new URL(source),old=url.hostname===OLD_REP_HOST;
 if(old)url.hostname=PRIMARY_HOST;
 if(/^\/admin\/rep(?:\/|$)/.test(url.pathname))url.pathname='/rep/dashboard/';
 else if(/^\/sales(?:\/|$)/.test(url.pathname))url.pathname='/rep/sales/';
 else if(url.pathname==='/'||url.pathname==='/index.html')url.pathname=old&&!url.searchParams.has('invite')?'/rep/':'/survey/';
 return url.href===new URL(source).href?null:url;
}
