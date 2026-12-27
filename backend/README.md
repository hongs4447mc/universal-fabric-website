# UF Remote Console backend

This folder contains the deployable Supabase Edge Function source and the database schema reference. It is staged on the \`remote-console-setup\` branch; it has not been deployed.

## Security model

- The dashboard authenticates with the existing Supabase Auth session and is authorized only when the account is present and active in \`public.uf_owner_users\`.
- The Minecraft server agent authenticates with the Ed25519-signed authorization returned by \`uf-license\`. The function verifies the signature, key id, issuer, audience, expiry, license status, and the trusted edge-observed public IP against the license's registered IP.
- The function stores only a SHA-256 hash of the signed server authorization in \`uf_rc_servers.token_hash\`.
- Revoked, expired, or IP-mismatched licenses cannot read or write Remote Console data.
- Browser clients never access the Remote Console tables directly. RLS stays enabled and the service-role key remains inside the Edge Function.
- Commands are Minecraft console commands only. The function does not execute operating-system commands or open inbound ports on the server.

## Edge Function configuration

Deploy \`supabase/functions/uf-remote-console/index.ts\` as \`uf-remote-console\` with **Verify JWT disabled**. The function performs its own authentication for both owner sessions and signed server authorizations. Do not put the service-role key in website JavaScript.

## Server-agent request contract

Every request is a JSON POST to \`/functions/v1/uf-remote-console\`.

For server-agent calls, send the signed UF authorization in a JSON \`authorization\`, \`license_token\`, or \`token\` property, or as a Bearer token. The \`server_id\` must be a stable UUID saved by the JAR.

- \`register\`: \`{ action, server_id, authorization, mc, uf }\`
- \`heartbeat\`: same shape; refreshes the stored authorization hash.
- \`log\`: \`{ action, server_id, authorization, text }\`
- \`poll\`: \`{ action, server_id, authorization }\`; returns pending commands and marks them delivered.
- \`disconnect\`: \`{ action, server_id, authorization }\`; marks the server offline.

The license token must be the current Ed25519 authorization returned by \`uf-license\`, not the plaintext license key. Requests must originate from the server's registered public IP.

## Owner dashboard API

The website calls the same function with the owner's Supabase access token as a Bearer token:

- \`owner-list\`
- \`owner-logs\` with \`server_id\`
- \`owner-commands\` with \`server_id\`
- \`owner-send-command\` with \`server_id\` and \`command\`
- \`owner-revoke\` / \`owner-restore\` with \`server_id\`

The command history records who sent each command. Commands expire after two minutes if the server does not poll them. Revocation prevents the server agent from reconnecting until the owner restores access.

## Verification still required

The existing beta JAR's exact HTTP request field names and polling cadence must be checked against this contract before deployment. The JAR source was not found in the connected GitHub repository or available file library during this setup. Do not treat the integration as live until the JAR protocol is confirmed, a real Minecraft server connects, commands and output are verified, and owner revocation is tested.
