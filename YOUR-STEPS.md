# YOUR-STEPS — what only you can do

Everything else in Phase 0 is written and tested. These are the steps that need
your card, your passwords, or your hands on a machine. They are in order:
each one unblocks the next.

**Paste the output of every command back to me.** Most of them print something
I need to configure the next thing, and several print something that tells us
whether it actually worked.

---

## 1 · Order the two servers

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

## 2 · Change the web box root password

`130.94.59.228` still has the password that was shared in chat. It has been
readable by everyone in that conversation for months.

```bash
ssh root@130.94.59.228
passwd
```

Nothing depends on this step, which is exactly why it gets skipped. Do it first.

---

## 3 · WireGuard keys — on each box, never on your laptop

The three boxes talk over a private network. Each generates **its own** private
key and never sends it anywhere; a key that has been on two machines is a key
you cannot reason about.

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

## 4 · Run the two provisioning scripts

Only after `ping 10.8.0.2` works. Clone the repo on each box, then **as root**:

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

## 5 · Secrets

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

## 6 · DNS for `files.mokawlon.com`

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

## 7 · Run the restore drill and read the number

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

## 8 · Rotate credentials

All five have been exposed or shared:

- **Firebase service account** — new key into **both** `/opt/mokawlon/service-account.json`
  and the Vercel environment copy. This key bypasses `firestore.rules` entirely.
- **OTP pepper**
- **WhatsApp / Appsender**
- **The demo account code**
- **Mapbox** — add a URL restriction

---

## 9 · A Telegram bot for alerts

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

Do this **before** step 7, not after. Every alarm in this stack — a failed
backup, a stalled worker, a full disk — ends at this script, so an alerter
nobody has fired is a hypothesis in the same way an untested backup is.

---

## 10 · One decision, not a task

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
