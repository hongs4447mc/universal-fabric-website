import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "https://hongs4447mc.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};
const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
});
const encoder = new TextEncoder();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fromB64url = (value: string) => {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(padded), c => c.charCodeAt(0));
};
const decodeJson = (part: string) => JSON.parse(new TextDecoder().decode(fromB64url(part)));
const sha256 = async (value: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))))
    .map(x => x.toString(16).padStart(2, "0")).join("");
function constantTimeEqual(a: string, b: string) {
  const x = encoder.encode(a), y = encoder.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
function normalizeIp(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase().replace(/\/\d+$/, "") : "";
}
function clientIp(req: Request) {
  const value = req.headers.get("cf-connecting-ip")?.trim() ?? "";
  return value && value.length <= 64 && !value.includes(",") ? value : "";
}
function bearer(req: Request) {
  const value = req.headers.get("Authorization") ?? "";
  return value.startsWith("Bearer ") ? value.slice(7).trim() : "";
}
function cleanLine(value: unknown) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").slice(0, 2000);
}
function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

async function verifyLicenseJwt(token: string, db: ReturnType<typeof createClient>) {
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some(x => !x)) throw new Error("Invalid UF server authorization.");
  const header = decodeJson(parts[0]);
  const claims = decodeJson(parts[1]);
  if (header?.alg !== "EdDSA" || header?.typ !== "JWT" || typeof header?.kid !== "string") {
    throw new Error("Unsupported UF server authorization.");
  }
  const { data: key, error } = await db.from("uf_license_signing_keys")
    .select("public_key_b64url,key_id").eq("id", true).eq("key_id", header.kid).maybeSingle();
  if (error) throw error;
  if (!key?.public_key_b64url) throw new Error("Unknown UF signing key.");
  const publicKey = await crypto.subtle.importKey("raw", fromB64url(key.public_key_b64url),
    { name: "Ed25519" }, false, ["verify"]);
  const valid = await crypto.subtle.verify({ name: "Ed25519" }, publicKey, fromB64url(parts[2]),
    encoder.encode(parts[0] + "." + parts[1]));
  if (!valid) throw new Error("UF server authorization signature is invalid.");

  const now = Math.floor(Date.now() / 1000);
  const issued = Number(claims?.iat), expires = Number(claims?.exp);
  if (claims?.iss !== "universal-fabric" || claims?.aud !== "universal-fabric-server" ||
      !isUuid(claims?.sub) || typeof claims?.server_ip !== "string" ||
      !["startup", "heartbeat"].includes(claims?.event) ||
      !Number.isInteger(issued) || !Number.isInteger(expires) ||
      issued <= 0 || issued > now + 300 || expires <= now || expires <= issued || expires - issued > 86700) {
    throw new Error("UF server authorization is expired or has invalid claims.");
  }
  const port = claims.server_port === null || claims.server_port === undefined ? null : Number(claims.server_port);
  if (port !== null && (!Number.isInteger(port) || port < 1 || port > 65535)) {
    throw new Error("UF server authorization has an invalid port.");
  }
  return { licenseId: claims.sub as string, ip: normalizeIp(claims.server_ip), port };
}

async function requireOwner(req: Request, db: ReturnType<typeof createClient>, url: string, anon: string) {
  const accessToken = bearer(req);
  if (!accessToken) return { user: null, response: out({ error: "Sign in required." }, 401) };
  const userClient = createClient(url, anon, { global: { headers: { Authorization: "Bearer " + accessToken } } });
  const { data: { user }, error } = await userClient.auth.getUser();
  if (error || !user) return { user: null, response: out({ error: "Your owner session is invalid. Sign in again." }, 401) };
  const { data: owner, error: ownerError } = await db.from("uf_owner_users")
    .select("user_id").eq("user_id", user.id).eq("active", true).maybeSingle();
  if (ownerError) throw ownerError;
  if (!owner) return { user: null, response: out({ error: "This account is not authorized for the UF owner dashboard." }, 403) };
  return { user, response: null };
}

async function serverRequest(req: Request, db: ReturnType<typeof createClient>, body: Record<string, unknown>) {
  const token = bearer(req);
  if (!token) return out({ error: "Missing UF server authorization." }, 401);
  let claims: Awaited<ReturnType<typeof verifyLicenseJwt>>;
  try { claims = await verifyLicenseJwt(token, db); }
  catch (error) { return out({ error: error instanceof Error ? error.message : "Invalid UF authorization." }, 401); }

  const ip = clientIp(req);
  if (!ip || normalizeIp(ip) !== claims.ip) return out({ error: "The connecting public IP does not match the signed UF authorization." }, 403);
  const serverId = body.server_id;
  const secret = body.token;
  const action = body.action;
  if (!isUuid(serverId) || typeof secret !== "string" || !/^[a-f0-9]{64}$/i.test(secret)) {
    return out({ error: "A valid Remote Console server ID and token are required." }, 400);
  }
  if (!["sync", "offline", "revoke"].includes(String(action))) return out({ error: "Unknown Remote Console action." }, 400);
  const tokenHash = await sha256(secret);
  const nowIso = new Date().toISOString();

  const { data: license, error: licenseError } = await db.from("uf_licenses")
    .select("id,status,expires_at").eq("id", claims.licenseId).maybeSingle();
  if (licenseError) throw licenseError;
  const { data: current, error: currentError } = await db.from("uf_rc_servers")
    .select("server_id,license_id,token_hash,revoked,online,last_seen")
    .eq("server_id", serverId).maybeSingle();
  if (currentError) throw currentError;
  if (current && (current.license_id !== claims.licenseId || !constantTimeEqual(current.token_hash, tokenHash))) {
    return out({ error: "Remote Console server credentials do not match." }, 403);
  }
  if (current?.revoked) return out({ revoked: true });

  const licenseInactive = !license || license.status !== "active" ||
    (license.expires_at && new Date(license.expires_at).getTime() <= Date.now());
  if (licenseInactive) {
    if (current) {
      const { error } = await db.from("uf_rc_servers").update({ revoked: true, online: false }).eq("server_id", serverId);
      if (error) throw error;
    }
    return out({ revoked: true });
  }

  let endpointQuery = db.from("uf_license_ips").select("ip,port")
    .eq("license_id", claims.licenseId).eq("ip", claims.ip);
  if (claims.port !== null) endpointQuery = endpointQuery.eq("port", claims.port);
  const { data: endpoints, error: endpointError } = await endpointQuery;
  if (endpointError) throw endpointError;
  if (!endpoints || endpoints.length !== 1) {
    return out({ error: "The signed UF server endpoint is not registered to this license." }, 403);
  }

  if (!current && action === "sync") {
    const { data: otherServers, error: otherError } = await db.from("uf_rc_servers")
      .select("server_id,last_seen").eq("license_id", claims.licenseId).eq("revoked", false);
    if (otherError) throw otherError;
    const others = (otherServers ?? []).filter(row => row.server_id !== serverId);
    const activeOther = others.filter(row => Date.now() - new Date(row.last_seen).getTime() < 60000);
    if (activeOther.length) {
      return out({ error: "This license already has another active Remote Console server ID. Turn off Remote Console on the old server first." }, 409);
    }
    if (others.length) {
      const { error: staleError } = await db.from("uf_rc_servers")
        .update({ revoked: true, online: false }).in("server_id", others.map(row => row.server_id));
      if (staleError) throw staleError;
    }
    const { error: insertError } = await db.from("uf_rc_servers").insert({
      server_id: serverId, license_id: claims.licenseId, token_hash: tokenHash,
      revoked: false, online: true, last_seen: nowIso,
    });
    if (insertError) {
      if (String(insertError.code) === "23505") return out({ error: "Another Remote Console session is already registered for this license." }, 409);
      throw insertError;
    }
    await db.from("uf_license_audit").insert({
      license_id: claims.licenseId, action: "remote-console-enabled",
      actor_email: "remote-console-server", details: { server_id: serverId, server_ip: claims.ip, server_port: endpoints[0].port },
    });
  } else if (!current && action !== "sync") {
    return out({ ok: true });
  }

  if (action === "offline") {
    const { error } = await db.from("uf_rc_servers")
      .update({ online: false, last_seen: nowIso }).eq("server_id", serverId).eq("revoked", false);
    if (error) throw error;
    await db.from("uf_license_audit").insert({
      license_id: claims.licenseId, action: "remote-console-offline",
      actor_email: "remote-console-server", details: { server_id: serverId },
    });
    return out({ ok: true, commands: [] });
  }
  if (action === "revoke") {
    const { error } = await db.from("uf_rc_servers")
      .update({ revoked: true, online: false, last_seen: nowIso }).eq("server_id", serverId);
    if (error) throw error;
    await db.from("uf_license_audit").insert({
      license_id: claims.licenseId, action: "remote-console-disabled",
      actor_email: "remote-console-server", details: { server_id: serverId, source: "local server console" },
    });
    return out({ ok: true, commands: [] });
  }

  const lines = Array.isArray(body.lines) ? body.lines.slice(0, 200).map(cleanLine).filter(Boolean) : [];
  if (lines.length) {
    const { error } = await db.from("uf_rc_lines").insert(lines.map(text => ({ server_id: serverId, text })));
    if (error) throw error;
    const { data: overflow, error: overflowError } = await db.from("uf_rc_lines")
      .select("id").eq("server_id", serverId).order("id", { ascending: false }).range(2000, 2199);
    if (overflowError) throw overflowError;
    if (overflow?.length) {
      const { error: pruneError } = await db.from("uf_rc_lines").delete().in("id", overflow.map(row => row.id));
      if (pruneError) throw pruneError;
    }
  }
  const acks = Array.isArray(body.acks) ? body.acks.filter(isUuid).slice(0, 100) : [];
  if (acks.length) {
    const { error } = await db.from("uf_rc_commands").update({ done: true })
      .eq("server_id", serverId).in("id", acks);
    if (error) throw error;
  }
  const { error: heartbeatError } = await db.from("uf_rc_servers")
    .update({ online: true, last_seen: nowIso }).eq("server_id", serverId).eq("revoked", false);
  if (heartbeatError) throw heartbeatError;
  const { data: commands, error: commandError } = await db.from("uf_rc_commands")
    .select("id,command,sent_by,expires_at").eq("server_id", serverId).eq("done", false)
    .gt("expires_at", nowIso).order("created_at", { ascending: true }).limit(25);
  if (commandError) throw commandError;
  return out({ ok: true, commands: (commands ?? []).map(command => ({
    id: command.id, command: command.command, by: command.sent_by,
    expires_at: Math.floor(new Date(command.expires_at).getTime() / 1000),
  })) });
}

async function ownerGet(req: Request, url: string, anon: string, db: ReturnType<typeof createClient>) {
  const auth = await requireOwner(req, db, url, anon);
  if (auth.response) return auth.response;
  const params = new URL(req.url).searchParams;
  const action = params.get("action") ?? "servers";
  if (action === "servers") {
    const [serversResult, licensesResult, endpointsResult] = await Promise.all([
      db.from("uf_rc_servers").select("server_id,license_id,mc,uf,revoked,online,last_seen").order("last_seen", { ascending: false }),
      db.from("uf_licenses").select("id,key_prefix,status,expires_at,customer_name,customer_email"),
      db.from("uf_license_ips").select("license_id,ip,port"),
    ]);
    if (serversResult.error || licensesResult.error || endpointsResult.error) {
      throw serversResult.error || licensesResult.error || endpointsResult.error;
    }
    const licenses = new Map((licensesResult.data ?? []).map(row => [row.id, row]));
    const endpoints = new Map<string, Array<{ ip: string; port: number }>>();
    for (const row of endpointsResult.data ?? []) {
      const list = endpoints.get(row.license_id) ?? [];
      list.push({ ip: row.ip, port: row.port });
      endpoints.set(row.license_id, list);
    }
    const servers = (serversResult.data ?? []).map(row => {
      const license = licenses.get(row.license_id);
      const age = Date.now() - new Date(row.last_seen).getTime();
      const licenseInactive = !license || license.status !== "active" ||
        (!!license.expires_at && new Date(license.expires_at).getTime() <= Date.now());
      return {
        ...row, revoked: !!row.revoked || licenseInactive,
        is_online: !!row.online && age <= 15000 && !licenseInactive,
        customer_name: license?.customer_name ?? "Unknown customer",
        customer_email: license?.customer_email ?? "",
        key_prefix: license?.key_prefix ?? "",
        license_status: license?.status ?? "missing",
        endpoints: endpoints.get(row.license_id) ?? [],
      };
    });
    return out({ servers });
  }
  if (action === "console") {
    const serverId = params.get("server_id");
    if (!isUuid(serverId)) return out({ error: "A valid server ID is required." }, 400);
    const { data: server, error: serverError } = await db.from("uf_rc_servers")
      .select("server_id,license_id,revoked,online,last_seen").eq("server_id", serverId).maybeSingle();
    if (serverError) throw serverError;
    if (!server) return out({ error: "Remote Console server not found." }, 404);
    const [linesResult, commandsResult] = await Promise.all([
      db.from("uf_rc_lines").select("id,text,at").eq("server_id", serverId).order("id", { ascending: false }).limit(500),
      db.from("uf_rc_commands").select("id,command,sent_by,created_at,expires_at,done").eq("server_id", serverId).order("created_at", { ascending: false }).limit(60),
    ]);
    if (linesResult.error || commandsResult.error) throw linesResult.error || commandsResult.error;
    const { data: license, error: licenseError } = await db.from("uf_licenses")
      .select("status,expires_at").eq("id", server.license_id).maybeSingle();
    if (licenseError) throw licenseError;
    const licenseInactive = !license || license.status !== "active" ||
      (!!license.expires_at && new Date(license.expires_at).getTime() <= Date.now());
    const age = Date.now() - new Date(server.last_seen).getTime();
    return out({
      server: {
        ...server, revoked: !!server.revoked || licenseInactive,
        is_online: !!server.online && age <= 15000 && !licenseInactive,
      },
      lines: (linesResult.data ?? []).reverse(),
      commands: (commandsResult.data ?? []).reverse(),
    });
  }
  return out({ error: "Unknown Remote Console action." }, 400);
}

async function ownerPost(req: Request, body: Record<string, unknown>, user: { email?: string }, db: ReturnType<typeof createClient>) {
  const action = body.action;
  if (!isUuid(body.server_id)) return out({ error: "A valid server ID is required." }, 400);
  const serverId = body.server_id;
  const { data: server, error: serverError } = await db.from("uf_rc_servers")
    .select("server_id,license_id,revoked,online,last_seen").eq("server_id", serverId).maybeSingle();
  if (serverError) throw serverError;
  if (!server) return out({ error: "Remote Console server not found." }, 404);
  const { data: license, error: licenseError } = await db.from("uf_licenses")
    .select("status,expires_at").eq("id", server.license_id).maybeSingle();
  if (licenseError) throw licenseError;
  if (!license || license.status !== "active" ||
      (license.expires_at && new Date(license.expires_at).getTime() <= Date.now())) {
    await db.from("uf_rc_servers").update({ revoked: true, online: false }).eq("server_id", serverId);
    return out({ error: "This license is not active. Remote Console access is revoked." }, 409);
  }
  if (action === "queue-command") {
    if (server.revoked) return out({ error: "Remote Console has been revoked for this server. Re-enable it locally on the server." }, 409);
    const age = Date.now() - new Date(server.last_seen).getTime();
    if (!server.online || age > 15000) return out({ error: "This server is offline. Commands can only be sent while it is connected." }, 409);
    let command = typeof body.command === "string" ? body.command.trim() : "";
    if (command.startsWith("/")) command = command.slice(1).trimStart();
    if (!command || command.length > 256 || /[\u0000-\u001f\u007f]/.test(command)) {
      return out({ error: "Enter one Minecraft console command (1–256 characters, one line)." }, 400);
    }
    if (/^remote-console(?:\s|$)/i.test(command)) {
      return out({ error: "Remote Console must be enabled or disabled locally in the Minecraft server console." }, 400);
    }
    const expiresAt = new Date(Date.now() + 90000).toISOString();
    const { data: inserted, error } = await db.from("uf_rc_commands").insert({
      server_id: serverId, command, sent_by: user.email ?? "UF owner",
      expires_at: expiresAt, done: false,
    }).select("id,command,sent_by,created_at,expires_at,done").single();
    if (error) throw error;
    const { error: auditError } = await db.from("uf_license_audit").insert({
      license_id: server.license_id, action: "remote-console-command-queued",
      actor_email: user.email ?? "UF owner",
      details: { server_id: serverId, command_id: inserted.id, command },
    });
    if (auditError) {
      await db.from("uf_rc_commands").delete().eq("id", inserted.id).eq("server_id", serverId);
      throw auditError;
    }
    return out({ ok: true, command: inserted });
  }
  if (action === "revoke-server") {
    if (server.revoked) return out({ ok: true, already_revoked: true });
    const { error } = await db.from("uf_rc_servers")
      .update({ revoked: true, online: false }).eq("server_id", serverId).eq("revoked", false);
    if (error) throw error;
    await db.from("uf_license_audit").insert({
      license_id: server.license_id, action: "remote-console-owner-revoked",
      actor_email: user.email ?? "UF owner", details: { server_id: serverId },
    });
    return out({ ok: true, revoked: true });
  }
  return out({ error: "Unknown Remote Console action." }, 400);
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const db = createClient(url, secret);
  try {
    if (req.method === "GET") return await ownerGet(req, url, anon, db);
    if (req.method !== "POST") return out({ error: "Method not allowed." }, 405);
    const body = await req.json();
    if (body?.v === 1 && ["sync", "offline", "revoke"].includes(body.action)) {
      return await serverRequest(req, db, body);
    }
    const auth = await requireOwner(req, db, url, anon);
    if (auth.response) return auth.response;
    if (!auth.user) return out({ error: "Sign in required." }, 401);
    return await ownerPost(req, body ?? {}, auth.user, db);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected Remote Console service error.";
    console.error("uf-remote-console request failed", message);
    return out({ error: message }, 500);
  }
});
