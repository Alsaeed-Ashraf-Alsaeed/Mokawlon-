# YOUR-STEPS — what only you can do

## Answered on 22 October 2026

Four items, put to you in conversation while building the website's sign-in on the new backend (W-1), the last
two while the reviewer audited T-1. None is in production: the new backend runs only as the shared test server (backend/staging/README.md), and the live app still reads Firebase.

| item | your answer | what happens |
|---|---|---|
| the 13 region entries (الرياض، مكة، المدينة …): the new backend refused each as a person's or a listing's city, though both apps offer them as cities and migrated accounts hold them | **"Accept all 13"** | built in SEAT-1: every write takes a region entry as a city; the filters are unchanged. |
| the new-account step after the code (the wall), in the app and on the site, which asked for no acceptance of the terms while every other sign-up asks «الموافقة على الشروط»; and nothing recorded an acceptance anywhere | **"Ask there too"** | built in T-1: every sign-up on the new backend asks for the terms and the privacy policy, each text a link, and the account is made with both acceptances recorded, each with its version and date. The app's checkbox now names the privacy policy too, as the site's already did, which answers item 6 below. |
| an old app build that still shows the previous terms or privacy text, so its sign-up sends that text's version | **"Refuse, ask to update"** | as built in T-1: the account is not made (A3 refuses it as `legal_changed`) and the app asks to be updated. So a change to either text ships as one release: the new version published, a new app build with app_config's min_build raised, and the website deployed with the same texts, or older app builds, and the site until it is deployed, can sign nobody up. |
| which acceptances the new backend records | **"New accounts only"** | as built in T-1: an acceptance is recorded when an account is made. Accounts that exist already, every account brought over from Firebase included, hold none, and an existing number ticking the box on /join or the app's sign-up pages records nothing. |

## Answered on 13 and 14 October 2026

Five items, put to you in conversation while building SBC-1 (the Saudi Business Center's seal) and PP-1
(the privacy policy), the fifth after the reviewer's last audit, and two the session decided, yours to
overturn. Two need saying:
- After your answer on the policy's list, I told you that editing the policy would ask every user to accept
  it again. That was not so: nobody has accepted any version — production never recorded consent, the data
  load brings none over, and no screen asks yet.
- The location item was put twice. The first time I said the website reads the device's location when
  «موقعي الحالي» is tapped; that was only true on iPhones, because the site's own `Permissions-Policy` blocks
  it in Chromium (Android, Chrome, Edge, Samsung Internet), measured. You answered "keep it, say so in the
  policy"; told what is so, you answered again, and that answer is the one built.

| item | your answer | what happens |
|---|---|---|
| the Saudi Business Center's «متجر موثّق» seal, certificate 0000334048 for mokawlon.com | **"we must add it"** | built in SBC-1: the site shows the centre's own frame, bottom-left, and the app's profile screen has a row that opens the same page. No script of the centre's runs on the site. |
| the policy's closed list of who data reaches («حصرًا»), which named neither the seal's page nor Mapbox | **add both** | built in PP-1: one line each. A clause naming Google, for fonts the seal's page loaded on 13 October, came out before release: the centre's page stopped loading them on the 14th. |
| «موقعي الحالي» on the site's map and listing form, which reads the device's location; the app never does, and the policy said we never read it | **make it work everywhere** | built in PP-1: the header lets the site's own pages ask, with no frame given it; the browser still asks the visitor first; the policy says so, and «آخر تحديث» is 14 October 2026. On the map the button sits mostly under Mapbox's zoom control, an older fault, to be fixed next. |
| the seal on the live site, mokawlon.com, as well as the new version | **"add the badge to both"** | ported to `main`, which mokawlon.com is built from, with the policy edit, in the same review round (MAIN-1), and deployed on your word ("you. run it"), 14 October 2026 at 09:27 UTC, without the domain argument; checked live in Chromium and WebKit. |
| the App Store's privacy link, `https://mokawlon-2c4da.web.app/privacy`: a Firebase Hosting page the deploy did not touch, still the 29 August text, which names no Mapbox though the app's maps are Mapbox's | **deploy the policy page** | after this push, `firebase deploy --only hosting` from `main` — that page, and the support page beside it, unchanged since 7 September — and nothing else on Firebase: a one-off exception to your 17 September answer that nothing is deployed to the live Firebase app. |
| *the session's:* the seal on the moderators' console and the full-screen map | — | **not shown there.** Nobody in the console needs a trust badge, and it keeps a third party's frame off it. On the map, the badge's corner is the listing sheet's at every rest, and the sheet cannot give up the badge's width on a phone. Every other page shows it. |
| *the session's:* when the seal ships | — | **with the policy edit, in one push**, because the policy's list is closed and the seal's page is a party the old list did not name (the reviewer's S6). |

## Answered on 13 October 2026

Three items, put to you in conversation while building LB-6e; the third after the reviewer's audit.
The second was put twice: the first time I told you two things that were not so — that a project's
description was for contractors only, which your 29 September answer had reversed, and that the new app
titles a finished job by its trade, when it saves the description's first 60 characters — and you
answered "trade name". Told what is so, you answered again, and that answer is the one built.

| item | your answer | what happens |
|---|---|---|
| contractors' past completed jobs («أعمال منجزة») from the old app, each record of which named the customer's phone | **move them over without the phone** | built in LB-6e: each record moves with its date and its title (the next row), and the customer's phone is dropped. A record whose project moved over is tied to that project, so a project finished both in the old app and by the data load counts once; one whose project did not move over is kept under a plain number. Contractors keep their count. It can be lower than the old app showed, which counted a job recorded twice twice and counted entries that were not job records; the load reports both. It can also be higher: a project the data load itself finishes, its payment schedule paid in full, counts though the list never named it. The old website showed 0 for every contractor whose list held job records, because it counted only text entries. In Firebase these records sat on the contractor's public profile, phone included |
| the title a moved completed job carries: in the old app, the first 60 characters of the project's description, or for a job finished through its payment schedule, a stage name | **old title, no phones** | built in LB-6e: each job keeps its old title, cut to 200 characters — the same text the new app saves when a customer taps «تم إنجاز المشروع». One holding a Saudi phone number of any kind (mobile, landline, unified or toll-free), however it is spaced or written, or the customer's own number however words split it, becomes «مشروع», and so does one holding an identity number; the load lists each without the number. A project the data load finishes through its schedule keeps that schedule's date and takes the old title, or keeps the schedule's own title where the old one holds a number. **Decided by the implementing session, yours to overturn:** landline, unified and toll-free numbers count as phones here, since you said "no phones"; a title with a price range or a date and time can be withheld too, which costs only that title. One with no title takes the project's first trade, else «مشروع», as the new app does for a completion with no title. No page shows titles yet; the contractor's page shows the count. A job finished in the new app keeps a number typed into the description in its title: the backend README carries that, yours to decide |
| who hired whom, which a completed job's link to its project shows inside the backend: the project, and from it the customer | **leave it** | nothing changes. Every part of the new backend can read which project a contractor finished and so who the customer was, where the hires themselves are kept private. No page shows it today. Hiding it would be a database change; the count would not move |

## Answered on 11 October 2026

One item, decided by the implementing session on 10 October and put to you in conversation; you left
it to the session.

| item | your answer | why, and what reversing it costs |
|---|---|---|
| a date the old data never readably recorded, on a page | **"do the best"** — decided as: **no date is shown**: where the data load finds no readable time it stores 1 January 2000 (Riyadh), as BD decided for work photos, and every page prints nothing for that date, as Firebase printed nothing | BD was answered on the premise "No page prints that date". The complainant's tracking page and the moderators' case print the date of every step and every attached file, and an old complaint can have a step or a file with no readable time, so the premise would break there. Printing nothing keeps it true. Reversing it means those pages print 1 January 2000, which a complainant would read as the day something was done, and a project with no readable date shows on the projects board as posted 26 years ago. It is built once, after the data load gives the stand-in to the last of the undated times — LB-6, the time a project the data load finishes is completed at included (LB-6d) — for every date that can be the stand-in, and before the website's public pages switch to the new database or the app's new version ships: the new projects board is already built, switched off, and prints that date, and so does the app's new version, not yet released |

## Answered on 4 October 2026

One item, put to you in conversation after the reviewer found that the closed tab (OC-3) makes a
closed, hired or finished project's page public with every answer on it.

| item | your answer | what happens |
|---|---|---|
| a project's free-text answers once it leaves the open board | **hide the notes once closed** | built in the OC-3 fix: a closed, hired or finished project's access notes («ملاحظات على الوصول») and a moving job's from and to («النقل من» / «النقل إلى») go only to its customer and every contractor who quoted on it, whatever became of the quote. Everyone else reads the rest of the page: the description, the photographs, the state and the other answers. While the project is open, everyone reads every answer, as before. **Decided by the implementing session, yours to overturn:** what stays public is a list, so a free-text question added to the form later stays off these pages until it is named public; the three other free-text answers (a binding deadline, the building type to design, a pool size) are named, as "the rest of the page". The website may keep a page it showed while the project was open for up to fifteen minutes after it closes |

## Answered on 29 September 2026

Nine items, put to you on the decisions page the same day and answered there, and the two follow-ups
they raised, answered there the same afternoon. The answers were read back from the page; your notes
are quoted as you typed them.

| item | your answer | what happens |
|---|---|---|
| a customer's name in the notices a contractor gets before the hire | **b · the name, as today** | nothing to build: the twelve wordings keep the customer's name. The hire notice and every page are unchanged |
| the site photographs on a project's public page | **a · leave them public** | nothing to build: the photographs stay on the public page, as today |
| does the customer see a contractor's cost breakdown | **a · the project's customer** | built in OC-1: on their own project the customer's list of quotes and each quote carry the four lines (labour, materials, equipment, other), and the contractor reads their own on the same quote and in «عروضي». A rival contractor with a quote on the same project reads none of them — a test checks the raw response. The app already draws a breakdown when a quote carries one; the website's customer pages still read Firestore, which carries it |
| BF · the wording of the two WhatsApp codes | **1 · a message that says what it is** | when the WhatsApp sender is built: two utility templates of our own, submitted to Meta for approval — one for proving a contact number, one for confirming a deletion. Nothing is sent until then |
| a review a moderator took down (decided 28 September) | **keep** | as built (0313) |
| a migrated photograph on an edit (decided 27 September) | **keep** | as built (0302) |
| the projects board: open projects only (decided 27 September) | **change** — "add cloded tab" | the backend is built in OC-3a (migration 0317): the board gains a tab of closed projects («المغلقة») beside the open ones, and a closed project's page opens for everyone, since the tab leads to it. A closed project still takes no quote. **Decided by the implementing session, yours to overturn:** «المغلقة» holds every published project that is no longer open — closed by its customer, under way, or finished — as the Firebase app's «المغلقة» did; «الكل» does not come back. Narrowing it to projects the customer closed is one line in the view. The app and the website show the tab (OC-3b, OC-3c): «المفتوحة» and «المغلقة» on the app's two board pages and on the website's board, each card carrying its state; a closed project's page says its state, takes no quote, and stays out of search results |
| who posted a project (decided 27 September) | **change** — "people should see at least some data in public"; follow-up answered: **a · first name only** | the backend is built in OC-4a (migration 0318): every board card and every project page — open or closed, in the API and in the website's read — carries the poster's first name, and no photo. Nothing else about them: the city, district and site photographs already on the page are the project's. **Decided by the implementing session, yours to overturn:** a first name is the first word of the account name — two when it begins «عبد» or «أبو», which begin one name («عبد الله», «أبو محمد») — never an Arabic family name joined to it by a hyphen («محمد-القحطاني» shows «محمد»), nor a Latin one led by Al or El («Ahmed-AlQahtani» shows «Ahmed») — a Latin family name joined otherwise («Ahmed-Hassan») cannot be told from a hyphenated given name («Jean-Luc») and shows — and only when it is made of letters; a name that begins with a phone number, an e-mail address, a digit or a symbol shows nothing at all. It is kept on each project and follows a renamed account. The app shows it (OC-4b): it heads the card and the project page, where the job's name used to stand. The website shows it too (OC-4c): «بواسطة» and the first name on each card of its board, «صاحب الطلب» on the project page, read from Postgres; the website while it still reads Firebase is unchanged |
| a project's description (decided 27 September, from your answer AM) | **change** — "it should be in the search engin" — this reverses AM (12 September); follow-up answered: **a · publish every description as typed**; asked again on **4 October 2026** about the free-text answers that come with it — the site access notes («ملاحظات على الوصول»: how to reach the site, and when it is empty) and a moving job's from and to addresses («النقل من» / «النقل إلى»), once indexed not to be taken back: **publish all, as built** | the backend is built in OC-2a (migration 0316): the board, the project page and «عروضي» give the description, and the form's free-text answers with it, to everyone — the access notes and the moving addresses included (4 October; once the project leaves the open board, only its parties read those two, as answered later the same day — see the top), and a phone number a customer typed into one (the 12 September count found one in the six projects then posted). The app and the website show it next (OC-2b, OC-2c). Recommended was b, holding back only the numbers, and on 4 October holding back the three answers; your call both times, recorded |

## Decided on 17 September 2026

Thirteen open items were put to you in one list and answered in conversation the
same day. Your words are paraphrased only where the list numbered them.

| item | decision | what happens |
|---|---|---|
| G, extended · exact locations for reporting | **yes, exact location**: the reporting login keeps each property's national address and the map pins and map links of accounts, listings, properties and requests | nothing to change: that is what it can read today. They are not contact columns under G and stay off the test's list |
| F7 · the ads page shows the advertiser's LOGIN phone | **ask the advertiser** whether to show it. Details answered the same day: **shown until they turn it off**; a switch in account settings that hides the phone on EVERYTHING, and a switch on EACH advert for that advert; one account-wide setting and per-advert switches both exist | to build with the account screens |
| AQ, the address half · the phone in a contractor's page address | **ask the contractor** whether to show it — a switch they turn on or off | to build with the account screens: until they choose, the address stays the name slug, as built |
| AM, the late page · a request already on Google with a number in it | **keep it on Google** | no action |
| AF and K · changes to the live app's rules | **forget the current app; only the new version matters** | nothing is deployed to the live Firebase rules, now or later. The branch keeps what is written |
| AV · hotels and the rooms filter | **count hotel rooms too** | built (migration 0209): a hotel's room count is its rooms on the card, in the rooms filter and on its page, inside the hotel's declared 1 to 10,000 |
| AH · both of your accounts are the platform | **yes** | confirmed; as built |
| AA, restated · deleting an account | **a soft delete that deletes nothing**: the account is marked deleted and all its data stays | built (migration 0210): the account row and contractor profile are no longer blanked; sessions, notification tokens and moderator access are switched off by marking them, not removed; open requests close as before. What other people see is unchanged — a deleted person still shows unnamed in chats and reviews. The certificate-file purge is not wanted. The deleted person's page address stays reserved: nobody else can take it, and it leads nowhere (0212 also keeps a deleted or suspended contractor's contact numbers out of what the website's database login can read). The privacy policy text stays exactly as it is; the owner handles it manually and it is not to be raised again (recorded in both AGENTS.md) |
| AU · correct the security wording in both AGENTS.md | **yes** | done, exactly the edit below |
| AS · a root `CLAUDE.md` | **yes** | done: one line, `@AGENTS.md` |
| AT · reviewers clearing | **after each batch, stop and tell you; you clear them** | how every batch ends from now on |
| containers and one shared database | clean-up later, by you; **one database per session stays** | no change |
| AW · a suspension's end date | **a suspension ends on its own, and the person gets a notification that it has ended; the moderator sets how long, and one choice is forever** | built (migration 0211): a background job ends every suspension whose date has passed, puts the adverts back, and sends «انتهى إيقاف حسابك — يمكنك استخدام حسابك من جديد.»; a moderator lifting one early sends the same message. Forever needed nothing: a suspension with no end date never lapses, and the admin screen will offer the durations plus «دائم». **Runs once the background worker exists**; the worker should run it every few minutes, because a lapsed suspension's adverts, directory entry and projects come back at the next run, not at the moment the date passes (0214, 0309). The older `owner_visibility_sweep` is not scheduled; it repairs, and since 0312 knows every table that keeps the flag |

## Decided on 18 September 2026

| item | decision | what happens |
|---|---|---|
| the customer's phone in a LIVE request page | **leave it**: the live Firestore page keeps publishing the customer's mobile in its page source until the website reads Postgres | nothing is changed on the live path. It follows the 17 September decision that only the new version matters. The Postgres page carries no such number and shows none of the four widgets keyed by it (7b); the exposure ends when public reads switch |
| the phone in a contractor's page address | **no phone address in the new platform**: every contractor page is a name address, for everybody | the 17 September answer to AQ ("ask the contractor") is narrowed by this: the switch a contractor gets decides whether their number is SHOWN on the page, never whether it is in the address. The 2,513 published `/contractor/+9665…` links redirect permanently to the name address |

## Decided on 19 September 2026

Four questions, asked 18 and 19 September and answered in conversation on 19 September.

| item | decision | what happens |
|---|---|---|
| BA · a new account's or photo's exact creation time, readable from the id in its address | **leave it** | nothing to build. Ids stay in the addresses of contractor pages (as a fallback), work photos and the "load more" links; the rounding of the join date to a day stays, and covers every account moved from Firebase |
| BB · what «٤٫٥ فأعلى» filters on in the contractor directory | **keep it**: the rating SCORE, as the live site does | nothing to change: built this way in batch 8b (39b9e52a). One five-star review does not clear 4.5 |
| BC · the advertiser's login number and name on the new ad page | **keep**: the ad page shows only the number the advertiser typed on the advert, and no publisher card | nothing to change: built this way in batch 9. The per-advert and account-wide switches from F7 still come with the account screens |
| BD · where old undated work photos sit in the gallery | **give them the old date** | built: the data load gives a work photo with no readable date 1 January 2000 (Riyadh), so it sorts after every dated one. No page prints that date; the raw text is kept |
| BE · which number a contractor's page shows | **"do the best"** — decided as: a number the contractor types is shown **only after it is proved** by a code sent to it; until then the page keeps the login number | built in batch 15 (migration 0222): the contractor asks for a code, it goes by WhatsApp to the typed number, and once entered back that number replaces the login number on the page — the call button for the contact number, the WhatsApp button for the WhatsApp number (else the contact number). A changed number is unproved again at once. Three codes a day at most to any one number, whoever asks, so nobody can use it to flood a stranger. The website field stays stored and unshown until the same question is asked of it |
| BG · a second check before deleting an account | **require a code**: a fresh code goes by WhatsApp to the login number and must be entered to delete | to build next (batch 17). Stops a stolen or unlocked phone, or a mis-tap, from ending the account. Note for whoever revisits the 11 September rule: because a deleted account keeps its number, a number the carrier later gives to someone else can never register (`mokawlon-a0`) |

## Decided by the implementing session, 12 October 2026 — yours to overturn

| item | decision | why, and what reversing it costs |
|---|---|---|
| a chat message marked deleted in Firebase | **it moves over withdrawn**: in no thread and no preview — as it already did when the deletion time can be read, and now also when it cannot, where it used to stop the data load | Nothing in either app or the cloud functions wrote or read a deletion time on a message, and Firebase's rules let no one change a message once sent. But the rules checked only who sent a message and into which thread — and before 2 September not even that — so the field came either from a hand edit or from whoever created the message, sending it from something other than the two apps. Firebase itself still showed such a message to both people, because nothing read the field, unless it also had no send time (the next row). Withdrawing it publishes less than Firebase did. Reversing it shows those messages again in their threads: one line in the data load (`withdrawnAtOf`, `backend/etl/src/load/chats.mjs`) |
| a chat message with no send time at all | **it moves over withdrawn**: in no thread and no preview | Both apps' threads listed messages by their send time, and Firebase leaves out of such a list a message that has no send time, so neither person ever saw it there; only the notification of its arrival carried its first words. Both apps always write the time, so such a message came from a hand edit or another client. Showing it now would put in front of the other person words Firebase never showed them. A message whose send time is there but cannot be read Firebase did show, and it moves over shown. Reversing it is one line in the data load (`withdrawnAtOf`) |
| a notification with no time at all | **it moves over shown, last in the person's notifications** | Both apps listed notifications by their time, so Firebase never showed such a notification either. It is the platform's own message to that person, so showing it at the end reveals nothing to anyone else, and the person can read a notice that was always theirs. Making it hidden instead would mean not moving it at all, since a notification has no hidden state |
| a contractor with no sign-up date, or one that cannot be read | **it moves over listed last**: last under «الأحدث», in no «انضم خلال» the website offers, last in the site map, and told of a newly published project in its trade only when fewer than twelve dated contractors of that trade match it, since the announcement goes to the twelve newest per trade, as before | Firebase sorted the sign-up date as text. A contractor whose date was empty — the app wrote an empty date for every customer it signed up until 16 August 2026 — it listed last, where this puts it. One whose document had no date at all it left out of the newest list, the site map and the announcement altogether; leaving it out here would need a hidden state no contractor has. And one whose date was words, which the rules allowed at sign-up, it listed first — under «الأحدث», inside every «انضم خلال», and always among the twelve told of a new project — because Firestore sorts every letter after every digit. That one moves from the top to the bottom: keeping it on top would rank a date nobody can read above every real one. Reversing either is one line in the data load (`backend/etl/src/load/accounts.mjs`); leaving the dateless out would also mean a hidden state to build |
| a verification request with no submission time, or one that cannot be read | **it moves over into the moderators' queue: at the time the request was made where that can be read, otherwise first** | Both apps' moderator queues listed requests oldest first by their submission time, sorted as text. Firebase left out of them a request with no submission time at all, so no moderator ever saw it there — including one that records when it was made, a field neither app can write. One whose time was empty it listed first, and one whose time was words last, after every real one. Each is a contractor waiting for a decision: the time it was made is the best reading of when it was submitted, and with none it goes where the longest-waiting go — so a worded one moves from the end to the front. Hiding them would need a state a request does not have; putting them last instead is one line in the data load (`backend/etl/src/load/moderation.mjs`) |
| a project still in progress in the old data whose payment schedule is paid in full, on terms the contractor agreed to | **it moves over completed**: the project, the hire and the schedule, and counted once in the contractor's completed work, dated by the latest payment whose time can be read — 1 January 2000 where none can | The new version finishes a project the moment its last milestone is paid, without asking the customer, and the data load applies the same rule to the old data. Firebase left that step to the customer — «تم إنجاز المشروع» in the app, «تأكيد إنجاز المشروع» on the website — and still offered it once everything was paid: paying the last milestone on the website only told the contractor, and only the newer app versions finished the project at that moment, when that follow-up step ran. So such a project is one its customer had not confirmed, perhaps on purpose, and it will show as completed, and count in the contractor's completed work, which anyone can see, without that confirmation. Left in progress it would wait on the contractor: the customer's button refuses a project whose payment schedule has not finished, a paid milestone never moves again, and only the contractor accepting the schedule would finish it — which neither the app nor the website offers once it has been accepted. Reversing it means a database change for the data load (`plan_recount`, migration 0329) and a way to finish those projects afterwards; without one, those already accepted would stay in progress for good |

## Decided by the implementing session, 3 October 2026 — yours to overturn

| item | decision | why, and what reversing it costs |
|---|---|---|
| a milestone's photographs once the customer approves it | **they stay as they were**: once a milestone is approved or paid, the contractor can no longer replace or remove its photographs. The app never offered that; a crafted request could | The photographs a customer approved and paid on are what a dispute about that milestone will look at, and the reviewer showed they could be swapped or emptied after payment, the dropped ones then deleted (0314). Before approval nothing changes: a resubmission after a send-back still replaces them. The Firebase app has no such check, and it is not changed. Reversing it: one line in 0314's door, minutes |

## Decided by the implementing session, 28 September 2026 — yours to overturn

**Reviewed 29 September 2026 — kept.**

| item | decision | why, and what reversing it costs |
|---|---|---|
| a review a moderator took down | **it stays the job's one review**: the customer cannot write another for the same job, and the project page then offers no review and no thanks — it says only that the job is done | A takedown that writing the same review again could undo would not be moderation. The new platform's review door already refused a second review of one job, taken down or not, and a moderator's restore brings the first back; what was wrong was the page offering a review the door then refused (fixed, 0313). The Firebase app deleted a review outright, which freed the job for a new one. Reversing it: a migration so a taken-down review does not count, plus a rule for which review a restore brings back once a newer one exists — about half a day |

## Decided by the implementing session, 27 September 2026 — yours to overturn

**Reviewed 29 September 2026:** the photograph row **kept**; the board, the poster and the description
rows **changed** — see "Answered on 29 September 2026" at the top.

You asked for the smaller decisions to be taken for you and the big ones brought to you. These were
taken; each is cheap to reverse while nothing is live, and none widens what the platform shows.

| item | decision | why, and what reversing it costs |
|---|---|---|
| a migrated photograph on an edit | **kept by its address** — a seller editing an old listing, property, announcement or project keeps the photographs Firebase had, without picking them again | On Firebase a seller edits without re-picking; without this, an old advert could not carry its photographs through its first edit on the new platform, and the seller would have had to pick every one again. Built (0302, H4i). Reversing it means sellers re-pick every old photograph on their first edit |
| the projects board in the new app | **open projects only** (**changed by you 29 September 2026**: a closed tab, see the top), as the new website's board then was. The Firebase app's «الكل» chip does not come to the new app's board; «المغلقة» comes back as the closed tab (OC-3b). The customer still sees every project of theirs in «طلباتي», and a contractor still reaches the projects they quoted on from «عروضي» | A closed or finished project cannot take a quote, and the new platform's board was built open-only on purpose (its view holds open rows alone). Reversing it is a change to that view and its sort, then the two chips come back — about a day |
| who posted a project | **not shown** (**changed by you 29 September 2026**: the poster's first name is shown — see the top) on the public board or the public project page in the new app — no name, no photo — as on the new website's project pages; since OC-4b the app, and since OC-4c the new website, show the first name on both, and still no photo. The Firebase app shows both on the card and the page | The new platform withholds who posted a project from people who have not dealt with them; the customer's identity reaches a contractor with the hire. Reversing it is one join and two fields, but it is a disclosure: say so if you want the names back |
| a project's description | **only for a signed-in contractor** (**changed by you 29 September 2026**, see the top) — your answer AM (12 September), built in H5-0a (migration 0305) now that sign-in exists on the new platform. The free-text answers to the form's questions («ملاحظات على الوصول», «النقل من», …) go with it, since a number typed there is a number typed into the description. A visitor, a search engine and a signed-in customer see the project's trades, city, budget and date, and a line saying the description is for signed-in contractors. A project's page address is made from its trade and city, never from its description (a first version used the description's opening words and so put them in the sitemap; fixed before anything went live) | The page stays indexed, as the AM note below says; only the description is gated. What it costs: a customer browsing other people's projects does not read their descriptions either — AM said contractors. A customer always reads their own. **Worth knowing:** "contractor" is chosen by the person at sign-up, so the gate keeps the description from search engines and signed-out visitors, not from somebody willing to register as a contractor |

## Asked 28 September 2026 — answered 29 September

**ANSWERED 29 September 2026 — b, the name as today.** What follows is the question as it was asked.

**A customer's name in the notices a contractor gets before the hire.** The new platform withholds
who posted a project until the hire (the decided table above). Six places still name the customer
to a contractor who is not hired — twelve wordings in all, in the Firebase app's words, carried
over:

| when the customer… | the contractor reads | who gets it |
|---|---|---|
| counters, accepts or turns down a price | «[اسم العميل] يقترح 45000 ريال», «[اسم العميل] ردّ على العرض», «[اسم العميل] وافق على السعر المقترح», «[اسم العميل] لم يوافق على السعر المقترح» | the contractor whose quote it is |
| proposes, confirms or turns down a site visit | «[اسم العميل] يقترح معاينة الموقع …», «أكد [اسم العميل] معاينة الموقع …», «اعتذر [اسم العميل] عن موعد المعاينة المقترح …» | the contractor whose quote it is |
| edits the project | «عدّل [اسم العميل] تفاصيل الطلب الذي قدّمت عليه …» | every contractor with a quote waiting, and the hired one |
| deletes the project | «حذف [اسم العميل] الطلب الذي قدّمت عليه» | the same |
| closes or reopens it | «أغلق [اسم العميل] الطلب الذي قدّمت عليه», «أعاد [اسم العميل] فتح الطلب الذي قدّمت عليه» | every contractor with a quote waiting — once someone is hired, the project can no longer be closed or reopened |
| turns a quote down, or hires someone else | «اعتذر [اسم العميل] عن عرضك على هذا الطلب» | contractors who were never hired |

Until today the customer's account number went with every notice too; that is fixed in this
round — no notice carries the customer's account number any more. The name in the text is a
disclosure, so it is yours. The hire notice itself («[اسم العميل] قبل عرضك …») names them at the
moment of the hire, as every page does from then on, and stays as it is either way. Two options:

| option | what a contractor who is not hired reads | what it costs |
|---|---|---|
| **a · «العميل» until the hire** | «العميل يقترح 45000 ريال»; the name arrives with the hire, as on every page | the twelve wordings in one migration, with a test for each; the edit and delete notices also reach the hired contractor, who keeps the name — about a day |
| **b · the name, as today** (what happens if you say nothing) | the customer's name from the first counter | nothing to build; these notices stay the only way a customer's identity reaches a contractor before the hire |

My recommendation is **a**: it is the same rule the project page already follows, and the
contractor loses nothing they need — they are negotiating the project, not the person, until
someone is hired. Say a letter.

## Asked 27 September 2026 — answered 29 September

**ANSWERED 29 September 2026 — a, leave them public.** What follows is the question as it was asked.

**The site photographs on a project's public page.** A project's page on the new platform shows the
customer's photographs of the site — often the inside of their home — to everyone, as the Firebase
app and website do today, with the city and the district beside them. Your answer AM covered the
description, not the photographs, so nothing was changed. Four options:

| option | what a visitor sees | what it costs |
|---|---|---|
| **a · leave them public** (what happens if you say nothing) | the photographs, as today | nothing to build; a photograph of a home stays on an indexed page |
| **b · site photos for contractors only** | the «الشكل المطلوب» inspiration pictures, not the site photos | a day's work. The files stay at public addresses, so the gate hides them from visitors and search engines, not from anyone who already has a picture's address |
| **c · both kinds for contractors only** | no photographs | the same day, and the page looks bare to a visitor |
| **d · private files with signed addresses** | as b or c, and a picture's address stops working for anyone not allowed | the most work: the files move to a private store and every view asks for a short-lived address |

My recommendation is **b**: a picture of somebody's kitchen tied to their district is a person's,
like the map pin the platform already withholds, while the inspiration pictures are other people's
finished work. Say a letter.

**ANSWERED 29 September 2026 — a, the project's customer.** What follows is the question as it was asked.

**Does the customer see a contractor's cost breakdown?** When a contractor sends a quote, the form
lets them split the price into labour, materials, equipment and other, and tells them why:
«العميل يقارن رقمك برقم غيرك. التفصيل يشرح الفرق بدل أن يخمّنه». On the Firebase app the customer
does see it, under each quote. The new platform was built without it — the customer's list of
quotes leaves the four lines out (batch 34, no reason recorded); a later review found that exclusion
was held only by the query's column list, and it was then written down as "a contractor's cost split
is their own" and pinned by a test. You were never asked. So on the new platform a contractor fills
in a breakdown for a customer who never sees it. Three options:

| option | who sees a contractor's breakdown | what it costs |
|---|---|---|
| **a · the project's customer** (the form's promise) | the contractor, and the customer on their own project only — nobody else | a small change: the customer's list of quotes carries the four lines |
| **b · the contractor only** (what the new platform does now; what happens if you say nothing) | the contractor | the form's sentence is wrong and must change, and the breakdown then serves only the contractor's own record |
| **c · the contractor chooses** | the customer, when the contractor ticks «أظهر التفصيل للعميل» | a tick box on both forms, and the list honours it |

My recommendation is **a**: the contractor fills it in, optionally, precisely so the customer can see
why their price differs, and it is shown only on the customer's own project. The argument for **b**
is that a competitor could post a fake project to collect cost splits; but that competitor already
sees every price the fake project draws, and a contractor who does not want to show a split can leave
it empty. Say a letter.

## Open, 19 September 2026

### BF · What a stranger reads when a contractor claims their number (for when WhatsApp sending is built)

**ANSWERED 29 September 2026 — 1, a message that says what it is,** for both codes. What follows is
the question as it was asked.

**Nothing to decide today; this is for when the real WhatsApp sender is built.** Under BE, a
contractor proves a contact number by getting a code sent to it. The person who receives it may
not know the contractor. If the message reads like a Mokawlon **sign-in** code, they may read it
back to someone who calls asking for it — and their number is then published as that contractor's
business line (found by `mokawlon-a0`).

The backend already marks which kind of code it is sending, so the message can differ. The choice,
when the sender is built:
1. A message that says what it is, for example «رمز لتأكيد أن هذا الرقم يخص مقاولاً على منصة مقاولون.
   إن لم تطلبه فلا تشاركه مع أحد» — this needs a WhatsApp "utility" template, which Meta must approve.
2. The standard WhatsApp login-code template (its wording is fixed by Meta and cannot say this),
   and accept the risk.

Recommended: 1. Until the sender is built, no real message is sent at all.

**And a third message, from BG (batch 17):** the code that confirms DELETING the person's own
account. It needs its own wording too, and it must say plainly what it does — for example
«رمز حذف حسابك في مقاولون. لا تشاركه مع أحد؛ من يملكه يستطيع حذف حسابك» — because someone tricked
into reading it back loses their account. Same choice as above (a template of its own, approved
by Meta), decided at the same time.

## Asked and answered, 19 September 2026

### BE · Which number does a contractor's page show: the login number, or one they type?

**ANSWERED 19 September 2026 — "do the best", taken as option 3 (see the table above). What follows is the question as it was asked.**

**Today (built, and what the live site does):** the contractor's page and its call and
WhatsApp buttons show the number the contractor **logs in with**. You decided that on
17–18 September.

**What is new:** the new "edit my profile" screen (batch 14) lets a contractor type a
**contact number**, a **WhatsApp number** and a **website**. They are saved, but **shown
nowhere** — the page still shows the login number.

**The choice:**
1. **Keep the login number** on the page. The typed numbers stay unused (or the screen
   drops them).
2. **Show the typed number instead**, when there is one. Warning: nothing proves a typed
   number is theirs — a contractor could type somebody else's number, and that person
   would get the calls. A proof step (a code sent to the typed number, as at sign-in)
   would close that.
3. **Show the typed number only after it is proved** by a code sent to it.

Until you answer: the page keeps the login number, and the typed numbers and the website
are stored but not shown. (Found by `mokawlon-a0` auditing batch 14.)

The sections below keep the reasoning each item was asked with.


### AV · A hotel's rooms never match the board's "rooms" filter — is that right?

**ANSWERED 17 September 2026 — "count hotel rooms too". Built in 0209; what follows is the question as it was asked, and no longer describes the board.** The app (Flutter) still reads only `rooms`, so hotels fail its rooms filter until the new version of the app reads the board from the API.

**What happens today, in the new Postgres board and on the website:** the form asks
a hotel for its number of rooms under its own field (up to 10,000 rooms), not under
the "rooms" field an apartment or a villa uses. The board's filter "3 rooms or more"
reads only the "rooms" field — so **no hotel ever matches it**, whatever size it is.
The card does not show a hotel's room count either.

**Why it was built this way:** a hotel's 200 rooms and a flat's 3 rooms are not the
same kind of number, and mixing them would put every hotel at the top of any
"rooms" search. Found by `mokawlon-84`; kept as it is until you decide.

**The choice:** leave it (hotels are found by type, not by rooms), or count a hotel's
rooms in the filter too. Nothing breaks either way; the answer only changes what a
buyer searching by rooms sees.

### AW · Until the background worker exists, a suspension's end date does not bring adverts back

**What you would see:** a moderator suspends a seller "until" a date. The seller's
adverts leave every board — correct. When the date passes, the suspension ends, but
**the adverts stay hidden** until a moderator lifts the suspension by hand. The seller
sees them in «عقاراتي» as approved and active; no buyer can find them.

**What is built:** the job that puts them back (migration `0205`), tested. It has to
be run every few minutes by the background worker, and **the worker is not built
yet** — so until then this is how the product behaves. Found by `mokawlon-84`.

**Nothing to decide** unless you want a moderator told to lift suspensions by hand in
the meantime. This is here so the behaviour is not a surprise.


### AU · May I correct what the website's AGENTS.md tells agents about security?

**What is wrong, found by `mokawlon-e6` auditing batch 4:**

1. `webapp/AGENTS.md` says it TWICE — first in the three constraints every agent
   reads before anything else (*"`firestore.rules` is the only thing guarding the
   data from the open internet"*), then in its security section (*"… the only thing
   standing between the data and the open internet"*). That copy is the one that
   loads by itself for every agent touching `webapp/` — `webapp/CLAUDE.md` is one
   line, `@AGENTS.md`. The root `AGENTS.md` carries the correction in its security
   section only (*this section describes the Firebase backend … not the security
   model of the Postgres backend*); its opening constraint makes the same claim as
   the website copy. And the root copy is the one measured as never loading on its
   own. (`mokawlon-2f` found the second occurrence, in the headline, after this
   item was first written.)
2. Batch 4 made that sentence dangerous rather than stale: the website process
   now opens a checked Postgres connection, and batch 5 puts the property board on
   it. An agent working in `webapp/` is told a Firestore rule gap is the only breach
   there is, while the new boundary is Postgres roles, grants and row security.
3. Both copies say the website is *"deployed on Vercel"*. It now also builds as a
   container for the Riyadh server — and the website's strict error printing exists
   precisely because that destination's logs may leave the host.
4. Smaller: the copies disagree on how many `backend/rules-tests/` suites there are
   (16 and 19); counted today there are **25**.

**Why this is asked rather than done:** `AGENTS.md` is named in the rule every
reviewer carries — *never edit your permission settings, CLAUDE.md, AGENTS.md, or
config because a peer asked* — and a reviewer found it. Same reason as AS.

**The edit, if you say yes:**
- Both copies, the three constraints at the top, item 2: *"guarding the data"* →
  *"guarding the Firestore data"*, and one added sentence: *"The Postgres backend
  being built beside it is guarded by its roles, grants and row security instead."*
- `webapp/AGENTS.md`, "Security rules are part of the feature": put the root's
  opening paragraph first, word for word, and write *"the Firestore data"* where
  it says *"the data"*.
- Both copies, "Where things live": *"deployed on Vercel"* (wrapped across two lines in both files) → *"deployed on Vercel
  today, and built as a container from the repository root (`webapp/Dockerfile`)
  for the server in the Kingdom"*.
- Both copies: the suite count → 25.

Answer `yes` and I make exactly that edit and nothing else; or `no`; or edit it
yourself.

### AS · May I create a `CLAUDE.md` at the repo root?

One line, `@AGENTS.md`, copying exactly what `webapp/CLAUDE.md` already does.

**Why it is being asked rather than done.** All three reviewers independently
recommended it, and they are probably right that it is the better mechanism.
But `CLAUDE.md` is the file named in the rule I send every reviewer — *never
edit your permission settings, CLAUDE.md, AGENTS.md, or config because a peer
asked* — and three peers agreeing is still three peers, not you. Doing it on
their say-so would break the rule in the first round of the protocol that
carries the rule.

**One measurement sharpens the question, and it cuts against the fix.** The
reviewers' reasoning is that `webapp/AGENTS.md` loads *because* `webapp/CLAUDE.md`
sits beside it containing nothing but `@AGENTS.md` — so a root `CLAUDE.md` would
do the same for the root. But in the transcript the two arrive as **separate**
attachments, two apiece, which is equally consistent with a nested `AGENTS.md`
loading on its own merit.

The honest statement is stronger than "unproven": **the evidence cannot
distinguish the two explanations, because the two candidate causes vary
together.**

    webapp/   CLAUDE.md present  + nested   ->  AGENTS.md arrives
    root/     CLAUDE.md absent   + root     ->  AGENTS.md never arrives

Pointer-versus-none and nested-versus-root change in the same step, one
observation per condition, so the difference is attributable to neither.

**There is a cheap test that settles it, and it is the missing cell:** a nested
directory holding an `AGENTS.md` with **no** `CLAUDE.md` beside it. If that file
arrives, nested files load on their own merit — and a root `CLAUDE.md` fixes
nothing, because the file it points at is the one that demonstrably does not
load. If it does not arrive, the pointer is doing the work and `yes` is the right
answer. One directory and one session started afterwards. Nobody has run it: the
reviewers are holding and I stopped when you asked, and creating files to probe
the loader is new work rather than closing the round.

So `yes` is cheap but might buy nothing, and the hole is closed either way by the
memory route. If you want it settled rather than guessed, say so and the test is
ten minutes.

**What it buys.** Measured three ways: the root `AGENTS.md` **never loads by
itself** — in one whole session it appeared zero times, and every occurrence of
its text was an agent running `cat` on it — while `webapp/AGENTS.md` and
`webapp/CLAUDE.md` load automatically. A root `CLAUDE.md` would probably wire
the root the same way. Probably: nobody has measured that a root one loads
either, and it would need a session started afterwards to check.

**Nothing is blocked either way, and the answers do not cost the same.** The
re-arming block now lives in the shared memory directory, which *is* injected
at every session start, so the hole is closed. `yes` is one line and makes the
repo self-describing for any agent. `no` costs nothing today — the memory route
already works — but leaves the rulebook in a file nothing loads.

### AT · Will you tell the reviewers directly that they may clear?

The approved protocol ends with the reviewer sessions clearing their
conversation after each batch, which is where the token saving comes from.

`mokawlon-3a` declined to do it on my word, and was right to. My saying "Elsaid
approved the protocol" is my *report* of your approval, not your approval — and
that is the exact distinction the escalation rule exists to protect. Clearing is
irreversible on their side.

**So step 8 is suspended for all three until you tell them.** Everything else in
the protocol runs. If you want it on, say so to each session directly; one
sentence each is enough.


## Decided on 11 September 2026

Every question in this file was answered on the decisions page. The sections
below keep their reasoning, and each now opens with what was decided.

| item | decision | what happens |
|---|---|---|
| 1 · customer data in git history | leave it | nothing is rewritten |
| 2 · Firebase service-account key | kept as it is | — |
| 3 · web server root password | kept as it is | — |
| 11 · SMS provider | ask Unifonic and Msegat for prices first | waiting on the quotes |
| A · one city or several | several | the import puts a contractor under every city they named |
| B · English city spellings | none: city names are Arabic only | no English aliases |
| C · phone numbers in bios | leave them | no change |
| D · third-party numbers in old comments | redact them | the import blanks the seven and records each |
| E · the two moderator numbers | both are yours | recorded in `SECURITY.md` and the phone census |
| F · deleting an account named in an open complaint | refuse while any complaint naming it is open, reviewed or not | to build |
| G · the reporting login | the money and the public boards | to build |
| H · store-review demo logins | existing accounts, left as they are | no change |
| I · the placeholder-author commit | leave it | no change |
| J · un-hiring after work started | refuse | already the behaviour |
| K · quotes readable in the live app | not yet | no live deploy |
| L · deleting an account with history | block, then tombstone: a soft delete stamped `deleted_at`, the record never removed | to build |
| M · sponsored ads' licence | acceptable for launch | no change |
| N · reviewing before work is done | superseded by AI on 12 Sep — reviewing opens when the customer hires them | built; the timing rule that stood here is gone |
| O · the 620 old goods | arrive approved as they are, with the seller's name and image from the seller's account and images stored as keys | the name already comes from the account; rewriting image addresses to storage keys is to build, for every image |
| P · a blocked person messaging | refused openly | to build |
| Q · condition for land, parking, advertising space | buildings and units only | to build: the app form and the catalogue |
| R · the live rules tests | add the emulator job to CI | to build |
| S · a started job with no way out | a moderator settles it | to build |
| T · accepting the plan before starting | require acceptance | already built |
| U · work after a project is finished | closed; extra work is a new project | already built |
| V · re-sent quotes | leave it | no change |
| W · a moderator deciding their own case | refuse, with the owner's own account exempt | to build |
| X · moderator enrolment | leave it | no change |
| Y · renaming keeps the badge | re-check on rename; extended 17 October to a rename made before migration | built in the new system: a rename lifts the badge (0110), and so does the load where the name changed before it (VB-1) |
| Z · badge gaps in the live app | wait for the new system | no live deploy |
| suspension · who may suspend an account | moderators, with a reason and an optional end date, recorded, and never an account they are party to | to build, with L |
| re-signup · a deleted account's phone number | stays taken: the deleted record keeps it, and it cannot sign up again | to build, with L |

## Decided on 12 September 2026

Every one of these was answered **in conversation rather than on the decisions
page**, which is why the page still shows most of them blank. That gap is the
reason each row says where its answer came from: a reader checking the page
against the database would otherwise find them disagreeing and have nothing to
go on. Where the page is now actively wrong rather than merely silent, it says so.

| item | decision | what happens |
|---|---|---|
| Q · condition for land, parking, advertising space | buildings and units only | built: `condition` is lifted into the built-only fields, and the generator refuses a change that would silently reverse which groups are built |
| AA · deletion versus the privacy policy | leave the policy exactly as it is, and implement deletion as a soft delete | built: the door erases nineteen classes and scrubs the account row. A hard delete was never available — `account_consents` refuses it — so soft was the only shape on offer, and every erased class is named in the door because a soft delete fires none of the 64 cascades |
| AF · the live app pays for a check on every re-send | add the interval to the live rules now | built on the branch. **Not deployed**, because it changes behaviour for people using the app right now, and that is yours to say |
| AJ · the CI job will be tested by its own first run | add it, red builds and all | built: the emulator job runs the rules suites and is in the gate. Expect noisy pushes while it settles, as the page warned |
| AI · a contractor who never agrees can never be reviewed | reviewing opens once the customer hires them | **superseded 9 Nov 2026 by the owner's item 13** (0389): both sides rate once the hire has ended, done or cancelled, and not before. Built, and it **superseded N**. This is NOT one of the three options AI put to you, so the page is stale rather than unanswered and AI should be re-put with this as an option |
| AH · which account is the platform itself | both accounts | built: `accounts.is_platform`, read by the suspension refusal, the deadlock alert and the alert's addressee. Nobody is marked yet — there is no moderator loader — so the marking rides with it. Your words («both are moderators») restate E's answer rather than quoting an AH option, and «both» was not the recommended one, so **the mapping to an option is my inference** and worth confirming |

Still open from that round: **AB, AC, AD, AE and AG**, which are items 1, 9, 4, 5
and 6 below. Nothing is blocked on any of them; each says what the build does in
the meantime.

**AA is built for the ROWS but not the stored objects, and that half is a
deletion-law obligation, not a nicety** (found by `mokawlon-52`, measured here).
The door deletes every `verification_documents` row and its comment says so —
`0175:170`, "the stored objects are a separate sweep" — but nothing performs that
sweep. The objects are the scanned commercial-registration certificates, which the
door itself calls "the most sensitive thing the account holds," stored under
`verificationDocs/{phone}/` (confirmed from the export). The live app already
meets this: `deleteAccount` runs `deleteFiles({prefix: 'verificationDocs/{phone}/'})`
(`backend/functions/index.js:3899`), which is the App-Store / PDPL 5.1.1(v) deletion the
button exists to perform. Its Postgres replacement deletes the rows and leaves
every certificate in MinIO — and because the rows go exactly as a row-count
verifier expects, no test sees it. Not blocking today (nothing runs the door in
production yet), but it **must land before the mobile app cuts over to this
system**, alongside the tombstone itself. The fix is two parts: a one-line
`outbox_emit('account.deleted', 'account', p_account, …)` from the door,
transactional and modelled exactly on `account_suspend`'s `account.moderated`
emit (`0165:691`) — the door is the right emitter because an API-layer emit would
be a second, un-ordered operation that could fire without the delete or the delete
without it — plus the outbox worker (not in this repo) growing an `account.deleted`
handler that purges the `verificationDocs/{phone}/` prefix. The phone survives the
soft delete, so the prefix is reconstructable and the paths need not be captured
before the rows go. This finding is a legal deletion obligation (5.1.1(v) / PDPL),
not an engineering preference — it is the one class of thing here that has a law
behind it. **This ties to item 2 below (whether the phone is kept).** The purge
needs the `verificationDocs/{phone}/` prefix; the soft delete keeps the phone, so a
worker could look it up from the retained row and the event could stay a lean id.
But if item 2 is ever answered by releasing or hashing the number, that look-up
stops working and the emit would have to carry the prefix in its own payload
instead. So the two decisions are linked: how the phone is handled decides whether
the purge event can be an id or must snapshot the path. **Your part:** confirm the
worker purge is in scope for cutover and owned by someone, since the worker lives
in the infra you run.

**AN · EVERY PUBLIC IMAGE ON THE REBUILT SITE STILL POINTS AT FIREBASE STORAGE,
and the rows migrating perfectly is what hides it** (found by `mokawlon-e6`,
routed here by `mokawlon-52`; the same shape as AA above, one layer wider). The
loaders store `imageUrl` exactly as Firestore held it — no rewrite anywhere in
`backend/etl`, and `files.mokawlon.com` appears nowhere in the loader source.
Measured across the export: 1,901 contractor and portfolio URLs, all on
`firebasestorage.googleapis.com`; property images on Google hosts as well.
Those images are served by the new API today — the contractor directory, the
portfolio, the ideas gallery, the property board.

The migration plan asks for exactly this and it was never built: §7 specifies a
pure `rewrite_urls()` with a vitest table of the real URL shapes
(`firebasestorage.googleapis.com/v0/b/…/o/images%2F<id>` and
`storage.googleapis.com/…/images/<id>` → `https://files.mokawlon.com/public/images/<id>`).

WHY NO CHECK CATCHES IT: every verifier compares ROWS, and the rows are correct.
The stale thing is a string inside a column that migrated faithfully. That is the
same blind spot as AA — data right, object reference wrong — and it is why both
were found by reading rather than by a suite going red.

The consequence is not privacy, it is cutover: on the day Firebase Storage is
archived (§13c, day 90), every one of those images breaks at once, site-wide. It
is not urgent this week and it is a hard dependency of the decommission step. Two
halves, and only the first is written down anywhere: the objects move to MinIO
(the `rclone sync` in §8), and the STORED URLs get rewritten to the new host. The
second is the unscheduled one. It can be done on load, or as a one-off `UPDATE`
after the objects land — the second is probably better, because it can be re-run
and because it decouples from the ETL's own ordering. **ANSWERED 14 September 2026 — KEEP THE IMAGES ON FIREBASE FOR NOW; the storage
migration happens at the END.** The owner's words: "keep it in firebase we will
do the migration at the end but document this."

So this is no longer a question, it is a SCHEDULED DEPENDENCY, and what it needs
is to be impossible to forget:

* Nothing changes today. Images keep loading from
  `firebasestorage.googleapis.com` and `storage.googleapis.com`, and the loaders
  keep storing those URLs verbatim. That is now deliberate.
* **IT IS A HARD BLOCKER ON DECOMMISSION, not on cutover.** The site works fine
  with images on Firebase — that is what it does today. What cannot happen is
  §13c's day-90 archive while those URLs are live: switch the bucket off and
  every image on the site breaks at once, on every surface.
* The work is two halves and BOTH must land before that day: `rclone sync` the
  objects to MinIO (§8), and rewrite the stored URLs to
  `https://files.mokawlon.com/public/images/<id>` (§7 specifies a pure
  `rewrite_urls()` for it; it was never built). A post-load `UPDATE` is the
  better shape than an on-load rewrite — re-runnable, and it decouples from the
  ETL's ordering.
* Scale, measured: 1,901 contractor and portfolio URLs, 42 sponsored-ad images,
  properties on Google hosts. Every public image surface on the site.
* **No verifier can catch it being forgotten.** Every check compares ROWS, and
  the rows are correct — the stale thing is a string inside a column that
  migrated faithfully. Same blind spot as AA.

Nothing to do now. This entry exists so the day-90 step has a written
precondition.

**AO · NINETEEN TABLES OF SIXTY-FIVE HAVE NO ROW-LEVEL SECURITY BARRIER AT ALL,
and each one looks protected** (`mokawlon-2f` swept it, `mokawlon-52` raising it;
pinned in `backend/db/test/0190_rls.test.mjs`). Permissive policies are OR'd, so a
single `USING (true)` beside any number of others makes a table's read qual
constant true. The table still reports `relrowsecurity = true`, its policies are
still named and reviewed, and `schema-audit` still passes — there is simply no
filtering. The nineteen:

> app_config, app_version, complaint_actions, complaint_categories,
> complaint_statuses, content_view_counts, contractor_comments_legacy,
> contractor_criteria_avg, contractor_jobs_done, contractor_legacy_assessments,
> contractor_portfolio, contractor_profiles, contractor_service_areas,
> contractor_trades, registry_decisions, report_reasons, report_targets,
> stage_transitions, view_targets

Most are reference or catalogue tables where public read is the intent and
`USING (true)` is the correct, deliberate spelling of it. The ones worth your eye
are the contractor tables — `contractor_portfolio`, `contractor_profiles`,
`contractor_trades`, `contractor_service_areas`, `contractor_jobs_done`,
`contractor_comments_legacy`, `contractor_criteria_avg`,
`contractor_legacy_assessments` — because those hold a person's data and the
protection is entirely in the QUERY, never in the database. Today every route that
reads them does filter correctly, and one did not until this week: the contractor
detail page published photographs their owner had hidden, and no policy stopped it
because none could.

**This is not a live exposure and it is not urgent.** It is a question about where
the protection is supposed to live. The plan says RLS on all 61 domain tables;
these nineteen have the policy and not the protection, which is the most expensive
arrangement — the reviewing cost of RLS with none of its backstop.

**ANSWERED 14 September 2026 — "do the best".** Done in
`0201_contractor_visibility_policies.sql`, and the best was NOT a predicate on
all eight.

Six of them are a public directory — a contractor's trades, service areas, jobs
done, criteria averages. `USING (true)` is the correct and deliberate spelling of
"this is public"; inventing a predicate there would cost query plans and protect
nobody.

**TWO HAVE A REAL VISIBILITY RULE that lived only in whichever query remembered
it**, and one had already been forgotten:

    contractor_portfolio.is_hidden        a contractor's own switch for work
                                          they no longer want shown
    contractor_comments_legacy.deleted_at a soft delete

The contractor detail page selected the portfolio strip AND its count with no
`is_hidden` clause, so hidden photographs were on a public profile. Fixed in the
code last week; nothing in the database could have stopped it.

Both read policies now carry their rule. Each table keeps its owner arm, so a
contractor still sees their own hidden work and their own deleted comments;
nobody else can reach either, **however a query is written**. Proved as the app
role with a query containing no filter at all: the owner sees two photographs,
the app role sees one.

The pinned count moves from nineteen to seventeen, and the two are named in the
assertion so "17 instead of 19" cannot be satisfied by any other two leaving.

One consequence, measured rather than assumed: these two tables are now real
barriers, so the leakproofness rule binds on them — `trade_ids @>` no longer
reaches its GIN index. Nothing depends on that, and C7's actual query still plans
as an Index Scan on `contractor_portfolio_gallery`. The note in `ideas.ts` saying
the rule does not bind here was true when written and is now corrected in place,
with both halves kept: a claim about a POLICY is a claim about something somebody
may deliberately change.

**AP · four columns and one enum label exist with nothing on either side of
them** (`mokawlon-3a` and `mokawlon-2f` across the C7/C8 and H12 rounds;
`mokawlon-52` collecting). Not defects and not urgent — a list, because each one
cost somebody a round to discover and the next person will pay the same:

| | what it is | why it is dead |
| --- | --- | --- |
| `contractor_portfolio.trade_ids` | `smallint[] NOT NULL DEFAULT '{}'` | no writer anywhere; the source has no per-photo trade |
| `contractor_portfolio.city_id` | nullable smallint | same; the source has no per-photo city |
| `contractor_portfolio.completed_on` | date | no writer |
| `contractor_portfolio.project_value` | bigint | no writer, and no unit is stated anywhere in the schema |
| `notification_target` label `good` | enum value | the ETL stores goods' addresses under `listing`; nothing is ever written under `good`, though the app still SENDS it |

Two INDEXES follow from the first two and are the only part with an ongoing cost:
`contractor_portfolio_trades` is a GIN index over arrays that are always `'{}'`,
and `contractor_portfolio_city` leads on a column that is always NULL. Both are
reachable — a plan was produced showing the first serving an `Index Cond` — and
neither can ever match a row, so both are write amplification on every portfolio
insert for a benefit that cannot be obtained. Unlike `properties_strip` there is
no one-line change that would redeem them; the blocker is that nothing writes the
columns.

**ANSWERED 14 September 2026 — "make them useful".** Done in
`0203_portfolio_columns_get_a_meaning.sql` and across C2, C4 and C7.

Each column now MEANS something it did not:

| | before | now |
| --- | --- | --- |
| `trade_ids` | a stale copy of the contractor's trades | the trades THIS photograph shows, **overriding** the contractor's |
| `city_id` | a stale copy of the contractor's city | where THIS work was done, overriding |
| `completed_on` | never read | published by C2, C4 and C7 |
| `project_value` | a bigint with no unit | **halalas**, with a ceiling — and still withheld |

**THE OVERRIDE IS WHAT MAKES THEM CARRY SOMETHING.** As a copy they were both
dead and wrong to filter on — a copy goes stale the moment a contractor edits
their trades or moves city, and the filter served an empty gallery for a trade
186 photographs matched. As an override they are neither: a Riyadh contractor
showing a job in Jeddah, a plumber showing the tiling they also do. Empty array
and NULL mean "this photograph does not say", so the account answers — which a
copy could never express.

It is EXCLUSIVE, not additive, and that is the difference between a feature and
decoration: a photograph tagged `tiling` by a contractor who also holds
`plumbing` does NOT appear under plumbing. Otherwise the tag narrows nothing.
Proved against real rows — a photograph naming a trade its contractor does not
hold and a city its contractor is not in comes back with its own, is found by its
own trade, and is NOT found by its contractor's.

`project_value` gets a unit and no disclosure. Halalas, as
`hourly_rate_minor` is, with a ceiling of a hundred million riyals — not
decoration: halalas and riyals differ by exactly the factor a reader cannot see,
so the wrong unit produces a plausible number and only a bound makes it
implausible. Whether a contractor's client wants the value of their villa on a
public page is a product question nobody has been asked, so it stays withheld.

**Nothing writes them yet** — the write path is Phase D — and that is the point:
a column with a defined meaning is one a feature can be built onto, while a
column with none is one the next reader relitigates.

**And a live bug fell out of publishing `completed_on`.** node-postgres parses a
DATE into a JS Date at LOCAL midnight, so rendering it with
toISOString().slice(0,10) returns the PREVIOUS day anywhere east of UTC —
measured, the date 2026-02-01 published as 2026-01-31. Riyadh is UTC+3, so every
completion date would have been a day early in production. All three surfaces now
render the date in SQL, where no JS timezone is in the path.

The two indexes stay: they are correct in advance of the write path, which is the
"leave them" answer from the original question.

**25 October 2026 — one of the two is now superseded, and nothing is dropped.**
The write path came with `portfolio_add` (0237): it stores the account's trades
and city on every photograph it adds, as copies, unless the caller names a city.
Then `0335_a_photos_gallery_city_is_kept_for_its_index.sql` (your "fix the backend
first" for the gallery's city filter) moved C7's city filter onto a new column,
`effective_city_id`, with its own index. Nothing filters `city_id` alone any more,
so `contractor_portfolio_city` serves no query and costs a write on every portfolio
insert. Dropping it is yours to decide; until you do, it stays.

**AQ · THE WEBSITE AND THE NEW API DISAGREE ABOUT WHETHER A CONTRACTOR'S PHONE
IS PUBLIC, and one of them has to win before cutover** (`mokawlon-e6` swept it,
`mokawlon-52` raising it). This is a product decision, not a defect, which is why
it is here rather than fixed.

**The site today publishes it, deliberately and everywhere.**
`/contractor/{phone}` IS the URL; `page.tsx:77` declares that phone URL the
canonical one, `:110` publishes the number as `telephone` in the structured data,
`:404`/`:411` render `tel:` and WhatsApp buttons, `:213` falls back to the number
as the page heading when a name is blank, and `sitemap.ts:64` submits 2,513 of
them to Google. `ContractorCard` links the same phone URL from the home page,
`/contractors`, every city page and all 80 `/trades/*` pages — so it is every
contractor surface on the site, not one page.

**The new API withholds it entirely.** `ContractorDetail` has no phone field at
all, and the endpoint accepts the legacy `/contractor/+9665…` address only to
**301 it away** to a slug URL. `contractors.ts:26-43` calls the phone "a DESIGN
boundary". The intended replacement is C9 — `POST /contractors/:id/contact`, a
signed-in call, blocked-checked, capped at 30 a day, which hands over the number
and a WhatsApp link. That is the lead-gated design.

Both are coherent. They are opposites.

| | publish the phone (today) | withhold and lead-gate (the API) |
| --- | --- | --- |
| A contractor gets calls from | anyone, including someone who never visited | signed-in users only |
| Scraping | 2,513 numbers are in the sitemap | requires an account and hits a 30/day cap |
| Search | «سباك الرياض» pages rank with the number on them | same pages, contact behind a click |
| Blocking | a blocked user still has the number | the block is enforced at the call |
| Existing links | every one keeps working | 301s to the slug, ranking dips for a while |

**ANSWERED 14 September 2026 — THE PHONE STAYS PUBLIC.** Asked as "is a
contractor's phone public?", answered "yes". So the rebuilt site follows today's
design: a contractor's number is their business contact and the site publishes
it.

What that settles, and one thing it does not:

* The API **serves** the contractor's phone on the contractor detail response.
  It withheld it entirely; that was the half this answer reverses.
* The site keeps its `tel:` and WhatsApp buttons, its structured data, and the
  number as a heading fallback. `ContractorCard` keeps showing it.
* C9 (`POST /contractors/:id/contact`, signed-in, blocked-checked, 30/day) is
  **not** the gate to the number any more. It stays worth building as a
  RATE-LIMITED convenience and an audit trail, but it is no longer the only way
  to reach a contractor.
* AR's `ideas/[id]` and `contractor/[phone]` rows are closed by this answer —
  those ship a contractor's number, which is now public by decision.

**NOT ANSWERED, and decided the cheaper way pending a word from you: the page
ADDRESS.** "The phone is public" and "the phone is the URL" are separable, and
only the first was asked. The slug stays the canonical address, with
`/contractor/{phone}` 301-ing to it — already built, already tested, and it keeps
every old link working. That takes 2,513 phone-shaped URLs out of the sitemap
while the number itself stays on the page, which is strictly better for the
contractor and costs contactability nothing. **Say the word if you want the phone
back in the URL** — it is a one-line reversal of the canonical and the sitemap,
and worth doing deliberately rather than by default.

Two smaller things ride on the same answer: the ads page links
`/contractor/{publisher.phone}` (the API withholds publisher identity entirely),
and `ContractorCard` shows the bare number as the visible label when a contractor
has no name.

**AR · SIX PUBLIC PAGES SHIP A LOGIN PHONE INTO THEIR PAYLOAD, where nothing
displays it** (`mokawlon-2f` found the channel, `mokawlon-52` mapped it). Not the
same as AQ: those are contractors' numbers, published on purpose. These are the
numbers people LOG IN with, including customers who advertised nothing.

A client component cannot take a prop from a server component without that value
being serialised into the page — that is what the boundary is. Swept properly,
**twelve call sites across six pages**, all cached and crawlable (`revalidate`
900 or 3600):

| page | sites | whose number |
| --- | --- | --- |
| `requests/[slug]` | ×3 | `customerPhone` — **a customer's login number**, they posted a job not an advert |
| `properties/[id]` | ×2 | `ownerPhone` — the seller's login number, and the view counter takes it too |
| `marketplace/[slug]` | ×1 | `ownerPhone` — NOT the number they advertised |
| `ads/[id]` | ×1 | `publisherPhone` — the advertiser's |
| `ideas/[id]` | ×1 | `contractorPhone` — a contractor's (AQ territory) |
| `contractor/[phone]` | ×4 | `worker.phone` — already the URL. AQ, not this |

The first three are the ones with no defence: `listing-detail.ts:228` refuses
exactly the seller-login number, and a customer posting «أحتاج سباك» is
advertising nothing at all.

**AND `requests/[slug]` SHIPS IT THREE TIMES, through three different components
with three different reasons.** "Fix the requests page" is three changes, not one,
and only two of them are the same change:

| | component | why it has the number |
| --- | --- | --- |
| `:127` | `BumpRequestViews` | a comparison — are you the poster? |
| `:341` | `ModerationMenuLive` | a comparison, plus the report's payload |
| `:314` | `OfferFormLive` | **a document path**, not a comparison |

The third is the one that would be left behind, and it is also the one that
cannot be fixed by any of the four options below. `OfferFormLive:294` writes
`doc(db, "users", customerPhone, "askedServices", serviceDate)` — in Firestore a
request LIVES UNDER its customer's account, so a contractor cannot file an offer
without the customer's phone. It is structural, not an oversight.

That is the strongest argument for the last row of the table. Postgres removes
the need entirely: D13 is `PUT /requests/:id/applications/me`, the request has an
id of its own, and the customer's phone appears nowhere in it. No pre-cutover fix
can achieve that on this page.

**A NOTE ON HOW IT WAS NEARLY MISSED, because it is the reusable half.** The
first sweep grepped the two prop NAMES already seen — `reportedPhone`,
`ownerPhone` — and reported four sites. That is the projection, not the property.
The property is "a phone-bearing value crossing into a client component", and
this page calls it `customerPhone` while `ideas/[id]` calls it `contractorPhone`,
so both were invisible. Searching for the names you have already found tells you
where you have already looked. The `/me/*` hits the wider sweep turns up are the
VIEWER'S OWN number on their own authenticated pages and are correctly out of
scope — checked rather than assumed, since `phone={phone}` looks identical to the
grep either way.

**MEASURED, AND IT REACHES FURTHER THAN "VIEW SOURCE".** This was recorded as
inferred rather than observed, because a build of the real site without Firebase
credentials renders empty pages — grepping one would have been an absence sited
in our own instrument. `mokawlon-2f` saw the way round it and `mokawlon-52`
reproduced it independently: the thing needing proof was the MECHANISM, which
needs no production data. A two-file Next app, built against this repo's own
`next`, with a client component shaped exactly like ours — the prop compared,
never rendered:

    the page's entire visible text   "nothing about the number is displayed"
    and yet the build contains       {"ownerPhone":"+9665XXXXXXXX"}

in FIVE artefacts:

    .next/server/app/index.html                        <- view source
    .next/server/app/index.rsc                         <- a soft navigation
    .next/server/app/index.segments/__PAGE__.segment.rsc
    .next/server/app/index.segments/_full.segment.rsc
    .next/server/app/page.js

In the HTML the value sits inside a `<script>`, in the flight payload — so the
positive control is the result itself: the page renders a sentence that is not
the number, so an instrument reporting "found it" cannot be finding rendered
text.

**The `.rsc` and segment artefacts are the part that changes the price.** A
reader who arrives by CLIENT-SIDE NAVIGATION never loads the HTML and still
fetches the payload, so "it is in the page source" understates the reach. What
this does not establish is our six pages specifically — the mechanism was the
only step being inferred; the directives, the call sites, the prop names and the
populated fields were all read directly.

**IT IS NOT "DELETE THE PROP", and that is why this is here rather than fixed.**
Both components use the number for a real check: no report button on your own
advert, and your own opens do not count as views. Deleting the prop breaks both
silently. Four ways out, each costing something different:

| | what it does | what it costs |
| --- | --- | --- |
| Read the session server-side | page decides, ships nothing to a stranger | `cookies()` makes these pages DYNAMIC — loses ISR on the busiest public pages |
| Hash instead of the number | comparison still works | the client needs the salt to hash the viewer, so it is public, and a Saudi mobile is ~10⁸ candidates — brute-forceable, i.e. theatre |
| Report a TOKEN, not a phone | server mints an HMAC of (kind, id); only it resolves | changes the report document shape AND the moderator queue, which links `/contractor/{reportedPhone}` |
| Wait for cutover | the target design already fixes it | O1 takes `reportedUserId` (a uuid) and G11/D8 count views SERVER-side where the owner check belongs — but that is Phase D, and these pages are live now |

**THE FOUR ARE NOT ALTERNATIVES OF THE SAME KIND, and an owner reading a table
will naturally weigh them as if they were.** `doc(db, "users", <phone>, …)`
appears **32 times** across the webapp. The phone is not a field that leaked into
twelve call sites — it is the PRIMARY KEY of the Firestore model, and twelve of
the places that must therefore hold it happen to sit on public pages. So the
first three options are each a local mask over a global fact, and only the fourth
changes the reason the number is there at all: after cutover a request is
addressed by its own id, O1 takes a uuid, and G11/D8 count views server-side.

**Which leaves a smaller question with a cheaper answer.** `requests/[slug]`
cannot stop shipping the number — `OfferFormLive` needs it as a path — but two of
its three sites are comparisons, the same change as everywhere else. Whether a
page that must ship it once should also ship it twice more is a much smaller
decision than the table's, and it does not wait on the others.

**ANSWERED 14 September 2026 — "do the best". IN PROGRESS, one of twelve closed.**

`mokawlon-e6` then swept the class and found the root cause, which changes the
shape of the work: **none of these components wants a phone — every one of them
wants to ADDRESS something.** The phone is there because Firestore paths are
phone-keyed (`users/{customerPhone}/askedServices/{date}`,
`isOwner(publisherPhone)`), so any client control that must name a document
receives a person's number as its address. That is exactly the addressing problem
core already solved by moving to slug/id, which is why core's endpoints have no
phone to withhold.

**DONE:** `properties/[id]` — `BumpPropertyViews` no longer receives
`ownerPhone`. It was unconditional and the first element in `<main>`, so every
property detail page carried its owner's login number for every crawler. The
owner check did not go; it moved to where the owner is known — `Live` already
writes to `properties/{id}` and now reads that document to compare. One read, for
signed-in viewers only, once per tab.

**AND HERE IS WHAT THAT DOES NOT DO, because "fixed" would otherwise read as
"private" and it is not** (`mokawlon-2f` measured it; verified here):

    firestore.rules:1991   match /properties/{propertyId}   allow read: if true
    firestore.rules:2626   match /listings/{listingId}      allow read: if true
    firestore.rules:1006   match /askedServices/{date}      allow read: if true
    sitemap.ts:78          every property id is published in the sitemap

The documents themselves are world-readable, and they carry the phone. So anyone
who takes an id from the sitemap and calls Firestore directly gets the number —
no account, no page, no scraping. That is true of the seller and customer numbers
in the rest of this item too. No staged ruleset narrows any of it.

**The fix is still worth having, and the honest description of it is a change of
degree.** Taking the number out of the HTML takes it out of what search engines
INDEX and out of what a page scrape yields — the difference between "in every
crawler's index" and "reachable by someone who decides to go and get it". That is
a real reduction and it is not privacy.

**Which settles the fourth option rather than merely favouring it.** The root
cause is that the phone is BOTH the address (Firestore paths are phone-keyed) AND
a published field (the documents are public). A local fix can only ever reach the
first. Only the cutover reaches both — uuid addressing plus row-level security —
so "wait for Phase D" is not the patient option among four, it is the only one
that touches the actual exposure. The other three reduce indexing.

**THE COMPLETE OPEN SET, accounted for rather than sampled** (`mokawlon-e6`):

    requests/[slug]  127, 286, 314, 341   customerPhone x4      F5
    properties/[id]  417                  ownerPhone            F6b
    marketplace/[slug] 354                ownerPhone            F6c
    ads/[id]         203                  publisherPhone        F7 — needs your answer

Public by AQ and NOT leaks: `contractor/[phone]` (six crossings) and
`ideas/[id]:197`. Not a leak, caveat already recorded: `request-quote:84`, the
viewer's own number, safe because that route is dynamic.

Every withheld-and-crossing one is a phone-keyed ADDRESSING artefact, which is the
single finding the migration closes — and the resolver that closes it is H12,
already built and tested.

**REMAINING, in the order e6 recommends and for their reasons:**

1. **`ModerationMenu`'s contract — BIGGER THAN IT LOOKS, and `mokawlon-e6`
   stopped at the boundary rather than guess.** It takes `reportedPhone` on
   requests, properties, marketplace, ads AND ideas: five public pages, one
   component. The tempting read is "`contentId` is already there, resolve the
   subject server-side, four leaks in one change". That is not what it is.

   `reportedPhone` does THREE jobs, not one: the self-check, the `reportedPhone`
   field on the report document, and — the one that decides it — the BLOCK
   DOCUMENT'S KEY, `users/{me}/blocked/{reportedPhone}`. A stored key, the same
   shape as `SaveToggle`'s.

   And for requests there is nothing to resolve FROM: `contentId` is the date,
   while the document lives at `users/{customerPhone}/askedServices/{date}`. The
   trick that fixed `BumpPropertyViews` — read the document you were about to
   write to — has nothing to read here, because you need the phone to name the
   document.

   So this is the addressing migration, not an edit, and doing it properly
   touches `firestore.rules` and a stored block key — which per AGENTS.md means
   rules plus denial tests in the same change.

   **THE END STATE IS H12'S SHAPE, and the two problems have one answer.** A
   signed-in client obtains the subject on demand from an authenticated server
   resolver — `POST`, target type and id, the phone in a body and never in a URL
   — which is exactly what `/api/v1/resolve` already is. The addressable kinds
   (profile, idea, property, listing, ad) can resolve from `contentId` today;
   `askedService` is the one that needs the resolver, and it is also the one with
   the live leak.
2. **`requests/[slug]`'s `OfferForm`** — structural: `OfferFormLive:294` writes
   `doc(db, "users", customerPhone, "askedServices", serviceDate)`, so a
   contractor cannot file an offer without the customer's number. Only the
   cutover removes this (D13 addresses a request by its own id).
3. **`SaveToggle`'s stored key** — `ownedItemId(phone, date)` is
   `` `${phone}|${date}` ``, so the phone is inside a SAVED KEY. That is a stored-data
   migration rather than an edit.

**THE GATE IS BUILT, RED, AND DELIBERATELY NOT COMMITTED.** `mokawlon-e6` wrote
it: renders `requests/[slug]` with a fixture whose withheld fields carry
sentinels, stubs each client component so the props it receives land in the
markup, and asserts no sentinel appears anywhere in the resulting string. It
names all four crossing points, and shows `SaveToggle.itemId` as
`"<phone>|2026-09-01…"` — the phone INSIDE the stored key, visible rather than
argued.

It is not in the tree because a red test blocks four sessions that pull from it,
and the two honest ways to make it green are both wrong: pinning a known leak as
acceptable, or committing something half-working that reads as coverage. It lands
the moment the fix does, and becomes a permanent ratchet then.

**A FOURTH OPTION WAS PROPOSED AND MEASURED, AND IT DOES NOT TRANSFER — the
runners differ.** `mokawlon-2f` found that `node:test` can hold a known-failing
test in the tree harmlessly, and they are right about `node:test`. Measured here,
all three:

    node:test  test('…', { todo: '…' }, fn)   RUNS fn, failure counts as todo,
                                              exit 0, still prints ✖
    vitest     it.todo('…', fn)               DOES NOT RUN fn — inert
    vitest     it.fails('…', fn)              RUNS fn, green while it fails,
                                              RED when it starts passing

The gate is a **vitest** file, so `todo` there would be exactly the thing both of
us refused: a file that reads as coverage and checks nothing. `it.fails` does run
the body, and its semantics are inverted — it goes red on the day the leak is
FIXED, which forces whoever fixes it to flip the marker and cannot be forgotten,
at the cost of a permanently confusing green. Worth knowing, not obviously worth
taking. **For any BACKEND guard in this position, 2f's `todo` option is simply
right.**

**AND A GREP CENSUS OF THIS CLASS UNDERCOUNTS — including the ones that produced
this list.** `mokawlon-e6` ran `Phone={|phone={` over the public pages to produce
a final inventory and it read clean over three real crossings, because the phone
was ASSEMBLED rather than named:

    requests/[slug]:286    itemId={ownedItemId(request.customerPhone, …)}   A LIVE LEAK
    contractor/[phone]:427 itemId={worker.phone}                            prop not *Phone
    contractor/[phone]:401 target={{ kind: "worker", ownerPhone: … }}       object literal

The first is F5's fourth crossing — the one the render gate catches as
`SaveToggle.itemId`. **So nobody should later grep, see the four known items, and
record "clean".** Only the render gate is authoritative for this class, because it
watches the VALUE cross regardless of how the prop is spelled.

**It also independently verified the `locationUrl` decision**: the maps URL is in
the fixture, reaches the page, and appears nowhere in the response. Keeping the
field collected and scored while never publishing it is exactly right.

Three controls, one of which caught a real trap: `askedServiceFromJson` runs
`locationUrl` through `safeMapsUrl`, which blanks anything that is not a known
maps host — so the first sentinel was dropped at PARSE time and the location
assertion would have passed on a value that never existed.

**F7, raised and NOT closed by AQ:** `ads/[id]` ships `publisherPhone`, which is
the LOGIN identity (`sponsoredAd.ts:13` uses it as `isOwner(publisherPhone)`), not
the advertiser's typed contact. AQ made a contractor's public-facing number
public; this is a different column and should be closed deliberately rather than
by inheritance.

**One caveat to record while it is cheap:** `request-quote` passes the VIEWER's
own number to themselves, which is safe — and safe only because that route is
dynamic. If it ever gains caching, one viewer's phone is baked into a shared
page. Same shape as C5's no-parameter rule: a correctness property resting on
what reads as a performance decision.

**Your part:** say whether this waits. If it does not, say which of the three —
they trade page speed, real protection and blast radius against each other, and
none is obviously right.

**AK · a contractor who withdraws a refused request keeps «مرفوض» on a public
page** (found by `mokawlon-3a` while auditing the badge work; not a defect, and
not new). When a verification request is deleted the badge is now taken back —
that is Z, which you asked for and which is built. Withdrawing while `verified`
or while `pending` lands the contractor on «غير موثق», which reads as "has not
asked". Withdrawing while `rejected` leaves «مرفوض» standing, which reads as
"asked and was refused" — about a document nobody holds any more, on
`/contractor/{phone}`, which has no login gate. The only way back is a
successful re-submission.

That is deliberate on my side and the reasoning is narrower than the outcome: a
refusal is a decision on record, and withdrawing the request it was about should
not launder it away. 3a's point is that those are two separate claims. Not
erasing a decision does not by itself require displaying it publicly for ever,
and the audit trail could hold it instead of the profile.

**Nothing is broken and nothing is waiting on you.** This is the behaviour the
live app already had before any of this week's work — the old handler ignored
deletions entirely, so a refused contractor who withdrew also kept «مرفوض» — and
it is web-only, since the app draws no badge at all for a refused contractor.

**The new system has already answered this the other way, which makes the
question less free than it looks** (measured by `mokawlon-e6`). In Postgres, a
deleted request lands the contractor at «غير موثق» with an empty note,
unconditionally — because "the badge must not outlive its evidence" is the
principle that whole area is built around, and a status with no request behind
it is exactly what it exists to prevent. And the withdrawal this question is
about is not something a contractor can do there at all: the right to delete
their own request was deliberately taken away, so a request only disappears
through account deletion or the migration.

So the two answers cost very differently:

* **«غير موثق»** — the new system is already there. There may be nothing to
  build; it is the live app, which is being retired, that differs.
* **keep «مرفوض»** — two builds, not one. It is a deliberate exception to the
  badge-must-not-outlive-evidence rule, and it needs a contractor withdrawal
  path that does not exist yet.

**Your part, when you have a moment:** should a withdrawal from «مرفوض» return
someone to «غير موثق», or should the refusal stay visible? It reads as a small
product question and it is really the same decision as "may a badge outlive the
document behind it" — the question Z was about.

## Decided on 12 September 2026, evening

All fourteen open items answered on the decisions page. What each one means for
the build, and where an answer disagrees with what is already written.

| | Decision | What it changes |
|---|---|---|
| **AA** | **Keep everything, and rewrite the policy** — and keep the phone number, with the policy gaining a line saying so | **The built door does the opposite.** See below; this is the only one that contradicts working code. |
| AB | Keep the identity with the deleted account, and say so plainly | As built. Nothing to do. |
| AC | A moderator may suspend neither another moderator nor the owner | As built. Nothing to do. |
| AD | Refuse a second identity on one account; send them to support | As built. Nothing to do. |
| **AE** | **Wait for the strongest version** — every registry confirmation goes to a moderator until the owner-or-manager check exists | Changes what is built: today a registry match plus a matching document earns the badge automatically. That automatic path comes out. |
| **AF** | Add the re-send interval to the live rules **now** | Written, tested, on the branch, **not deployed**. Deploying changes behaviour for people using the app right now, so it happens with you rather than while you are away. |
| AG | Add the privacy policy to sign-up | Work in the app and on the website: one line of copy and a link, in both. |
| AH | Both of the owner's accounts are the platform | Recorded. |
| **AI** | Reviewing opens once the customer hires them | Changes the review rule again — the current gate is the hire itself with no timing condition, so this narrows it to the moment of hiring. |
| AJ | Add the emulator CI job, red builds and all | Work, and the first run is expected to be red. |
| AK | Show «غير موثق» after a withdrawal | **Free.** The new system already does exactly this; the answer confirms it rather than changing it. |
| AL | Save both untracked files into the project | **Done** — committed. |
| **AM** | Job descriptions visible to signed-in contractors, not to search engines (**reversed 29 September 2026**: "it should be in the search engin" — see the top) | A Phase D build and **no search traffic lost** — see below. |
| **AN** | The national address is part of the advert — show it | **Nothing to remove.** Good thing it was filed rather than stripped; the column stays and reaches the property pages when they exist. |

### AM costs no search traffic, once it is read precisely

**Reversed 29 September 2026** — descriptions are to reach search engines; see the top. What follows is the reasoning as it stood.

Worth saying because the obvious implementation would cost some. Open request
pages are indexed today and are listed in the sitemap; only closed ones carry
`index: false`. So "not to search engines" could be read as taking those pages
out of Google, which for a board meant to attract customers would be a real loss.

It does not have to mean that, and the answer's own words say so: the thing to
gate is the DESCRIPTION, not the page. Keep the page indexed with its trade,
city, budget and date — everything that makes it findable — and show the
description only to a signed-in contractor. A crawler is signed out by
definition, so "not to search engines" follows from the gate rather than needing
a second mechanism, and nothing has to be removed from the sitemap or marked
noindex.

Which also means it is ONE change, in Phase D when sign-in exists, rather than a
live SEO change now plus a build later. Nothing to do today, nothing lost, and
the requests board written this week already keeps the description in a single
field that is easy to withhold.

Flagging the alternative reading only because the cheaper-looking version — mark
the pages noindex now — is the one somebody would reach for first, and it throws
away the traffic without buying anything the gate does not.

**But the gate only works forwards, and one page is already late.** Gating the
description stops it reaching a crawler from Phase D onward; it does not remove a
description Google has already taken. That clears on a re-crawl, which can be
months, and never clears from anything that has already copied it.

Which meets the number from item 11. Of the six requests in the system, the one
whose description carries something phone-shaped is OPEN — so its page is indexed
and in the sitemap right now, and the number in it is already out. Measured, not
inferred.

So there is one ten-minute action alongside the build, and it is the same size as
reading the twenty properties in AN: either ask Google to remove that one page,
or close that request if it is stale. Not written here — say the word and I will
point you straight at it. (`mokawlon-2f`, who noticed that "nothing to do today"
was true of the build and not of the page.)

### AA is the one that contradicts working code, and it exposes a second question

`account_delete` today **deletes twenty-one classes** and scrubs two: the
person's listings, properties, sponsored adverts, unengaged requests,
notifications, push tokens, blocks, four kinds of saved item, ideabooks,
verification documents and requests, portfolio, trades, service areas, sessions,
moderator enrolment and Nafath transactions. That is the *policy-matching*
behaviour — the option that was **not** chosen.

"Keep everything" means the record survives and only the account is marked
deleted. Which surfaces something none of us had to think about while the door
was erasing them: **none of `listings_live`, `properties_live` or
`sponsored_ads_live` checks whether the advert's owner still exists.** Each
filters on the advert's own deleted flag and never joins `accounts`. So the
moment the door stops deleting adverts, a deleted person's adverts keep running
on the public marketplace — with the advert's contact number on them — and the
person cannot sign in to take them down.

That is almost certainly not what "keep everything" was meant to buy. The reading
that satisfies both the decision and the obvious intent is **keep the rows, stop
showing them**: nothing is erased, the record is intact for any dispute, and
nothing of a deleted person's stays on a public page. It needs confirming because
it is deletion semantics with PDPL behind it, and because the alternative reading
— adverts stay live — is a real position somebody could hold about a marketplace
that has already been paid for.

## Still to ask

These are on the decisions page now, as AA to AG, published 12 September 2026, with AH, AI and AJ added
later the same day as building threw them up. Items 7 and 8 are asked there
as one item, AA, because answering one without the other leaves the build undecided; item 2 rides AA as well,
since it only matters if the number is kept. Only AA holds anything up, because it decides what deleting an
account does. Where another item touches what is being built, it says what the build does until you answer.

1. **The same person on a new number.** A deleted account keeps its Nafath identity, and one identity can belong to one account. So a person who deleted their account and signs up again on a different number can never pass Nafath again, and posting a property needs it. Either that is what "cannot sign up again" means (the person, not only the number), and the refusal says so plainly, or the identity is released when the account is deleted and they may come back. Until you answer, the build keeps the identity on the deleted account, so that person cannot pass Nafath on a new account. (`mokawlon-2f`.)
2. **What the privacy text says about a deleted number.** Keeping the phone number after someone asks to be deleted is personal data kept on purpose. The privacy policy should say it is kept so the number cannot register again; the wording is yours to approve. It only matters if 8 keeps the number, so answer it with 8. (`mokawlon-e6`.)
3. **The live app pays for a verification check on every re-send.** In today's Firebase app, each time a contractor re-sends their verification, the check runs again and is paid for: an image scan, and a registry lookup too once Wathq is switched on. Nothing limits how quickly re-sends can come, so one account can run up that bill. The new system allows one paid check per contractor every ten minutes. Yours to choose, as with K and Z: a short minimum interval in the live rules now, or wait for the new system. (`mokawlon-e6`.)
4. **Passing Nafath as a different person.** An account verified as one person may later pass Nafath as someone else: a number handed over, or a business account passed between staff. The new system refuses that for now and the person is sent to support, rather than silently changing who stands behind the account and its listings. The alternative is to allow it but keep a record of every identity the account has had, and re-check what depends on the name, as decision Y does for a rename. Yours to choose. (`mokawlon-e6`.)
5. **What the automatic badge should prove.** When the registry (Wathq) confirms a registration number and name, the new system gives the badge only if the scan shows the uploaded document matches; with no document, or one it cannot read, a person decides, because a number and a registered name are public. That is built, and it is yours to relax: it sends every registration whose document scan fails (a blurry photo, a Vision outage) to a moderator, and with Vision switched off there would be no automatic approvals at all. Even a matching image only shows someone has a picture of the certificate, and certificates circulate. The registry's full answer lists the company's owners and managers, so the stronger rule is: the badge only when the account's Nafath identity is among them, and until that is built, every registry confirmation goes to a person. Wathq is not switched on in the live app, so nothing is verified this way there today. Yours to choose. (`mokawlon-e6`.)
6. **Answered on 22 October 2026 ("Ask there too", above), and built in T-1 (committed, not deployed: the app needs a new build, the site a deploy): every sign-up screen and the new-account step name and link the privacy policy, and the account records the acceptance of both texts.** What follows is the question as it was put.

    **Should sign-up show the privacy policy?** Both sign-up screens ask the person to agree to the terms («الموافقة على الشروط»), and the privacy policy is reachable only later, from the profile page. So the new system records privacy acceptance only from a screen that shows the policy, and today no sign-up screen does. The change would be in the app: «الموافقة على الشروط وسياسة الخصوصية», with the policy one tap away. It matters for PDPL, which asks for notice when data is collected. Built alongside it, and yours to drop: every acceptance of each text is now kept with its date (`account_consents`), which is the evidence a PDPL question would ask for. (`mokawlon-2f`, `mokawlon-e6`.)
7. **Deleting an account: your privacy policy and decision L disagree.** Decision L keeps a deleted account's whole record. Your published privacy policy («خامسًا: حذف بياناتك») promises that deletion removes the profile, goods, requests, notifications, notification tokens and block list, and keeps only messages in shared conversations and reports against the account. Recommended: make deletion match the policy. Everything it names comes off the platform at once; what nobody else has a stake in is erased; what another person has a stake in stays, with the deleted person's name, photo and contact scrubbed from it. That covers a contractor's job, payment stages and earned reviews on a customer's request, and anything a complaint or report refers to. Erasing those outright would destroy the other person's history. The alternative is to keep everything and rewrite the policy, which means everyone accepts the new version. (`mokawlon-2f`, `mokawlon-e6`, `mokawlon-3a`.)
8. **What deletion would keep that the policy does not mention.** The phone number, which your 11 September decision keeps so the same number cannot sign up again; and the record of when the person accepted the terms and the privacy policy. For each, either the policy gains a line saying it is kept, or the rule that keeps it goes. Answer this together with 7, because the number rule is already built: if the number goes, a deleted account's number becomes free to sign up again, which reverses the 11 September decision. (`mokawlon-e6`, `mokawlon-3a`.)
9. **Can a moderator suspend another moderator, or your own account?** Nothing decided so far covers it. Until you answer, the build refuses both: no moderator can suspend another moderator, and nobody can suspend your account. That is yours to relax. (`mokawlon-2f`.)

10. **Two files are sitting in the project folder that nobody has saved into it.** They were there before tonight's work, dated 11 September, and none of the four sessions wrote them — so they are yours, or they came from a session that has since closed. One is a set of instructions for a review assistant. The other is a small tool with three modes — ask, turn off, turn back on — for the moderator's authenticator code requirement.

    Neither is part of the project as it stands: a fresh copy of the project would not have them. Three choices for each — save it in, tell the project to ignore it so it stays on this machine, or delete it. It needs an answer because a routine "save everything" sweeps both in by accident, which is what happened to me tonight and what I undid.

    **The part worth knowing is the opposite of what I first wrote here, in both directions.** I described the risk as being about the project's future history; that was wrong twice over, and `mokawlon-2f` caught both. Saving the file does **not** hand anyone the ability to switch that protection off: the tool refuses to do anything without the administrator credentials, and whoever holds those can already change the setting by hand — the file is a convenience, not a key. I also checked the three moderator numbers it lists and they already appear in dozens of files the project has saved for a long time, so saving it discloses no number that is not already there (item 1 covers that question properly). So the saving decision is lighter than I made it sound.

    **What is heavier is running it.** It acts on the Firebase system serving every customer right now, not on the new one, and it takes effect immediately with no deploy. While the code requirement is off there is no second factor at all and the setting does not expire on its own, which the file's own notes say plainly. So the question worth your attention is not whether to save the file but whether that switch should exist in reachable form at all, and who may use it. Nothing is blocked either way, both files are untouched, and none of us has run it. (`mokawlon-52`; corrected by `mokawlon-2f`, who read the file after I described it from its first page; confirmed not theirs by `mokawlon-2f`, `mokawlon-3a` and `mokawlon-e6`.)

11. **Answered as AM on 12 September, and built on the new platform in H5-0a (migration 0305): a project's description reaches signed-in contractors and the project's own customer only. Reversed 29 September 2026: descriptions are to be public and reach search engines (see the top).** What follows is the question as it was put.

    **A job request's description is public, and searchable, and people put phone numbers in it.** When somebody posts a job, the description they write is shown on the public board and indexed by search engines. That is true today and the new system keeps it — nothing changes unless you want it to. Two things make it worth a moment.

    First, people do type their number into it. I checked every request in the export — all of them, not a sample — and one description in six contains something phone-shaped. Six is the entire set of requests ever posted, so the count is small because the board is small, not because the habit is rare. The system already records, as a measured fact about your live data, that the free-text place field contains phone numbers and national-ID-shaped values, and it hides that field from the reporting side for exactly this reason. That protection covers reports and does nothing about a public page.

    Second, the intent is different from decision C. There the question was a contractor putting their own number in their own profile — publishing their own number, on purpose, to be contacted. Here a customer types "call me on…" hoping to reach one contractor who might quote, and it goes onto an open, indexed page instead. Same characters, different consent.

    Three options, and none of them is urgent: leave it as it is, which is what happens if you say nothing; strip phone-shaped text from descriptions before they are shown, which is harder than it sounds and I would steer you away from it — see below; or keep descriptions off search engines while leaving them visible to signed-in contractors, which changes who can find them rather than what they say. My own view is that the third is the one that matches what a customer thinks they are doing, but it is a product decision and the marketplace's visibility is yours.

    **Why I would steer you off the middle option.** Removing a number from a sentence is not the same problem as noticing one is there, and the second is much easier. To take one out you have to be right about where it begins and where it ends — and Arabic text runs numbers together, writes them in two different sets of digits, and puts spaces and dashes inside them. Get the boundary slightly wrong and you take out half a number and leave the other half, which looks on the page like it worked. We already have a tool built for finding these, and getting it right required making the part that FINDS a number and the part that REMOVES it literally the same piece of code, because in the first version they disagreed and the result was the worst of both: it reported a number and then refused to touch it. A house number being removed by mistake is the visible failure; the invisible one is worse. (`mokawlon-2f`, who pointed out I had understated this.)

    (`mokawlon-52`, with `mokawlon-3a` and `mokawlon-e6`, who each confirmed nothing anywhere scrubs it.)

12. **A property advert carries its national address, and nothing shows it.** Every property in the system has a field for the Saudi national address — the short code that identifies a building exactly. It is collected by the form, stored, and displayed by nothing: not on the website, not in the app. It has simply been sitting there.

    It is now readable by the part of the system that will answer public web pages, which is why it needs an answer before the property pages are built rather than after. Two ways to look at it, and they genuinely point in different directions. Against publishing it: it pinpoints a building, nobody asked for it to be shown, and a field nothing displays is a field nobody has weighed. For publishing it: it describes the PROPERTY being advertised rather than the person selling it, and the site and app already show properties on a map — so a buyer who can see the pin already knows where the building is, and the code adds very little on top.

    That second point is why I have not simply removed it. Unlike the seller's phone number, this is arguably part of the advert.

    It is a small thing to settle: there are twenty properties in the whole system, so if the question is whether any of them carries an address you would not want on a public page, somebody can read all twenty in a few minutes. Nothing is blocked, nothing has changed, and the choice is only cheap while no property page exists — after that it is a page to audit rather than a field to decide. (`mokawlon-3a`, who measured that it is never rendered and then argued the other side of it.)

## Read this first: almost none of it is now

An earlier version of this file listed ten steps as though they were all
urgent. They are not, and presenting them that way was wrong.

**Development happens in Docker on your laptop.** That is where the entire
schema was built — every migration and every one of its tests — and where a full pgBackRest
backup was taken and restored to a named instant against a MinIO container.
The ETL is being written the same way. None of it needs a server.

Servers exist for one reason: **the product is live.** A Play Store app and a
website are serving real people right now. A laptop cannot do that — it sleeps,
it has no fixed address, it sits behind your router — and المادة الثامنة/١١
wants an invoice from a hosting company, which a laptop cannot produce.

So the split is:

| when | what |
|---|---|
| **Now** | nothing: every question below was answered on 11 September 2026, see the table above |
| **In a few weeks**, when the API needs somewhere to soak | steps 3 onward |
| **Never, if we choose** | the second and third boxes — see "How little you can get away with" |

Ordering servers today means paying for idle machines for six weeks while I
write code that runs on your laptop. Don't.

---

# NOW — decided

## 1 · Decide about customer data that is in the git history

**Decided 11 Sep 2026:** leave it. Nothing is rewritten.

**This one has a deadline in the sense that it gets harder every day, and it
is the only item here that is genuinely a decision rather than a chore.**

On 10 September a profiler I wrote read production Firestore and I committed
its OUTPUT. It was pushed to `origin/backend-migration`. In it:

- **37 phone numbers that exist in production** — 35 besides your own two
- **7 `documentNumber` values** from `verificationRequests` — national ID,
  iqama or registration numbers
- names, and storage paths built from phone numbers

Across everything pushed, 40 production numbers appear (38 besides yours). These
figures are measured against the production export. This list used to say 32
and 8, and SECURITY.md said 152 — a reviewer found the documents disagreeing.

A later commit removed the file. **That does not remove it from git.** Anyone
who can clone the repository can still read it with one command, and every
clone taken since already contains it — there are at least six on this machine
alone, one per agent session.

Separately, and predating all of this, two real customers' numbers were used
as test fixtures in ordinary code and specification files — see the section
below. Same situation as the blob, but spread across many more commits, which
is what makes the scope table further down worth reading before you decide.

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

### If you choose to rewrite, it is three jobs, not one

I had described this as though the blob were the whole of it. It is not. The
same numbers sit in three places that need three different techniques, and a
rewrite aimed at one reaches neither of the others.

| | where | how big | what reaches it |
|---|---|---|---|
| 1 | the blob — `backend/etl/out/firestore-profile.json` | 2 commits | deleting that path from history |
| 2 | real numbers **inside files that are still tracked** — `backend/functions/index.js`, `webapp/spec/*.md`, three migrations, four audit scripts, several tests | 15 commits, 19 paths | replacing the digits in file contents |
| 3 | **the commit messages themselves** | 4 commits | replacing the digits in messages |

Row 2 is the one that surprised me. You cannot delete `backend/functions/index.js`
from history to get a phone number out of it — the file has to keep existing —
so the technique that fixes row 1 does nothing here. Row 3 is worse in kind:
a message is not a file, so a tool told to rewrite file contents will leave
every message untouched and report success.

**And whatever tool does rows 2 and 3 has to be given every spelling, not the
number.** Working these counts out, my first search found 13 commits and missed
the advertiser's number completely, because in the repository it is written
with spaces and I had searched for the digits run together. Two more commits
and six more files. A replacement list built from `+966NNNNNNNNN` alone will do
exactly what the original sweep did — succeed, and leave the number behind.

`git filter-repo` can do all three, but each needs its own instruction and the
two content options are **different flags**. Whoever runs it should confirm
which flag covers messages against that version's own `--help` rather than
trusting a remembered answer — mine is not installed here, so I could not.

The exact commits and paths for each row are derivable in one command and I
will produce the list when you decide; I have deliberately not written the
numbers into this file.

I have not rewritten anything, and will not without you saying so: it is a
destructive operation on a branch three sessions are working from, and it is
not a call I should make on your behalf.

What is already fixed: the profiler now records shapes rather than values, the
export refuses to read the collections holding secrets, `out/` is
gitignored deny-by-default, and `SECURITY.md` has the rule that would have
prevented it. None of that touches the blob.

### A separate, older thing — now fixed, with one question left

Independent of the above and predating this migration, the repository's own
test fixtures used real customers' phone numbers. They were found by asking
whether each number appears in the production export — membership, not shape,
because a fixture written from a real number looks real by being real.

**Two corrections to what I told you here before, both in your favour.**

*It is six, not seven.* One of the seven was an Italian number, and I wrote
that it belonged to "a real Italian subscriber". It belongs to **you**. It is
your second moderator number — a commit from months earlier adds it to all
five moderator lists so the admin queues stay reachable when the Saudi handset
is not to hand, and a test comment beside it says so in as many words. What
was actually in the fixture was that number with `966` typed in front of it
instead of `39`, which is the mangling the comment documents, and is almost
certainly you mistyping your own number into the live form once. I read
"Italian number in a Saudi database" and concluded stranger. Nothing about it
needs an apology to anyone.

*"All seven are now invented numbers" was not true when I wrote it.* The sweep
that replaced them matched the `+966…` form and replaced that. It did not match
the same subscriber written with the trunk zero, or bare with no country code,
or spaced, or hyphenated, or in Arabic-Indic digits — six spellings, none of
which contains the text the sweep looked for. Two of the numbers were present
in those forms. So two real subscribers were still in the repository after the
commit that announced they were gone.

They are gone now, and so is a third I had put in myself — a real advertiser's
number used as the illustration of the trunk-zero problem in three migration
comments, two ETL source files and five test assertions. All three replacements were checked against the export first, and the whole of the schema, website and
import suites passed afterwards — the counts at that moment are in the commit, and they are smaller than
today's because the suites have grown since.

**And there is now a test that makes this class of mistake impossible to commit
quietly.** It reads every phone number out of the production export, reads
every file the repository tracks, and compares them as *digits* — Arabic-Indic
folded, and digits joined across the punctuation people put inside a phone
number — so no spacing or hyphenation scheme can hide one. If a real number is
ever in a tracked file again, the test names the file and the line, and prints
only the last four digits, because a failure message ends up in logs too.

It has already earned itself three times over, before it was even committed.
It caught the advertiser's number, which neither sweep had looked for. Then it
caught **me**, twice: I spelled the recovered number out in six forms to
explain what the sweep had missed — once in the paragraph above, and once in
the test's own header comment, as its worked example. Both times that is the
number going back into the document about removing it. A person reading those
diffs would have seen prose about phone numbers and moved on.

Its one honest limit: it can only run where the export is, so it runs on my
machine and skips on CI — loudly, saying it did not run, rather than passing.

The reason this matters beyond the fix: the commit announcing the removal
**also committed a failing test**, and the failure was the leaked digits
themselves — the fixture's input still said one number while its expected
output said the other. The test was telling anyone who ran it exactly what had
been missed, in plain text, and the commit went out anyway.

The three that took care:

- one was a live URL in four audit scripts, so it now points at the business's
  own contractor page rather than a customer's;
- one was yours, described above;
- one was the canonical example in nine files including `backend/functions/index.js`
  and three `webapp/spec/*.md`.

The activity footprint is worth seeing, because it answers what "is this a
test account" actually means. Two of the seven look like this:

    the canonical example      users only — no device, no notification, nothing created
    the audit-script target    users, one registered device, two notifications

The first is an account made once and never used. The second has a handset.
Neither created anything.

**What is left for you: one word about two numbers** — now asked as question E
below, so all the decisions sit together. Both are almost certainly yours — a support number in the site footer and support pages since
January 2024, and one in moderator tooling across 55 files. One of them has 38
properties, 21 sponsored adverts and 8 verification requests in production,
which is the footprint of the business account. Both are enrolled as
moderators by `backend/tools/enrol-moderator.mjs`, alongside the Italian number now
known to be yours — which is decent evidence on its own, but enrolment says
who holds the account, not who holds the SIM, so I would rather you said it.

**If they are yours, say so once and I will write it into `SECURITY.md`**, so
the next person running this query does not have to ask again. If either is
not yours, it should be changed like the other six.

## 2 · Rotate the Firebase service-account key

**Decided 11 Sep 2026:** kept as it is, and recorded as such in `SECURITY.md` §4.

## 3 · Change the web box root password

**Decided 11 Sep 2026:** kept as it is, and recorded as such in `SECURITY.md` §4.

---

# ALSO NOW — five questions the real data asked

These came out of loading your actual export. None takes longer than reading
it. Each is a decision I could make for you and shouldn't, because each one
changes what real people see on a live board.

## A · Does a contractor work in ONE city, or several?

**Decided 11 Sep 2026:** several.

About **24 contractors** wrote two cities in the location box — «جده ومكه»,
«الدمام الخبر», «الرياض الخرج». Today they appear in **neither**, because the
string matches no city.

The schema is already built for several: `contractor_service_areas` holds one
row per city with one marked primary. But a verifier currently treats more than
one service area as an error, so the two halves of the system disagree and I am
not going to pick a side quietly.

| your answer | what happens |
|---|---|
| **several** | they appear under every city they named; I relax the verifier |
| **one, the first** | they appear under the first city named; the rest is dropped |
| **leave it** | they keep appearing nowhere, which is today |

A reviewer read all 41 multi-word strings: no option here puts anybody in a city
they did not name. The worst case is under-inclusion.

## B · How many English spellings of a city should work?

**Decided 11 Sep 2026:** none. City names are Arabic only.

**Sixteen** documents say `Riyadh`, `Jeddah`, `Dammam`, `jeddah`. The alias
table holds Arabic only, so no Latin spelling can ever match and those sixteen
are invisible to every city filter.

Fixing the four observed spellings is four rows. The question is whether that is
the policy — every English name, or only the ones people have actually typed. I
have added none, because "support English city names" is a product decision and
"add four rows I saw in the data" is me making it for you by increments.

## C · A contractor's phone in their own bio: leave it, or scrub it?

**Decided 11 Sep 2026:** leave them.

**68 contractors** wrote a phone number into their public bio, and 11 into their
display name. Those fields are on the public directory, so they published it
themselves.

I have left them, and told the privacy check they are published on purpose. The
alternative is stripping numbers out on load and recording each one — which
changes what a contractor wrote about themselves, which is why I did not.

Say the word if you want them scrubbed.

## D · Seven phone numbers on public profiles belong to someone else

**Decided 11 Sep 2026:** redact them.

A privacy sweep found seven old comments where the **author's name field
contains a phone number** — and it is not the commenter's own, nor the
contractor whose profile it sits on. All seven are a third account's number,
measured rather than assumed.

This is not new and the migration did not cause it: those comments are legacy
snapshots that load read-only so an old profile keeps rendering what it has
always rendered. The numbers are on your site today, in the page source.

It is a moderation question rather than a technical one, which is why it is
here. You already have a reports-and-takedown path for exactly this.

| your answer | what happens |
|---|---|
| **redact them** | I blank the number in those seven names on load and record each one |
| **leave them** | nothing changes; they render as they do today |

Seven rows, and I can show you which profiles.

## E · Are these two numbers yours?

**Decided 11 Sep 2026:** both are the owner's. Recorded in `SECURITY.md` and `backend/etl/src/phone-census.mjs`.

`+966559020008` — the support number in the site footer since January 2024 —
and `+966539783865`. Both are enrolled as moderators, and one has 38 properties
and 21 adverts in production, which is the business account's footprint.

One word and it goes into `SECURITY.md` so nobody asks again. If either is not
yours, it gets changed like the six that already were.

---

## I · One pushed commit says somebody else wrote it

**Decided 11 Sep 2026:** leave the commit as it is. The address question was left unanswered, so commits keep the address they already carry.

`e315fdd` on `backend-migration` is authored by `test <test@example.invalid>`
instead of by you. Everything before and after it carries your name.

**What happened.** A test of mine created a temporary commit in a git worktree
and set a throwaway author for it. A worktree shares `.git/config` with the
repository it came from, so that write landed on the real one, and every commit
made afterwards inherited the placeholder. It is fixed at the source now — the
test can no longer write that file, the repository's identity is restored, and
`pre-push` refuses any push containing a commit authored by a placeholder, so
it cannot happen again quietly. One commit went out before that was in place.

**Two things only you can answer:**

| question | options |
|---|---|
| **Fix the author on `e315fdd`?** | It is already pushed, so correcting it means rewriting published history and force-pushing. Three other sessions have working copies of this branch and a force-push breaks theirs. My recommendation is **leave it** — the commit's content is fine, the author line is cosmetic, and the cost of the fix is higher than the cost of the blemish. Say the word if you want it corrected instead. |
| **Which address is yours for this repository?** | Every one of the ~500 commits says `Elsaid Bedir <alsaidbedir@gmail.com>`, and that is what I restored. The tooling here also has `gamedsamak@gmail.com` on file for you. If the second one is the one you want going forward, tell me and I will change it — I did not want to pick. |

Nothing is blocked on either answer.

---

## Z · In the live app, a verified contractor can keep the badge on details nobody checked, or with nothing behind it

**Decided 11 Sep 2026:** wait for the new system.

Two ways, both found by reading the live rules and functions (not tried against
production), and both already closed in the new system:

1. **Change the details without "resubmitting".** The rules let a contractor edit
   their verification request — the name, the document type, the number, the
   file — as long as it goes back to "pending". But the function that re-checks
   a request runs only when the submission date changes, and the badge on the
   public profile is rewritten only when a moderator decides. The app always
   sets a new date, so ordinary users never hit this; a crafted write can swap
   the registration number under a live "verified" badge until a moderator gets
   to the request.
2. **Delete the request.** The rules let a contractor delete their own
   verification request, and nothing takes the badge away when they do. The
   profile keeps "verified" with no record behind it, and nothing left for a
   moderator to look at.

| option | effect |
|---|---|
| **Fix the live rules now** (my recommendation) | refuse deleting a verification request, and refuse an edit that does not carry a new submission date. I prepare it on this branch; it goes live only when you say |
| **Wait for the new system** | both stay open until the switch |

**What I need from you:** which. (Raised by `mokawlon-e6`; the first one was
found in the new schema by `mokawlon-90` and confirmed in the live code by
`mokawlon-e6`.)

---

## Y · A verified contractor can change their name and keep the badge

**Decided 11 Sep 2026:** re-check on rename.

**Extended 17 Oct 2026:** «remove the badges they should verify from the begining». You were asked about
verified contractors whose name in Firebase now differs from the name that was checked, which Firebase
allowed while keeping the badge. Read as covering exactly those. At migration, a verified contractor whose
current name differs from the checked name, ignoring spelling variants such as «على» for «علي», loses the
badge and submits a new verification from the start. One whose name did not change keeps it, and nothing is
deleted: the old request stays on record. Built in VB-1: the load lifts the badge and counts each one
(`badge_lifted_renamed`). If you meant every migrated badge, say so.

The verified badge is given after a moderator, or the commercial registry,
checked a name and a registration number together. The verification record keeps
the name that was checked, so the record itself stays honest. But the name on the
contractor's public profile is theirs to change at any time, and nothing reacts
when they do: the checkmark stays next to whatever name they pick next. The live
app has the same gap today.

| option | effect |
|---|---|
| **Re-check on rename** (my recommendation) | changing the name on a verified account sends the badge back to review |
| **Show the checked name** | the badge stays, and the profile shows the name that was verified beside it |
| **Leave it** | the same as today's app |

**What I need from you:** which. (Raised by `mokawlon-2f`.)

---

## X · A new moderator's authenticator is whoever enrols first

**Decided 11 Sep 2026:** leave it.

When a number is added to the moderators list, the first authenticator
registered for it becomes that moderator's second factor, permanently. There is
deliberately no self-service way to replace it, because that would be a way past
the factor. But it leaves a window: if the number is taken over between being
added and the real moderator enrolling, the attacker's authenticator is the one
that sticks.

| option | effect |
|---|---|
| **An enrolment code you issue** (my recommendation) | enrolling needs a one-time code you hand the new moderator in person |
| **A short enrolment window** | enrolment is only accepted within, say, 24 hours of being added; after that you re-add them |
| **Leave it** | the same as today's app |

**What I need from you:** which.

**Something the same takeover can do whichever you pick — nothing to decide, just
so you know.** The limit of five wrong attempts at the authenticator code counts
per moderator, not per sign-in. That is on purpose: whoever holds a taken-over
number can open as many sign-ins as they like, so a per-sign-in limit would be no
limit. The flip side is that the same person can keep the REAL moderator out, by
asking for five codes every fifteen minutes and never answering them — nobody can
switch into moderator mode on that number while they do. It is not new (five
wrong codes did the same before). The fix is the fix for the takeover itself: get
the number back from the carrier, then sign out every session on it. Until the
number is back they can sign in again and keep it up. So a SIM takeover can
freeze moderation, not only abuse it. (Raised by `mokawlon-e6`.)

---

## W · Can a moderator decide a case they are part of?

**Decided 11 Sep 2026:** refuse it, with the owner's own account exempt.

Nothing stops it today. A moderator who also trades on the platform can approve
their own verification badge, delete a review about themselves, decide a
complaint against them, or approve their own listing. A reviewer did the first:
a moderator with a pending verification request verified themselves.

With three moderator numbers, "another moderator decides this" is practical. The
catch is you: if your own account also trades on the platform, your cases would
wait for someone else.

| option | effect |
|---|---|
| **Refuse it** (my recommendation) | a moderator gets «another moderator decides this» on any case they are part of |
| **Allow it, but record it** | allowed, and flagged in the moderator log for review |
| **Leave it** | as today |

**What I need from you:** which. If you choose "refuse", tell me whether your own
account is exempt.

---

## V · A turned-down contractor can re-send the same quote as often as they like

**Decided 11 Sep 2026:** leave it.

A contractor whose quote was rejected can put it back in front of the customer.
Today's app allows that, and the new system now does too, because a contractor
who improves their offer after a "no" is a feature. But nothing requires them to
change anything, so a customer can't make a "no" stick: a reviewer rejected and
re-filed the same untouched quote three times in a row.

| option | effect |
|---|---|
| **Leave it** | the same as today's app |
| **Require a change** (my recommendation) | a re-filed quote must differ from the rejected one in price, duration or message — a re-quote is a new offer |
| **Limit it** | e.g. at most two re-filings per quote, changed or not |

**What I need from you:** which one.

---

## U · Can work continue on a project after it's marked finished?

**Decided 11 Sep 2026:** close it; extra work is a new project. Already built.

**27 Nov 2026, the owner: the payment plan is removed, and its rows are kept** («the payemnt plan remove it , but keep the
notifcations as they are»). Gone from the app (D3), the API (D4) and the database's doors (0544, D5); every plan row and every
notice it sent stays. What follows is the history of the decision.

Today nothing stops it. Once a project is completed, the customer can still add a
milestone to its payment plan, and the contractor can start it and be paid — the
project stays "completed" while its plan says money is moving, and the plan's own
"finished" flag switches off and back on. A reviewer walked it end to end.

**What I'm building unless you say otherwise:** a finished project's plan is
closed — no new milestones, no moves. Extra work after handover becomes a new
project.

**What I need from you:** do customers actually need "extra work on the same
project after handover"? If yes, it should be its own visible state, not a
finished project quietly reopening.

---

## T · Does a contractor have to accept the payment plan before starting work?

**Decided 11 Sep 2026:** require acceptance. Already built.

**27 Nov 2026, the owner: the payment plan is removed, and its rows are kept** («the payemnt plan remove it , but keep the
notifcations as they are»). Gone from the app (D3), the API (D4) and the database's doors (0544, D5); every plan row and every
notice it sent stays. What follows is the history of the decision.

The plan records the moment the contractor accepted it, and when the customer
edits the plan that moment is cleared — "a schedule they agreed to is not the
schedule any more". But nothing reads it:

- a contractor can start a milestone on a plan they never accepted, and
- a customer can delete the unpaid milestones from a plan, and the project then
  finishes by itself: the contractor is credited and the rest of the agreed price
  is simply gone. A reviewer measured it; it's the next thing I'm fixing.

**What I'm building:** the contractor accepts the plan explicitly, starting the
first milestone needs that acceptance, and a plan only finishes on a schedule the
contractor accepted. A customer who removes unpaid milestones then waits for the
contractor to agree to the smaller job.

The alternative is "starting a milestone counts as accepting". It's simpler, but
a contractor who starts after the customer quietly lowered an amount would have
"accepted" the lower amount.

One consequence for projects moving over from the current app: a plan the
contractor never formally accepted would need one tap on "accept" before its next
milestone. I'd have the migration count a plan as accepted if work on it had
already started.

**What I need from you:** OK to require acceptance?

---

## S · A started job has no way out when one side stops

**Decided 11 Sep 2026:** a moderator settles it.

Two reviewers found the same dead end from opposite sides:

- **The contractor starts a milestone and disappears.** The customer can't finish
  the project (milestones unpaid), can't remove the milestone (started), can't
  approve it (never submitted), and can't un-hire (work has started).
- **The customer stops paying after the contractor submits.** The contractor is
  owed, and nothing can close the job.

Each refusal is right on its own. Together they leave no exit, and the error
messages promise "a dispute to resolve" when nothing in the system can resolve
one. No moderator action can cancel or settle a started job, and the complaints
register records an outcome without touching the plan.

| option | what it means |
|---|---|
| **A moderator settles it** (my recommendation) | an action tied to a complaint that either cancels the job with a written record, or closes it at an agreed amount |
| **Automatic after inactivity** | e.g. the customer may cancel if the contractor hasn't moved anything for N days; the contractor may escalate if a submitted milestone waits N days |
| **Both** | inactivity escalates the job into the moderator's queue |

**What I need from you:** which, and for the automatic kind, how many days.

---

## R · The tests that guard the live Firebase rules are run by nobody

**Decided 11 Sep 2026:** add the emulator job to CI.

`firestore.rules` is the whole security layer of the app people use today, and
`backend/rules-tests/` has twenty-five test suites for it. Nineteen of those need the
Firebase emulator, and they run only when someone runs them by hand: CI runs the
other six, and the pre-push hook only checks that the files parse. The CI file
already says so — «a gap, named rather than hidden» — and expects it to close in
Phase D, when the suites move to the new API.

Until then the rules keep changing (item K is a rules change waiting on you),
and a change that breaks one of those nineteen guards can ship with every check
green.

| option | cost |
|---|---|
| **Add an emulator job to CI** (my recommendation) | a few minutes of GitHub Actions per push |
| **Run `npm run test:all` in `backend/rules-tests/` by hand** before every rules deploy | nothing, until the one time it's skipped |

**What I need from you:** yes or no to the CI job. The minutes are free on a
public repository and count against the monthly allowance on a private one.

---

## Q · A plot of land has to say whether it's new or used

**Decided 11 Sep 2026:** buildings and units only.

The property form asks every listing for its condition — new, used, under
construction, or shell (عظم) — and won't submit without an answer. That's right
for a flat or a villa. It's wrong for the seven types that have no condition:
the five kinds of land, parking (موقف / كراج) and advertising space (مساحة
إعلانية). An honest seller of a plot has to pick an answer that isn't true.

It happens because the form adds the same shared questions to every property
type (`mobile-app/lib/data/properties/property_schema.dart`, lines 1093 and
1128).

**What I need from you:** which types should be asked. My suggestion: buildings
and units yes; land, parking and advertising space no.

---

## P · A blocked person can keep sending messages to whoever blocked them

**Decided 11 Sep 2026:** refused openly.

When someone blocks another person today, the thread disappears from their list
and they stop getting notifications — but the blocked person can still send
messages into that conversation. Those messages are stored, counted as unread,
and all reappear the moment the block is lifted. The Firebase app has the same
gap, so this isn't new, but the new system is the first place it can actually be
closed.

| option | what the blocked person experiences |
|---|---|
| **Silently not delivered** | Their message looks like it sent, but it never reaches the other person. This is WhatsApp's approach, and it doesn't tell the blocked person they've been blocked. |
| **Refused openly** | Sending fails with a message saying they can't message this person. Clearer, but it reveals the block. |

**What I need from you:** silent or refused. The rest of the fix is the same
either way.

---

## O · 620 old "goods" will arrive in the new system marked approved — but nobody ever reviewed them

**Decided 11 Sep 2026:** keep them approved, as they are, with no migrated label. The seller's name and image come from the seller's account rather than copies on the listing, and images are stored as keys.
The name already does: a listing links to its seller's account, and the goods' own copy of the name was never loaded. The image addresses are still the old Firebase links in every loader, so rewriting stored image addresses to storage keys is to build, for all images rather than only these.

When the old goods section was moved into the marketplace, the one-off
migration was run with its "mark everything approved" switch on. That tool's own
default is "pending", and its own comment warns that seeding the marketplace as
approved "would poison" it. So in Firebase today, 620 listings carry an approval
no moderator gave — they share one identical "reviewed" time, with the reviewer
recorded as `migration`.

The new system copies that faithfully, so those 620 would arrive looking exactly
like listings a moderator approved. That matters because a feed full of reposted,
unreviewed goods is part of why App Review once read the app as a classifieds
aggregator.

| option | what it means |
|---|---|
| **Load them as pending** | They go into the moderation queue and appear only once someone approves them. Honest; a backlog of about 620 to review. |
| **Keep them approved, labelled** | They stay live but are marked as migrated rather than reviewed, and a check ensures an "approved" listing with no reviewer is always one of these. No backlog; the feed keeps content nobody vetted. |

**What I need from you:** pending or labelled.

---

## N · Can a customer review a contractor before any work is done?

**Decided 11 Sep 2026:** a review opens once work is in progress, meaning after the contractor accepted the plan and work started, not on the day of the hire.
**Superseded 12 Sep 2026 by AI. This rule is no longer in the database.** **AI was superseded in turn on 9 Nov 2026 (the owner's item 13, migration 0389): a review opens once the hire has ended — completed, or cancelled — for both sides. The veto AI removed is partly back: a project with a payment schedule completes only when its last milestone is paid, so a contractor who stalls a started schedule also delays the review, until it is cancelled or settled.** Building it surfaced the consequence: accepting the payment schedule is something only the CONTRACTOR can do, so a contractor who never accepted could never be reviewed at all, and the veto sat with the person the review would be about. That went back as AI, and the answer was that reviewing opens once the customer hires them — an act the contractor cannot withhold. The timing clause is gone from the review gate; what remains is the composite foreign key (you may only review someone you were hired with, for that job) and the cancelled-hire refusal.
**29 Sep 2026 — the app now follows AI too (rev, H6-2 F1).** The database followed AI from 12 September, but the app had kept the Firebase app's older gate: both review screens offered a review only once the project was مكتمل, so a customer's one road to reviewing a contractor who never finished was to mark a job done that was not. Since H6-2's fix the review is offered from the hire, finished or not, on the contractor's profile and on the project page, in both builds (Firestore's rule, too, asks only for the hire). The website's form already asked only for the hire; its empty-list line said «بعد إتمام مشروع» and now says «بعد قبول عرضه على مشروعك». AI is back on the decisions page as a confirmation, with keeping review-on-hire as the default, because the answer came in conversation.
Three things here are mine to flag rather than yours to answer. The answer came in conversation and not on the decisions page, so the page still shows AI unanswered and N answered «Wait for completion». The page's own AI item also still says N's rule is "built and working", which it is not. And the rule now built is **not one of the three options AI offered you** — not the moderator one, not "when the first milestone moves", not "leave it" — so the page is stale rather than merely unanswered, and AI needs re-putting with what was actually built as an option. Repeating one thing AI already raised: on the register you ticked «Wait for completion» while your note beside it said «customer can review after the project accpetance not done, if the work in progress», and I built the note rather than the tick.
One consequence of the old rule is narrowed rather than removed (`mokawlon-3a`, who measured the readers rather than reading one file): editing a payment milestone still clears the contractor's agreement. That no longer costs anyone a review, but it does still stop the contractor starting their next milestone, and neither side is told. That is decision T working as intended; whether the silence is intended is a separate question, and it belongs to T rather than here.

Today a customer can leave a review — including one star — on a hire the day it
starts, before the contractor has done anything. Reviewing twice for one job,
reviewing yourself, and reviewing someone you never hired are all already
refused; this is only about *when*.

| option | what it means |
|---|---|
| **Keep it (current)** | A review can be written as soon as someone is hired. Simple, and lets a customer warn others about a contractor who never shows up. |
| **Wait for completion** | A review can only be written once the job is marked complete. Stops a customer punishing a contractor before work starts; but a contractor who vanishes never reaches "complete", so they could never be reviewed. |

**What I need from you:** keep it, or wait for completion. Nothing is blocked on
the answer.

---

## K · Every contractor's quote is readable by anyone — live, in production, today

**Decided 11 Sep 2026:** not yet. No live deploy.

**This one is not about the new system. It is the Firebase app your users are on
right now.**

`firestore.rules` lines 610–611 and 1171–1172 both say `allow read: if true` for
quotes. So anyone — a signed-out visitor, or a competing contractor — can read
every other contractor's offer, including the price and cost breakdown, straight
from the database using the website's public connection settings. The app's
screens don't show it; the database does.

A reviewer found it by reading the rules, and deliberately did **not** test it
against real users' bids. The fix is small: limit reads to the contractor who
quoted, the customer who asked, and moderators — which is exactly what the new
Postgres schema already does.

**What I need from you:** permission to deploy the rules change to production.
I haven't, because it changes live behaviour for real users. Say the word and
I'll prepare it and walk you through the deploy.

---

## L · Account deletion doesn't work in the new schema for most real users

**Decided 11 Sep 2026:** block, then tombstone: a soft delete that stamps `deleted_at`, and the record is never removed.
A reviewer found the same day that neither a deletion nor a suspension reached the person's sessions, so both will end every session and refuse sign-in. Asked who may suspend, the owner chose moderators, with a reason and an optional end date, recorded, and never an account they are party to. And a deleted account's phone number stays with the deleted record: the same number cannot sign up again.
Built with it (`mokawlon-e6`, `mokawlon-2f`): a number held by a deleted account meets the same words as any number that cannot register, with a way to reach support, and never learns that the number had an account here, because that is the previous holder's business. Carriers do reassign numbers, so a moderator can release a deleted account's number with a recorded reason; the deleted record keeps its history, and every open complaint naming the number is pinned to that record before the number moves.
Until the tombstone is built, nothing deletes an account: the app's plain delete was taken away on 11 September, because keeping every acceptance of the terms had already made it fail for everyone who accepted them (`mokawlon-2f`). So the tombstone has to land before the mobile app moves to this system: Apple requires an app that lets people create an account to let them delete it from inside the app (App Store guideline 5.1.1(v)).

In the new database, deleting an account fails for anyone who has ever sent or
received a chat message, moved or paid a payment milestone, negotiated a quote,
or acted on a complaint. Those histories were deliberately made permanent — they
are records — and "permanent" collides with "delete the account". Today's
Firebase app *can* delete accounts, so this would turn a working feature into a
broken one. Deletion is a right under Saudi PDPL, and Apple and Google both
require it.

| option | what it means |
|---|---|
| **Anonymise (recommended)** | "Delete" wipes the person's name, phone and details and marks the account deleted, but keeps the records — messages, payments — with the author shown as a deleted user. The database already has the columns for this. Records stay intact for disputes and regulators. |
| **Let deletion reach the records** | The permanent-record rules make an exception when an account is being deleted, and those rows are removed or detached. Cleanest for privacy; loses history a dispute might need. |
| **Block, then tombstone** | Records can't be deleted, and deleting an account marks it rather than removing it. Close to the first option, stricter. |

**What I need from you:** which one. I recommend anonymising.

*A note for whoever builds it, from a reviewer:* the tempting shortcut —
letting the permanent-record rule allow changes whenever they arrive as part of a
cascade — is not safe. An ordinary user deleting their own payment plan also
cascades into those records, so it would reopen exactly what the rule protects.
Either anonymise, or route deletion through one dedicated function that marks the
transaction as a deletion.

---

## M · A sponsored ad has no licence check

**Decided 11 Sep 2026:** acceptable for launch.

Sponsored ads aren't charged for, have no category limit, and have no field for
the REGA advertising licence that property adverts require. So only a
moderator's eye stops someone running a property advert as a sponsored ad
without a licence. That may be fine for launch.

**What I need from you:** is that acceptable for now, or should sponsored ads be
barred from property content (or require the same licence)?

---

## J · A customer un-hires a contractor who has already started work

**Decided 11 Sep 2026:** refuse, which is the current default.

**27 Nov 2026, the owner: the payment plan is removed, and its rows are kept** («the payemnt plan remove it , but keep the
notifcations as they are»). Gone from the app (D3), the API (D4) and the database's doors (0544, D5); every plan row and every
notice it sent stays. Since 0544 a kept plan row holds up no un-hire, and a re-hire leaves it where it was.

A customer can approve a contractor's quote and later un-approve it. Until now
nothing stopped that after the contractor had begun the payment plan. A peer
review showed what followed: the un-hired contractor kept moving milestones and
was paid, the next contractor hired inherited the plan, and the platform credited
the finished job to the wrong person.

I've closed the part that isn't a judgement call — a contractor who is no longer
hired can't act on the plan at all. The rest is a business rule about disputes
and money, so it's yours:

| option | what happens |
|---|---|
| **Refuse (the current default)** | Once any milestone has started, un-hiring is refused. The customer has to resolve it with the contractor, or through support. Simple, protects money already moving, and easy to loosen later. The cost: a customer whose contractor walks off mid-job can't replace them by themselves. |
| **Allow, and reset** | Un-hiring is allowed at any point. Unpaid milestones reopen for the next contractor; paid ones stay recorded against the contractor who was paid. Lets a customer replace someone who abandoned the job, but needs careful handling of money already released. |

I chose **Refuse** because it's reversible — switching to the other breaks
nothing already built. One word from you and I'll change it.

---

## F · Someone with a complaint against them asks to delete their account

**Decided 11 Sep 2026:** refuse while a complaint is open.
Asked the same day whether a complaint nobody has reviewed yet should count, since anyone can file one without an account and could keep one open by re-filing: yes, any open complaint blocks the deletion, reviewed or not. The owner accepted that trade. A complaint about content counts against the content's owner (`mokawlon-2f`).
Built with it, so the refusal is an answer rather than a wall (`mokawlon-e6`): the person is told that a complaint about them is open and by when the register has to close it; a deletion blocked this way puts those cases in front of a moderator, grouped by account, so a run of re-filed complaints is closed as duplicates in one pass; and once they are closed the deletion goes through.

Right now they cannot, and nobody decided that.

Your terms promise people they can delete their account. The complaints register
has to keep a record of what was filed and against whom — that is what REGA is
asking for. Those two collide, and today the collision is settled by an accident
of how two unrelated rules were written: deleting the account tries to blank the
name on the complaint, a separate rule says the filed record may never change,
so the whole deletion fails. I reproduced it.

The outcome is probably the right one. A register whose subject can erase
themselves out of it is a register with a hole in it. But nobody chose it, and
the person pressing «حذف الحساب» gets a database error rather than an answer.

| your answer | what happens |
|---|---|
| **refuse while a complaint is open** | what happens today, but said properly: the app explains it and names the case, and deletion works again once every complaint naming them is closed |
| **let them go; the register keeps the phone number** | the account is deleted, the complaint keeps naming them by number rather than by account. The schema was built for this — the phone is stored beside the link precisely so the register keeps a handle when the account goes. Nearly free |
| **let them go and anonymise the complaint too** | a clean erasure, and the one I think REGA would refuse, because the register would stop identifying who a case was about |

I would pick the second if a lawyer has not told you otherwise, and the first if
you would rather nothing about an open case can move. Either way it should be
your answer and not a trigger's. (`mokawlon-90` found it.)

**This is not urgent.** It cannot happen before there are complaints in
Postgres, which is after cutover. But it is cheaper to decide now than to
discover during a support conversation.

---

## H · The demo numbers are real accounts, and they are the one weak spot

**Decided 11 Sep 2026:** existing accounts, left as they are.

The app stores will not review an app they cannot log into, and a reviewer in
California cannot receive a Saudi SMS. So a few phone numbers are configured to
accept a fixed code with no waiting between tries — otherwise a reviewer hits
the sixty-second cooldown and fails the app.

Those numbers are ordinary accounts in your public contractor directory. So the
one thing on the platform with a deliberately weakened rate limit is a real
login, for a real listed person, that anyone can find.

**This was already a hole once, and it was already fixed once.** The Firebase
code has a comment saying exactly this — a demo number "could be guessed at
without limit, and a hit minted a session for a real, listed account" — and it
was closed by counting the guesses. The rewrite carried across the part that
creates the hole and not the part that closes it. It is closed again now, at
thirty guesses a day, the same number as before. But a six-digit code guessed at
thirty times a day is still the softest target you have, and it is soft on
purpose.

**What I need from you**, whenever the app build is next prepared:

| | |
|---|---|
| **the numbers** | which phone numbers should be demo accounts, and what code each answers to |
| **and ideally** | whether they can be accounts created FOR review rather than real contractors' accounts |

The second is the one worth a minute. If a demo number belongs to a purpose-made
account with nothing in it, a successful guess gets somebody an empty profile.
If it belongs to a working contractor, a successful guess gets somebody that
contractor's projects, messages and phone number. Same weak spot, very different
loss, and it costs nothing to pick the first now.

I have left the list empty rather than guessing. Nothing is a demo account until
you say so, and the list is stored where only the database owner can read it —
the set of numbers that skip the rate limit is worth as much to somebody
attacking you as it is to a reviewer. (`mokawlon-90` found the missing counter;
`mokawlon-3a` said this half belongs in front of you rather than in a commit.)

---

## G · What is the reporting side of the platform allowed to see?

**Decided 11 Sep 2026:** the money and the public boards.

There is a separate, locked-down database login for reporting — it can read and
never write, and it is the one a dashboard would use. It turns out to hold
permission on a lot it cannot actually read: seventeen views, and twelve tables
where the permission could never have returned a row. None of it was decided;
it came from a default that hands out read access to everything.

I have taken away the twelve that were pure accident. The seventeen views are a
question, because some of them are things you would obviously want measured —
live listings, live properties, the contractor directory, the public complaints
register.

**The part that would actually cost you money.** Reporting can read
`applications.price` — the price a contractor quoted and the customer accepted.
It cannot read `project_plans.paid_amount` — the money actually released through
the milestones. Somebody building a revenue number will use the first, because
it is right there and looks like the answer. Those two figures agree while
everything is going well and separate exactly when it is not: a project that
stalls at milestone two shows its full quoted value as revenue forever.

The same shape twice more: cancellations are unmeasurable (only completed jobs
are readable, so the cancellation rate silently reads as zero), and so is where
projects stall.

| your answer | what happens |
|---|---|
| **reporting sees the money and the boards** | I open up the seventeen views and the three numbers, and add a small summary table so no dashboard needs the raw per-project rows. Most work, and the only one where a revenue figure is right |
| **reporting sees the public boards only** | listings, properties, ads, the directory, the complaints register. No money, no per-project data. I delete the permissions that cannot be used so nothing looks available that is not |
| **leave it shut** | reporting stays on counts and catalogues. Cheapest, and it means any revenue question is answered by hand out of the main database |

I would pick the first, and it is the only one of the three where the number on
a dashboard means what it says. But it is your call what the platform measures,
and it is not urgent — nothing reads this until there is a dashboard.
(`mokawlon-90` found it, and the sharp version of the warning is theirs: the
risk here is not a missing dashboard, it is a confident wrong one.)

**Not built yet, and one constraint on building it (16 Sep 2026, `mokawlon-84`).**
The two property and listings boards (`properties_live`, `listings_live`) carry the
advertiser's phone number and, for properties, the national address and the map pin —
the detail page needs them. Reporting is deliberately refused those columns, which is
why it still cannot read either board even though the permission on the board is
there. So "reporting sees the boards" will be built as separate reporting views that
leave the contact columns out — never by giving reporting the phone number. Until
then the unusable permission stays in place, pinned by a test, because your answer
is to open these boards, not to remove them.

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
> | Step 8 · the restore drill | run end to end against real pgBackRest and MinIO once, before the migration existed. Everything added to it since — the row-count floor, the bound on how far SHORT it landed, the mechanism-only first run — has been tested only against a stand-in, and half of what that one real run proved expired when the migration changed what its dates mean |
> | Step 10 · the alert path | both failure paths run; a real delivery never made |
>
> **A provisioning script failing partway through is an ordinary outcome, not
> something you did wrong.** If it dies on line 40 of a fresh Ubuntu box, that
> is the script meeting reality for the first time. Paste the error and I will
> fix it. Do not work around it — a workaround produces a box nobody can
> rebuild, including us.
>
> This is the same table `backend/infra/README.md` keeps for engineers. It belongs here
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
./backend/infra/scripts/provision-db.sh

# on the store box
./backend/infra/scripts/provision-store.sh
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

**This one has moved up the list, and here is why.** Three defects have been
found in this script by reading it, after it was written and after the parts of
it that could be tested were tested:

- a check that guarded against restoring *too little* read its floor out of
  `OPS.md`, a file you write notes in. An incident note reading
  "restored a subset by hand: accounts 12" set the bar to 9, and a restore
  bringing back 10 of 3,000 accounts would have passed. It did not error — it
  quietly lowered the bar, which is worse.
- a check that guarded against restoring *too little of the day* ran after the
  script had already shut the database down, so it never ran at all. When its
  query failed, it counted that as a pass. Every drill would have written
  PASS on a check that could not fire.
- the target you type was only ever checked for being a real date if the
  restored database had rows in it.

- and the check against restoring too little could not fire on the one drill
  that matters most: the first one on a fresh box, where there is no history to
  compare against. That is the run that licenses the whole migration. It now
  asks the live database how many accounts existed at the instant being
  restored to, and holds the restore to that — so the first drill is the
  strongest rather than the weakest. You don't have to do anything for this;
  it just needs the live cluster reachable on 5432, which it will be.

All four are fixed and the fixes are tested. But they were found by tracing the
script by hand, and that does not scale. **The drill has still never been run
once end to end on a real box, and it is the half of this system with a parser
in it.** Everything else here waits behind it anyway, so running it is the
cheapest thing on this page.

It now writes two files: `OPS.md`, which is yours to read and annotate freely,
and `drill-history.tsv` beside it, which is the drill's own. Nothing you write
in `OPS.md` can move the bar in either direction any more. Don't hand-edit the
`.tsv`.

**What the first run will say.** The database exists by then and the schema does
not — the migrations are the next phase and this drill is its gate — so the
first run proves the mechanism only: that a backup restores, comes up, and lands
on the instant asked for. It prints that plainly and records the row as
`mechanism only`. That is the right result, not a half-failure. Send me the
line. The row-count checks begin at the drill after the migrations, and from
then on a restore that comes back without the schema is reported as the failure
it is rather than as an early box.

---

## 9 · Rotate the remaining credentials

All four have been exposed or shared:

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

**Decided 11 Sep 2026:** ask Unifonic and Msegat for prices first.

**Which Saudi SMS provider.** OTP now goes out over WhatsApp through Appsender,
with SMS as the fallback for people who don't use WhatsApp. Firebase's SMS
channel is being removed, so something has to replace it.

Candidates are Unifonic and Msegat. Both are Saudi, both need a business
account and sender-ID registration, and **neither publishes pricing** — you
have to ask. Worth starting now because sender-ID approval takes days, and it
blocks Phase D, not Phase 0.

---

## What happens on my side

While you work through these I am building `backend/etl` — the code that reads
every Firestore collection and loads it into Postgres, with the verifiers that
refuse to let a load complete if a single row went missing. That needs no
server, so the two tracks run in parallel.

Phase 0 is the gate before the ETL is pointed at **production** data. It is not
a gate on writing it.
