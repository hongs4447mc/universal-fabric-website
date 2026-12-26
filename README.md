# Universal Fabric Website

A responsive static website for Universal Fabric, using original UF branding, copy, CSS and artwork.

## Pages
- `index.html` — public landing page, features, current release status and FAQ
- `download.html` — key-gated download portal for existing licence holders
- `owner/` — private owner dashboard
- `terms.html`, `privacy.html`, `refunds.html` — legal drafts; not final customer policies

## Current release status
Commercial sales remain paused pending a tested stable release, compatibility verification and legal review. Purchase requests can be submitted and reviewed. The deployed Supabase services support existing licence verification and key-gated downloads, but this repository does not contain the Universal Fabric server-loader source.

The connected Supabase project currently has one published `1.0 beta` release for Minecraft `1.21.11`, named `server.jar`. A published beta is not a production/stable release. Do not advertise it as stable or accept payment for it without a complete loader, package, compatibility and release test.

## Current sales and fulfilment status
- No payment processor or automatic checkout is connected. The owner supplies an HTTPS payment link manually; the website never charges customers or treats a payment report as proof of cleared funds.
- The public purchase-request form is connected to a rate-limited Supabase Edge Function. The owner dashboard supports approve/decline, recording a customer payment report, and verified-payment issuance.
- The owner dashboard can manage existing licences and IPs, and it can fulfil a purchase request only after the customer reports payment, the owner independently verifies cleared funds, a published stable release exists, and one globally routable public IP is provided. Direct/manual key creation remains blocked.
- The private download bucket and key-gated download endpoint are deployed. The endpoint checks active status, expiration and assigned release, then creates a private signed URL that expires after 90 seconds.
- Do not create or send a licence until payment has been independently verified by the owner and the legal review is complete.

## Before commercial launch
- Have a qualified attorney review Minecraft/Mojang distribution rights, included third-party components, the licence terms, privacy obligations, refunds, consumer rights and the commercial model.
- Replace the Terms, Privacy Notice and Refund Policy drafts with approved final documents.
- Add and verify the legal publisher identity and a monitored customer-support/privacy contact.
- Complete the request-first workflow: customer request and intended use; owner approval or decline; owner-sent payment link; customer payment notification; owner verifies cleared payment; only then issue the licence and `server.jar`.
- Connect and test the transactional email sender on a verified domain.
- Verify the complete server-loader implementation: startup verification, Ed25519 signature validation, five-hour heartbeat, 24-hour offline authorization limit, shutdown check, single registered public IP and 48-hour owner-only IP-change cooldown.
- Test a clean installation, upgrade, rollback/recovery, supported Fabric mods, supported Bukkit plugins and native UF modules against the actual release.
- Test download denial for invalid, expired, revoked, unassigned-IP and unpublished-release cases.
- Test owner authentication and authorization, request handling, email delivery, backup/recovery, mobile layout, keyboard accessibility and all links.
- Configure and verify security headers on the actual production host. The current public site is served from GitHub Pages; a root `_headers` file is not applied by GitHub Pages.

## Product statements
The website describes separate environments for Fabric mods in `mods/`, Bukkit plugins in `plugins/`, and native UF modules in `universal/`. It does not promise arbitrary Paper plugin compatibility. Every compatibility statement must be checked against the actual tested release.

## Local preview
Open `index.html` in a browser, or serve the folder with any static file server.

## Deployment
The current public website is hosted on GitHub Pages from the repository root. If moving to Cloudflare Pages or another host, configure its build/output directory and security headers deliberately.

## Design reference
The page section order uses the public UniverseSpigot site as a structural reference. UF text, styles, branding and artwork in this repository are original. Do not copy third-party logos, testimonials, photographs or proprietary assets.
