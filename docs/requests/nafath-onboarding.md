# Nafath — the follow-up to REGA

REGA has confirmed it: **anyone publishing a property advertisement must sign
in through النفاذ الوطني الموحد.** That settles the sequencing question — it is
required, and it is now the critical path.

## Ask REGA, not the DGA — at least first

The obvious move is to apply to the Digital Government Authority. Do that
second. Ask **REGA** first, and in the same thread you already have open, for
one reason: **they are the ones mandating it.**

المادة الثامنة/١ also obliges the platform to *"تسجيل المنصة وربطها تقنياً مع
الهيئة"* — so REGA already runs a technical onboarding for the platforms it
licenses. Nafath for advertisers is part of that same picture, and a regulator
that has just told you to do something is the cheapest possible source of how.
Applying cold to the DGA, as a private company with no licence yet, is the
slower door.

## The message

> السلام عليكم ورحمة الله وبركاته،
>
> شكراً لتوضيحكم بأن توثيق حسابات المعلنين عن العقارات يتم عبر النفاذ الوطني
> الموحد. نود استكمال ذلك، ونأمل تكرمكم بإفادتنا بالآتي:
>
> ١) الآلية المعتمدة لدى الهيئة لربط المنصات العقارية بالنفاذ الوطني الموحد،
> وهل يتم الربط مباشرة مع هيئة الحكومة الرقمية أم من خلال الهيئة؟
>
> ٢) المتطلبات والمستندات اللازمة لتقديم طلب الربط، والجهة التي يُقدَّم إليها.
>
> ٣) تزويدنا بـ **دليل الربط التقني** الخاص بتسجيل المنصة وربطها تقنياً مع
> الهيئة، حيث ورد ذلك ضمن المادة الثامنة.
>
> ٤) هل يُشترط توثيق **جميع** المستخدمين عبر النفاذ، أم من ينشر إعلاناً عقارياً
> فقط؟ (نفهم من إفادتكم أنه للمعلنين عن العقارات، ونرجو التأكيد.)
>
> ٥) نأمل تزويدنا بـ **خطاب من الهيئة** يفيد بأن ربط المنصة بالنفاذ الوطني
> الموحد متطلب نظامي لترخيصها، لتقديمه إلى الجهة المشغّلة للنفاذ ضمن طلب
> الربط، حيث يتطلب الطلب بيان الغرض النظامي من الاستخدام.
>
> ٦) نظراً إلى أن إجراءات اعتماد الربط لدى الجهة المشغّلة تستغرق مدة قد تمتد
> إلى عدة أشهر، نأمل إفادتنا هل يمكن **إصدار الترخيص مع اشتراط استكمال الربط
> خلال مدة تحددها الهيئة**، أم أن اكتمال الربط شرط سابق لإصدار الترخيص؟
> ونود الالتزام بما ترونه، مع تفادي توقف الإجراءات في انتظار طرف ثالث.
>
> ونفيدكم بأننا هيأنا المنصة تقنياً لاستقبال هذا الربط، وبانتظار التوجيه
> لاستكماله.
>
> وتفضلوا بقبول وافر التقدير،

## Is this even available to us? — checked 8 September 2026

Yes, but it is an approval, not a signup, and that shapes questions 5 and 6.

- Nafath is operated for the Digital Government Authority by **Elm** and
  **Technology Control Company (TCC)**, both DGA-licensed for it. A private
  platform integrates through that channel, not by registering a developer
  account.
- It requires a **registered Saudi entity** — مؤسسة ضحى القمة للمقاولات — and a
  stated lawful purpose for holding national identities. "REGA requires it for
  our licence" is the strongest purpose there is, which is exactly why question
  5 asks for it in writing.
- Published timelines run to **months, not weeks**. The engineering is ordinary
  OpenID Connect and is a fortnight's work; the approval is the long pole.

That last point is the reason for question 6. If REGA will not license without
Nafath, and Nafath approval takes months, the application sits still while two
parties wait for each other. Better to ask now whether the licence can issue
with the link as a condition than to discover the deadlock in November.

Question 4 matters more than it looks. This platform has two sides — property
advertising and contractor services — and the regulation addresses *المعلنين*.
If Nafath were required of every user, it would gate browsing, the contractor
directory and the complaints channel, which would be both wrong and damaging.
Get the scope in writing.

## What is already built

- `nafathVerified`, `nafathVerifiedAt` and `nationalId` on the user document,
  **server-owned** — `firestore.rules` refuses all three to every client, on
  create and on update, the same asymmetry that makes `verificationStatus`
  worth anything. An identity claim a client can write is not an identity
  claim. Four tests cover it, including one asserting an ordinary profile edit
  still works, since a guard that makes the profile uneditable is a worse bug
  than the one it prevents.

## What is waiting on the credentials

- The OIDC exchange. Nafath integrates over **OpenID Connect**, so the shape is
  known: a redirect to Nafath, a callback carrying the identity, and a server
  that mints this app's own session from it.
- The join to the existing identity model, which is the interesting part. Every
  uid in this database **is a phone number** — `users/{phone}`, chat ids built
  from two of them, every review and every complaint. Nafath returns a national
  ID. So Nafath must **attach** to the account, not replace it: the user signs
  in by phone as they do today, verifies through Nafath when they first publish,
  and the callback writes the flag and the national ID onto their existing user
  document. Nothing else in the database moves.
- Nothing about the gate. That is done: `firestore.rules` refuses a property
  create from an account without `nafathVerified`, and it **ships switched
  off** — `/config/nafath` `{ requiredForPublishers: true }` turns it on, one
  field in the console. Off because nobody can be verified until the link
  exists, and a gate switched on today would refuse every advertiser on the
  platform. Six tests pin both directions.
