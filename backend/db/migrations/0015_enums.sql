-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The closed vocabularies. Every one of these is an `enum` in
-- `mobile-app/lib/data/**`, re-listed by hand in `firestore.rules` as an
-- `in [...]` the write must satisfy, and re-listed again in
-- `webapp/src/lib/models/*.ts`. `firestore.rules:1558-1562` says what that
-- costs out loud: *"A value added to the enum and not added here is a
-- notification the app composes and the database refuses."*
--
-- A Postgres enum is the same guarantee without the third copy, and
-- `test/0015_enums.test.mjs` reads the Dart declarations at run time and
-- compares — so the drift that comment warns about fails a test instead of a
-- user's write.
--
-- ## Order matters and is preserved
--
-- Enum values sort in declaration order, so `ORDER BY status` gives the
-- lifecycle rather than the alphabet: a request goes pending → open →
-- inProgress → completed, and that is how a queue should read. Each list below
-- is in its Dart order for that reason; do not sort them.
--
-- ## Numbering
--
-- 0015, not 0004 as the plan had it, because 0010 is already applied and a
-- migration inserted below the highest applied one runs out of order. The rule
-- from here: never take a number lower than a migration that has shipped.

-- Up Migration

-- ---------------------------------------------------------------------------
-- Requests, quotes and the work itself
-- ---------------------------------------------------------------------------

-- AskedServiceStatus (asked_service_model.dart). `pending` is where a request
-- is born and `rejected` where moderation sends it; neither ever reaches the
-- public board.
CREATE TYPE request_status AS ENUM
  ('pending', 'open', 'inProgress', 'completed', 'closed', 'rejected');

-- Which of the two photo sets a row belongs to. `images` is the site as it
-- stands; `inspirationImages` is what the customer would like it to look like.
-- Deliberately separate fields in the Dart rather than more entries in one
-- list, because a contractor has to be able to tell which is which.
CREATE TYPE request_photo_kind AS ENUM ('site', 'inspiration');

-- ServiceApplicationStatus (service_application_model.dart).
CREATE TYPE application_status AS ENUM ('pending', 'approved', 'rejected', 'withdrawn');

-- SiteVisitStatus. `none` is a real state, not a null: it means no visit has
-- been proposed, as against one proposed and declined.
CREATE TYPE visit_status AS ENUM ('none', 'proposed', 'confirmed', 'declined');

-- RoundKind — what a negotiation round did.
CREATE TYPE round_kind AS ENUM ('counter', 'accepted', 'declined');

-- NegotiationStatus — where the negotiation as a whole stands.
CREATE TYPE negotiation_status AS ENUM ('none', 'countered', 'agreed', 'declined');

-- QuoteMaterials and QuoteVat. Two three-value enums that look like one and
-- are not: materials are included or excluded, VAT is excluded or included,
-- and the Dart declares them in that opposite order because that is the order
-- each question is asked in. Keeping the declaration order keeps a picker
-- rendered from the enum in the order the form has always shown.
CREATE TYPE quote_materials AS ENUM ('unspecified', 'included', 'excluded');
CREATE TYPE quote_vat       AS ENUM ('unspecified', 'excluded', 'included');

-- RoundBy — who moved. Also the party role on an engagement, which is why it
-- is named for the relationship rather than for the round.
CREATE TYPE party_role AS ENUM ('customer', 'contractor');

-- StageStatus (project_plan_model.dart). The payment-milestone lifecycle, and
-- the one place a wrong transition moves money: `paid` is the end state, and
-- `SECURITY.md:18` records that a contractor can currently set it on their own
-- work. `0060_plans` makes the matrix a table and the transition a trigger.
CREATE TYPE stage_status AS ENUM ('pending', 'inProgress', 'submitted', 'approved', 'paid');

-- ReviewCriterion (rate__model.dart) — the four axes a review scores beside
-- its overall rating.
CREATE TYPE review_criterion AS ENUM
  ('workmanship', 'punctuality', 'cleanliness', 'priceAccuracy');

-- ---------------------------------------------------------------------------
-- Publishing and moderation
-- ---------------------------------------------------------------------------

-- PropertyStatus, ListingStatus and SponsoredAdStatus are three declarations
-- of one lifecycle. One enum, because nothing distinguishes them and three
-- would be three things to keep in step.
CREATE TYPE moderation_status AS ENUM ('pending', 'approved', 'rejected');

-- PropertyDealStatus and ListingDealStatus, which are NOT one enum: a property
-- is `closed` and a listing is `sold`. Merging them into a four-value type
-- with a CHECK per table would let a query ask for sold properties and get
-- silence rather than an error.
CREATE TYPE property_deal_status AS ENUM ('available', 'reserved', 'closed');
CREATE TYPE listing_deal_status  AS ENUM ('available', 'reserved', 'sold');

-- AdvertiserRole (property_model.dart). REGA cares which of these a publisher
-- is: a broker needs a FAL licence number where an owner does not.
CREATE TYPE advertiser_role AS ENUM ('owner', 'broker', 'agent');

-- SponsoredAdKind.
CREATE TYPE ad_kind AS ENUM ('offering', 'seeking');

-- ListingCondition, ListingPriceUnit, ListingDeliveryScope (listing_model.dart).
-- `unstated` is the seller declining to answer and is distinct from NULL,
-- which would mean the field was never asked.
CREATE TYPE listing_condition AS ENUM
  ('isNew', 'likeNew', 'used', 'refurbished', 'scrap', 'unstated');
CREATE TYPE price_unit AS ENUM
  ('total', 'perUnit', 'perHour', 'perDay', 'perWeek', 'perMonth', 'unstated');
CREATE TYPE delivery_scope AS ENUM ('none', 'city', 'region', 'kingdom', 'unstated');

-- ---------------------------------------------------------------------------
-- Identity, verification and abuse
-- ---------------------------------------------------------------------------

-- VerificationStatus (verification.dart). `unverified` is the resting state of
-- an account that has never submitted; a request row itself is never that.
CREATE TYPE verification_status AS ENUM ('unverified', 'pending', 'verified', 'rejected');

-- VerificationDocument — what the contractor uploaded.
CREATE TYPE verification_document AS ENUM ('commercialRegistration', 'freelanceCertificate');

-- The Wathq registry's answer (`backend/functions/wathq.js` Outcome). Six values, not
-- seven: there is no `notChecked`. "The scan has not run" is the column being
-- NULL, and conflating the two would make a registry that was unreachable
-- indistinguishable from one nobody asked.
--
-- Only `confirmed` is an automatic approval. `unavailable` is never held
-- against the contractor — we could not get an answer, which is our problem.
CREATE TYPE registry_outcome AS ENUM
  ('confirmed', 'nameMismatch', 'inactive', 'notFound', 'unavailable', 'notConfigured');

-- ReportedContentKind and ReportReason (content_report_model.dart).
CREATE TYPE report_kind AS ENUM
  ('profile', 'good', 'askedService', 'chatMessage', 'comment', 'offer',
   'ideaPhoto', 'review', 'sponsoredAd', 'property');
CREATE TYPE report_reason AS ENUM
  ('spam', 'offensive', 'scam', 'prohibitedGoods', 'impersonation', 'other');
CREATE TYPE report_status AS ENUM ('pending', 'resolved', 'dismissed');

-- ---------------------------------------------------------------------------
-- The complaints register (REGA)
-- ---------------------------------------------------------------------------
-- Published vocabulary: a complainant is told which of these their case is in,
-- and the procedure page lists them. Changing one is a regulatory change, not
-- a refactor.

-- ComplaintStatus (complaint.dart). `withdrawn` and `appealed` are the
-- complainant's to reach; `0130_complaints` withholds them from moderators, so
-- nobody can withdraw a complaint made against the platform.
CREATE TYPE complaint_status AS ENUM
  ('received', 'inReview', 'awaitingComplainant', 'appealed', 'resolved', 'rejected', 'withdrawn');

CREATE TYPE complaint_category AS ENUM
  ('ad', 'advertiser', 'service', 'payment', 'privacy', 'other');

-- ComplaintAction — what was actually done. `none` last, as declared: it is
-- the absence of an action, not the first one.
CREATE TYPE complaint_action AS ENUM
  ('underStudy', 'clarificationRequested', 'adCorrected', 'adRemoved',
   'advertiserWarned', 'advertiserSuspended', 'listingLicenceChecked',
   'refunded', 'platformFixed', 'referredToAuthority', 'noViolationFound',
   'outOfScope', 'duplicate', 'none');

-- Who authored a timeline stage (`backend/functions/complaints.js`). An audit trail
-- the audited party maintains is not evidence, so the two are never conflated.
CREATE TYPE complaint_actor AS ENUM ('platform', 'complainant');

-- ---------------------------------------------------------------------------
-- Notifications, sessions and machinery
-- ---------------------------------------------------------------------------

-- NotificationType (notification_model.dart), all thirteen, in the order the
-- Dart declares. This is the list `firestore.rules:1564-1570` re-types by hand.
CREATE TYPE notification_type AS ENUM
  ('newRating', 'newComment', 'serviceRequested', 'matchingProject',
   'goodInterest', 'applicationUpdate', 'requestUpdate', 'contactRequest',
   'newMessage', 'sponsoredAdUpdate', 'propertyUpdate', 'listingUpdate', 'system');

-- What a notification's tap opens. `NotificationTarget` in the Dart declares a
-- seventh, `chat`, which is deliberately absent here: it is carried only by a
-- *push* payload and never written to the inbox, because chat does not create
-- notification documents. `firestore.rules:1571-1573` allows exactly these six
-- on a stored row, and the enum is what the column can hold.
CREATE TYPE notification_target AS ENUM
  ('worker', 'good', 'request', 'sponsoredAd', 'property', 'listing');

-- The four shortlists, today four subcollections whose names are their type:
-- `saved`, `savedGoods`, `savedRequests`, `savedProperties`.
CREATE TYPE saved_kind AS ENUM ('contractor', 'listing', 'request', 'property');

-- How the code was sent. `sms` is accepted and answered 503 until a Saudi
-- gateway exists: the channel it used to mean was Firebase Phone Auth, which
-- leaves with Firebase Auth. Keeping the value means no client change when SMS
-- returns.
CREATE TYPE otp_channel AS ENUM ('whatsapp', 'sms');

-- Where a push token came from. No Dart enum — the clients send the platform
-- they are.
CREATE TYPE device_platform AS ENUM ('ios', 'android', 'web');

-- The transactional outbox's own lifecycle. `dead` is a row that exhausted its
-- attempts and is waiting for a person; it is not an error state the worker
-- retries, which is the point of naming it.
CREATE TYPE outbox_status AS ENUM ('pending', 'processing', 'done', 'dead');
