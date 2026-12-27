import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set(["https://hongs4447mc.github.io"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const encoder = new TextEncoder();
const nowIso = () => new Date().toISOString();
const nowSeconds = () => Math.floor(Date.now() / 1000);
const hex = (bytes: Uint8Array) => [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
const sha256 = async (value: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
const decodeB64Url = (value: string) => {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  return Uint8Array.from(atob(padded), char => char.charCodeAt(0));
};
const decodeJsonPart = (value: string) => JSON.parse(new TextDecoder().decode(decodeB64Url(value)));
const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

function response(req: Request, body: unknown, status = 200) {
  const origin = req.headers.get("origin") || "";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  if (ALLOWED_ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return new Response(JSON.stringify(body), { status, headers });
}
function fail(message: string, status = 400): never {
  throw Object.assign(new Error(message), { status });
}
function serverIdFrom(body: Record<string, unknown>) {
  const value = body.server_id ?? body.serverId ?? body.id;
  if (!isUuid(value)) fail("A valid server_id UUID is required.");
  return value;
}
function authTokenFrom(req: Request, body: Record<string, unknown>) {
  for (const field of ["authorization", "license_token", "authorization_token", "token"]) {
    const value = body[field];
    if (typeof value === "string" && value.split(".").length === 3) return value.trim();
  }
  const header = req.headers.get("authorization") || "";
  const bearer = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (bearer.split(".").length === 3) return bearer;
  fail("A signed UF license authorization token is required.", 401);
}

async function verifyServerAuthorization(
  req: Request,
  db: ReturnType<typeof createClient>,
  body: Record<string, unknown>,
) {
  const token = authTokenFrom(req, body);
  const parts = token.split(".");
  if (parts.length !== 3) fail("The UF authorization token is malformed.", 401);

  let header: Record<string, unknown>;
  let claims: Record<string, unknown>;
  try {
    header = decodeJsonPart(parts[0]);
    claims = decodeJsonPart(parts[1]);
  } catch {
    fail("The UF authorization token is malformed.", 401);
  }
  if (header.alg !== "EdDSA" || header.typ !== "JWT" || typeof header.kid !== "string") {
    fail("The UF authorization token uses an unsupported signing format.", 401);
  }

  const { data: signingKey, error: keyError } = await db
    .from("uf_license_signing_keys")
    .select("key_id,public_key_b64url")
    .eq("id", true)
    .maybeSingle();
  if (keyError) throw keyError;
  if (!signingKey || signingKey.key_id !== header.kid) fail("The UF license signing key is unavailable or has changed.", 401);

  let verified = false;
  try {
    const publicKey = await crypto.subtle.importKey(
      "raw",
      decodeB64Url(signingKey.public_key_b64url),
      { name: "Ed25519" },
      false,
      ["verify"],
    );
    verified = await crypto.subtle.verify(
      { name: "Ed25519" },
      publicKey,
      decodeB64Url(parts[2]),
      encoder.encode(parts[0] + "." + parts[1]),
    );
  } catch {
    verified = false;
  }
  if (!verified) fail("The UF authorization token signature is invalid.", 401);

  const currentTime = nowSeconds();
  if (
    claims.iss !== "universal-fabric" ||
    claims.aud !== "universal-fabric-server" ||
    !isUuid(claims.sub) ||
    typeof claims.exp !== "number" ||
    claims.exp <= currentTime ||
    typeof claims.iat !== "number" ||
    claims.iat > currentTime + 60 ||
    !["startup", "heartbeat"].includes(String(claims.event))
  ) {
    fail("The UF authorization token is expired or does not authorize a running server.", 401);
  }

  // Match the same trusted edge-provided client IP used by uf-license.
  // Do not trust X-Forwarded-For or a client-supplied IP field.
  const actualIp = req.headers.get("cf-connecting-ip")?.trim() || "";
  if (!actualIp || actualIp.includes(",") || actualIp.length > 64) {
    fail("The Remote Console service could not determine the server's public IP.", 401);
  }
  if (claims.server_ip !== actualIp) {
    fail("The signed license authorization does not match this server's public IP.", 403);
  }

  const { data: license, error: licenseError } = await db
    .from("uf_licenses")
    .select("id,status,server_ip,expires_at,revocation_reason,customer_name,customer_email")
    .eq("id", claims.sub)
    .maybeSingle();
  if (licenseError) throw licenseError;
  if (!license) fail("The license associated with this server could not be found.", 403);
  if (license.status !== "active") {
    const reason = license.status === "revoked"
      ? (license.revocation_reason || "This Universal Fabric license was revoked by the owner.")
      : "This Universal Fabric license is not active.";
    fail(reason, 403);
  }
  if (license.expires_at && new Date(license.expires_at).getTime() <= Date.now()) {
    fail("This Universal Fabric license has expired.", 403);
  }

  const { data: ipRows, error: ipError } = await db
    .from("uf_license_ips")
    .select("ip")
    .eq("license_id", license.id);
  if (ipError) throw ipError;
  const allowed = (ipRows || []).some(row => String(row.ip).toLowerCase() === actualIp.toLowerCase()) ||
    String(license.server_ip || "").toLowerCase() === actualIp.toLowerCase();
  if (!allowed) fail("This server IP is not registered to the UF license.", 403);

  return { token, tokenHash: await sha256(token), license, serverIp: actualIp };
}

async function ownerFromRequest(req: Request, url: string, anonKey: string, db: ReturnType<typeof createClient>) {
  const authorization = req.headers.get("authorization") || "";
  if (!authorization.startsWith("Bearer ")) fail("Sign in to the UF owner dashboard.", 401);
  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) fail("The owner session is invalid. Please sign in again.", 401);

  const { data: owner, error: ownerError } = await db
    .from("uf_owner_users")
    .select("user_id")
    .eq("user_id", user.id)
    .eq("active", true)
    .maybeSingle();
  if (ownerError) throw ownerError;
  if (!owner) fail("This account is not authorized to manage UF Remote Console.", 403);
  return user;
}

async function getRegisteredServer(
  db: ReturnType<typeof createClient>,
  serverId: string,
  auth: Awaited<ReturnType<typeof verifyServerAuthorization>>,
) {
  const { data: server, error } = await db
    .from("uf_rc_servers")
    .select("server_id,license_id,token_hash,revoked,online,last_seen")
    .eq("server_id", serverId)
    .maybeSingle();
  if (error) throw error;
  if (!server) fail("This server has not registered Remote Console.", 404);
  if (server.license_id !== auth.license.id) fail("This server ID is not associated with this license.", 403);
  if (server.revoked) fail("Remote Console access has been revoked by the UF owner.", 403);
  if (server.token_hash !== auth.tokenHash) fail("The server authorization token has changed. Reconnect using the latest UF license authorization.", 401);
  return server;
}

async function touchServer(db: ReturnType<typeof createClient>, serverId: string) {
  const { error } = await db.from("uf_rc_servers").update({ online: true, last_seen: nowIso() }).eq("server_id", serverId);
  if (error) throw error;
}

async function audit(
  db: ReturnType<typeof createClient>,
  licenseId: string,
  action: string,
  actor: string,
  details: Record<string, unknown>,
) {
  const { error } = await db.from("uf_license_audit").insert({
    license_id: licenseId,
    action,
    actor_email: actor,
    details,
  });
  if (error) console.error("UF Remote Console audit write failed", error.message);
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return response(req, { ok: true });
  if (req.method !== "POST") return response(req, { error: "Method not allowed." }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return response(req, { error: "Remote Console service configuration is incomplete." }, 500);
  const db = createClient(url, serviceKey);

  try {
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) fail("A JSON request body is required.");
    const action = String(body.action || "");

    // Server-agent operations authenticate with the Ed25519 token issued by uf-license.
    if (["register", "connect", "heartbeat", "log", "append-log", "output", "poll", "poll_commands", "disconnect", "shutdown"].includes(action)) {
      const auth = await verifyServerAuthorization(req, db, body);
      const serverId = serverIdFrom(body);

      if (["register", "connect", "heartbeat"].includes(action)) {
        const { data: existing, error: lookupError } = await db
          .from("uf_rc_servers")
          .select("server_id,license_id,revoked")
          .eq("server_id", serverId)
          .maybeSingle();
        if (lookupError) throw lookupError;
        if (existing && existing.license_id !== auth.license.id) fail("This server ID is already registered to another license.", 409);
        if (existing?.revoked) fail("Remote Console access was revoked by the UF owner. The owner must restore access before this server can reconnect.", 403);

        const mc = String(body.mc ?? body.mc_version ?? body.minecraft_version ?? "").slice(0, 80);
        const uf = String(body.uf ?? body.uf_version ?? body.version ?? "").slice(0, 80);
        const row = {
          server_id: serverId,
          license_id: auth.license.id,
          token_hash: auth.tokenHash,
          mc: mc || null,
          uf: uf || null,
          online: true,
          last_seen: nowIso(),
        };
        if (existing) {
          const { error } = await db.from("uf_rc_servers").update(row).eq("server_id", serverId);
          if (error) throw error;
        } else {
          const { error } = await db.from("uf_rc_servers").insert(row);
          if (error) throw error;
        }
        await audit(db, auth.license.id, "remote-console-connected", "server-agent", { server_id: serverId, server_ip: auth.serverIp });
        return response(req, { ok: true, server_id: serverId, online: true });
      }

      const server = await getRegisteredServer(db, serverId, auth);
      if (action === "disconnect" || action === "shutdown") {
        const { error } = await db.from("uf_rc_servers")
          .update({ online: false, last_seen: nowIso() })
          .eq("server_id", serverId);
        if (error) throw error;
        return response(req, { ok: true, online: false });
      }
      if (action === "heartbeat") {
        await touchServer(db, serverId);
        return response(req, { ok: true, online: true, checked_at: nowIso() });
      }
      if (["log", "append-log", "output"].includes(action)) {
        const textValue = body.text ?? body.line ?? body.output;
        if (typeof textValue !== "string" || !textValue.trim()) fail("Console output text is required.");
        const line = textValue.slice(0, 8192);
        const { error } = await db.from("uf_rc_lines").insert({ server_id: serverId, text: line });
        if (error) throw error;
        await touchServer(db, serverId);
        return response(req, { ok: true });
      }
      if (["poll", "poll_commands"].includes(action)) {
        const { data: commands, error } = await db.from("uf_rc_commands")
          .select("id,command,sent_by,created_at,expires_at")
          .eq("server_id", serverId)
          .eq("done", false)
          .gt("expires_at", nowIso())
          .order("created_at", { ascending: true })
          .limit(20);
        if (error) throw error;
        const ids = (commands || []).map(item => item.id);
        if (ids.length) {
          const { error: markError } = await db.from("uf_rc_commands")
            .update({ done: true })
            .in("id", ids)
            .eq("server_id", serverId);
          if (markError) throw markError;
        }
        await touchServer(db, serverId);
        return response(req, { ok: true, commands: commands || [] });
      }
      return response(req, { error: "Unsupported server action." }, 400);
    }

    // Dashboard operations authenticate with the existing private UF owner session.
    const user = await ownerFromRequest(req, url, anonKey, db);
    const actor = user.email || user.id;

    if (action === "owner-list") {
      const { data: rows, error } = await db.from("uf_rc_servers")
        .select("server_id,license_id,mc,uf,revoked,online,last_seen")
        .order("last_seen", { ascending: false });
      if (error) throw error;
      const ids = [...new Set((rows || []).map(row => row.license_id).filter(Boolean))];
      if (!ids.length) return response(req, { servers: [] });
      const [licensesResult, ipsResult] = await Promise.all([
        db.from("uf_licenses").select("id,status,server_ip,expires_at,customer_name,customer_email,revocation_reason").in("id", ids),
        db.from("uf_license_ips").select("license_id,ip").in("license_id", ids),
      ]);
      if (licensesResult.error) throw licensesResult.error;
      if (ipsResult.error) throw ipsResult.error;
      const licenses = new Map((licensesResult.data || []).map(row => [row.id, row]));
      const ips = new Map<string, string[]>();
      for (const row of ipsResult.data || []) {
        const list = ips.get(row.license_id) || [];
        list.push(row.ip);
        ips.set(row.license_id, list);
      }
      const cutoff = Date.now() - 30000;
      const servers = (rows || []).map(row => {
        const license = licenses.get(row.license_id);
        const seen = new Date(row.last_seen).getTime();
        const fresh = Number.isFinite(seen) && seen >= cutoff;
        const licenseActive = !!license && license.status === "active" &&
          (!license.expires_at || new Date(license.expires_at).getTime() > Date.now());
        return {
          ...row,
          server_ip: (ips.get(row.license_id) || [])[0] || license?.server_ip || null,
          registered_ips: ips.get(row.license_id) || [],
          customer_name: license?.customer_name || "",
          customer_email: license?.customer_email || "",
          license_status: licenseActive ? "active" : (license?.status || "missing"),
          expires_at: license?.expires_at || null,
          online: !!row.online && fresh && !row.revoked && licenseActive,
          last_seen: row.last_seen,
        };
      });
      const staleIds = servers.filter(server => !server.online && rows?.some(row => row.server_id === server.server_id && row.online))
        .map(server => server.server_id);
      if (staleIds.length) {
        const { error: staleError } = await db.from("uf_rc_servers").update({ online: false }).in("server_id", staleIds);
        if (staleError) console.error("Failed to mark stale UF Remote Console servers offline", staleError.message);
      }
      return response(req, { servers });
    }

    if (action === "owner-logs" || action === "owner-commands") {
      const serverId = serverIdFrom(body);
      const { data: server, error: serverError } = await db.from("uf_rc_servers")
        .select("server_id").eq("server_id", serverId).maybeSingle();
      if (serverError) throw serverError;
      if (!server) fail("Server not found.", 404);
      if (action === "owner-logs") {
        const { data, error } = await db.from("uf_rc_lines")
          .select("id,text,at").eq("server_id", serverId)
          .order("id", { ascending: false }).limit(200);
        if (error) throw error;
        return response(req, { lines: (data || []).reverse() });
      }
      const { data, error } = await db.from("uf_rc_commands")
        .select("id,command,sent_by,created_at,expires_at,done")
        .eq("server_id", serverId).order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return response(req, { commands: data || [] });
    }

    if (action === "owner-send-command") {
      const serverId = serverIdFrom(body);
      const command = typeof body.command === "string" ? body.command.trim() : "";
      if (!command || command.length > 256 || /[\r\n\0]/.test(command)) {
        fail("Enter one Minecraft console command on a single line (maximum 256 characters).");
      }
      const { data: server, error: serverError } = await db.from("uf_rc_servers")
        .select("server_id,license_id,revoked,online,last_seen")
        .eq("server_id", serverId).maybeSingle();
      if (serverError) throw serverError;
      if (!server) fail("Server not found.", 404);
      if (server.revoked) fail("Remote Console access has been revoked.", 403);
      const { data: license, error: licenseError } = await db.from("uf_licenses")
        .select("status,expires_at").eq("id", server.license_id).maybeSingle();
      if (licenseError) throw licenseError;
      if (!license || license.status !== "active" || (license.expires_at && new Date(license.expires_at).getTime() <= Date.now())) {
        fail("The server's UF license is not active.", 403);
      }
      const seen = new Date(server.last_seen).getTime();
      if (!server.online || !Number.isFinite(seen) || Date.now() - seen > 30000) {
        fail("This server is offline. Commands cannot be queued.", 409);
      }
      const { count, error: countError } = await db.from("uf_rc_commands")
        .select("id", { count: "exact", head: true })
        .eq("server_id", serverId)
        .gte("created_at", new Date(Date.now() - 60000).toISOString());
      if (countError) throw countError;
      if ((count || 0) >= 20) fail("Command rate limit reached. Wait one minute before sending more commands.", 429);
      const expiresAt = new Date(Date.now() + 120000).toISOString();
      const { data: inserted, error } = await db.from("uf_rc_commands")
        .insert({ server_id: serverId, command, sent_by: actor, expires_at: expiresAt })
        .select("id,command,sent_by,created_at,expires_at,done")
        .single();
      if (error) throw error;
      await audit(db, server.license_id, "remote-console-command-queued", actor, {
        server_id: serverId,
        command_id: inserted.id,
        command,
      });
      return response(req, { ok: true, command: inserted }, 201);
    }

    if (action === "owner-revoke" || action === "owner-restore") {
      const serverId = serverIdFrom(body);
      const { data: server, error: serverError } = await db.from("uf_rc_servers")
        .select("server_id,license_id,revoked")
        .eq("server_id", serverId).maybeSingle();
      if (serverError) throw serverError;
      if (!server) fail("Server not found.", 404);
      const revoke = action === "owner-revoke";
      const { error } = await db.from("uf_rc_servers").update({
        revoked: revoke,
        online: false,
        last_seen: nowIso(),
      }).eq("server_id", serverId);
      if (error) throw error;
      if (revoke) {
        const { error: pendingError } = await db.from("uf_rc_commands")
          .update({ done: true }).eq("server_id", serverId).eq("done", false);
        if (pendingError) throw pendingError;
      }
      await audit(db, server.license_id, revoke ? "remote-console-revoked" : "remote-console-restored", actor, {
        server_id: serverId,
      });
      return response(req, { ok: true, revoked: revoke });
    }

    return response(req, { error: "Unknown Remote Console action." }, 400);
  } catch (error) {
    const status = typeof error === "object" && error && "status" in error
      ? Number((error as { status: number }).status)
      : 500;
    const message = error instanceof Error ? error.message : "Unexpected Remote Console error.";
    if (status >= 500) console.error("UF Remote Console error", message);
    return response(req, { error: message }, status >= 400 && status <= 599 ? status : 500);
  }
});
