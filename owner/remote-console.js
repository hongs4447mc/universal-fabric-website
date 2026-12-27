(() => {
  const panel = document.querySelector('[data-dashboard-panel="remote-console"]');
  if (!panel) return;
  const $ = id => document.getElementById(id);
  const bridge = () => window.__UF_OWNER_REMOTE_CONSOLE;
  const endpoint = "https://lqkpqmhlfpjljrvbfrtv.supabase.co/functions/v1/uf-remote-console";
  let selected = null, servers = [], busy = false;
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const fmt = value => value && !Number.isNaN(new Date(value).getTime()) ? new Date(value).toLocaleString() : "—";
  const endpointText = rows => !rows?.length ? "Endpoint unavailable" : rows.map(row => (String(row.ip).includes(":") ? "["+row.ip+"]" : row.ip)+":"+row.port).join(", ");
  const active = () => !panel.classList.contains("hidden");
  function status(message, state="offline") { $("rc-status").textContent=message; $("rc-status").dataset.state=state; }
  function error(message="") { $("rc-error").textContent=message; $("rc-error").classList.toggle("hidden",!message); }
  async function api(method="GET", action="servers", body=null, params={}) {
    const auth=bridge(); if(!auth) throw Error("Owner dashboard is not initialized. Refresh the page.");
    const session=await auth.getSession(); if(!session) throw Error("Your owner session expired. Sign in again.");
    const url=new URL(endpoint); url.searchParams.set("action",action);
    Object.entries(params).forEach(([key,value])=>url.searchParams.set(key,value));
    const response=await fetch(url,{method,headers:{Authorization:"Bearer "+session.access_token,apikey:auth.anonKey,"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw Error(data.error || (response.status===404 ? "Remote Console service is not deployed yet." : "Remote Console request failed ("+response.status+")."));
    return data;
  }
  function selectedServer(){return servers.find(server=>server.server_id===selected)||null;}
  function renderServers(){
    const host=$("rc-server-list");
    if(!servers.length){host.innerHTML='<div class="rc-empty-small">No servers have enabled Remote Console yet.<p>An owner/admin can type <code>remote-console on</code> in the server’s local Minecraft console.</p></div>';return;}
    host.innerHTML=servers.map(server=>{
      const online=!!server.is_online&&!server.revoked;
      const state=server.revoked?"Revoked":online?"Online":"Offline";
      return '<button type="button" class="rc-server-card'+(server.server_id===selected?" is-selected":"")+'" data-rc-select="'+esc(server.server_id)+'"><span class="rc-server-card-top"><strong>'+esc(server.customer_name||"UF server")+'</strong><span class="rc-dot '+(online?"is-online":"is-offline")+'"></span></span><span class="rc-server-endpoint">'+esc(endpointText(server.endpoints))+'</span><span class="rc-server-meta">'+esc(server.key_prefix?"License "+server.key_prefix+"…":"License unavailable")+' · '+state+'</span><span class="rc-server-meta">Last seen '+esc(fmt(server.last_seen))+'</span></button>';
    }).join("");
  }
  function renderCommands(commands){
    const host=$("rc-command-history");
    if(!commands?.length){host.innerHTML='<p class="rc-empty-small">No commands sent to this server yet.</p>';return;}
    host.innerHTML=commands.map(item=>{
      const expired=!item.done&&new Date(item.expires_at).getTime()<=Date.now();
      const state=item.done?"Acknowledged":expired?"Expired":"Waiting for server";
      return '<div class="rc-command-row"><code>'+esc(item.command)+'</code><span>'+state+'</span><small>'+esc(item.sent_by||"UF owner")+' · '+esc(fmt(item.created_at))+'</small></div>';
    }).join("");
  }
  async function refreshConsole(){
    if(!selected||busy||!active())return;
    busy=true;
    try{
      const data=await api("GET","console",null,{server_id:selected}), server=selectedServer();
      if(!server)return;
      server.is_online=!!data.server.is_online;server.online=!!data.server.online;server.last_seen=data.server.last_seen;server.revoked=!!data.server.revoked;
      const output=$("rc-output"),atBottom=output.scrollHeight-output.scrollTop-output.clientHeight<50;
      output.textContent=(data.lines||[]).map(line=>"["+fmt(line.at)+"] "+String(line.text??"")).join("\n") || "Waiting for console output. The server must be online with Remote Console enabled.";
      if(atBottom)output.scrollTop=output.scrollHeight;
      renderCommands(data.commands||[]);
      $("rc-server-detail").textContent=(server.customer_name||"UF server")+" · "+endpointText(server.endpoints)+" · "+(server.revoked?"Revoked":server.is_online?"Online":"Offline");
      $("rc-send-command").disabled=!server.is_online||server.revoked;
      $("rc-revoke-server").disabled=server.revoked;
      status(server.revoked?"Remote access revoked":server.is_online?"Connected":"Server offline",server.revoked?"revoked":server.is_online?"online":"offline");
      renderServers();
    }catch(e){error(e.message||String(e));}finally{busy=false;}
  }
  async function refreshServers(){
    if(!active())return;
    try{
      const data=await api("GET","servers");servers=data.servers||[];
      if(selected&&!servers.some(item=>item.server_id===selected))selected=null;
      if(!selected&&servers.length)selected=(servers.find(item=>item.is_online&&!item.revoked)||servers[0]).server_id;
      renderServers();
      if(selected)await refreshConsole();
      else{$("rc-server-detail").textContent="Select a connected server.";$("rc-output").textContent="No Remote Console servers are registered yet.";$("rc-command-history").innerHTML="";$("rc-send-command").disabled=true;$("rc-revoke-server").disabled=true;status("Waiting for server opt-in");}
    }catch(e){error(e.message||String(e));status("Service unavailable");}
  }
  $("rc-refresh").addEventListener("click",()=>{error();refreshServers();});
  $("rc-server-list").addEventListener("click",event=>{
    const button=event.target.closest("[data-rc-select]");if(!button)return;
    selected=button.dataset.rcSelect;error();renderServers();refreshConsole();
  });
  $("rc-command-form").addEventListener("submit",async event=>{
    event.preventDefault();
    const field=$("rc-command"),command=field.value.trim(),server=selectedServer();
    if(!server||!server.is_online||server.revoked){error("Select an online server with Remote Console enabled.");return;}
    if(!command||command.length>256||/[\u0000-\u001f\u007f]/.test(command)){error("Enter one Minecraft console command (1–256 characters, one line).");return;}
    if(/^\/?remote-console(?:\s|$)/i.test(command)){error("Remote Console must be enabled or disabled locally in the Minecraft server console.");return;}
    if(!confirm("Send this Minecraft server-console command to "+(server.customer_name||"the selected server")+"?\n\n"+command+"\n\nThis has Minecraft console authority. Only Minecraft commands are sent; no OS shell is available."))return;
    const button=$("rc-send-command");button.disabled=true;button.textContent="Sending…";error();
    try{await api("POST","",{action:"queue-command",server_id:selected,command});field.value="";await refreshConsole();}
    catch(e){error(e.message||String(e));}
    finally{button.textContent="Send command";const current=selectedServer();button.disabled=!current||!current.is_online||current.revoked;}
  });
  $("rc-revoke-server").addEventListener("click",async()=>{
    const server=selectedServer();if(!server||server.revoked)return;
    if(!confirm("Revoke Remote Console access for this server?\n\nThe server will disable Remote Console at its next connection check. To enable it again, a server owner/admin must type remote-console on in the local server console."))return;
    const button=$("rc-revoke-server");button.disabled=true;error();
    try{await api("POST","",{action:"revoke-server",server_id:selected});await refreshServers();}
    catch(e){error(e.message||String(e));button.disabled=false;}
  });
  document.querySelectorAll("[data-dashboard-tab]").forEach(tab=>tab.addEventListener("click",()=>{if(tab.dataset.dashboardTab==="remote-console"){error();refreshServers();}}));
  window.setInterval(()=>{if(active())refreshServers();},5000);
})();
