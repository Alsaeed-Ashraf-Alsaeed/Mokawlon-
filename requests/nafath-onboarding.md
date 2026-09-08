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
> ونفيدكم بأننا هيأنا المنصة تقنياً لاستقبال هذا الربط، وبانتظار التوجيه
> لاستكماله.
>
> وتفضلوا بقبول وافر التقدير،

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
- The gate itself: requiring `nafathVerified` to publish a property. Deliberately
  **not** built yet — until the verification path exists, nobody can be verified,
  and deploying the gate would stop every advertiser publishing.
