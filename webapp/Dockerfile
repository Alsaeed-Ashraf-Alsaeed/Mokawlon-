# syntax=docker/dockerfile:1
# The site, as a container — so it can run inside the Kingdom.
#
# المادة الثامنة/١١ requires the platform's servers to be hosted in Saudi
# Arabia, and the licence application asks for the hosting company's own
# document. On Vercel that document names a US company serving from Washington
# and Frankfurt. This image runs the same site on any host that takes a
# container — Oracle Cloud Jeddah or Riyadh, STC Cloud, or a Saudi VPS.
#
# Three stages, because a production image should carry neither the build
# toolchain nor the dev dependencies that produced it.
#
# BUILT FROM THE REPOSITORY ROOT, not from `webapp/`:
#
#   docker build -f webapp/Dockerfile .
#
# Public pages read Postgres through the queries in `backend/core`, compiled into
# the server bundle, and a context of `webapp/` alone cannot see them. What the
# root context may send is an allowlist — `webapp/Dockerfile.dockerignore` — so the
# wider context carries nothing the narrow one did not, and less: the old ignore
# file never excluded `service-account.json`, which `COPY . .` copied into the
# build stage on every build.

# ---------------------------------------------------------------- 1. deps
FROM node:22-alpine AS deps
WORKDIR /app/webapp
# Only the manifests, so this layer is cached until a dependency actually
# changes rather than on every source edit.
COPY webapp/package.json webapp/package-lock.json ./
RUN npm ci

# --------------------------------------------------------------- 2. build
FROM node:22-alpine AS builder
# The same layout as the repository, because `next.config.ts` roots Turbopack
# and output tracing one level above the website.
WORKDIR /app
COPY backend/core ./backend/core
COPY webapp ./webapp

# FAIL CLOSED if a secret reached the context anyway — checked here, where the
# context has just entered the image and before anything else is added to it.
# Two ways one can arrive. The allowlist beside this file is read only by
# BuildKit; the legacy builder ignores it and sends the whole repository root,
# and `COPY webapp` then carries the service account and `.env.local` into this
# stage, where `next build` reads `.env.local` on its own. And under BuildKit the
# allowlist still lets `src/`, `public/` and `backend/core/src/` in whole, so a key
# put inside one of them is sent. So the build refuses rather than trusting which
# builder ran it or where a key was put. (`mokawlon-2f` measured the first.)
#
# It refuses SHAPES — a service account, an env file, a private key — at any
# depth. A secret under a name that looks like source still passes: the allowlist
# is the control and this is the net under it. `node_modules` is skipped because
# only the legacy builder sends one and packages ship test keys; `.env.example`
# because it is a template. A `find` that fails refuses too: an empty result
# from a check that did not run is not a clean context.
RUN found="$(find /app/webapp /app/backend/core \
          \( -path /app/webapp/node_modules -o -path /app/backend/core/node_modules \) -prune -o \
          -type f \( -name 'service-account*.json' -o -name '.env' -o -name '.env.*' \
                     -o -name '*.pem' -o -name '*.key' -o -name '*.p12' \) \
          ! -name '.env.example' -print)" \
      || { echo "refusing to build: the secret check itself failed"; exit 1; }; \
    if [ -n "$found" ]; then \
      echo "refusing to build: files shaped like secrets reached the build context:"; \
      echo "$found"; \
      echo "build with BuildKit so webapp/Dockerfile.dockerignore applies, and keep keys out of src/, public/ and backend/core/src/"; \
      exit 1; \
    fi

COPY --from=deps /app/webapp/node_modules ./webapp/node_modules
WORKDIR /app/webapp

# `NEXT_PUBLIC_*` values are inlined into the client bundle at build time, so
# they have to be present *here*, not at run time. Everything else — the
# service account, the session secret — is read by the server at runtime and
# must NOT be baked into the image.
ARG NEXT_PUBLIC_FIREBASE_API_KEY
ARG NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
ARG NEXT_PUBLIC_FIREBASE_PROJECT_ID
ARG NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
ARG NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
ARG NEXT_PUBLIC_FIREBASE_APP_ID
ARG NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_MAPBOX_TOKEN
ARG NEXT_PUBLIC_FUNCTIONS_BASE_URL
ARG NEXT_PUBLIC_REQUEST_OTP_URL
ARG NEXT_PUBLIC_VERIFY_OTP_URL
ARG NEXT_PUBLIC_SUBMIT_COMPLAINT_URL
ARG NEXT_PUBLIC_TRACK_COMPLAINT_URL

ENV NEXT_TELEMETRY_DISABLED=1

# The build reads Firestore.
#
# `next build` prerenders every page that declares `revalidate` — the homepage,
# /trades, /ideas, /cost-estimator and all eighty /trades/[trade] landing pages
# — and whatever those pages read at build time is what ships inside the image.
# Without credentials the reads return empty and succeed, so the build passes
# and the image is full of pages that render nothing. The homepage shipped with
# no listings; the trade pages, which exist to rank for «مقاول عام في الرياض»,
# shipped with no contractors. They stay that way until `revalidate` expires an
# hour later. On Vercel this never showed, because a Vercel build has the
# project's environment variables.
#
# So the key is needed *during* the build and still must not survive it. A
# BuildKit secret is exactly that: mounted as a file for this one RUN, never
# written to a layer, absent from `docker history` and from the final image.
# The build still works without it — it just prerenders empty pages again.
RUN --mount=type=secret,id=firebase_sa \
    FIREBASE_SERVICE_ACCOUNT="$(cat /run/secrets/firebase_sa 2>/dev/null || true)" \
    npm run build

# ----------------------------------------------------------------- 3. run
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Not root. A Next.js server has no business owning the filesystem it runs on.
RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 nextjs

# `standalone` is the whole server plus the minimum node_modules it actually
# reached for; `static` and `public` are served beside it. With tracing rooted at
# the repository, the bundle mirrors it: the server is `webapp/server.js`
# (measured on a real build), and `static` and `public` go beside that.
COPY --from=builder --chown=nextjs:nodejs /app/webapp/.next/standalone ./
COPY --from=builder /app/webapp/public ./webapp/public
COPY --from=builder --chown=nextjs:nodejs /app/webapp/.next/static ./webapp/.next/static

USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

CMD ["node", "webapp/server.js"]
