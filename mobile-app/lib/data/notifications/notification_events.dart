// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/notification_model.dart';
import '../text_cut.dart';

/// One notification, fully composed and ready to write.
///
/// Deliberately inert: it holds copy and a deep link and knows nothing about
/// any store, so a caller cannot accidentally spend a write by constructing
/// one. Nothing in the app turns one into a row any more: the API's server
/// writes every notice (`NotificationsInbox`). On Firestore,
/// `NotificationsFirestore.createEvent` / `NotificationsCubit.sendEvent` did.
class NotificationEvent {
  final NotificationType type;
  final String title;
  final String body;
  final String? targetId;
  final String? targetType;

  /// Whose action this announces. `null` only for a system notice nobody
  /// triggered. See [NotificationModel.actorPhone] — this is what lets a block
  /// suppress both the push and the inbox row.
  final String? actorPhone;

  const NotificationEvent({
    required this.type,
    required this.title,
    required this.body,
    this.targetId,
    this.targetType,
    this.actorPhone,
  });
}

/// Every notification this app can send, in one place.
///
/// The point of the catalogue is that the answer to "what does مقاولون notify
/// people about?" is this file and nothing else. Copy that lives at the call
/// site drifts: the same event ends up phrased three ways, and an event that
/// was never wired up is invisible because there is no list to check it
/// against.
///
/// On Firestore every entry here reached the recipient **twice over one
/// write** — as an inbox row, and as a push notification fanned out by the
/// `onNotificationCreated` Cloud Function watching that same document. Adding
/// an event was therefore only ever: add a factory here, call it from the flow.
///
/// Copy is Arabic, second person, and says who did what — a push that reads
/// "لديك إشعار جديد" is worth nothing on a lock screen.
///
/// The one event that is not here is a chat message, which pushed from
/// `onChatMessageCreated` without an inbox document. See [NotificationModel].
class NotificationEvents {
  const NotificationEvents._();

  /// Shown in place of a name for a user the acting screen could not identify
  /// (a guest browsing goods, an account deleted mid-flow).
  static const String _someone = 'أحد المستخدمين';

  static String _name(String? raw) {
    final String trimmed = (raw ?? '').trim();
    return trimmed.isEmpty ? _someone : trimmed;
  }

  /// An amount as it reads in a notification body: '420,000 ريال'.
  ///
  /// Deliberately duplicated from `plan_widgets.dart` rather than imported:
  /// this catalogue is inert data and knows nothing about the UI layer, and a
  /// notification must not start depending on a widget file to render its own
  /// text.
  static String _riyals(num amount) {
    final int rounded = amount.round();
    final String digits = rounded.abs().toString();
    final StringBuffer buffer = StringBuffer();
    for (int i = 0; i < digits.length; i++) {
      if (i > 0 && (digits.length - i) % 3 == 0) buffer.write(',');
      buffer.write(digits[i]);
    }
    return '$buffer ريال';
  }

  /// Keeps a body readable on a lock screen, where anything past roughly this
  /// length is truncated by the OS anyway.
  static String _excerpt(String raw, {int max = 60}) {
    final String trimmed = raw.trim();
    if (trimmed.length <= max) return trimmed;
    return '${cutText(trimmed, max)}...';
  }

  // ===========================================================================
  // Contractor profile
  // ===========================================================================

  /// A customer rated a contractor. → the contractor.
  static NotificationEvent newRating({
    required String raterName,
    required String raterPhone,
    required double rate,
    required String workerPhone,
  }) {
    return NotificationEvent(
      type: NotificationType.newRating,
      title: 'تقييم جديد',
      body: '${_name(raterName)} قام بتقييمك بـ ${rate.toStringAsFixed(1)} من 5',
      targetId: workerPhone,
      targetType: NotificationTarget.worker,
      actorPhone: raterPhone,
    );
  }

  /// One side of a finished project rated the other. → whoever was rated.
  ///
  /// Distinct from [newRating], which announces a *public profile review* and
  /// therefore links to the profile it landed on. This one is symmetric: a
  /// customer can be rated too, and a customer has no profile page — a `worker`
  /// link built from their number resolved to a contractor screen for somebody
  /// who is not a contractor. The project both sides share is the thing that
  /// actually explains the rating, so that is what it opens.
  static NotificationEvent projectRating({
    required String raterName,
    required String raterPhone,
    required double rate,
    required String customerPhone,
    required String serviceDate,
  }) {
    return NotificationEvent(
      type: NotificationType.newRating,
      title: 'تقييم جديد',
      body: '${_name(raterName)} قام بتقييمك بـ ${rate.toStringAsFixed(1)} من 5',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: raterPhone,
    );
  }

  /// A contractor answered a review somebody left them. → the reviewer.
  ///
  /// Replaces the old `newComment`, which built copy for a feature that no
  /// longer exists — profile comments were folded into reviews, and the factory
  /// sat here with no call sites while the *reply* to a review, the one message
  /// in this flow somebody is actually waiting on, notified nobody at all. A
  /// customer who writes a review and gets answered a week later had no way to
  /// find out short of reopening the profile.
  ///
  /// Keeps [NotificationType.newComment] as its wire type: the type is what
  /// picks the tile's icon and colour, a reply *is* a comment, and reusing it
  /// leaves every already-delivered document rendering exactly as before.
  static NotificationEvent reviewReplied({
    required String contractorName,
    required String contractorPhone,
    required String reply,
  }) {
    return NotificationEvent(
      type: NotificationType.newComment,
      title: 'رد على تقييمك',
      body: '${_name(contractorName)}: ${_excerpt(reply)}',
      targetId: contractorPhone,
      targetType: NotificationTarget.worker,
      actorPhone: contractorPhone,
    );
  }

  /// Somebody tapped call or WhatsApp on a contractor's profile. → the
  /// contractor.
  ///
  /// The app cannot know whether the call was actually placed — only that the
  /// dialler was opened — so the copy claims no more than that.
  static NotificationEvent contractorContacted({
    required String customerName,
    required String customerPhone,
    required String workerPhone,
  }) {
    return NotificationEvent(
      type: NotificationType.contactRequest,
      title: 'تواصل جديد',
      body: '${_name(customerName)} فتح تواصلًا معك من خلال ملفك في مقاولون',
      targetId: workerPhone,
      targetType: NotificationTarget.worker,
      actorPhone: customerPhone,
    );
  }

  // ===========================================================================
  // Goods marketplace
  // ===========================================================================

  /// Somebody tapped call or WhatsApp on a good. → the good's owner.
  static NotificationEvent goodInterest({
    required String interestedName,
    required String interestedPhone,
    required String goodName,
    required String ownerPhone,
    required String goodDate,
  }) {
    return NotificationEvent(
      type: NotificationType.goodInterest,
      title: 'مهتم بمنتجك',
      body: '${_name(interestedName)} مهتم بـ "${_excerpt(goodName, max: 40)}" '
          'وتواصل معك بشأنه',
      targetId: NotificationTarget.compose(ownerPhone, goodDate),
      targetType: NotificationTarget.good,
      actorPhone: interestedPhone,
    );
  }

  // ===========================================================================
  // Service requests and applications
  // ===========================================================================

  /// A project matching a contractor's trades has just been posted. → that
  /// contractor.
  ///
  /// The event that makes categories worth having. Without it, a trade on a
  /// request only helps a contractor who already happened to open the app;
  /// with it, the work reaches the people who do it.
  ///
  /// Leads with the trade and the city, because those are what decide whether
  /// it is worth opening — a lock screen has room for one useful sentence.
  ///
  /// **This was the one entry in the catalogue the client did not send.** It
  /// was emitted by the `onAskedServiceCreated` Cloud Function, which fanned out
  /// on the project write itself — the client used to do it, and it cost the
  /// publishing customer up to five queries and twenty-five writes on their own
  /// device.
  ///
  /// It stays here because this file is meant to be the complete answer to
  /// "what does مقاولون notify people about?", and an event missing from the
  /// list is invisible. Kept in sync by hand with `announceBody()` in
  /// `backend/functions/index.js`: **if you change the copy, change it in both** — this
  /// is the only string in the app that exists twice, and it is the price of
  /// moving the fan-out server-side.
  static NotificationEvent matchingRequest({
    required String trade,
    required String location,
    required String customerPhone,
    required String serviceDate,
    num budgetMax = 0,
  }) {
    final String where = location.trim().isEmpty ? '' : ' في ${location.trim()}';
    final String budget =
        budgetMax > 0 ? ' بميزانية حتى ${_riyals(budgetMax)}' : '';
    return NotificationEvent(
      // Not `serviceRequested`: this is the one event the
      // `matchingProjects` mute switch is meant to govern, and it cannot be
      // told apart from a stage approval unless it carries its own type. See
      // [NotificationType.matchingProject].
      type: NotificationType.matchingProject,
      title: 'مشروع جديد يناسب تخصصك',
      body: 'تم نشر مشروع "${_excerpt(trade, max: 30)}"$where$budget. '
          'قدّم عرضك الآن',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: customerPhone,
    );
  }

  /// A customer asked a specific contractor to quote. → that contractor.
  ///
  /// The link the app was missing between its two halves: a customer could
  /// browse the directory and find somebody, and could post a project, but had
  /// no way to connect the two. Finding the right contractor and then hoping
  /// they happen to scroll past your project is not a marketplace.
  ///
  /// Distinct from [matchingRequest] on purpose, and worded so: being picked
  /// out by name is a much stronger signal than matching a trade filter, and a
  /// contractor should be able to tell the two apart on a lock screen.
  static NotificationEvent invitedToBid({
    required String customerName,
    required String customerPhone,
    required String serviceDate,
    required String projectSummary,
    required String location,
  }) {
    final String where = location.trim().isEmpty ? '' : ' في ${location.trim()}';
    return NotificationEvent(
      type: NotificationType.serviceRequested,
      title: 'دعوة لتقديم عرض',
      body: 'دعاك ${_name(customerName)} لتقديم عرض على مشروع'
          '$where: ${_excerpt(projectSummary, max: 50)}',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: customerPhone,
    );
  }

  /// A contractor applied to a request. → the customer who posted it.
  ///
  /// [price] is the quoted total, or `0` when the contractor priced the job
  /// "after a site visit". A figure on the lock screen is the difference
  /// between a notification the customer opens now and one they open later:
  /// "قدّم عرضًا بـ 420,000 ريال" is a decision, "قدّم عرضًا" is an errand.
  static NotificationEvent applicationFiled({
    required String contractorName,
    required String contractorPhone,
    required String customerPhone,
    required String serviceDate,
    num price = 0,
  }) {
    return NotificationEvent(
      type: NotificationType.serviceRequested,
      title: 'عرض جديد على طلبك',
      body: price > 0
          ? '${_name(contractorName)} قدّم عرضًا بـ ${_riyals(price)} على طلبك'
          : '${_name(contractorName)} قدّم عرضًا على طلبك، اطّلع عليه الآن',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: contractorPhone,
    );
  }

  /// The customer accepted an application. → the contractor who filed it.
  static NotificationEvent applicationApproved({
    required String customerName,
    required String customerPhone,
    required String serviceDate,
  }) {
    return NotificationEvent(
      type: NotificationType.applicationUpdate,
      title: 'تم قبول عرضك',
      body: '${_name(customerName)} قبل عرضك، يمكنك الآن التواصل معه مباشرة',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: customerPhone,
    );
  }

  /// The customer rejected an application. → the contractor who filed it.
  static NotificationEvent applicationRejected({
    required String customerName,
    required String customerPhone,
    required String serviceDate,
  }) {
    return NotificationEvent(
      type: NotificationType.applicationUpdate,
      title: 'لم يتم قبول عرضك',
      body: 'اعتذر ${_name(customerName)} عن عرضك على هذا الطلب، وأُغلق العرض، فلا يمكن تعديله أو إرسال عرض آخر على هذا الطلب',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: customerPhone,
    );
  }

  /// A contractor took their offer back. → the customer considering it.
  ///
  /// Worth a push: the customer may have been about to accept this price, and
  /// finding out by refreshing a list is how a marketplace loses their trust.
  static NotificationEvent offerWithdrawn({
    required String contractorName,
    required String contractorPhone,
    required String customerPhone,
    required String serviceDate,
  }) {
    return NotificationEvent(
      type: NotificationType.applicationUpdate,
      title: 'تم سحب أحد العروض',
      body: 'سحب ${_name(contractorName)} عرضه على طلبك',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: contractorPhone,
    );
  }

  // ------------------------------------------------ التفاوض على العرض

  /// One side put a number back to the other. → the side that now owes a reply.
  ///
  /// Reuses [NotificationType.applicationUpdate] rather than introducing a
  /// type of its own. That is not laziness: on Firestore a new type had to be
  /// registered in five places — the enum and its wire string, the `type in [...]` allowlist
  /// in `firestore.rules`, the `targetType` allowlist, a factory here, and
  /// `channelFor` plus the settings screen — and `listingUpdate` sat in the
  /// enum and missing from the rules for weeks, which meant the marketplace's
  /// moderator doorbell was refused by the database and swallowed by a
  /// catch. `applicationUpdate` is already allowlisted, already routed to
  /// «عملي», and already means exactly this.
  static NotificationEvent counterOfferProposed({
    required String byName,
    required String byPhone,
    required String customerPhone,
    required String serviceDate,
    required num price,
  }) {
    return NotificationEvent(
      type: NotificationType.applicationUpdate,
      title: 'عرض مقابل جديد',
      body: price > 0
          ? '${_name(byName)} يقترح ${price.round()} ريال'
          : '${_name(byName)} ردّ على العرض',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: byPhone,
    );
  }

  /// The exchange ended. → the other side.
  static NotificationEvent counterOfferSettled({
    required bool accepted,
    required String byName,
    required String byPhone,
    required String customerPhone,
    required String serviceDate,
  }) {
    return NotificationEvent(
      type: NotificationType.applicationUpdate,
      title: accepted ? 'تم قبول العرض المقابل' : 'تم رفض العرض المقابل',
      body: accepted
          ? '${_name(byName)} وافق على السعر المقترح'
          : '${_name(byName)} لم يوافق على السعر المقترح',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: byPhone,
    );
  }

  /// Somebody proposed a site visit on an offer. → the other side.
  ///
  /// Worth a push on its own. A proposed visit is a question with a date on it,
  /// and one that goes unanswered until the other party happens to reopen the
  /// project is a visit that does not happen.
  static NotificationEvent siteVisitProposed({
    required String proposerName,
    required String proposerPhone,
    required String customerPhone,
    required String serviceDate,
    required String whenLabel,
  }) {
    return NotificationEvent(
      type: NotificationType.applicationUpdate,
      title: 'طلب معاينة للموقع',
      body: '${_name(proposerName)} يقترح معاينة الموقع $whenLabel',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: proposerPhone,
    );
  }

  /// The other side confirmed the proposed visit. → whoever proposed it.
  static NotificationEvent siteVisitConfirmed({
    required String confirmerName,
    required String confirmerPhone,
    required String customerPhone,
    required String serviceDate,
    required String whenLabel,
  }) {
    return NotificationEvent(
      type: NotificationType.applicationUpdate,
      title: 'تم تأكيد موعد المعاينة',
      body: 'أكد ${_name(confirmerName)} معاينة الموقع $whenLabel',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: confirmerPhone,
    );
  }

  /// The other side could not make the proposed time. → whoever proposed it.
  static NotificationEvent siteVisitDeclined({
    required String declinerName,
    required String declinerPhone,
    required String customerPhone,
    required String serviceDate,
  }) {
    return NotificationEvent(
      type: NotificationType.applicationUpdate,
      title: 'تعذر موعد المعاينة',
      body: 'اعتذر ${_name(declinerName)} عن موعد المعاينة المقترح، '
          'يمكنكما الاتفاق على موعد آخر',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: declinerPhone,
    );
  }

  /// The customer closed or reopened a request. → everyone who applied to it.
  static NotificationEvent requestOpenChanged({
    required String customerName,
    required bool isOpen,
    required String customerPhone,
    required String serviceDate,
  }) {
    return NotificationEvent(
      type: NotificationType.requestUpdate,
      title: isOpen ? 'تم إعادة فتح الطلب' : 'تم إغلاق الطلب',
      body: isOpen
          ? 'أعاد ${_name(customerName)} فتح الطلب الذي قدّمت عليه'
          : 'أغلق ${_name(customerName)} الطلب الذي قدّمت عليه',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: customerPhone,
    );
  }

  /// The customer confirmed the project is finished. → the hired contractor.
  ///
  /// This is the moment the job lands on the contractor's public
  /// completed-work count, which is exactly the kind of news worth a push:
  /// it is their reputation moving, caused by somebody else, on a document
  /// nothing of theirs polls.
  static NotificationEvent projectCompleted({
    required String customerName,
    required String customerPhone,
    required String serviceDate,
  }) {
    return NotificationEvent(
      type: NotificationType.requestUpdate,
      title: 'تم إنجاز المشروع',
      body: 'أكد ${_name(customerName)} إنجاز المشروع الذي عملت عليه، '
          'وأضيف إلى أعمالك المنجزة',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: customerPhone,
    );
  }

  /// The customer edited a request's details. → everyone who applied to it.
  ///
  /// Applicants priced their offer against the old text, so this is a material
  /// change to something they already committed to, not a cosmetic edit.
  static NotificationEvent requestEdited({
    required String customerName,
    required String customerPhone,
    required String serviceDate,
  }) {
    return NotificationEvent(
      type: NotificationType.requestUpdate,
      title: 'تم تعديل تفاصيل الطلب',
      body: 'عدّل ${_name(customerName)} تفاصيل الطلب الذي قدّمت عليه، '
          'راجع العرض الذي أرسلته',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: customerPhone,
    );
  }

  /// The customer deleted a request. → everyone who applied to it.
  ///
  /// Carries **no** deep link on purpose: the document it would point at has
  /// just been deleted, and a tap that resolves to "لم يعد هذا العنصر متاحًا"
  /// is a worse experience than a row that plainly does not invite a tap.
  static NotificationEvent requestWithdrawn({
    required String customerName,
    required String customerPhone,
  }) {
    return NotificationEvent(
      type: NotificationType.requestUpdate,
      title: 'تم حذف الطلب',
      body: 'حذف ${_name(customerName)} الطلب الذي قدّمت عليه',
      actorPhone: customerPhone,
    );
  }

  // ===========================================================================
  // Staged payment plan
  // ===========================================================================

  /// The customer drafted or re-drafted the plan. → the contractor.
  static NotificationEvent planProposed({
    required bool isFirstDraft,
    required String customerPhone,
    required String serviceDate,
  }) {
    return NotificationEvent(
      type: NotificationType.serviceRequested,
      title: 'خطة دفعات جديدة',
      body: isFirstDraft
          ? 'أرسل لك العميل خطة مراحل ودفعات للمشروع، بانتظار موافقتك'
          : 'تم تعديل خطة المراحل والدفعات، بانتظار موافقتك مرة أخرى',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: customerPhone,
    );
  }

  /// The contractor accepted the plan. → the customer.
  static NotificationEvent planAccepted({
    required String contractorName,
    required String contractorPhone,
    required String customerPhone,
    required String serviceDate,
  }) {
    return NotificationEvent(
      type: NotificationType.serviceRequested,
      title: 'تمت الموافقة على الخطة',
      body: '${_name(contractorName)} وافق على خطة المراحل والدفعات',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: contractorPhone,
    );
  }

  /// The contractor finished a stage. → the customer, who has to sign it off.
  static NotificationEvent stageSubmitted({
    required String stageTitle,
    required String contractorPhone,
    required String customerPhone,
    required String serviceDate,
  }) {
    return NotificationEvent(
      type: NotificationType.serviceRequested,
      title: 'مرحلة بانتظار الاعتماد',
      body: 'أنهى المقاول مرحلة "${_excerpt(stageTitle, max: 40)}" '
          'وبانتظار اعتمادك',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: contractorPhone,
    );
  }

  /// The customer signed a stage off. → the contractor.
  static NotificationEvent stageApproved({
    required String stageTitle,
    required String customerPhone,
    required String serviceDate,
  }) {
    return NotificationEvent(
      type: NotificationType.serviceRequested,
      title: 'تم اعتماد المرحلة',
      body: 'اعتمد العميل مرحلة "${_excerpt(stageTitle, max: 40)}"',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: customerPhone,
    );
  }

  /// The customer confirmed a stage payment. → the contractor.
  static NotificationEvent stagePaid({
    required String stageTitle,
    required String customerPhone,
    required String serviceDate,
  }) {
    return NotificationEvent(
      type: NotificationType.serviceRequested,
      title: 'تم تأكيد السداد',
      body: 'أكد العميل سداد دفعة مرحلة "${_excerpt(stageTitle, max: 40)}"',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: customerPhone,
    );
  }

  // ===========================================================================
  // Sponsored announcements
  // ===========================================================================

  /// Somebody published an announcement and it is waiting for a decision.
  /// Who hears of it is the API server's to choose, as for every notice (the
  /// class's header); `Moderators.phones` decides nothing (V4).
  ///
  /// The queue is the whole reason the review step is survivable. Without this
  /// an admin has to *remember* to open the panel, and an announcement somebody
  /// published on a Friday sits unseen until they do — which, from the author's
  /// side, is indistinguishable from a refusal.
  static NotificationEvent sponsoredAdSubmitted({
    required String adId,
    required String title,
    required String publisherName,
    required String publisherPhone,
  }) {
    return NotificationEvent(
      type: NotificationType.sponsoredAdUpdate,
      title: 'إعلان جديد بانتظار المراجعة',
      body: '${_name(publisherName)}: "${_excerpt(title, max: 40)}"',
      targetId: adId,
      targetType: NotificationTarget.sponsoredAd,
      actorPhone: publisherPhone,
    );
  }

  /// An admin let an announcement through. -> its author.
  static NotificationEvent sponsoredAdApproved({
    required String adId,
    required String title,
  }) {
    return NotificationEvent(
      type: NotificationType.sponsoredAdUpdate,
      title: 'تم نشر إعلانك',
      body: 'إعلانك "${_excerpt(title, max: 40)}" ظاهر الآن في أعلى الصفحة '
          'الرئيسية',
      targetId: adId,
      targetType: NotificationTarget.sponsoredAd,
    );
  }

  /// An admin refused an announcement. -> its author, with the reason.
  ///
  /// The reason is in the body rather than only on the ad's own screen,
  /// deliberately. A refusal the author has to go looking for is a refusal that
  /// reads as the app having eaten their post, and the note is the only thing
  /// that tells them what to change before trying again.
  ///
  /// [reason] is optional because an admin in a hurry may not write one, and a
  /// notification that says nothing is still better than none.
  static NotificationEvent sponsoredAdRejected({
    required String adId,
    required String title,
    String reason = '',
  }) {
    final String note = reason.trim();
    return NotificationEvent(
      type: NotificationType.sponsoredAdUpdate,
      title: 'لم يتم نشر إعلانك',
      body: note.isEmpty
          ? 'إعلانك "${_excerpt(title, max: 40)}" لم يُقبل. يمكنك تعديله '
              'وإعادة إرساله'
          : 'إعلانك "${_excerpt(title, max: 30)}": ${_excerpt(note, max: 80)}',
      targetId: adId,
      targetType: NotificationTarget.sponsoredAd,
    );
  }

  // ===========================================================================
  // Property listings
  // ===========================================================================

  /// Somebody submitted a property listing and it is waiting for a decision.
  /// Same doorbell, same reason, as [sponsoredAdSubmitted].
  static NotificationEvent propertySubmitted({
    required String propertyId,
    required String title,
    required String ownerName,
    required String ownerPhone,
  }) {
    return NotificationEvent(
      type: NotificationType.propertyUpdate,
      title: 'عقار جديد بانتظار المراجعة',
      body: '${_name(ownerName)}: "${_excerpt(title, max: 40)}"',
      targetId: propertyId,
      targetType: NotificationTarget.property,
      actorPhone: ownerPhone,
    );
  }

  /// An admin let a listing through. -> its author.
  ///
  /// SENT SERVER-SIDE: `onPropertyDecided` in `backend/functions/index.js` writes
  /// this row with a deterministic id (idempotent against redelivery), so no
  /// client calls this factory today. It stays as the canonical copy the
  /// function's strings must match — KEEP THE TWO IN SYNC.
  static NotificationEvent propertyApproved({
    required String propertyId,
    required String title,
  }) {
    return NotificationEvent(
      type: NotificationType.propertyUpdate,
      title: 'تم نشر إعلانك العقاري',
      body: 'إعلانك "${_excerpt(title, max: 40)}" ظاهر الآن في قسم العقارات',
      targetId: propertyId,
      targetType: NotificationTarget.property,
    );
  }

  /// An admin refused a listing. -> its author, with the reason in the body —
  /// a refusal the author has to go looking for reads as the app having eaten
  /// their post, exactly as [sponsoredAdRejected] documents.
  ///
  /// SENT SERVER-SIDE, like [propertyApproved] — the canonical copy for
  /// `onPropertyDecided`. KEEP THE TWO IN SYNC.
  static NotificationEvent propertyRejected({
    required String propertyId,
    required String title,
    String reason = '',
  }) {
    final String note = reason.trim();
    return NotificationEvent(
      type: NotificationType.propertyUpdate,
      title: 'لم يتم نشر إعلانك العقاري',
      body: note.isEmpty
          ? 'إعلانك "${_excerpt(title, max: 40)}" لم يُقبل. يمكنك تعديله '
              'وإعادة إرساله'
          : 'إعلانك "${_excerpt(title, max: 30)}": ${_excerpt(note, max: 80)}',
      targetId: propertyId,
      targetType: NotificationTarget.property,
    );
  }

  // ===========================================================================
  // Marketplace listings
  // ===========================================================================

  /// Somebody submitted a listing to سوق المواد والمعدات and it is waiting for
  /// a decision. Same doorbell, same reason, as [propertySubmitted].
  static NotificationEvent listingSubmitted({
    required String listingId,
    required String title,
    required String ownerName,
    required String ownerPhone,
  }) {
    return NotificationEvent(
      type: NotificationType.listingUpdate,
      title: 'عرض جديد بانتظار المراجعة',
      body: '${_name(ownerName)}: "${_excerpt(title, max: 40)}"',
      targetId: listingId,
      targetType: NotificationTarget.listing,
      actorPhone: ownerPhone,
    );
  }

  /// An admin let a listing through. -> its seller.
  ///
  /// SENT SERVER-SIDE: `onListingDecided` in `backend/functions/index.js` writes this
  /// row with a deterministic id, so no client calls this factory today. It
  /// stays as the canonical copy the function's strings must match — KEEP THE
  /// TWO IN SYNC, exactly as [propertyApproved] does.
  static NotificationEvent listingApproved({
    required String listingId,
    required String title,
  }) {
    return NotificationEvent(
      type: NotificationType.listingUpdate,
      title: 'تم نشر عرضك في السوق',
      body: 'عرضك "${_excerpt(title, max: 40)}" ظاهر الآن في سوق المواد '
          'والمعدات',
      targetId: listingId,
      targetType: NotificationTarget.listing,
    );
  }

  /// An admin refused a listing. -> its seller, with the reason in the body.
  ///
  /// SENT SERVER-SIDE, like [listingApproved]. KEEP THE TWO IN SYNC.
  static NotificationEvent listingRejected({
    required String listingId,
    required String title,
    String reason = '',
  }) {
    final String note = reason.trim();
    return NotificationEvent(
      type: NotificationType.listingUpdate,
      title: 'لم يتم نشر عرضك',
      body: note.isEmpty
          ? 'عرضك "${_excerpt(title, max: 40)}" لم يُقبل. يمكنك تعديله '
              'وإعادة إرساله'
          : 'عرضك "${_excerpt(title, max: 30)}": ${_excerpt(note, max: 80)}',
      targetId: listingId,
      targetType: NotificationTarget.listing,
    );
  }

  // ===========================================================================
  // Account
  // ===========================================================================

  /// First launch after an account is created. → the new user, once.
  ///
  /// This is the only event a user receives about their own action, and it
  /// earns that: it is what proves to them that notifications work at all, on
  /// the one screen where they have just granted the permission.
  static NotificationEvent welcome({
    required String name,
    required bool isCustomer,
  }) {
    return NotificationEvent(
      type: NotificationType.system,
      title: 'أهلًا بك في مقاولون، ${_name(name)}',
      body: isCustomer
          ? 'انشر طلبك الأول وسيصلك إشعار فور تقديم المقاولين لعروضهم'
          : 'أكمل ملفك وأضف خدماتك، وسيصلك إشعار بكل طلب جديد يناسبك',
    );
  }
}
