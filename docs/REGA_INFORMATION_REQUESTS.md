# REGA's requests for an advertiser's details — the procedure

REGA's advertising rules (2026), Article 8(10): when the Real Estate General Authority (الهيئة العامة للعقار) asks about
an advertisement or an advertiser, the platform hands over what it holds **within two working days**. This page is how.
It closes B-10 and E-1 in [REGA_LAUNCH_CHECKLIST.md](REGA_LAUNCH_CHECKLIST.md) and P2-16 in
[REGA_MASTER_PLAN.md](REGA_MASTER_PLAN.md).

**Who handles it:** the owner (decided 8 Dec 2026). The contact for the file given to REGA, taken from this repository's
documents (the owner, 8 Dec 2026: «you can find the company details in the docs of this project»):

| | |
|---|---|
| المنشأة | مؤسسة فوز المدنية ([docs/company/](company/README.md)) |
| الرقم الوطني الموحد | 7055348895 |
| المسؤول عن طلبات الهيئة | السيد بدير (المالك) |
| البريد الإلكتروني | alsaidbedir@gmail.com (the contact email in [APPLE_DEPLOY.md](APPLE_DEPLOY.md)) |
| الجوال | +966559020008، +966539783865 (the support numbers the app's «تواصل معنا» lists) |

## The steps

1. **A request arrives.** Accept it only through REGA's official channels: an official letter or email from REGA, or REGA's
   own platform. A WhatsApp message, a call or a personal email is not a request: ask for it through the official channel.
2. **Write down the day it arrived.** The two working days start then (Sunday to Thursday; official holidays do not count).
3. **Find what it names:** an advertisement (its link, or its ad licence number, رقم ترخيص الإعلان), a FAL number, or a
   phone number.
4. **Run the lookup** from your Mac (it runs on the server; nothing is installed on the Mac):

   ```bash
   ssh root@130.94.59.228 "cd /opt/mkstage && bash box.sh authority-lookup '<REGA reference>' '<your name>' <kind> '<value>'" > rega-request.txt
   ```

   `<kind>` is one of:

   | kind | `<value>` |
   |---|---|
   | `ad_licence` | the ad licence number, e.g. `7200000045` |
   | `ad` | the ad's link, or the last part of it, or its id |
   | `fal` | the FAL number |
   | `phone` | the phone number, in any form (`+9665…`, `05…`) |
   | `account` | an account id (from an earlier report) |

   Example: `bash box.sh authority-lookup 'REGA-2027-0153' 'السيد بدير' ad_licence 7200000045`.
   (On the production server, the same command with that server's address and folder.)
5. **Read `rega-request.txt`.** For each account found it holds: the account's name and the name from Nafath, the ID
   number, the phone (and the previous one), the date they joined, whether the account is deleted or suspended, their FAL,
   every property ad (title, type, city, price, area, licence numbers, contact phone, status, dates, text), and every
   licence check made at REGA. «لم نجد أي حساب» means nobody here matches: say exactly that in the reply.
6. **Send it only to REGA, only through the channel the request came from**, quoting REGA's reference. Never send it to
   anyone else, and never by WhatsApp.
7. **Keep REGA's request and your reply** (the email or the letter) with the date sent. Then delete `rega-request.txt`
   from your Mac: it holds a person's ID number.

## What the system keeps

* Every lookup is logged in the database (`authority_requests`, migration 0560): REGA's reference, who ran it, what was
  looked up, which account it returned, and when. The log is never edited or deleted.
* Only the database owner can run the lookup or read the log. The app, the worker and analytics cannot.
* The ID number is opened only on the server, by the key the API holds; it is never stored opened anywhere.
* The person is **not** told that their details went to REGA: a request can be part of REGA's inquiry (the owner,
  8 Dec 2026, asked whether the person is told: «no»).

## If something goes wrong

* `usage: …`: one of the four values is missing. Each value goes in quotes.
* «تعذّر فتحه»: the ID number could not be opened on that server. Run it on the server the person signed up on.
* REGA asks for more than this report holds (for example the messages of a chat): that is a new request. Answer within
  the two days with what is here, and say what will follow and when.
