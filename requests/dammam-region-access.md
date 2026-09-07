# Getting `me-central2` (Dammam) — what it actually takes

**It is not a support ticket.** Google's own policy for the Dammam region:

> "Access to Google Cloud services from the (me-central2) Dammam region is
> available only to KSA-based customers that have signed up to purchase cloud
> services through CNTXT."
>
> — and for customers billed outside KSA: *"Access to the Dammam region is
> limited to customers that are set up for Invoiced Billing."*

So this is a **billing relationship**, not a permission flag. That is why every
technical route failed with a flat 403 and no "request access" link.

## Where you are now

| | |
|---|---|
| Project | `mokawlon-2c4da` |
| Billing account | `01BDE3-9CF393-34D066` — "Firebase Payment" |
| Type | **Direct Google**, no reseller parent |
| Payment | Credit card (not Invoiced Billing) |

Neither door is open yet, which is exactly consistent with the 403s.

## Which door is yours — check this first

Open **console.cloud.google.com/billing** → your billing account → **Payment
settings**, and look at the billing **address country**.

### If the address is in Saudi Arabia → CNTXT

CNTXT is Google Cloud's **exclusive reseller in the Kingdom**. Sign up at:

**https://cloud.cntxt.com**

Tell them:
- You run a Saudi real-estate platform applying for a REGA platform licence
- المادة الثامنة/١١ of اللائحة التنظيمية للتسويق والإعلانات العقارية requires
  the platform's servers to be hosted inside the Kingdom
- You need **Cloud Storage, Cloud Run and Cloud Functions** in `me-central2`
  (Firestore already works)
- Existing project `mokawlon-2c4da` — you want to move its billing to them,
  **not** rebuild it
- Ask their expected timeline, because you have a licensing deadline

### If the address is outside Saudi Arabia → Invoiced Billing

Stay with Google directly and apply for **Invoiced Billing** (monthly invoice
instead of a card): console.cloud.google.com/billing → your account →
**Payment settings** → *Change how you pay* / apply for monthly invoicing.
Approval usually needs a business entity and a credit check.

Once you are on Invoiced Billing, Dammam opens without a reseller.

## You do NOT need a new Firebase project

Worth being explicit, because it is the natural instinct and it would be a
costly mistake:

- **It would not help.** The 403 is against *your customer/billing status*, not
  the project. A brand-new project on the same card hits the identical wall.
- **It would cost you every user.** Firebase Auth accounts do not move between
  projects. Every contractor and customer would have to register again, and
  every uid in this database *is* a phone number — `users/{phone}`,
  `chats/{a}_{b}`, every review, every complaint. A new project means a new
  Auth store and a broken database.
- **It is unnecessary anyway.** A project can be **relinked** to a different
  billing account without touching a byte of data:

  ```bash
  gcloud billing projects link mokawlon-2c4da --billing-account=NEW_ACCOUNT_ID
  ```

  So when CNTXT (or Invoiced Billing) is set up, you relink this project and
  Dammam becomes available to it. Nothing migrates, nothing is lost.

The Firestore database already created in Dammam — `mokawlon-ksa` — stays
waiting and costs nothing while empty.

## Meanwhile, ask REGA the question that decides urgency

Question 2 of the reply: is in-Kingdom hosting required **at the point of
licensing**, or is it a commitment to be met within a stated period?

If it is the latter, none of this is urgent — it becomes scheduled work, and
you can tell REGA truthfully that the move is underway and the commercial
arrangement is being set up. That is a far better position than racing a
reseller onboarding you do not control.
