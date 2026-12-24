const SUPABASE_URL="https://lqkpqmhlfpjljrvbfrtv.supabase.co";
const SUPABASE_ANON_KEY="sb_publishable_rf6y3iO5sgz6Eo-vLfshFQ_iN3L4kZx";
const form=document.getElementById("download-form");
const keyInput=document.getElementById("license-key");
const button=document.getElementById("download-submit");
const statusBox=document.getElementById("download-status");
form.addEventListener("submit",async event=>{
 event.preventDefault();
 const key=keyInput.value.trim().toUpperCase();
 statusBox.className="download-status";statusBox.textContent="Checking license…";
 button.disabled=true;button.textContent="Verifying…";
 try{
  const response=await fetch(SUPABASE_URL+"/functions/v1/uf-download",{method:"POST",headers:{"Content-Type":"application/json","apikey":SUPABASE_ANON_KEY},body:JSON.stringify({key})});
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||"The download could not be prepared.");
  if(!data.download_url)throw new Error("The download service returned no file link.");
  statusBox.className="download-status success";statusBox.textContent="License verified. Your download is starting…";
  window.location.assign(data.download_url);
 }catch(error){
  statusBox.className="download-status error";statusBox.textContent=error.message||"Something went wrong. Please try again.";
  button.disabled=false;button.innerHTML='Verify key &amp; download <span>→</span>';
 }
});