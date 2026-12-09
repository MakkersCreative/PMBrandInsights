export function eventSubtitle(event){
 const date=event.date?new Date(event.date+'T12:00:00'):null;
 return [event.venue,date&&!Number.isNaN(date.getTime())?date.toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'}):''].filter(Boolean).join(' · ');
}
