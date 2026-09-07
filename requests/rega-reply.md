# Reply to REGA — ready to send

## My reading of your three questions, before the letter

### 1. Nafath — before or after the licence?

**The regulation reads "after", but REGA is applying it as "before".**

المادة الثامنة opens: *"يجب على **المرخص له** عند إنشاء منصة عقارية إلكترونية،
الالتزام بالآتي"* — every one of its fifteen obligations, Nafath included, is
worded as a duty of **the licensee**. On the text, they attach once you hold a
licence.

But REGA refused the application citing three of them, so in practice they are
verifying compliance *before* issuing. And there is **no transitional period**
anywhere in the bylaw — المادة الثانية عشرة says only *"يُعمل بها من تاريخ
نشرها"*.

That tension is real and it is theirs to resolve, not yours to guess. It is
also the reason the question is fair to ask plainly: DGA onboarding for Nafath
normally expects a licence in hand, so if REGA requires Nafath first, you are
being asked for something that is difficult to obtain in that order — and they
are the ones who can unlock it.

### 2. Hosting — at licensing or later?

**Same wording, same answer, same tension.** البند ١١ sits in the same list
addressed to المرخص له, and there is no transitional period. So there is no
textual basis for "you may do it within six months" — but equally none for
refusing a licence over it before the platform is licensed at all.

Worth stating in the letter that the move is underway, because it is: Firestore
is already running in Dammam and the commercial arrangement with CNTXT — the
only route for a KSA-billed customer — is being set up.

### 3. FAL number — per advertisement or site-wide?

**This one the regulation does answer.** المادة الخامسة requires the
advertisement to carry *"رقم رخصة ممارسة النشاط **للمرخص له**"* — the
**licensee's** activity licence. Not the advertiser's, unless the advertiser is
themselves the licensee.

So: one number, the platform's, shown on every advertisement.

The safe implementation is the superset, and it is what we should build
regardless of their answer: show the platform's FAL on every listing, **and**
capture the advertiser's own FAL when they are a broker or agent rather than
the owner. That satisfies either reading and cannot be wrong.

---

## The letter

> سعادة/ الهيئة العامة للعقار — إدارة تراخيص المنصات
> المحترمين
>
> السلام عليكم ورحمة الله وبركاته،
>
> إشارةً إلى ملاحظاتكم على طلب ترخيص منصة «مقاولون»، نفيدكم بما أُنجز، ونرفع
> لكم ثلاثة استفسارات نأمل توجيهنا بشأنها.
>
> **أولاً: ما تم استيفاؤه**
>
> ١) **صفحة استقبال الشكاوى** — متاحة الآن على الرابط:
> https://mokawlon.com/complaints
> وداخل التطبيق من: حسابي ← الشكاوى.
>
> ٢) **نموذج تقديم الشكوى** — متاح في الصفحة نفسها، ولا يشترط وجود حساب في
> المنصة لتقديم الشكوى.
>
> ٣) **رقم قيد الشكوى** — يصدر فور الإرسال بصيغة متسلسلة لا تتكرر
> (مثال: MK-2026-000001)، ويظهر لمقدم الشكوى مباشرة وتصله رسالة به على جواله.
>
> ٤) **تاريخ قيد الشكوى** — يُثبت آلياً بتوقيت الرياض عند القيد، ولا يمكن
> تعديله.
>
> ٥) **الإجراءات التي تمت بشأن الشكوى ومدة معالجتها** — يُسجَّل لكل شكوى
> الإجراء المتخذ من قائمة إجراءات معتمدة (تصحيح الإعلان، إزالته، تنبيه المعلن،
> إيقاف حسابه، التحقق من ترخيص الإعلان، رد المبالغ، الإحالة للجهة المختصة،
> وغيرها)، وتاريخ كل مرحلة، ومدة المعالجة الإجمالية محتسبة بأيام العمل. ويطّلع
> مقدم الشكوى على ذلك كله من صفحة متابعة الشكوى:
> https://mokawlon.com/complaints/track
>
> ٦) **إجراءات معالجة الشكاوى ومددها** — منشورة في صفحة الشكاوى، وفي وثيقة
> مستقلة: https://mokawlon.com/complaints/policy
> وتلتزم المنصة بأول رد خلال يوم عمل واحد، وبإغلاق الشكوى خلال خمسة أيام عمل من
> تاريخ القيد، مع حق التظلم خلال خمسة عشر يوماً.
>
> كما نفيدكم بأن المنصة تمنع نشر أي إعلان عقاري دون إدخال رقم ترخيص الإعلان
> وتاريخ انتهائه، وتُوقف عرض الإعلان **آلياً** فور انتهاء صلاحية ترخيصه، ويُبلَّغ
> المعلن بذلك.
>
> ونحن على أتم الاستعداد لعرض ما سبق عملياً على فريقكم في أي وقت يناسبكم.
>
> **ثانياً: ما هو قيد الإنجاز**
>
> • **توثيق المنصة لدى المركز السعودي للأعمال** — الإجراءات جارية.
> • **تسجيل اسم المنصة لدى الهيئة السعودية للملكية الفكرية** — جهزنا المصنفات
>   البرمجية ووثائقها والدليل التعريفي بالواجهات، والتقديم جارٍ.
> • **استضافة الخوادم داخل المملكة** — بدأنا فعلياً بتشغيل قاعدة بيانات المنصة
>   في منطقة الدمام (me-central2)، ونستكمل نقل بقية الخدمات، علماً بأن الوصول
>   إلى هذه المنطقة يتم حصرياً عبر الموزع المعتمد في المملكة، وقد بوشرت
>   إجراءات التعاقد معه.
> • **توثيق حسابات المعلنين عبر النفاذ الوطني** — راجع استفسارنا الأول أدناه.
>
> **ثالثاً: استفساراتنا**
>
> ١) **النفاذ الوطني:** ورد التزام توثيق حسابات المعلنين ضمن المادة الثامنة
> الموجهة إلى «المرخص له». وحيث إن إجراءات الربط مع مركز المعلومات الوطني
> تستلزم عادةً وجود الترخيص، نأمل إفادتنا: هل يُشترط إتمام الربط **قبل** إصدار
> الترخيص، أم يُعد التزاماً على المرخص له بعد صدوره؟ وفي حال اشتراطه مسبقاً،
> نرجو تكرمكم بتوجيهنا للآلية المناسبة.
>
> ٢) **مقر الاستضافة:** كذلك ورد التزام استضافة الخادم داخل المملكة ضمن المادة
> نفسها. فهل يُشترط استكماله **عند** إصدار الترخيص، أم يُعد التزاماً يُستوفى
> خلال مدة تحددها الهيئة؟ ونود إفادتكم بأن العمل جارٍ عليه فعلياً كما ورد
> أعلاه.
>
> ٣) **رقم رخصة ممارسة النشاط (فال):** تنص المادة الخامسة على تضمين الإعلان
> «رقم رخصة ممارسة النشاط للمرخص له». فهل المقصود رقم رخصة **المنصة** يُعرض على
> جميع الإعلانات، أم رقم رخصة **المعلن** نفسه متى كان وسيطاً أو وكيلاً؟ ولضمان
> الاستيفاء أياً كان التوجيه، نعتزم عرض رقم رخصة المنصة على كل إعلان، مع طلب
> رقم رخصة المعلن متى كان وسيطاً أو وكيلاً.
>
> نشكر لكم حسن تعاونكم، ونأمل التكرم بالإفادة لاستكمال ما يلزم.
>
> وتفضلوا بقبول وافر التقدير،
>
> [الاسم] — [الصفة]
> منصة مقاولون
> [رقم السجل التجاري] — [الجوال] — [البريد]

---

## Before you send

- Confirm every link opens: `/complaints`, `/complaints/track`,
  `/complaints/policy`
- Attach screenshots of a complaint being filed, tracked and closed — you have
  case `MK-2026-000001` for exactly this
- Do **not** claim معروف or SAIP are finished. "قيد الإنجاز" is accurate and
  defensible; a claim you cannot evidence is worse than an honest one in
  progress
