import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

type DbClient = SupabaseClient<any, "public", "public", any, any>;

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
  db: DbClient,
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
    .eq("license_id", license.id)
    .eq("ip", actualIp)
    .limit(1);
  if (ipError) throw ipError;
  // Let PostgreSQL compare inet values so equivalent IPv6 spellings normalize correctly.
  if (!ipRows?.length) fail("This server IP is not registered to the UF license.", 403);

  const agentSecret = typeof body.token === "string" ? body.token.trim() : "";
  if (!/^[a-f0-9]{64}$/i.test(agentSecret)) {
    fail("The Remote Console server secret is missing or invalid.", 401);
  }
  // The JAR's stable random secret is separate from the 24-hour license JWT.
  // Hashing this value allows the JWT to rotate without disconnecting the agent.
  return { token, tokenHash: await sha256(agentSecret.toLowerCase()), license, serverIp: actualIp };
}

async function ownerFromRequest(req: Request, url: string, anonKey: string, db: DbClient) {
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
  db: DbClient,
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

async function touchServer(db: DbClient, serverId: string) {
  const { error } = await db.from("uf_rc_servers").update({ online: true, last_seen: nowIso() }).eq("server_id", serverId);
  if (error) throw error;
}

async function audit(
  db: DbClient,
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

    // The current server-friends JAR sends one combined sync request every two seconds.
    // It carries the rotating signed UF license JWT in Authorization and its own stable
    // random 32-byte secret in body.token.
    if (["sync", "revoke", "offline"].includes(action)) {
      if (body.v !== 1) fail("Unsupported Remote Console protocol version.", 400);
      const auth = await verifyServerAuthorization(req, db, body);
      const serverId = serverIdFrom(body);
      const { data: existing, error: lookupError } = await db.from("uf_rc_servers")
        .select("server_id,license_id,token_hash,revoked")
        .eq("server_id", serverId)
        .maybeSingle();
      if (lookupError) throw lookupError;
      if (existing && existing.license_id !== auth.license.id) {
        fail("This server ID is already registered to another license.", 403);
      }

      if (action === "sync" && existing?.revoked) {
        // The Java agent only switches itself OFF when a successful HTTP 200 response
        // contains { revoked: true }. Do not return a 403 here.
        return response(req, { ok: false, revoked: true, error: "Remote Console access was revoked by the UF owner." });
      }
      if (existing && existing.token_hash !== auth.tokenHash) {
        fail("The Remote Console server secret does not match its registration.", 401);
      }

      if (!existing && action !== "sync") {
        return response(req, { ok: true, online: false });
      }

      if (!existing && action === "sync") {
        const mc = String(body.mc ?? "").slice(0, 80) || null;
        const uf = String(body.uf ?? "").slice(0, 80) || null;
        const { error } = await db.from("uf_rc_servers").insert({
          server_id: serverId,
          license_id: auth.license.id,
          token_hash: auth.tokenHash,
          mc,
          uf,
          online: true,
          last_seen: nowIso(),
        });
        if (error) throw error;
        await audit(db, auth.license.id, "remote-console-connected", "server-agent", {
          server_id: serverId,
          server_ip: auth.serverIp,
          mc,
          uf,
        });
      } else if (action === "sync") {
        const mc = String(body.mc ?? "").slice(0, 80) || null;
        const uf = String(body.uf ?? "").slice(0, 80) || null;
        const { data: refreshed, error } = await db.from("uf_rc_servers").update({
          mc,
          uf,
          online: true,
          last_seen: nowIso(),
        }).eq("server_id", serverId).eq("revoked", false).select("server_id").maybeSingle();
        if (error) throw error;
        if (!refreshed) {
          return response(req, { ok: false, revoked: true, error: "Remote Console access was revoked by the UF owner." });
        }
      }

      // The JAR batches console output and command acknowledgements into each sync.
      const ackIds = Array.isArray(body.acks)
        ? body.acks.filter((value: unknown): value is string => isUuid(value)).slice(0, 200)
        : [];
      if (ackIds.length) {
        const { error } = await db.from("uf_rc_commands")
          .update({ done: true })
          .eq("server_id", serverId)
          .eq("done", false)
          .in("id", ackIds);
        if (error) throw error;
      }

      const inputLines = Array.isArray(body.lines)
        ? body.lines.filter((value: unknown): value is string => typeof value === "string" && value.length > 0).slice(0, 200)
        : [];
      if (inputLines.length) {
        const rows = inputLines.map((value: string) => ({
          server_id: serverId,
          text: value.slice(0, 2000),
        }));
        const { error } = await db.from("uf_rc_lines").insert(rows);
        if (error) throw error;
      }

      if (action === "revoke") {
        const { error } = await db.from("uf_rc_servers")
          .update({ revoked: true, online: false, last_seen: nowIso() })
          .eq("server_id", serverId);
        if (error) throw error;
        const { error: pendingError } = await db.from("uf_rc_commands")
          .update({ expires_at: nowIso() })
          .eq("server_id", serverId)
          .eq("done", false);
        if (pendingError) throw pendingError;
        await audit(db, auth.license.id, "remote-console-disabled-locally", "server-agent", {
          server_id: serverId,
          server_ip: auth.serverIp,
        });
        return response(req, { ok: true, online: false, revoked: true });
      }

      if (action === "offline") {
        const { error } = await db.from("uf_rc_servers")
          .update({ online: false, last_seen: nowIso() })
          .eq("server_id", serverId);
        if (error) throw error;
        return response(req, { ok: true, online: false });
      }

      const { data: commands, error: commandError } = await db.from("uf_rc_commands")
        .select("id,command,sent_by,expires_at")
        .eq("server_id", serverId)
        .eq("done", false)
        .gt("expires_at", nowIso())
        .order("created_at", { ascending: true })
        .limit(200);
      if (commandError) throw commandError;

      // Re-read the revocation flag immediately before returning commands.
      // This closes the window where the owner revokes access while a sync is ingesting logs.
      const { data: finalServer, error: finalServerError } = await db.from("uf_rc_servers")
        .select("revoked")
        .eq("server_id", serverId)
        .maybeSingle();
      if (finalServerError) throw finalServerError;
      if (!finalServer || finalServer.revoked) {
        return response(req, { ok: false, revoked: true, error: "Remote Console access was revoked by the UF owner." });
      }

      // RemoteConsole.remote() expects the sender in "by" and expiry as Unix seconds.
      const payload = (commands || []).map(item => ({
        id: item.id,
        command: item.command,
        by: item.sent_by,
        expires_at: Math.floor(new Date(item.expires_at).getTime() / 1000),
      }));
      return response(req, { ok: true, commands: payload });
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
        const expired = !!license?.expires_at && new Date(license.expires_at).getTime() <= Date.now();
        const licenseActive = !!license && license.status === "active" && !expired;
        const licenseStatus = !license ? "missing" : (expired && license.status === "active" ? "expired" : license.status);
        return {
          ...row,
          server_ip: (ips.get(row.license_id) || [])[0] || license?.server_ip || null,
          registered_ips: ips.get(row.license_id) || [],
          customer_name: license?.customer_name || "",
          customer_email: license?.customer_email || "",
          license_status: licenseStatus,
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

    if (action === "owner-revoke") {
      const serverId = serverIdFrom(body);
      const { data: server, error: serverError } = await db.from("uf_rc_servers")
        .select("server_id,license_id,revoked")
        .eq("server_id", serverId).maybeSingle();
      if (serverError) throw serverError;
      if (!server) fail("Server not found.", 404);
      if (server.revoked) return response(req, { ok: true, revoked: true });
      const { error } = await db.from("uf_rc_servers").update({
        revoked: true,
        online: false,
        last_seen: nowIso(),
      }).eq("server_id", serverId);
      if (error) throw error;
      const { error: pendingError } = await db.from("uf_rc_commands")
        .update({ expires_at: nowIso() }).eq("server_id", serverId).eq("done", false);
      if (pendingError) throw pendingError;
      await audit(db, server.license_id, "remote-console-revoked", actor, {
        server_id: serverId,
      });
      return response(req, { ok: true, revoked: true });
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
