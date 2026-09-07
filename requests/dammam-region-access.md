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

## Your route: CNTXT — confirmed

The billing address is in Saudi Arabia, so the KSA rule applies and there is
only one door. CNTXT is Google Cloud's **exclusive reseller in the Kingdom**;
Dammam is not sold to KSA-billed customers any other way.

**https://cloud.cntxt.com**

### What to have ready

- **السجل التجاري** of the establishment
- **الرقم الضريبي (VAT)**, if registered
- Billing contact and a Saudi billing address
- The project id: **`mokawlon-2c4da`**
- Your current billing account: **`01BDE3-9CF393-34D066`**

### What to ask them for, in one message

> السلام عليكم،
>
> نشغّل منصة «مقاولون»، منصة سعودية للإعلانات العقارية وخدمات المقاولات، وهي
> بصدد استكمال متطلبات ترخيص المنصات لدى الهيئة العامة للعقار.
>
> تنص المادة الثامنة من اللائحة التنظيمية للتسويق والإعلانات العقارية على أن
> يكون مقر استضافة خادم المنصة داخل المملكة، ولذلك نحتاج إلى تشغيل خدماتنا في
> منطقة الدمام (me-central2).
>
> لدينا مشروع قائم على Google Cloud هو `mokawlon-2c4da`، ونرغب في **نقل الفوترة
> إليكم** مع الإبقاء على المشروع نفسه دون إعادة إنشائه.
>
> الخدمات المطلوبة في me-central2:
>   • Cloud Storage
>   • Cloud Run
>   • Cloud Functions (2nd gen)
>   • Firestore — وهي تعمل لدينا بالفعل في المنطقة
>
> نرجو إفادتنا بالخطوات والمدة المتوقعة للتفعيل، حيث إن الطلب مرتبط بمتطلب
> نظامي له مهلة محددة.
>
> وتفضلوا بقبول وافر التقدير،
> [الاسم] — [المؤسسة] — [رقم السجل التجاري]

### The one thing to insist on

**Keep the existing project.** Ask them to move billing for `mokawlon-2c4da`
to a CNTXT billing account — not to create a fresh project. The reason is in
the next section, and it is not negotiable: a new project would break every
identity in the database.

### Expect this to take time

This is a commercial onboarding — a reseller account, a credit check, a billing
migration — not a switch someone flips. Days to weeks is normal. Which is
exactly why the REGA question at the bottom of this file matters more than the
signup does.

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
