# What to do when personal data leaks

The plan for the day someone gets personal data they should not have. It is
written for the owner of مؤسسة فوز المدنية, the controller of Mokawlon's data,
and for whoever is helping on the day. Legal audit issues 17 and 30, 11 December
2026. This is research, not legal advice: a Saudi lawyer should confirm it
before launch.

## What counts

A leak is any loss of personal data, any disclosure of it, and any access to it
by someone who should not have it. That includes a leak by a provider working
for us, a laptop or phone lost with the data on it, and a key or password that
reached someone it should not have.

The data we hold: phone numbers, names, the Nafath identity record, verification
documents, complaint files, chat messages and chat photos, project locations,
contact numbers on adverts, licence numbers, and the addresses and devices kept
with sign-ins.

**When in doubt, treat it as a leak.** A draft amendment to the regulation
(consulted on October to November 2026) would make every leak reportable to
SDAIA, harmful or not.

## The clock starts when we know

The legal clock runs from the moment we **learn** of the leak, not from when it
happened. A provider who tells us late uses up our time.

| When | What | Rule |
|---|---|---|
| At once | Stop it: block the account, change the key or password, close the door it went through. Start the incident record (below). | PDPL Implementing Regulation Art. 24(3) |
| Within 72 hours | Report to SDAIA on the National Data Governance Platform, <https://dgp.sdaia.gov.sa>, if the leak can harm the data, the people it belongs to, or their rights. | PDPL Art. 20; Implementing Regulation Art. 24(1) |
| Within 3 days | Tell the Ministry of Commerce and the people affected: what leaked, how far it reached, what it may cause, and what we did. | E-Commerce Regulation Arts. 5(2) and 18(2)(ز) |
| Without undue delay | Tell each affected person in plain Arabic if the leak can harm them (template below). | Implementing Regulation Art. 24(5) |

The Ministry's 3 days and SDAIA's 72 hours run side by side, so **do both
within 72 hours**.

**What the SDAIA report says** (Art. 24(1)): what happened, its date and time,
how it happened, and when we learned of it. It also gives:

- which kinds of people and data were affected, and about how many;
- the risks, and what we did and will do;
- whether and how the affected people will be told;
- who to contact.

If something is not known at 72 hours, send what is known now and the rest as
soon as possible, with the reason for the delay (Art. 24(2)).

## The incident record

Keep one record per leak (Art. 24(3)). It holds:

- the time we learned of it, and how;
- what happened, and the data and people affected;
- each report sent to SDAIA and the Ministry, and each notice sent to a person;
- everything done to stop it and fix it, with its proof;
- what each provider involved told us.

The record holds personal data. **Keep it outside this repository**, in the
establishment's own private files, and never paste it into a commit, an issue
or a chat with an agent.

## The notice to an affected person

```
تنبيه من منصة مقاولون
في [التاريخ] علمنا أن [ما حدث بكلمات بسيطة].
البيانات التي تخصك وقد تأثرت: [البيانات].
ما فعلناه: [الإجراءات].
ما ننصحك به: لا تعطِ رمز الدخول لأحد، فلن نطلبه منك أبدًا، واحذر من أي رسالة أو مكالمة تدّعي أنها منا. [نصيحة تخص هذه الحادثة إن وُجدت].
للتواصل معنا: حسابي ← الإعدادات ← تواصل معنا.
مؤسسة فوز المدنية (الرقم الوطني الموحد 7055348895)
```

## Prepare now, before it is needed

These are not done yet.

1. **SDAIA platform access.** Register the establishment on the National Data
   Governance Platform, with a person authorised to act for it (a valid power of
   attorney if it is not the owner). SDAIA gives 5 days to answer a
   notification, so this person must be reachable.
2. **The Ministry's channel.** Confirm with counsel how a leak is reported to the
   Ministry of Commerce, and write the channel into this file.
3. **Providers tell us fast.** Ask each provider that handles our users' data
   to tell us of a leak at once: Google (sign-in SMS and Android push), Apple
   (iPhone push), Mapbox (maps), Appsenders and WhatsApp (sign-in codes), and
   the Riyadh server's host. (Implementing Regulation Art. 17 requires a
   processor to tell us without undue delay.)
4. **A way to notify many people.** The app has no tool to send one notice to
   many accounts. Until it has one, notices go out through a one-off server
   script, written and reviewed on the day.
5. **Know when someone reads the data.** We record who opens a verification
   document. Nobody records who opens a complaint file or the review queues
   (issue 30). The server alert has never delivered a message (see
   `backend/infra/README.md`).

## Sources

- PDPL, English: <https://misa.gov.sa/app/uploads/2025/08/PersonalDataProtectionLaw.pdf>
- PDPL and its Implementing Regulation, Arabic compiled text: <https://qadha.org.sa/files/shares/%D9%86%D8%B8%D8%A7%D9%85%20%D8%AD%D9%85%D8%A7%D9%8A%D8%A9%20%D8%A7%D9%84%D8%A8%D9%8A%D8%A7%D9%86%D8%A7%D8%AA%20%D8%A7%D9%84%D8%B4%D8%AE%D8%B5%D9%8A%D8%A9%20%D9%88%D9%84%D9%88%D8%A7%D8%A6%D8%AD%D9%87%20%D8%A7%D9%84%D8%AA%D9%86%D9%81%D9%8A%D8%B0%D9%8A%D8%A9.pdf>
- E-Commerce Law and Regulation, Arabic compiled text: <https://qadha.org.sa/files/shares/%D9%86%D8%B8%D8%A7%D9%85%20%D8%A7%D9%84%D8%AA%D8%AC%D8%A7%D8%B1%D8%A9%20%D8%A7%D9%84%D8%A5%D9%84%D9%83%D8%AA%D8%B1%D9%88%D9%86%D9%8A%D8%A9%20%D9%88%D9%84%D8%A7%D8%A6%D8%AD%D8%AA%D9%87%20%D8%A7%D9%84%D8%AA%D9%86%D9%81%D9%8A%D8%B0%D9%8A%D8%A9.pdf>
- How notifications reach SDAIA, and the 5-day reply: <https://cms.law/en/are/legal-updates/new-sdaia-rules-and-guidelines-published-as-ksa-s-personal-data-protection-framework-is-now-enforceable>, <https://www.clydeco.com/en/insights/2026/03/enforcement-of-the-saudi-pdp-law>
- The draft amendment: <https://www.clydeco.com/en/insights/2026/10/sdaia-publishes-draft-amendments-to-the-pdpl>
