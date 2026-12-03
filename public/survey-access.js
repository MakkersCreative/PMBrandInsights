const form=document.getElementById('surveyAccess');
form.addEventListener('submit',async event=>{
  event.preventDefault();
  const button=form.querySelector('button'),error=document.getElementById('error');
  button.disabled=true;error.textContent='';
  try {
    const response=await fetch('/api/survey/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:document.getElementById('surveyPassword').value})});
    if(response.ok){location.reload();return;}
    error.textContent=response.status===429?'Too many attempts. Please try again in '+Math.ceil((Number(response.headers.get('Retry-After'))||60)/60)+' minutes.':response.status===401?'That password was not recognized. Please try again.':'The survey is temporarily unavailable. Please try again later.';
  } catch {error.textContent='Check your connection and try again.';}
  finally {button.disabled=false;}
});
