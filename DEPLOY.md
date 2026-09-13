# Deploying the website

The Next.js app is in `webapp/`, not at the repo root, and that is the one thing
that trips up a first deploy.

**Set the project's Root Directory to `webapp`.** Vercel dashboard -> the
project -> Settings -> Build and Deployment -> Root Directory -> `webapp`.

A root `vercel.json` with `cd webapp && npm run build` is NOT enough, and this
is worth knowing because the build appears to work right up until it does not:
the install and build commands run correctly, then framework detection fails
with

    Error: No Next.js version detected. Make sure your package.json has "next"
    in either "dependencies" or "devDependencies". Also check your Root
    Directory setting matches the directory of your package.json file.

Detection reads `package.json` **at the Root Directory**, before any custom
command runs. The repo root has no `package.json` at all, so there is nothing to
detect. Setting Root Directory moves the whole build context into `webapp/`,
which is also why `vercel.json` no longer needs any command overrides.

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

2. **The OTP CORS allowlist.** `backend/functions/index.js` reads `WEB_ORIGINS`, which
   currently holds `http://localhost:3000,https://mokawlon-elsaid-s-projects.vercel.app`. If the
   real domain differs, update it and redeploy the two functions:

   ```bash
   firebase functions:config:set --project mokawlon-2c4da   # or edit backend/functions/.env.mokawlon-2c4da
   firebase deploy --only functions:requestOtp,functions:verifyOtp --project mokawlon-2c4da
   ```

3. **Cloud Storage CORS.** `backend/infra/storage-cors.json` lists the same origins. Add
   the real domain and re-apply, or every image fails to load:

   ```bash
   gsutil cors set backend/infra/storage-cors.json gs://mokawlon-2c4da.appspot.com
   ```

## Then

Submit `https://<domain>/sitemap.xml` in Google Search Console. Indexing a few
thousand URLs takes weeks, so this is the step worth doing early rather than
last.
