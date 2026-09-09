# النفاذ الوطني الموحد

REGA refused the licence on eight points, and point 1 is المادة الثامنة/٢:
anyone publishing a property advertisement must be identified through النفاذ
الوطني الموحد. The requirement is settled. The mechanism is not — it needs
credentials issued through Elm/TCC, and approval runs to months.

So this is built end to end behind a **mock provider**, and everything the real
integration will need is either configuration or one function.

## The model: attach, never replace

Nafath is **not** a login door here.

Every uid in this database *is* a phone number — `users/{phone}`, chat ids built
from two of them, every review, every complaint, every saved item. Nafath
returns a national ID. Making it the sign-in would mean re-keying the product.

So: phone OTP remains the only way in, Nafath attaches an identity assertion to
an account that is already signed in, and the server writes a badge. المادة
الثامنة/٢ asks that a publisher be *identified* through النفاذ, not that they
*log in* with it.

A «سجّل الدخول عبر النفاذ» door is buildable on top of this later. It would
reuse all the OIDC plumbing and add exactly one thing — resolving a national ID
back to a phone uid, which needs a policy answer for "this ID is already bound
to a different phone". Not needed for the licence.

## What is public, and what is not

| Fact | Where | Who can read it |
|---|---|---|
| This account is Nafath-verified | `users/{phone}.nafathVerified` | everyone — `users/{phone}` is `allow get: if true` |
| When | `users/{phone}.nafathVerifiedAt` | everyone |
| The national ID | `users/{phone}/private/identity` | **nobody**, `allow read, write: if false` |
| Which account holds which ID | `nafathIdentities/{hmac}` | **nobody** |
| A verification in progress | `nafathTransactions/{state}` | **nobody** |

The asymmetry is deliberate. The badge has to be public so it can be drawn;
the number must not be, and server-owning it would have made it unforgeable and
world-readable at the same time — which answers the wrong question.

`nafathTransactions/{state}` is closed to **everyone including the owner**: the
document id is a bearer credential for "finish becoming verified", and the nonce
inside it is enough to complete somebody else's verification from elsewhere.
`nafathIdentities` is closed for the mirror reason — readable it is a directory
of who holds which identity, writable it lets you unbind somebody and re-bind
their identity to yourself.

## Server

`functions/nafath.js` — provider selection, config, claims, tokens, the identity
key. Shaped on `functions/wathq.js`, the existing government-registry client.

* Config lives in `serverConfig/nafath`, merged over in-code defaults and **read
  fresh on every call**. `wathq.js` records why: a five-minute cache made an
  emergency switch take five minutes to bite.
* `NAFATH_CLIENT_SECRET` is a bound Secret Manager value. Unset, disabled or a
  `PLACEHOLDER*` sentinel all read as *not configured*.
* `mapClaims(claims)` is **the one function the real integration will change**.
  Claim names are a guess until دليل الربط التقني arrives; isolating them in one
  pure, unit-tested function is the point. It returns `null` rather than half an
  identity — writing a partial one would put something that is not رقم الهوية
  into the field the product calls رقم الهوية.

`nafathStart` (onCall, signed-in only) writes a transaction and returns an
authorize URL. Metered at 20/day per account, following `chargeTotpAttempt`, and
**failing open** with a `console.error` — a metering bug must not become an
outage.

`nafathCallback` (onRequest, the redirect target, so anonymous by nature), in
this order:

1. look up `state`; refuse if unknown, expired or used — then **mark it used
   inside the transaction, before anything else**, so two callbacks arriving
   together cannot both see `used: false`;
2. exchange the code;
3. `mapClaims`, verify the nonce; refuse outright if there is no usable
   identity;
4. **one national ID, one account** — `nafathIdentities/{hmac}`;
5. only then write the badge, the private identity document and the index.

**One national ID, one account.** Without the index, one identity could verify
five accounts — a person refused a licence could verify again under another
phone, which is exactly the fraud the requirement exists to prevent. The
document id is an **HMAC of the national ID under `OTP_PEPPER`**, never the ID
itself, the same discipline `hashCode` uses for OTP codes. A collision with a
different phone fails the verification and notifies the moderators through a
deterministic inbox row rather than overwriting.

## The mock, and the three rules it obeys

A mock that writes `nafathVerified` is by construction a way to self-assert a
national identity. The demo sign-in accounts are the worked precedent, and its
properties are copied:

1. **The fake path lives only on the server.** No client ships a bypass.
2. **It takes the same code path as the real provider** — same start, same
   redirect, same callback, same writes. Only the provider module differs, so
   what is tested is what will run.
3. **It is configuration, and it fails closed.** `provider` defaults to `none`.

Two additions specific to this feature:

4. **Every assertion records who made it** — `assertedBy: 'mock' | 'nafath'` on
   the private identity document, so a mock-granted badge is queryable and
   sweepable the day real credentials land rather than quietly becoming
   load-bearing.
5. **The mock refuses to run in production.** It needs `provider: 'mock'` in the
   config *and* `NAFATH_ALLOW_MOCK` in the environment, which is unset there.
   Absent, `nafathStart` returns `not_configured` and logs — it does not
   silently succeed. `rules-tests/nafath-provider.test.js` pins this; the demo
   accounts have no such test and are guarded only by construction, and this
   should not be the standard twice.

The consent screen is `/nafath/mock`, labelled «شاشة محاكاة — ليست النفاذ
الوطني الموحد» and `robots: noindex`.

## The gate

`/config/nafath { requiredForPublishers: true }` is the switch, and it **ships
off**. `firestore.rules` enforces it on `properties` create via
`publisherIdentityOk()`; six tests in `properties.test.js` pin both directions.

It is off because nobody carries the badge yet: switching it on today would
refuse every publisher on the platform at once. Turning it on is one boolean in
the console, not a rules deploy on the day the Authority is waiting.

## Clients — four surfaces, both front ends

| | App | Site |
|---|---|---|
| **Post-sign-in prompt**, skippable | `showNafathPrompt` after the profile loads in `home_page.dart` | `<NafathPrompt>` on `/me` and `/me/profile` |
| **Profile banner**, not dismissible | `NafathBannerLoader` above `VerificationStatusCard` | `<NafathBanner>` on `/me` and `/me/profile` |
| **Red dot** | `NafathTabDot` on the «حسابي» tab | on the header's account link |
| **Publish interception** | `property_form_page.dart` — banner on step 1, refusal at submit | `/me/properties/new` — rendered *instead of* the composer |

The prompt is on `/me/profile` as well as `/me` because `SignupForm` sends a new
account straight there: a prompt that lived only on the hub would never be seen
by the people it is most for.

**The skip is device-local, and there are two of them.** «تخطٍّ الآن» dismisses
until the next sign-in (the app: this run; the site: `sessionStorage`), and «لا
تظهر هذه الرسالة مرة أخرى» dismisses for good on this device
(`SharedPreferences` / `localStorage`), keyed by phone so two people sharing a
phone are each asked once. It is a display preference, not a security fact —
putting it on `users/{phone}` would mean widening an update rule that is narrow
for good reason, and being asked again on a new device is correct.

**Dismissing never removes the banner or the dot.** Those are the standing
signal; the prompt is only the introduction.

**The prompt and the gate are independent.** The banner, the dot and the prompt
appear whenever the account is unverified — verification is a trust badge with
standalone value. The hard block appears only when `requiredForPublishers` is
true, and the copy has two states for it:

* gate on → «التوثيق عبر النفاذ الوطني مطلوب»
* gate off → «وثّق هويتك عبر النفاذ الوطني»

Saying "you must verify to publish" while the gate is off would be the product
lying about itself, because the rules would let the write through.

### Reads

The badge is free on both: it rides on the account document each side already
loads, and the app's red dot reads the cubit. The **site's** dot rides on a
display-only cookie, `mokawlon_nafath`, on the same terms as `mokawlon_uid` —
`AccountMenu` sits in the header of every page including the static ones, and
reading the badge from Firestore there would pull the 668 KB Firebase SDK into
pages that never touch a database. It carries no authority; forging it gets you
a header without a dot. Three states, and the third matters: **absent means
unknown, not unverified**, so a session minted before the cookie existed is not
accused.

The gate costs one document. On the site it is read on `/me`, `/me/profile`,
`/me/nafath` and the composer; in the app it is fetched **lazily and cached for
the run** (`NafathConfig.cached`, dropped on sign-out). Caching a gate is
normally the `wathq.js` mistake — it is safe here for one specific reason: this
gate decides only what the screens *say*. What they are allowed to do is decided
by `firestore.rules`, which reads `/config/nafath` itself on every write. A
stale value can word a screen a session late; it can never let a publish
through.

### The badge is parsed strictly

`=== true` in TypeScript, `== true` in Dart — deliberately **not** the lenient
`asBool` both codebases use elsewhere. The lenient parse is right for a field
somebody might type into the Firebase console; this one is the flag that lets an
account publish a regulated advertisement, it is only ever written as a real
boolean by `nafathCallback`, and `firestore.rules` reads it as
`data.nafathVerified == true`. A client that granted the badge for the string
`"true"` would show a verified badge on an account the rules refuse — the
product claiming the state vouched for somebody it did not.

## What the app does that the site does not have to

Nafath is a redirect flow that ends on the **web**: `nafathCallback` sends the
browser to `mokawlon.com/me/nafath?nafath=…`, because that redirect URI is the
one that will be registered with Elm and it cannot be a custom app scheme
without their agreement.

So the phone leaves for a browser and comes back with nothing to hand it.
`NafathPage` re-reads the account document when the app is resumed — only after
it sent the user out, and offered as a «تحديث» button as well. One document
read, only when somebody has actually been away.

If Elm will register a second redirect URI, an app link removes this. Until
then, guessing would be worse than asking.

## Tests

| Suite | What it pins |
|---|---|
| `rules-tests/nafath.test.js` (8) | both collections refuse read and write to owner, stranger and elevated moderator; the gate still ships off |
| `rules-tests/nafath-provider.test.js` (16) | **the mock cannot run without `NAFATH_ALLOW_MOCK`**; single-use, expiring transactions; claim mapping; the identity HMAC; the authorize URL |
| `rules-tests/nafath-writes.test.js` (6) | the callback's WRITES against a real Firestore: the badge is a boolean on the account, the number reaches only the private subtree, the HMAC index holds neither, one identity cannot take a second account, and re-running it is idempotent. It transcribes the write step rather than importing it — importing would pull 26 triggers and a secrets binding into a rules test — so the last case greps `nafathCallback` for every field asserted, and fails when it drifts |
| `rules-tests/properties.test.js` (6 of 53) | the gate, both directions |
| `webapp/src/lib/__tests__/nafath.test.ts` (19) | `gateFrom` off for everything but `true`; the two copy states; the cookie's three states; the strict badge; and that a callable which is **not deployed** reads as «غير متاحة حالياً» rather than «حاول مرة أخرى» |
| `mobile-app/test/nafath_gate_test.dart` (17) | the same decisions in Dart, plus that the badge never appears in `toJson` and the national ID never reaches the model |

## Walked through on a device

9 September 2026, `Small_Phone`, debug build, gate off. The prompt appears after
sign-in with the invitation wording; its CTA opens `/nafath`; the profile
carries the amber banner above the existing «توثيق الحساب» card; the «حسابي»
tab carries the red dot; and the composer shows the banner on step 1 with the
form still usable. «تخطٍّ الآن» silences the prompt and it returns on the next
run, which is what it promises.

Pressing «وثّق هويتك عبر النفاذ» surfaced a real defect: with the functions not
yet deployed, the callable answered `not-found` and both clients fell through to
«تعذر إكمال التوثيق. حاول مرة أخرى» — telling somebody to retry a function that
does not exist. `not-found` now maps to `not_configured` in both, which is the
honest sentence and the one the screen shows today.

**Not walked through:** the gate-ON path. Turning `requiredForPublishers` on in
production would refuse every publisher on the platform, so it is covered by
`properties.test.js` and by unit tests on both copy functions, and by nothing
clicked.

## Outstanding

1. **`TODO.md` task 71 — send `requests/nafath-onboarding.md` to REGA.** Still
   the long pole. This work removes the engineering from the critical path; it
   does not remove the approval.
2. **The real claim names, scopes, issuer and endpoints.** Guesses, confined to
   `mapClaims` and the config document.
3. **`TODO.md` task 75 — advertisers who already published.** REGA's call. The
   gate is create-only, so the default is grandfathered.
