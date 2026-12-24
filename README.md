# Universal Fabric Website

A responsive static website for Universal Fabric, using the section flow of the public UniverseSpigot reference as a structural reference while using original UF branding, copy, CSS and artwork.

## Pages
- `index.html` — landing page, features, ecosystem, pricing, FAQ
- `terms.html` — draft terms placeholder
- `privacy.html` — draft privacy placeholder
- `refunds.html` — draft refund placeholder

## Local preview
Open `index.html` in a browser, or serve the folder with any static file server.

## Deployment
This is a static site and can be hosted on GitHub Pages, Cloudflare Pages, Netlify or another static host. Configure the host to publish the repository root.

## Before public launch
- Replace all legal drafts with reviewed, jurisdiction-appropriate policies.
- Add verified support/contact details.
- Verify every feature and compatibility statement against the release.
- Add genuine customer testimonials only with permission.
- Connect a payment provider and verify webhooks server-side.
- Connect automated licence creation, email delivery and download authorization.
- Add a custom domain, analytics only if wanted, and appropriate security headers.
- Test mobile layouts, keyboard navigation, accessibility and all links.

## Payment status
No payment processor is connected. The purchase button is intentionally a clickable placeholder and does not collect payment or navigate to checkout.

## Product statements
The site currently describes three distinct environments: Fabric mods in `mods/`, Bukkit plugins in `plugins/`, and native UF modules in `universal/`. It explicitly avoids claiming arbitrary Paper plugin compatibility.

## Design reference
The page section order follows the public structure of UniverseSpigot's homepage. All UF text, styles, branding and illustration elements in this repository are original. Do not copy third-party logos, testimonials, photographs or proprietary assets.


## Discord sign-in (Supabase Auth)

The website uses Supabase Auth with Discord OAuth. The browser contains only the project's publishable key; never add a Discord client secret, Supabase secret key, or service-role key to this repository.

Production website URL:
- `https://hongs4447mc.github.io/universal-fabric-website/`

In Supabase Dashboard → Authentication → URL Configuration:
- Set the Site URL to the production URL above.
- Add the exact production URL above to Redirect URLs.
- For local testing, optionally add `http://localhost:8000/**`.

In Discord Developer Portal → OAuth2:
- Add this Supabase callback URL as the Redirect URI:
  `https://lqkpqmhlfpjljrvbfrtv.supabase.co/auth/v1/callback`

In Supabase Dashboard → Authentication → Providers → Discord:
- Enable Discord.
- Enter the Discord Application Client ID and Client Secret there. Do not commit either value to GitHub or paste the secret into chat.

The website's Discord button starts OAuth and restores the signed-in session on return. Sign-in is not administrator authorization: do not expose licence records or privileged actions based only on a browser-side login check. Owner-only licence operations must be enforced by server-side Edge Functions and database policies.
