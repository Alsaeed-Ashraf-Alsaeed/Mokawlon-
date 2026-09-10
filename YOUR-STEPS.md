# YOUR-STEPS — what only you can do

## Read this first: almost none of it is now

An earlier version of this file listed ten steps as though they were all
urgent. They are not, and presenting them that way was wrong.

**Development happens in Docker on your laptop.** That is where the entire
schema was built — 22 migrations, 730 tests — and where a full pgBackRest
backup was taken and restored to a named instant against a MinIO container.
The ETL is being written the same way. None of it needs a server.

Servers exist for one reason: **the product is live.** A Play Store app and a
website are serving real people right now. A laptop cannot do that — it sleeps,
it has no fixed address, it sits behind your router — and المادة الثامنة/١١
wants an invoice from a hosting company, which a laptop cannot produce.

So the split is:

| when | what |
|---|---|
| **Now** | steps 1–3 below. One is a decision about customer data already in git; two are free and overdue |
| **In a few weeks**, when the API needs somewhere to soak | steps 3 onward |
| **Never, if we choose** | the second and third boxes — see "How little you can get away with" |

Ordering servers today means paying for idle machines for six weeks while I
write code that runs on your laptop. Don't.

---

# NOW — three things

## 1 · Decide about customer data that is in the git history

**This one has a deadline in the sense that it gets harder every day, and it
is the only item here that is genuinely a decision rather than a chore.**

On 10 September a profiler I wrote read production Firestore and I committed
its OUTPUT. It was pushed to `origin/backend-migration`. In it:

- **32 distinct real Saudi mobile numbers**
- **8 national ID / iqama numbers** from `verificationRequests.documentNumber`
- names, and storage paths built from phone numbers

A later commit removed the file. **That does not remove it from git.** Anyone
who can clone the repository can still read it with one command, and every
clone taken since already contains it — there are at least six on this machine
alone, one per agent session. A second commit put one real customer's phone
number into a test fixture; same situation, much smaller.

The repository is **private**. That is mitigation, not absolution.

**Your options, and what each actually achieves:**

| | what it does | what it does not do |
|---|---|---|
| Leave it | nothing | — |
| `git filter-repo` + force-push | removes it from the branch | does not reach clones anyone already took |
| Also ask GitHub Support to purge unreachable objects | removes it from their servers | still does not reach existing clones |

**The last column is the part that matters for the decision.** No technical
step recalls a copy somebody already has. So the real question is whether to
treat those 32 numbers and 8 identity numbers as disclosed — which, with a
REGA file open and PDPL in the background, may be a question for whoever
advises you rather than for me.

I have not rewritten anything, and will not without you saying so: it is a
destructive operation on a branch three sessions are working from, and it is
not a call I should make on your behalf.

What is already fixed: the profiler now records shapes rather than values, the
export refuses to read the collections holding secrets, `out/` is
gitignored deny-by-default, and `SECURITY.md` has the rule that would have
prevented it. None of that touches the blob.

### A separate, older thing — now fixed, with one question left

Independent of the above and predating this migration, the repository's own
test fixtures used real customers' phone numbers. Seven were found by asking
whether each number appears in the production export — membership, not shape,
because a fixture written from a real number looks real by being real.

All seven are now invented numbers, including three that took some care:

- one was a live URL in four audit scripts, so it now points at the business's
  own contractor page rather than a customer's;
- one, `9663802027466`, is a real Italian subscriber's number with `966`
  prefixed instead of `39` — the exact mangling the comment beside it
  documents — and is now an invented equivalent that fails the same way;
- one was the canonical example in nine files including `functions/index.js`
  and three `webapp/spec/*.md`.

The activity footprint is worth seeing, because it answers what "is this a
test account" actually means. Two of the seven look like this:

    the canonical example      users only — no device, no notification, nothing created
    the audit-script target    users, one registered device, two notifications

The first is an account made once and never used. The second has a handset.
Neither created anything.

**What is left for you:** two numbers remain in the repository and both are
almost certainly yours — a support number in the site footer and support pages
since January 2024, and one in moderator tooling across 55 files. One of them
has 38 properties, 21 sponsored adverts and 8 verification requests in
production, which is the footprint of the business account. **If they are
yours, say so once and I will write it into `SECURITY.md`**, so the next
person running this query does not have to ask again. If either is not yours,
it should be changed like the other seven.

## 2 · Rotate the Firebase service-account key

This is the genuinely urgent one and it has nothing to do with the migration.
That key **bypasses `firestore.rules` completely** — it is not a user, it is the
database owner — and it has been sitting in a chat log.

Firebase console → Project settings → Service accounts → Generate new private
key. Then replace it in **both** places, because there are two and forgetting
the second is the usual mistake:

- `/opt/mokawlon/service-account.json` on the server
- the Vercel environment variable

Then delete the old key in the console. Not disable — delete.

## 3 · Change the web box root password

`130.94.59.228`. The password was shared in chat during setup.

```bash
ssh root@130.94.59.228
passwd
```

Deployment uses a key, so this breaks nothing. It takes a minute and it is the
kind of thing that stays undone for a year.

---

# LATER — when the API needs somewhere to live

Everything below is written and waiting. Do not start it until I say the API is
ready to soak somewhere — realistically several weeks.

> ### Before you run any of it: steps 4 and 5 have never been executed
>
> Some of what follows is proven and some has only been read by a syntax
> checker, and you cannot tell which by looking. So:
>
> | | |
> |---|---|
> | **Step 4 · WireGuard** | never run. Two machines cannot be simulated on one usefully |
> | **Step 5 · the two provisioning scripts** | `bash -n` only. This is the first time they meet apt and systemd |
> | Step 7 · Caddy config | validated by Caddy itself |
> | Step 8 · the restore drill | run end to end against real pgBackRest and MinIO, both when it should pass and when it should fail |
> | Step 10 · the alert path | both failure paths run; a real delivery never made |
>
> **A provisioning script failing partway through is an ordinary outcome, not
> something you did wrong.** If it dies on line 40 of a fresh Ubuntu box, that
> is the script meeting reality for the first time. Paste the error and I will
> fix it. Do not work around it — a workaround produces a box nobody can
> rebuild, including us.
>
> This is the same table `infra/README.md` keeps for engineers. It belongs here
> too, because you are the one being asked to run the code and you are the one
> who cannot check the claim. (`mokawlon-40` pointed out that an earlier version
> of this file said "written and tested" on line 4 and then asked you to run
> three things that never had been.)

I am flagging what has lead time so nothing surprises us:

- **Nothing here has a long lead time except the SMS provider** (step 10), which
  needs sender-ID approval and takes days. That one is worth starting early.

## How little you can get away with

The plan specifies three boxes at about $42/month — web, database, storage —
and that is the right shape: the database is not competing with Next.js for
memory, and backups live on a different machine from the thing they protect.

But at your size — roughly 3,000 accounts and 5,000 documents — one upgraded
box would genuinely work:

| | cost | |
|---|---|---|
| Three boxes as planned | ~$42/mo | proper separation; what I would do at 50,000 users |
| **Existing box upgraded to 2C/4G, everything on it** | **~$15/mo** | works fine at this size |
| Existing box unchanged (1C/2G) | $7.71/mo | too small — Postgres and Next will fight over 2 GB |

The one corner not worth cutting is **where the backups live**. A backup on the
same disk as the database is not a backup; it is a copy that dies with it. That
does not need a whole box, though — it can be any object storage anywhere,
including one you already pay for.

We decide this when we know the real data size, not now.

---

## 3 · Order the servers

**LightNode, Riyadh region, Ubuntu 24.04, 2 vCPU / 4 GB.** Two of them.

Before ordering, size the store box's disk:

```bash
gsutil du -sh gs://mokawlon-2c4da.appspot.com
```

Give the store box **three times** that number. The db box can take the default.

> **Keep both invoices.** They are the document المادة الثامنة/١١ asks for —
> «نسخة من شركة استضافة الموقع». Not the domain, not the DNS: the invoice
> naming the company and the city.

Send me: the two public IPs.

---

## 4 · WireGuard keys — on each box, never on your laptop

The three boxes talk over a private network. Each generates **its own** private
key and never sends it anywhere; a key that has been on two machines is a key
you cannot reason about.

*This step has never been tested — two peers cannot be simulated on one host in
any way that proves anything. Expect to iterate with me on it.*

On **each** of the three boxes:

```bash
apt update && apt install -y wireguard
umask 077
wg genkey | tee /etc/wireguard/private.key | wg pubkey | tee /etc/wireguard/public.key
```

Send me: the three **public** keys, and say which box each came from. Public
keys are safe to paste. Private keys are not — if you paste one by accident,
say so and regenerate it, don't hope.

I will send you back three `wg0.conf` files. Then on each box:

```bash
systemctl enable --now wg-quick@wg0
wg show                 # a handshake within a few seconds, or the keys are crossed
ping -c1 10.8.0.2       # from web; should answer
```

---

## 5 · Run the two provisioning scripts

Only after `ping 10.8.0.2` works, and only once we have decided how many boxes there are. Clone the repo on each box, then **as root**:

```bash
# on the db box
./infra/scripts/provision-db.sh

# on the store box
./infra/scripts/provision-store.sh
```

Each installs its packages, closes the firewall to everything but SSH and
WireGuard, hardens SSH, and prints a short list of what it deliberately did
**not** do. Paste that list back.

These two scripts have been syntax-checked and never executed — they are apt
and systemd on a real machine, and this is the first time they meet one. If a
step fails, paste the error; do not work around it. A workaround here becomes a
box nobody can rebuild.

---

## 6 · Secrets

Put these into `sops` (I will set up the file; you supply the values):

| | where it comes from |
|---|---|
| `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` | you choose; long and random |
| pgBackRest S3 key + secret | a MinIO service account, created after step 4 |
| **pgBackRest cipher passphrase** | you choose — **see the warning** |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | step 9 |

> ⚠️ **The cipher passphrase encrypts every backup.** Lose it and the archive is
> unrecoverable — not difficult, *impossible*. It has to survive losing your
> laptop and both servers on the same day. Write it on paper and put it
> somewhere real, in addition to `sops`.

---

## 7 · DNS for `files.mokawlon.com`

An `A` record at the **store box's** public IP, at Name.com.

**Do this before starting Caddy on the store box.** Caddy asks Let's Encrypt for
a certificate the moment it starts; if the DNS record isn't live the challenge
fails, and Let's Encrypt rate-limits that name for an hour.

```bash
dig +short files.mokawlon.com      # must return the store box IP first
systemctl enable --now caddy
curl -I https://files.mokawlon.com/health.txt
```

Do **not** touch the `mokawlon.com` apex record. That is the live site.

---

## 8 · Run the restore drill and read the number

This is the gate. Nothing touches real customer data until it has run once on
the real box.

```bash
/usr/local/bin/restore-drill.sh
cat /opt/mokawlon/OPS.md
```

It restores a backup into a second cluster, checks the data landed on the
instant it asked for, and writes the wall-clock time. Send me that line.

If it takes more than an hour, the plan says the migration stops until we know
why. On a laptop-sized database it takes a second; the real number is the one
that counts, and it is also the number you will want at 3am one day.

---

## 9 · Rotate the remaining credentials

All five have been exposed or shared:

- **Firebase service account** — new key into **both** `/opt/mokawlon/service-account.json`
  and the Vercel environment copy. This key bypasses `firestore.rules` entirely.
- **OTP pepper**
- **WhatsApp / Appsender**
- **The demo account code**
- **Mapbox** — add a URL restriction

---

## 10 · A Telegram bot for alerts

Message `@BotFather`, `/newbot`, keep the token. Then message your new bot once
and open `https://api.telegram.org/bot<TOKEN>/getUpdates` to find your chat id.

```bash
# on each box
mkdir -p /etc/mokawlon
printf 'TELEGRAM_BOT_TOKEN=…\nTELEGRAM_CHAT_ID=…\n' > /etc/mokawlon/alert.env
chmod 600 /etc/mokawlon/alert.env
/usr/local/bin/alert "hello from $(hostname)"
```

Two things must both be true: **it arrives on your phone**, and the command
prints no `TELEGRAM DELIVERY FAILED` line. A wrong token used to look identical
to a delivered message; it now says so, but only the phone proves the chat id
is right.

Do this **before** the restore drill, not after. Every alarm in this stack — a failed
backup, a stalled worker, a full disk — ends at this script, so an alerter
nobody has fired is a hypothesis in the same way an untested backup is.

---

## 11 · One decision, worth starting NOW

**Which Saudi SMS provider.** OTP now goes out over WhatsApp through Appsender,
with SMS as the fallback for people who don't use WhatsApp. Firebase's SMS
channel is being removed, so something has to replace it.

Candidates are Unifonic and Msegat. Both are Saudi, both need a business
account and sender-ID registration, and **neither publishes pricing** — you
have to ask. Worth starting now because sender-ID approval takes days, and it
blocks Phase D, not Phase 0.

---

## What happens on my side

While you work through these I am building `packages/etl` — the code that reads
every Firestore collection and loads it into Postgres, with the verifiers that
refuse to let a load complete if a single row went missing. That needs no
server, so the two tracks run in parallel.

Phase 0 is the gate before the ETL is pointed at **production** data. It is not
a gate on writing it.
