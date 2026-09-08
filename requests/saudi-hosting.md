# Moving the site into the Kingdom

المادة الثامنة/١١ requires the platform's servers to be hosted in Saudi Arabia,
and the licence application now asks for **نسخة من شركة استضافة الموقع** — the
hosting company's own document. Today that document would name Vercel, serving
from Washington and Frankfurt.

## Use Oracle Cloud, not Google

Google's Saudi region (Dammam) is **invitation-only** and sold to KSA-billed
customers exclusively through CNTXT — a reseller onboarding measured in weeks,
which is why Cloud Storage and Cloud Run both returned 403 there.

**Oracle Cloud has two Saudi regions and self-service signup:**

| Region | Code |
|---|---|
| Jeddah | `me-jeddah-1` |
| Riyadh | `me-riyadh-1` |

Sign up at **signup.cloud.oracle.com**, choose a Saudi region as your **home
region** — that choice is permanent — and the account is usable immediately. No
reseller, no invitation. There is a free tier, and an ARM instance on it is
enough to serve this site.

STC Cloud is the other credible Saudi option and may be preferable for the
document itself, since it is a Saudi company rather than an American one
operating locally. It is a sales conversation rather than a signup, so start
Oracle now and talk to STC in parallel if you want the stronger paperwork.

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

1. **Sign up** at signup.cloud.oracle.com — home region **Jeddah** or **Riyadh**
2. **Create a Container Instance** (or a small VM running Docker) in that region
3. **Push the image** to OCI Container Registry, or build it on the instance
4. **Set `FIREBASE_SERVICE_ACCOUNT`** on the instance as an environment variable
5. **Put a load balancer with a TLS certificate in front**, or terminate TLS on
   the instance with Caddy
6. **Point the domain** at it — see below
7. **Keep Vercel running** until the new host answers correctly on the domain.
   Cutting DNS before that is how a site disappears for a day.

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
