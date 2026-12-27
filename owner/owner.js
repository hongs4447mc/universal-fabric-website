import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const SUPABASE_URL="https://lqkpqmhlfpjljrvbfrtv.supabase.co";
const SUPABASE_ANON_KEY="sb_publishable_rf6y3iO5sgz6Eo-vLfshFQ_iN3L4kZx";
const supabase=createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
const $=id=>document.getElementById(id);
const show=(id,on)=>$(id).classList.toggle("hidden",!on);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let session=null;
async function api(method="GET",body){const {data:{session:s}}=await supabase.auth.getSession();if(!s)throw Error("Please sign in again.");const res=await fetch(SUPABASE_URL+"/functions/v1/uf-owner",{method,headers:{Authorization:"Bearer "+s.access_token,apikey:SUPABASE_ANON_KEY,"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});const data=await res.json();if(!res.ok){const err=Error(data.error||"Request failed");err.data=data;throw err;}return data;}
function error(id,e){$(id).textContent=e?.message||String(e);}
function licenseEndpoints(license){const values=(Array.isArray(license?.ips)?license.ips:[]).map(row=>({ip:typeof row?.ip==="string"?row.ip.trim():"",port:Number(row?.port)||25565})).filter(row=>row.ip);const legacy=typeof license?.server_ip==="string"?license.server_ip.trim():"";if(!values.length&&legacy)values.push({ip:legacy,port:25565});return values.map(row=>({ip:row.ip.toLowerCase(),port:row.port,key:row.ip.toLowerCase()+"|"+row.port}));}
function formatEndpoint(ip,port){return (ip.includes(":")?"["+ip+"]":ip)+":"+port;}
async function resolveServerAddress(value){
 const raw=String(value||"").trim();
 if(isIpAddress(raw))return {ip:raw,port:25565,source:"numeric IP"};
 if(!raw||raw.length>320||raw.split("").some(ch=>/\s/.test(ch))||/[,;/?#@]/.test(raw))throw Error("Enter a public IP or hostname with an optional port, such as 38.92.48.107:25566.");
 let parsed;try{parsed=new URL("http://"+raw);}catch{throw Error("That hostname or host:port is not valid.");}
 if(parsed.username||parsed.password||parsed.pathname!=="/"||parsed.search||parsed.hash||!parsed.hostname)throw Error("Enter only a hostname and optional port.");
 const port=parsed.port?Number(parsed.port):25565;
 if(!Number.isInteger(port)||port<1||port>65535)throw Error("The port must be between 1 and 65535.");
 const parsedHost=(parsed.hostname.startsWith("[")&&parsed.hostname.endsWith("]")?parsed.hostname.slice(1,-1):parsed.hostname).toLowerCase();
 if(isIpAddress(parsedHost))return {ip:parsedHost,port,source:"numeric IP"};
 const host=parsedHost.endsWith(".")?parsedHost.slice(0,-1):parsedHost;
 if(host.length>253||!host.includes(".")||host.split(".").some(label=>!label||label.length>63||! /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label)))throw Error("Enter a valid DNS hostname, such as n-dal-1.folium.host:25711.");
 for(const type of ["A","AAAA"]){
  const response=await fetch("https://cloudflare-dns.com/dns-query?name="+encodeURIComponent(host)+"&type="+type,{headers:{accept:"application/dns-json"},cache:"no-store"});
  if(!response.ok)throw Error("DNS lookup failed. Please try again.");
  const data=await response.json();
  const answers=(data.Answer||[]).filter(x=>x.type===(type==="A"?1:28)).map(x=>x.data).filter(isIpAddress);
  if(answers.length){
   const unique=[...new Set(answers)];
   if(unique.length>1){
    const choice=prompt("The hostname resolved to multiple public IP addresses:\n"+unique.map((ip,i)=>(i+1)+". "+ip).join("\n")+"\n\nEnter the number to use:","1");
    const index=Number(choice)-1;
    if(choice===null)return null;
    if(!Number.isInteger(index)||index<0||index>=unique.length)throw Error("Choose one of the listed IP addresses.");
    return {ip:unique[index],port,source:host};
   }
   return {ip:unique[0],port,source:host};
  }
 }
 throw Error("No globally routable IPv4 or IPv6 address was found for "+host+".");
}
function isIpAddress(value){
 const candidate=String(value||"").trim();
 if(!candidate||candidate.length>45||/[\s/%,]/.test(candidate))return false;
 const parts=candidate.split(".");
 if(parts.length===4&&parts.every(part=>/^\d{1,3}$/.test(part)&&Number(part)<=255)){
  const [a,b,c]=parts.map(Number);
  if(a===0||a===10||a===127||a>=224)return false;
  if(a===100&&b>=64&&b<=127)return false;
  if(a===169&&b===254)return false;
  if(a===172&&b>=16&&b<=31)return false;
  if(a===192&&(b===0||b===168))return false;
  if(a===192&&b===88&&c===99)return false;
  if(a===198&&(b===18||b===19||(b===51&&c===100)))return false;
  if(a===203&&b===0&&c===113)return false;
  return true;
 }
 if(!candidate.includes(":"))return false;
 try{
  const parsed=new URL("http://["+candidate+"]/");if(!parsed.hostname.startsWith("[")||!parsed.hostname.endsWith("]"))return false;
  const normalized=parsed.hostname.slice(1,-1).toLowerCase(),first=Number.parseInt(normalized.split(":")[0]||"0",16);
  return Number.isFinite(first)&&first>=0x2000&&first<=0x3fff&&!normalized.startsWith("2001:db8:");
 }catch{return false;}
}
async function render(){const {data:{session:s}}=await supabase.auth.getSession();session=s;show("login",!s);show("signout",!!s);show("claim",false);show("app",false);if(!s)return;
try{const d=await api();window.__UF_LICENSES=d.licenses||[];show("app",true);$("owner-label").textContent="Signed in: "+(s.user.email||s.user.id);$("license-count").textContent=d.licenses.length;$("active-count").textContent=d.licenses.filter(x=>x.status==="active").length;$("release-count").textContent=d.releases.length;
const showHidden=$("show-hidden")?.checked===true;const visibleLicenses=d.licenses.filter(x=>showHidden?!!x.hidden_at:!x.hidden_at);$("licenses").innerHTML=visibleLicenses.length?visibleLicenses.map(x=>{
 const expires=x.expires_at?new Date(x.expires_at).toLocaleString():"Never";
 const payment=(Number(x.purchase_amount_cents||0)/100).toLocaleString(undefined,{style:"currency",currency:x.currency||"USD"});
 const resend=["failed","not_sent"].includes(x.purchase_email_status)?'<button class="button button-secondary" data-resend="'+esc(x.id)+'">Resend email</button> <button class="button button-secondary" data-test-resend="'+esc(x.id)+'">Test to owner inbox</button>':"";
 const visibility='<button class="button button-secondary" data-hide-license="' +esc(x.id)+'" data-hidden-next="'+(x.hidden_at?"false":"true")+'">'+(x.hidden_at?"Unhide":"Hide")+'</button>';
 const actions='<div class="action-row">'+visibility+resend+'<button class="button button-danger" data-delete-license="' +esc(x.id)+'">Delete</button><button class="button button-secondary" data-edit="'+esc(x.id)+'" data-current-name="'+esc(x.customer_name||"")+'" data-current-email="'+esc(x.customer_email||"")+'" data-current-notes="'+esc(x.notes||"")+'" data-current-paid="'+esc(x.purchase_amount_cents||0)+'" data-current-expiry="'+esc(x.expires_at||"")+'">Edit details</button></div>';
 const key='<span class="key-preview"><code>'+esc(x.key_prefix)+'…</code> <button class="text-button" data-key="'+esc(x.id)+'">Reveal</button></span>';
 const revokeNote=x.status==="revoked"&&x.revocation_reason?'<small class="revocation-note">Termination message: '+esc(x.revocation_reason)+'</small>':"";
 return '<tr><td><strong>'+esc(x.customer_name||"Name not set")+'</strong><div class="muted">'+esc(x.customer_email||"—")+'</div><small>'+esc(x.release_version||"—")+' · '+esc(x.purchase_email_status||"not_sent")+'</small></td><td>'+key+'</td><td>'+esc(payment)+'</td><td><span class="status-text '+(x.status==="active"?"is-active":"is-disabled")+'">'+esc(x.status)+'</span>'+revokeNote+'</td><td>'+esc(expires)+'</td><td>'+actions+'</td></tr>';
}).join(""):'<tr><td colspan="6">No licenses yet.</td></tr>';

$("license-ips").innerHTML=visibleLicenses.length?visibleLicenses.map(x=>{
 const registeredEndpoints=(Array.isArray(x.ips)?x.ips:[]).map(row=>({ip:typeof row?.ip==="string"?row.ip.trim():"",port:Number(row?.port)||25565})).filter(row=>row.ip);
 const legacyIp=typeof x.server_ip==="string"?x.server_ip.trim():"";
 if(!registeredEndpoints.length&&legacyIp)registeredEndpoints.push({ip:legacyIp,port:25565});
 const addressOnFile=typeof x.server_address==="string"?x.server_address.trim():"";
 const ips=registeredEndpoints.length
  ?registeredEndpoints.map(endpoint=>'<code class="ip-value">'+esc(formatEndpoint(endpoint.ip,endpoint.port))+'</code>').join("<br>")
  :'<span class="muted ip-unregistered">No public IP registered</span>'+(addressOnFile?'<small class="muted ip-address-note">Address on file, not registered: <code>'+esc(addressOnFile)+'</code></small>':"");
 const disabled=x.status!=="active";
 const reason=typeof x.revocation_reason==="string"?x.revocation_reason:"";
 const statusLabel=x.status==="revoked"?"Terminated":(disabled?"Expired":"Enabled");
 const statusNote=x.status==="revoked"&&reason?'<small class="revocation-note">'+esc(reason)+'</small>':"";
 const terminateField=disabled?"":'<label class="revoke-reason-label">Message shown in the server console if UF is terminated<textarea rows="3" maxlength="1000" data-revoke-reason-for="'+esc(x.id)+'" placeholder="Write why this UF license is being terminated."></textarea></label>';
 const toggle=x.status==="expired"?"":'<button class="button '+(disabled?'button-secondary':'button-danger')+'" data-toggle-access="'+esc(x.id)+'" data-next-status="'+(disabled?'active':'revoked')+'">'+(disabled?'Reactivate license':'Terminate license')+'</button>';
 const currentEndpoint=registeredEndpoints[0]; const shownAddress=currentEndpoint?formatEndpoint(currentEndpoint.ip,currentEndpoint.port):addressOnFile;
 const controls='<div class="license-owner-controls"><small data-ip-change-at="'+esc(x.ip_change_authorized_at||"")+'" hidden></small><div class="ip-change-form" data-ip-form="'+esc(x.id)+'"><label class="ip-change-label">Public IP to register or change<input type="text" inputmode="text" autocomplete="off" spellcheck="false" maxlength="320" data-ip-input-for="'+esc(x.id)+'" value="'+esc(shownAddress)+'" placeholder="hostname:port or public IP" required></label><button type="button" class="button button-secondary" data-save-ip="'+esc(x.id)+'">Save IP</button></div><small class="muted">Owner-only · one endpoint per license · shared IPs allowed on different ports</small>'+terminateField+toggle+'</div>';
 return '<tr><td><strong>'+esc(x.customer_name||"Name not set")+'</strong><div class="muted">'+esc(x.customer_email||"—")+'</div></td><td><code>'+esc(x.key_prefix)+'…</code></td><td class="ip-cell">'+ips+'</td><td><span class="status-text '+(disabled?'is-disabled':'is-active')+'">'+statusLabel+'</span>'+statusNote+'</td><td>'+controls+'</td></tr>';
}).join(""):'<tr><td colspan="5">No licenses yet.</td></tr>';
const requests=d.purchase_requests||[];
const stableReleases=d.releases.filter(x=>x.published&&x.channel==="stable");
window.__UF_STABLE_RELEASES=stableReleases;
$("purchase-requests").innerHTML=requests.length?requests.map(x=>{
 const submitted=x.created_at?new Date(x.created_at).toLocaleString():"—";
 const server=[x.server_type,x.minecraft_version].filter(Boolean).join(" · ")||"—";
 const paymentLink=x.payment_link?'<a href="'+esc(x.payment_link)+'" target="_blank" rel="noopener noreferrer">Open link</a> <button type="button" class="text-button" data-copy-payment-link="'+esc(x.payment_link)+'">Copy</button>':'<span class="muted">Not set</span>';
 let actions="";
 if(x.status==="new"){
  actions='<div class="purchase-actions"><button type="button" class="button button-secondary" data-approve-request="'+esc(x.id)+'" '+(stableReleases.length?"":"disabled title=\"Publish a stable release before approval\"")+'>Approve + payment link</button><button type="button" class="button button-danger" data-decline-request="'+esc(x.id)+'">Decline</button></div>';
  if(!stableReleases.length)actions+='<small class="muted">Approval is blocked until a stable JAR is published.</small>';
 }else if(x.status==="approved"){
  actions='<button type="button" class="button button-secondary" data-payment-reported="'+esc(x.id)+'">Record payment reported</button>';
 }else if(x.status==="payment_reported"){
  actions=stableReleases.length?'<button type="button" class="button button-primary" data-issue-paid="'+esc(x.id)+'">Verify + issue licence</button>':'<button type="button" class="button button-secondary" disabled>Stable JAR required</button>';
 }else if(x.status==="fulfilled"){
  actions='<span class="status-text is-active">Fulfilled</span><small class="muted">Licence: '+esc(x.issued_license_id||"—")+'</small>';
 }else if(x.status==="declined"){
  actions='<span class="muted">No further action</span>';
 }
 const details=[x.notes,x.owner_notes].filter(Boolean).join(" · ")||"—";
 return '<tr><td><strong>'+esc(x.customer_name||"Name not set")+'</strong><div class="muted">'+esc(x.customer_email||"—")+'</div></td><td class="request-use">'+esc(x.intended_use||"—")+'<div class="muted">'+esc(details)+'</div></td><td>'+esc(server)+(x.server_ip?'<div class="muted">'+esc(x.server_ip)+'</div>':'')+'</td><td><span class="status-text">'+esc(x.status||"new")+'</span></td><td>'+paymentLink+'</td><td>'+esc(submitted)+'</td><td>'+actions+'</td></tr>';
}).join(""):'<tr><td colspan="7">No purchase requests yet.</td></tr>';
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
 const form=e.currentTarget,submit=$("purchase-submit"),status=$("purchase-email-message");
 const f=new FormData(form);
 try{
  status.textContent="Resolving server address…";submit.disabled=true;submit.textContent="Checking server…";
  const serverAddress=String(f.get("server_address")||"").trim();
  const resolved=await resolveServerAddress(serverAddress);
  if(!resolved)return;
  if(!confirm("You confirmed the payment has cleared. Create a license for "+f.get("customer_name")+" ("+f.get("customer_email")+")?\n\nServer: "+serverAddress+"\nResolved endpoint: "+formatEndpoint(resolved.ip,resolved.port)+"\nAmount received: $"+Number(f.get("purchase_amount")).toFixed(2)+"\n\nThe license key will be emailed to the customer."))return;
  submit.textContent="Creating license…";status.textContent="Creating license and sending customer email…";
  const expiryText=String(f.get("expires_at")||"").trim();
  let expiresAt=null;
  if(expiryText){const d=new Date(expiryText+"T23:59:59");if(Number.isNaN(d.getTime())||d.getTime()<=Date.now())throw Error("Choose a future expiration date.");expiresAt=d.toISOString();}
  const result=await api("POST",{action:"create-license",payment_verified:f.get("payment_verified")==="on",customer_name:f.get("customer_name"),customer_email:f.get("customer_email"),purchase_amount_cents:Math.round(Number(f.get("purchase_amount"))*100),server_address:serverAddress,initial_ips:[resolved.ip],initial_port:resolved.port,expires_at:expiresAt,notes:f.get("notes")});
  $("new-key").classList.remove("hidden");$("key-value").textContent=result.key;
  status.textContent="License created. Email accepted for "+result.customer_email+".";
  form.reset();await render();
 }catch(x){
  if(x.data?.key){$("new-key").classList.remove("hidden");$("key-value").textContent=x.data.key;status.textContent="License was created, but email failed. The key is shown here; use Resend email after fixing email delivery.";}
  error("app-error",x);status.textContent=x.message||String(x);
 }finally{submit.disabled=false;submit.textContent="Create license and email customer";}
};
$("refresh-requests").onclick=render;
$("purchase-requests").onclick=async e=>{
 const button=e.target.closest("button");if(!button)return;
 const {approveRequest,declineRequest,paymentReported,issuePaid,copyPaymentLink}=button.dataset;
 try{
  if(copyPaymentLink){await navigator.clipboard.writeText(copyPaymentLink);button.textContent="Copied";return;}
  if(approveRequest){
   const paymentLink=prompt("Paste the HTTPS payment link you will send to this customer. Do not ask them to pay before you approve their request.","https://");
   if(paymentLink===null)return;
   const parsed=new URL(paymentLink.trim());if(parsed.protocol!=="https:")throw Error("Payment links must use HTTPS.");
   const ownerNotes=prompt("Optional owner notes:","")||"";
   button.disabled=true;button.textContent="Approving…";
   await api("POST",{action:"review-purchase-request",id:approveRequest,decision:"approved",payment_link:parsed.href,owner_notes:ownerNotes});
   await render();return;
  }
  if(declineRequest){
   if(!confirm("Decline this purchase request? No payment link or licence will be issued."))return;
   const ownerNotes=prompt("Optional reason / owner notes:","")||"";
   await api("POST",{action:"review-purchase-request",id:declineRequest,decision:"declined",owner_notes:ownerNotes});
   await render();return;
  }
  if(paymentReported){
   if(!confirm("Has the customer told you they sent payment? This only records their report. It does NOT verify that funds cleared."))return;
   const ownerNotes=prompt("Optional payment reference / notes (do not enter card or bank credentials):","")||"";
   await api("POST",{action:"record-payment-reported",id:paymentReported,owner_notes:ownerNotes});
   await render();return;
  }
  if(issuePaid){
   if(!confirm("Have you independently verified that the payment has fully cleared in your payment provider or bank? Only continue after the funds have cleared. This will create one licence bound to one public IP and Minecraft port."))return;
   const ip=prompt("Enter the customer's public server IPv4 or IPv6 address:");
   if(ip===null)return;
   if(!isIpAddress(ip))throw Error("Enter one globally routable public IPv4 or IPv6 address. Private, loopback, reserved and documentation addresses are rejected.");
   const portText=prompt("Enter the Minecraft server port (server.properties: server-port):","25565");
   if(portText===null)return;
   const serverPort=Number(portText);
   if(!Number.isInteger(serverPort)||serverPort<1||serverPort>65535)throw Error("Enter a server port from 1 to 65535.");
   const stable=window.__UF_STABLE_RELEASES||[];
   if(!stable.length)throw Error("Publish a tested stable UF JAR before issuing a paid licence.");
   let releaseVersion=stable.length===1?stable[0].version:prompt("Choose a published stable release:\n"+stable.map(x=>x.version+" (MC "+x.minecraft_version+")").join("\n"),stable[0].version);
   if(releaseVersion===null||!stable.some(x=>x.version===releaseVersion))return;
   const amountText=prompt("Amount actually received in USD (example: 14.99):","0.00");
   if(amountText===null)return;
   const amount=Number(amountText);if(!Number.isFinite(amount)||amount<0)throw Error("Enter the amount actually received.");
   const expiryText=prompt("Expiration date (YYYY-MM-DD), or leave blank for no expiration:","");
   if(expiryText===null)return;
   let expiresAt=null;
   if(expiryText.trim()){const date=new Date(expiryText.trim()+"T23:59:59");if(Number.isNaN(date.getTime())||date.getTime()<=Date.now())throw Error("Enter a future expiration date.");expiresAt=date.toISOString();}
   button.disabled=true;button.textContent="Issuing…";
   const result=await api("POST",{action:"issue-paid-purchase",id:issuePaid,server_ip:ip.trim(),server_port:serverPort,release_version:releaseVersion,purchase_amount_cents:Math.round(amount*100),expires_at:expiresAt});
   await render();
   const box=$("issued-purchase-key");box.classList.remove("hidden");
   box.innerHTML='<strong>Licence issued after payment verification</strong><p class="muted">Customer: '+esc(result.customer_email)+' · Release: '+esc(result.release_version)+' · Endpoint: '+esc(formatEndpoint(result.server_ip,result.server_port))+'</p><div class="copy-row"><code id="issued-purchase-key-value">'+esc(result.key)+'</code><button type="button" class="button button-secondary" id="copy-issued-purchase-key">Copy key</button></div><p class="muted">Send this key to the customer through your support channel. They can use the secure UF download page; the JAR download URL expires after 90 seconds.</p>';
   $("copy-issued-purchase-key").onclick=async()=>{await navigator.clipboard.writeText(result.key);$("copy-issued-purchase-key").textContent="Copied";};
   box.scrollIntoView({behavior:"smooth",block:"nearest"});
  }
 }catch(x){error("app-error",x);button.disabled=false;}
};
$("licenses").onclick=async e=>{
 const button=e.target.closest("button");
 if(!button)return;
 const {edit,key,hideKey,resend,testResend,hideLicense,hiddenNext,deleteLicense}=button.dataset;
 try{
  if(deleteLicense){
   const row=button.closest("tr");
   const customer=row?.querySelector("td strong")?.textContent||"this customer";
   if(!confirm("Permanently delete the license for "+customer+"?\\n\\nThe license key will stop working and its registered IP records will be deleted. Purchase requests and audit history will be preserved.\\n\\nThis cannot be undone."))return;
   button.disabled=true;button.textContent="Deleting…";$("app-error").textContent="";
   const result=await api("POST",{action:"delete-license",id:deleteLicense,confirm:true});
   $("purchase-email-message").textContent="Deleted license "+(result.key_prefix||"")+"; its key is no longer valid.";
   await render();return;
  }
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
   const email=prompt("Customer email:",button.dataset.currentEmail||"");if(email===null)return;
   const notes=prompt("Notes / purchase details:",button.dataset.currentNotes||"");if(notes===null)return;
   const defaultPaid=(Number(button.dataset.currentPaid||0)/100).toFixed(2);
   const amountText=prompt("Amount actually received in USD:",defaultPaid);if(amountText===null)return;
   const amount=Number(amountText);if(!Number.isFinite(amount)||amount<0)throw Error("Enter a valid amount in USD.");
   const oldExpiry=button.dataset.currentExpiry||"";
   const expiryText=prompt("Expiration (YYYY-MM-DD), or leave blank for never:",oldExpiry?oldExpiry.slice(0,10):"");if(expiryText===null)return;
   const expiresAt=expiryText?new Date(expiryText+"T23:59:59").toISOString():null;
   await api("POST",{action:"update-license-details",id:edit,customer_name:name,customer_email:email,notes,purchase_amount_cents:Math.round(amount*100),expires_at:expiresAt});
  }
  await render();
 }catch(x){error("app-error",x);}
};

$("license-ips").onclick=async e=>{
 const button=e.target.closest("button");
 if(!button)return;
 const {ip,saveIp,toggleAccess,hideKey}=button.dataset;
 try{
  if(hideKey){await render();return;}
  if(saveIp){
   const field=button.closest("tr")?.querySelector("[data-ip-input-for]");
   const entered=field?.value.trim()||"";
   const resolved=await resolveServerAddress(entered);
   if(!resolved)return;
   const value=resolved.ip;
   const endpointKey=value.toLowerCase()+"|"+resolved.port;
   const conflict=(window.__UF_LICENSES||[]).find(other=>other.id!==saveIp&&licenseEndpoints(other).some(endpoint=>endpoint.key===endpointKey));
   if(conflict){const owner=conflict.customer_name||conflict.customer_email||"another license";const prefix=conflict.key_prefix?" (license "+conflict.key_prefix+"…)":"";throw Error("Endpoint "+formatEndpoint(value,resolved.port)+" is already registered to "+owner+prefix+". The same public IP can be shared when each server uses a different port. No changes were made.");}
   const detail=resolved.source==="numeric IP"?"":"\\n\\nResolved "+entered+" to "+value+".";
   const row=button.closest("tr");
   const lastChangeText=row?.querySelector("[data-ip-change-at]")?.dataset.ipChangeAt||"";
   const lastChange=lastChangeText?new Date(lastChangeText).getTime():0;
   const currentEndpoint=licenseEndpoints((window.__UF_LICENSES||[]).find(item=>item.id===saveIp)||{})[0];
   const ipChanged=!currentEndpoint||currentEndpoint.ip!==value.toLowerCase();
   const early=ipChanged&&!!lastChange&&Date.now()-lastChange<48*60*60*1000;
   const promptText=early
    ?"48 hours have not passed since the last IP change. Do you still want to change the endpoint to "+formatEndpoint(value,resolved.port)+"?"+detail
    :"Change this license's registered endpoint to "+formatEndpoint(value,resolved.port)+"?"+detail;
   if(!confirm(promptText))return;
   button.disabled=true;button.textContent="Saving…";
   $("app-error").textContent="";
   await api("POST",{action:"set-license-ips",id:saveIp,ips:[value],server_port:resolved.port,server_address:entered,confirm_early_change:early});
   await render();return;
  }
  if(ip){
   const row=button.closest("tr");
   const current=row.querySelector(".ip-cell").innerText.trim();
   const entered=prompt("Enter the server endpoint as public-IP:port (example: 38.92.48.107:25566). A public IP may be shared on different ports.",current);
   if(entered===null)return;
   const resolved=await resolveServerAddress(entered);
   if(!resolved)return;
   await api("POST",{action:"set-license-ips",id:ip,ips:[resolved.ip],server_port:resolved.port,server_address:entered});
  }
  if(toggleAccess){
   const status=button.dataset.nextStatus;
   let reason="";
   if(status==="revoked"){
    const row=button.closest("tr");
    reason=row?.querySelector("[data-revoke-reason-for]")?.value.trim()||"";
    if(!reason)throw Error("Write the termination message in the box beside this license first.");
    if(reason.length>1000)throw Error("The termination message must be 1,000 characters or fewer.");
    if(!confirm("Terminate this UF license? The server should show this message at its next successful license check:\n\n"+reason))return;
   }
   if(status==="active"&&!confirm("Re-enable this license? Its IP allowlist will stay the same. The previous reason remains in the audit history."))return;
   await api("POST",{action:"set-license-status",id:toggleAccess,status,reason});
  }
  await render();
 }catch(x){if(saveIp){button.disabled=false;button.textContent="Save IP";}const message=String(x?.message||x);if(saveIp&&(message.includes('uf_license_ips_global_ip_unique')||message.includes('uf_license_ips_global_endpoint_unique')))x.message="This IP-and-port endpoint is already registered to another license. The same public IP can be shared on a different port. No changes were made. Refresh the dashboard.";error("app-error",x);}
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
document.querySelectorAll("[data-dashboard-tab]").forEach(button=>{button.addEventListener("click",()=>{const selected=button.dataset.dashboardTab;document.querySelectorAll("[data-dashboard-tab]").forEach(tab=>{const active=tab===button;tab.classList.toggle("is-selected",active);tab.setAttribute("aria-selected",String(active));});document.querySelectorAll("[data-dashboard-panel]").forEach(panel=>panel.classList.toggle("hidden",panel.dataset.dashboardPanel!==selected));});});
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


// Shared authenticated session bridge for the owner Remote Console panel.
window.__UF_OWNER_REMOTE_CONSOLE = {
  anonKey: SUPABASE_ANON_KEY,
  getSession: async () => (await supabase.auth.getSession()).data.session,
};
