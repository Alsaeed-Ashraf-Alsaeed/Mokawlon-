# Request: `me-central2` (Dammam) access — ready to send

**Task 15b.** Send to your Google Cloud account team, or to **CNTXT**
(Google Cloud's operating partner in Saudi Arabia) if you are billed in KSA:
`sales@cntxt.com` / cntxt.com — and copy Google Cloud sales.

## What we already established, so you can answer their first question

| Service in `me-central2` | Result |
|---|---|
| Firestore | ✅ works — database `mokawlon-ksa` already created |
| Cloud Storage | ❌ `403 Permission denied on 'locations/me-central2'` |
| Cloud Run | ❌ `LOCATION_POLICY_VIOLATED` |

There is **no organization policy** on the project restricting locations
(`constraints/gcp.resourceLocations` → `allValues: ALLOW`, no organization
parent), so this is the region allowlist, not our configuration. Say so — it
saves a round trip.

**Project ID:** `mokawlon-2c4da`
**Billing account:** `01BDE3-9CF393-34D066`

---

## English

> Subject: Request for me-central2 (Dammam) access — project mokawlon-2c4da
>
> Hello,
>
> We operate مقاولون (Mokawlon), a Saudi real-estate advertising and
> contracting platform, currently applying for a platform licence from the Real
> Estate General Authority (REGA / الهيئة العامة للعقار).
>
> Article 8(11) of the Regulatory Bylaw on Real Estate Marketing and
> Advertising requires that a licensed platform's servers be hosted inside the
> Kingdom. We therefore need to move our infrastructure to me-central2
> (Dammam).
>
> We have already created a Firestore database in me-central2 successfully.
> However, two services we depend on are refused in that region:
>
>   * Cloud Storage — creating a bucket returns
>     "403 Permission denied on 'locations/me-central2'"
>   * Cloud Run — listing services returns LOCATION_POLICY_VIOLATED
>
> We have confirmed there is no organization policy restricting resource
> locations on our project (gcp.resourceLocations resolves to allValues: ALLOW,
> and the project has no organization parent), so we understand this to be the
> region's access allowlist.
>
> Could you please enable me-central2 access for:
>
>   Project ID:       mokawlon-2c4da
>   Billing account:  01BDE3-9CF393-34D066
>   Services needed:  Cloud Storage, Cloud Run, Cloud Functions (2nd gen),
>                     Firestore (already working)
>
> This is a regulatory requirement with a licensing deadline, so any guidance
> on the expected timeline — and on whether we need to contract through CNTXT
> as a KSA-based customer — would be very helpful.
>
> Thank you,
> [name] — [establishment] — [CR number]

---

## عربي

> الموضوع: طلب تفعيل الوصول إلى منطقة me-central2 (الدمام) — المشروع mokawlon-2c4da
>
> السلام عليكم ورحمة الله وبركاته،
>
> نشغّل منصة «مقاولون»، وهي منصة سعودية للإعلانات العقارية وخدمات المقاولات،
> وهي حالياً بصدد استكمال متطلبات ترخيص المنصات لدى الهيئة العامة للعقار.
>
> تنص المادة الثامنة من اللائحة التنظيمية للتسويق والإعلانات العقارية على أن
> يكون مقر استضافة خادم المنصة داخل المملكة، ولذلك نحتاج إلى نقل بنيتنا
> التقنية إلى منطقة الدمام me-central2.
>
> وقد تمكنّا فعلياً من إنشاء قاعدة بيانات Firestore في me-central2، إلا أن
> خدمتين نعتمد عليهما مرفوضتان في هذه المنطقة:
>
>   • Cloud Storage — إنشاء حاوية يعيد الخطأ
>     "403 Permission denied on 'locations/me-central2'"
>   • Cloud Run — يعيد LOCATION_POLICY_VIOLATED
>
> وقد تحققنا من عدم وجود أي سياسة تنظيمية تقيّد المواقع على مشروعنا، ما يجعلنا
> نفهم أن الأمر يتعلق بقائمة الوصول الخاصة بالمنطقة.
>
> نرجو تفعيل الوصول إلى me-central2 للمشروع mokawlon-2c4da وللحساب المالي
> 01BDE3-9CF393-34D066، لخدمات: Cloud Storage و Cloud Run و Cloud Functions.
>
> ونظراً لارتباط الطلب بمتطلب نظامي له مهلة محددة، نرجو إفادتنا بالمدة
> المتوقعة، وبما إذا كان يلزم التعاقد عبر شركة CNTXT بصفتنا عميلاً داخل
> المملكة.
>
> وتفضلوا بقبول وافر التقدير،
> [الاسم] — [المؤسسة] — [رقم السجل التجاري]

---

## While you wait

Ask REGA (task 19, question 2) whether in-Kingdom hosting is required **at the
point of licensing** or is a commitment to be met within a stated period. If it
is the latter, this stops being urgent and the migration becomes scheduled work
rather than a scramble — and you would be able to say to REGA, truthfully, that
the request is already lodged with Google.
