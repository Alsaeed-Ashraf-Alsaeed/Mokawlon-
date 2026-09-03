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

The Resolution Center field caps at 4,000 characters and this block is
~3,860, so it fits — measure after any edit with
`awk '/^```$/{f=!f;next} f' APP_REVIEW_RESOLUTION_REPLY.md | wc -m`.
The longer original is in git history.

```
Thank you for the review, and for the detail in the rejection.

We believe the build you saw genuinely did almost nothing, and that the cause was a defect on our side rather than the design of the app. We have fixed it, and we have also changed the app so it no longer gives the impression it gave you.

1. WHY THE APP APPEARED TO HAVE NO FUNCTIONALITY

Sign-in is a phone number plus a one-time code over WhatsApp. A reviewer cannot receive one, so we provide demo accounts with a fixed code. In the build you reviewed, those accounts skipped the verification screen — and that also skipped the call that issues the account's server-side session. You reached the home screen with no authenticated identity behind it, so every action that writes — publishing a project, quoting, messaging — was silently refused by our security rules. Browsing was all that worked, and browsing itself was over-gated: most taps without an account answered with a sign-in prompt and went nowhere.

That is exactly what an app with no user-facing functionality looks like, and we are sorry it cost you a review cycle. Both demo accounts now sign in through the ordinary, fully authenticated path (verified against the production server), and a visitor without an account can now open every contractor profile, project request and gallery photo. Sign-in is asked for where it earns something — contacting, posting, quoting, messaging — not at the door.

2. WHAT YOU CAN VERIFY WITHOUT ANY ACCOUNT

Tap الدخول كزائر (Continue as guest) on the first screen.

  * احسب, centre of the bottom bar — the build-cost estimator: enter an area, floors, stage and city; a cost range in riyals recomputes live as inputs change. On-device arithmetic — it works in airplane mode, and no website of ours does it.
  * الخدمات — live listings of construction materials, equipment and contractor services, with photos, prices, search and city/trade filters.
  * Any contractor profile — portfolio photos of finished work, trades, city, availability, rating, customer reviews.
  * معرض الأفكار — tap any photo for the contractor behind it; the bookmark saves it into a دفتر أفكار (idea book) a guest can build and keep.

3. THE TRANSACTION, WITH THE TWO DEMO ACCOUNTS

  Code for both accounts: 410927
  CUSTOMER    +20 (Egypt) 1555767012
  CONTRACTOR  +20 (Egypt) 1555767011

As the customer, publish a project request — trades, city, budget, site photos. As the contractor, find that request and send a priced quote with a delivery estimate. Back on the customer account the quote has arrived with a push notification: compare quotes side by side, accept one, chat one-to-one with photo attachments, and once the job is complete leave a multi-criteria review that changes the contractor's rating. Also behind sign-in: listing materials for sale, publishing portfolio work into the gallery, and identity verification, approved in-app by a moderator.

None of this exists on a website of ours. The transaction exists only in this app.

4. ON "PRIMARILY MARKETING MATERIALS OR ADVERTISEMENTS"

In the build you reviewed, the centre button of the bottom bar — the round, filled control that reads as the app's main action — opened a composer for buying a sponsored placement, and for a visitor it did nothing except ask them to sign in. That button is now the account's own primary action: the cost estimator for a visitor, posting a project request for a customer; only a contractor, the one party that buys placements, still sees the ad composer. Sponsored listings are labelled as sponsored, and are a minor revenue line rather than the product.

Mokawlon serves the Saudi construction market in Arabic, connecting customers who need building work done with the contractors who do it. We would be glad to supply a video walkthrough if that would help. Thank you for your time.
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
