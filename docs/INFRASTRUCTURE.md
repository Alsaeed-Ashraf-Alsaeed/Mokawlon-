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

> **Superseded in part, 10 September 2026.** The paragraph above was written
> when staying on Firebase was the assumption. The migration to Riyadh removes
> Firestore, Storage and Functions from the question entirely, and **Firebase
> Auth goes with them**: OTP moves to WhatsApp via Appsender plus a Saudi SMS
> provider still to be chosen, so identity stops being a Google service at all.
>
> That leaves **FCM alone**, for Android push, where there is no alternative.
> The owner's decision is that this does not warrant approaching the Authority:
> no letter, and the position stated in `requests/rega-reply.md` stands —
> answer directly if asked, volunteer nothing that was not raised. The
> difference from before is that the honest answer is now "everything is in the
> Kingdom except push notifications" rather than "identity and push are not".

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
/opt/mkstage/                        the shared TEST backend (Postgres, MinIO, API, worker as
                                     containers mkstage-*); never the site's, see backend/staging/README.md
```

The container binds **127.0.0.1**, not `0.0.0.0` — it is reachable only through
Caddy, so the app is never exposed without TLS in front of it.

## Deploying

**Production is built from `main`, not from this branch.** mokawlon.com runs
`main`'s site, deployed with `main`'s own `tools/deploy-ksa.sh` from a checkout
of `main`. The copy here, `backend/tools/deploy-ksa.sh`, builds this branch's
`webapp/` — the new version — so pointing it at the server would put the new
version in front of every visitor.

A redeploy, which is every deploy after the first, from `main`'s checkout:

```bash
ssh root@130.94.59.228 'docker tag mokawlon-web:ksa mokawlon-web:rollback-<date>'
tools/deploy-ksa.sh root@130.94.59.228
```

No domain: it builds the image locally, ships it over SSH, replaces the
container, copies the service account again, and health-checks; nothing else on
the server changes. The tag keeps the running image under a name of its own,
because loading the new one takes `mokawlon-web:ksa` from it. Going back is the
script's own two lines with the rollback tag in place of `mokawlon-web:ksa`:
`docker rm -f mokawlon`, since the name is taken, then its `docker run` —
written down, not yet run.

With a domain — `tools/deploy-ksa.sh root@130.94.59.228 mokawlon.com` — it also
installs Caddy, **rewrites `/etc/caddy/Caddyfile`** and restarts it. That is the
first install, or a deliberate change to the proxy, not a redeploy.

Last deploy: 14 October 2026, 09:27 UTC, without the domain, on the owner's
word — the seal and the privacy policy of that day. The image it replaced is on
the server as `mokawlon-web:rollback-2026-10-14`.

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

## Current state — the cutover is done

**`https://mokawlon.com` is served from Riyadh.** Verified 8 September 2026
against five public resolvers, and by connecting without any forced
resolution: `remote_ip 130.94.59.228`, valid certificate, no Vercel headers.

- `mokawlon.com` — A → `130.94.59.228`, Let's Encrypt certificate, valid to
  7 December 2026
- `www.mokawlon.com` — A → `130.94.59.228`, 301 to the apex, own certificate
- `http://` — 308 to `https://`, handled by Caddy automatically

The apex is canonical because `layout.tsx` builds every canonical URL from
`https://mokawlon.com`. www therefore redirects rather than serving; two copies
of the site on two hostnames is a duplicate-content problem, not a convenience.

The `:80` preview block is gone. So is the single-block Caddyfile — see
`backend/tools/deploy-ksa.sh`, which now writes the two-block version.

### What went wrong, so it does not go wrong again

- **Let's Encrypt rate-limited the apex** — five failed authorisations in an
  hour, all from attempts made while the apex still pointed at Vercel, then a
  one-hour lockout (`429 too many failed authorizations`). Nothing was broken;
  it just had to wait. **Do not add the DNS record until the server is ready to
  answer for that name**, or the failures are spent for nothing.
- **A "waiting for the certificate" loop passed spuriously.** It was reaching
  Vercel through a cached system resolver, not the new server. Check
  certificates with `curl --resolve`, or by asking the server what it holds —
  never by name alone during a cutover.
- **The first Riyadh build named the wrong host in every canonical URL.**
  `deploy-ksa.sh` fed all of `.env.local`'s `NEXT_PUBLIC_*` into the build, and
  that file said `https://mokawlon.vercel.app`. Baked in at build time, it put
  the Vercel host into `<link rel="canonical">`, `og:url`, `robots.txt` and
  every entry of `sitemap.xml` — telling Google the real domain was the
  duplicate. The script now ignores that one variable and derives it from the
  deploy's own domain argument.
- **`docker save | ssh 'docker load'` reports a truncated image as
  `unexpected EOF`,** and the cause was the local Docker daemon dying
  mid-stream, not the network. Save to a file, `scp`, compare `sha256`, then
  load. The server has no `rsync`.

### One step left, and it is a dashboard step

`mokawlon.com` is still attached to the `mokawlon` Vercel project, which is why
`vercel dns ls` still shows two `default` ALIAS records (`@` and `*` →
`vercel-dns-017.com`). They are harmless today — the explicit A records
override them, confirmed against `ns1.vercel-dns.com` directly — but they are a
trap: delete the A record and the ALIAS silently starts serving stale Vercel
content again.

Remove it in the dashboard: **Project → Settings → Domains → Remove**.

**Not from the CLI.** `vercel domains remove` removes *ownership from the team*,
and the domain is registered through Vercel with its DNS zone on
`ns1/ns2.vercel-dns.com`. That command would take the zone and the registration
with it. There is no project-scoped detach in the CLI.

The registrar of record is **Name.com, Inc.** (IANA 625), which is who WHOIS
answers with; Vercel is the reseller its own dashboard reports. Registered
6 September 2026, expires 6 September 2027, renewal $11.25. An earlier edit
here changed this the wrong way, from Name.com to Vercel, on the strength of
`vercel domains inspect` — a reseller describing itself. WHOIS is the registry's
answer and it is the one that counts.

The registrant is a **Saudi** name and address (Madinah, SA), which is worth
knowing before the Authority asks: the platform runs in Riyadh and the domain
is held in the Kingdom. `node backend/tools/domain_evidence.mjs` prints the record as
the PDF the application asks for.

### Two things Vercel was doing that nobody was doing here

Both were found by measuring the live site after the move, not by reading the
config, and neither announced itself as broken.

**Nothing was compressing.** Caddy does not compress unless told to, and the
standalone Next server does not either. The homepage was going out as 206 KB
of HTML that gzips to 28 KB — about seven times the bytes, on a market that is
mostly mobile. `encode zstd gzip` in the apex block fixed it; full page load
went from 0.98 s to 0.64 s. It lives in the server's Caddyfile: the domain
form of `deploy-ksa.sh` writes the file with it, and a redeploy, which leaves
the file alone, keeps it.

**The build had no database.** `next build` prerenders every page that
declares `revalidate`, and the Docker build had no Firebase credentials, so
those reads returned empty and *succeeded*. The image shipped a homepage with
no listings and eighty `/trades/[trade]` pages with no contractors, and they
stayed that way for the hour until `revalidate` expired. A Vercel build has the
project's env vars, so this only appeared once the build moved here. Fixed with
a BuildKit secret — the key is mounted for one `RUN` and never enters a layer.
Verified: the credential's `client_email` and `private_key_id` appear nowhere
in the image.

The shape of both: a thing the old platform did silently, that the new one
does not, and that fails quietly rather than loudly. Worth measuring the next
one too rather than assuming parity.

### The two documents the application asks for

`node backend/tools/hosting_evidence.mjs` and `node backend/tools/domain_evidence.mjs` build
them into `rega-evidence/`. Re-run both before sending; expiry dates and
routing move.

**نسخة من مسجل النطاقات** is the WHOIS record, and it reads better than
expected: the registrant is a Saudi name at a Madinah address with a Saudi
phone. The registrar itself is Name.com (US), sold through Vercel.

**نسخة من شركة استضافة الموقع** is the LightNode invoice — only they can issue
it — plus `hosting-location.pdf`, which is the technical half. That half exists
because the paper trail alone does not say Saudi Arabia: ARIN puts the /16 with
NTT America in Redmond, and NTT's reassignment record puts the block with Light
Node Limited in **Hong Kong**. An Authority running WHOIS on the address sees
US and HK, and stops there.

What settles it is latency. From the server, a packet reaches KACST's network
in Riyadh (`212.26.19.254`, AS8895) in **3.4 ms**, and the Saudi hop before it
in 1.2 ms. Nothing outside the Kingdom can do that — it is the speed of light,
not a database entry, and the Authority can re-run it.

Do not be alarmed by the other numbers in that document's neighbourhood:
international destinations measure 60–100 ms because LightNode's transit exits
through Orange in France. That is a routing-quality problem, not a location
one, and it is worth knowing before someone measures Frankfurt and concludes
the server is European.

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

Two things, deliberately.

**The DNS zone.** The nameservers stay at Vercel because the domain is
registered there. Serving DNS is not serving the site — REGA's requirement is
about where the platform runs, and it runs in Riyadh. Moving the registration
to a Saudi registrar is a separate decision, not a prerequisite.

**The project.** It still builds on push and can stay as a staging target. If
the service-account key is rotated, **Vercel's copy must be updated too**, or
`/admin` and every server-rendered page break there. Note that its builds use
`.env.local`-style config and will still name `mokawlon.vercel.app` as the
canonical host — fine for staging, but do not point the domain back at it
without fixing `NEXT_PUBLIC_SITE_URL` in the project's environment.

## Credentials

- `webapp/service-account.json` — gitignored. Verified with `git check-ignore`;
  the existing `*-service-account*.json` pattern did **not** match the bare
  name and had to be added.
- That key bypasses `firestore.rules` entirely: it reads every complaint, chat
  and phone number. It was pasted into a chat during setup and **should be
  rotated** — Firebase console → Service accounts → generate a new key, delete
  the old, and update both the server and Vercel.
