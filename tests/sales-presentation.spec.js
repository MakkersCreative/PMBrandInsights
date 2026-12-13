import {test,expect} from '@playwright/test';
import {salesPresentation,salesPresentationData} from '../src/sales-presentation.js';
import {eventSubtitle} from '../src/event-subtitle.js';
const event={name:'Rimari Tequila Tasting',venue:'Beso Buckhead',date:'2026-12-09'},rows=[{channel:'on_premise',expression:'blanco',product:'cocktail',quantity:4,created_at:'2026-12-09T21:00:00Z'},{channel:'on_premise',expression:'reposado',product:'cocktail',quantity:6,created_at:'2026-12-11T21:00:00Z'}],prices={blanco_cocktail:1200,reposado_cocktail:1400},feedback=Array.from({length:16},()=>({answers:{rimari_favorite:'Rimari Blanco'}}));
test('Beso sales metrics count every linked sale and use the feedback date format',()=>{
 expect(salesPresentationData(rows,prices,feedback)).toMatchObject({total:10,guests:16,value:13200,cocktails:10,pours:0,expressions:[{name:'Reposado',count:6},{name:'Blanco',count:4}]});const html=salesPresentation(event,rows,prices,feedback,'');
 for(const text of ['10 drinks</em> · $132 in drink sales','60%','40%','All cocktails','0.6','$8.25','Reposado Cocktail','6 of 10 drinks','Guests named Blanco their favorite, but Reposado led the orders.',eventSubtitle(event)])expect(html).toContain(text);
 for(const text of ['Store bottles','$0','Optional event pricing','2026-12-09'])expect(html).not.toContain(text);
});
test('unpriced, empty, tied, unknown and store only sales avoid fabricated insights and zero tiles',()=>{
 const unpriced=salesPresentation(event,rows,{},feedback,'');expect(unpriced).not.toContain('$');expect(unpriced).not.toContain('Sales per guest');expect(unpriced).not.toContain('Drink sales estimated');
 const empty=salesPresentation(event,[],prices,feedback,'');expect(empty).toContain('No sales recorded for this event yet.');expect(empty).not.toContain('dk-stat');
 expect(salesPresentationData([{...rows[0],quantity:6},rows[1]],prices,feedback).insight).toBe('');
 expect(salesPresentationData(rows,prices,[]).insight).toBe('');
 expect(salesPresentationData([...rows,{...rows[0],expression:null,quantity:20}],prices,feedback)).toMatchObject({total:30,insight:'',top:[]});
 expect(salesPresentationData(rows,prices,[...feedback,...Array.from({length:17},()=>({answers:{rimari_favorite:'Both equally'}}))]).insight).toBe('');
 expect(salesPresentationData(rows,prices,Array.from({length:2},()=>({answers:{rimari_favorite:'Rimari Reposado'}}))).insight).toBe('Reposado was the favorite and the top seller.');
 const store=salesPresentation(event,[{channel:'off_premise',product:'blanco',quantity:2,unit_cents:4999}],prices,feedback,'');expect(store).toContain('Store bottles');expect(store).toContain('$99.98 at shelf price');expect(store).not.toContain('Drinks per guest');
 expect(salesPresentationData([...rows,{...rows[0],quantity:99,voided_at:'now'}],prices,feedback).total).toBe(10);
});
