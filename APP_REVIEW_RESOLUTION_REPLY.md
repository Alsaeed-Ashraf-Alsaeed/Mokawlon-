# Resolution Center reply — Guidelines 4.2.3(i) and 4.2.2

The reply to paste into **App Store Connect → the rejected submission →
Resolution Center**. This answers the rejection of 4 September 2026
(submission `cc0138db-e16a-416a-8355-12066fa91ede`, version 1.0 build 25,
reviewed on an iPad Air 11-inch M3), which raised two issues.

`APP_STORE_REVIEW_NOTES.md` §1 is the separate field a reviewer reads *while*
reviewing the next build. Send both: this reply, and a new build carrying the
updated notes.

The Resolution Center field caps at 4,000 characters and this block is ~3,370,
so it fits — measure after any edit with
`awk '/^```$/{f=!f;next} f' APP_REVIEW_RESOLUTION_REPLY.md | wc -m`.

---

## What was actually changed, and where

Both claims below are code in this build, not intentions.

| Rejection | Fix | Where |
|---|---|---|
| 4.2.3(i) — WhatsApp required to log in | SMS via Firebase Phone Auth, default; channel picker on sign-in and both sign-up screens | `phone_sms_auth.dart`, `otp_channel_picker.dart`, `exchangePhoneSession` in `functions/index.js` |
| 4.2.2 — "only offer services via phone and WhatsApp" | مراسلة (in-app chat) is the primary action on contractor profiles, goods listings and property listings | `each_worker_page.dart`, `full_good_page.dart`, `property_page.dart` |

## Verify before sending

- [ ] **The channel picker is visible under the phone field**, with رسالة نصية
      shown beside واتساب at equal weight. واتساب is preselected by choice, so
      the SMS option carries the whole 4.2.3(i) answer on its own: if it is
      ever hidden behind a menu, moved off this screen, or made less
      discoverable, the app is back exactly where it was rejected.
- [ ] **A real SMS actually arrives.** This is the one claim that cannot be
      checked from the repository — Phone Auth sends from the device. Test on a
      handset with a real number before submitting. If it does not arrive, the
      cause is almost always the APNs key still missing from Firebase, or Phone
      Auth not enabled under Authentication → Sign-in method.
- [ ] **مراسلة opens a conversation** from a contractor profile and from a
      product listing. Do not test it on a property: `properties` is empty in
      production, so that section shows its empty state and proves nothing.
- [ ] Demo sign-in still works on both channels — verified against production
      on 4 September 2026: a demo number asked for SMS answers `mode: "code"`,
      never `firebase`, so the fixed code keeps working.
- [ ] **Put something in the demo customer account.** It holds no projects, no
      quotes and no conversations, so a reviewer signing into it meets one
      empty screen after another — which is what "limited functionality" looks
      like from the outside, whatever this reply says. Ten minutes in the app
      posting a request, quoting it from the contractor account and exchanging
      two chat messages removes the whole risk. Nothing in the code can
      substitute for it.

---

## The reply

```
Thank you for the review. Both issues are fixed in this build, and in both cases you were describing something real.

1. GUIDELINE 4.2.3(i) — LOGIN NO LONGER NEEDS WHATSAPP

You were right: the verification code had exactly one route, and it went through WhatsApp. A user without WhatsApp could not sign in at all.

The code can now be sent by SMS. Directly under the phone field, on the sign-in screen and on both sign-up screens, a picker headed "طريقة استلام كود التحقق" offers two channels side by side: واتساب and رسالة نصية (SMS). Choosing رسالة نصية delivers the code as an ordinary text message, so the app can be signed into with nothing else installed.

The SMS is sent through Firebase Phone Auth, delivered by the platform itself with no third-party app involved. WhatsApp remains preselected because it is what users in this market overwhelmingly use, but it is now one of two visible, equally prominent choices rather than the only route. Both are fully functional in this build.

2. GUIDELINE 4.2.2 — THE TRANSACTION HAPPENS INSIDE THE APP

We looked at what you would actually have been able to do on the device you reviewed, and we found the problem rather than argued with it.

Every screen that contacts anyone — a contractor's profile, a product listing, a property listing — pinned exactly two buttons: a tel: link and a WhatsApp link. You reviewed on an iPad Air. An iPad places no calls, and WhatsApp was not installed, so both buttons on all of those screens did nothing whatsoever. The app's own messaging existed but was reachable only after accepting a quote, so you would not have seen it. "Only offer services via phone and WhatsApp" is a fair description of that.

In this build, مراسلة (Message) is the primary action on every one of those screens and opens the app's own conversation: real-time messages, photo attachments and unread counts, all inside the app. Call and WhatsApp remain as small secondary buttons for users who prefer them. Nothing requires leaving the app to reach anybody, and this works on iPad exactly as it does on iPhone.

3. WHAT YOU CAN VERIFY, WITH NO ACCOUNT

Tap الدخول كزائر (Continue as guest) on the first screen:

  * احسب, centre of the bottom bar — the build-cost estimator. Enter an area, floors, construction stage and city; a cost range in Saudi riyals recomputes live as you change any input. This is on-device arithmetic: no server, no web page, and it works in airplane mode.
  * الخدمات — hundreds of live listings of materials, equipment and services, with photos, prices, search and city/trade filters.
  * Any contractor profile — portfolio photographs of finished work, trades, city, availability, rating and customer reviews.

4. THE FULL TRANSACTION, WITH THE DEMO ACCOUNTS

  Code for both accounts: 410927
  CUSTOMER    +20 (Egypt) 1555767012
  CONTRACTOR  +20 (Egypt) 1555767011

Both accept the fixed code on either channel, so no message needs to arrive. As the customer, publish a project request with trades, city, budget and site photographs. As the contractor, open it and send a priced quote with a delivery estimate. Back on the customer account the quote lands in the inbox: compare quotes side by side, accept one, message that contractor in the app, and after the job leave a multi-criteria review that changes their rating in the directory.

None of this exists on a website of ours. There is no site where a customer can post a project, no site where a contractor can price one, and no site where the two can message each other.

We would gladly supply a video walkthrough if that would help. Thank you for your time.
```

---

## If it is rejected again

Do not resend the same reply. Attach a **video walkthrough** to the Resolution
Center thread — screen-recorded on an iPad, showing an SMS login and then
مراسلة opening a conversation from a contractor profile. Those are the two
things this rejection says are missing, and video settles it faster than prose.

After a video, request a call with App Review from the Resolution Center.
