# UF Remote Console backend

This folder contains the deployable Supabase Edge Function source and the database schema reference. It is staged on the \`remote-console-setup\` branch; it has not been deployed.

## Security model

- The dashboard authenticates with the existing Supabase Auth session and is authorized only when the account is present and active in \`public.uf_owner_users\`.
- The Minecraft server agent authenticates with the Ed25519-signed authorization returned by \`uf-license\`. The function verifies the signature, key id, issuer, audience, expiry, license status, and the trusted edge-observed public IP against the license's registered IP.
- The JAR also sends its own random 32-byte secret stored in \`config/uf/remote-console.properties\`. The backend stores only its SHA-256 hash in \`uf_rc_servers.token_hash\`; it does not hash the rotating 24-hour UF license JWT.
- Revoked, expired, or IP-mismatched licenses cannot read or write Remote Console data.
- Browser clients never access the Remote Console tables directly. RLS stays enabled and the service-role key remains inside the Edge Function.
- Commands are Minecraft console commands only. The function does not execute operating-system commands or open inbound ports on the server.
- The JAR's local opt-in is explicit: \`remote-console on\`, \`remote-console off\`, and \`remote-console status\`. It announces that the UF owner can read the console and run console commands.

## Edge Function configuration

Deploy \`supabase/functions/uf-remote-console/index.ts\` as \`uf-remote-console\` with **Verify JWT disabled**. The function performs its own authentication for both owner sessions and signed server authorizations. Do not put the service-role key in website JavaScript.

## Exact server-friends JAR protocol (v1)

The JAR sends one HTTPS POST every two seconds to \`/functions/v1/uf-remote-console\`.

Headers:

- \`Authorization: Bearer <current Ed25519 UF authorization JWT>\`
- \`Content-Type: application/json\`

Request body:

\`\`\`json
{
  "v": 1,
  "action": "sync",
  "server_id": "stable UUID saved in config/uf/remote-console.properties",
  "token": "64-character random hexadecimal server secret",
  "lines": ["redacted Minecraft console output"],
  "acks": ["command UUIDs the JAR has processed"],
  "mc": "1.21.11",
  "uf": "0.2.45-dev"
}
\`\`\`

The signed authorization JWT is read from \`config/uf/license-authorization.jwt\`. It is expected to be the current authorization from \`uf-license\`, not a plaintext license key. The server secret in the body is stable across JWT rotation and is hashed before storage.

Successful sync response:

\`\`\`json
{
  "ok": true,
  "commands": [
    {
      "id": "command UUID",
      "command": "say Example",
      "by": "owner email or account ID",
      "expires_at": 1790000000
    }
  ]
}
\`\`\`

Important protocol details from \`RemoteConsole.java\`:

- The response must use HTTP 200 and JSON for the agent to parse it.
- The \`revoked\` signal must be a JSON boolean in a successful HTTP 200 response. The JAR turns its local Remote Console OFF when it receives \`{"revoked":true}\`.
- Each command expiry is Unix seconds (JSON number), because the JAR parses it as a number.
- The sender field is \`by\`, not \`sent_by\`.
- The JAR returns processed command UUIDs in \`acks\` on the next sync; the backend marks only those commands acknowledged by the JAR.
- Console output arrives in batches of up to 200 lines, with each line limited to 2,000 characters.
- \`revoke\` is sent when a local administrator turns the feature off. \`offline\` is sent during normal server shutdown.

The server's public IP must match the registered IP and the signed license claim. The backend validates both the signed license JWT and the JAR's separate random secret on every request.

## Owner dashboard API

The website calls the same function with the owner's Supabase access token as a Bearer token:

- \`owner-list\`
- \`owner-logs\` with \`server_id\`
- \`owner-commands\` with \`server_id\`
- \`owner-send-command\` with \`server_id\` and \`command\`
- \`owner-revoke\` with \`server_id\`

Commands expire after two minutes if not acknowledged. The JAR writes received commands into Minecraft's console input; it does not invoke an operating-system shell. Owner revocation sends a successful HTTP 200 revoked signal on the agent's next sync. The JAR then deletes its local Remote Console settings. To enable again, a server administrator must explicitly run \`remote-console on\`; the JAR creates a new server ID and secret.

## Verification status

- Private JAR source inspected and the backend request/response contract was adapted to the actual Java implementation.
- Deno type-check and dashboard JavaScript syntax check are run by GitHub Actions.
- Not yet tested against a live Minecraft/Folium server, a real Supabase invocation, command execution, console output, or end-to-end revocation.
- This branch is not deployed and is not merged into the production website.
