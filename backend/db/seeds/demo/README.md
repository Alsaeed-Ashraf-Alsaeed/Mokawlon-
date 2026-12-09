# The demo seed — about fifty of everything, on the shared test server only

The owner, 12 November 2026: «seed a lot of actual makes sense data to the production server … the images should be actual homes and
properties and contractors … so I test the app on prod with actual data», «seed about 50 of everything», «do whatever for the seeded
data». "The prod server" is the shared test server in Riyadh (`backend/staging`), whose data is erased when the app ships. **Never run
this against anything else.**

## What it makes

About 114 accounts, every one tagged `accounts.legacy_serial = 'demo-seed:v1'`:

- 50 contractors: trading names, 2–3 trades, service areas, a profile, 2–4 portfolio projects with real work photos, a letter avatar
- 50 property ads: 44 live (villas, apartments, land, floors, shops, offices, a warehouse, a chalet), wanted ads, and 4 taken through a
  confirmed deal and **rated** by the person who took them
- 80 projects: 50 open on the board with 0–5 quotes each, 6 in progress, 24 done and **rated both ways** with criteria and replies
- 50 goods listings: materials for sale, machines to rent, a few wanted
- for each **guest** named with `--guest=<account id>` (up to five accounts somebody really signs into on the box, since no seeded
  account can be): a chat with one seeded publisher and an open **proposal** on a live ad of theirs, to answer, and a chat with
  another publisher and a **confirmed** deal on their ad, not yet rated. That is what the deal banner shows, and what the chat's
  deal strip asks. The guest's own account row is only read; `down` removes the chats, the deals and whatever the guest did with
  them (answers, ratings, the push jobs those queued) and leaves the guest as it was.

**The full guest pack, `--full`** (owner, 14 Nov 2026: «seed all types of data to these three users so I can test the app all
cases», «each user published at least three or four properties»). On top of the above, each guest gets:

- **its own** ads and projects, tagged `legacy_date_text = 'demo-seed:v1'` (no reader shows it, the app cannot write it), so `down`
  finds them: 4 published properties, 1 waiting for review, 1 refused with its reason; 1 published goods listing and 1 waiting;
  for a **customer** guest only, 5 projects — open with 3 quotes, in progress (hired), done (the contractor has rated the guest;
  the guest's rating is still to write), waiting for review, refused. A contractor's account holds no project request (0457; the
  owner, 15 Nov 2026: «yes remove them and add a constraint for this»), so a contractor guest gets none;
- **what seeded people do to it**, through the product's own doors (`backend/core`, as each of them in turn), so every notice is
  the door's own text: the quotes, the hire chat, the rating; chats and saves on the guest's ads; a goods deal to answer
  («هل أخذت هذه السلعة؟»); and for a **contractor** guest: an invitation to quote, a quote pending, one accepted (with a chat),
  one refused, one done and rated, and its profile saved;
- what the guest saved: 2 properties, 1 listing, 1 project, 1 contractor.

**The guests-only mode, `--only`** (owner, 14 Nov 2026: «all the data should be related to the three accounts only … any other data
remove it and seed a lot of data related to these three accounts only like a lot of properties, goods and projects»; asked, «20 / 12
/ 10 each»). **No seeded account is made.** Each guest (at least two) owns 20 properties and 12 goods listings, and each
**customer** guest 10 projects (a contractor guest none: 0457), the last two of each waiting for review and refused, tagged like the
full pack's. Everything else is between the guests: quotes on the customer guests' projects from the contractor guests, two hires
under way and two finished on each (one rated both ways, one the customer still has to rate), four deals on each guest's sale ads
(two taken and rated, one to answer, one to rate), chats about the ads, a goods deal to answer, saves, and for each contractor
guest an invitation to a customer guest's project: the first contractor on it is hired there, any other's quote waits. The doors' part tells the guests in
their inbox (those notices are tagged in `legacy_date_text`); no push is sent, and every meter the doors moved is put back, so the
seed spends none of the real people's allowance. `down` removes it like the rest. `--only` and `--full` do not mix.

**A pack of its own, `--tag=demo-seed:<name>`** (pathwalk, 9 Dec 2026; the owner: «make projects or seed to the db make a lot and
test all the cases», for the tester accounts, while the owner's own `--only` pack of 14 Nov stays). Every run removes its tag's rows
first, and only those, so a second pack under another tag sits beside the default one (`demo-seed:v1`) instead of replacing it;
`down --tag=demo-seed:<name>` removes that pack alone. The name is lower-case letters, digits and dashes; anything else is refused
before a row is read. An account seeded by any pack is refused as a guest. **Name the tag on every run of that pack, `up` and
`down` alike**: a run with no `--tag` is the default pack's, and its first step removes the default pack.

**Licences:** every published ad's numbers are the REGA mock's families (`backend/api/src/rega-provider.ts`): ad licence
`70000000XX` and FAL `80000000XX`, XX 10–99, valid for a year. Never a number a real licence may carry.

**No push is sent**: the outbox rows the run queued are deleted before it commits, so the notices are in the inbox and nobody's
phone rings dozens of times. The guest's own meters (its saves, its decisions) stay the guest's, as for any action of theirs.

Every phone number is generated at run time as `+9669` and eight digits — no sign-in accepts one (`norm_phone()` takes 966 only before
a 5), so nobody can sign into a seeded account and no code is ever sent to anybody. No name is a real person's on purpose; no face is in
any picture (avatars are a letter on a colour). The photos are openly licensed (CC0, public domain, CC BY, CC BY-SA), listed with their
authors in `CREDITS.md`; the files are not in the repository.

It writes **no notification**, and the product's own triggers keep every counter (ratings, quote counts, jobs done).

## Run it (phone's lane: the box)

1. **The photos first** (once): upload every file of the prepared folder (gen4 hands over its path and a checksum list) to the store's
   `public` bucket under `images/`, keeping each file name: `public/images/t2_demo-…webp`, content type `image/webp`, cache
   `public, max-age=3600`. Then check one anonymously: `curl -sI https://files.130-94-59-228.sslip.io/public/images/t2_demo-avatar-0-0.webp`
   answers 200.
2. **The rows**, from `backend/db`, over the same owner connection the deploy uses for migrations (`deploy-staging.sh` step 4):

   ```bash
   DATABASE_URL="postgres://mokawlon_owner:$OWNER_PW@$DB_HOSTPORT/mokawlon" \
   STORE_PUBLIC_BASE=https://files.130-94-59-228.sslip.io \
   node seeds/demo/seed.mjs up --dry-run      # writes nothing, prints the counts
   # then the same without --dry-run
   ```

   It prints what it made, as the product's own views count it. A second `up` replaces the first, with fresh dates (ads and projects
   are dated over the last weeks and expire in 60–90 days).

   To hand the test accounts their deals, add `--guest=<id>,<id>` (and `--full` for the whole pack above) (each an `accounts.id` read on the box; a seeded, deleted or
   unknown account is refused and nothing is written). `dealsToAnswer` and `dealsToRate` in the printout count what was handed.

## Remove it

```bash
DATABASE_URL="postgres://mokawlon_owner:…" node seeds/demo/seed.mjs down
```

One transaction: every tagged account and everything that hangs off it, including what a tester later attached to a seeded row. The
photos stay in the store until deleted by name (`t2_demo-*`); the go-live wipe removes both.

## How it is checked

`test/seed-demo.test.mjs` (in `npm test`) runs it against the test database: a dry run writes nothing; a run makes about fifty of each
as the product's views count them and writes no notification; every (type, offer) pair is the catalogue's own, every published ad has
its licence and its three photos, every spec comes back unchanged through the product's own filter, no phone can sign in, no text
holds a phone-shaped number; a second run replaces the first; `down` leaves every table exactly as it found it. For guests: the
banner's own read (`myDealTasks`) and the chat's deal strip (`threadDeal`), as the guest through the app role, show one deal to
answer and one to rate; the product's answer and rating doors take both; every refusal writes nothing; and after `down` the
guest's row and every table's count are what they were.
