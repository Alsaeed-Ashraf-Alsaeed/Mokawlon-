# WhatsApp OTP — setup

The app no longer generates or checks the OTP on the device. `requestOtp` creates the
code, sends it through the WhatsApp Cloud API and stores only a salted HMAC of it;
`verifyOtp` is the only thing that can confirm a code.

## 0. Create the WhatsApp service on Meta

1. **Business portfolio** — [business.facebook.com](https://business.facebook.com), create
   one for مقاولون if you don't have it.
2. **App** — [developers.facebook.com](https://developers.facebook.com) → My Apps →
   Create App → type **Business** → add the **WhatsApp** product. This creates a WhatsApp
   Business Account (WABA) and a Meta-provided **test number**.
3. **Test immediately.** The test number sends to up to 5 recipient numbers you allowlist,
   with no payment method and no business verification. Use it to prove the whole flow
   works before dealing with reviews.
4. **Add your real number** — WhatsApp Manager → Phone Numbers → Add. The number must
   *not* be registered on regular WhatsApp or WhatsApp Business; delete that account first
   or the registration fails. Verify by SMS or call.
5. **Add a payment method** — required before a real number can send anything.
6. **Business verification** — Business Settings → Security Center. Takes roughly 2–7
   business days and needs documents matching your business name, address and website.
   If it comes back "Needs More Information", reply within 30 days or the review restarts.

Steps 4–6 are only needed for production. Step 3 is enough to finish and test this
integration today.

## 1. Collect four values from Meta

In [developers.facebook.com](https://developers.facebook.com) → your app → WhatsApp:

| Value | Where |
|---|---|
| **Phone number ID** | WhatsApp → API Setup (a numeric ID, *not* the phone number) |
| **Permanent access token** | Business Settings → System Users → generate token with `whatsapp_business_messaging` |
| **Template name** | WhatsApp Manager → Message Templates |
| **Template language** | e.g. `ar` — must match the template exactly |

The temporary 24-hour token on the API Setup page is fine for a first test, but it
expires; use a System User token for anything real.

## 2. Create the template

Category must be **Authentication**. Marketing and utility templates are not valid for
OTP delivery.

**You do not write the message text.** Meta fixes the body of every authentication
template to `<CODE> is your verification code.` and supplies the translation for the
language you pick — so choosing `ar` gives you the Arabic wording. There is no way to
add "مرحبا بك في مقاولون" or any other custom copy to the body. Optional extras Meta
does allow: a security line ("do not share this code") and an expiry footer.

The button is optional: copy-code, one-tap autofill, or none. Set
`WHATSAPP_TEMPLATE_HAS_BUTTON=true` if the template has either button, `false` if it has
none — sending a button component for a template without one makes Meta reject the call.
One-tap autofill additionally needs your app's signing hash, so copy-code is the simpler
starting point.

Authentication templates are usually approved within minutes, often instantly. Business
verification is a separate and much slower review — see step 3.

## 3. Configure and deploy

Cloud Functions needs the **Blaze plan** — the free Spark plan blocks outbound requests
to non-Google hosts, so calls to `graph.facebook.com` would fail.

```bash
cd functions
npm install
cp .env.example .env          # then edit to match your template

firebase use mokawlon-2c4da
firebase functions:secrets:set WHATSAPP_TOKEN            # paste the access token
firebase functions:secrets:set WHATSAPP_PHONE_NUMBER_ID  # paste the phone number ID
firebase functions:secrets:set OTP_PEPPER                # any long random string

firebase deploy --only functions
```

Generate a pepper with `openssl rand -hex 32`. Changing it later invalidates
every outstanding code, which is harmless.

## 4. Confirm the URLs

Deploy prints the function URLs. They should look like:

```
https://us-central1-mokawlon-2c4da.cloudfunctions.net/requestOtp
https://us-central1-mokawlon-2c4da.cloudfunctions.net/verifyOtp
```

If the region differs, update `_baseUrl` in
`lib/data/web_services/users_firestore/otp_api.dart`.

Smoke test with your own number:

```bash
curl -X POST https://us-central1-mokawlon-2c4da.cloudfunctions.net/requestOtp \
  -H 'Content-Type: application/json' -d '{"phone":"+9665XXXXXXXX"}'
```

`{"success":true,...}` means it sent. On failure the JSON `detail` carries Meta's own
error message, and `firebase functions:log` has the full response.

## 5. Lock down the Firestore collection

Codes live in `otp_requests/{phone}`. The functions use the Admin SDK, which bypasses
security rules, so clients should be denied entirely:

```
match /otp_requests/{phone} {
  allow read, write: if false;
}
```

Without this rule a client could read the stored hash and attack it offline.

## Limits currently enforced

| Limit | Value |
|---|---|
| Code lifetime | 5 minutes |
| Resend cooldown | 60 seconds |
| Sends per phone per day | 10 |
| Wrong-code attempts | 5, then locked until a new code |

Codes are 6 digits from `crypto.randomInt`, stored as an HMAC-SHA256, compared in
constant time, and burned on success so they cannot be replayed.
