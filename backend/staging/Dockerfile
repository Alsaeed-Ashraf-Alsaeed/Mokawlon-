# منصة مقاولون — the API and the worker, one image (staging).
#
# THE BUILD CONTEXT IS NOT THE REPOSITORY. deploy-staging.sh copies exactly api/package*.json, api/src
# and core/ into a temporary directory and builds from that, so nothing else under backend/ — above all
# `etl/out/export`, which is production data — can enter an image, however the ignore rules drift.
#
# Node runs the TypeScript directly (strip-only; there is no build step), so the file that runs is the
# file in the repository. `api/src` reaches `../../core/src`, hence the two sibling directories.
#
# NODE_ENV is not set here, on purpose: NODE_ENV=production refuses OTP_SENDER=log (auth-config.ts) and the Nafath
# mock. It is the server's .env/compose that decides; see compose.yml and README.md.
FROM node:26-slim
WORKDIR /app/backend/api
COPY api/package.json api/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY api/src ./src
COPY core /app/backend/core
USER node
CMD ["node", "src/main.ts"]
