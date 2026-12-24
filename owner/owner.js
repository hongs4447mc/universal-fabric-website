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
 if(!candidate||candidate.length>45||/[\s/%,]/.test(candidate))return false;
 const parts=candidate.split(".");
 if(parts.length===4&&parts.every(part=>/^\d{1,3}$/.test(part)&&Number(part)<=255))return true;
 if(!candidate.includes(":"))return false;
 try{const parsed=new URL("http://["+candidate+"]/");return parsed.hostname.startsWith("[")&&parsed.hostname.endsWith("]");}catch{return false;}
}
async function render(){const {data:{session:s}}=await supabase.auth.getSession();session=s;show("login",!s);show("signout",!!s);show("claim",false);show("app",false);if(!s)return;
try{const d=await api();show("app",true);$("owner-label").textContent="Signed in: "+(s.user.email||s.user.id);$("license-count").textContent=d.licenses.length;$("active-count").textContent=d.licenses.filter(x=>x.status==="active").length;$("release-count").textContent=d.releases.length;
const publishedReleases=d.releases.filter(x=>x.published);
$("purchase-release").innerHTML='<option value="">Choose a published JAR…</option>'+publishedReleases.map(x=>'<option value="'+esc(x.version)+'">'+esc(x.version)+' · MC '+esc(x.minecraft_version)+' · '+esc(x.channel)+'</option>').join("");
$("purchase-release").disabled=publishedReleases.length===0;
$("purchase-submit").disabled=publishedReleases.length===0;
const showHidden=$("show-hidden")?.checked===true;const visibleLicenses=d.licenses.filter(x=>showHidden?!!x.hidden_at:!x.hidden_at);$("licenses").innerHTML=visibleLicenses.length?visibleLicenses.map(x=>{
 const expires=x.expires_at?new Date(x.expires_at).toLocaleString():"Never";
 const payment=(Number(x.purchase_amount_cents||0)/100).toLocaleString(undefined,{style:"currency",currency:x.currency||"USD"});
 const resend=x.purchase_email_status==="failed"?'<button class="button button-secondary" data-resend="'+esc(x.id)+'">Resend email</button> <button class="button button-secondary" data-test-resend="'+esc(x.id)+'">Test to owner inbox</button>':"";
 const visibility='<button class="button button-secondary" data-hide-license="' +esc(x.id)+'" data-hidden-next="'+(x.hidden_at?"false":"true")+'">'+(x.hidden_at?"Unhide":"Hide")+'</button>';
 const actions='<div class="action-row">'+visibility+resend+'<button class="button button-secondary" data-edit="'+esc(x.id)+'" data-current-name="'+esc(x.customer_name||"") +'" data-current-paid="'+esc(x.purchase_amount_cents||0)+'" data-current-expiry="'+esc(x.expires_at||"")+'">Edit details</button></div>';
 const key='<span class="key-preview"><code>'+esc(x.key_prefix)+'…</code> <button class="text-button" data-key="'+esc(x.id)+'">Reveal</button></span>';
 return '<tr><td><strong>'+esc(x.customer_name||"Name not set")+'</strong><div class="muted">'+esc(x.customer_email||"—")+'</div><small>'+esc(x.release_version||"—")+' · '+esc(x.purchase_email_status||"not_sent")+'</small></td><td>'+key+'</td><td>'+esc(payment)+'</td><td><span class="status-text '+(x.status==="active"?"is-active":"is-disabled")+'">'+esc(x.status)+'</span></td><td>'+esc(expires)+'</td><td>'+actions+'</td></tr>';
}).join(""):'<tr><td colspan="6">No licenses yet.</td></tr>';

$("license-ips").innerHTML=visibleLicenses.length?visibleLicenses.map(x=>{
 const ips=(x.ips||[]).map(row=>row.ip).join("<br>")||'<span class="muted">No IP registered yet</span>';
 const disabled=x.status!=="active";
 const toggle='<button class="button '+(disabled?'button-secondary':'button-danger')+'" data-toggle-access="'+esc(x.id)+'" data-next-status="'+(disabled?'active':'revoked')+'">'+(disabled?'Re-enable JAR':'Disable JAR')+'</button>';
 const controls='<div class="action-row"><button class="button button-secondary" data-ip="'+esc(x.id)+'">Change IPs</button>'+toggle+'</div>';
 return '<tr><td><strong>'+esc(x.customer_name||"Name not set")+'</strong><div class="muted">'+esc(x.customer_email||"—")+'</div></td><td><code>'+esc(x.key_prefix)+'…</code></td><td class="ip-cell">'+ips+'</td><td><span class="status-text '+(disabled?'is-disabled':'is-active')+'">'+(disabled?'Disabled':'Enabled')+'</span></td><td>'+controls+'</td></tr>';
}).join(""):'<tr><td colspan="5">No licenses yet.</td></tr>';
const requests=d.purchase_requests||[];$("purchase-requests").innerHTML=requests.length?requests.map(x=>{const submitted=x.created_at?new Date(x.created_at).toLocaleString():"—";const server=[x.server_type,x.minecraft_version].filter(Boolean).join(" · ")||"—";return '<tr><td><strong>'+esc(x.customer_name||"Name not set")+'</strong><div class="muted">'+esc(x.customer_email||"—")+'</div></td><td class="request-use">'+esc(x.intended_use||"—")+'</td><td>'+esc(server)+'</td><td><span class="status-text">'+esc(x.status||"new")+'</span></td><td>'+esc(submitted)+'</td><td class="request-use">'+esc(x.notes||x.owner_notes||"—")+'</td></tr>';}).join(""):'<tr><td colspan="6">No purchase requests yet.</td></tr>';
$("releases").innerHTML=d.releases.length?d.releases.map(x=>`<div class="release-item"><div class="release-row"><div><strong>${esc(x.version)}</strong> · MC ${esc(x.minecraft_version)} · ${esc(x.channel)} · ${x.published?"Published":"Draft"}<div class="muted">${esc(x.file_name||"JAR file")}</div></div><button type="button" class="button button-secondary" data-delete-release="${esc(x.id)}" data-version="${esc(x.version)}">Delete JAR</button></div></div>`).join(""):"No releases yet.";
}catch(e){if(e.message.includes("not authorized")){show("claim",true);$("user-id").textContent=s.user.id;}else error("app-error",e);}}
$("discord-login").onclick=async()=>{const {error:e}=await supabase.auth.signInWithOAuth({provider:"discord",options:{redirectTo:"https://hongs4447mc.github.io/universal-fabric-website/owner/"}});if(e)error("login-error",e);};
async function signout(){await supabase.auth.signOut();location.reload();}
$("signout").onclick=signout;$("claim-signout").onclick=signout;
$("copy-id").onclick=()=>navigator.clipboard.writeText($("user-id").textContent);
$("copy-key").onclick=()=>navigator.clipboard.writeText($("key-value").textContent);
$("refresh").onclick=render;$("show-hidden").onchange=render;
$("create-license").onsubmit=async e=>{
 e.preventDefault();
 $("app-error").textContent="";
 $("purchase-email-message").textContent="New licence issuance is paused during legal review. Existing licences have not been changed.";\n return;
 const f=new FormData(e.currentTarget);
 const customerEmail=String(f.get("customer_email")||"").trim();
 const releaseVersion=String(f.get("release_version")||"").trim();
 try{
  if(!customerEmail||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail))throw Error("Enter a valid customer email address.");
  if(!releaseVersion)throw Error("Choose a published JAR release.");
  const d=await api("POST",{
   action:"create-license",
   customer_email:customerEmail,
   release_version:releaseVersion,
   notes:f.get("notes")||null
  });
  $("key-value").textContent=d.key;
  $("purchase-email-message").textContent="Email sent to "+d.customer_email+". "+(d.delivery_mode==="attachment"?"The JAR was attached.":"The email contains the secure download-page address; the customer must enter their key to receive a private 90-second download link.")+" The key is the purchase confirmation.";
  show("new-key",true);
  e.currentTarget.reset();
  await render();
 }catch(x){
  $("purchase-email-message").textContent="";
  error("app-error",x);
 }
};
$("licenses").onclick=async e=>{
 const button=e.target.closest("button");
 if(!button)return;
 const {edit,key,hideKey,resend,testResend,hideLicense,hiddenNext}=button.dataset;
 try{
  if(hideLicense){const hidden=hiddenNext==="true";if(!confirm(hidden?"Hide this license from the main table? It will remain saved and can be shown again.":"Show this license in the main table again?"))return;await api("POST",{action:"hide-license",id:hideLicense,hidden});await render();return;}
  if(resend){
   if(!confirm("Resend the purchase email for this existing license? This will not create a new license or change its active/revoked status."))return;
   button.disabled=true;button.textContent="Sending…";
   const result=await api("POST",{action:"resend-purchase-email",id:resend});
   $("purchase-email-message").textContent="Purchase email accepted by Resend for "+result.customer_email+". "+(result.delivery_mode==="attachment"?"The JAR was attached.":"The email contains the secure download-page address; the customer must enter their key to receive a private 90-second download link.");
   await render();return;
  }
  if(testResend){
   if(!confirm("Send a TEST copy of this existing license email to universalfabricmc@gmail.com? The saved customer email will not change, and this will NOT mark the customer email as sent."))return;
   button.disabled=true;button.textContent="Sending test…";
   const result=await api("POST",{action:"resend-purchase-email",id:testResend,test_recipient:true});
   $("purchase-email-message").textContent="Test email accepted by Resend for "+result.delivered_to+". The customer email remains "+result.customer_email+" and is still marked failed until the real customer email can be sent from a verified domain.";
   await render();return;
  }
  if(hideKey){await render();return;}
  if(key){
   const result=await api("POST",{action:"get-license-key",id:key});
   button.parentElement.innerHTML='<code class="revealed-key">'+esc(result.key)+'</code> <button class="text-button" data-hide-key="'+esc(key)+'">Hide</button>';
   return;
  }
  if(edit){
   const name=prompt("Customer name:",button.dataset.currentName||"");if(name===null)return;
   const defaultPaid=(Number(button.dataset.currentPaid||0)/100).toFixed(2);
   const amountText=prompt("Amount paid in USD (example: 14.99):",defaultPaid);if(amountText===null)return;
   const amount=Number(amountText);if(!Number.isFinite(amount)||amount<0)throw Error("Enter a valid amount in USD.");
   const oldExpiry=button.dataset.currentExpiry||"";
   const expiryText=prompt("Expiration (YYYY-MM-DD), or leave blank for never:",oldExpiry?oldExpiry.slice(0,10):"");if(expiryText===null)return;
   const expiresAt=expiryText?new Date(expiryText+"T23:59:59").toISOString():null;
   await api("POST",{action:"update-license-details",id:edit,customer_name:name,purchase_amount_cents:Math.round(amount*100),expires_at:expiresAt});
  }
  await render();
 }catch(x){error("app-error",x);}
};

$("license-ips").onclick=async e=>{
 const button=e.target.closest("button");
 if(!button)return;
 const {ip,toggleAccess,hideKey}=button.dataset;
 try{
  if(hideKey){await render();return;}
  if(ip){
   const row=button.closest("tr");
   const current=row.querySelector(".ip-cell").innerText.replace("No IP registered yet","");
   const value=prompt("Enter the single allowed public IPv4/IPv6 address. This replaces the current address. Each IP can belong to only one license. Changes are limited to once every 48 hours.",current);
   if(value===null)return;
   const ips=value.split(/[\n,;]+/).map(x=>x.trim()).filter(Boolean);
   if(!ips.length)throw Error("Enter at least one IP address. To remove access, disable the license.");
   if(ips.some(x=>!isIpAddress(x)))throw Error("Every entry must be a numeric IPv4 or IPv6 address, with no hostname or port.");
   await api("POST",{action:"set-license-ips",id:ip,ips});
  }
  if(toggleAccess){
   const status=button.dataset.nextStatus;
   if(status==="revoked"&&!confirm("Disable this license? The JAR will reject it on the next live authorization check."))return;
   if(status==="active"&&!confirm("Re-enable this license? Its IP allowlist will stay the same."))return;
   await api("POST",{action:"set-license-status",id:toggleAccess,status});
  }
  await render();
 }catch(x){error("app-error",x);}
};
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
