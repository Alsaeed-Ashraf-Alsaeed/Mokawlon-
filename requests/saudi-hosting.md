# Moving the site into the Kingdom

المادة الثامنة/١١ requires the platform's servers to be hosted in Saudi Arabia,
and the licence application now asks for **نسخة من شركة استضافة الموقع** — the
hosting company's own document. Today that document would name Vercel, serving
from Washington and Frankfurt.

## Buy a VPS from a Saudi hosting company — today

The two obvious clouds are both gated:

- **Google (Dammam)** — invitation only, sold to KSA-billed customers
  exclusively through CNTXT. Storage and Cloud Run returned 403.
- **Oracle (Jeddah / Riyadh)** — the Saudi regions are **not in the free tier**,
  so the self-service signup will not offer them; pay-as-you-go there means
  contacting Oracle sales.

Both are sales conversations measured in weeks. You do not need either.

A **plain VPS from a Saudi hosting company** is bought with a card, delivered in
minutes, and — this is the part that matters for the application — produces an
invoice from a **Saudi company with a Saudi commercial registration**, which is
exactly what «نسخة من شركة استضافة الموقع» is asking for.

| Provider | | Why |
|---|---|---|
| **ديموفنف** — dimofinf.sa | Saudi company, Saudi datacenter | The strongest document: a Saudi entity with a CR, invoicing in riyals |
| **مربع ٢٠** — murabba.com.sa | Saudi | Same |
| **Exa** — exahost.com | Saudi VPS | Same |
| **سحابة** — sahabah.com.sa | Saudi | Same |
| LightNode | Riyadh/Jeddah, ~$8/mo, live in 1–2 min | Fastest, but an international company with a Saudi datacenter — the IP is Saudi, the invoice is not |

**Prefer a Saudi company over a Saudi IP.** A regulator reading the hosting
document sees the company name on it. An international provider with a Riyadh
rack satisfies the letter and invites a question; a Saudi provider with a CR
does not.

**What to order:** Ubuntu 22.04 or 24.04, **2 vCPU / 4 GB RAM** minimum, in a
Riyadh or Jeddah datacenter. That is a small, cheap plan.

## Setting up the server

```bash
# 1 — Docker
curl -fsSL https://get.docker.com | sh

# 2 — the image (build on the server; the repo needs to be there)
cd webapp
ARGS=(); while IFS= read -r l; do ARGS+=(--build-arg "$l"); done \
  < <(grep -E '^NEXT_PUBLIC_' .env.local)
docker build -t mokawlon-web:ksa "${ARGS[@]}" .

# 3 — run it, restarting on reboot
docker run -d --name mokawlon --restart unless-stopped -p 3000:3000 \
  -e FIREBASE_SERVICE_ACCOUNT="$(cat service-account.json)" \
  mokawlon-web:ksa

# 4 — TLS, via Caddy, which obtains and renews the certificate itself
apt install -y caddy
printf 'mokawlon.com {\n  reverse_proxy 127.0.0.1:3000\n}\n' > /etc/caddy/Caddyfile
systemctl restart caddy
```

Caddy gets a Let's Encrypt certificate automatically once DNS points at the
server, and renews it. Nothing else to configure.

## The site is already containerised

`webapp/Dockerfile` builds it, and the image was built and run locally before
this was written — 358 MB, every page serving, the complaints procedure
rendering inside the container.

```bash
cd webapp
# NEXT_PUBLIC_* values are inlined at build time, so they are build args.
ARGS=(); while IFS= read -r l; do ARGS+=(--build-arg "$l"); done \
  < <(grep -E '^NEXT_PUBLIC_' .env.local)
docker build -t mokawlon-web:ksa "${ARGS[@]}" .
docker run -d -p 3000:3000 \
  -e FIREBASE_SERVICE_ACCOUNT="$(cat service-account.json)" \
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
