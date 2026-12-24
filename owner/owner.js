import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const SUPABASE_URL="https://lqkpqmhlfpjljrvbfrtv.supabase.co";
const SUPABASE_ANON_KEY="sb_publishable_rf6y3iO5sgz6Eo-vLfshFQ_iN3L4kZx";
const supabase=createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
const $=id=>document.getElementById(id);
const show=(id,on)=>$(id).classList.toggle("hidden",!on);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let session=null;
async function api(method="GET",body){const {data:{session:s}}=await supabase.auth.getSession();if(!s)throw Error("Please sign in again.");const res=await fetch(SUPABASE_URL+"/functions/v1/uf-owner",{method,headers:{Authorization:"Bearer "+s.access_token,apikey:SUPABASE_ANON_KEY,"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});const data=await res.json();if(!res.ok)throw Error(data.error||"Request failed");return data;}
function error(id,e){$(id).textContent=e?.message||String(e);}
function isIpAddress(value){
 const candidate=String(value||"").trim();
 if(!candidate||candidate.length>45||/[\\s/%,]/.test(candidate))return false;
 const parts=candidate.split(".");
 if(parts.length===4&&parts.every(part=>/^\\d{1,3}$/.test(part)&&Number(part)<=255))return true;
 if(!candidate.includes(":"))return false;
 try{const parsed=new URL("http://["+candidate+"]/");return parsed.hostname.startsWith("[")&&parsed.hostname.endsWith("]");}catch{return false;}
}
async function render(){const {data:{session:s}}=await supabase.auth.getSession();session=s;show("login",!s);show("signout",!!s);show("claim",false);show("app",false);if(!s)return;
try{const d=await api();show("app",true);$("owner-label").textContent="Signed in: "+(s.user.email||s.user.id);$("license-count").textContent=d.licenses.length;$("active-count").textContent=d.licenses.filter(x=>x.status==="active").length;$("release-count").textContent=d.releases.length;
$("licenses").innerHTML=d.licenses.length?d.licenses.map(x=>`<tr><td><code>${esc(x.key_prefix)}…</code></td><td>${esc(x.status)}</td><td>${esc(x.server_ip||"—")}</td><td>${esc(x.expires_at?new Date(x.expires_at).toLocaleString():"Never")}</td><td><div class="action-row">${x.status==="active"?`<button class="button button-secondary" data-revoke="${esc(x.id)}">Revoke</button><button class="button button-secondary" data-ip="${esc(x.id)}">Change IP</button>`:"—"}</div></td></tr>`).join(""):'<tr><td colspan="5">No licenses yet.</td></tr>';
$("releases").innerHTML=d.releases.length?d.releases.map(x=>`<div class="release-item"><div class="release-row"><div><strong>${esc(x.version)}</strong> · MC ${esc(x.minecraft_version)} · ${esc(x.channel)} · ${x.published?"Published":"Draft"}<div class="muted">${esc(x.file_name||"JAR file")}</div></div><button type="button" class="button button-secondary" data-delete-release="${esc(x.id)}" data-version="${esc(x.version)}">Delete JAR</button></div></div>`).join(""):"No releases yet.";
}catch(e){if(e.message.includes("not authorized")){show("claim",true);$("user-id").textContent=s.user.id;}else error("app-error",e);}}
$("discord-login").onclick=async()=>{const {error:e}=await supabase.auth.signInWithOAuth({provider:"discord",options:{redirectTo:"https://hongs4447mc.github.io/universal-fabric-website/owner/"}});if(e)error("login-error",e);};
async function signout(){await supabase.auth.signOut();location.reload();}
$("signout").onclick=signout;$("claim-signout").onclick=signout;
$("copy-id").onclick=()=>navigator.clipboard.writeText($("user-id").textContent);
$("copy-key").onclick=()=>navigator.clipboard.writeText($("key-value").textContent);
$("refresh").onclick=render;
$("create-license").onsubmit=async e=>{e.preventDefault();$("app-error").textContent="";const f=new FormData(e.currentTarget);const serverIp=String(f.get("server_ip")||"").trim();try{if(serverIp&&!isIpAddress(serverIp))throw Error("Enter a numeric public IPv4 or IPv6 address only. Do not include a hostname or port. Leave this blank to bind the license when the server first starts.");const d=await api("POST",{action:"create-license",server_ip:serverIp||null,expires_at:f.get("expires_at")?new Date(f.get("expires_at")).toISOString():null,notes:f.get("notes")||null});$("key-value").textContent=d.key;show("new-key",true);e.currentTarget.reset();await render();}catch(x){error("app-error",x);}};
$("licenses").onclick=async e=>{const revoke=e.target.dataset.revoke,ip=e.target.dataset.ip;try{if(revoke){if(!confirm("Revoke this license?"))return;await api("POST",{action:"revoke-license",id:revoke});}if(ip){const address=prompt("Enter the new public IPv4 or IPv6 address (no hostname or port):");if(!address)return;if(!isIpAddress(address))throw Error("Enter a numeric public IPv4 or IPv6 address only. Do not include a hostname or port.");await api("POST",{action:"authorize-ip-change",id:ip,server_ip:address.trim()});}await render();}catch(x){error("app-error",x);}};
$("releases").onclick=async e=>{
 const button=e.target.closest("[data-delete-release]");
 if(!button)return;
 const version=button.dataset.version||"this release";
 if(!confirm(`Permanently delete release ${version}?\n\nThis removes the JAR from private storage and deletes its release record. This cannot be undone.`))return;
 button.disabled=true;button.textContent="Deleting…";$("app-error").textContent="";
 try{await api("POST",{action:"delete-release",id:button.dataset.deleteRelease});$("upload-status").textContent=`Deleted release ${version}.`;await render();}
 catch(x){error("app-error",x);button.disabled=false;button.textContent="Delete JAR";}
};
supabase.auth.onAuthStateChange(()=>render());render();
$("release-form").onsubmit=async e=>{e.preventDefault();const status=$("upload-status");status.textContent="Preparing secure upload…";const f=new FormData(e.currentTarget),file=f.get("file");try{
 if(!file||!file.name.toLowerCase().endsWith(".jar"))throw Error("Choose a .jar file.");
 const meta=await api("POST",{action:"create-release-upload",version:f.get("version"),file_name:file.name,file_size:file.size});
 const {error:uploadError}=await supabase.storage.from("uf-releases").uploadToSignedUrl(meta.path,meta.token,file,{contentType:"application/java-archive",upsert:false});
 if(uploadError)throw uploadError;
 status.textContent="Calculating checksum…";const digest=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());const hash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
 await api("POST",{action:"publish-release",version:f.get("version"),minecraft_version:f.get("minecraft_version"),channel:f.get("channel"),path:meta.path,file_name:file.name,file_size:file.size,sha256:hash,notes:f.get("notes")||null});
 status.textContent="Release uploaded and published.";e.currentTarget.reset();await render();
 }catch(x){status.textContent=x.message||String(x);}};
