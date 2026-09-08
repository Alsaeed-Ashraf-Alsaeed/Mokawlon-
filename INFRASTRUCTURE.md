# Where everything runs

Written 2026-09-08, during the move of the website into Saudi Arabia. If you
are picking this up cold, read this before touching hosting or deployment.

## Why the website moved

**اللائحة التنظيمية للتسويق والإعلانات العقارية، المادة الثامنة، البند ١١** —
*"أن يكون مقر استضافة خادم المنصة في المملكة"*. REGA's platform licence
application also asks for **«نسخة من شركة استضافة الموقع»**, the hosting
company's own document, so this is evidence to produce rather than a principle
to agree with.

On Vercel that document named a US company serving from Washington and
Frankfurt. Vercel has **20 regions and none in Saudi Arabia** — checked against
their own list; the nearest is Dubai. No configuration fixes that, which is why
the site moved rather than being reconfigured.

## What moved, and what did not

| Component | Runs on | In the Kingdom? |
|---|---|---|
| **Website** (Next.js) | LightNode VPS, **Riyadh** | ✅ |
| Firestore (database) | Firebase, `nam5` (US) | ❌ |
| Firebase Auth | Google, global — **no region setting exists** | ❌ |
| Cloud Functions (24) | Google, `us-central1` | ❌ |
| Cloud Storage | Google, US | ❌ |

Only the website moved, because «شركة استضافة **الموقع**» is what was asked.

The data layer is a much larger question and partly impossible: Firestore *can*
run in Dammam, but **Firebase Auth and FCM have no region setting at all**.
There is no arrangement where every byte sits in the Kingdom while the project
stays on Firebase. Do not raise this with the Authority unprompted; answer
honestly if asked.

A Firestore database **does** already exist in Dammam — `mokawlon-ksa`,
`me-central2`, empty — created while establishing what Google would allow.
Costs nothing while empty. Keep it; it is the target if the data layer ever
moves.

## The server

| | |
|---|---|
| Provider | **LightNode** (`LIGHT NODE LIMITED`, AS154177) |
| Location | **Riyadh II** — verified `country: SA, city: Riyadh` |
| IP | `130.94.59.228` |
| Spec | 1 vCPU · 2 GB · 50 GB · Ubuntu 24.04 |
| Cost | **$7.71/month**, billed hourly |
| Docker | preinstalled (29.8.0) |

### Access

Key-based, via `~/.ssh/mokawlon_ksa`, with a `Host` block already in
`~/.ssh/config` so plain `ssh root@130.94.59.228` works.

A root password also exists for the provider's own console. It was shared in
chat during setup and **should be changed** — `passwd` on the server. Doing so
does not affect deployment, which uses the key.

### Layout

```
/opt/mokawlon/service-account.json   root-only, 600
/etc/caddy/Caddyfile                 TLS + reverse proxy
docker container "mokawlon"          restart=unless-stopped, 127.0.0.1:3000
```

The container binds **127.0.0.1**, not `0.0.0.0` — it is reachable only through
Caddy, so the app is never exposed without TLS in front of it.

## Deploying

```bash
tools/deploy-ksa.sh root@130.94.59.228 mokawlon.com
```

Builds the image locally, ships it over SSH, runs it, installs Caddy, and
health-checks. Safe to re-run; it replaces the container and leaves the rest.

Four things in it that are load-bearing:

- **`--platform linux/amd64`.** Built on Apple Silicon, run on x86. An arm64
  image does not start there, and the failure is opaque.
- **Built locally, not on the server.** A 2 GB box may run out of memory
  building Next.js — but the real reason is that building there would put the
  repository, `.env.local` and the service account on the host. Shipping an
  image means only the running secret arrives.
- **`NEXT_PUBLIC_*` are build args; the service account is not.** Next inlines
  the public ones into the client bundle at build time. Build args persist in
  the image's layer history, readable by anyone who pulls it, so the service
  account is passed at **runtime** only.
- **`output: "standalone"`** in `next.config.ts` is what makes the image small
  enough to ship (358 MB).

## Current state — a cutover in progress

**The site is live in Riyadh and the domain has not moved yet.**

- `http://130.94.59.228` — the new server, serving everything
- `https://mokawlon.com` — still Vercel

`/etc/caddy/Caddyfile` carries a `:80` block serving the bare IP. It exists so
the move could be verified before DNS. **Delete it once the domain is live** —
it is a preview, not part of the design.

### To finish the cutover

1. Point DNS at `130.94.59.228` — A records for `@` and `www`. DNS is currently
   on Vercel's nameservers (`NS1/NS2.VERCEL-DNS.COM`); the registrar is
   **Name.com**.
2. Wait for it to resolve. Caddy obtains the certificate itself — **port 80
   must stay open** or ACME cannot complete.
3. Verify `https://mokawlon.com` on the new server.
4. **Only then** remove the domain from Vercel. The reverse order is how a site
   disappears for a day.

### Keep the invoice

LightNode's invoice is the document REGA asked for. The IP also geolocates to
Riyadh, which is worth a screenshot.

If the Authority ever says the hosting *company* must be Saudi rather than the
server, move to a Saudi provider — ديموفنف, Exa, or SCCC once its account
review clears. That is one command against a different IP, not a project.

## Things that cost time, so they do not cost it twice

- **Google Cloud Dammam is invitation-only**, sold to KSA-billed customers
  exclusively through CNTXT. Firestore worked there; **Cloud Storage, Cloud Run
  and Cloud Functions all returned 403**. Not an org policy —
  `gcp.resourceLocations` is `allValues: ALLOW` and the project has no
  organisation parent. It is Google's own allowlist.
- **Oracle's Saudi regions are not in the free tier**, so the self-service
  signup does not offer them, and the signup itself refused this account.
- **SCCC** (stc's national cloud, Riyadh) is the strongest name for the
  document but the account sits under review, and its cheapest Riyadh instance
  was 246 SAR/month against LightNode's ~29.
- **Vercel has no Saudi region.** Confirmed from their list, not assumed.

## Still on Vercel

The Vercel project remains, and `FIREBASE_SERVICE_ACCOUNT` is set there. Leave
it running until the cutover is verified. After that it can be kept as a
staging target or removed — but if the service-account key is ever rotated,
**Vercel's copy must be updated too**, or `/admin` and every server-rendered
page break there.

## Credentials

- `webapp/service-account.json` — gitignored. Verified with `git check-ignore`;
  the existing `*-service-account*.json` pattern did **not** match the bare
  name and had to be added.
- That key bypasses `firestore.rules` entirely: it reads every complaint, chat
  and phone number. It was pasted into a chat during setup and **should be
  rotated** — Firebase console → Service accounts → generate a new key, delete
  the old, and update both the server and Vercel.
