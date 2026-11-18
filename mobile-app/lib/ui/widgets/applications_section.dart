// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../data/api/api_messages.dart';
import '../../data/api/chat_store.dart' show ChatOpened, ChatParty;
import '../../data/api/customer_quotes.dart' show QuotesOnPage;
import '../../data/api/page.dart' show PageCursor;
import '../../data/api/project_reviews.dart';
import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/asked_service_model.dart';
import '../../data/models/company_model.dart';
import '../../data/models/my_offer.dart';
import '../../data/models/quote_comparison.dart';
import '../../data/models/rate__model.dart';
import '../../data/models/service_application_model.dart';
import '../../data/text_cut.dart';
import '../../logic/chat_cubit/chat_cubit.dart';
import '../../logic/favourites/bid_defaults.dart';
import '../../data/api/saved_remote.dart' show isApiId;
import '../../logic/users_cubit/user_cubit.dart';
import '../../logic/users_cubit/users_states.dart';
import '../../main.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../../styles/my_style.dart';
import '../pages/chat_room_page.dart';
import 'home/profile_section.dart';
import 'quotes/negotiation_thread.dart';
import '../pages/each_worker_page.dart';
import 'home/animations.dart';
import 'home/home_dialogs.dart' show showConfirmDialog;
import 'home/remote_image.dart';
import 'list_footer.dart';
import 'project_plan/plan_widgets.dart';
import 'quotes/quote_form.dart';
import 'reviews/review_widgets.dart';
import '../../data/models/content_report_model.dart';
import 'moderation/moderation_menu.dart';
import 'quotes/accepted_offer_band.dart';
import 'quotes/offer_card_parts.dart';
import 'quotes/quote_journey.dart';
import 'quotes/quote_widgets.dart';
import 'quotes/site_visit_card.dart';
import 'request/budget_chip.dart';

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

/// The first step's warning, naming the hired contractor («المقاول» for a quote that names nobody).
String cancelProjectWarning(String contractorName) {
  final String who = contractorName.trim().isEmpty ? 'المقاول' : contractorName.trim();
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

/// The profile a quote from the API opens (H5-1b-3): a card by the contractor's ACCOUNT — the
/// quote carries no phone — which the profile page resolves itself (C2), as it does a card from the
/// API's directory. A quote with a phone opens by it instead, the whole document read first.
UserModel contractorCardOf(ServiceApplication application) => UserModel.fromJson(<String, dynamic>{
      'apiId': application.contractorId,
      'name': application.contractorName,
      'imageUrl': application.contractorImageUrl,
    });

/// A one-line label for a project's chats: its details on one line, at most 80 characters and an
/// ellipsis, never half an emoji ([cutText]).
@visibleForTesting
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
/// The quote door a page draws in its bar fixed at the screen's bottom (the project page, design F: the owner, 16 Nov
/// 2026, first-hand: «F»): whether the contractor has quoted already («تعديل عرضك») or not («تقديم عرض سعر»), and
/// what the button opens.
///
/// Then (the owner, 16 Nov 2026, first-hand: «remove this cards and instead [of] the button edit your offer you add display
/// your offer that opened the contractor offer and the edit button is there»): the door carries the contractor's own
/// quote ([mine], null before one is filed), so the project page's bar says how it stands and opens «عرضي على هذا
/// المشروع»; and [apply], the quote form, null where none may be filed or edited (the project off the market, or the
/// quote hired and so locked).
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
/// be modified»; the server refuses its re-filing, `not_picked`, 0485). One refused on its own keeps «يمكنك تعديل عرضك…» while
/// the project is open.
const String kNotPickedClosedLine = 'شكرًا لك على عرضك، أُغلق هذا العرض ولا يمكن تعديله';

/// The lock under such a quote, where an open project's quote would draw «تعديل عرضك».
const String kNotPickedLockLine = 'أُغلق هذا العرض بعد اختيار العميل عرضًا آخر، ولا يمكن تعديله أو إرساله من جديد';

({IconData icon, String label, Color colour}) myQuoteStatus(ServiceApplication mine) {
  if (mine.isApproved) return (icon: Icons.check_circle, label: 'تم قبول عرضك', colour: const Color(0xFF2E7D32));
  if (mine.isWithdrawn) return (icon: Icons.undo, label: 'سحبت هذا العرض', colour: Colors.blueGrey.shade600);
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
  if (application.isApproved) {
    if (project.isCancelled) return OfferFilter.cancelled.label;
    if (project.isCompleted) return OfferFilter.done.label;
    if (project.isInProgress) return OfferFilter.accepted.label;
    return 'مقبول';
  }
  if (application.notPicked) return OfferFilter.notPicked.label;
  if (application.isRejected) return OfferFilter.notAccepted.label;
  if (application.isWithdrawn) return 'سحب المقاول عرضه';
  return null;
}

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
  }) : super(key: key);

  /// «العروض على هذا المشروع» opened from a conversation's «عرض المقاول» (the chat's offer row; the owner, 17 Nov 2026,
  /// first-hand: «… should navigate to the contractor offer card»): the offer of this contractor (by account) is scrolled into
  /// view once the offers land, and drawn with the accent's edge. '' for none.
  final String focusContractorId;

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

  /// Owned by this State, not by the sheet. Disposing it as soon as
  /// `showModalBottomSheet` returned killed it while the sheet was still
  /// animating out, and the TextField still depending on it asserted
  /// `_dependents.isEmpty`.
  final TextEditingController _messageController = TextEditingController();
  final TextEditingController _priceController = TextEditingController();
  final TextEditingController _durationController = TextEditingController();

  /// The materials answer currently selected in the apply sheet. Lives on the
  /// State for the same reason the controllers do: the sheet is rebuilt by a
  /// `StatefulBuilder` and must not own anything that has to survive it.
  QuoteMaterials _materials = QuoteMaterials.unspecified;

  /// «تفصيل التكلفة» — optional, and held here rather than in the sheet for the
  /// same reason every other field is: the sheet is presentational and is
  /// rebuilt by a `StatefulBuilder` on every keystroke.
  final TextEditingController _labourController = TextEditingController();
  final TextEditingController _materialsCostController = TextEditingController();
  final TextEditingController _equipmentController = TextEditingController();
  final TextEditingController _otherCostController = TextEditingController();
  QuoteVat _vat = QuoteVat.unspecified;
  List<ProposedStage> _stages = <ProposedStage>[];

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
      widget.focusContractorId.isNotEmpty && application.contractorId == widget.focusContractorId;

  /// Whether the completion write is in flight, so the button cannot be
  /// double-tapped into two notifications.
  bool _completing = false;

  /// «إلغاء المشروع» under way: both of the card's exits wait for it.
  bool _cancelling = false;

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

  Future<void> _load() async {
    if (isGuestUser) {
      setState(() => _loading = false);
      return;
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
        if (!mounted || generation != _readGeneration) return;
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
      } else if (_isContractor) {
        final mine = await _usersCubit.loadMyApplication(widget.askedService);
        if (!mounted) return;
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
    } catch (_) {
      if (!mounted) return;
      // Surfaced, never silent — a failed load must not look like "no one applied".
      setState(() {
        _loading = false;
        _error = 'تعذر تحميل الطلبات، حاول مرة أخرى';
      });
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
      if (!mounted || generation != _readGeneration) return;
      setState(() {
        final List<ServiceApplication> list = List<ServiceApplication>.of(_applications);
        _keepEachOnce(list, page.items);
        _applications = list;
        _next = page.next;
        _approvedOnServer = page.approved ?? _approvedOnServer;
        _olderLoading = false;
      });
    } catch (_) {
      if (!mounted || generation != _readGeneration) return;
      setState(() {
        _olderLoading = false;
        _olderFailed = true;
      });
    }
  }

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
            'سيظهر للعميل أنك سحبت عرضك، ولن يعود ضمن العروض المتاحة له. '
            'يمكنك تقديم عرض جديد لاحقًا ما دام الطلب مفتوحًا.',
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
    try {
      await _usersCubit.withdrawOfferFromCubit(MyOffer(
        application: mine,
        customerPhone: '',
        serviceDate: mine.date,
        projectApiId: widget.askedService.apiId,
      ));
    } on StateError catch (e) {
      if (!mounted) return;
      setState(() => _withdrawing = false);
      showAlertToast(e.message, context);
      return;
    } catch (_) {
      if (!mounted) return;
      setState(() => _withdrawing = false);
      showAlertToast('تعذر سحب العرض، حاول مرة أخرى', context);
      return;
    }
    if (!mounted) return;
    setState(() => _withdrawing = false);
    showDoneToast('تم سحب عرضك', context);
    await _load();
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
    _messageController.dispose();
    _priceController.dispose();
    _durationController.dispose();
    _labourController.dispose();
    _materialsCostController.dispose();
    _equipmentController.dispose();
    _otherCostController.dispose();
    super.dispose();
  }

  /// The contractor answering the customer's number.
  ///
  /// Accepting re-files their own offer at the standing price and attaches an
  /// `accepted` round; it does not touch `status`, so the customer still has to
  /// approve — which is the whole safety argument for doing negotiation this
  /// way rather than as a fourth status value.
  Future<void> _settleRound(RoundKind kind) async {
    final ServiceApplication? mine = _mine;
    if (mine == null) return;
    setState(() => _roundBusyFor = mine.quoteKey);

    final QuoteRound? filed = await _usersCubit.fileQuoteRound(
      askedService: widget.askedService,
      application: mine,
      kind: kind,
      price: kind == RoundKind.accepted ? mine.standingPrice : 0,
    );
    if (!mounted) return;
    setState(() => _roundBusyFor = null);
    if (filed == null) {
      // The API's refusal by name when it gave one (H5-1d): the negotiation is full, there is no
      // counter to accept, the quote is no longer undecided.
      showAlertToast(_usersCubit.lastQuoteFailure ?? 'تعذر إرسال ردك، حاول مرة أخرى', context);
      return;
    }
    await _load();
  }

  /// Either side putting a number back to the other.
  ///
  /// Used by the customer from a rival's offer card and by the contractor from
  /// their own — the cubit reads which side is filing from the session, so this
  /// sheet does not need to know and must not assume.
  ///
  /// A counter is a round, never a status change — which kept the
  /// never-self-approve clause in `firestore.rules` untouched, and leaves
  /// «قبلت العرض» meaning the one thing it has always meant.
  Future<void> _openCounterSheet(ServiceApplication application) async {
    // The sheet owns its three fields and disposes them itself, once its route
    // is gone. Disposed here, as soon as the sheet's future returned, they were
    // torn down while the route was still animating out with its fields
    // attached, and every send ended on a red screen
    // ('_dependents.isEmpty') (rev22, API-ONLY O-2).
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (BuildContext sheetContext) => _CounterSheet(
        usersCubit: _usersCubit,
        askedService: widget.askedService,
        application: application,
      ),
    );
    if (!mounted) return;
    // Re-read so the thread shows the round that was just filed. One document
    // read, on an explicit action, rather than a listener on every offer.
    setState(() => _roundBusyFor = null);
    await _load();
  }

  Future<void> _openApplySheet() async {
    // Re-editing an offer opens on what was sent, not on a blank form: a
    // contractor nudging their price down by 5% should not have to retype the
    // whole thing, and a cleared field would look like a withdrawn quote.
    // A new offer opens on the contractor's standing answers; an edit opens on
    // what was actually sent, which must never be overwritten by a default.
    final BidDefaults defaults = BidDefaults.instance;
    _messageController.text = _mine?.message ?? defaults.message;
    _priceController.text =
        (_mine != null && _mine!.hasPrice) ? _mine!.price.round().toString() : '';
    _durationController.text =
        (_mine != null && _mine!.hasDuration) ? _mine!.durationDays.toString() : '';
    _materials = _mine?.materials ?? defaults.materials;
    String money(num v) => v > 0 ? v.round().toString() : '';
    _labourController.text = money(_mine?.costLabour ?? 0);
    _materialsCostController.text = money(_mine?.costMaterials ?? 0);
    _equipmentController.text = money(_mine?.costEquipment ?? 0);
    _otherCostController.text = money(_mine?.costOther ?? 0);
    // No tax is asked or shown (the owner, 18 Nov 2026). An edit sends back what the offer already
    // holds, so a value stored before is kept as it was; a new offer says nothing.
    _vat = _mine?.vat ?? QuoteVat.unspecified;
    _stages = <ProposedStage>[...?_mine?.proposedStages];

    bool sending = false;
    bool sent = false;
    bool submitted = false;
    String? formError;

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
      builder: (sheetContext) => StatefulBuilder(
        builder: (sheetContext, setSheetState) => Padding(
          padding: EdgeInsets.only(
              bottom: MediaQuery.of(sheetContext).viewInsets.bottom),
          child: QuoteFormSheet(
            isEditing: _mine != null,
            messageController: _messageController,
            priceController: _priceController,
            durationController: _durationController,
            materials: _materials,
            onMaterialsChanged: (QuoteMaterials value) =>
                setSheetState(() => _materials = value),
            labourController: _labourController,
            materialsCostController: _materialsCostController,
            equipmentController: _equipmentController,
            otherCostController: _otherCostController,
            stages: _stages,
            onStagesChanged: (List<ProposedStage> next) =>
                setSheetState(() => _stages = next),
            error: formError,
            sending: sending,
            sent: sent,
            // Whatever "عروضي" has already paged in. Absent until they have
            // opened that screen, which is the honest cost: zero.
            history: BidHistory.of(_usersCubit.myOffers),
            onSubmit: () async {
              final String text = _messageController.text.trim();
              if (text.length < 10) {
                setSheetState(() => formError = 'اكتب رسالة أوضح للعميل');
                return;
              }

              // An empty price is a legitimate answer — "after a site visit".
              // A price that was typed and is nonsense is not, and must not be
              // silently rounded to zero, which would file the offer as the
              // cheapest one on the project.
              //
              // A staged bid costs what its milestones add up to (the owner, 15 Nov 2026: «the total
              // price is calculated automatically as the sum»): that sum is what is sent, never the
              // field, so an offer opened for an edit with an older price cannot file two totals.
              // Each milestone is checked first, so a stage typed past the bounds is named rather
              // than reported as a total out of range.
              final String? stageError = stageProblem(_stages);
              if (stageError != null) {
                setSheetState(() => formError = stageError);
                return;
              }
              final String rawPrice = _priceController.text.trim();
              final num price = _stages.isNotEmpty
                  ? stagesTotal(_stages)
                  : (rawPrice.isEmpty ? 0 : (num.tryParse(rawPrice) ?? -1));
              if (price < 0 || price > kMaxQuotePrice) {
                setSheetState(() => formError = _stages.isNotEmpty
                    ? 'مجموع أسعار المراحل أكبر من الحد المسموح'
                    : 'اكتب سعرًا صحيحًا بالأرقام');
                return;
              }

              // A staged bid takes what its milestones add up to, as its price is what they cost
              // (the owner, 15 Nov 2026: the days «have to be summed»): the sum is filed, not the field.
              final String rawDuration = _durationController.text.trim();
              final int duration = _stages.isNotEmpty
                  ? stagesDays(_stages)
                  : (rawDuration.isEmpty ? 0 : (int.tryParse(rawDuration) ?? -1));
              if (duration < 0 || duration > kMaxQuoteDurationDays) {
                setSheetState(() => formError = _stages.isNotEmpty
                    ? 'مجموع أيام المراحل أكبر من الحد المسموح'
                    : 'اكتب مدة صحيحة بالأيام');
                return;
              }

              // Each line parsed the same way the price is: blank is a
              // legitimate answer, nonsense is not and must not round to zero.
              num? line(TextEditingController c) {
                final String raw = c.text.trim();
                if (raw.isEmpty) return 0;
                final num? parsed = num.tryParse(raw);
                if (parsed == null || parsed < 0 || parsed > kMaxQuotePrice) {
                  return null;
                }
                return parsed;
              }

              final num? labour = line(_labourController);
              final num? materialsCost = line(_materialsCostController);
              final num? equipment = line(_equipmentController);
              final num? other = line(_otherCostController);
              if (labour == null ||
                  materialsCost == null ||
                  equipment == null ||
                  other == null) {
                setSheetState(
                    () => formError = 'اكتب بنود التكلفة بالأرقام');
                return;
              }

              // Lines that do not add up to the price are asked about once, not refused
              // (breakdownDisagrees): the red line alone went unread on the walk, 9 Nov.
              final num parts = labour + materialsCost + equipment + other;
              if (breakdownDisagrees(parts, price)) {
                final bool send = await showConfirmDialog(
                  sheetContext,
                  title: kBreakdownMismatchTitle,
                  message: breakdownMismatchText(parts, price),
                  confirmText: kBreakdownSendAnyway,
                  cancelText: kBreakdownEdit,
                  confirmColor: MyStyles.c2,
                );
                if (!send || !sheetContext.mounted) return;
              }

              setSheetState(() {
                sending = true;
                formError = null;
              });
              try {
                await _usersCubit.applyToAskedServiceFromCubit(
                  askedService: widget.askedService,
                  message: text,
                  price: price,
                  durationDays: duration,
                  materials: _materials,
                  costLabour: labour,
                  costMaterials: materialsCost,
                  costEquipment: equipment,
                  costOther: other,
                  vat: _vat,
                  proposedStages: _stages,
                );
                submitted = true;
                if (!sheetContext.mounted) return;
                // The circle turns into a ✓ with «تم إرسال عرضك», held long enough to be read, and
                // then the sheet closes (the owner, 15 Nov 2026). A sheet swiped away in that moment
                // is already gone, and the toast below still says the offer went.
                setSheetState(() => sent = true);
                await Future<void>.delayed(kQuoteSentHold);
                if (!sheetContext.mounted) return;
                Navigator.of(sheetContext).pop();
              } on StateError catch (e) {
                // The cubit's refusals are already user-facing Arabic — "this
                // request no longer takes offers" must not be dressed up as a
                // retryable network failure.
                setSheetState(() {
                  sending = false;
                  formError = e.message;
                });
              } catch (_) {
                setSheetState(() {
                  sending = false;
                  formError = 'تعذر إرسال عرضك، حاول مرة أخرى';
                });
              }
            },
          ),
        ),
      ),
    );

    if (!mounted) return;
    // Success feedback only after the sheet closed on a completed write.
    // `submitted`, not `_mine != null`: a contractor with an existing offer
    // who opened the edit sheet and swiped it away un-sent still has a
    // non-null `_mine`, and was told "تم إرسال عرضك للعميل" about an edit
    // that never left the device.
    await _load();
    if (!mounted) return;
    if (submitted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تم إرسال عرضك للعميل')),
      );
    }
  }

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

    setState(() => _visitBusyFor = application.quoteKey);
    try {
      await _usersCubit.setSiteVisitFromCubit(
        askedService: widget.askedService,
        application: application,
        status: status,
        visitAt: visitAt,
        actorName: me.name,
        whenLabel: whenLabel,
      );
    } on StateError catch (e) {
      // The API's refusal by name (H5-1d) — the moment not ahead, nothing proposed to answer, one's
      // own proposal, a quote no longer live — said as it is, and the quote read again.
      if (!mounted) return;
      setState(() => _visitBusyFor = null);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
      await _load();
      return;
    } catch (_) {
      if (!mounted) return;
      setState(() => _visitBusyFor = null);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تعذر حفظ موعد المعاينة، حاول مرة أخرى')),
      );
      return;
    }

    if (!mounted) return;
    setState(() => _visitBusyFor = null);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(done)),
    );
  }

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
            'سيتم رفض عرض ${application.contractorName} وإبلاغه بذلك، ويبقى مشروعك مفتوحًا لبقية العروض. هل تريد المتابعة؟',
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
    bool done = false;
    String said;
    try {
      await _usersCubit.rejectApplicationFromCubit(askedService: widget.askedService, application: application);
      done = true;
      said = 'تم رفض العرض';
    } on StateError catch (e) {
      // The API's refusal by name — the offer withdrawn meanwhile, someone hired, the project
      // closed — and the list read again, since what it refused has changed.
      said = e.message;
    } catch (_) {
      said = 'تعذر رفض العرض';
    }
    if (!mounted) return;
    setState(() => _rejectingFor = null);
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(said)));
    if (!done) await _load();
  }

  Future<void> _approve(ServiceApplication application) async {
    // Belt and braces behind the button logic: one hire per project. A second
    // approval would mean two hire records, two review entitlements and two
    // contractors each holding a "تم قبول عرضك" push for the same job.
    if (_approvedApplication != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('سبق أن قبلت عرضًا على هذا الطلب')),
      );
      return;
    }

    // The quotes on pages not drawn may be pending too, and the server declines every one with the
    // hire (D16), so with pages left the sentence is said (D11-PAGE).
    final bool rivals = !_wholeList ||
        _applications.any((ServiceApplication other) => !other.isSameQuoteAs(application) && other.isPending);
    // A thread is opened after the decision wherever the chat can address the contractor: the
    // decision's own door opens it (0259) and J2 finds it by account. Where it cannot, the dialog
    // does not promise one.
    final bool opensChat = _opensChat(application);

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => Directionality(
        textDirection: TextDirection.rtl,
        child: AlertDialog(
          title: Text('قبول المقاول', style: MyStyles.textsmall
              .copyWith(color: MyStyles.c2, fontWeight: FontWeight.bold)),
          content: Text(
            // Naming the figure in the confirmation is the point at which the
            // customer is committing to a number, so it is the last place it
            // can still be a surprise — and accepting one offer is also the
            // moment every other offer loses, which the customer should agree
            // to knowingly rather than discover afterwards.
            <String>[
              application.hasPrice
                  ? 'سيتم قبول عرض ${application.contractorName} '
                      'بمبلغ ${formatRiyals(application.price)}${opensChat ? '، وفتح محادثة بينكما' : ''}.'
                  : 'سيتم قبول عرض ${application.contractorName}${opensChat ? ' وفتح محادثة بينكما' : ''}.',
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

    try {
      await _usersCubit.approveApplicationFromCubit(
        askedService: widget.askedService,
        application: application,
        allApplications: _applications,
      );
    } on StateError catch (e) {
      // The API's refusal by name (H5-1b-3) — a hire already made, the quote withdrawn, the project
      // closed — said as it is, and the list read again, since what it refused has changed.
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.message)),
      );
      await _load();
      return;
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تعذر قبول الطلب، حاول مرة أخرى')),
      );
      return;
    }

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

  /// Opens a chat with an applicant **without** accepting their offer.
  ///
  /// Until now the only door to the chat was approval, so a customer with five
  /// quotes who wanted to ask "هل السعر شامل التمديدات؟" had to hire somebody
  /// to ask it. That is the wrong order: the question is what decides the
  /// hiring.
  ///
  /// This does not reopen the cold-calling problem the app deliberately closed.
  /// That rule protects the *customer* from being contacted by everyone who
  /// scrolls past their project — the customer's number is still never shown,
  /// and it is the customer initiating here, on their own project.
  Future<void> _message(ServiceApplication application) async {
    final navigator = Navigator.of(context);
    final chatCubit = BlocProvider.of<ChatCubit>(context);
    final me = _usersCubit.currentUserModel;

    try {
      // The same thread approval would open — the project's own, one per pair
      // and project (0436) — so asking a question first and hiring later land
      // in one conversation rather than two.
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
  Widget _completionCard(ServiceApplication approved) {
    final bool completed = widget.askedService.isCompleted;
    final bool cancelled = widget.askedService.isCancelled;
    final bool ended = completed || cancelled;
    final bool busy = _completing || _cancelling;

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
                    ? 'شكرًا، تم تسجيل تقييمك لـ ${approved.contractorName}.'
                    : _mayReview(approved)
                        ? 'كيف كان أداء ${approved.contractorName}؟ '
                            'تقييمك يساعد غيرك على الاختيار.'
                        : completed
                            ? 'تم تسجيل إنجاز المشروع مع ${approved.contractorName}.'
                            : 'أُلغي المشروع مع ${approved.contractorName}.'
                : 'عندما ينتهي ${approved.contractorName} من العمل، '
                    'أكد الإنجاز هنا ليُضاف إلى أعماله المنجزة.'
                    '${(_review?.written ?? false) ? ' شكرًا، تم تسجيل تقييمك له.' : _mayReview(approved) ? ' ويمكنك تقييمه الآن.' : ''}',
            textAlign: TextAlign.right,
            style: AppTheme.caption.copyWith(height: 1.6),
          ),
          if (!ended) ...<Widget>[
            SizedBox(height: 12.h),
            SizedBox(
              height: 42.h,
              child: ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.accent,
                  foregroundColor: Colors.white,
                  elevation: 0,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12.r),
                  ),
                ),
                onPressed: busy ? null : _confirmComplete,
                icon: _completing
                    ? SizedBox(
                        width: 15.r,
                        height: 15.r,
                        child: const CircularProgressIndicator(
                            strokeWidth: 2, color: Colors.white),
                      )
                    : Icon(Icons.check_circle_outline, size: 17.r),
                label: Text(
                  'تم إنجاز المشروع',
                  style: TextStyle(
                      fontSize: 13.r,
                      fontWeight: FontWeight.bold,
                      color: Colors.white),
                ),
              ),
            ),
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

  /// The project's own state, read again where the page's copy is known to lag (O-5).
  Future<void> _refreshProject() async {
    if (await _usersCubit.refreshMyProjectState(widget.askedService) && mounted) setState(() {});
  }

  Future<void> _confirmComplete() async {
    final ServiceApplication? approved = _approvedApplication;
    if (approved == null || _completing) return;

    final bool? confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => Directionality(
        textDirection: TextDirection.rtl,
        child: AlertDialog(
          title: Text('إنجاز المشروع',
              style: MyStyles.textsmall
                  .copyWith(color: MyStyles.c2, fontWeight: FontWeight.bold)),
          content: Text(
            'هل انتهى ${approved.contractorName} من العمل؟ '
            'سيُسجل المشروع كمنجز ويُضاف إلى أعماله، ولا يمكن التراجع عن ذلك.',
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
      // the contractor has not accepted — each its own sentence.
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(writeFailureText(_usersCubit.lastRequestFailure, otherwise: 'تعذر تأكيد الإنجاز، حاول مرة أخرى'))),
      );
      // The page's copy may be the stale one: the server completes a project
      // itself when its last stage is paid (O-5).
      await _refreshProject();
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
    if (approved == null || _cancelling || _completing) return;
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

  /// The door [ApplicationsSection.quoteBar] carries now: exactly where [_contractorView] would draw the apply or
  /// edit button.
  QuoteBarDoor? _barDoor() {
    if (isGuestUser || _loading || _error != null || _isOwner || !_isContractor) return null;
    final ServiceApplication? mine = _mine;
    final bool open = widget.askedService.isOpen;
    return (
      mine: mine,
      // Never on a quote another was picked over (0485): it is closed for good, even on a project read open.
      apply: open && !(mine?.isApproved ?? false) && !(mine?.notPicked ?? false) ? _openApplySheet : null,
      // «سحب العرض», where the page offers it ([withdrawHere]): a quote still waiting, on a project still open; none
      // while one is under way.
      withdraw: widget.withdrawHere && !_withdrawing && (mine?.canWithdraw ?? false) && open ? _withdrawMine : null,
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


  Widget _contractorView() {
    if (!widget.drawsMyQuote) return const SizedBox.shrink();
    final applied = _mine != null;
    // An approved offer is LOCKED. The edit button used to stay under it after acceptance, and re-filing serialised the
    // offer back to pending — which the hire trigger read as a withdrawal and answered by deleting the customer's hire
    // record and any confirmed site visit. Changing an accepted deal is a conversation in the chat the acceptance opened,
    // not a form — so its door is that chat (J2 by hire), where the chat can address the customer at all.
    final bool hired = applied && _mine!.isApproved;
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
          // answers: the customer's price, the site visit, and an accepted offer's commission. «سحب العرض» is in the
          // page's bottom bar, beside «تعديل عرضك» ([QuoteBarDoor.withdraw]).
          if (applied)
            FadeSlideIn(
              child: QuoteJourney(
                application: _mine!,
                project: widget.askedService,
                myPhone: userPhone ?? '',
                answers: _mine!.awaitingRoundFrom == RoundBy.contractor && _mine!.canCounter
                    ? Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: <Widget>[
                          // Accepting is re-filing their own offer at the customer's number: it does NOT approve
                          // anything, because approval is the customer's alone and the rules say so.
                          CounterAnswers(
                            acceptLabel: 'أوافق على ${_mine!.standingPrice.round()} ريال',
                            busy: _roundBusyFor == _mine!.quoteKey,
                            onDecline: () => _settleRound(RoundKind.declined),
                            onAccept: () => _settleRound(RoundKind.accepted),
                          ),
                          // The customer can propose a number, so the contractor can propose one back.
                          Align(
                            alignment: AlignmentDirectional.centerStart,
                            child: TextButton.icon(
                              onPressed: _roundBusyFor == _mine!.quoteKey ? null : () => _openCounterSheet(_mine!),
                              icon: Icon(Icons.swap_horiz, size: 16.r),
                              label: Text('اقترح سعراً آخر', style: TextStyle(fontSize: 12.r)),
                            ),
                          ),
                        ],
                      )
                    : null,
                // The other half of the same arrangement the customer sees on their copy of this offer.
                visit: _mine!.isActionableAt(DateTime.now()) && !_visitsOver(_mine!)
                    ? SiteVisitCard(
                        application: _mine!,
                        myPhone: userPhone ?? '',
                        busy: _visitBusyFor == _mine!.quoteKey,
                        onPropose: (DateTime at) => _proposeVisit(_mine!, at),
                        onRespond: (bool accepted) => _respondToVisit(_mine!, accepted),
                      )
                    : null,
                // Owed the moment the offer is accepted (المادة الثانية: within ten days), so stated where they
                // learn they won.
                outcome: _mine!.isApproved && _mine!.hasPrice ? CommissionNote(application: _mine!) : null,
              ),
            ),
          // Under the offer, unless it was accepted (its door is above it, and the plan and the review under it keep
          // their own margins), in order of precedence:
          //
          //  * A quote another was picked over (0485) is closed for good, whatever the project says.
          //  * A request off the market (closed, being built, or finished)
          //    takes no new offers and no edits, and says so instead of
          //    drawing a button whose write the cubit now refuses.
          //  * Otherwise: apply, or edit what was sent.
          if (!hired) ...<Widget>[
            SizedBox(height: 12.h),
            if (!widget.askedService.isOpen || (_mine?.notPicked ?? false))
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
                        (_mine?.notPicked ?? false)
                            ? kNotPickedLockLine
                            : widget.askedService.isCompleted
                                ? 'اكتمل هذا المشروع ولم يعد يستقبل عروضًا'
                                : 'لم يعد هذا الطلب يستقبل عروضًا',
                        key: const ValueKey<String>('myQuoteLock'),
                        textAlign: TextAlign.right,
                        style: TextStyle(
                            fontSize: 12.r, color: Colors.grey.shade700),
                      ),
                    ),
                  ],
                ),
              )
            // The page draws this button in its bottom bar (design F), so it is not drawn twice.
            else if (widget.quoteBar == null)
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
                  icon: Icon(applied ? Icons.edit : Icons.send, size: 17.r),
                  label: Text(
                    applied ? 'تعديل عرضك' : 'تقديم عرض سعر',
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
    return Column(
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
    );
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
  /// can be done.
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
    final bool canAccept = _approvedApplication == null && actionable;
    // Only on offers still worth arranging a visit for. A withdrawn or rejected offer is a record, and asking somebody
    // to a site over one is a wasted morning for both of them. A visit in play — proposed, confirmed, or declined and
    // waiting for another time — is said on the card with its own answers; with none yet, «معاينة» proposes the first.
    final bool visits = actionable && !_visitsOver(application);
    final bool visitInPlay = visits && application.visitStatus != SiteVisitStatus.none;
    final bool visitBusy = _visitBusyFor == application.quoteKey;
    final bool rejecting = _rejectingFor != null && _rejectingFor!.isSameQuoteAs(application);
    final String key = application.quoteKey;

    final List<Widget> cells = <Widget>[
      OfferFooterCell(
        key: ValueKey<String>('offerProfile-$key'),
        icon: Icons.person_outline,
        label: 'الملف',
        onTap: () => _openContractorProfile(application),
      ),
      // Asking a question must not require hiring first; on the hired offer this is its chat. Only where the chat can
      // address the contractor ([_opensChat]).
      if (_opensChat(application) && !messageInBand)
        OfferFooterCell(
          key: ValueKey<String>('offerMessage-$key'),
          icon: Icons.chat_bubble_outline,
          label: 'مراسلة',
          onTap: () => _message(application),
        ),
      if (_isOwner && application.canCounterAs(RoundBy.customer))
        OfferFooterCell(
          key: ValueKey<String>('offerCounter-$key'),
          icon: Icons.swap_horiz,
          label: application.hasNegotiation ? 'ردّ على السعر' : 'سعر مقابل',
          onTap: _roundBusyFor == key ? null : () => _openCounterSheet(application),
        ),
      if (visits && !visitInPlay)
        OfferFooterCell(
          key: ValueKey<String>('offerVisit-$key'),
          icon: Icons.calendar_month_outlined,
          label: 'معاينة',
          busy: visitBusy,
          onTap: visitBusy ? null : () => _pickVisit(application),
        ),
      // «رفض» while there is something to decide, as the site draws it: the project open, nobody hired, this offer
      // still undecided — a lapsed one too, which can no longer be accepted but can be answered (main2's parity sweep,
      // rule 7).
      if (_canReject(application))
        OfferFooterCell(
          key: ValueKey<String>('offerReject-$key'),
          icon: Icons.highlight_off,
          label: 'رفض',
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
                      fallbackAsset: 'assets/images/owner1.png',
                    ),
                    SizedBox(width: 10.w),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(application.contractorName,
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
                  // «قبول» beside the price, the one decision the card is for. A button that commits someone to a
                  // number they have withdrawn is worse than one that is not there.
                  priceEnd: canAccept
                      ? ElevatedButton.icon(
                          key: ValueKey<String>('offerAccept-$key'),
                          onPressed: () => _approve(application),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: MyStyles.c2,
                            foregroundColor: Colors.white,
                            elevation: 0,
                            minimumSize: Size(0, 44.h),
                            padding: EdgeInsets.symmetric(horizontal: 18.w),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22.r)),
                          ),
                          icon: Icon(Icons.check, size: 17.r, color: Colors.white),
                          label: Text('قبول',
                              style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.w800, color: Colors.white)),
                        )
                      : const SizedBox.shrink(),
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
                if (visitInPlay)
                  SiteVisitCard(
                    application: application,
                    myPhone: userPhone ?? '',
                    busy: visitBusy,
                    onPropose: (DateTime at) => _proposeVisit(application, at),
                    onRespond: (bool accepted) =>
                        _respondToVisit(application, accepted),
                  ),
                NegotiationThread(
                  application: application,
                  viewerIsCustomer: _isOwner,
                ),
                if (application.isApproved && application.hasPrice) ...[
                  SizedBox(height: 8.h),
                  CommissionNote(application: application),
                ],
              ],
            ),
          ),
          SizedBox(height: 12.h),
          Container(
            key: ValueKey<String>('offerFooter-$key'),
            decoration: const BoxDecoration(
              border: Border(top: BorderSide(color: Color(0xFFECEFEC))),
            ),
            child: Row(
              children: <Widget>[for (final Widget cell in cells) Expanded(child: cell)],
            ),
          ),
        ],
      ),
    );
  }

  bool _canReject(ServiceApplication application) =>
      widget.askedService.isOpen && _approvedApplication == null && application.isPending && application.apiId.isNotEmpty;
}

/// «سعر مقابل»: one counter round on an offer. A widget of its own so its three
/// fields live and die with its route (rev22, API-ONLY O-2). Pops once the
/// round is filed; a refusal is said inside it and it stays open.
class _CounterSheet extends StatefulWidget {
  const _CounterSheet({
    required this.usersCubit,
    required this.askedService,
    required this.application,
  });

  final UsersCubit usersCubit;
  final AskedService askedService;
  final ServiceApplication application;

  @override
  State<_CounterSheet> createState() => _CounterSheetState();
}

class _CounterSheetState extends State<_CounterSheet> {
  late final TextEditingController _price = TextEditingController(
      text: widget.application.standingPrice > 0
          ? widget.application.standingPrice.round().toString()
          : '');
  late final TextEditingController _duration = TextEditingController(
      text: widget.application.durationDays > 0
          ? widget.application.durationDays.toString()
          : '');
  final TextEditingController _note = TextEditingController();
  String? sheetError;
  bool _sending = false;

  @override
  void dispose() {
    _price.dispose();
    _duration.dispose();
    _note.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final String raw = _price.text.trim();
    final num price = raw.isEmpty ? 0 : (num.tryParse(raw) ?? -1);
    if (price <= 0 || price > kMaxQuotePrice) {
      setState(() => sheetError = 'اكتب سعرًا صحيحًا بالأرقام');
      return;
    }
    // Checked before the button turns busy: checked after, a wrong duration
    // left it spinning with nothing in flight.
    final String rawDays = _duration.text.trim();
    final int days = rawDays.isEmpty ? 0 : (int.tryParse(rawDays) ?? -1);
    if (days < 0 || days > kMaxQuoteDurationDays) {
      setState(() => sheetError = 'اكتب مدة صحيحة بالأيام');
      return;
    }
    setState(() {
      _sending = true;
      sheetError = null;
    });

    final QuoteRound? filed = await widget.usersCubit.fileQuoteRound(
      askedService: widget.askedService,
      application: widget.application,
      kind: RoundKind.counter,
      price: price,
      durationDays: days,
      note: _note.text,
    );
    if (!mounted) return;
    if (filed == null) {
      setState(() {
        _sending = false;
        sheetError = widget.usersCubit.lastQuoteFailure ?? 'تعذر إرسال السعر، حاول مرة أخرى';
      });
      return;
    }
    Navigator.of(context).pop();
  }

  InputDecoration _field(String hint, {String? suffix}) => InputDecoration(
        hintText: hint,
        suffixText: suffix,
        filled: true,
        fillColor: Colors.white,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10.r),
          borderSide: BorderSide.none,
        ),
      );

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: Directionality(
        textDirection: TextDirection.rtl,
        child: Container(
          padding: EdgeInsets.all(16.r),
          decoration: BoxDecoration(
            color: MyStyles.c1,
            borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text('سعر مقابل', style: TextStyle(fontSize: 15.r, fontWeight: FontWeight.bold)),
              SizedBox(height: 4.h),
              Text(
                'يُسجَّل على العرض نفسه، فيبقى للطرفين سجل واحد لما اتُّفق '
                'عليه بدل رسائل متفرقة',
                style: TextStyle(fontSize: 11.r, color: Colors.black54),
              ),
              SizedBox(height: 12.h),
              TextField(
                controller: _price,
                keyboardType: TextInputType.number,
                inputFormatters: <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly],
                decoration: _field('السعر الذي تقترحه', suffix: 'ريال'),
              ),
              SizedBox(height: 10.h),
              // A counter that can only move the price is half a counter:
              // «أقبل بالسعر لكن أحتاج أسبوعين إضافيين» is the commonest
              // shape a real negotiation takes, and without this the only
              // way to say it was to reject and re-quote.
              TextField(
                controller: _duration,
                keyboardType: TextInputType.number,
                inputFormatters: <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly],
                decoration: _field('مدة التنفيذ (اختياري)', suffix: 'يوم'),
              ),
              SizedBox(height: 10.h),
              TextField(
                controller: _note,
                maxLines: 3,
                maxLength: QuoteRound.maxNoteLength,
                decoration: _field('سبب مختصر (اختياري)'),
              ),
              if (sheetError != null) ...<Widget>[
                SizedBox(height: 6.h),
                Text(sheetError!, style: TextStyle(fontSize: 11.5.r, color: const Color(0xFFB3261E))),
              ],
              SizedBox(height: 10.h),
              ProfileActionButton(
                text: 'إرسال السعر المقابل',
                icon: Icons.swap_horiz,
                busy: _sending,
                onTap: _send,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The contractor's two answers to the customer's counter: «لا أستطيع» in a third and «أوافق على …» in two thirds, side by
/// side where each label fits its share at the text size the phone is set to, and stacked full width where either does not.
/// Side by side always, at the largest text size on a 360-wide phone, «أوافق على 72000 ريال» ran 33px past the screen
/// (61px at 7300000) and «لا أستطيع» was cut (rev22's TURN O-1, on Mokawlon_Phone).
class CounterAnswers extends StatelessWidget {
  const CounterAnswers({
    super.key,
    required this.acceptLabel,
    required this.busy,
    required this.onDecline,
    required this.onAccept,
  });

  static const String declineLabel = 'لا أستطيع';

  final String acceptLabel;
  final bool busy;
  final VoidCallback onDecline;
  final VoidCallback onAccept;

  @override
  Widget build(BuildContext context) {
    final TextScaler scaler = MediaQuery.textScalerOf(context);
    // What a button draws its label in: the theme's labelLarge under the label's own style.
    final TextStyle base = Theme.of(context).textTheme.labelLarge ?? const TextStyle();
    final TextStyle declineStyle = TextStyle(fontSize: 12.r);
    final TextStyle acceptStyle = MyStyles.textsmall.copyWith(fontSize: 12.r);
    double widthOf(String text, TextStyle style) {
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
    final Widget decline = OutlinedButton(
      onPressed: busy ? null : onDecline,
      child: Text(declineLabel, style: declineStyle),
    );
    final Widget accept = ProfileActionButton(
      text: acceptLabel,
      icon: Icons.check,
      busy: busy,
      onTap: onAccept,
    );
    return LayoutBuilder(
      builder: (BuildContext context, BoxConstraints constraints) {
        final double third = (constraints.maxWidth - gap) / 3;
        final bool fits = widthOf(declineLabel, declineStyle) + padding <= third &&
            widthOf(acceptLabel, acceptStyle) + 6.w + 16.r + padding <= 2 * third;
        if (fits) {
          return Row(
            children: <Widget>[
              Expanded(child: decline),
              SizedBox(width: gap),
              Expanded(flex: 2, child: accept),
            ],
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            accept,
            SizedBox(height: 8.h),
            decline,
          ],
        );
      },
    );
  }
}
