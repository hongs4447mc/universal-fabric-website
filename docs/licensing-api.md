# Universal Fabric licensing and downloads API

This document describes the deployed non-checkout licensing API for the website and the contract a future Universal Fabric server loader must implement.

## Services

- Owner console: `https://hongs4447mc.github.io/universal-fabric-website/owner/`
- Customer downloads: `https://hongs4447mc.github.io/universal-fabric-website/download.html`
- License API: `https://lqkpqmhlfpjljrvbfrtv.supabase.co/functions/v1/uf-license`
- Owner API: `https://lqkpqmhlfpjljrvbfrtv.supabase.co/functions/v1/uf-owner`

The `uf-releases` bucket is private. Customers do not receive a permanent public JAR URL. The download endpoint checks an active license and issues a five-minute signed Storage URL.

## Server verification request

Call the License API over HTTPS with JSON:

```json
{
  "action": "verify",
  "license_key": "UF-<64 hexadecimal characters>",
  "event": "startup"
}
```

Allowed events are `startup`, `heartbeat`, and `shutdown`. The API identifies the connecting server through Supabase's Cloudflare-provided `cf-connecting-ip` header. The server must not send an IP address in the request body as a substitute.

The first successful server verification binds an unassigned license to the request's observed public IP. Later checks must come from that same IP. A different IP is rejected. The owner can authorize an IP change in the private dashboard, subject to the 48-hour cooldown.

For `startup` and `heartbeat`, a successful response includes a signed authorization token, valid for 24 hours. The server should:
1. Require a successful online `startup` check before enabling UF.
2. Verify the Ed25519 JWT signature and expiration locally.
3. Recheck with `event: "heartbeat"` every five hours while running.
4. Stop protected UF functionality if a heartbeat reports revoked, expired, or wrong-IP status.
5. Make a final `event: "shutdown"` check during orderly shutdown.

The shutdown response is a final status acknowledgement and does not issue a new token. If the API is temporarily unreachable, an already verified token may be used only until its signed 24-hour expiration; do not extend that expiration locally.

## Token format

The authorization is a compact JWT signed with Ed25519 (JWS algorithm `EdDSA`). The claims include:

- `iss`: `universal-fabric`
- `aud`: `universal-fabric-server`
- `sub`: internal license UUID
- `server_ip`: IP bound to the license
- `event`: check that issued the token
- `iat` and `exp`: issue and expiration times (24 hours)
- `jti`: unique token identifier

The current public verification key is:

- Algorithm: `Ed25519`
- Key ID: `xJZ-5Re8vkFT`
- Base64URL raw public key: `xJZ-5Re8vkFTdO61mdkxgRx34Fjrf7eOYNO34xiWRxI`

The private key is stored server-side in a service-role-only database table. Never copy a private key or the Supabase service-role key into a client or server JAR.

Java 21 can verify the JWS signature using `KeyFactory.getInstance("Ed25519")` and `Signature.getInstance("Ed25519")`. For an Ed25519 raw public key, prepend the X.509 SubjectPublicKeyInfo bytes `302a300506032b6570032100`, then wrap them in an `X509EncodedKeySpec`. Verify the signature over the ASCII bytes of `base64url(header) + "." + base64url(payload)`. Parse claims only after signature verification, then enforce `iss`, `aud`, `sub`, `server_ip`, `iat`, and `exp`.

## Customer purchase email

The owner console issues the purchase key and sends one email after the owner checks the manual payment-confirmation box. The email contains the unique key and the selected published JAR. JARs up to 20 MiB are sent as attachments; larger JARs are delivered in the same email using a private signed link that expires after seven days. The customer retains the key as proof of purchase; it is also the key the server uses for license verification. There is no customer-facing license-key download portal in this flow.

Checkout is not connected. Until checkout is enabled, the owner must manually confirm payment before issuing the purchase email. Configure the following Supabase Edge Function secrets before sending is available:

- `RESEND_API_KEY`: a Resend Sending Access API key scoped to the verified sending domain.
- `UF_FROM_EMAIL`: a sender such as `Universal Fabric <orders@example.com>` on that verified domain.

Do not place email API keys in website code or GitHub. If the provider rejects a send, the owner dashboard marks the purchase email as failed and shows the provider error.

## Owner workflows

The authenticated owner console supports license creation, revocation, authorized IP changes, JAR upload/publication, and JAR deletion. The owner API verifies the Discord-authenticated Supabase user against `public.uf_owner_users` before allowing management actions.

Checkout and automatic purchase fulfillment are intentionally not connected. Until checkout exists, the owner must issue the license key to the customer through a separate trusted channel.

## Current integration boundary

The website and Supabase API are deployed. The connected GitHub account currently has the `universal-fabric-website` repository but no Universal Fabric server-loader source repository. Therefore the Java/Fabric loader itself has not yet been modified to call this API. The server integration contract above is ready, but loader-side startup, heartbeat, shutdown, and Ed25519 verification must be added to the actual loader source before the runtime is enforcing these checks.
