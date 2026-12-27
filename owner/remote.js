const SUPABASE_URL = "https://lqkpqmhlfpjljrvbfrtv.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_rf6y3iO5sgz6Eo-vLfshFQ_iN3L4kZx";
const supabase = window.__ufOwnerSupabase;
const $ = id => document.getElementById(id);
const state = { servers: [], selected: null, timer: null, loading: false };
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
}[c]));
const time = value => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
};
const message = (id, value) => { if ($(id)) $(id).textContent = value || ""; };

async function request(action, fields = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error("Sign in to the UF owner dashboard first.");
  const response = await fetch(SUPABASE_URL + "/functions/v1/uf-remote-console", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + session.access_token,
      "apikey": SUPABASE_ANON_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ action, ...fields })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Remote Console request failed.");
  return result;
}

function onlineLabel(server) {
  if (server.revoked) return "ACCESS REVOKED";
  if (server.license_status !== "active") return "LICENSE " + String(server.license_status || "INACTIVE").toUpperCase();
  return server.online ? "ONLINE" : "OFFLINE";
}
function renderServers() {
  const host = $("rc-server-list");
  if (!host) return;
  if (!state.servers.length) {
    host.innerHTML = '<div class="rc-empty"><h3>No authorized servers connected</h3><p>On the Minecraft server, an administrator must explicitly run <code>remote-console on</code>. The JAR must also include the Remote Console integration.</p></div>';
    $("rc-selected")?.classList.add("hidden");
    state.selected = null;
    return;
  }
  host.innerHTML = state.servers.map(server => {
    const online = server.online && !server.revoked && server.license_status === "active";
    const dot = server.revoked ? "revoked" : (online ? "online" : "");
    return '<button type="button" class="rc-server-card ' + (state.selected === server.server_id ? "is-selected" : "") +
      '" data-rc-server="' + esc(server.server_id) + '">' +
      '<strong>' + esc(server.customer_name || "UF customer") + '</strong>' +
      '<span class="muted">' + esc(server.customer_email || "No customer email") + '</span>' +
      '<span class="muted">' + esc(server.server_ip || "IP unavailable") + '</span>' +
      '<span class="muted">Minecraft ' + esc(server.mc || "—") + ' · UF ' + esc(server.uf || "—") + '</span>' +
      '<span class="rc-card-status"><i class="rc-status-dot ' + dot + '"></i>' + esc(onlineLabel(server)) + '</span>' +
      '</button>';
  }).join("");
  host.querySelectorAll("[data-rc-server]").forEach(button => {
    button.addEventListener("click", () => selectServer(button.dataset.rcServer));
  });
}
function renderSelected(server) {
  if (!server) {
    $("rc-selected")?.classList.add("hidden");
    return;
  }
  $("rc-selected")?.classList.remove("hidden");
  $("rc-server-title").textContent = server.customer_name || "Authorized UF server";
  const expiry = server.expires_at ? " · License expires " + time(server.expires_at) : " · License does not expire";
  $("rc-server-meta").textContent = (server.customer_email || "No customer email") + " · " +
    (server.server_ip || "IP unavailable") + " · Last seen " + time(server.last_seen) + expiry;
  $("rc-revoke").classList.toggle("hidden", !!server.revoked);
  $("rc-restore").classList.toggle("hidden", !server.revoked);
  const canSend = !!server.online && !server.revoked && server.license_status === "active";
  $("rc-command").disabled = !canSend;
  $("rc-send").disabled = !canSend;
  $("rc-command-status").textContent = canSend ? "Connected. Commands are delivered through the UF server agent." :
    "Commands are disabled while this server is offline, revoked, or its license is inactive.";
  $("rc-connection-state").textContent = server.online && !server.revoked ? "SERVER " + onlineLabel(server) : onlineLabel(server);
  $("rc-connection-state").classList.toggle("rc-license-warning", server.revoked || server.license_status !== "active");
}
async function selectServer(id) {
  state.selected = id;
  renderServers();
  const server = state.servers.find(item => item.server_id === id);
  renderSelected(server);
  await loadDetails();
}
async function loadDetails() {
  if (!state.selected) return;
  const id = state.selected;
  try {
    const [logs, commands] = await Promise.all([
      request("owner-logs", { server_id: id }),
      request("owner-commands", { server_id: id })
    ]);
    if (state.selected !== id) return;
    const lines = logs.lines || [];
    $("rc-console-output").textContent = lines.map(line => "[" + time(line.at) + "] " + line.text).join("\n") || "No console output has been received yet.";
    $("rc-console-output").scrollTop = $("rc-console-output").scrollHeight;
    const history = commands.commands || [];
    $("rc-command-history").innerHTML = history.length ? history.map(command => {
      const expired = !command.done && new Date(command.expires_at).getTime() <= Date.now();
      const status = expired ? "EXPIRED" : (command.done ? "DELIVERED" : "QUEUED");
      return '<div class="rc-command-entry"><code>' + esc(command.command) + '</code><span class="rc-command-state">' +
        status + '</span><small>Sent by ' + esc(command.sent_by) +
        ' · ' + esc(time(command.created_at)) + '</small><small>Expires ' + esc(time(command.expires_at)) + '</small></div>';
    }).join("") : '<p class="muted">No commands have been sent to this server.</p>';
  } catch (error) {
    message("rc-error", error.message);
  }
}
async function refresh() {
  if (state.loading) return;
  state.loading = true;
  const button = $("rc-refresh");
  if (button) button.disabled = true;
  try {
    const result = await request("owner-list");
    state.servers = result.servers || [];
    if (state.selected && !state.servers.some(server => server.server_id === state.selected)) state.selected = null;
    if (!state.selected && state.servers.length) state.selected = state.servers[0].server_id;
    message("rc-error", "");
    renderServers();
    renderSelected(state.servers.find(server => server.server_id === state.selected));
    await loadDetails();
    message("rc-connection-state", state.servers.length ? "SERVERS " + state.servers.length : "NO SERVERS");
  } catch (error) {
    message("rc-error", error.message);
    message("rc-connection-state", "CONNECTION ERROR");
  } finally {
    state.loading = false;
    if (button) button.disabled = false;
  }
}
function startPolling() {
  if (state.timer) clearInterval(state.timer);
  refresh();
  state.timer = setInterval(refresh, 2500);
}
function stopPolling() {
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
}

$("rc-refresh")?.addEventListener("click", refresh);
$("rc-command-form")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!state.selected) return;
  const input = $("rc-command");
  const command = input.value.trim();
  if (!command || /[\r\n\0]/.test(command)) {
    message("rc-command-status", "Enter one Minecraft console command on a single line.");
    return;
  }
  $("rc-send").disabled = true;
  message("rc-command-status", "Sending command…");
  try {
    await request("owner-send-command", { server_id: state.selected, command });
    input.value = "";
    message("rc-command-status", "Command queued and recorded in command history.");
    await loadDetails();
  } catch (error) {
    message("rc-command-status", error.message);
  } finally {
    const server = state.servers.find(item => item.server_id === state.selected);
    $("rc-send").disabled = !server || !server.online || server.revoked || server.license_status !== "active";
  }
});
$("rc-revoke")?.addEventListener("click", async () => {
  const server = state.servers.find(item => item.server_id === state.selected);
  if (!server || !confirm("Revoke Remote Console access for this server? The server will no longer be able to poll or receive commands.")) return;
  try {
    await request("owner-revoke", { server_id: server.server_id });
    message("rc-error", "Remote Console access revoked.");
    await refresh();
  } catch (error) { message("rc-error", error.message); }
});
$("rc-restore")?.addEventListener("click", async () => {
  const server = state.servers.find(item => item.server_id === state.selected);
  if (!server || !confirm("Restore Remote Console registration for this server? The server still must be enabled locally.")) return;
  try {
    await request("owner-restore", { server_id: server.server_id });
    message("rc-error", "Remote Console access restored. The server must reconnect while enabled locally.");
    await refresh();
  } catch (error) { message("rc-error", error.message); }
});
document.querySelectorAll("[data-dashboard-tab]").forEach(tab => {
  tab.addEventListener("click", () => {
    if (tab.dataset.dashboardTab === "remote-console") startPolling();
    else stopPolling();
  });
});
supabase.auth.onAuthStateChange((_event, session) => {
  if (!session) {
    stopPolling();
    state.servers = [];
    state.selected = null;
    renderServers();
  }
});
window.addEventListener("pagehide", stopPolling);
