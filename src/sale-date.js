export const displaySaleDate=(sale,event)=>sale.sale_date||event.date;
export function saleDateLabel(sale,event){
 const date=displaySaleDate(sale,event),day=new Date(date+'T12:00:00'),entered=new Date(sale.created_at);
 if(Number.isNaN(day.getTime()))return '';
 const label=day.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
 if(Number.isNaN(entered.getTime()))return label;
 const enteredDate=[entered.getFullYear(),String(entered.getMonth()+1).padStart(2,'0'),String(entered.getDate()).padStart(2,'0')].join('-');
 return label+' · '+(enteredDate===date?entered.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}):'added '+entered.toLocaleDateString('en-US',{month:'short',day:'numeric',...(entered.getFullYear()!==day.getFullYear()?{year:'numeric'}:{})}));
}
export const compareSaleDates=event=>(a,b)=>(displaySaleDate(b,event)||'').localeCompare(displaySaleDate(a,event)||'')||b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id);
