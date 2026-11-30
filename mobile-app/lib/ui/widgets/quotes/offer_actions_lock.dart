// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// When the contractor's own doors on a sent offer are shut (offrw B2, push 4a; plan §3.2 S13-S15, §13.1 item 12, case CO44/CO45,
// APP-LOCK): «حدد السعر» and «تحديث التفاصيل» are not drawn over a project that is closed, completed, cancelled, taken down, or
// shared with someone the contractor blocked; the place where the button would be says why instead. One predicate, so the two
// doors can never disagree about it.
import '../../../data/models/asked_service_model.dart';
import '../../../data/models/offer_change_model.dart';
import '../../../data/models/service_application_model.dart';

/// The project is closed, completed or cancelled: the offer waits, and nothing about it changes until the customer reopens it
/// (the server: `not_open`).
const String kOfferProjectClosedLine = 'لا يمكن تحديث هذا العرض الآن لأن المشروع مغلق';

/// The customer's card of a PENDING offer over a project that is closed (S13, plan §3.2): «قبول», «سعر مقابل» and the three answers are
/// refused (`project_open`, `not_open`), so they are not drawn; «رفض» is (the door refuses a hire only). One line says why, in the
/// contractor side's style, where the buttons would be. It names the schedule talk too: the contractor's waiting proposal has no answers
/// under it either (B review, L-2). A draft of the owner's words.
const String kCustomerOfferClosedLine = 'المشروع مغلق، فلا يمكن قبول هذا العرض أو التفاوض على سعره أو موعده. أعد فتح المشروع لمتابعته، أو ارفض العرض.';

/// The project was hidden by a moderator (the server: `not_open`).
const String kOfferProjectGoneLine = 'لا يمكن تحديث هذا العرض الآن لأن المشروع غير متاح';

/// A block between the two (the server: `blocked`): the wording of the card's own line for it (plan §13.4.1 CU28).
const String kOfferBlockedLine = 'لا يمكن متابعة هذا العرض بسبب الحظر';

/// The line that says why the contractor's doors on [offer] are shut over [project], or null where they are open. Only a PENDING
/// offer has such doors; a closed offer (hired, refused, withdrawn, passed over) says its own state elsewhere, so this says
/// nothing for it: ask [offerMayChange] when the question is «may I draw the button». The one exception is an offer a moderator's cancel of
/// the project ended ([ServiceApplication.modCancelled], pending or hired): its project is gone to him, so it says so.
///
/// What the app can see of the three locks: the project's status (closed, completed, cancelled), a takedown the owner's reads
/// mark, and a customer the reader blocked (D2's `customerBlockedByCaller`). A block the customer put on the contractor, and a
/// customer whose account is gone, hide the project from the contractor altogether, so no page draws a button over them.
String? offerActionsLock(ServiceApplication offer, AskedService project) {
  // A moderator's cancel of the project ended the offer, pending or hired (the mark): the project is gone to the contractor, and the page he holds may still be the
  // one read before it (it reads again when it is shown, or on a push), so the offer itself says it, whatever that page's project still says. No new sentence: the
  // line a taken-down project already has.
  if (offer.modCancelled) return kOfferProjectGoneLine;
  if (!offer.isPending) return null;
  if (project.customerBlockedByCaller) return kOfferBlockedLine;
  if (project.takenDown) return kOfferProjectGoneLine;
  if (!project.isOpen) return kOfferProjectClosedLine;
  return null;
}

/// The project takes no visit now (the server: `project_open`, 0521): a visit is arranged on a pending offer of an OPEN project, or on the hired offer of a project under
/// way, and on nothing else. The owner approved the words on 27 Nov 2026 («1-yes»).
const String kVisitClosedLine = 'لا يمكن ترتيب معاينة الآن لأن المشروع مغلق';

/// … the VIEWER blocked the other account (the server: `blocked`), and … the project was hidden by a moderator. The visit card's OWN lines (the offer's lock line, [kOfferBlockedLine], says the same of the
/// offer's other doors on the same page, and the two must not read as one sentence said twice). The owner approved the words on 27 Nov 2026 («1-yes»).
///
/// [kVisitBlockedLine] NAMES THE VIEWER AS THE BLOCKER («لأنك حظرت هذا الحساب»), so it is drawn ONLY where the viewer made the block: the customer's own list of blocked accounts, or the contractor's own
/// block of the customer ([AskedService.customerBlockedByCaller]). A block the OTHER side made is on no wire the app reads (the server says it, as a 409, when a visit is tried): no card says «أنت حظرت»
/// over it, and [visitArrangeLock] never returns this line for one.
const String kVisitBlockedLine = 'لا يمكن ترتيب معاينة لأنك حظرت هذا الحساب. يمكنك إلغاء الحظر من «الحسابات المحظورة»';
const String kVisitGoneLine = 'لا يمكن ترتيب معاينة الآن لأن المشروع غير متاح';

/// The line that says why a visit cannot be PROPOSED or CONFIRMED on [offer] over [project] now, or null where it can (offrw B7, case 9.1; the server's `project_open` and
/// `blocked`, 0521). A DECLINE is never shut: the card keeps its «لا يناسبني» wherever a proposal of the other side stands. [pairBlocked] is a block between the two that the page
/// knows of (the customer's own list, `_contractorBlockedByMe`); the contractor's reading of the project carries his own ([AskedService.customerBlockedByCaller]).
String? visitArrangeLock(ServiceApplication offer, AskedService project, {bool pairBlocked = false}) {
  if (pairBlocked || project.customerBlockedByCaller) return kVisitBlockedLine;
  // A moderator's cancel of the project ended the offer (the mark), and its visit with it: the server takes none (`project_open`), and the project is gone to him, whatever the
  // page he holds still says of it (the hired offer included, whose project the page may still read as under way).
  if (project.takenDown || offer.modCancelled) return kVisitGoneLine;
  final bool live = offer.isApproved ? project.isInProgress : offer.isPending && project.isOpen;
  return live ? null : kVisitClosedLine;
}

/// Whether the contractor may be offered «حدد السعر» / «تحديث التفاصيل» on [offer] over [project]: it is pending and nothing locks it.
bool offerMayChange(ServiceApplication offer, AskedService project) => offer.isPending && offerActionsLock(offer, project) == null;

/// The most «تحديث التفاصيل» rows an offer takes (0513 `quote_details_set`: `n_details >= 20` is `details_full`).
const int kMaxDetailsChanges = 20;

/// A save merges into the latest visible row, and so is not counted against the cap, while that row is the contractor's own details row
/// under this old (0513: `lastc.at > now_ - interval '15 minutes'`).
const Duration kDetailsMergeWindow = Duration(minutes: 15);

/// In «تحديث التفاصيل»'s place once the offer has taken all it takes: the server's own sentence for `details_full`, as a line.
const String kDetailsFullLine = 'بلغ عرضك الحد الأقصى من تحديثات التفاصيل';

/// Whether «تحديث التفاصيل» is shut because the offer has reached the server's cap (B-L-9), counted the way the server counts:
///  * every `details` row counts, the merged ones too (a row a change-back made void counts as well, and the readers never carry a void
///    row, so the app sees a LOWER BOUND: where it counts 20 the server certainly does, where it counts 19 the server may already);
///  * a save that MERGES into the latest visible row (the contractor's own details row, under [kDetailsMergeWindow] old) is not asked the
///    cap at all, so the button stays while the latest visible step is such a row — the server decides what merges next to rounds and
///    visits, and says `details_full` itself if it does not.
/// The message log's own cap (sixty message changes) is not visible to the app.
bool offerDetailsFull(ServiceApplication offer, {DateTime? now}) {
  final int rows = offer.changes.where((OfferChange c) => c.kind == OfferChangeKind.details).length;
  if (rows < kMaxDetailsChanges) return false;
  OfferChange? last;
  for (final OfferChange c in offer.changes) {
    if (last == null || c.ordinal > last.ordinal) last = c;
  }
  final DateTime? at = last?.when;
  if (last != null && last.kind == OfferChangeKind.details && at != null && (now ?? DateTime.now()).difference(at) < kDetailsMergeWindow) {
    return false;
  }
  return true;
}
