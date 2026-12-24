const LICENSE_API="https://lqkpqmhlfpjljrvbfrtv.supabase.co/functions/v1/uf-license";
const SUPABASE_KEY="sb_publishable_rf6y3iO5sgz6Eo-vLfshFQ_iN3L4kZx";
const form=document.getElementById("license-form");
const keyInput=document.getElementById("license-key");
const statusEl=document.getElementById("download-status");
const releaseSection=document.getElementById("release-section");
const releaseList=document.getElementById("release-list");
const releaseTotal=document.getElementById("release-total");
document.getElementById("download-year").textContent=new Date().getFullYear();
let currentKey="";

async function callLicenseApi(body){
  const response=await fetch(LICENSE_API,{
    method:"POST",
    headers:{"apikey":SUPABASE_KEY,"Content-Type":"application/json"},
    body:JSON.stringify(body)
  });
  let data;
  try{data=await response.json();}catch{throw new Error("The licensing service returned an unreadable response.");}
  if(!response.ok)throw new Error(data.error||"The licensing request failed.");
  return data;
}
function fileSize(bytes){
  if(!Number.isFinite(Number(bytes))||Number(bytes)<=0)return "Size unavailable";
  const units=["B","KB","MB","GB"];let size=Number(bytes),unit=0;
  while(size>=1024&&unit<units.length-1){size/=1024;unit++;}
  return size.toFixed(unit===0?0:1)+" "+units[unit];
}
function formatDate(value){
  if(!value)return "Date unavailable";
  const date=new Date(value);
  return Number.isNaN(date.getTime())?"Date unavailable":date.toLocaleDateString();
}
function showError(message){
  statusEl.textContent=message;
  statusEl.classList.add("error");
}
function renderReleases(releases){
  releaseList.replaceChildren();
  releaseTotal.textContent=releases.length+" build"+(releases.length===1?"":"s");
  if(!releases.length){
    const empty=document.createElement("p");
    empty.className="muted";
    empty.textContent="There are no published UF releases available yet.";
    releaseList.append(empty);
    return;
  }
  for(const release of releases){
    const item=document.createElement("article");
    item.className="customer-release";
    const info=document.createElement("div");
    const title=document.createElement("strong");
    title.textContent="Universal Fabric "+release.version;
    const meta=document.createElement("div");
    meta.className="release-meta";
    meta.textContent="Minecraft "+release.minecraft_version+" · "+release.channel+" · "+fileSize(release.file_size)+" · "+formatDate(release.published_at);
    info.append(title,meta);
    if(release.notes){
      const notes=document.createElement("div");
      notes.className="release-notes";
      notes.textContent=release.notes;
      info.append(notes);
    }
    const button=document.createElement("button");
    button.type="button";
    button.className="button button-primary";
    button.textContent="Download JAR";
    button.dataset.version=release.version;
    item.append(info,button);
    releaseList.append(item);
  }
}
form.addEventListener("submit",async event=>{
  event.preventDefault();
  currentKey=keyInput.value.trim().toUpperCase();
  if(!currentKey){showError("Enter your UF license key.");return;}
  statusEl.classList.remove("error");
  statusEl.textContent="Checking license and loading releases…";
  releaseSection.classList.add("hidden");
  try{
    const data=await callLicenseApi({action:"list-releases",license_key:currentKey});
    renderReleases(data.releases||[]);
    releaseSection.classList.remove("hidden");
    statusEl.textContent="License verified. Select a published build to download.";
  }catch(error){showError(error.message||"Unable to check this license.");}
});
releaseList.addEventListener("click",async event=>{
  const button=event.target.closest("button[data-version]");
  if(!button)return;
  button.disabled=true;
  button.textContent="Preparing…";
  statusEl.classList.remove("error");
  statusEl.textContent="Creating a secure download link…";
  try{
    const data=await callLicenseApi({action:"create-download",license_key:currentKey,version:button.dataset.version});
    statusEl.textContent="Your download is starting. The link expires in five minutes.";
    window.location.assign(data.signed_url);
  }catch(error){
    showError(error.message||"Unable to create the download link.");
    button.disabled=false;
    button.textContent="Download JAR";
  }
});
keyInput.addEventListener("input",()=>{
  if(statusEl.classList.contains("error")){statusEl.classList.remove("error");statusEl.textContent="";}
});
