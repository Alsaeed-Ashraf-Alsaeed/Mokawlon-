#!/bin/sh
# منصة مقاولون — prints a fresh .env for the staging stack: every secret random, none of them a default.
# Runs ON THE BOX (deploy-staging.sh ships it), so the secrets are created where they are used and never
# pass through the laptop or the repository. POSIX sh; needs openssl.
#
#   sh gen-env.sh <api host> <files host> <site origin> > .env
#
# Every value is ONE LINE and shell-safe except the two PEMs, which are written with literal \n inside
# double quotes — compose's dotenv turns those back into newlines. Nothing reads this file with `source`:
# deploy-staging.sh takes single keys with grep.
set -eu
API_HOST=${1:?usage: gen-env.sh <api host> <files host> <site origin>}
FILES_HOST=${2:?usage: gen-env.sh <api host> <files host> <site origin>}
SITE_ORIGIN=${3:?usage: gen-env.sh <api host> <files host> <site origin>}
umask 077
hex() { openssl rand -hex "$1"; }
b64() { openssl rand -base64 32; }   # 32 bytes, what readKek asks for
priv=$(openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 2>/dev/null)
pub=$(printf '%s\n' "$priv" | openssl pkey -pubout 2>/dev/null)
oneline() { printf '%s' "$1" | awk 'BEGIN{ORS="\\n"} {print}' | sed 's/\\n$//'; }
cat <<ENV
API_HOST=$API_HOST
FILES_HOST=$FILES_HOST
SITE_ORIGIN=$SITE_ORIGIN
PG_SUPER_PASSWORD=$(hex 24)
PG_OWNER_PASSWORD=$(hex 24)
PG_APP_PASSWORD=$(hex 24)
PG_WORKER_PASSWORD=$(hex 24)
PG_RO_PASSWORD=$(hex 24)
STORE_ROOT_USER=mkroot
STORE_ROOT_PASSWORD=$(hex 24)
STORE_API_SECRET=$(hex 24)
OTP_PEPPER=$(hex 32)
TOTP_KEK=$(b64)
NID_ENC_KEY=$(b64)
NAFATH_HMAC_KEY=$(b64)
JWT_KID=mkstage-$(date +%Y%m%d)
JWT_PRIVATE_KEY_PEM="$(oneline "$priv")"
JWT_PUBLIC_KEY_PEM="$(oneline "$pub")"
ENV
