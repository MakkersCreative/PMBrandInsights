export const drinkPriceLabels={blanco_cocktail:'Blanco Cocktail',blanco_pour:'Blanco Neat Pour',reposado_cocktail:'Reposado Cocktail',reposado_pour:'Reposado Neat Pour'};
export const hasDrinkPrices=prices=>Object.keys(drinkPriceLabels).some(key=>prices?.[key]!=null);
export function drinkUnitPrice(sale,prices){if(sale.channel!=='on_premise'||!['blanco','reposado'].includes(sale.expression)||!['cocktail','pour'].includes(sale.product))return null;return prices?.[sale.expression+'_'+sale.product]??null;}
export function drinkTotals(rows,prices){
 const groups=Object.entries(drinkPriceLabels).map(([key,label])=>({key,label,quantity:0,unit:prices?.[key]??null,value:null}));let unpriced=0,value=0,pricedQuantity=0;
 for(const sale of rows){if(sale.voided_at||sale.channel!=='on_premise')continue;const unit=drinkUnitPrice(sale,prices),group=groups.find(g=>g.key===sale.expression+'_'+sale.product);if(group)group.quantity+=sale.quantity;if(unit===null){unpriced+=sale.quantity;continue;}value+=unit*sale.quantity;pricedQuantity+=sale.quantity;}
 for(const group of groups)if(group.unit!==null)group.value=group.unit*group.quantity;
 return {groups,value:pricedQuantity?value:null,unpriced,pricedQuantity};
}
