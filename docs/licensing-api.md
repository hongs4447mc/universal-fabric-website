# Universal Fabric licensing and downloads API

This document describes the currently deployed Supabase licensing and download endpoints. It is an API contract, not proof that a server-loader binary implements the contract.

## Services

- Owner console: `https://hongs4447mc.github.io/universal-fabric-website/owner/`
- Existing-customer downloads: `https://hongs4447mc.github.io/universal-fabric-website/download.html`
- License API: `https://lqkpqmhlfpjljrvbfrtv.supabase.co/functions/v1/uf-license`
- Download API: `https://lqkpqmhlfpjljrvbfrtv.supabase.co/functions/v1/uf-download`
- Owner API: `https://lqkpqmhlfpjljrvbfrtv.supabase.co/functions/v1/uf-owner`

The `uf-releases` storage bucket is private. The download endpoint checks that the licence is active and unexpired and that it has an assigned published release. It then creates a private signed Storage URL that expires after **90 seconds**.

## Server verification request

Call the License API over HTTPS with JSON:

```json
{
  "action": "verify",
  "license_key": "UF-<64 hexadecimal characters>",
  "event": "startup",
  "server_port": 25565
}
```

Allowed events are `startup`, `heartbeat`, and `shutdown`. The API identifies the connecting server IP through Supabase's Cloudflare-provided `cf-connecting-ip` header. The server sends its configured Minecraft listening port as `server_port`, read from the server's own `server.properties` (`server-port`).

**The licence must already have exactly one owner-registered server endpoint (public IP + TCP port) before verification can succeed.** A server connecting from any other IP or port is rejected. Multiple licences may share one public IP when their ports differ; the same IP-and-port pair is globally unique. Only the owner can change the endpoint. IP changes (not port-only changes) are subject to the 48-hour cooldown.

For `startup` and `heartbeat`, a successful response includes an Ed25519-signed authorization token valid for 24 hours. The response also instructs the server to recheck after 18,000 seconds (five hours). The shutdown response is a final status acknowledgement and does not issue a new token.

The intended server behavior is:
1. Require a successful online `startup` check before enabling protected UF functionality.
2. Verify the Ed25519 JWT signature and expiration locally.
3. Recheck with `event: "heartbeat"` every five hours while running.
4. Stop protected UF functionality if a heartbeat reports revoked, expired, or wrong-IP status.
5. Make a final `event: "shutdown"` check during orderly shutdown.
6. If the API is temporarily unreachable, never extend the signed 24-hour authorization locally.

## Public signing key

Retrieve the current verification key from:

```
GET https://lqkpqmhlfpjljrvbfrtv.supabase.co/functions/v1/uf-license?action=public-key
```

The response includes the algorithm, key ID and Base64URL-encoded raw Ed25519 public key. Pin the expected key ID and public key in the server distribution. Never embed the private signing key or Supabase service-role key in a client or JAR.

The authorization is a compact JWT signed with Ed25519 (JWS algorithm `EdDSA`). Claims include:
- `iss`: `universal-fabric`
- `aud`: `universal-fabric-server`
- `sub`: internal licence UUID
- `server_ip`: IP bound to the licence
- `server_port`: Minecraft port bound to the licence
- `event`: check that issued the token
- `iat` and `exp`: issue and expiration times
- `jti`: unique token identifier

Java 21 can verify the JWS signature using `KeyFactory.getInstance("Ed25519")` and `Signature.getInstance("Ed25519")`. For an Ed25519 raw public key, prepend the X.509 SubjectPublicKeyInfo bytes `302a300506032b6570032100`, then wrap them in an `X509EncodedKeySpec`. Verify the signature over the ASCII bytes of `base64url(header) + "." + base64url(payload)`. Parse claims only after signature verification, then enforce `iss`, `aud`, `sub`, `server_ip`, `iat`, and `exp`.

## Customer downloads

The public download page is for existing licence holders only. The customer submits a key; the server checks the key hash, active status, expiry and assigned published release. A successful check returns a private signed URL that expires after 90 seconds. The website does not expose a permanent public JAR URL.

## Public purchase requests and owner fulfillment

- Public request endpoint: `POST https://lqkpqmhlfpjljrvbfrtv.supabase.co/functions/v1/uf-purchase-request`.
- The endpoint is limited to the UF GitHub Pages origin, validates form fields, uses a Cloudflare connection-IP hash for rate limiting, and writes new requests with status `new`. It never takes payment.
- The owner dashboard authenticates with Discord OAuth. The `uf-owner` Edge Function independently verifies the Supabase user and checks `public.uf_owner_users` before every owner action.
- The owner can approve or decline a new request. Approval requires a supplied HTTPS payment link and a published stable release. The owner sends the link to the customer through the agreed support channel.
- When the customer says they have paid, the owner records the report as `payment_reported`. This status is not proof of payment.
- Only after the owner independently verifies that funds have cleared can they issue the licence. The database function locks the request, checks the reported-payment state, requires a published stable release, creates the key hash and Vault secret atomically, records the payment verification, and binds exactly one globally routable public IP and Minecraft server port.
- The initial IP is assigned during issuance. Later IP changes go through the existing owner-only IP-change function, which enforces the 48-hour cooldown and global IP-and-port uniqueness.
- The direct `create-license` action remains blocked. The paid-request flow cannot issue beta or development releases.
- The customer receives a key from the owner via the agreed support channel and downloads their assigned JAR through the secure download page. The storage URL is private and expires after 90 seconds.

No payment processor or automated checkout is connected. The owner supplies payment links manually and verifies cleared funds outside this site. The public Terms, Privacy Notice and Refund Policy are still drafts, and the current published JAR is a beta release. Do not take commercial payment or fulfil a licence until the legal review, final customer documents, actual server-loader license enforcement and a stable-release test are complete.

## Release status

The connected Supabase project currently contains one published release record: `1.0 beta` for Minecraft `1.21.11`, with filename `server.jar`. This is a beta release, not a verified stable commercial release.

## Integration requirement

The API deployment alone does not prove the server loader enforces licensing. Before commercial release, the actual loader source must implement and test startup verification, Ed25519 signature validation, five-hour heartbeats, the 24-hour offline authorization limit, shutdown checks, and failure behavior. The server-loader source was not present in the connected website repository during the current readiness audit.
