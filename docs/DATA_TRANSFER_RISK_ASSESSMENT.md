# The companies that receive our users' data, and the risk of sending it abroad

This is the written record the data law asks for: which companies handle Mokawlon's personal data
for us, what each one receives and where, and whether sending it outside the Kingdom is acceptable.
It is written for the owner of مؤسسة فوز المدنية (الرقم الوطني الموحد 7055348895), the controller of
Mokawlon's data, to keep on file and show SDAIA if asked. Legal audit issue 24, 12 December 2026.
This is research, not legal advice: a Saudi lawyer should confirm it before launch.

It covers the new version: the app, the website's new build and the server in Riyadh. The list
matches section «ثالثًا: مع من تتم المشاركة» of the privacy policy; if one changes, change the other.

## What the law asks

- **A written agreement with every company that handles data for us** (PDPL Art. 8; Implementing
  Regulation Art. 17). It must state the purpose, the kinds of data, how long, that the company tells
  us of a leak without undue delay, whether foreign laws reach the company, and who it passes data
  on to. We must check on each company from time to time.
- **Sending data abroad** (PDPL Art. 29; the Transfer Regulation, amended 1 September 2024). It is
  allowed only for a listed purpose, with the minimum data, and without harm to national
  security. One of these must also be true:
  - the country is on SDAIA's list of adequate countries. **No list had been published** in any
    source found, the latest from 2026;
  - a safeguard is in place: SDAIA's own standard contractual clauses, used **unchanged**, or
    binding common rules, or a certificate. A safeguard needs a written risk assessment before
    the transfer; this file is that assessment;
  - where no safeguard can be used, a narrow exemption applies, among them a transfer needed to
    perform an agreement with the person whose data it is.
- **Tell the users** who receives their data and whether it leaves the Kingdom (PDPL Art. 13(4)).
  The privacy policy does this.

## Who receives what

| # | Company | What it does for us | What it receives | Where |
|---|---|---|---|---|
| 1 | LightNode (`LIGHT NODE LIMITED`) | Runs the server: database, photos, files, the app's server | Everything we hold | Riyadh, in the Kingdom. The country the company is registered in is still to be confirmed |
| 2 | Google: Firebase Cloud Messaging | Delivers notifications to phones | The phone's notification token; each notification's title and text, which can hold a sender's name, up to 120 characters of a chat message (kept by the owner's decision, 12 Dec, issue 22) or an advert's title; the notification's kind and record numbers. No phone number | Outside the Kingdom (US, and Google's global network) |
| 3 | Google: Firebase Authentication | Sends the sign-in code by SMS, only when the person picks SMS instead of WhatsApp | The phone number. Google keeps its own record of the number and the times it was checked | Outside the Kingdom (US; no region can be chosen) |
| 4 | Google: reCAPTCHA (website only) | Checks the visitor is not a program before an SMS code is sent | The browser's IP address and type, and how the visitor uses the page | Outside the Kingdom |
| 5 | Apple: push service | Delivers notifications to iPhones, passed on by Google's service (row 2) | The notification token and the notification's text | Outside the Kingdom |
| 6 | Mapbox | Maps and address search in the app and the website | Straight from the device: the IP address, the map area shown, the address typed into the map search, the coordinates of a saved place when its satellite picture is shown, and a random number the map keeps to count its loads. No name, no phone number | Outside the Kingdom (US; Mapbox hosts on Amazon Web Services, USA) |
| 7 | The WhatsApp code company (Appsenders) | Sends the sign-in code and the other codes by WhatsApp | The number the code goes to and the code's message. WhatsApp (Meta) carries the message to the phone | **Unknown**: the company publishes no name, country, terms or privacy page (issue 71) |
| 8 | Nafath (النفاذ الوطني الموحد) | Checks a person's identity | The national ID or iqama number typed in; it returns the result and may return the name | In the Kingdom. A government identity service, not a company working for us. Until its keys arrive, a stand-in answers on the test server and nothing reaches Nafath |
| 9 | Saudi Business Center (website only) | Shows the «متجر موثّق» seal | What any page a browser opens receives: IP address, browser type and language, our site's name | In the Kingdom. It acts for itself, not for us |

What leaves the Kingdom is rows 2 to 7. Nothing else does: the national ID goes only to Nafath, in
the Kingdom. Verification documents, complaint files, chat history, photos, contact numbers and
licence numbers stay on the server in Riyadh. The app has no analytics, no crash reports and no
advertising network.

## The risk assessment (rows 2 to 7)

Set out as SDAIA's risk assessment guideline of February 2025 orders it.

1. **Purpose and basis.** Each transfer performs the service the person asked for: a notification
   they are owed, a sign-in code they requested, a map they opened. That is the purpose the law
   names as performing an obligation to which the person is a party (PDPL Art. 29(1)(c)). *For the
   lawyer to confirm.*
2. **Nature and scope.** Continuous, and for every user who uses the feature. None of it is
   sensitive data under the law: no health, no religion, no ID numbers, no documents.
3. **Minimum data.** Each company gets only what its job needs (the table). One item goes beyond
   the minimum: the text of a chat message in its notification, kept on the owner's decision of
   12 December 2026.
4. **Safeguards.** None of these companies offers SDAIA's clauses. The agreements Google (Firebase
   Data Processing and Security Terms) and Mapbox (its Data Processing Addendum) publish use the
   European Union's standard clauses, and SDAIA's clauses count only unchanged. So until a company
   signs SDAIA's clauses, these transfers rest on the exemption in point 1, plus each company's own
   data terms and security. Mapbox publishes a SOC 2 Type 2 report.
5. **What could happen to a person.**
   - A phone number leaking from Google (row 3) or the WhatsApp company (row 7): unwanted messages
     or calls, and the person known to use Mokawlon. **Medium.**
   - A notification's text leaking (rows 2, 5): a name and part of a chat or an advert's title.
     **Low.**
   - Map searches and IP addresses (rows 4, 6): the places someone looked at. **Low.**
   - Likelihood: low for Google, Apple and Mapbox, which are large and audited. **Not known for the
     WhatsApp company**, which cannot be identified.
6. **What reduces it.**
   - Only the data in the table is sent.
   - A notification carries no phone number.
   - The sign-in code goes by WhatsApp unless the person picks SMS.
   - The server deletes its own sign-in records after 90 days (issue 26), but that does not reach
     Google's copy.
7. **Result.**
   - **Google, Apple and Mapbox:** the remaining risk is low to medium and acceptable once the
     steps below are done.
   - **The WhatsApp code company: not acceptable** until issue 71 is settled: no agreement is
     possible with a company that cannot be identified, and every code passes through it.

## What the owner does

Keep a copy of each agreement with the date, outside this repository.

| # | Step | Done on |
|---|---|---|
| 1 | Google: accept the Firebase Data Processing and Security Terms (<https://firebase.google.com/terms/data-processing-terms>), in the Firebase console's project settings if it offers them there, and save a copy. | |
| 2 | Apple: save the Apple Developer Program License Agreement in force, which covers the push service, with the date it was accepted. | |
| 3 | Mapbox: save its Data Processing Addendum (<https://www.mapbox.com/legal/dpa>) and its list of the companies it passes data to (<https://www.mapbox.com/legal/subprocessors>). | |
| 4 | LightNode: ask for its data processing terms and the country it is registered in; save its terms of service. REGA's platform application asks for a document from the hosting company too. | |
| 5 | Ask Google and Mapbox once, in writing, whether they will sign SDAIA's standard contractual clauses (controller to processor) unchanged. Keep the answer. | |
| 6 | The WhatsApp code company: issue 71. Until it is settled, this file records the risk as not accepted. | |
| 7 | Sign below. | |

**Accepted by:** ______________________ (for مؤسسة فوز المدنية) **Date:** ____________

## When to review

Every 12 months, and at once when a company is added or removed, when what a company receives
changes, when issue 71 is settled, when SDAIA publishes its list of adequate countries, or when the
draft amendment of the Implementing Regulation (consulted October to November 2026, which would add
a duty to store data in the Kingdom) comes into force.

## Sources

- PDPL, English: <https://misa.gov.sa/app/uploads/2025/08/PersonalDataProtectionLaw.pdf>
- PDPL, Implementing Regulation and Transfer Regulation, Arabic compiled text: <https://qadha.org.sa/files/shares/%D9%86%D8%B8%D8%A7%D9%85%20%D8%AD%D9%85%D8%A7%D9%8A%D8%A9%20%D8%A7%D9%84%D8%A8%D9%8A%D8%A7%D9%86%D8%A7%D8%AA%20%D8%A7%D9%84%D8%B4%D8%AE%D8%B5%D9%8A%D8%A9%20%D9%88%D9%84%D9%88%D8%A7%D8%A6%D8%AD%D9%87%20%D8%A7%D9%84%D8%AA%D9%86%D9%81%D9%8A%D8%B0%D9%8A%D8%A9.pdf>
- The amended Transfer Regulation and SDAIA's standard contractual clauses: <https://www.mayerbrown.com/en/insights/publications/2024/10/updates-to-saudi-arabias-personal-data-protection-regulations-sccs-guidelines-and-more>
- Transfers, safeguards and the missing adequacy list: <https://www.kslaw.com/insights/articles/international-personal-data-transfers-under-saudi-arabias-data-protection-law>
- SDAIA's risk assessment guideline: <https://www.clydeco.com/en/insights/2025/03/update-on-saudi-arabia-risk-assessment-guidelines>
- The draft amendment: <https://www.clydeco.com/en/insights/2026/10/sdaia-publishes-draft-amendments-to-the-pdpl>
- Firebase Data Processing and Security Terms: <https://firebase.google.com/terms/data-processing-terms>
- Mapbox Data Processing Addendum and its sub-processors: <https://www.mapbox.com/legal/dpa>, <https://www.mapbox.com/legal/subprocessors>
