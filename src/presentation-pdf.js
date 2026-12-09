export async function landscapePDF(slides,css,filename){
 const [{jsPDF},{default:html2canvas}]=await Promise.all([import('jspdf'),import('html2canvas')]);
 const host=document.createElement('div');host.setAttribute('aria-hidden','true');host.style.cssText='position:absolute;left:-20000px;top:0;width:1280px;pointer-events:none';host.innerHTML='<style>'+css+'</style>'+slides.join('');document.body.append(host);
 try{
  await document.fonts.ready;
  const pdf=new jsPDF({orientation:'landscape',unit:'pt',format:[1280,720],compress:true});
  for(const [i,slide]of [...host.querySelectorAll('.dk-slide')].entries()){
   const canvas=await html2canvas(slide,{scale:1.5,backgroundColor:'#fff',windowWidth:1280,windowHeight:720,scrollX:0,scrollY:0,logging:false});
   if(i)pdf.addPage([1280,720],'landscape');pdf.addImage(canvas.toDataURL('image/jpeg',.94),'JPEG',0,0,1280,720,undefined,'FAST');
  }
  pdf.setProperties({title:'Tequila Rimari Event Insights',creator:'Proof + Market'});
  return new File([pdf.output('blob')],filename,{type:'application/pdf'});
 }finally{host.remove();}
}
