import '../models/notification_model.dart';

/// One notification, fully composed and ready to write.
///
/// Deliberately inert: it holds copy and a deep link and knows nothing about
/// Firestore, so a caller cannot accidentally spend a write by constructing
/// one. `NotificationsFirestore.createEvent` / `NotificationsCubit.sendEvent`
/// are what turn it into a document.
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
/// Every entry here reaches the recipient **twice over one write** — as an
/// inbox row, and as a push notification fanned out by the
/// `onNotificationCreated` Cloud Function watching that same document. Adding
/// an event is therefore only ever: add a factory here, call it from the flow.
///
/// Copy is Arabic, second person, and says who did what — a push that reads
/// "لديك إشعار جديد" is worth nothing on a lock screen.
///
/// The one event that is not here is a chat message, which pushes from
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

  /// Keeps a body readable on a lock screen, where anything past roughly this
  /// length is truncated by the OS anyway.
  static String _excerpt(String raw, {int max = 60}) {
    final String trimmed = raw.trim();
    if (trimmed.length <= max) return trimmed;
    return '${trimmed.substring(0, max)}...';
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

  /// A customer commented on a contractor's profile. → the contractor.
  static NotificationEvent newComment({
    required String commenterName,
    required String commenterPhone,
    required String comment,
    required String workerPhone,
  }) {
    return NotificationEvent(
      type: NotificationType.newComment,
      title: 'تعليق جديد',
      body: '${_name(commenterName)}: ${_excerpt(comment)}',
      targetId: workerPhone,
      targetType: NotificationTarget.worker,
      actorPhone: commenterPhone,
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

  /// A contractor applied to a request. → the customer who posted it.
  static NotificationEvent applicationFiled({
    required String contractorName,
    required String contractorPhone,
    required String customerPhone,
    required String serviceDate,
  }) {
    return NotificationEvent(
      type: NotificationType.serviceRequested,
      title: 'عرض جديد على طلبك',
      body: '${_name(contractorName)} قدّم عرضًا على طلبك، اطّلع عليه الآن',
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
      body: 'اعتذر ${_name(customerName)} عن عرضك على هذا الطلب',
      targetId: NotificationTarget.compose(customerPhone, serviceDate),
      targetType: NotificationTarget.request,
      actorPhone: customerPhone,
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
  /// just been deleted, and a tap that resolves to "لم يعد هذا العنصر متاحا"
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
