# Resolution Center reply — Guideline 4.2.2 (Minimum Functionality)

The reply to paste into **App Store Connect → the rejected submission →
Resolution Center**, in answer to the 4.2.2 rejection.

This is a different field from the review notes. `APP_STORE_REVIEW_NOTES.md`
§1 is what a reviewer reads *while* reviewing the next build; this is the
message that answers the rejection we just received. Send both: the reply
below, and the next build carrying the updated notes.

---

## Verify before sending

Every screen this reply names was verified against the tree at commit
`68c0756`. Two of them had been changed and changed back within the hour, so
re-confirm them in the build you actually submit:

- [ ] **Guest entry exists and is labelled الدخول كزائر.** Verified in
      `mobile-app/lib/ui/pages/welcome_screen.dart:176`. If the label changed,
      change it here too — a reviewer who cannot find the button stops there.
- [ ] **The centre of the bottom bar shows احسب for a guest and opens the
      estimator.** Verified in `home_page.dart:278-292` (`publishLabel`,
      `openPrimaryAction`). This survived the `68c0756` revert — that commit's
      message claims otherwise and is mistaken — but it is the load-bearing
      step of the walkthrough, so check it rather than trust either of us.
- [ ] **A guest can open a contractor profile and a project request.** This is
      the claim section 1 of the reply rests on, and it is the one thing in
      here that is new rather than restated. Tap a contractor in الأفضل تقييماً
      on the home screen, in the directory, and behind a photo in معرض الأفكار;
      tap a project request in المشاريع المعروضة. All four must open the page,
      not a toast. Covered by `test/guest_browsing_test.dart`, but this is
      worth doing by hand on the build you submit.

This reply deliberately makes **no claim about where the sponsored strip sits**
in the home feed. As of `68c0756` it is back at the top, by the maintainer's
decision, and nothing below contradicts that. Do not add a sentence saying it
was moved down.

Also confirm Firebase Storage billing is live, so photographs actually load. An
app of blank grey tiles reads as an empty app no matter what this reply says.

---

## The reply

```
Thank you for the review, and for the detail in the rejection.

We think the build you saw genuinely did almost nothing, and that the cause was
a defect on our side rather than the design of the app. We have fixed it, and
we have also changed the app so that it no longer gives the impression it gave
you. Both are described below.

1. WHY THE APP APPEARED TO HAVE NO FUNCTIONALITY

There were two causes, and we found the second one only after this rejection.

FIRST: WITHOUT AN ACCOUNT, ALMOST NOTHING IN THE APP COULD BE OPENED

This is the one we had missed, and it explains a review that found the app
inert even after our sign-in fix.

In the build you reviewed, every contractor in the app — the ranked row on the
home screen, the directory, the contractor behind a photograph in the idea
gallery — and every project request answered a tap from a visitor with a
message reading "please sign in to reach this page", and went nowhere. A single
listing type was the only thing in the whole app a visitor could open. Anyone
browsing without an account therefore hit a dead end on four of the five
sections of the home screen, one after another.

That gate was protecting nothing: those profiles and requests are public in our
database rules, and the profile screen was already written to hide its
owner-only controls from a visitor. It was a sign-up prompt in the wrong place,
and it made the app look exactly like what you described.

It is gone. A visitor can now open any contractor profile and read the
portfolio, trades, city, availability, rating and reviews, and can open any
project request in full. We ask for sign-in where it earns the user something —
reaching a phone number, posting, quoting, messaging, reviewing — and no longer
at the door. Section 2 below is the result, and none of it needs an account.

SECOND: THE DEMO ACCOUNTS HAD NO AUTHENTICATED SESSION

Signing in to Mokawlon is a phone number plus a one-time code delivered over
WhatsApp. A reviewer cannot receive one, so we provide demo accounts that
accept a fixed code instead.

In the build you reviewed, those demo accounts skipped the verification screen
— and skipping that screen also skipped the call that issues the account's
server-side session. The reviewer therefore reached the home screen with no
authenticated identity behind it. Every action that writes to the database —
publishing a project, sending a quote, messaging, editing a profile — was
refused by our security rules, silently. Browsing was the only thing that
worked.

That is exactly what an app with no user-facing functionality looks like from
the outside, and we are sorry it cost you a review cycle. Both demo accounts
now sign in through the ordinary, fully authenticated path, and we have
verified this against the production server. Nothing in the app is read-only
and nothing is stubbed.

2. WHAT YOU CAN VERIFY WITHOUT ANY ACCOUNT

So that this review does not depend on our sign-in working, the following needs
no account at all. Tap الدخول كزائر (Continue as guest) on the first screen.

  * Tap احسب in the centre of the bottom bar — the build-cost estimator. (It
    is also reachable at حسابي → حاسبة تكلفة البناء.) Enter a project area, a
    number of floors, a construction stage and a city. It returns a cost range
    in Saudi riyals and recomputes live as you change any input: raise the
    floors and the figure rises, change the city from الرياض to مكة and it
    rises again.

    This is arithmetic running on the device. There is no server call and no
    web page behind it — it works in airplane mode. It is not something a
    website of ours does, because we do not have one that does it.

  * Open الخدمات (the services tab) for the marketplace: live listings of
    construction materials, equipment and contractor services, each with
    photographs, a price and a city. Search and the city and trade filters all
    work as a guest.

  * Open any contractor from that grid for their profile — portfolio
    photographs of finished work, trades, city, availability, rating, and the
    reviews customers have written after hiring them.

  * Open معرض الأفكار (the idea gallery) and tap any photograph. The bookmark
    saves it into a دفتر أفكار (idea book), a collection a guest can build and
    keep on the device.

3. THE TRANSACTION, WITH THE TWO DEMO ACCOUNTS

Mokawlon is a two-sided construction marketplace. The core loop needs an
identity, and the two demo accounts in our review notes reach all of it. Used
against each other they show the whole thing:

  Verification code for both accounts:  410927
  CUSTOMER    +20 (Egypt)  1555767012
  CONTRACTOR  +20 (Egypt)  1555767011

  * as the CUSTOMER, publish a project request — trades, city, budget,
    description, photographs of the site;
  * as the CONTRACTOR, find that request and send a priced quote with a
    delivery estimate;
  * back on the customer account, the quote has arrived with a push
    notification. Compare the quotes side by side and accept one;
  * either account can open a one-to-one chat, with photo attachments;
  * once the job is marked complete, the customer leaves a multi-criteria
    review that changes the contractor's rating in the directory.

Also behind sign-in: listing materials for sale, publishing a portfolio project
into the idea gallery, turning a whole idea book into a project request that
carries its photographs as references, and requesting identity verification,
which a moderator approves or rejects inside the app.

None of this exists on a website of ours. There is no site where a customer can
post a project, no site where a contractor can price one, and no site where the
two can message each other. The transaction exists only in this app.

4. ON "PRIMARILY MARKETING MATERIALS OR ADVERTISEMENTS"

We think we can see where that impression came from, and we have changed the
app rather than only argue about it.

In the build you reviewed, the centre destination of the bottom bar — the
round, filled button that reads as the main action of the app — opened a
composer for buying a sponsored placement, and for a visitor without an account
it did nothing except ask them to sign in.

  * That centre destination is now the account's own primary action. For a
    visitor with no account it opens the cost estimator described above; for a
    customer it posts a project request. Only a contractor, who is the one
    party that does buy placements, still sees the ad composer there.
  * Sponsored listings are labelled as sponsored, and they are a minor revenue
    line rather than the product.

5. WHAT THE APP IS

Mokawlon serves the Saudi construction market in Arabic. It connects customers
who need building work done with the contractors who do it: the customer
describes the job, contractors compete on price and schedule, the customer
picks one, and the two of them see the job through in the app. The cost
estimator exists so a homeowner can find out what they are in for before they
ask anyone.

We would be glad to supply a video walkthrough if that would help. Thank you
for your time.
```

---

## If it is rejected again on 4.2.2

Do not resubmit the same reply. The next escalation is a **video walkthrough**
attached to the Resolution Center thread — screen-recorded on a device, showing
the guest estimator computing a range and then the customer→contractor quote
loop across two sign-ins. App Review accepts video, and it settles a
"we cannot find the functionality" disagreement faster than prose does.

If it survives a video, request a call with App Review from the Resolution
Center. A repeat 4.2.2 on a working two-sided marketplace usually means the
reviewer is not getting past the first screen, and that is worth ten minutes on
the phone.
