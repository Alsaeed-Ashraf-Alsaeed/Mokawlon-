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

# ---------------------------------------------------------------- 1. deps
FROM node:22-alpine AS deps
WORKDIR /app
# Only the manifests, so this layer is cached until a dependency actually
# changes rather than on every source edit.
COPY package.json package-lock.json ./
RUN npm ci

# --------------------------------------------------------------- 2. build
FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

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
RUN npm run build

# ----------------------------------------------------------------- 3. run
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Not root. A Next.js server has no business owning the filesystem it runs on.
RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 nextjs

# `standalone` is the whole server plus the minimum node_modules it actually
# reached for; `static` and `public` are served beside it.
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

CMD ["node", "server.js"]
