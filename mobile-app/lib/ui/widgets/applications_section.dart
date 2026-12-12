// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../data/api/api_messages.dart';
import '../../data/api/api_client.dart' show ApiException;
import '../../data/api/chat_store.dart' show ChatOpened, ChatParty;
import '../../data/api/customer_quotes.dart' show QuotesOnPage;
import '../../data/api/page.dart' show PageCursor;
import '../../data/api/offer_edits.dart' show OfferPriceDraft;
import '../../data/api/project_reviews.dart';
import '../../data/api/quotes_api.dart' show priceDraftToApi;
import '../../data/api/quote_failure.dart';
import '../../data/api/milestones_api.dart' show MilestoneStore, MilestonesApi, milestoneFailureText;
import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/mod_cancel_words.dart' show kModCancelCardLine;
import '../../data/models/asked_service_model.dart';
import '../../data/models/company_model.dart';
import '../../data/models/my_offer.dart';
import '../../data/models/project_milestones.dart';
import '../../data/models/quote_comparison.dart';
import '../../data/models/rate__model.dart';
import '../../data/models/service_application_model.dart';
import '../../data/text_cut.dart';
import '../../logic/chat_cubit/chat_cubit.dart';
import '../../logic/favourites/bid_defaults.dart';
import '../../logic/moderation/blocked_users.dart';
import '../../data/api/saved_remote.dart' show isApiId;
import '../../logic/users_cubit/user_cubit.dart';
import '../../logic/session/signed_in.dart';
import '../../logic/users_cubit/users_states.dart';
import '../../main.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../../styles/my_style.dart';
import '../pages/chat_room_page.dart';
import 'quotes/minute_clock.dart' show MinuteClockScope;
import 'quotes/negotiation_thread.dart';
import '../pages/each_worker_page.dart';
import 'home/animations.dart';
import 'home/remote_image.dart';
import 'list_footer.dart';
import 'milestones/milestone_chat_cards.dart' show closeWaitsLine, confirmCloseAsk;
import 'milestones/milestone_sheets.dart' show confirmCloseAnswer;
import 'quotes/quote_draft.dart';
import 'quotes/quote_form.dart';
import 'reviews/review_widgets.dart';
import '../../data/models/content_report_model.dart';
import 'moderation/moderation_menu.dart';
import 'quotes/accepted_offer_band.dart';
import 'quotes/offer_card_parts.dart';
import 'quotes/offer_actions_lock.dart';
import 'quotes/offer_details_sheet.dart';
import 'quotes/offer_door_run.dart';
import 'quotes/offer_path.dart' show OfferLockLine;
import 'quotes/hire_sheet.dart';
import 'quotes/price_talk_sheets.dart';
import 'quotes/schedule_sheets.dart';
import 'quotes/schedule_talk.dart';
import 'quotes/quote_journey.dart';
import 'quotes/quote_terms.dart';
import 'quotes/quote_widgets.dart';
import 'quotes/set_price.dart';
import 'quotes/step_comment.dart' show isolated, isolatedPersonName, stepMessageDirection;
import 'quotes/site_visit_card.dart';
import 'request/budget_chip.dart';
import 'nafath/nafath_guard.dart';

/// «إلغاء المشروع» (0390; owner, 9 Nov, items 14 and 16): the customer's other exit from a hired
/// project, beside «تم إنجاز المشروع». Asked in TWO steps, as closing is (the owner, 18 Nov 2026):
/// a warning in red that names the contractor whose offer was accepted — the work with them stops
/// for good, they are told, the project cannot be opened again, both may rate — then the last word,
/// «لا يمكن التراجع عن هذا.». The customer's only, on the project's page. (The site's
/// CancelProject.tsx still asks the one step of before: phase 2.)
const String kCancelProjectButton = 'إلغاء المشروع';
const String kCancelProjectTitle = 'إلغاء المشروع؟';
const String kCancelProjectRateNote = 'يمكن لكلٍّ منكما تقييم الآخر بعد الإلغاء.';
const String kCancelProjectContinue = 'متابعة الإلغاء';
const String kCancelProjectFinalTitle = 'إلغاء المشروع نهائيًا؟';
const String kCancelProjectFinalBody = 'لا يمكن التراجع عن هذا.';
const String kCancelProjectConfirm = 'نعم، ألغِ المشروع';
const String kCancelProjectBack = 'تراجع';
const String kCancelProjectDone = 'تم إلغاء المشروع';

/// The first step's warning, naming the hired contractor («المقاول» for a quote that names nobody, said bare: there is no name to isolate).
String cancelProjectWarning(String contractorName) {
  final String who = contractorName.trim().isEmpty ? 'المقاول' : isolatedPersonName(contractorName);
  return 'انتبه: قبلت عرض $who. إذا ألغيت المشروع يتوقف العمل معه نهائيًا، ويصله إشعار بذلك، '
      'ولا يمكن إعادة فتح المشروع.';
}

/// The cancel's two steps: true only when the customer said yes to both. «تراجع» at either sends nothing.
Future<bool> confirmCancelProject(BuildContext context, {required String contractorName}) async {
  final bool goOn = await _cancelStep(
    context,
    step: 1,
    title: kCancelProjectTitle,
    body: cancelProjectWarning(contractorName),
    note: kCancelProjectRateNote,
    yes: kCancelProjectContinue,
  );
  if (!goOn || !context.mounted) return false;
  return _cancelStep(context, step: 2, title: kCancelProjectFinalTitle, body: kCancelProjectFinalBody, yes: kCancelProjectConfirm);
}

/// One step of the cancel: the first's warning in red, its note under it; the red button goes on, «تراجع» stops.
Future<bool> _cancelStep(
  BuildContext context, {
  required int step,
  required String title,
  required String body,
  String note = '',
  required String yes,
}) async {
  final Color red = Colors.red.shade700;
  final bool? answer = await showDialog<bool>(
    context: context,
    builder: (BuildContext ctx) => Directionality(
      textDirection: TextDirection.rtl,
      child: AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20.r)),
        title: Text(title, style: MyStyles.textMedium.copyWith(color: step == 1 ? red : MyStyles.c2, fontSize: 16.r)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Text(
              body,
              key: ValueKey<String>('cancelProjectBody-$step'),
              textAlign: TextAlign.right,
              style: MyStyles.textsmall.copyWith(
                color: step == 1 ? red : Colors.black87,
                fontSize: 13.r,
                height: 1.6,
                fontWeight: step == 1 ? FontWeight.w600 : FontWeight.normal,
              ),
            ),
            if (note.isNotEmpty) ...<Widget>[
              SizedBox(height: 8.h),
              Text(note,
                  key: ValueKey<String>('cancelProjectNote-$step'),
                  textAlign: TextAlign.right,
                  style: MyStyles.textsmall.copyWith(color: Colors.black87, fontSize: 12.5.r, height: 1.6)),
            ],
          ],
        ),
        actionsAlignment: MainAxisAlignment.spaceBetween,
        actions: <Widget>[
          ElevatedButton(
            key: ValueKey<String>('cancelProjectYes-$step'),
            style: ElevatedButton.styleFrom(
              backgroundColor: red,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
            ),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text(yes, style: MyStyles.textsmall.copyWith(fontSize: 13.r)),
          ),
          ElevatedButton(
            key: ValueKey<String>('cancelProjectNo-$step'),
            style: ElevatedButton.styleFrom(
              backgroundColor: MyStyles.c2,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
            ),
            onPressed: () => Navigator.of(ctx).pop(false),
            child: Text(kCancelProjectBack, style: MyStyles.textsmall.copyWith(fontSize: 13.r)),
          ),
        ],
      ),
    ),
  );
  return answer == true;
}

/// The cancel's own words for a refusal no table names: the site's CANCEL_FAILED.
const String kCancelProjectFailed = 'تعذر إلغاء المشروع، حاول مرة أخرى';

/// «إلغاء المشروع» from a list's card, where a project under way offers it in place of a «حذف» the server refuses
/// (`request_hired`; the owner, 22 Nov 2026, «3-fix it»): «مشاريعي»'s menu and the button under the board's own card. The
/// project page's two steps ([confirmCancelProject]) and its door ([UsersCubit.cancelAskedServiceFromCubit]), which ends the
/// hire, closes the project for good and tells the contractor (0390), said in a toast. The first step names the contractor
/// whose offer was accepted, which a card's row does not carry: the project's offers are read once for it, on the tap (D11's
/// first page names the hire wherever it sits); a read that fails names «المقاول». [busy] is told when a read or the write
/// starts (true) and ends (false). True when the cancel landed: every list then shows the project «ملغي».
Future<bool> cancelProjectFromCard(BuildContext context, AskedService project, {ValueChanged<bool>? busy}) async {
  final UsersCubit cubit = context.read<UsersCubit>();
  busy?.call(true);
  String contractor = '';
  try {
    final QuotesOnPage page = await cubit.loadAskedServiceApplications(project);
    contractor = page.approved?.contractorName ?? '';
  } catch (_) {
    // Named «المقاول»: the cancel is still the owner's to make.
  }
  busy?.call(false);
  if (!context.mounted) return false;
  final bool confirmed = await confirmCancelProject(context, contractorName: contractor);
  if (!confirmed || !context.mounted) return false;
  busy?.call(true);
  final bool ok = await cubit.cancelAskedServiceFromCubit(project);
  busy?.call(false);
  if (!context.mounted) return ok;
  if (ok) {
    showDoneToast(kCancelProjectDone, context);
  } else {
    showAlertToast(writeFailureText(cubit.lastRequestFailure, otherwise: kCancelProjectFailed), context);
  }
  return ok;
}

/// The profile a quote from the API opens (H5-1b-3): a card by the contractor's ACCOUNT — the
/// quote carries no phone — which the profile page resolves itself (C2), as it does a card from the
/// API's directory. A quote with a phone opens by it instead, the whole document read first.
UserModel contractorCardOf(ServiceApplication application) => UserModel.fromJson(<String, dynamic>{
      'apiId': application.contractorId,
      'name': application.contractorName,
      'imageUrl': application.contractorImageUrl,
    });

/// A one-line label for a project's chats: its details on one line, at most 80 characters and an
/// ellipsis, never half an emoji ([cutText]). The project's one line wherever one is named: a chat's header, the rating boxes'
/// chip.
String projectLabelOf(String serviceDetails) {
  final String raw = serviceDetails.trim().replaceAll(RegExp(r'\s+'), ' ');
  return raw.length <= 80 ? raw : '${cutText(raw, 80)}...';
}

/// The apply / review / approve loop on a service request.
///
/// Contractor side: one offer per request — a message, and a quote (price,
/// duration, who supplies the materials).
/// Customer side: the offers on their project, comparable against each other,
/// and an approve action whose own door opens a chat between the two (0259),
/// which the app finds by the contractor's account (J2).
///
/// The customer's phone is deliberately never surfaced here — contact happens
/// through the chat that approval creates, so posting a request does not mean
/// being cold-called by everyone who sees it.
/// The quote door a page draws in its bar fixed at the screen's bottom (the project page, design F: the owner, 16 Nov 2026,
/// first-hand: «F»): whether the contractor has quoted already (then the bar says how the quote stands and opens it) or not
/// («تقديم عرض سعر»), and what the button opens.
///
/// Then (the owner, 16 Nov 2026, first-hand: «remove this cards and instead [of] the button edit your offer you add display
/// your offer that opened the contractor offer»): the door carries the contractor's own quote ([mine], null before one is
/// filed), so the project page's bar says how it stands and opens «عرضي على هذا المشروع»; and [apply], the first send's
/// sheet, null once a quote is filed (the owner, 23 Nov 2026: «the offer should be done once and the edit should be in the
/// offer card only»: a sent offer is changed from its path, never re-sent), and where none may be filed (the project off the
/// market).
typedef QuoteBarDoor = ({ServiceApplication? mine, VoidCallback? apply, VoidCallback? withdraw});

/// How a contractor's own quote stands, as a colour as well as a sentence: the quote's card and the project page's bar.
///
/// The four states used to differ only by an icon and a line of black text,
/// so "تم قبول عرضك" and "لم يتم قبول عرضك" looked identical at a glance —
/// which is the one distinction on this screen a contractor cares about.
///
/// A quote a hire of another turned out is «لم يتم اختيار عرضك», in grey, not the red of one refused on its own (the owner,
/// 17 Nov 2026, first-hand: «refused or better status (not picked)»).
/// The last step of «مسار عرضك» on a quote a hire of another turned out ([ServiceApplication.notPicked]), whatever the project's
/// state (the owner, 18 Nov 2026, first-hand: «if the user picked another offer all the other offers should be closed and can't
/// be modified»; the server refuses its re-filing, `not_picked`, 0485). One refused on its own, or withdrawn, is closed for good
/// too (0510): [kRefusedClosedLine], [kWithdrawnClosedLine].
const String kNotPickedClosedLine = 'شكرًا لك على عرضك، أُغلق هذا العرض ولا يمكن تعديله';

/// The lock under such a quote, where the quote of an open project draws none.
const String kNotPickedLockLine = 'أُغلق هذا العرض بعد اختيار العميل عرضًا آخر، ولا يمكن تعديله أو إرساله من جديد';

/// A quote the customer refused on its own is closed for good, and so is one its contractor withdrew: neither is edited, and
/// no other quote is sent on that project (the owner, 23 Nov 2026, first-hand: «if the offer is refused the contractor can't
/// edit it anymore and send other offers», and of a withdrawal: «they will not be able to apply again for this»; the server's
/// `quote_refused` and `quote_withdrawn`, 0510). The last step of «مسار عرضك» on a refused quote, and the lock under it.
const String kRefusedClosedLine = 'أُغلق هذا العرض، فلا يمكنك تعديله أو إرسال عرض آخر على هذا المشروع';
const String kRefusedLockLine = 'رفض العميل هذا العرض، فأُغلق ولا يمكن تعديله أو إرسال عرض آخر على هذا المشروع';

/// The same two on a quote its contractor withdrew.
const String kWithdrawnClosedLine = 'لم يعد العميل يستطيع قبول هذا العرض، ولا يمكنك التقديم على هذا المشروع مرة أخرى';
const String kWithdrawnLockLine = 'سحبت عرضك على هذا المشروع، ولا يمكنك التقديم عليه مرة أخرى';

/// A quote the customer's BLOCK ended is closed for good too (offrw's block plan, BL1; the owner approved every word on 27 and 28 Nov 2026): it is
/// `rejected`, flagged `closedByBlock` ([ServiceApplication.blockClosed]), and nothing about it changes, an unblock included. S18: the title of the last
/// step of «مسار عرضك» and the line under it, and how the offer stands at the path's head; S21: the lock under the contractor's offer, on its card in
/// «عروضي» and where the server's `quote_blocked` is said; S20: the customer's own last step and the line under it.
const String kBlockClosedStepTitle = 'أُلغي عرضك بسبب الحظر';
const String kBlockClosedClosedLine = 'أُغلق العرض بسبب حظر العميل لك، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع';
const String kBlockClosedLockLine = 'أُلغي عرضك بسبب حظر العميل لك، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع';
const String kCustomerBlockClosedTitle = 'أُلغي العرض لأنك حظرت المقاول';
const String kCustomerBlockClosedLine = 'أُغلق العرض لأنك حظرت المقاول، ولن يعود إن ألغيت الحظر';

/// «سحب العرض»'s question, on «عروضي» and on the quote's own page: what the customer sees, and that it cannot be undone.
const String kWithdrawConfirmLine = 'سيظهر للعميل أنك سحبت عرضك، ولن يعود ضمن العروض المتاحة له. '
    'لن تتمكن من التقديم على هذا المشروع مرة أخرى بعد سحب عرضك.';

/// «رفض»'s question, to the customer: what refusing does to the offer and to its contractor (0510: nor is the contractor
/// invited to the project again), and that the project stays open.
String rejectConfirmLine(String contractorName) => 'سيتم رفض عرض ${isolatedPersonName(contractorName)} وإبلاغه بذلك، ويُغلق العرض: '
    'لا يمكن للمقاول تعديله أو إرسال عرض آخر على مشروعك، ولا يمكنك دعوته إليه مرة أخرى. '
    'ويبقى مشروعك مفتوحًا لبقية العروض. هل تريد المتابعة؟';

/// The lock under the contractor's own quote where none may be filed or edited, or null where one may: a quote closed for good
/// first (a moderator's cancel of the project, not picked, refused, withdrawn), whatever the project says, then a project off the market. A quote a
/// moderator's cancel ended says W5 (the owner's words of 30 Nov 2026, [kModCancelCardLine]), the hired one too: it is still `approved` with the mark.
String? myQuoteLockLine(ServiceApplication? mine, AskedService project) {
  if (mine != null && mine.modCancelled) return kModCancelCardLine;
  if (mine != null && mine.blockClosed) return kBlockClosedLockLine;
  if (mine != null && mine.notPicked) return kNotPickedLockLine;
  if (mine != null && mine.isRejected) return kRefusedLockLine;
  if (mine != null && mine.isWithdrawn) return kWithdrawnLockLine;
  if (!project.isOpen) {
    return project.isCompleted ? 'اكتمل هذا المشروع ولم يعد يستقبل عروضًا' : 'لم يعد هذا الطلب يستقبل عروضًا';
  }
  return null;
}

({IconData icon, String label, Color colour}) myQuoteStatus(ServiceApplication mine) {
  // A moderator's cancel of the project ended it, the hired offer included: «ملغي», the word of its chip, and no new sentence (W5 is the lock under it).
  if (mine.modCancelled) return (icon: Icons.block, label: OfferFilter.cancelled.label, colour: Colors.grey.shade700);
  if (mine.isApproved) return (icon: Icons.check_circle, label: 'تم قبول عرضك', colour: const Color(0xFF2E7D32));
  if (mine.isWithdrawn) return (icon: Icons.undo, label: 'سحبت هذا العرض', colour: Colors.blueGrey.shade600);
  if (mine.blockClosed) return (icon: Icons.block, label: kBlockClosedStepTitle, colour: Colors.grey.shade700);
  if (mine.notPicked) {
    return (icon: Icons.do_not_disturb_on_outlined, label: 'لم يتم اختيار عرضك', colour: Colors.grey.shade700);
  }
  if (mine.isRejected) return (icon: Icons.cancel_outlined, label: 'لم يتم قبول عرضك', colour: Colors.red.shade700);
  return (icon: Icons.hourglass_top, label: 'عرضك قيد المراجعة', colour: Colors.orange.shade800);
}

/// The word on an offer's own card, to the customer (the owner, 17 Nov 2026, first-hand: «all the other offer states gets a
/// notification as refused or better status (not picked)», «the user offer moves to accepted - going»): the hired offer by its
/// project's state, in «عروضي»'s own words — «مقبول - جارٍ», «مقبول - مكتمل», «ملغي» once the customer cancelled the project
/// after the hire, «مقبول» otherwise; another «لم يُختر» when the hire turned it out, «مرفوض» when the customer refused it on
/// its own; «سحب المقاول عرضه» once withdrawn. Null while it waits: no word.
String? offerStandingWord(ServiceApplication application, AskedService project) {
  if (application.modCancelled) return OfferFilter.cancelled.label;
  if (application.isApproved) {
    if (project.isCancelled) return OfferFilter.cancelled.label;
    if (project.isCompleted) return OfferFilter.done.label;
    if (project.isInProgress) return OfferFilter.accepted.label;
    return 'مقبول';
  }
  if (application.blockClosed) return OfferFilter.cancelled.label;
  if (application.notPicked) return OfferFilter.notPicked.label;
  if (application.isRejected) return OfferFilter.notAccepted.label;
  if (application.isWithdrawn) return 'سحب المقاول عرضه';
  return null;
}

/// A-a's state 4 (the owner, 19 Nov 2026; Q2's (a)): the contractor's account is not live any more, deleted or suspended — never
/// said apart — so nothing can be asked of them, and «تم إنجاز المشروع» finishes the project alone after this warning.
const String kFinishAloneWarning = 'لم يعد حساب المقاول متاحًا، فلا يمكنه الرد على طلب الإغلاق. هل انتهى العمل؟ '
    'سيُسجَّل المشروع كمنجز، ولا يمكن التراجع عن ذلك.';

/// A-a: what «تم إنجاز المشروع» sent, said at the top once the close request is on its way.
String closeSentLine(String contractorName) => 'تم إرسال طلب الإغلاق إلى ${isolatedPersonName(contractorName)}';

/// Where the hire's close stands, as the completion card draws it (A-a): nothing asked; my close waiting; theirs waiting; and a
/// contractor who can no longer answer one.
enum HireCloseStands { none, mine, theirs, gone }

class ApplicationsSection extends StatefulWidget {
  const ApplicationsSection({
    Key? key,
    required this.askedService,
    this.onLifecycleChanged,
    this.quoteBar,
    this.drawsMyQuote = true,
    this.readsAgain,
    this.withdrawHere = false,
    this.drawsOffers = true,
    this.drawsHire = true,
    this.hiredOnly = false,
    this.focusContractorId = '',
    this.focusApplicationId = '',
    this.milestones,
  }) : super(key: key);

  /// The hire's milestones, where the completion card reads where the project's close stands and asks it (A-a): the API's,
  /// unless a test hands its own.
  final MilestoneStore? milestones;

  /// «العروض على هذا المشروع» opened from a conversation's «عرض المقاول» (the chat's offer row; the owner, 17 Nov 2026,
  /// first-hand: «… should navigate to the contractor offer card»): the offer of this contractor (by account) is scrolled into
  /// view once the offers land, and drawn with the accent's edge. '' for none.
  final String focusContractorId;

  /// The offer a notice about it named (its `applicationId`, the API's id of the quote): scrolled into view and marked, as
  /// [focusContractorId] does for a conversation's. '' for none; an id no loaded offer carries marks nothing.
  final String focusApplicationId;

  /// «العرض المقبول» (`AcceptedOfferPage`; the owner, 17 Nov 2026, first-hand: «show all the offers buttons should move to show
  /// the accepted offer, that when pressed the button opens the accepted offer card with the status accepted and going with a
  /// hint start messaging the contractor»): to the project's customer, the hired offer alone, its card as the offers page draws
  /// it, under a band with how it stands, what to do now and «مراسلة المقاول». Nothing else of the section: no other offer, no
  /// order, and the hire's own cards stay on the project page.
  final bool hiredOnly;

  /// Whether the project's customer is shown the offers here: the heading, the list, its order and «عروض أقدم». The
  /// project page passes false (the owner, 17 Nov 2026, first-hand: «make a new page for the offers and when the user
  /// press show all the offers … show the user all the offers instead of them being in the bottom of the project details
  /// page»): its «عرض كل العروض على هذا المشروع» opens «العروض على هذا المشروع» (`ProjectOffersPage`), where they are.
  final bool drawsOffers;

  /// Whether the project's customer is shown the hire here, once somebody is hired: its completion, its cancel, the
  /// review and the payment plan. «العروض على هذا المشروع» passes false: they stay on the project's own page.
  final bool drawsHire;

  /// Whether a contractor's own quote is drawn here. The project page passes false (16 Nov 2026): its bar carries the
  /// quote ([quoteBar]) and «عرضي على هذا المشروع» draws it; the section there draws nothing for a contractor but a
  /// failed read with its retry.
  final bool drawsMyQuote;

  /// Told when the page hosting this section is shown again or hears a push: the section reads again, quietly.
  final Listenable? readsAgain;

  /// «سحب العرض» under a quote still waiting (the quote's own page, 16 Nov 2026; «عروضي» has it too).
  final bool withdrawHere;

  final AskedService askedService;

  /// Where the page wants the contractor's quote button, lifted out of this section into its bottom bar. Set, the
  /// section publishes the door there whenever it would draw the button itself (a contractor, the project open, no
  /// hire on their quote), and null otherwise; and it draws no button of its own. Unset, the button stays here.
  final ValueNotifier<QuoteBarDoor?>? quoteBar;

  /// Called after this section moves the request itself — an approval (open →
  /// قيد التنفيذ) or a completion (→ مكتمل) — so the page hosting it can
  /// repaint the status badge it drew above this widget.
  final VoidCallback? onLifecycleChanged;

  @override
  State<ApplicationsSection> createState() => _ApplicationsSectionState();
}

class _ApplicationsSectionState extends State<ApplicationsSection> {
  late final UsersCubit _usersCubit;

  /// Which offer is mid-round, so two taps cannot file two.
  ///
  /// Keyed by the quote (`ServiceApplication.quoteKey`), as is [_visitBusyFor] — its address on
  /// the API, else its contractor's phone. Every quote from the API carries the same empty
  /// phone, so a mark by phone would mark them all (rev, H5-1c; wired with D15/D17, H5-1d).
  String? _roundBusyFor;

  List<ServiceApplication> _applications = <ServiceApplication>[];
  ServiceApplication? _mine;

  /// Where the project's quotes go on past the pages drawn (D11-PAGE), or null once every one is
  /// drawn: D11 hands fifty a page, and a project can hold more (rev11's FR14-a on the site).
  PageCursor? _next;

  /// The project's accepted quote as D11 names it on every page, wherever it sits, so a hire past
  /// the pages drawn still offers its plan, its completion and its review (D11-PAGE).
  ServiceApplication? _approvedOnServer;

  /// «عروض أقدم» is in flight, or its last page failed.
  bool _olderLoading = false;
  bool _olderFailed = false;

  /// Bumped by every read from the first page, so an older page asked before it is not appended
  /// to the list it replaced.
  int _readGeneration = 0;

  /// Reads from the first page still out. While one is, «عروض أقدم» is drawn busy and asks for
  /// nothing: pressed then, it took the cursor of the list the re-read was about to replace, under
  /// the re-read's own generation, so the page it brought was dropped when the re-read landed a
  /// page short (rev22's NIT-1 on D11-PAGE-app).
  int _rereads = 0;

  /// Whether every quote on the project is drawn: no page is left. A reduction over the quotes —
  /// the summary's figures, the «الأقل سعرًا» and «الأسرع» marks, the cheapest and fastest
  /// orders — is a claim about ALL of them, and is drawn only then (rev11's FR16, relayed for the
  /// app from the site's D11P-a, where each page marked its own cheapest).
  bool get _wholeList => _next == null;

  /// Contractor phone of the offer whose site visit is mid-write, so only that
  /// one card shows a spinner.
  String? _visitBusyFor;
  bool _loading = true;
  String? _error;

  /// The card of [ApplicationsSection.focusContractorId]'s offer, and whether it was brought into view already: once, when the
  /// offers first draw it, not again on a read that follows.
  final GlobalKey _focusedOffer = GlobalKey(debugLabel: 'focusedOffer');
  bool _focusShown = false;

  bool _focuses(ServiceApplication application) =>
      (widget.focusContractorId.isNotEmpty && application.contractorId == widget.focusContractorId) ||
      (widget.focusApplicationId.isNotEmpty && application.apiId == widget.focusApplicationId);

  /// Whether the completion write is in flight, so the button cannot be
  /// double-tapped into two notifications.
  bool _completing = false;

  /// «إلغاء المشروع» under way: both of the card's exits wait for it.
  bool _cancelling = false;

  /// One of the card's close steps in flight (A-a): asked, taken back, or confirmed. Every exit waits for it.
  bool _closing = false;

  bool get _hireBusy => _completing || _cancelling || _closing;

  /// A-a (the owner, 19 Nov 2026: «تم إنجاز المشروع» sends the close request the contractor accepts): the hire's page, read from
  /// the chat its close is asked in while the work is under way — whether a close waits, whose, and whether the contractor can
  /// still answer one. Null until read, and while there is no chat to read it from.
  ProjectMilestones? _hirePage;

  /// D10 was asked once for the hire's chat in this section's life; the page's own reads take it after that.
  bool _hireChatAsked = false;

  late final MilestoneStore _plans = widget.milestones ?? MilestonesApi.fromEnvironment();

  /// Where the owner stands on reviewing the hired contractor for THIS project:
  /// written (thank them), may write (offer the composer), or neither — a review
  /// a moderator took down, or a store that could not be asked — when the card
  /// says only where the project stands: done, or its completion step while the
  /// work is under way (rev, H6-1; H6-2 F1). `null` until asked.
  ReviewStanding? _review;

  /// Where the hired contractor stands on reviewing the CUSTOMER for this project (C2): written
  /// (thank them), may write (offer «قيّم العميل»), or neither. Asked only once the hire has ended —
  /// done, or cancelled — and `null` until then.
  ReviewStanding? _partyReview;

  /// How the customer is ordering the offers. Newest-first by default: a
  /// customer opening their project wants to see what has just arrived, not to
  /// find the list silently re-ranked.
  QuoteSort _sort = QuoteSort.newest;

  bool get _isOwner =>
      !isGuestUser && widget.askedService.customerPhone == userPhone;

  bool get _isContractor {
    final me = _usersCubit.currentUserModel;
    return !isGuestUser && me != null && !me.wasCustomer;
  }

  /// Whether [application] carries the address the phone's own doors key on: the contractor's
  /// phone. A quote from the API carries none (`CustomerQuotes`), so its profile
  /// opens by account instead, a report goes by account where the server holds the block list
  /// ([_reportable]), the chat by account where its store opens one so ([_opensChat]), and its
  /// review through the review store's own address ([_canReview], H6).
  /// Who a conversation about [application] is with: its contractor, by the account an API quote
  /// names (and the phone, where a quote carries one).
  static ChatParty _chatParty(ServiceApplication application) => ChatParty(
        name: application.contractorName,
        phone: application.contractorPhone,
        accountId: application.contractorId,
      );

  /// Whether the chat can open a conversation with [application]'s contractor — by account
  /// (J2) — asked of the chat's store.
  bool _opensChat(ServiceApplication application) =>
      BlocProvider.of<ChatCubit>(context).canOpen(_chatParty(application));

  /// Whether a report and a block of [application]'s contractor name somebody:
  /// the account, which the server's block list and report take.
  static bool _reportable(ServiceApplication application) => isApiId(application.contractorId);

  /// Whether the review store can review [application]'s contractor (H6) — by account
  /// (`ProjectReviews.canAddress`).
  bool _canReview(ServiceApplication application) => _usersCubit.canReviewQuote(application);

  /// The application the customer has approved, or `null` while nobody is
  /// hired yet.
  ///
  /// A one-line label for the project these chats are about, so a customer
  /// running three villas can tell their conversations apart.
  String get _projectLabel => projectLabelOf(widget.askedService.serviceDetails);

  /// Whether the customer stated a budget worth measuring offers against.
  bool get askedServiceHasBudget => widget.askedService.hasBudget;

  /// The hire, read off the list this widget has already fetched: deciding whether to offer the
  /// completion, the cancel and the review costs no extra request.
  ServiceApplication? get _approvedApplication {
    for (final ServiceApplication application in _applications) {
      if (application.isApproved) return application;
    }
    // Not among the pages drawn: the one D11 names on every page (D11-PAGE). A hire made here a
    // moment ago is the drawn quote above, marked by the decision itself.
    return _approvedOnServer;
  }

  /// Appends [page] to [list], each quote once (by its address): a refused cursor reads the first
  /// page again (`readOwnerPage`), and a quote can move between pages while they are read.
  static void _keepEachOnce(List<ServiceApplication> list, List<ServiceApplication> page) {
    final Set<String> held = <String>{for (final ServiceApplication a in list) a.quoteKey};
    for (final ServiceApplication a in page) {
      if (held.add(a.quoteKey)) list.add(a);
    }
  }

  /// Waits for the signed-in profile when it has not arrived yet.
  ///
  /// [_load] branches on [_isContractor], which needs `currentUserModel` —
  /// filled in asynchronously after launch, and routinely still null when a
  /// contractor cold-starts straight into a project (the feeds don't need the
  /// user doc, so they win the race). [_load] then took the "neither role"
  /// branch and NOTHING ever re-ran it: the contractor's own submitted offer
  /// was never fetched, the button read "تقديم عرض سعر" as if they had never
  /// applied, and submitting the defaults-seeded form silently overwrote the
  /// real quote they had on the table.
  StreamSubscription<UserStates>? _profileWait;

  @override
  void initState() {
    super.initState();
    _usersCubit = BlocProvider.of<UsersCubit>(context);
    widget.readsAgain?.addListener(_readAgainHeard);
    _load();
    if (!isGuestUser && !_isOwner && _usersCubit.currentUserModel == null) {
      _profileWait = _usersCubit.stream.listen((UserStates state) {
        if (_usersCubit.currentUserModel == null) return;
        _profileWait?.cancel();
        _profileWait = null;
        if (mounted) _load();
      });
    }
  }

  /// Reads the page again. True only when this read ran to its end and the page now holds what it brought: false for a guest, for a read
  /// that failed (the page then says so and keeps the offers it had), for one a NEWER read overtook (a push heard while it was out: the page holds that newer
  /// read's result, or the copy [_keepRead] wrote), and for a page that went away. The hire's own check does not come through here (offrw B6b): it reads
  /// the one offer by D18, [_readOfferChecked]. Nothing tells those apart any more, so the answer is a bool (the B6b review's N-5).
  Future<bool> _load() async {
    if (isGuestUser) {
      setState(() => _loading = false);
      return false;
    }
    try {
      if (_isOwner) {
        final int generation = ++_readGeneration;
        // Read on to the depth already drawn: every action on a quote reads the list again, and
        // one taken on a quote past the first page leaves it in view (D11-PAGE). A page that
        // brings nothing new ends the walk.
        final int drawn = _applications.length;
        final List<ServiceApplication> list = <ServiceApplication>[];
        PageCursor? next;
        ServiceApplication? approved;
        // Drawn busy only where a footer is drawn: the first read, from initState, draws none yet.
        _rereads++;
        if (_applications.isNotEmpty) setState(() {});
        try {
          QuotesOnPage page = await _usersCubit.loadAskedServiceApplications(widget.askedService);
          _keepEachOnce(list, page.items);
          next = page.next;
          approved = page.approved;
          while (next != null && list.length < drawn) {
            final int before = list.length;
            page = await _usersCubit.loadAskedServiceApplications(widget.askedService, after: next);
            _keepEachOnce(list, page.items);
            next = page.next;
            approved = page.approved ?? approved;
            if (list.length == before) break;
          }
        } finally {
          if (mounted) setState(() => _rereads--);
        }
        if (!mounted) return false;
        if (generation != _readGeneration) return false;
        setState(() {
          _applications = list;
          _next = next;
          _approvedOnServer = approved;
          _olderLoading = false;
          _olderFailed = false;
          _loading = false;
          _error = null;
        });

        // One extra read, only for the owner of a project with a hire on it —
        // the case where the card below has to choose between thanking them,
        // offering the composer, or neither. Asked while the work is under way
        // too: the store says when the review opens — once the hire has ended,
        // done or cancelled (owner, 9 Nov, item 13; 0389) — and the page adds no
        // check of its own. Asked after the
        // quotes are drawn, on its own path: its failure hides the review and
        // nothing else (rev, H6-1). The hire wherever it sits (D11-PAGE).
        final ServiceApplication? hired = _approvedApplication;
        if (hired != null && _canReview(hired)) {
          await _askReviewStanding(hired);
        }
        // And where the hire's close stands (A-a), on this read and on every read again: a close the contractor asked shows here.
        if (hired != null) await _readHirePage();
      } else if (_isContractor) {
        final mine = await _usersCubit.loadMyApplication(widget.askedService);
        if (!mounted) return false;
        // An offer is sent once, so a draft of this project's first send that the READ finds an offer over is an orphan (one
        // begun on another phone, or kept by a sheet that was closed as the send landed): forgotten here, where the page
        // reads, not where a sheet happens to open (offrw B2, L-10).
        if (mine != null) unawaited(QuoteDrafts.forget(account: SignedIn.phone, project: widget.askedService.apiId));
        setState(() {
          _mine = mine;
          _loading = false;
          _error = null;
        });
        // One extra read, only for the hired contractor of a project whose hire has ended: whether
        // the customer is theirs to rate (F5). Never on a live hire, where the answer is known.
        if (_partyReviewDue) await _askPartyStanding();
      } else {
        setState(() => _loading = false);
      }
      return true;
    } catch (_) {
      if (!mounted) return false;
      // Surfaced, never silent — a failed load must not look like "no one applied".
      setState(() {
        _loading = false;
        _error = 'تعذر تحميل الطلبات، حاول مرة أخرى';
      });
      return false;
    }
  }

  /// «عروض أقدم»: the next page of the project's quotes, appended (D11-PAGE). Asked by the button
  /// alone, never by scrolling, so a failed page is asked again only from «إعادة المحاولة».
  Future<void> _loadOlder() async {
    final PageCursor? after = _next;
    if (after == null || _olderLoading || _rereads > 0) return;
    final int generation = _readGeneration;
    setState(() {
      _olderLoading = true;
      _olderFailed = false;
    });
    try {
      final QuotesOnPage page =
          await _usersCubit.loadAskedServiceApplications(widget.askedService, after: after);
      if (!mounted) return;
      if (generation != _readGeneration) return _droppedOlderPage();
      setState(() {
        final List<ServiceApplication> list = List<ServiceApplication>.of(_applications);
        _keepEachOnce(list, page.items);
        _applications = list;
        _next = page.next;
        _approvedOnServer = page.approved ?? _approvedOnServer;
        _olderLoading = false;
      });
    } catch (_) {
      if (!mounted) return;
      if (generation != _readGeneration) return _droppedOlderPage();
      setState(() {
        _olderLoading = false;
        _olderFailed = true;
      });
    }
  }

  /// An older page that was asked for before the generation moved is dropped (what it brought is as old as the list it would be appended to), and the footer
  /// is NOT left spinning: nothing else clears [_olderLoading] when what moved the generation was not a read of the first page. A first-page read clears
  /// it itself, when it lands, but [_keepRead] (the hire's check keeping its copy, B6b) does not, so «عروض أقدم» stayed a spinner for good until some other list
  /// read landed (the B6b re-check's R-1). Cleared here, the footer asks again from the cursor the list holds.
  void _droppedOlderPage() => setState(() => _olderLoading = false);

  // ---------------------------------------------------------------- contractor

  bool _withdrawing = false;

  /// «سحب العرض» on the quote's own page: the confirmation and the write «عروضي» makes, then the quote read again.
  Future<void> _withdrawMine() async {
    final ServiceApplication? mine = _mine;
    if (mine == null || !mine.canWithdraw) return;
    final bool? confirmed = await showDialog<bool>(
      context: context,
      builder: (BuildContext ctx) => Directionality(
        textDirection: TextDirection.rtl,
        child: AlertDialog(
          title: Text('سحب العرض', style: AppTheme.title),
          content: Text(
            kWithdrawConfirmLine,
            key: const ValueKey<String>('withdrawConfirmLine'),
            textAlign: TextAlign.right,
            style: AppTheme.body,
          ),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('إلغاء', style: TextStyle(color: AppTheme.textSecondary)),
            ),
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              child: Text('سحب العرض', style: TextStyle(color: Colors.red.shade700)),
            ),
          ],
        ),
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _withdrawing = true);
    _usersCubit.lastQuoteFailureDetail = null;
    final OfferDoorResult r = await runOfferDoor(
      door: () => _landed(() => _usersCubit.withdrawOfferFromCubit(MyOffer(
            application: mine,
            customerPhone: '',
            serviceDate: mine.date,
            projectApiId: widget.askedService.apiId,
          ))),
      failure: () => _usersCubit.lastQuoteFailureDetail,
      readFresh: () => _readOffer(mine),
      sentEvidence: (ServiceApplication fresh) => fresh.isWithdrawn,
      otherwise: 'تعذر سحب العرض، حاول مرة أخرى',
    );
    if (!mounted) return;
    setState(() => _withdrawing = false);
    if (r.outcome == OfferDoorOutcome.sent) {
      showDoneToast('تم سحب عرضك', context);
      if (!r.readDone) await _load();
      return;
    }
    // A refusal is said first; only an offer that moved is read again (a 409, a 404), once: a meter, or a refusal of the body
    // itself, left the offer as it was, and no answer was read before it was said.
    sayOfferLine(context, r.sentence ?? kOfferSendFailedLine);
    if (r.outcome == OfferDoorOutcome.refusedReadAgain) await _load();
  }

  /// A cubit door that throws a StateError when it is refused, as a door the helper runs: true when it landed, false when it did
  /// not (the refusal's status and reason are in `lastQuoteFailureDetail`; a cubit guard of its own leaves none, and is read as
  /// no answer, read before it is said).
  Future<bool> _landed(Future<void> Function() door) async {
    try {
      await door();
      return true;
    } catch (_) {
      return false;
    }
  }

  void _readAgainHeard() {
    if (mounted && !_loading) _load();
  }

  @override
  void didUpdateWidget(ApplicationsSection old) {
    super.didUpdateWidget(old);
    if (!identical(old.readsAgain, widget.readsAgain)) {
      old.readsAgain?.removeListener(_readAgainHeard);
      widget.readsAgain?.addListener(_readAgainHeard);
    }
  }

  @override
  void dispose() {
    widget.readsAgain?.removeListener(_readAgainHeard);
    _profileWait?.cancel();
    super.dispose();
  }

  /// The page's own read, answering [application] as the server now holds it (null when it is gone, or the read did not bring it).
  /// The one read a door's silence needs: it updates the page as every read does, and the door judges what it shows (offrw B2,
  /// APP-FAIL-TIMEOUT). A read that fails leaves the old list, in which the old offer shows no write: it is no evidence.
  Future<ServiceApplication?> _readOffer(ServiceApplication application) async {
    await _load();
    if (!mounted) return null;
    for (final ServiceApplication a in _isOwner ? _applications : <ServiceApplication>[if (_mine != null) _mine!]) {
      if (a.isSameQuoteAs(application)) return a;
    }
    return null;
  }

  /// [application] as the server holds it NOW, or null unless that was actually read (0515, R1 of the 4b review): the hire's check. It must never go
  /// on over an offer it could not check, so a read that FAILED, and an offer that is really GONE, both answer null (where [_readOffer] hands back the
  /// copy the page held BEFORE the read, which is no evidence).
  ///
  /// ONE offer, by D18 (offrw B6b; the B3 review's L-2 follow-up): the read the check needs is the offer with its rounds, its steps and its schedule
  /// talk, and D18 gives exactly that for the price of one row, where this read used to page the project's whole list (D11, fifty offers a page, up to
  /// twenty-one pages for an offer a long list had pushed down) and to wait out a newer page read that had overtaken it. Neither is needed any more: D18
  /// does not go through the page's read generation, so a push heard meanwhile cannot make this read "overtaken", and the copy it brings is the server's
  /// at the moment of this request, after the customer's confirm.
  ///
  /// The page keeps what the check read: the offer's copy in the list is replaced by the fresh one, so the card behind the dialogs says what the
  /// dialogs say, and the hire sheet's reads of the list ([_currentOffer]) hold the same offer.
  Future<ServiceApplication?> _readOfferChecked(ServiceApplication application) async {
    final ServiceApplication? fresh;
    try {
      fresh = await _usersCubit.loadAskedServiceApplication(widget.askedService, application);
    } catch (_) {
      return null;
    }
    if (!mounted || fresh == null) return null;
    _keepRead(fresh);
    return fresh;
  }

  /// [fresh] in the place of the page's copy of the same offer (the list is otherwise as it was). An offer the list does not hold is not added: the
  /// list is the pages drawn, and this is one offer read beside them.
  ///
  /// It bumps [_readGeneration], as every read of the list does, so a list read that STARTED before this one and is still out is dropped when it lands
  /// instead of writing its older copy over this one (the B6b review's L-1). Before B6b the check was itself a list read with a newer generation, which
  /// dropped it; D18 does not go through the generation, so nothing did. What the dropped read brought for the OTHER offers waits for the next read.
  void _keepRead(ServiceApplication fresh) {
    final int at = _applications.indexWhere((ServiceApplication a) => a.isSameQuoteAs(fresh));
    if (at < 0) return;
    _readGeneration++;
    setState(() => _applications = List<ServiceApplication>.of(_applications)..[at] = fresh);
  }

  /// [application] as the page holds it now, WITHOUT a read (after an answer whose door read the page already), or null when it is gone.
  ServiceApplication? _currentOffer(ServiceApplication application) {
    for (final ServiceApplication a in _isOwner ? _applications : <ServiceApplication>[if (_mine != null) _mine!]) {
      if (a.isSameQuoteAs(application)) return a;
    }
    return null;
  }

  /// «قبول السعر» (0489; the owner, 18 Nov 2026: «1-accept 2-reject 3-or send another price … and so on till one agrees»), from
  /// either side: the other side's latest price accepted, with a message if the person writes one, the agreement ending the
  /// talk. The contractor whose milestones or parts do not add up to the price re-splits first, in the same sheet (the owner:
  /// «modify the milestones prices so they edit then accept»): accepted with them in one write. Agreeing does NOT hire (the
  /// owner's pick): approval stays the card's «قبول», the customer's alone.
  Future<void> _acceptPrice(ServiceApplication application) async {
    // A price answered is a round to the other side: Nafath first (0498), whichever of the three answers.
    if (!await requireNafath(context) || !mounted) return;
    setState(() => _roundBusyFor = application.quoteKey);
    final OfferDoorTrace trace = OfferDoorTrace();
    await showAcceptPriceSheet(context,
        usersCubit: _usersCubit,
        askedService: widget.askedService,
        application: application,
        asContractor: !_isOwner,
        readAgain: () => _readOffer(application),
        trace: trace);
    if (!mounted) return;
    setState(() => _roundBusyFor = null);
    // A send that got no answer and was found to have landed was read by the door already: no second read (A-F6).
    if (!trace.readDone) await _load();
  }

  /// «رفض السعر»: the other side's latest price refused, with an optional reason.
  Future<void> _declinePrice(ServiceApplication application) async {
    if (!await requireNafath(context) || !mounted) return;
    setState(() => _roundBusyFor = application.quoteKey);
    final OfferDoorTrace trace = OfferDoorTrace();
    await showDeclinePriceSheet(context,
        usersCubit: _usersCubit,
        askedService: widget.askedService,
        application: application,
        asContractor: !_isOwner,
        readAgain: () => _readOffer(application),
        trace: trace);
    if (!mounted) return;
    setState(() => _roundBusyFor = null);
    if (!trace.readDone) await _load();
  }

  /// «سعر جديد», by either side: a price and a message (0489). The contractor's own sheet re-splits a staged offer's
  /// milestones to the new price.
  ///
  /// A counter is a round, never a status change — which kept the
  /// never-self-approve clause in `firestore.rules` untouched, and leaves
  /// «قبلت العرض» meaning the one thing it has always meant.
  Future<void> _openCounterSheet(ServiceApplication application) async {
    if (!await requireNafath(context) || !mounted) return;
    setState(() => _roundBusyFor = application.quoteKey);
    final OfferDoorTrace trace = OfferDoorTrace();
    await showNewPriceSheet(context,
        usersCubit: _usersCubit,
        askedService: widget.askedService,
        application: application,
        asContractor: !_isOwner,
        readAgain: () => _readOffer(application),
        trace: trace);
    if (!mounted) return;
    // Re-read so the thread shows the round that was just filed. One document
    // read, on an explicit action, rather than a listener on every offer; none when the door's own read after no answer showed it.
    setState(() => _roundBusyFor = null);
    if (!trace.readDone) await _load();
  }

  /// The three answers to a price that waits on the viewer: «قبول السعر X ريال», «رفض السعر», «سعر آخر». The last is offered only
  /// while a counter may still be filed: at nineteen rounds the twentieth can only be an answer (0512), so a «سعر آخر» there
  /// would be refused `rounds_full`, and the two answers stand alone.
  Widget _priceAnswers(ServiceApplication application) => CounterAnswers(
        acceptLabel: acceptPriceLabel(application.standingPrice),
        busy: _roundBusyFor == application.quoteKey,
        onAccept: () => _acceptPrice(application),
        onDecline: () => _declinePrice(application),
        onCounter: application.canCounter ? () => _openCounterSheet(application) : null,
      );

  // ------------------------------------------------------------ «موعد جديد» (B4b)

  /// Whether this viewer's schedule doors on [application] are open at all: the offer is pending, nothing is hired, and, for the customer,
  /// the project is open and the pair is not blocked; for the contractor, `offerActionsLock` says nothing is shut (a project closed, taken
  /// down, a block). A suspended contractor (Q14a) is not on the wire: the customer meets `contractor_away` and the page reads again.
  bool _scheduleDoorsOpen(ServiceApplication application) {
    if (!application.isPending) return false;
    if (_isOwner) {
      return _approvedApplication == null && widget.askedService.isOpen && !_contractorBlockedByMe(application);
    }
    return offerActionsLock(application, widget.askedService) == null;
  }

  RoundBy get _side => _isOwner ? RoundBy.customer : RoundBy.contractor;

  /// «موعد جديد»: the proposal sheet (Nafath first: every move tells the other side), then ONE read, none when the door's own read after no
  /// answer already showed it landed (A-F6).
  Future<void> _openScheduleProposal(ServiceApplication application) async {
    if (!await requireNafath(context) || !mounted) return;
    setState(() => _roundBusyFor = application.quoteKey);
    final OfferDoorTrace trace = OfferDoorTrace();
    await showScheduleProposalSheet(context,
        usersCubit: _usersCubit,
        askedService: widget.askedService,
        application: application,
        asContractor: !_isOwner,
        readAgain: () => _readOffer(application),
        trace: trace);
    if (!mounted) return;
    setState(() => _roundBusyFor = null);
    if (!trace.readDone) await _load();
  }

  /// «قبول» or «رفض» to the other side's waiting proposal: its sheet (the side-by-side, the optional note; a contractor's acceptance fits his
  /// milestones), then one read.
  Future<void> _answerSchedule(ServiceApplication application, {required bool accepting}) async {
    if (!await requireNafath(context) || !mounted) return;
    setState(() => _roundBusyFor = application.quoteKey);
    final OfferDoorTrace trace = OfferDoorTrace();
    await showScheduleAnswerSheet(context,
        usersCubit: _usersCubit,
        askedService: widget.askedService,
        application: application,
        asContractor: !_isOwner,
        accepting: accepting,
        readAgain: () => _readOffer(application),
        trace: trace);
    if (!mounted) return;
    setState(() => _roundBusyFor = null);
    if (!trace.readDone) await _load();
  }

  /// The three answers to a schedule proposal that waits on the viewer (null when none does, or the doors are shut): «قبول» is not drawn
  /// where the proposal reads closed; «موعد جديد» is the counter, open while fewer than nine rows stand.
  Widget? _scheduleAnswers(ServiceApplication application) {
    if (!_scheduleDoorsOpen(application) || !application.canAnswerSchedule(_side)) return null;
    return ScheduleAnswers(
      busy: _roundBusyFor == application.quoteKey,
      onAccept: application.canAcceptSchedule(_side) ? () => _answerSchedule(application, accepting: true) : null,
      onRefuse: () => _answerSchedule(application, accepting: false),
      onCounter: application.canProposeSchedule(_side) ? () => _openScheduleProposal(application) : null,
    );
  }

  /// Whether «موعد جديد» alone is drawn for [application]: the talk open to the viewer, nothing waiting on them, their turn under the
  /// nine-row cap. The contractor's button at the top of «مسار عرضك» ([_scheduleNew]) and the customer's in the card's list both ask it.
  bool _scheduleNewOpen(ServiceApplication application) =>
      _scheduleDoorsOpen(application) && application.scheduleAwaiting == null && application.canProposeSchedule(_side);

  /// «موعد جديد» alone, where nothing waits on the viewer and the talk is open to them (the turn, the nine-row cap, an offer with a price AND
  /// dates); null otherwise.
  Widget? _scheduleNew(ServiceApplication application) {
    if (!_scheduleNewOpen(application)) return null;
    return Align(
      alignment: AlignmentDirectional.centerStart,
      child: OutlinedButton.icon(
        key: const ValueKey<String>('scheduleNew'),
        onPressed: _roundBusyFor == application.quoteKey ? null : () => _openScheduleProposal(application),
        icon: Icon(Icons.date_range_outlined, size: 16.r),
        label: Text(kScheduleNewTitle, style: TextStyle(fontSize: 12.r)),
      ),
    );
  }

  /// The first send's sheet, and nothing else: an offer is sent once (the owner, 23 Nov 2026), so there is no sheet over a
  /// quote that exists. A quote filed from another phone since this page read is read, not sent over.
  Future<void> _openApplySheet() async {
    // A quote contacts the customer: Nafath first (0498), before the sheet, so nobody writes a quote to be refused at the end.
    if (!await requireNafath(context) || !mounted) return;
    if (_mine != null) {
      await _load();
      return;
    }
    // The sheet opens on the contractor's standing message and the two first lines' names, or on the draft kept on this phone
    // for this project by whoever is signed in (§1.4b item 7, §14.8): the first send alone has one.
    final QuoteSheetValues initial = QuoteSheetValues(
      message: BidDefaults.instance.message,
      lines: <QuotePriceLine>[for (final String name in kFirstLineNames) QuotePriceLine(label: name, amount: 0)],
    );
    bool submitted = false;
    // The send got no answer and the page's own read (the door's) showed it landed: no second read after the sheet (A-F6).
    bool readDone = false;
    // The offer is on the server already (`quote_sent_once`): nothing the sheet hands over after that is kept as a draft of it.
    bool alreadySent = false;
    final String account = SignedIn.phone;
    final String project = widget.askedService.apiId;
    final QuoteSheetValues? draft = await QuoteDrafts.read(account: account, project: project);
    if (!mounted) return;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      // The sheet is taller than the screen, and scroll-controlled it grew up under the status bar,
      // its title beside the clock (owner, 14 Nov 2026: «too high … add safe margin above»). Kept
      // clear of the status bar, and never more than 90% of the screen, so a strip of the project
      // stays in view above it and says what the sheet is over.
      useSafeArea: true,
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.9),
      backgroundColor: Colors.transparent,
      builder: (sheetContext) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(sheetContext).viewInsets.bottom),
        child: QuoteFormSheet(
          initial: initial,
          today: riyadhToday(),
          // Whatever "عروضي" has already paged in. Absent until they have opened that screen, which is the honest cost:
          // zero.
          history: BidHistory.of(_usersCubit.myOffers),
          project: widget.askedService,
          draft: draft,
          onDraft: (QuoteSheetValues? v) {
            if (alreadySent && v != null) return;
            unawaited(v == null
                ? QuoteDrafts.forget(account: account, project: project)
                : QuoteDrafts.write(account: account, project: project, values: v));
          },
          refusedAlready: (QuoteSheetValues v) => _usersCubit.offerRefusals
              .isStuck('send', project, body: _sendFingerprint(v), state: _sendState()),
          onSend: (QuoteSheetValues v) async {
            // The cubit's own refusals (nothing was sent) carry no detail; a stale one from another door must not be read as theirs.
            _usersCubit.lastQuoteFailureDetail = null;
            String? own;
            final OfferDoorResult r = await runOfferDoor(
              door: () async {
                try {
                  await _usersCubit.applyToAskedServiceFromCubit(
                    askedService: widget.askedService,
                    message: v.message.trim(),
                    price: v.price,
                    durationDays: v.hasPeriod ? quotePeriodDays(v.startsOn, v.endsOn) : 0,
                    priceMode: v.mode,
                    priceLines: v.pricedLines,
                    startsOn: v.startsOn,
                    endsOn: v.endsOn,
                    warranty: v.warranty,
                    proposedStages: v.stages,
                  );
                  return true;
                } on StateError catch (e) {
                  // The API's refusal by name, or the cubit's own guard (which leaves no status): either way the sentence.
                  if (_usersCubit.lastQuoteFailureDetail == null) own = e.message;
                  return false;
                } catch (_) {
                  return false;
                }
              },
              failure: () => own != null
                  ? QuoteFailure(status: 400, code: 'refused', sentence: own!)
                  : _usersCubit.lastQuoteFailureDetail,
              // No answer: the page reads BEFORE it speaks, and an offer of mine on the project now is the send (an offer is
              // sent once, so there was none before).
              readFresh: () async {
                await _load();
                return mounted ? _mine : null;
              },
              sentEvidence: (ServiceApplication _) => true,
              otherwise: 'تعذر إرسال عرضك، حاول مرة أخرى',
            );
            if (r.outcome != OfferDoorOutcome.sent) {
              // «أرسلت عرضك من قبل» (B3's `quote_sent_once`): the offer is on the server already, so no draft of it is kept. The
              // sentence is the sheet's to show; the draft is not.
              if (r.failure?.reason == 'quote_sent_once') {
                alreadySent = true;
                await QuoteDrafts.forget(account: account, project: project);
              }
              if (r.outcome == OfferDoorOutcome.refusedReadAgain) {
                _usersCubit.offerRefusals.remember('send', project, body: _sendFingerprint(v), state: _sendState(), failure: r.failure);
              }
              // The first send says S7 after S6 where a contractor who blocked the customer is refused (BL3); no other door does.
              throw applyRefusalOf(r)!;
            }
            _usersCubit.offerRefusals.forget('send', project);
            // Sent: no draft is kept of it.
            await QuoteDrafts.forget(account: account, project: project);
            submitted = true;
            readDone = r.readDone;
          },
        ),
      ),
    );

    if (!mounted) return;
    // Success feedback only after the sheet closed on a completed write: a sheet swiped away unsent sent nothing.
    if (!readDone) await _load();
    if (!mounted) return;
    if (submitted) {
      // The cubit counted the new offer on the project itself (`applicationsCount`), which the page above draws in its header: the page is
      // told, so «كن أول من يقدّم» becomes «عرض واحد» now and not on the next visit (the walk of 7 Dec 2026, step 7).
      widget.onLifecycleChanged?.call();
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تم إرسال عرضك للعميل')),
      );
    }
  }

  /// What the first send would send, as a string: every field of the sheet's values.
  String _sendFingerprint(QuoteSheetValues v) => jsonEncode(v.toJson());

  /// «حدد السعر» (offrw B2, plan §3.3 A6; B4a's door): the contractor gives the offer the price and the period it was sent without,
  /// in one call, after the site visit. The door of its path's pseudo-step; null where the offer owes nothing, is not pending, or is
  /// locked (the project closed, taken down, a block: [offerActionsLock] says why in its place).
  VoidCallback? _setPriceDoor(ServiceApplication offer) =>
      offerMayChange(offer, widget.askedService) && SetPriceNeeds.of(offer).open ? _openSetPriceSheet : null;

  /// The sheet of «حدد السعر»: Nafath first (it tells the customer), then the sheet over the offer as the page last read it; the
  /// page reads once after it, whatever came of it (a 409 closes the sheet after its sentence; no answer reads before it speaks).
  Future<void> _openSetPriceSheet() async {
    if (!await requireNafath(context) || !mounted) return;
    final ServiceApplication? offer = _mine;
    if (offer == null || !offerMayChange(offer, widget.askedService) || !SetPriceNeeds.of(offer).open) {
      // The offer moved under the page (it was priced from another phone, or closed): read it, do not open a sheet over what is not.
      await _load();
      return;
    }
    final SetPriceNeeds needs = SetPriceNeeds.of(offer);
    final int opened = pricedStepCount(offer);
    final String quote = offer.quoteKey;
    // The door read the page already when its send got no answer and was found to have landed: no second read after the sheet (A-F6).
    bool readDone = false;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.9),
      backgroundColor: Colors.transparent,
      builder: (BuildContext sheetContext) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(sheetContext).viewInsets.bottom),
        child: QuoteFormSheet(
          mode: QuoteSheetMode.setPrice,
          offer: offer,
          initial: setPriceInitial(offer),
          today: riyadhToday(),
          project: widget.askedService,
          refusedAlready: (QuoteSheetValues v) => _usersCubit.offerRefusals.isStuck('setPrice', quote,
              body: _setPriceBody(v, offer), state: offerStateFingerprint(offer)),
          onSend: (QuoteSheetValues v) async {
            // The cubit's own refusals (nothing was sent) carry no detail; a stale one from another door must not be read as theirs.
            _usersCubit.lastQuoteFailureDetail = null;
            final OfferPriceDraft draft = setPriceDraftOf(v, offer);
            final OfferDoorResult r = await runOfferDoor(
              door: () async =>
                  await _usersCubit.setOfferPrice(askedService: widget.askedService, application: offer, draft: draft) != null,
              failure: () => _usersCubit.lastQuoteFailureDetail,
              readFresh: () => _readOffer(offer),
              sentEvidence: (ServiceApplication fresh) => setPriceSentEvidence(fresh, needs: needs, opened: opened, sent: draft),
              otherwise: 'تعذر حفظ ما كتبته، حاول مرة أخرى',
            );
            if (r.outcome != OfferDoorOutcome.sent) {
              if (r.outcome == OfferDoorOutcome.refusedReadAgain) {
                _usersCubit.offerRefusals
                    .remember('setPrice', quote, body: _setPriceBody(v, offer), state: offerStateFingerprint(offer), failure: r.failure);
              }
              throw refusalOf(r)!;
            }
            _usersCubit.offerRefusals.forget('setPrice', quote);
            readDone = r.readDone;
            if (r.recovered && mounted) sayOfferLine(context, kSentLine);
          },
        ),
      ),
    );
    if (!mounted) return;
    if (!readDone) await _load();
  }

  /// «تحديث التفاصيل» (plan §3.3 A7; B4a's door): the contractor's message, warranty and milestone and part names, changed after the offer
  /// was sent. The door of its section on the offer's page; null where the offer is not pending or is locked.
  VoidCallback? _detailsDoor(ServiceApplication offer) =>
      offerMayChange(offer, widget.askedService) && !offerDetailsFull(offer) ? _openDetailsSheet : null;

  /// The sheet of «تحديث التفاصيل»: Nafath first (it tells the customer), then the sheet over the offer as the page last read it; the
  /// page reads once after it, whatever came of it.
  Future<void> _openDetailsSheet() async {
    if (!await requireNafath(context) || !mounted) return;
    final ServiceApplication? offer = _mine;
    if (offer == null || !offerMayChange(offer, widget.askedService) || offerDetailsFull(offer)) {
      // The offer moved under the page (closed, withdrawn, hired): read it, do not open a sheet over what is not.
      await _load();
      return;
    }
    final OfferDoorTrace trace = OfferDoorTrace();
    await showOfferDetailsSheet(context,
        usersCubit: _usersCubit, askedService: widget.askedService, application: offer, readAgain: () => _readOffer(offer), trace: trace);
    if (!mounted) return;
    if (!trace.readDone) await _load();
  }

  /// The agreed offer's one re-split (CO46): offered where its milestones or parts do not add up to the agreed price and it has not been
  /// re-split; null otherwise, and where the project is closed, taken down or blocked.
  VoidCallback? _resplitDoor(ServiceApplication offer) =>
      offerMayChange(offer, widget.askedService) && resplitNeeded(offer) ? _openResplitSheet : null;

  Future<void> _openResplitSheet() async {
    if (!await requireNafath(context) || !mounted) return;
    final ServiceApplication? offer = _mine;
    if (offer == null || !offerMayChange(offer, widget.askedService) || !resplitNeeded(offer)) {
      await _load();
      return;
    }
    final OfferDoorTrace trace = OfferDoorTrace();
    await showResplitSheet(context,
        usersCubit: _usersCubit, askedService: widget.askedService, application: offer, readAgain: () => _readOffer(offer), trace: trace);
    if (!mounted) return;
    if (!trace.readDone) await _load();
  }

  /// What «حدد السعر» would send, as a string: the stuck line compares it with the last refusal of the same door.
  String _setPriceBody(QuoteSheetValues v, ServiceApplication offer) => jsonEncode(priceDraftToApi(setPriceDraftOf(v, offer)));

  /// The project as a refusal of the first send can depend on it: its status and how many offers it holds.
  String _sendState() => '${widget.askedService.status.name}|${widget.askedService.applicationsCount}|${_mine == null}';

  // ------------------------------------------------------------------ customer

  /// Proposes a new time for the site visit on [application].
  ///
  /// Works from either side: whoever taps is recorded as the proposer, and the
  /// other side is the one asked to confirm.
  Future<void> _proposeVisit(
    ServiceApplication application,
    DateTime at,
  ) async {
    await _writeVisit(
      application,
      status: SiteVisitStatus.proposed,
      visitAt: at.toIso8601String(),
      whenLabel: formatVisitMoment(at),
      done: 'تم إرسال موعد المعاينة',
    );
  }

  /// Answers a visit the other side proposed.
  ///
  /// Declining keeps the date on the document rather than clearing it: the
  /// other side needs to see *which* time did not work before proposing
  /// another one.
  Future<void> _respondToVisit(
    ServiceApplication application,
    bool accepted,
  ) async {
    final DateTime? at = application.visitDateTime;
    if (at == null) return;
    await _writeVisit(
      application,
      status: accepted ? SiteVisitStatus.confirmed : SiteVisitStatus.declined,
      visitAt: application.visitAt,
      whenLabel: formatVisitMoment(at),
      done: accepted ? 'تم تأكيد الموعد' : 'تم إبلاغ الطرف الآخر',
    );
  }

  Future<void> _writeVisit(
    ServiceApplication application, {
    required SiteVisitStatus status,
    required String visitAt,
    required String whenLabel,
    required String done,
  }) async {
    final UserModel? me = _usersCubit.currentUserModel;
    if (me == null) return;
    // A visit proposed or confirmed: Nafath first (0498). Declining one is never asked.
    if (status != SiteVisitStatus.declined && (!await requireNafath(context) || !mounted)) return;

    setState(() => _visitBusyFor = application.quoteKey);
    _usersCubit.lastQuoteFailureDetail = null;
    final OfferDoorResult r = await runOfferDoor(
      door: () => _landed(() => _usersCubit.setSiteVisitFromCubit(
            askedService: widget.askedService,
            application: application,
            status: status,
            visitAt: visitAt,
            actorName: me.name,
            whenLabel: whenLabel,
          )),
      failure: () => _usersCubit.lastQuoteFailureDetail,
      readFresh: () => _readOffer(application),
      // The visit the read shows is the one sent: its status, and, for a proposal or a confirmation, the very moment.
      sentEvidence: (ServiceApplication fresh) =>
          fresh.visitStatus == status &&
          (status == SiteVisitStatus.declined || _sameMoment(fresh.visitDateTime, DateTime.tryParse(visitAt))),
      otherwise: 'تعذر حفظ موعد المعاينة، حاول مرة أخرى',
    );
    if (!mounted) return;
    setState(() => _visitBusyFor = null);
    // The API's refusal by name (H5-1d) — the moment not ahead, nothing proposed to answer, one's own proposal, a quote no longer
    // live — said as it is, and the quote read again only when it moved (a 409, a 404).
    sayOfferLine(context, r.outcome == OfferDoorOutcome.sent ? done : (r.sentence ?? kOfferSendFailedLine));
    if (r.outcome == OfferDoorOutcome.refusedReadAgain) await _load();
  }

  bool _sameMoment(DateTime? a, DateTime? b) => a != null && b != null && a.isAtSameMomentAs(b);

  /// The offer being turned down, while its decision is on the way: one at a time.
  ServiceApplication? _rejectingFor;

  /// «رفض»: this offer alone, after the customer agrees, the contractor told by the server. The
  /// project stays open to the rest.
  Future<void> _reject(ServiceApplication application) async {
    final bool? confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => Directionality(
        textDirection: TextDirection.rtl,
        child: AlertDialog(
          title: Text('رفض العرض',
              style: MyStyles.textsmall.copyWith(color: MyStyles.c2, fontWeight: FontWeight.bold)),
          content: Text(
            rejectConfirmLine(application.contractorName),
            key: const ValueKey<String>('rejectConfirmLine'),
            style: MyStyles.textsmall.copyWith(color: Colors.black87),
          ),
          actions: <Widget>[
            TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('إلغاء')),
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              style: TextButton.styleFrom(foregroundColor: Colors.red.shade700),
              child: const Text('رفض'),
            ),
          ],
        ),
      ),
    );
    if (confirmed != true || !mounted) return;

    setState(() => _rejectingFor = application);
    _usersCubit.lastQuoteFailureDetail = null;
    final OfferDoorResult r = await runOfferDoor(
      door: () => _landed(() => _usersCubit.rejectApplicationFromCubit(askedService: widget.askedService, application: application)),
      failure: () => _usersCubit.lastQuoteFailureDetail,
      readFresh: () => _readOffer(application),
      sentEvidence: (ServiceApplication fresh) => fresh.status == ServiceApplicationStatus.rejected,
      otherwise: 'تعذر رفض العرض',
    );
    if (!mounted) return;
    setState(() => _rejectingFor = null);
    // The API's refusal by name — the offer withdrawn meanwhile, someone hired, the project closed — said first; the list is read
    // again only when what it refused has changed (a 409, a 404), and not when a meter said «not so often».
    sayOfferLine(context, r.outcome == OfferDoorOutcome.sent ? 'تم رفض العرض' : (r.sentence ?? kOfferSendFailedLine));
    if (r.outcome == OfferDoorOutcome.refusedReadAgain) await _load();
  }

  /// A question asked before the hire's own confirmation, answered «متابعة» or «إلغاء».
  Future<bool> _askBeforeHire(String key, String line) async {
    final bool? goOn = await showDialog<bool>(
      context: context,
      builder: (ctx) => Directionality(
        textDirection: TextDirection.rtl,
        child: AlertDialog(
          key: ValueKey<String>(key),
          content: Text(line, style: MyStyles.textsmall.copyWith(color: Colors.black87)),
          actions: <Widget>[
            TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('إلغاء')),
            TextButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('متابعة')),
          ],
        ),
      ),
    );
    return goOn == true;
  }

  /// A hire is in flight, from the tap on «قبول» until it has ended one way or the other (landed, refused, not checked, or turned back by the
  /// customer): a second tap while it runs does nothing (NIT-3 of the B3 review). Without this the card behind the confirm was tappable while the
  /// hire's checked read was on the wire, and a second tap asked the questions again and could confirm a second POST; the server refuses that one
  /// (`not_open`), so the customer read a refusal right after a hire that had worked.
  ///
  /// It is the quote's key (the B6b review's N-1): the card of THAT offer draws «قبول» busy, a spinner where its tick is, as the app's other buttons do
  /// while their door is out (the check and the POST can each take up to twenty seconds on a slow network, and nothing moved on screen), and the other
  /// offers' «قبول» look disabled, since no other hire can start. It is set through setState on both paths (the confirm dialog's and the hire sheet's), from the
  /// tap, and cleared with it.
  String? _hiringKey;

  bool get _hiring => _hiringKey != null;

  /// «قبول» on a card: [_approve], once at a time. One flag for the whole section, not one per offer: a hire closes the project to every other offer.
  Future<void> _hire(ServiceApplication application) async {
    if (_hiring) return;
    setState(() => _hiringKey = application.quoteKey);
    try {
      await _approve(application);
    } finally {
      // Cleared on EVERY outcome, a thrown error included: a flag left set would leave the project with no way to hire.
      if (mounted) {
        setState(() => _hiringKey = null);
      } else {
        _hiringKey = null;
      }
    }
  }

  /// [moved] is the server's `answer_first` sentence, set only when the hire comes round again because the contractor filed a price or a schedule
  /// AFTER the check, so that something waits on the customer: it is said at the top of the hire sheet that opens over that offer. An offer that
  /// moved some other way after the confirm is NOT carried here: the check says the generic sentence, reads the page once and hires nothing (below).
  /// [justRead] says [tapped] is the copy the page read a moment ago (the hire's own checked read), so the sheet it may open does not read it again
  /// at once (B-L-5 of the B3 review).
  Future<void> _approve(ServiceApplication tapped, {String? moved, bool justRead = false}) async {
    ServiceApplication application = tapped;
    // Belt and braces behind the button logic: one hire per project. A second
    // approval would mean two hire records, two review entitlements and two
    // contractors each holding a "تم قبول عرضك" push for the same job.
    if (_approvedApplication != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('سبق أن قبلت عرضًا على هذا الطلب')),
      );
      return;
    }
    // A hire opens the project's chat with the contractor: Nafath first (0498), before any question about it.
    if (!await requireNafath(context) || !mounted) return;

    // Something the CONTRACTOR proposed waits on the customer (his price counter, his schedule proposal): the hire sheet lists it with its
    // answers, and the hire goes on only when none waits (H1; the server does not refuse it yet, so the app must). It names the customer's own
    // waiting items too, so they are not asked again below. The offer it hands back is the one read last: the hire is at ITS price and schedule.
    bool warned = false;
    if (hireWaitsOnCustomer(application)) {
      final ServiceApplication? ready = await showHireSheet(
        context,
        application: application,
        read: () => _readOffer(application),
        current: () => _currentOffer(application),
        priceAnswers: (ServiceApplication offer, VoidCallback done) => CounterAnswers(
          acceptLabel: acceptPriceLabel(offer.standingPrice),
          busy: _roundBusyFor == offer.quoteKey,
          onAccept: () async {
            await _acceptPrice(offer);
            done();
          },
          onDecline: () async {
            await _declinePrice(offer);
            done();
          },
        ),
        notice: moved,
        readOnOpen: !justRead,
        scheduleAnswers: (ServiceApplication offer, VoidCallback done) => ScheduleAnswers(
          busy: _roundBusyFor == offer.quoteKey,
          // «قبول الموعد»: beside «قبول السعر X ريال» and the sheet's own «قبول العرض», a bare «قبول» does not say what it accepts (B NIT 3).
          acceptLabel: kScheduleAcceptTitle,
          onAccept: offer.canAcceptSchedule(RoundBy.customer)
              ? () async {
                  await _answerSchedule(offer, accepting: true);
                  done();
                }
              : null,
          onRefuse: () async {
            await _answerSchedule(offer, accepting: false);
            done();
          },
        ),
      );
      if (ready == null || !mounted) return;
      application = ready;
      warned = true;
    }
    // The customer's own price still waits on the contractor: a hire now is at the contractor's price, not theirs (0489;
    // the plan's C7). Asked first, in so many words; so is their own schedule proposal (H2), at the current schedule.
    final QuoteRound? last = application.latestRound;
    if (!warned && application.awaitingRoundFrom == RoundBy.contractor && last != null && last.hasPrice) {
      if (!await _askBeforeHire('hireOverOwnPrice', hireOverOwnPriceLine(last.price, application.price)) || !mounted) return;
    }
    if (!warned && application.scheduleOwnWaitsOnContractor) {
      if (!await _askBeforeHire('hireOverOwnSchedule', hireOverOwnScheduleLine(application, today: riyadhToday())) || !mounted) return;
    }
    // The price the customer refused still stands (LD-1): «قبول» is at it, and says so before it goes on.
    if (application.customerRefusedStandingPrice) {
      if (!await _askBeforeHire('hireRefusedPrice', hireRefusedPriceLine(application.price)) || !mounted) return;
    }

    // The quotes on pages not drawn may be pending too, and the server declines every one with the
    // hire (D16), so with pages left the sentence is said (D11-PAGE).
    final bool rivals = !_wholeList ||
        _applications.any((ServiceApplication other) => !other.isSameQuoteAs(application) && other.isPending);
    // A thread is opened after the decision wherever the chat can address the contractor: the
    // decision's own door opens it (0259) and J2 finds it by account. Where it cannot, the dialog
    // does not promise one.
    final bool opensChat = _opensChat(application);
    // An offer accepted after its start moves every date to start today (0503), said before the customer agrees.
    final String moves = hireMovesDatesLine(application, today: riyadhToday());

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => Directionality(
        textDirection: TextDirection.rtl,
        child: AlertDialog(
          // At the largest text sizes in a small window the question is taller than the room the dialog has left, and a text
          // laid out short is cut off with no sign of it: it scrolls instead, the answers staying under it.
          scrollable: true,
          title: Text('قبول المقاول', style: MyStyles.textsmall
              .copyWith(color: MyStyles.c2, fontWeight: FontWeight.bold)),
          content: Text(
            // Naming the figure in the confirmation is the point at which the
            // customer is committing to a number, so it is the last place it
            // can still be a surprise — and accepting one offer is also the
            // moment every other offer loses, which the customer should agree
            // to knowingly rather than discover afterwards.
            <String>[
              hireConfirmLine(application, opensChat: opensChat),
              if (moves.isNotEmpty) moves,
              if (rivals)
                'سيتم الاعتذار عن بقية العروض، وسيتوقف الطلب عن استقبال عروض جديدة.',
              'هل تريد المتابعة؟',
            ].join(' '),
            style: MyStyles.textsmall.copyWith(color: Colors.black87),
          ),
          actions: [
            TextButton(
                onPressed: () => Navigator.of(ctx).pop(false),
                child: const Text('إلغاء')),
            TextButton(
                onPressed: () => Navigator.of(ctx).pop(true),
                child: const Text('قبول')),
          ],
        ),
      ),
    );
    if (confirmed != true || !mounted) return;

    // F1: the offer is read ONCE more, right after the confirm and before the hire. The questions above named the offer as it was read last;
    // if the contractor filed a price or a schedule since (so something waits on the customer again), or the price, the rounds, the schedule's
    // rows, the dates or the offer's steps changed, or the offer is no longer pending, nothing is hired: the generic sentence is said, the page is
    // read ONCE, and nothing is reopened here (the owner's rule of 26 Nov 2026, below): the sheet over a fresh offer comes back only from the server's
    // own `answer_first`, in the branch that follows the door.
    // R1 (the 4b review, 0515): THIS READ FAILS CLOSED. A read that failed, or that did not bring the offer, is no check: nothing is hired and
    // one line says so (it used to hand back the copy the page held before, which changed nothing, and the hire went on over an offer nobody
    // had checked). The server refuses `answer_first` now, but the figure the confirm named is the customer's to see change, not the server's.
    final ServiceApplication? fresh = await _readOfferChecked(application);
    if (!mounted) return;
    if (fresh == null) {
      sayOfferLine(context, kHireUncheckedLine);
      return;
    }
    // THE OFFER IS NOT WHAT THE CONFIRM NAMED (the owner, 26 Nov 2026, first-hand: «if the page did not refresh and the user pressed on accept offer on an
    // offer that changed but not refreshed on the page the user currently in tell the user a generic error please try again»): it is no longer open
    // (withdrawn, refused, hired, turned out by another hire) or it moved (the price, the rounds, the schedule's rows or the dates; or something waits on her
    // again). Nothing is hired, nothing is reopened: the generic sentence, and ONE read of the page so every card shows its true state, which she acts on. The
    // moved line, the dates line and the hire sheet over the fresh offer that this check used to bring back are gone (a reading of the offer the page did not
    // refresh is the page's to show). `answer_first` is the server's own refusal and keeps its sheet.
    if (!fresh.isPending || hireOfferMoved(application, fresh)) {
      sayOfferLine(context, kApiGenericMessage);
      await _load();
      return;
    }
    // The hire goes out on the copy the page holds: [_keepRead] put [fresh] in the list in place of the one the confirm named, and the cubit mirrors a
    // landed hire onto the object it is handed, so handing it the old copy left the list's own pending, and the hired offer's card said «المشروع مغلق… أعد فتح
    // المشروع، أو ارفض العرض» until the next read (the B6b review's M-1; the same at the base, where the check's list read also swapped the objects).
    application = fresh;

    _usersCubit.lastQuoteFailureDetail = null;
    final OfferDoorResult hired = await runOfferDoor(
      door: () => _landed(() => _usersCubit.approveApplicationFromCubit(
            askedService: widget.askedService,
            application: application,
            allApplications: _applications,
          )),
      failure: () => _usersCubit.lastQuoteFailureDetail,
      readFresh: () => _readOffer(application),
      sentEvidence: (ServiceApplication fresh) => fresh.status == ServiceApplicationStatus.approved,
      otherwise: 'تعذر قبول الطلب، حاول مرة أخرى',
    );
    if (!mounted) return;
    if (hired.outcome != OfferDoorOutcome.sent) {
      // 0515 (B3): `answer_first` — the contractor filed a price or a schedule after the read above, and the server holds the hire until
      // the customer answers it. The offer is read, and where something waits on her now the hire sheet opens over THAT offer (the same
      // sheet as before the confirm, saying the server's sentence at its top); where nothing waits any more the sentence is said and the
      // page, read already, stands. One hire is never sent twice by itself: the hire runs again only from a new confirm, over an offer
      // she has answered.
      if (hired.outcome == OfferDoorOutcome.refusedReadAgain && hired.failure?.reason == 'answer_first') {
        final ServiceApplication? now = await _readOfferChecked(application);
        if (!mounted) return;
        if (now != null && hireWaitsOnCustomer(now)) {
          await _approve(now, moved: hired.sentence, justRead: true);
          return;
        }
        // The read could not say: the server's sentence stands (nothing was checked, nothing is hired).
        if (now == null) {
          sayOfferLine(context, hired.sentence ?? kOfferSendFailedLine);
          return;
        }
        // Nothing waits any more, so the server's sentence would send her to answer what is no longer there. The offer is not what the page showed: she
        // answered it on another phone, or it was withdrawn, refused, hired or turned out by another hire in those seconds (the owner, 26 Nov 2026,
        // first-hand: «if the page did not refresh and the user pressed on accept offer on an offer that changed but not refreshed on the page the user
        // currently in tell the user a generic error please try again»). The generic sentence, and ONE read of the page, so every card shows its true state:
        // the rivals of an offer hired elsewhere say «لم يُختر», the offer she hired there says so and has no «قبول» (the B6b review's L-2 and the re-check's
        // R-2, now for every state: the check read ONE offer, and the whole-list read it replaced refreshed every card). Nothing is hired, nothing reopens.
        sayOfferLine(context, kApiGenericMessage);
        await _load();
        return;
      }
      // The API's refusal by name (H5-1b-3) — a hire already made, the quote withdrawn, the project closed — said as it is, and
      // the list read again ONLY when what it refused has changed (a 409, a 404): a meter or a refusal of the body left it as it was.
      sayOfferLine(context, hired.sentence ?? kOfferSendFailedLine);
      if (hired.outcome == OfferDoorOutcome.refusedReadAgain) await _load();
      return;
    }
    // A hire learned by reading after no answer: the cubit never mirrored it, so the page already holds what the read brought.

    if (!mounted) return;
    setState(() {});
    // The badge above this section just changed from مفتوح to قيد التنفيذ.
    widget.onLifecycleChanged?.call();

    if (!opensChat) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تم قبول العرض')),
      );
      return;
    }

    final navigator = Navigator.of(context);
    final chatCubit = BlocProvider.of<ChatCubit>(context);
    final me = _usersCubit.currentUserModel;

    try {
      // Approval is what unlocks contact. One thread per pair and project
      // (0436: the project's own), so calling this twice cannot create a
      // duplicate thread.
      final ChatOpened chat = await chatCubit.open(
        myPhone: userPhone ?? '',
        myName: me?.name ?? 'عميل',
        other: _chatParty(application),
        projectSummary: _projectLabel,
        requestId: widget.askedService.apiId,
      );

      if (!mounted) return;
      // Said as the conversation opens (the owner's «a notification … for every single action», 17 Nov 2026): at the top, where
      // it covers none of the room's message box.
      showDoneToast('تم قبول العرض', context);
      await navigator.push(
        MaterialPageRoute<void>(
          builder: (_) => BlocProvider<ChatCubit>.value(
            value: chatCubit,
            child: ChatRoomPage(
              chatId: chat.chatId,
              myPhone: userPhone ?? '',
              otherPhone: chat.otherKey,
              otherName: application.contractorName,
            ),
          ),
        ),
      );
    } catch (_) {
      if (!mounted) return;
      // The hire itself has landed — saying "تعذر قبول الطلب" here, as this
      // used to, told the customer the opposite of what the database now says.
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content:
                Text('تم قبول العرض، وتعذر فتح المحادثة — جرب من تبويب المحادثات')),
      );
    }
  }

  /// Opens the project's chat with the contractor whose offer the customer ACCEPTED: the hired offer's «مراسلة» (on its
  /// card on the offers page), «مراسلة المقاول» (the accepted band) and «فتح المحادثة» (a close request to answer).
  ///
  /// Only the accepted offer (the owner, 8 Dec 2026, first-hand: «in the contractors offers card in the user side i can see
  /// message the contractor remove this this should only work if the user accepts the offer»). Before a hire the offer is
  /// talked through on its own card — the price talk, the dates, the site visit — and the chat opens with the hire.
  Future<void> _message(ServiceApplication application) async {
    if (!await requireNafath(context) || !mounted) return;
    final navigator = Navigator.of(context);
    final chatCubit = BlocProvider.of<ChatCubit>(context);
    final me = _usersCubit.currentUserModel;

    try {
      // The same thread approval opens — the project's own, one per pair and
      // project (0436) — so the hire's chat and this door land in one
      // conversation rather than two.
      final ChatOpened chat = await chatCubit.open(
        myPhone: userPhone ?? '',
        myName: me?.name ?? 'عميل',
        other: _chatParty(application),
        projectSummary: _projectLabel,
        requestId: widget.askedService.apiId,
      );
      if (!mounted) return;
      await navigator.push(
        MaterialPageRoute<void>(
          builder: (_) => BlocProvider<ChatCubit>.value(
            value: chatCubit,
            child: ChatRoomPage(
              chatId: chat.chatId,
              myPhone: userPhone ?? '',
              otherPhone: chat.otherKey,
              otherName: application.contractorName,
            ),
          ),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      // A blocked pair, the user's own account, an account gone: the API's
      // sentence (ChatCubit.openFailure).
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(ChatCubit.openFailure(error))),
      );
    }
  }

  /// The customer, as the contractor hired on this project addresses them: the project's page names
  /// no account for them (D2 sends a first name alone), so the conversation is opened BY THE PROJECT
  /// they are hired on, and the server finds the customer (J2 by hire; owner item 21a).
  ChatParty get _customerParty => ChatParty(
        name: widget.askedService.posterFirstName,
        hiredOnRequestId: widget.askedService.apiId,
      );

  /// «فتح المحادثة» for the contractor the customer hired: the thread the approval opened (one per
  /// pair), or one about this project when none stands, and its room. A project the server does not
  /// hold this contractor on (un-hired meanwhile, or gone) is refused in the API's own sentence.
  Future<void> _openCustomerChat() async {
    if (!await requireNafath(context) || !mounted) return;
    final navigator = Navigator.of(context);
    final chatCubit = BlocProvider.of<ChatCubit>(context);
    final me = _usersCubit.currentUserModel;
    final String customerName = widget.askedService.posterFirstName.trim();
    try {
      final ChatOpened chat = await chatCubit.open(
        myPhone: userPhone ?? '',
        myName: me?.name ?? 'مقاول',
        other: _customerParty,
        projectSummary: _projectLabel,
      );
      if (!mounted) return;
      await navigator.push(
        MaterialPageRoute<void>(
          builder: (_) => BlocProvider<ChatCubit>.value(
            value: chatCubit,
            child: ChatRoomPage(
              chatId: chat.chatId,
              myPhone: userPhone ?? '',
              otherPhone: chat.otherKey,
              otherName: customerName.isEmpty ? 'العميل' : customerName,
            ),
          ),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(ChatCubit.openFailure(error))),
      );
    }
  }

  Future<void> _openContractorProfile(ServiceApplication application) async {
    final UserModel worker = contractorCardOf(application);
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<UsersCubit>.value(
          value: _usersCubit,
          child: EachWorkerPage(worker: worker),
        ),
      ),
    );
  }

  /// No site visit is arranged once the project's work has ended: finished, or cancelled (0390).
  /// The hired offer stays `approved` after a cancel, so the offer alone still reads as live (walk
  /// C1, 9 Nov). A cancelled project is `closed` to both sides, and this reads the status and the
  /// hire alone, whether or not the read also carried [AskedService.cancelledAt] (D2 sends it to the
  /// hired contractor): a closed project under an approved offer is the cancelled one, on either side.
  bool _visitsOver(ServiceApplication offer) {
    final AskedService p = widget.askedService;
    return p.isCompleted || (offer.isApproved && p.status == AskedServiceStatus.closed);
  }

  /// The contractor's hire on this project has ended — finished, or cancelled (a closed project
  /// under their approved quote, `_visitsOver`'s reading) — so the customer may be theirs to rate
  /// (owner, 9 Nov, item 13). Whether one may be written is F5's answer, never this page's.
  bool get _partyReviewDue => _mine != null && _mine!.isApproved && _visitsOver(_mine!);

  /// F5, on its own path: a failure — or `not_found` — hides the card and nothing else.
  Future<void> _askPartyStanding() async {
    ReviewStanding standing;
    try {
      standing = await _usersCubit.partyReviewStanding(widget.askedService);
    } catch (e) {
      debugPrint('applications_section: the customer review could not be asked: $e');
      standing = ReviewStanding.none;
    }
    if (!mounted) return;
    setState(() => _partyReview = standing);
  }

  /// «قيّم العميل» under the contractor's hired quote, once the hire has ended: the thank-you once
  /// their review is written, the card while F5 says one may be, and nothing otherwise.
  Widget _partyReviewCard() {
    final ReviewStanding? standing = _partyReview;
    if (standing == null) return const SizedBox.shrink();
    if (!standing.written && !standing.mayWrite) return const SizedBox.shrink();
    return Container(
      margin: EdgeInsets.only(top: 12.h),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(14.r),
      ),
      child: standing.written
          ? Text(kRateCustomerDone, textAlign: TextAlign.right, style: AppTheme.caption.copyWith(height: 1.6))
          : Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Text(kRateCustomerTitle, textAlign: TextAlign.right, style: AppTheme.title.copyWith(fontSize: 14.r)),
                SizedBox(height: 6.h),
                Text(
                  widget.askedService.isCompleted ? kRateCustomerCompletedBody : kRateCustomerCancelledBody,
                  textAlign: TextAlign.right,
                  style: AppTheme.caption.copyWith(height: 1.6),
                ),
                SizedBox(height: 12.h),
                SizedBox(
                  height: 42.h,
                  child: OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      foregroundColor: AppTheme.accent,
                      side: BorderSide(color: AppTheme.accent),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
                    ),
                    onPressed: _openPartyReview,
                    icon: Icon(Icons.rate_review_outlined, size: 17.r),
                    label: Text(kRateCustomerTitle, style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold)),
                  ),
                ),
              ],
            ),
    );
  }

  /// The composer, then F4. Recorded only on the store's word: a refusal as «سبق أن قيّمت هذا
  /// المشروع» reads F5 again and draws what it says, never "recorded" on the refusal alone.
  Future<void> _openPartyReview() async {
    final UserModel? me = _usersCubit.currentUserModel;
    if (me == null || !(_partyReview?.mayWrite ?? false) || !mounted) return;
    // Sent from the box, which keeps the stars and the words until the store takes them (the ratings audit, 16 Nov 2026): a
    // failure worth another try is said in the box; a refusal by name closes it and is said here, as before.
    final RatingBoxOutcome outcome = RatingBoxOutcome();
    await showModalBottomSheet<RateModel>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true, // a tall box at the largest text stops below the status bar (the rating walk, 16 Nov)
      backgroundColor: Colors.transparent,
      builder: (_) => CustomerReviewSheet(
        raterName: me.name,
        // Who is rated and which project, from the project this page already holds: the poster's first name (the board names no
        // customer) and the label the customer's box carries.
        customerName: widget.askedService.posterFirstName,
        projectSummary: _projectLabel,
        onSend: (RateModel r) => outcome.send(() => _usersCubit.reviewParty(widget.askedService, r)),
      ),
    );
    // What the send did, however the box closed: a box swiped away while its send was out still ends in its answer.
    await outcome.settled;
    if (!mounted) return;
    if (outcome.already) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text(kRateCustomerAlready)));
      await _askPartyStanding();
      return;
    }
    final String? refused = outcome.refused;
    if (refused != null) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(refused)));
      return;
    }
    if (!outcome.taken) return;
    setState(() => _partyReview = const ReviewStanding(written: true, mayWrite: false));
  }

  /// The end of the sequence, on the screen where it started.
  ///
  /// While the hired contractor is working this is the "تم إنجاز المشروع"
  /// button — the completion step that used to exist only behind the optional
  /// payment plan, which meant a project with no plan (the default) could
  /// never be finished at all. The review is offered on the same card when the
  /// store says one may be written: once the hire has ended, done or cancelled
  /// (the owner, 9 November 2026, item 13; 0389, which replaced decision AI's
  /// "from the hire"). The card follows the store, not the project's status.
  ///
  /// Beside it, «إلغاء المشروع» (0390; owner, 9 Nov, item 14), the customer's other exit. A
  /// cancelled project keeps the card for the review, which the store opens once the hire has
  /// ended, and offers neither exit: the hire is over, and nothing reopens it.
  ///
  /// A-a (the owner, 19 Nov 2026, first-hand: «A-a»; phone/PLAN-audit-decisions.md, «1-yes 2 a»): «تم إنجاز المشروع» no longer
  /// finishes the project alone while the contractor can answer. It sends the close request they accept, in the chat the close is
  /// asked in, as the chat's «إغلاق المشروع» does, and the card follows where that close stands ([_hirePage]): nothing asked; mine
  /// waiting («سحب الطلب»); theirs waiting («تأكيد الإغلاق» with C-a's warning, and «فتح المحادثة» to refuse it with a reason or
  /// talk first); and a contractor who can no longer answer (left or suspended, never said apart: Q2's (a)), when the button
  /// finishes alone after its own warning, as before.
  Widget _completionCard(ServiceApplication approved) {
    final bool completed = widget.askedService.isCompleted;
    final bool cancelled = widget.askedService.isCancelled;
    final bool ended = completed || cancelled;
    final bool busy = _hireBusy;
    final HireCloseStands stands = ended ? HireCloseStands.none : _closeStands;
    final OpenAsk? closing = _hirePage?.closing;
    // One isolate for the seven sentences below that say the contractor (offrw A1, R4); closeWaitsLine isolates the raw name itself.
    final String name = isolatedPersonName(approved.contractorName);
    final String review =
        (_review?.written ?? false) ? ' شكرًا، تم تسجيل تقييمك له.' : _mayReview(approved) ? ' ويمكنك تقييمه الآن.' : '';

    return Container(
      margin: EdgeInsets.only(top: 14.h),
      padding: EdgeInsets.all(14.r),
      decoration: AppTheme.cardDecoration,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(
                completed
                    ? Icons.verified_outlined
                    : cancelled
                        ? Icons.cancel_outlined
                        : Icons.flag_outlined,
                size: 18.r,
                color: AppTheme.accent,
              ),
              SizedBox(width: 8.w),
              Expanded(
                child: Text(
                  completed
                      ? 'اكتمل المشروع'
                      : cancelled
                          ? kCancelProjectDone
                          : 'إنجاز المشروع',
                  textAlign: TextAlign.right,
                  style: AppTheme.title.copyWith(fontSize: 14.r),
                ),
              ),
            ],
          ),
          SizedBox(height: 6.h),
          Text(
            ended
                ? (_review?.written ?? false)
                    ? 'شكرًا، تم تسجيل تقييمك لـ $name.'
                    : _mayReview(approved)
                        ? 'كيف كان أداء $name؟ '
                            'تقييمك يساعد غيرك على الاختيار.'
                        : completed
                            ? 'تم تسجيل إنجاز المشروع مع $name.'
                            : 'أُلغي المشروع مع $name.'
                : switch (stands) {
                    // A-a: the close is the contractor's to accept.
                    HireCloseStands.none => 'عندما ينتهي $name من العمل، اضغط «تم إنجاز المشروع» ليصله طلب الإغلاق. '
                        'يُغلق المشروع بعد موافقته ويُضاف إلى أعماله المنجزة.$review',
                    HireCloseStands.mine => closeWaitsLine(closing!, otherName: approved.contractorName),
                    HireCloseStands.theirs => 'طلب $name إغلاق المشروع',
                    // Nothing can be asked of them: the customer confirms alone, as before A-a.
                    HireCloseStands.gone => 'عندما ينتهي $name من العمل، أكد الإنجاز هنا ليُضاف إلى أعماله المنجزة.$review',
                  },
            key: const ValueKey<String>('hireCloseLine'),
            textAlign: TextAlign.right,
            style: AppTheme.caption.copyWith(height: 1.6),
          ),
          if (!ended) ...<Widget>[
            SizedBox(height: 12.h),
            ...switch (stands) {
              HireCloseStands.none => <Widget>[
                  _hireButton('hireCloseAsk', 'تم إنجاز المشروع', Icons.check_circle_outline,
                      busy: _closing, onPressed: busy ? null : () => unawaited(_askCloseFromCard(approved))),
                ],
              HireCloseStands.mine => <Widget>[
                  _hireButton('hireCloseWithdraw', 'سحب الطلب', Icons.undo_rounded,
                      outlined: true, busy: _closing, onPressed: busy ? null : () => unawaited(_withdrawCloseFromCard(closing!))),
                ],
              HireCloseStands.theirs => <Widget>[
                  _hireButton('hireCloseAccept', 'تأكيد الإغلاق', Icons.check_circle_outline,
                      busy: _closing, onPressed: busy ? null : () => unawaited(_acceptCloseFromCard(approved))),
                  SizedBox(height: 8.h),
                  // To refuse it with a reason, or talk first: the refusal's sheet is the chat's.
                  _hireButton('hireCloseChat', 'فتح المحادثة', Icons.chat_bubble_outline_rounded,
                      outlined: true, onPressed: busy ? null : () => unawaited(_message(approved))),
                ],
              HireCloseStands.gone => <Widget>[
                  _hireButton('hireFinishAlone', 'تم إنجاز المشروع', Icons.check_circle_outline,
                      busy: _completing, onPressed: busy ? null : () => unawaited(_finishAlone(approved))),
                ],
            },
            // The customer's alone: this card is drawn on the owner's view only, and the server
            // has no cancel for the contractor.
            SizedBox(height: 8.h),
            SizedBox(
              height: 42.h,
              child: OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  foregroundColor: Colors.red.shade700,
                  side: BorderSide(color: Colors.red.shade300),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12.r),
                  ),
                ),
                onPressed: busy ? null : _confirmCancel,
                icon: _cancelling
                    ? SizedBox(
                        width: 15.r,
                        height: 15.r,
                        child: CircularProgressIndicator(strokeWidth: 2, color: Colors.red.shade700),
                      )
                    : Icon(Icons.cancel_outlined, size: 17.r),
                label: Text(
                  kCancelProjectButton,
                  style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold),
                ),
              ),
            ),
          ],
          if (_mayReview(approved)) ...<Widget>[
            SizedBox(height: 12.h),
            SizedBox(
              height: 42.h,
              child: OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  foregroundColor: AppTheme.accent,
                  side: BorderSide(color: AppTheme.accent),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12.r),
                  ),
                ),
                onPressed: () => _openReviewComposer(approved),
                icon: Icon(Icons.rate_review_outlined, size: 17.r),
                label: Text(
                  'قيّم المقاول',
                  style: TextStyle(
                      fontSize: 13.r, fontWeight: FontWeight.bold),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }

  /// One of the completion card's buttons: filled in the accent, or outlined; a spinner where its icon is while its step runs.
  Widget _hireButton(String key, String label, IconData icon,
      {required VoidCallback? onPressed, bool outlined = false, bool busy = false}) {
    final Widget mark = busy
        ? SizedBox(
            width: 15.r,
            height: 15.r,
            child: CircularProgressIndicator(strokeWidth: 2, color: outlined ? AppTheme.accent : Colors.white),
          )
        : Icon(icon, size: 17.r);
    final OutlinedBorder shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r));
    final Text text =
        Text(label, style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: outlined ? null : Colors.white));
    return SizedBox(
      height: 42.h,
      child: outlined
          ? OutlinedButton.icon(
              key: ValueKey<String>(key),
              style: OutlinedButton.styleFrom(
                  foregroundColor: AppTheme.accent, side: BorderSide(color: AppTheme.accent), shape: shape),
              onPressed: onPressed,
              icon: mark,
              label: text,
            )
          : ElevatedButton.icon(
              key: ValueKey<String>(key),
              style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.accent, foregroundColor: Colors.white, elevation: 0, shape: shape),
              onPressed: onPressed,
              icon: mark,
              label: text,
            ),
    );
  }

  /// Where the hire's close stands on the page last read (A-a): a contractor who can no longer answer first — nothing can be
  /// asked of them, a close waiting included — then a close waiting, and whose; nothing while no page was read, or the page says
  /// the hire is over (the project is read again then: [_readHirePage]).
  HireCloseStands get _closeStands {
    final ProjectMilestones? page = _hirePage;
    if (page == null || page.hire != ProjectHire.hired) return HireCloseStands.none;
    if (page.otherGone) return HireCloseStands.gone;
    final OpenAsk? closing = page.closing;
    if (closing == null) return HireCloseStands.none;
    return closing.mine ? HireCloseStands.mine : HireCloseStands.theirs;
  }

  /// The project's own state, read again where the page's copy is known to lag (O-5).
  Future<void> _refreshProject() async {
    if (await _usersCubit.refreshMyProjectState(widget.askedService) && mounted) setState(() {});
  }

  /// A-a: where the hire's close stands, for the card, on the section's read and every read again (a push heard, the page shown
  /// again). The chat it is asked in comes first: the page's copy names it once the customer's own read of the project has (D10's
  /// [AskedService.hireChatId]), and D10 is asked here once when it does not yet. Then that chat's page. Only on the customer's own
  /// page while the work is under way; a read that fails keeps what the card last drew, and its buttons read again before they act.
  Future<void> _readHirePage() async {
    if (!widget.drawsHire || !_isOwner || !widget.askedService.isInProgress) return;
    if (widget.askedService.hireChatId.isEmpty && !_hireChatAsked) {
      _hireChatAsked = true;
      final bool moved = await _usersCubit.refreshMyProjectState(widget.askedService);
      if (!mounted) return;
      if (moved) {
        setState(() {});
        widget.onLifecycleChanged?.call();
        if (!widget.askedService.isInProgress) return;
      }
    }
    final String chat = widget.askedService.hireChatId;
    if (chat.isEmpty) return;
    final ProjectMilestones page;
    try {
      page = await _plans.page(chat);
    } catch (e) {
      debugPrint('applications_section: the hire\'s page could not be read: $e');
      return;
    }
    if (!mounted) return;
    setState(() => _hirePage = page);
    // The hire ended elsewhere (closed in the chat, cancelled on another phone): the project as it now stands.
    if (page.hire != ProjectHire.hired) await _refreshProject();
  }

  void _say(String line) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(line)));

  /// The hire's page could not be read for a step. The hire's own chat answers 404 only once a block has closed it (the page is
  /// the hire's two people's, and the chat is the pair's about this project): said as a block is, which names neither side.
  static String _hireReadFailure(Object error) =>
      error is ApiException && error.status == 404 ? apiMessage(const ApiException(403, 'blocked')) : milestoneFailureText(error);

  /// The chat could not be opened because the contractor's account is not there any more: J2 by account answers 404 naming no
  /// field for exactly that (`conversation_other`); a project it does not hold names `requestId`.
  static bool _contractorLeft(Object error) =>
      error is ApiException && error.status == 404 && error.code == 'not_found' && error.extra['field'] == null;

  /// A close step the server refused: its sentence, then the hire's page read again (the close may have moved since the card was
  /// drawn: answered, taken back, the contractor gone), and the project too once the hire is over (`not_live`).
  Future<void> _closeRefused(Object error, String chat) async {
    _say(milestoneFailureText(error));
    if (error is ApiException && error.reason == 'not_live') await _refreshProject();
    if (!mounted) return;
    try {
      final ProjectMilestones page = await _plans.page(chat);
      if (mounted) setState(() => _hirePage = page);
    } catch (e) {
      debugPrint('applications_section: the hire\'s page could not be read again: $e');
    }
  }

  /// State 1's «تم إنجاز المشروع» (A-a): the close is asked of the contractor, as the chat's «إغلاق المشروع» asks it; the project
  /// is never finished alone while they can answer. The chat it is asked in: the hire's (D10's), else the pair's project chat
  /// opened now — one per pair and project (0436), so a deliberate tap may create it, and the close's card is written into it at
  /// once. The hire's page is read first: a close may wait already (the card then shows it, and says whose), or the contractor
  /// may have left (state 4: finished alone after its own warning); and C1's warning names a milestone not done as it stands now.
  Future<void> _askCloseFromCard(ServiceApplication approved) async {
    if (_hireBusy) return;
    setState(() => _closing = true);
    bool alone = false;
    try {
      alone = await _askCloseSteps(approved);
    } finally {
      if (mounted) setState(() => _closing = false);
    }
    if (alone && mounted) await _finishAlone(approved);
  }

  /// [_askCloseFromCard]'s steps; true when the contractor can no longer answer, so the project is finished alone instead.
  Future<bool> _askCloseSteps(ServiceApplication approved) async {
    String chat = widget.askedService.hireChatId;
    if (chat.isEmpty) {
      final ChatCubit chats = BlocProvider.of<ChatCubit>(context);
      final ChatOpened opened;
      try {
        opened = await chats.open(
          myPhone: userPhone ?? '',
          myName: _usersCubit.currentUserModel?.name ?? 'عميل',
          other: _chatParty(approved),
          projectSummary: _projectLabel,
          requestId: widget.askedService.apiId,
        );
      } catch (error) {
        if (!mounted) return false;
        if (_contractorLeft(error)) return true;
        _say(ChatCubit.openFailure(error));
        return false;
      }
      chat = opened.chatId;
      widget.askedService.hireChatId = chat;
    }
    final ProjectMilestones page;
    try {
      page = await _plans.page(chat);
    } catch (error) {
      if (mounted) _say(_hireReadFailure(error));
      return false;
    }
    if (!mounted) return false;
    setState(() => _hirePage = page);
    if (page.hire != ProjectHire.hired) {
      await _refreshProject();
      return false;
    }
    if (page.otherGone) return true;
    final OpenAsk? waiting = page.closing;
    if (waiting != null) {
      _say(closeWaitsLine(waiting, otherName: approved.contractorName));
      return false;
    }
    if (!await confirmCloseAsk(context, page: page, otherName: approved.contractorName, agreedPrice: _agreedPriceOf(approved)) ||
        !mounted) {
      return false;
    }
    try {
      final ProjectMilestones asked = await _plans.askClose(chat);
      if (!mounted) return false;
      setState(() => _hirePage = asked);
      showDoneToast(closeSentLine(approved.contractorName), context);
    } catch (error) {
      if (mounted) await _closeRefused(error, chat);
    }
    return false;
  }

  /// State 2's «سحب الطلب»: my close, taken back (the contractor is told, 0481).
  Future<void> _withdrawCloseFromCard(OpenAsk closing) async {
    final String chat = widget.askedService.hireChatId;
    if (_hireBusy || chat.isEmpty) return;
    setState(() => _closing = true);
    try {
      final ProjectMilestones page = await _plans.withdraw(closing.id);
      if (!mounted) return;
      setState(() => _hirePage = page);
      showDoneToast('تم سحب طلب الإغلاق', context);
    } catch (error) {
      if (mounted) await _closeRefused(error, chat);
    } finally {
      if (mounted) setState(() => _closing = false);
    }
  }

  /// E8: the hire's agreed price, as the close confirmations weigh the milestones against it. The hire writes the approved offer's
  /// price as the engagement's `agreed_price` (0544's trigger), and the chat's `agreedPrice` is that column; an offer of 0 is one
  /// with no price («يحتاج معاينة»), which the chat sends as null.
  static num? _agreedPriceOf(ServiceApplication approved) => approved.price > 0 ? approved.price : null;

  /// State 3's «تأكيد الإغلاق»: the contractor's close, accepted. The page is read first (C-a, as the chat's «قبول» reads it), so
  /// the milestone not done that the warning names is the one not done now, and the answer names the version of the close it saw
  /// (0487). Accepted, the project is completed (0487 did request_complete's writes and told the contractor), and the review is
  /// offered as a completion here offers it.
  Future<void> _acceptCloseFromCard(ServiceApplication approved) async {
    final String chat = widget.askedService.hireChatId;
    if (_hireBusy || chat.isEmpty) return;
    setState(() => _closing = true);
    bool closed = false;
    try {
      final ProjectMilestones page;
      try {
        page = await _plans.page(chat);
      } catch (error) {
        if (mounted) _say(_hireReadFailure(error));
        return;
      }
      if (!mounted) return;
      setState(() => _hirePage = page);
      if (page.hire != ProjectHire.hired) {
        await _refreshProject();
        return;
      }
      final OpenAsk? closing = page.closing;
      // Taken back, or the contractor gone, since the card was drawn: it now shows what stands.
      if (closing == null || closing.mine || page.otherGone) return;
      if (!await confirmCloseAnswer(context, page: page, agreedPrice: _agreedPriceOf(approved)) || !mounted) return;
      try {
        final ProjectMilestones done = await _plans.answer(closing.id, accept: true, revision: closing.revision);
        if (!mounted) return;
        setState(() => _hirePage = done);
        closed = done.hire == ProjectHire.done;
        if (!closed) await _refreshProject();
      } catch (error) {
        if (mounted) await _closeRefused(error, chat);
      }
    } finally {
      if (mounted) setState(() => _closing = false);
    }
    if (!closed || !mounted) return;
    _usersCubit.projectClosedHere(widget.askedService);
    setState(() {});
    widget.onLifecycleChanged?.call();
    if (_canReview(approved)) await _askReviewStanding(approved);
    await _openReviewComposer(approved);
  }

  /// State 4 (A-a, Q2's (a)): the contractor's account is not live any more, so nothing can be asked of them, and «تم إنجاز
  /// المشروع» finishes the project alone (D6) after its own warning, as it did before A-a. A refusal is said by its reason, and the
  /// project is read again.
  Future<void> _finishAlone(ServiceApplication approved) async {
    if (_hireBusy) return;

    final bool? confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => Directionality(
        textDirection: TextDirection.rtl,
        child: AlertDialog(
          title: Text('إنجاز المشروع',
              style: MyStyles.textsmall
                  .copyWith(color: MyStyles.c2, fontWeight: FontWeight.bold)),
          content: Text(
            kFinishAloneWarning,
            style: MyStyles.textsmall.copyWith(color: Colors.black87),
          ),
          actions: <Widget>[
            TextButton(
                onPressed: () => Navigator.of(ctx).pop(false),
                child: const Text('ليس بعد')),
            TextButton(
                onPressed: () => Navigator.of(ctx).pop(true),
                child: const Text('نعم، اكتمل')),
          ],
        ),
      ),
    );
    if (confirmed != true || !mounted) return;

    setState(() => _completing = true);
    final bool ok = await _usersCubit.completeAskedServiceFromCubit(
      askedService: widget.askedService,
      approved: approved,
    );
    if (!mounted) return;
    setState(() => _completing = false);

    if (!ok) {
      // The server says WHICH refusal (H4h-3): a plan still unpaid, a schedule
      // the contractor has not accepted — each its own sentence. And 0491's,
      // close_by_both: the contractor can answer again (a suspension lifted
      // since the card read the page), so the close request is the door.
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(writeFailureText(_usersCubit.lastRequestFailure, otherwise: 'تعذر تأكيد الإنجاز، حاول مرة أخرى'))),
      );
      // The page's copy may be the stale one: the server completes a project
      // itself when its last stage is paid (O-5). And so may the card's: where
      // the hire's close stands is read again, so it draws what the server said.
      await _refreshProject();
      if (mounted) await _readHirePage();
      return;
    }

    setState(() {});
    widget.onLifecycleChanged?.call();
    // The one moment a rating is most likely to actually get written: the
    // customer has just said, themselves, that the job is done. The store says
    // first whether one may be (rev, H6-1).
    if (_canReview(approved)) await _askReviewStanding(approved);
    await _openReviewComposer(approved);
  }

  /// «إلغاء المشروع» (0390): asked in two steps ([confirmCancelProject]); then the cancel's door,
  /// which ends the hire and tells the contractor. Once it lands the project is «ملغي», the card offers neither
  /// exit, and the store is asked again: the hire has ended, so the review may now be open (0389).
  /// A refusal says which, and the project is read again, as a refused completion's is: the page's
  /// copy may be the stale one (a cancel or a completion made elsewhere).
  Future<void> _confirmCancel() async {
    final ServiceApplication? approved = _approvedApplication;
    if (approved == null || _hireBusy) return;
    final bool confirmed = await confirmCancelProject(context, contractorName: approved.contractorName);
    if (!confirmed || !mounted) return;

    setState(() => _cancelling = true);
    final bool ok = await _usersCubit.cancelAskedServiceFromCubit(widget.askedService);
    if (!mounted) return;
    setState(() => _cancelling = false);

    if (!ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(writeFailureText(_usersCubit.lastRequestFailure, otherwise: kCancelProjectFailed))),
      );
      await _refreshProject();
      return;
    }

    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text(kCancelProjectDone)));
    setState(() {});
    widget.onLifecycleChanged?.call();
    if (_canReview(approved)) await _askReviewStanding(approved);
  }

  /// Asks the review store where the owner stands on reviewing [approved]'s
  /// contractor for this project. A store that cannot be asked offers nothing:
  /// the card then says only where the project stands, which is true either way
  /// — and the failure is logged, so a review hidden by it leaves a trace (rev,
  /// H6-1 G).
  Future<void> _askReviewStanding(ServiceApplication approved) async {
    ReviewStanding standing;
    try {
      standing = await _usersCubit.reviewStandingOn(widget.askedService, approved);
    } catch (e) {
      debugPrint('applications_section: the review store could not be asked: $e');
      standing = ReviewStanding.none;
    }
    if (!mounted) return;
    setState(() => _review = standing);
  }

  /// Whether the composer is offered: the store can address the contractor,
  /// nothing is written, and the store says one may be.
  bool _mayReview(ServiceApplication approved) =>
      _canReview(approved) && !(_review?.written ?? false) && (_review?.mayWrite ?? false);

  /// The same composer as the profile page's, through the review store
  /// (`ProjectReviews`): by the contractor's account and the project (F1).
  /// The profile page files through the same door by its own seam
  /// (`ContractorReviews`): the same `ReviewsApi` — so both pages file one
  /// review per job.
  Future<void> _openReviewComposer(ServiceApplication approved) async {
    final UserModel? me = _usersCubit.currentUserModel;
    if (me == null || !_mayReview(approved) || !mounted) return;

    final RatingBoxOutcome outcome = RatingBoxOutcome();
    await showModalBottomSheet<RateModel>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true, // a tall box at the largest text stops below the status bar (the rating walk, 16 Nov)
      backgroundColor: Colors.transparent,
      builder: (_) => ReviewComposerSheet(
        contractorName: approved.contractorName,
        raterPhone: me.phone,
        raterName: me.name,
        raterImageUrl: me.imageUrl,
        projectDate: widget.askedService.date,
        projectSummary: _projectLabel,
        // Sent from the box, which keeps everything written until the store takes it (the ratings audit, 16 Nov 2026).
        // Through the review store (H6): by account and project.
        onSend: (RateModel r) => outcome.send(() => _usersCubit.reviewQuote(widget.askedService, approved, r)),
      ),
    );
    // What the send did, however the box closed: a box swiped away while its send was out still ends in its answer.
    await outcome.settled;
    if (!mounted) return;
    if (outcome.already) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content: Text('سبق أن قيّمت هذا المقاول على هذا المشروع')),
      );
      // The store says what that review is now: shown (thank them), or taken
      // down (neither) — never "recorded" on the refusal's word alone.
      await _askReviewStanding(approved);
      return;
    }
    final String? refused = outcome.refused;
    if (refused != null) {
      // The API's refusal by name (H6): no hire with this contractor on this project.
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(refused)));
      return;
    }
    if (!outcome.taken) return;

    setState(() => _review = const ReviewStanding(written: true, mayWrite: false));
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('شكرًا على تقييمك')),
    );
  }

  // --------------------------------------------------------------------- build

  /// The door [ApplicationsSection.quoteBar] carries now: exactly where [_contractorView] would draw the apply button.
  QuoteBarDoor? _barDoor() {
    if (isGuestUser || _loading || _error != null || _isOwner || !_isContractor) return null;
    final ServiceApplication? mine = _mine;
    return (
      mine: mine,
      // The first send alone: a quote filed is changed from its path («سعر جديد», «تحديث التفاصيل»), never sent again.
      apply: mine == null && myQuoteLockLine(mine, widget.askedService) == null ? _openApplySheet : null,
      // «سحب العرض», where the page offers it ([withdrawHere]): whenever the quote is still PENDING, whatever the project
      // says (closed, finished, cancelled, taken down, a block between the two: plan §13.1 item 12, CO44; the server's
      // withdrawal takes the quote's own lock and asks nothing of the project, 0307); none while one is under way.
      withdraw: widget.withdrawHere && !_withdrawing && (mine?.canWithdraw ?? false) ? _withdrawMine : null,
    );
  }

  /// Told after the frame, since a page's bar is not this build's to change during it; only a change is told.
  void _publishBar() {
    final ValueNotifier<QuoteBarDoor?>? bar = widget.quoteBar;
    if (bar == null) return;
    final QuoteBarDoor? door = _barDoor();
    final QuoteBarDoor? was = bar.value;
    if (was == door) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) bar.value = _barDoor();
    });
  }

  @override
  Widget build(BuildContext context) {
    _publishBar();
    if (_loading && !widget.drawsMyQuote && !_isOwner) return const SizedBox.shrink();
    // The hire alone (the project page): most projects have none, so no card-shaped skeleton comes and goes.
    if (_loading && _isOwner && !widget.drawsOffers) return const SizedBox.shrink();
    if (_loading) {
      // Shaped like the card that replaces it, rather than a spinner in the
      // middle of nowhere: the page stops changing height when the offers
      // land, so the reader does not lose their place.
      return Padding(
        padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
        child: ShimmerScope(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              SkeletonBox(width: double.infinity, height: 96.h, radius: 16.r),
              SizedBox(height: 10.h),
              SkeletonBox(width: double.infinity, height: 46.h, radius: 14.r),
            ],
          ),
        ),
      );
    }

    if (_error != null) {
      return Padding(
        padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
        child: Container(
          padding: EdgeInsets.all(14.r),
          decoration: BoxDecoration(
            color: Colors.red.shade50,
            borderRadius: BorderRadius.circular(16.r),
            border: Border.all(color: Colors.red.shade200),
          ),
          child: Row(
            children: <Widget>[
              Icon(Icons.error_outline,
                  size: 19.r, color: Colors.red.shade700),
              SizedBox(width: 10.w),
              Expanded(
                child: Text(
                  _error!,
                  style: TextStyle(fontSize: 12.5.r, color: Colors.red[800]),
                ),
              ),
              SizedBox(width: 8.w),
              TextButton(
                onPressed: () {
                  setState(() => _loading = true);
                  _load();
                },
                style: TextButton.styleFrom(
                  foregroundColor: Colors.red.shade800,
                  padding: EdgeInsets.symmetric(horizontal: 10.w),
                  minimumSize: Size(0, 32.h),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
                child: Text('إعادة المحاولة',
                    style: TextStyle(
                        fontSize: 12.r, fontWeight: FontWeight.bold)),
              ),
            ],
          ),
        ),
      );
    }

    if (_isOwner) return _ownerView();
    if (_isContractor) return _contractorView();
    return const SizedBox.shrink();
  }


  /// The contractor's own visit card on his page, or null where no visit is arranged any more (the offer is no longer actionable, or
  /// its visits are over). Its propose door is the page's ([SiteVisitCard.proposeAbove]).
  SiteVisitCard? _contractorVisitCard() => _mine!.isActionableAt(DateTime.now()) && !_visitsOver(_mine!)
      ? SiteVisitCard(
          application: _mine!,
          myPhone: userPhone ?? '',
          shutLine: visitArrangeLock(_mine!, widget.askedService),
          busy: _visitBusyFor == _mine!.quoteKey,
          proposeAbove: true,
          onPropose: (DateTime at) => _proposeVisit(_mine!, at),
          onRespond: (bool accepted) => _respondToVisit(_mine!, accepted),
        )
      : null;

  Widget _contractorView() {
    if (!widget.drawsMyQuote) return const SizedBox.shrink();
    final applied = _mine != null;
    // An approved offer is LOCKED, and so is every offer sent: the edit button is gone (23 Nov 2026), a change goes through
    // the offer's path. Changing an accepted deal is a conversation in the chat the acceptance opened, not a form — so its
    // door is that chat (J2 by hire), where the chat can address the customer at all.
    final bool hired = applied && _mine!.isApproved;
    final SiteVisitCard? visitCard = applied ? _contractorVisitCard() : null;
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 12.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // «فتح المحادثة» first: the second card of «عرضي على هذا المشروع», right under the project's (the owner, 17 Nov
          // 2026, first-hand: «open the conversation card in that page should be in the top», then «second card»).
          if (hired && BlocProvider.of<ChatCubit>(context).canOpen(_customerParty)) ...<Widget>[
            SizedBox(
              height: 48.h,
              child: ElevatedButton.icon(
                key: const ValueKey<String>('hiredChatDoor'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: MyStyles.c2,
                  foregroundColor: Colors.white,
                  elevation: 0,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14.r),
                  ),
                ),
                onPressed: _openCustomerChat,
                icon: Icon(Icons.chat_bubble_outline, size: 17.r),
                label: Text(
                  'فتح المحادثة',
                  style: MyStyles.textsmall.copyWith(
                      fontSize: 14.r, fontWeight: FontWeight.bold),
                ),
              ),
            ),
            SizedBox(height: 12.h),
          ],
          // Design C (the owner, 16 Nov 2026: «C», of seven rendered): the offer's path, then the offer as sent, its
          // stages and the message ([QuoteJourney]). Every action is the one this card had, drawn in the step it
          // answers: the customer's price and the site visit. «سحب العرض» is in the
          // page's bottom bar ([QuoteBarDoor.withdraw]).
          if (applied)
            FadeSlideIn(
              child: QuoteJourney(
                application: _mine!,
                project: widget.askedService,
                myPhone: userPhone ?? '',
                viewerImageUrl: _usersCubit.currentUserModel?.imageUrl ?? '',
                // The customer's price waits on the contractor: the three answers, in the step that waits.
                answers: _mine!.awaitingRoundFrom == RoundBy.contractor && _mine!.canAnswer && offerActionsLock(_mine!, widget.askedService) == null
                    ? _priceAnswers(_mine!)
                    : null,
                // «سعر جديد» from the start (plan §6.4; 0489: «… and so on till one agrees»): whenever the contractor may move
                // (S1, S2, a refusal) and nothing waits on their answer, at the top of the path beside «موعد جديد» (the owner, 8 Dec 2026:
                // «new price too should be beside new date the button»).
                newPrice: _mine!.canCounterAs(RoundBy.contractor) &&
                        !(_mine!.awaitingRoundFrom == RoundBy.contractor && _mine!.canAnswer) &&
                        offerActionsLock(_mine!, widget.askedService) == null
                    ? Align(
                        alignment: AlignmentDirectional.centerStart,
                        child: OutlinedButton.icon(
                          key: const ValueKey<String>('priceNewAfterDecline'),
                          onPressed: _roundBusyFor == _mine!.quoteKey ? null : () => _openCounterSheet(_mine!),
                          icon: Icon(Icons.swap_horiz, size: 16.r),
                          label: Text(kNewPriceTitle, style: TextStyle(fontSize: 12.r)),
                        ),
                      )
                    : null,
                // «موعد جديد» (B4b): the customer's proposal that waits on the contractor, with its answers in its step, and the door to a
                // proposal of his own at the top of the path, beside «اقترح موعد معاينة» (the owner, 8 Dec 2026).
                scheduleAnswers: _scheduleAnswers(_mine!),
                scheduleNew: _scheduleNew(_mine!),
                // The other half of the same arrangement the customer sees on their copy of this offer; its door that proposes a
                // visit is drawn at the top of the path card (the owner, 7 Dec 2026), the visit's state and answers in its step.
                visit: visitCard,
                visitPropose: switch (visitCard) {
                  final SiteVisitCard card when card.proposeLabel != null => SiteVisitProposeButton(card: card),
                  _ => null,
                },
                // «حدد السعر», where the price or the period is still owed (a site visit first), and its lock line where the
                // project is closed, taken down or blocked.
                onSetPrice: _setPriceDoor(_mine!),
                // «تحديث التفاصيل» for a pending offer in any talk state, and the agreed offer's one re-split where its amounts do not
                // add up; both shut with the lock line where the project is closed, taken down or blocked.
                onUpdateDetails: _detailsDoor(_mine!),
                onResplit: _resplitDoor(_mine!),
                lockLine: offerActionsLock(_mine!, widget.askedService),
                // A customer's counter that waits on an offer sent without a price holds that price: the answers, not «حدد السعر».
                holdLine: setPriceHoldLine(_mine!),
                // The offer took all the «تحديث التفاصيل» it takes (0513: twenty rows): the line, in the button's place.
                detailsLine: offerMayChange(_mine!, widget.askedService) && offerDetailsFull(_mine!) ? kDetailsFullLine : null,
              ),
            ),
          // Under the offer, unless it was accepted (its door is above it, and the plan and the review under it keep
          // their own margins), in order of precedence:
          //
          //  * A quote closed for good — another picked over it (0485), refused, or withdrawn (0510) — whatever the project
          //    says.
          //  * A request off the market (closed, being built, or finished)
          //    takes no new offers and no edits, and says so instead of
          //    drawing a button whose write the cubit now refuses.
          //  * Otherwise: apply, when nothing was sent.
          // A hired offer a moderator's cancel ended is closed for good too: its lock line (W5) is drawn under it, where an ordinary hire has none.
          if (!hired || _mine!.modCancelled) ...<Widget>[
            SizedBox(height: 12.h),
            if (myQuoteLockLine(_mine, widget.askedService) case final String lock)
              Container(
                padding: EdgeInsets.all(12.r),
                decoration: BoxDecoration(
                  color: Colors.grey.shade100,
                  borderRadius: BorderRadius.circular(14.r),
                  border: Border.all(color: Colors.black12),
                ),
                child: Row(
                  children: <Widget>[
                    Icon(Icons.lock_outline,
                        size: 16.r, color: Colors.grey.shade600),
                    SizedBox(width: 8.w),
                    Expanded(
                      child: Text(
                        lock,
                        key: const ValueKey<String>('myQuoteLock'),
                        textAlign: TextAlign.right,
                        style: TextStyle(
                            fontSize: 12.r, color: Colors.grey.shade700),
                      ),
                    ),
                  ],
                ),
              )
            // The page draws this button in its bottom bar (design F), so it is not drawn twice; a quote filed has none.
            else if (widget.quoteBar == null && !applied)
              SizedBox(
                height: 48.h,
                child: ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.accent,
                    foregroundColor: Colors.white,
                    elevation: 0,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14.r),
                    ),
                  ),
                  onPressed: _openApplySheet,
                  icon: Icon(Icons.send, size: 17.r),
                  label: Text(
                    'تقديم عرض سعر',
                    style: TextStyle(
                      fontSize: 14.r,
                      fontWeight: FontWeight.bold,
                      color: Colors.white,
                    ),
                  ),
                ),
              ),
          ],
          // No payment plan's door: the project's milestones replace it, agreed in its chat (the owner, 18 Nov 2026); the old
          // plan's rows and doors stay where they are.
          _partyReviewCard(),
        ],
      ),
    );
  }

  /// [ApplicationsSection.hiredOnly]: the band, then the hired offer's card. Its «مراسلة» is the band's button, so the card does
  /// not draw it twice. Nobody hired (un-hired since the page was opened, or read before the hire landed): said so.
  Widget _hiredView() {
    final ServiceApplication? hired = _approvedApplication;
    if (hired == null) {
      return Padding(
        padding: EdgeInsets.fromLTRB(16.w, 28.h, 16.w, 12.h),
        child: Text(
          kNoAcceptedOffer,
          key: const ValueKey<String>('noAcceptedOffer'),
          textAlign: TextAlign.center,
          style: MyStyles.textsmall.copyWith(color: Colors.black54),
        ),
      );
    }
    final AskedService project = widget.askedService;
    final String hint = project.isCancelled
        ? kAcceptedOfferCancelledHint
        : project.isCompleted
            ? kAcceptedOfferDoneHint
            : kAcceptedOfferHint;
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          AcceptedOfferBand(
            state: offerStandingWord(hired, project) ?? OfferFilter.accepted.label,
            hint: hint,
            cancelled: project.isCancelled,
            onMessage: _opensChat(hired) ? () => _message(hired) : null,
          ),
          SizedBox(height: 12.h),
          KeyedSubtree(
            key: ValueKey<String>('offerCard-${hired.quoteKey}'),
            child: _applicationTile(hired, QuoteSummary.empty, messageInBand: true),
          ),
        ],
      ),
    );
  }

  Widget _ownerView() {
    if (widget.hiredOnly) return _hiredView();
    // The hire, where this host draws it ([ApplicationsSection.drawsHire]); the hire alone with nobody hired is nothing.
    final ServiceApplication? hired = widget.drawsHire ? _approvedApplication : null;
    if (!widget.drawsOffers && hired == null) return const SizedBox.shrink();
    // One page of more is not the project: its cheapest is the page's. The order and the marks are drawn only on the
    // whole list (D11-PAGE, rev11's FR16); `empty` ranks nothing, so the order button and the marks hide themselves, and
    // the order is the server's, newest first. So is it where nothing could be ranked ([QuoteSummary.canSort]).
    final bool whole = _wholeList;
    final QuoteSummary summary = whole ? QuoteSummary.of(_applications) : QuoteSummary.empty;
    final bool sorts = summary.canSort;
    final List<ServiceApplication> ordered = sortApplications(_applications, sorts ? _sort : QuoteSort.newest);
    // The project's own count while pages are left (applicationsCount: every quote row, as D11
    // lists them; the site's count), the list's once it is whole.
    final int count = whole
        ? _applications.length
        : math.max(widget.askedService.applicationsCount, _applications.length);

    final bool offers = widget.drawsOffers;
    // Opened from a conversation's «عرض المقاول»: that contractor's offer comes into view once, when the offers first draw it.
    if (!_focusShown && offers && ordered.any(_focuses)) {
      _focusShown = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final BuildContext? card = _focusedOffer.currentContext;
        if (card != null && card.mounted) {
          Scrollable.ensureVisible(card, duration: const Duration(milliseconds: 350), curve: Curves.easeOutCubic, alignment: 0.05);
        }
      });
    }
    // ONE clock above the whole list of offers: every card's dates read from it, so N offers are one timer and one redraw a minute,
    // not N (review A, F6). The offers' pages come back to this page and read again as before; the clock reads nothing.
    return MinuteClockScope(
      child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        // Design C's top (the owner, 17 Nov 2026: «on the top the sorkting and add the best rated»): the count and the
        // one «ترتيب» button, across the page under its bar. No project card above it («remove the card on top that
        // shows the project details becuase the user already knows»). With no offer yet there is nothing to count or
        // order, and «لا توجد عروض بعد» says so.
        if (offers && _applications.isNotEmpty)
          OffersTopBand(
            count: count,
            sort: sorts ? OffersSortButton(sort: _sort, onChanged: (QuoteSort value) => setState(() => _sort = value)) : null,
          ),
        Padding(
          // None over the hire alone: its card keeps its own gap.
          padding: EdgeInsets.fromLTRB(16.w, offers ? 12.h : 0, 16.w, 12.h),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (!offers)
                const SizedBox.shrink()
              else if (_applications.isEmpty)
                Padding(
                  padding: EdgeInsets.symmetric(vertical: 18.h),
                  child: Column(
                    children: [
                      Text('لا توجد عروض بعد',
                          textAlign: TextAlign.center,
                          style:
                              MyStyles.textsmall.copyWith(color: Colors.black54)),
                      SizedBox(height: 6.h),
                      // The one place a customer is actually stuck: their project
                      // is live and silent. Waiting is not the only option — they
                      // can go and ask somebody. Points at the directory rather
                      // than leaving them to work that out.
                      Text(
                        widget.askedService.services.isEmpty
                            ? 'أضف تخصصات لطلبك ليصل للمقاولين المناسبين، أو تصفح '
                                'المقاولين وادعُ من يناسبك للتقديم.'
                            : 'تصفح المقاولين في تخصصك وادعُ من يناسبك لتقديم عرض.',
                        textAlign: TextAlign.center,
                        style: MyStyles.textsmall
                            .copyWith(color: Colors.black45, fontSize: 11.r),
                      ),
                    ],
                  ),
                )
              else ...<Widget>[
                // One card after another, no line down their side («remove the lines to the right», the same ask).
                for (final ServiceApplication application in ordered)
                  KeyedSubtree(
                    key: ValueKey<String>('offerCard-${application.quoteKey}'),
                    child: _focuses(application)
                        ? KeyedSubtree(key: _focusedOffer, child: _applicationTile(application, summary, focused: true))
                        : _applicationTile(application, summary),
                  ),
                // The site's «عروض أقدم»: D11's next page, appended (D11-PAGE).
                if (!whole)
                  ListEndFooter(
                    loading: _olderLoading || _rereads > 0,
                    completed: false,
                    error: _olderFailed ? 'تعذر تحميل المزيد من العروض' : null,
                    onRetry: _loadOlder,
                    onLoadMore: _loadOlder,
                    loadMoreLabel: 'عروض أقدم',
                  ),
              ],
              // Appears the moment somebody is hired — the point at which there are
              // two parties with something to agree on.
              // No payment plan's door under it: the project's milestones replace the plan, agreed in its chat (the owner,
              // 18 Nov 2026); the old plan's rows and doors stay where they are.
              if (hired != null) _completionCard(hired),
            ],
          ),
        ),
      ],
    ));
  }

  /// «معاينة» at an offer's end: the day and the time, then the proposal, as the visit card's own button asks them.
  Future<void> _pickVisit(ServiceApplication application) async {
    final DateTime? at = await pickSiteVisit(context, initial: application.visitDateTime);
    if (at == null || !mounted) return;
    await _proposeVisit(application, at);
  }

  /// One offer as design C draws it (the owner, 17 Nov 2026, first-hand: «do C»): who — the avatar, the name, their
  /// stars, how the offer stands and the report menu; the price in a tinted strip with «قبول» beside it while it can be
  /// accepted; its marks and terms; the budget's verdict; the contractor's words; a site visit while one is in play; the
  /// haggling; and a row of icons that ends it — «الملف», «مراسلة», «سعر مقابل», «معاينة», «رفض» — each only where it
  /// can be done («مراسلة» on the accepted offer alone, the owner, 8 Dec 2026).
  ///
  /// [messageInBand]: «العرض المقبول» draws the offer's «مراسلة» above the card, as «مراسلة المقاول», so its row has none.
  /// [focused]: the offer a conversation's «عرض المقاول» opened the page on ([ApplicationsSection.focusContractorId]), drawn
  /// with the accent's edge.
  Widget _applicationTile(
    ServiceApplication application,
    QuoteSummary summary, {
    bool messageInBand = false,
    bool focused = false,
  }) {
    final bool actionable = application.isActionableAt(DateTime.now());
    // A withdrawn or lapsed offer keeps its profile — the customer may still want the contractor — but loses «قبول»:
    // there is nothing left to accept at that price. Once somebody is hired «قبول» goes from every offer: one hire per
    // project.
    // A contractor the customer has blocked (the device's own list: [BlockedUsers]): the offer waits for one decision only, «رفض»;
    // no counter, no answer and no hire (the server: `blocked`). A block the other way is not on the wire: the 409 says it.
    final bool pairBlocked = _isOwner && _contractorBlockedByMe(application);
    // A project that is closed (by hand, S13) refuses the hire and every round (`project_open`, `not_open`): none of their doors is drawn,
    // one line says why, and «رفض» stays (the decide door asks «open» of a hire alone, 0510).
    final bool projectOpen = widget.askedService.isOpen;
    final bool canAccept = _approvedApplication == null && actionable && !pairBlocked && projectOpen;
    // Only on offers still worth arranging a visit for. A withdrawn or rejected offer is a record, and asking somebody
    // to a site over one is a wasted morning for both of them. A visit in play — proposed, confirmed, or declined and
    // waiting for another time — is said on the card with its own answers; with none yet, «معاينة» proposes the first.
    final bool visits = actionable && !_visitsOver(application);
    final bool visitInPlay = visits && application.visitStatus != SiteVisitStatus.none;
    // 0521 (offrw B7, case 9.1): a visit is proposed or confirmed only where the server takes one (an open project's pending offer, the hired offer of a project under way, no block).
    // «معاينة» is not drawn where it is shut; a visit in play there keeps its card, with the line and its decline.
    final String? visitShut = visits ? visitArrangeLock(application, widget.askedService, pairBlocked: pairBlocked) : null;
    final bool visitBusy = _visitBusyFor == application.quoteKey;
    final bool rejecting = _rejectingFor != null && _rejectingFor!.isSameQuoteAs(application);
    final String key = application.quoteKey;

    final List<Widget> doors = <Widget>[
      OfferFooterCell(
        key: ValueKey<String>('offerProfile-$key'),
        icon: Icons.person_outline,
        label: 'الملف',
        hint: kOfferHintProfile,
        onTap: () => _openContractorProfile(application),
      ),
      // The hired offer's chat, and no other offer's (the owner, 8 Dec 2026: «this should only work if the user accepts the
      // offer»; it was on every card since design C). Only where the chat can address the contractor ([_opensChat]). The app's rule
      // alone: the server opens the thread for any pair, as the owner decided the same day («2-no» to a server refusal).
      if (application.isApproved && _opensChat(application) && !messageInBand)
        OfferFooterCell(
          key: ValueKey<String>('offerMessage-$key'),
          icon: Icons.chat_bubble_outline,
          label: 'مراسلة',
          hint: kOfferHintMessage,
          onTap: () => _message(application),
        ),
      // A price of the customer's own, while nobody's price waits: before any, or after a refusal. A contractor's price that
      // waits on the customer is answered on the card instead, with «سعر آخر» among its three answers (0489).
      if (_isOwner && !pairBlocked && projectOpen && application.canCounterAs(RoundBy.customer) && application.awaitingRoundFrom == null)
        OfferFooterCell(
          key: ValueKey<String>('offerCounter-$key'),
          icon: Icons.swap_horiz,
          label: 'سعر مقابل',
          hint: kOfferHintCounter,
          onTap: _roundBusyFor == key ? null : () => _openCounterSheet(application),
        ),
      // «موعد جديد» alone, among the card's buttons (the owner, 8 Dec 2026, first-hand: «in the user offers card on the button there are a
      // lot of buttons add move this one to it too»); it was in the offer's path. A proposal of the contractor's that waits on the customer
      // keeps its three answers in the path, «موعد جديد» among them, as a price that waits does.
      if (_isOwner && _scheduleNewOpen(application))
        OfferFooterCell(
          key: const ValueKey<String>('scheduleNew'),
          icon: Icons.date_range_outlined,
          label: kScheduleNewTitle,
          hint: kOfferHintSchedule,
          onTap: _roundBusyFor == key ? null : () => _openScheduleProposal(application),
        ),
      if (visits && !visitInPlay && visitShut == null)
        OfferFooterCell(
          key: ValueKey<String>('offerVisit-$key'),
          icon: Icons.calendar_month_outlined,
          label: 'معاينة',
          hint: kOfferHintVisit,
          busy: visitBusy,
          onTap: visitBusy ? null : () => _pickVisit(application),
        ),
    ];
    // The decision, «قبول» and «رفض», on the last row of the buttons, together ([OfferFooterGrid]).
    final List<Widget> decide = <Widget>[
      // «قبول», the one decision the card is for, in the row with the card's other buttons (the owner, 7 Dec 2026, first-hand: «the accept
      // button on the user side in the offer card should be below in the last row with the other buttons»; design C had it beside the
      // price). Filled, so it still reads as the decision. A button that commits someone to a number they have withdrawn is worse than one
      // that is not there. The offer being hired keeps its handler, which drops a second tap ([_hire]); the other offers' are off while it runs.
      if (canAccept)
        OfferFooterCell(
          key: ValueKey<String>('offerAccept-$key'),
          icon: Icons.check,
          label: 'قبول',
          hint: kOfferHintAccept,
          filled: true,
          busy: _hiringKey == key,
          onTap: _hiring && _hiringKey != key ? null : () => _hire(application),
        ),
      // «رفض» while there is something to decide: nobody hired, this offer still undecided — a lapsed one too, which can no longer
      // be accepted but can be answered (main2's parity sweep, rule 7) — and over a closed project too (S13: refusing creates nothing).
      if (_canReject(application))
        OfferFooterCell(
          key: ValueKey<String>('offerReject-$key'),
          icon: Icons.highlight_off,
          label: 'رفض',
          hint: kOfferHintRefuse,
          danger: true,
          busy: rejecting,
          onTap: _rejectingFor == null ? () => _reject(application) : null,
        ),
    ];

    return Container(
      margin: EdgeInsets.only(bottom: 12.h),
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16.r),
        border: Border.all(
          color: focused
              ? AppTheme.accent
              : application.isApproved
                  ? MyStyles.c2
                  : const Color(0xFFE3E6E3),
          width: focused
              ? 2
              : application.isApproved
                  ? 1.4
                  : 1,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: EdgeInsets.fromLTRB(14.w, 14.h, 14.w, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    RemoteAvatar(
                      url: application.contractorImageUrl,
                      radius: 22.r,
                      backgroundColor: MyStyles.c1,
                      // The contractor's picture, as on his own «حسابي» and his page: it drew the customer's (item 13, 22 Nov).
                      fallbackAsset: kContractorPictureAsset,
                    ),
                    SizedBox(width: 10.w),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          // An isolate (U+2068…U+2069), as the path's writer names are (B6): a Latin name that ends in a full stop, «Al Waha … Est.»,
                          // read in this right-to-left row drew «.Al Waha … Est» with the stop at the wrong end (B6 re-check B).
                          // The direction of the name's own first letter (the B6b review's N-2): in this right-to-left row a Latin name too long for the line was
                          // cut with its ellipsis at the LEFT, beside «Al», so the start looked cut when the end was; laid out left to right its stop and its
                          // ellipsis are at its end. An Arabic name is as it was.
                          Text(isolated(application.contractorName),
                              textDirection: stepMessageDirection(application.contractorName, fallback: TextDirection.rtl),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: MyStyles.textsmall.copyWith(
                                  color: Colors.black87, fontWeight: FontWeight.bold)),
                          SizedBox(height: 3.h),
                          // Their stars as their card draws them (0456's overall, «جديد» with none).
                          OfferStars(
                            key: ValueKey<String>('offerStars-$key'),
                            rating: application.contractorRating,
                            count: application.contractorRatingCount,
                          ),
                        ],
                      ),
                    ),
                    // At most the row's other half, wrapping past it: «مقبول - جارٍ» and «لم يُختر» are longer than the «مقبول»
                    // it replaced, and a large text on a small phone must not push the row off the card.
                    if (offerStandingWord(application, widget.askedService) case final String word)
                      Flexible(
                        child: Container(
                          key: ValueKey<String>('offerStanding-$key'),
                          padding:
                              EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
                          decoration: BoxDecoration(
                            color: MyStyles.c1,
                            borderRadius: BorderRadius.circular(10.r),
                          ),
                          child: Text(word,
                              textAlign: TextAlign.center, style: TextStyle(fontSize: 10.r, color: MyStyles.c2)),
                        ),
                      ),
                    // Hides itself on your own content, so a contractor viewing
                    // their own offer elsewhere never sees it. Not drawn at all for a
                    // quote with nobody to file against (H5-1b-3): the report goes
                    // against the contractor's account (O1, M2), and this gate — not
                    // only the widget's own guard — is what keeps that door shut
                    // (rev, H5-1c).
                    if (_reportable(application))
                      ModerationMenu(
                        authorPhone: application.contractorPhone,
                        authorId: application.contractorId,
                        authorName: application.contractorName,
                        kind: ReportedContentKind.offer,
                        // The quote itself where the API names it, else the phone,
                        // which `ReportsApi` never sends to O1.
                        contentId: application.apiId.isNotEmpty ? application.apiId : application.contractorPhone,
                        contentSummary: application.message,
                        onBlocked: _load,
                      ),
                  ],
                ),
                SizedBox(height: 12.h),
                QuoteLine(
                  application: application,
                  summary: summary,
                  // The tinted strip of design C, with nothing at its end: «قبول» is in the row of buttons that ends the card (the owner,
                  // 7 Dec 2026).
                  priceEnd: const SizedBox.shrink(),
                ),
                // Owner-only: a contractor seeing this on a rival's offer would be
                // reading the customer's negotiating position.
                if (askedServiceHasBudget) ...[
                  SizedBox(height: 8.h),
                  Align(
                    alignment: Alignment.centerRight,
                    child: BudgetVerdict(
                      askedService: widget.askedService,
                      application: application,
                    ),
                  ),
                ],
                SizedBox(height: 8.h),
                Text(application.message,
                    style: MyStyles.textsmall
                        .copyWith(color: Colors.black87, fontSize: 12.r)),
                if (pairBlocked && application.isPending) ...<Widget>[
                  SizedBox(height: 8.h),
                  OfferLockLine(kOfferBlockedLine, key: ValueKey<String>('offerBlocked-$key')),
                ] else if (_isOwner && !projectOpen && application.isPending && _approvedApplication == null) ...<Widget>[
                  SizedBox(height: 8.h),
                  OfferLockLine(kCustomerOfferClosedLine, key: ValueKey<String>('offerProjectClosed-$key')),
                ],
                // «مسار العرض» (the owner, 23 Nov 2026: «make it like the contractor side»): the offer, the price talk, the
                // visit in play with its card in its step, and what became of the offer — refused or withdrawn included.
                NegotiationThread(
                  application: application,
                  viewerIsCustomer: _isOwner,
                  myPhone: userPhone ?? '',
                  customerName: widget.askedService.posterFirstName,
                  viewerImageUrl: _usersCubit.currentUserModel?.imageUrl ?? '',
                  projectClosed: !widget.askedService.isOpen,
                  pairBlocked: pairBlocked,
                  // The card's own rule for a visit (B7 review B, MEDIUM-3): the hired offer of a project under way is NOT shut, a pending offer of a closed one is.
                  visitShut: visitArrangeLock(application, widget.askedService, pairBlocked: pairBlocked) != null,
                  // The contractor's price waits on the customer: the three answers, on this offer's card (0489).
                  answers: _isOwner && !pairBlocked && projectOpen && application.awaitingRoundFrom == RoundBy.customer && application.canAnswer
                      ? _priceAnswers(application)
                      : null,
                  // «موعد جديد» (B4b): the contractor's proposal that waits on the customer with its answers, and the customer's own door.
                  scheduleAnswers: _isOwner ? _scheduleAnswers(application) : null,
                  visit: visitInPlay
                      ? SiteVisitCard(
                          application: application,
                          myPhone: userPhone ?? '',
                          shutLine: visitShut,
                          busy: visitBusy,
                          onPropose: (DateTime at) => _proposeVisit(application, at),
                          onRespond: (bool accepted) => _respondToVisit(application, accepted),
                        )
                      : null,
                ),
              ],
            ),
          ),
          // The buttons that end the card, inside it as the rest of it is (the owner, 8 Dec 2026, first-hand: «the buttons looks very bad make
          // them more compact and two buttons of eeach row and all of the offer card should be look like one card»): after a thin line, as the
          // path is, two to a row, a hint under each word.
          Padding(
            key: ValueKey<String>('offerFooter-$key'),
            padding: EdgeInsets.fromLTRB(14.w, 12.h, 14.w, 14.h),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                const Divider(height: 1, thickness: 1, color: Color(0xFFECEFEC)),
                SizedBox(height: 12.h),
                OfferFooterGrid(doors: doors, decide: decide),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// The customer has blocked this offer's contractor, as this device knows it ([BlockedUsers], by the account's id; an offer the
  /// API names no account for cannot be matched).
  bool _contractorBlockedByMe(ServiceApplication application) =>
      application.contractorId.isNotEmpty && BlockedUsers.instance.contains(application.contractorId);

  /// «رفض» while there is an offer to decide: nobody hired, this offer pending. NOT gated on the project being open: refusing creates
  /// nothing, and the door allows it on a closed project (0510, `application_decide`: only a hire asks «open»; S13).
  bool _canReject(ServiceApplication application) =>
      _approvedApplication == null && application.isPending && application.apiId.isNotEmpty;
}

/// The hire's confirmation, its first sentence: whose offer, at what price, and the chat it opens. Where that chat opens and the
/// offer has milestones, they join it too (the offer plan, §4's accept-dialog row): the hire writes them into it as the card
/// «مراحل المشروع من العرض المقبول» (0503), so the customer agrees to that knowingly as well.
String hireConfirmLine(ServiceApplication application, {required bool opensChat}) {
  final String stages = opensChat && application.proposedStages.isNotEmpty ? '، وتُضاف مراحله إلى المحادثة' : '';
  final String who = isolatedPersonName(application.contractorName);
  return application.hasPrice
      ? 'سيتم قبول عرض $who '
          'بمبلغ ${priceLabelOf(application.price)}${opensChat ? '، وفتح محادثة بينكما' : ''}$stages.'
      : 'سيتم قبول عرض $who${opensChat ? ' وفتح محادثة بينكما' : ''}$stages.';
}

/// The hire's confirmation, its second sentence, where the offer's start has passed: the hire moves its period and every
/// milestone forward together, to start on the hire's day (0503's `offer_shift_days`: the hire's day in Riyadh minus the
/// offer's start, when above zero; an offer with no period moves nothing). The owner, 22 Nov 2026, first-hand: «1-yes do it»,
/// to saying so before the customer agrees. '' where nothing moves: no period, or a start on [today] or after it.
String hireMovesDatesLine(ServiceApplication application, {required String today}) =>
    application.hasPeriod && quoteDate(application.startsOn).isBefore(quoteDate(today))
        ? 'موعد البدء في هذا العرض قد مضى، لذا ستُنقل مواعيده كلها لتبدأ من اليوم.'
        : '';

/// Asked before a hire while the customer's own price waits on the contractor: the hire is at the contractor's price.
String hireOverOwnPriceLine(num mine, num theirs) => '${hireOverOwnPriceNote(mine, theirs)} متابعة؟';

/// Asked before a hire while the customer's own schedule proposal waits on the contractor (H2): the hire is at the offer's current schedule.
String hireOverOwnScheduleLine(ServiceApplication application, {required String today}) =>
    '${hireOverOwnScheduleNote(application.latestSchedule!, application, today: today)} متابعة؟';

/// Asked before a hire at a price the customer refused (LD-1): the contractor's price stands after a refusal, and «قبول» is at it.
String hireRefusedPriceLine(num price) =>
    'سيتم قبول العرض بالسعر ${priceLabelOf(price)} الذي رفضته. متابعة؟';

/// The three answers to a price that waits on the viewer, either side (0489; the owner, 18 Nov 2026): «قبول السعر X ريال»
/// full width, first, then «رفض السعر» and «سعر آخر» side by side where each label fits its half at the text size the phone
/// is set to, and stacked full width where either does not. The acceptance's label wraps rather than run past the screen.
/// (The two answers before them, side by side always, ran 33px past a 360-wide phone at the largest text size: rev22's
/// TURN O-1.)
class CounterAnswers extends StatelessWidget {
  const CounterAnswers({
    super.key,
    required this.acceptLabel,
    required this.busy,
    required this.onAccept,
    required this.onDecline,
    this.onCounter,
  });

  static const String declineLabel = kDeclinePriceLabel;
  static const String counterLabel = 'سعر آخر';

  final String acceptLabel;
  final bool busy;
  final VoidCallback onAccept;
  final VoidCallback onDecline;

  /// «سعر آخر»; null where no counter may be filed any more (nineteen rounds: the twentieth is an answer only), and the button
  /// is not drawn.
  final VoidCallback? onCounter;

  @override
  Widget build(BuildContext context) {
    final TextScaler scaler = MediaQuery.textScalerOf(context);
    // What a button draws its label in: the theme's labelLarge under the label's own style.
    final TextStyle base = Theme.of(context).textTheme.labelLarge ?? const TextStyle();
    final TextStyle style = TextStyle(fontSize: 12.r);
    double widthOf(String text) {
      final TextPainter painter = TextPainter(
        text: TextSpan(text: text, style: base.merge(style)),
        textDirection: TextDirection.rtl,
        textScaler: scaler,
        maxLines: 1,
      )..layout();
      final double width = painter.width;
      painter.dispose();
      return width;
    }

    // Material's own padding, 24 a side, taken whole although it narrows as the text grows.
    const double padding = 48;
    final double gap = 8.w;
    final Widget accept = ElevatedButton(
      key: const ValueKey<String>('priceAccept'),
      style: ElevatedButton.styleFrom(
        backgroundColor: MyStyles.c2,
        foregroundColor: Colors.white,
        disabledBackgroundColor: MyStyles.c2.withValues(alpha: .6),
        minimumSize: Size(0, 40.h),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
      ),
      onPressed: busy ? null : onAccept,
      child: busy
          ? SizedBox(width: 18.r, height: 18.r, child: const CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
          : Text(acceptLabel, textAlign: TextAlign.center, style: style.copyWith(fontWeight: FontWeight.bold)),
    );
    final Widget decline = OutlinedButton(
      key: const ValueKey<String>('priceDecline'),
      style: OutlinedButton.styleFrom(foregroundColor: const Color(0xFFB3261E)),
      onPressed: busy ? null : onDecline,
      child: Text(declineLabel, textAlign: TextAlign.center, style: style),
    );
    final Widget? counter = onCounter == null
        ? null
        : OutlinedButton(
            key: const ValueKey<String>('priceCounter'),
            onPressed: busy ? null : onCounter,
            child: Text(counterLabel, textAlign: TextAlign.center, style: style),
          );
    return LayoutBuilder(
      builder: (BuildContext context, BoxConstraints constraints) {
        final double half = (constraints.maxWidth - gap) / 2;
        final bool fits = widthOf(declineLabel) + padding <= half && widthOf(counterLabel) + padding <= half;
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            accept,
            SizedBox(height: 8.h),
            if (counter == null)
              decline
            else if (fits)
              Row(
                children: <Widget>[
                  Expanded(child: decline),
                  SizedBox(width: gap),
                  Expanded(child: counter),
                ],
              )
            else ...<Widget>[
              decline,
              SizedBox(height: 8.h),
              counter,
            ],
          ],
        );
      },
    );
  }
}
