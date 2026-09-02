# Deploying the website

The Next.js app is in `webapp/`, not at the repo root. That is the one thing
that trips up a first deploy of this repo: Vercel autodetects a framework by
looking at the root, finds a Flutter project and a `functions/` directory, and
builds nothing useful.

`vercel.json` at the root settles it, so no dashboard configuration is needed.

## First deploy

```bash
npm i -g vercel          # once
vercel login
vercel link              # answer: link to existing project, or create new
vercel --prod
```

## Environment variables

Everything in `webapp/.env.local` has to exist in the Vercel project too. The
`NEXT_PUBLIC_*` values are public by design — a Firebase web config ships to
every visitor — but `FIREBASE_SERVICE_ACCOUNT` is a private key with full admin
access to the project and must be set as a secret.

```bash
# from the repo root, once per variable, for each environment
vercel env add FIREBASE_SERVICE_ACCOUNT production
# paste the whole service-account JSON on one line
```

Or paste them in the dashboard under Settings → Environment Variables. The list:

| variable | secret? |
|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | no |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | no |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | no |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | no |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | no |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | no |
| `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID` | no |
| `NEXT_PUBLIC_SITE_URL` | no — set to the real domain |
| `NEXT_PUBLIC_REQUEST_OTP_URL` | no |
| `NEXT_PUBLIC_VERIFY_OTP_URL` | no |
| `FIREBASE_SERVICE_ACCOUNT` | **yes** |

## After the first deploy — three things that will otherwise silently break

1. **Firebase Auth authorised domains.** Console → Authentication → Settings →
   Authorized domains → add the deployed domain. Sign-in fails without it, and
   it fails quietly.

2. **The OTP CORS allowlist.** `functions/index.js` reads `WEB_ORIGINS`, which
   currently holds `http://localhost:3000,https://mokawlon.vercel.app`. If the
   real domain differs, update it and redeploy the two functions:

   ```bash
   firebase functions:config:set --project mokawlon-2c4da   # or edit functions/.env.mokawlon-2c4da
   firebase deploy --only functions:requestOtp,functions:verifyOtp --project mokawlon-2c4da
   ```

3. **Cloud Storage CORS.** `infra/storage-cors.json` lists the same origins. Add
   the real domain and re-apply, or every image fails to load:

   ```bash
   gsutil cors set infra/storage-cors.json gs://mokawlon-2c4da.appspot.com
   ```

## Then

Submit `https://<domain>/sitemap.xml` in Google Search Console. Indexing a few
thousand URLs takes weeks, so this is the step worth doing early rather than
last.
