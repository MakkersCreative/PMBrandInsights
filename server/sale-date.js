export function saleDateError(value,eventDate,today=new Date().toISOString().slice(0,10)){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value+'T12:00:00Z'))||new Date(value+'T12:00:00Z').toISOString().slice(0,10)!==value)return 'Choose a real sale date.';
 if(value>today)return 'Sale date cannot be in the future.';
 const event=Date.parse(eventDate+'T12:00:00Z');
 if(!Number.isFinite(event))return 'Set a valid event date before recording sales.';
 if(Date.parse(value+'T12:00:00Z')<event-365*86400000)return 'Sale date cannot be more than 365 days before the event.';
 return null;
}
