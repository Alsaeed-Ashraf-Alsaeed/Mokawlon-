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
#   DOCKER_BUILDKIT=1 docker build -f webapp/Dockerfile .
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
# THE THREE DIRECTORIES ARE NOT EQUAL, and the worst is the least reviewed.
# `backend/core/src` ends up inside the image. `webapp/src` is compiled, and
# reaches a browser only if code references the file. `webapp/public` is copied to
# the runner below and SERVED VERBATIM at its own URL — a secret there is not
# shipped, it is published, to anyone who guesses the name. (`mokawlon-e6`;
# measured on a built image: /file.svg came back byte-identical to the source.)
#
# It refuses by NAME — a service account, an env file, a key or keystore file — at
# any depth, and by CONTENT: any file holding a PEM private key's header, whatever
# it is called. The content half is what the Firebase console's own download name
# needs, `<project>-firebase-adminsdk-<id>-<hash>.json`, which no name pattern here
# matches (`mokawlon-2f`, who planted one). `*.jks` and `*.keystore` are named
# because they are binary, with no PEM header for the content half to find, and
# this repository holds one (`mokawlon-3a`) — which is about what this check
# refuses in an image, not about where that key lives. A secret that is none of
# these — a token pasted into a `.ts` file, a key saved without its header — still
# passes: the allowlist is the control and this is the net under it.
#
# `node_modules` is skipped by both halves, because only the legacy builder sends
# one and packages ship test keys. `.env.example` is exempt from the NAME half
# only, because it is a template; one that ever held a private key's header would
# be refused like any other file (`mokawlon-3a`).
#
# Each file is grepped on its own (`-exec … \;`): busybox's batched `-exec … {} +`
# exits 1 on a clean tree, which the line below would read as a failed check and
# refuse every clean build (measured by 2f). And a `find` that fails refuses: an
# empty result from a check that did not run is not a clean context.
RUN named="$(find /app/webapp /app/backend/core \
          \( -path /app/webapp/node_modules -o -path /app/backend/core/node_modules \) -prune -o \
          -type f \( -name 'service-account*.json' -o -name '.env' -o -name '.env.*' \
                     -o -name '*.pem' -o -name '*.key' -o -name '*.p12' \
                     -o -name '*.jks' -o -name '*.keystore' \) \
          ! -name '.env.example' -print)" \
    && keyed="$(find /app/webapp /app/backend/core \
          \( -path /app/webapp/node_modules -o -path /app/backend/core/node_modules \) -prune -o \
          -type f -exec grep -qE 'BEGIN [A-Z ]*PRIVATE KEY' {} \; -print)" \
      || { echo "refusing to build: the secret check itself failed"; exit 1; }; \
    if [ -n "$named$keyed" ]; then \
      echo "refusing to build: files that look like secrets reached the build context:"; \
      [ -z "$named" ] || { echo "by name:"; echo "$named"; }; \
      [ -z "$keyed" ] || { echo "holding a private key:"; echo "$keyed"; }; \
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
# WHICH DATABASE PUBLIC PAGES READ, decided at BUILD as well as at run (5g). Pages with
# `revalidate` are prerendered here from whichever database the build reads, so an
# image built for Firestore and started for Postgres would serve Firestore's home page
# and sitemap for up to an hour. The mode is recorded for the runner, which refuses to
# start in another. In postgres mode the build reads Postgres through the
# `database_url` secret — a connection string holds a password, so never a build arg —
# and a build with no database fails rather than prerendering empty pages.
ARG MOKAWLON_PUBLIC_READS=firestore
ENV MOKAWLON_PUBLIC_READS=$MOKAWLON_PUBLIC_READS
# WHO SIGNS VISITORS IN, decided at BUILD as well as at run (W-1c). next.config.ts inlines it
# into the server and the browser bundles as MOKAWLON_BUILT_FOR_SIGN_IN, so a page knows it
# without a request; the server refuses to start in another mode, so pass the same value to
# the container at run. `api` needs MOKAWLON_PUBLIC_READS=postgres, here and at run.
# Before a build for visitors sets `api`: docs/BACKEND.md's cutover list says what comes first.
ARG MOKAWLON_SIGN_IN=firebase
ENV MOKAWLON_SIGN_IN=$MOKAWLON_SIGN_IN
# A PER-BUILD VALUE THE PRERENDER STEP USES, so a rebuild reads the database again.
# BuildKit keys this step on the source alone — never on a secret's value nor on what the
# database holds — so without it a rebuild of an unchanged commit reuses the previous
# prerender, from whatever the database held then (`mokawlon-47`: the check passed on
# another database's pages). Pass a fresh value on every postgres-mode build.
ARG PRERENDER_NONCE=
RUN --mount=type=secret,id=firebase_sa \
    --mount=type=secret,id=database_url \
    FIREBASE_SERVICE_ACCOUNT="$(cat /run/secrets/firebase_sa 2>/dev/null || true)" \
    DATABASE_URL="$(cat /run/secrets/database_url 2>/dev/null || true)" \
    PRERENDER_NONCE="$PRERENDER_NONCE" \
    npm run build

# ----------------------------------------------------------------- 3. run
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ARG MOKAWLON_PUBLIC_READS=firestore
ENV MOKAWLON_BUILT_FOR_PUBLIC_READS=$MOKAWLON_PUBLIC_READS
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
