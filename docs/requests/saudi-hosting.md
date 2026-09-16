# Moving the site into the Kingdom

المادة الثامنة/١١ requires the platform's servers to be hosted in Saudi Arabia,
and the licence application now asks for **نسخة من شركة استضافة الموقع** — the
hosting company's own document. Today that document would name Vercel, serving
from Washington and Frankfurt.

## Where to host — researched, ranked

The requirement is one line: **«نسخة من شركة استضافة الموقع»**, and the server
inside the Kingdom. So the ranking is by *what the document says*, not by
features.

### 1. SCCC — sccc.sa ← **recommended**

**«الشركة السعودية للحوسبة السحابية» — Saudi Arabia's national cloud provider,
an stc subsidiary**, formed 2022 by stc Group with Alibaba Cloud, eWTP Arabia
Capital, SCAI and SITE. Two availability zones **in Riyadh**, and their own
words: *"data remains within the Kingdom."*

- Self-service registration, and **SAR 1,000 credit** for an individual account
  (SAR 5,000 for a company) — enough to run this site for months
- Real cloud: elastic compute, not a reseller's shared box
- Call centre **920010911** if the signup needs a person
- Pricing is not published; you see it after registering

**Why this one.** The regulator is asking where the platform is hosted. "Saudi
Arabia's national cloud provider, an stc subsidiary, in Riyadh" is not an
answer that invites a follow-up question. Nothing else on this list is as
unambiguous.

### 2. A Saudi VPS host — fallback

ديموفنف (dimofinf.sa), Exa (exahost.com), سحابة (sahabah.com.sa). Saudi
companies, Saudi datacentres, a Saudi CR on the invoice. Dimofinf's own listed
plans start around 90 for 1 vCPU/1 GB and 150 for 4 vCPU/4 GB — check the
currency on their page, and check the datacentre city before ordering, since
some of these sell non-Saudi capacity alongside Saudi.

Use this if SCCC's onboarding turns out to need a sales conversation.

### 3. Oracle Cloud — works, weaker document

Jeddah and Riyadh regions exist and the servers really are in the Kingdom. But
the contract is with **Oracle Systems Limited, Dubai**, under English law, so
the invoice names a UAE company. It satisfies المادة ٨/١١ on the server
location and leaves the company question open. Only if the first two fail.

### ✗ Vercel — impossible, not merely unsuitable

Checked against their own region list: **20 regions, none in Saudi Arabia.**
The nearest is `dxb1`, Dubai. Today this site serves from `fra1` (Frankfurt)
with `iad1` (Washington) behind it. No configuration fixes this.

### ✗ Google Cloud Dammam — gated

Invitation only, sold to KSA-billed customers exclusively through CNTXT.
Storage, Cloud Run and Cloud Functions all returned 403 when tried.

### What to order

Ubuntu 22.04 or 24.04 · **2 vCPU / 4 GB RAM** minimum · Riyadh or Jeddah ·
root access. A small, cheap instance — this site is not heavy.

**Keep the invoice.** It is the document the application asks for.

## The site is already containerised

`webapp/Dockerfile` builds it, and the image was built and run locally before
this was written — 358 MB, every page serving, the complaints procedure
rendering inside the container.

```bash
# From the REPOSITORY ROOT, not webapp/: the image compiles in the queries from
# backend/core, which a webapp/ context cannot see. What the root context sends is
# an allowlist, webapp/Dockerfile.dockerignore — which only BuildKit reads, so the
# command sets DOCKER_BUILDKIT=1 rather than trusting this machine's default; the
# legacy builder would send the whole repository. Under either, the Dockerfile
# refuses to build if a file that looks like a secret arrives — by its name (a
# service account, an env file, a key file) or by holding a private key — at any
# depth.
# NEXT_PUBLIC_* values are inlined at build time, so they are build args.
ARGS=(); while IFS= read -r l; do ARGS+=(--build-arg "$l"); done \
  < <(grep -E '^NEXT_PUBLIC_' webapp/.env.local)
DOCKER_BUILDKIT=1 docker build -f webapp/Dockerfile -t mokawlon-web:ksa "${ARGS[@]}" .
docker run -d -p 3000:3000 \
  -e FIREBASE_SERVICE_ACCOUNT="$(cat webapp/service-account.json)" \
  mokawlon-web:ksa
```

**The service account is a runtime variable, never a build arg.** Build args
end up in the image's layer history; anyone who pulls the image can read them.

## Steps

1. **Order the VPS** — Saudi company, Riyadh or Jeddah, Ubuntu, 2 vCPU / 4 GB
2. **Keep the invoice** — that is the document the application asks for
3. **Set up the server** with the commands above
4. **Point DNS** at the new IP, but see the warning below
5. **Keep Vercel running** until the new server answers correctly on the
   domain. Cutting DNS before that is how a site disappears for a day

## The domain

`mokawlon.com` is registered with **Name.com** and uses Vercel's nameservers.
Two things worth doing, and they are separate:

- **For the registrar document:** consider a `.sa` domain through **nic.sa** or
  a Saudi registrar. A Saudi platform on a `.sa` domain reads correctly to a
  Saudi regulator.
- **To move hosting:** you do not need to change the domain at all. Move the
  DNS records to point at the new server. Changing the domain and changing the
  host are independent, and doing both at once doubles what can break.

**A Saudi domain does not satisfy المادة ٨/١١.** The article is about where the
*server* is. A `.sa` name pointing at an American server is still an American
server, and the hosting document — not the domain — is what shows it.

## What this does not move

The **database, authentication, storage and the Cloud Functions** stay on
Firebase. This moves the *website*, which is what «شركة استضافة الموقع» asks
about.

Whether the Authority also requires the data layer inside the Kingdom is a
separate and much larger question — Firestore can run in Dammam, but Firebase
Auth and FCM have no region setting at all. Do not raise it unprompted; do not
deny it if asked.
