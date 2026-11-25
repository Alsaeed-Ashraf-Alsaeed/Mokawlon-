// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// When the contractor's own doors on a sent offer are shut (offrw B2, push 4a; plan §3.2 S13-S15, §13.1 item 12, case CO44/CO45,
// APP-LOCK): «حدد السعر» and «تحديث التفاصيل» are not drawn over a project that is closed, completed, cancelled, taken down, or
// shared with someone the contractor blocked; the place where the button would be says why instead. One predicate, so the two
// doors can never disagree about it.
import '../../../data/models/asked_service_model.dart';
import '../../../data/models/service_application_model.dart';

/// The project is closed, completed or cancelled: the offer waits, and nothing about it changes until the customer reopens it
/// (the server: `not_open`).
const String kOfferProjectClosedLine = 'لا يمكن تحديث هذا العرض الآن لأن المشروع مغلق';

/// The customer's card of a PENDING offer over a project that is closed (S13, plan §3.2): «قبول», «سعر مقابل» and the three answers are
/// refused (`project_open`, `not_open`), so they are not drawn; «رفض» is (the door refuses a hire only). One line says why, in the
/// contractor side's style, where the buttons would be. A draft of the owner's words.
const String kCustomerOfferClosedLine = 'المشروع مغلق، فلا يمكن قبول هذا العرض أو التفاوض على سعره. أعد فتح المشروع لمتابعته، أو ارفض العرض.';

/// The project was hidden by a moderator (the server: `not_open`).
const String kOfferProjectGoneLine = 'لا يمكن تحديث هذا العرض الآن لأن المشروع غير متاح';

/// A block between the two (the server: `blocked`): the wording of the card's own line for it (plan §13.4.1 CU28).
const String kOfferBlockedLine = 'لا يمكن متابعة هذا العرض بسبب الحظر';

/// The line that says why the contractor's doors on [offer] are shut over [project], or null where they are open. Only a PENDING
/// offer has such doors; a closed offer (hired, refused, withdrawn, passed over) says its own state elsewhere, so this says
/// nothing for it: ask [offerMayChange] when the question is «may I draw the button».
///
/// What the app can see of the three locks: the project's status (closed, completed, cancelled), a takedown the owner's reads
/// mark, and a customer the reader blocked (D2's `customerBlockedByCaller`). A block the customer put on the contractor, and a
/// customer whose account is gone, hide the project from the contractor altogether, so no page draws a button over them.
String? offerActionsLock(ServiceApplication offer, AskedService project) {
  if (!offer.isPending) return null;
  if (project.customerBlockedByCaller) return kOfferBlockedLine;
  if (project.takenDown) return kOfferProjectGoneLine;
  if (!project.isOpen) return kOfferProjectClosedLine;
  return null;
}

/// Whether the contractor may be offered «حدد السعر» / «تحديث التفاصيل» on [offer] over [project]: it is pending and nothing locks it.
bool offerMayChange(ServiceApplication offer, AskedService project) => offer.isPending && offerActionsLock(offer, project) == null;
