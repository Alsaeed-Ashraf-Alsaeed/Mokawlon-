// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:real_state/data/api/public_profile_api.dart' show ProfileDoor;
import 'package:real_state/ui/pages/public_profile_page.dart';
import 'package:flutter/services.dart' show Clipboard, ClipboardData, MaxLengthEnforcement;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/widgets/project_cancelled_banner.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:image_picker/image_picker.dart';

import '../../data/api/chat_nudge.dart';
import '../../data/api/chat_store.dart' show ChatApi;
import '../../data/api/deals_api.dart';
import '../../data/api/milestones_api.dart';
import '../../data/api/notices_moved.dart';
import '../../data/api/project_reviews.dart';
import '../../data/api/reviews_api.dart';
import '../../data/api/saved_remote.dart' show isApiId;
import '../../data/models/asked_service_model.dart';
import '../../data/models/chat_about_model.dart';
import '../../data/models/chat_message_model.dart';
import '../../data/models/chat_thread_model.dart';
import '../../data/models/content_report_model.dart';
import '../../data/models/project_milestones.dart';
import '../../data/models/rate__model.dart';
import '../../data/models/service_application_model.dart';
import '../../data/riyadh_time.dart' show riyadhDate;
import '../../logic/chat_cubit/chat_cubit.dart';
import '../../logic/chat_cubit/chat_states.dart';
import '../../logic/deal_cubit/deal_cubit.dart';
import '../../styles/app_theme.dart';
import '../../styles/motion.dart';
import '../../styles/my_style.dart';
import '../widgets/chat/chat_about.dart';
import '../widgets/chat/deal_strip.dart';
import '../widgets/empty_state.dart';
import '../widgets/home/animations.dart';
import '../widgets/home/remote_image.dart';
import '../widgets/list_footer.dart';
import '../widgets/milestones/milestone_chat_cards.dart';
import '../widgets/milestones/milestone_sheets.dart';
import '../widgets/quotes/quote_terms.dart' show riyadhToday;
import '../widgets/moderation/moderation_menu.dart';
import '../widgets/reads_again_when_shown.dart';
import '../widgets/request/site_photos.dart';
import '../widgets/reviews/review_widgets.dart';
import 'accepted_offer_page.dart';
import 'my_quote_page.dart';
import 'notifications_page.dart' show resolveNotificationTarget;
import 'project_milestones_page.dart';
import 'project_offers_page.dart';
import '../widgets/nafath/nafath_guard.dart';

/// The longest message the server takes (chat-routes.ts, 4000); the site's box stops there too.
const int kMaxChatMessageChars = 4000;

/// One conversation. Newest at the bottom, older loaded by scrolling up.
class ChatRoomPage extends StatefulWidget {
  const ChatRoomPage({
    Key? key,
    required this.chatId,
    required this.myPhone,
    required this.otherPhone,
    required this.otherName,
    this.pickPhoto,
    this.deals,
    this.thread,
    this.openAdvert,
    this.openOffer,
    this.milestones,
    this.contractorReviews,
    this.customerReviews,
  }) : super(key: key);

  /// The conversation as the list holds it, when the room is opened from the list: what it is about (0436) is drawn at once.
  /// A room opened anywhere else names it when its own read of the thread lands.
  final ChatThreadModel? thread;

  /// Opens the advert this conversation is about: the notifications' resolver by default (one read, on tap; null when the
  /// advert is gone or cannot be read), the same way a notice opens it. A test hands its own.
  @visibleForTesting
  final Future<Widget?> Function(BuildContext context, String kind, String id)? openAdvert;

  /// Opens the offer the top card's second row names ([chatOfferLabel]): [resolveChatOffer] by default (one read, on tap; null
  /// when the project cannot be read now), with the account the room is with. A test hands its own.
  @visibleForTesting
  final Future<Widget?> Function(BuildContext context, ChatThreadModel thread, String otherKey)? openOffer;

  /// The milestones' store (0482): the page's, the cards' and the «+»'s. The API's by default; a test hands its own.
  @visibleForTesting
  final MilestoneStore? milestones;

  /// The rating from the chat once the hire has ended (R3): the customer's of the contractor ([ProjectReviews], F1 by the
  /// contractor's account and the project) and the contractor's of the customer ([PartyReviews], F4 by the project). The API's
  /// by default; a test hands its own.
  @visibleForTesting
  final ProjectReviews? contractorReviews;
  @visibleForTesting
  final PartyReviews? customerReviews;

  /// The gallery, by default; a test hands its own picture.
  @visibleForTesting
  final Future<XFile?> Function()? pickPhoto;

  /// The property deal's cubit (S-A); a test hands its own (over a store of its own, or a spy on what the room asks of it),
  /// the room builds the API's by default and closes only what it built.
  @visibleForTesting
  final DealCubit? deals;

  final String chatId;
  final String myPhone;

  /// The other party's account: a conversation names its parties by account
  /// (J1, J3). The name is the Firebase era's, when it was their phone.
  final String otherPhone;
  final String otherName;

  @override
  State<ChatRoomPage> createState() => _ChatRoomPageState();
}

class _ChatRoomPageState extends State<ChatRoomPage> with WidgetsBindingObserver, ReadsAgainWhenShown<ChatRoomPage> {
  final TextEditingController _composer = TextEditingController();
  final ScrollController _scroll = ScrollController();
  late final ChatCubit _cubit;

  /// This conversation's property deal (S-A; owner, 10 Nov 2026): the publisher's «تم الاتفاق», the other person's question,
  /// what came of it. One read when the room opens; again when the other party writes (at most every twenty seconds), at once
  /// when the room is shown again, a push is heard or the app comes back from the background ([readAgain]), and after anything
  /// this person does with it.
  late final DealCubit _deals;

  /// What the deal cubit says, heard so a proposal waiting on this person is ASKED in a dialog (E6, [_askIfAsked]).
  StreamSubscription<DealStripState>? _asking;

  /// The deal or the card of THIS conversation moved (the owner, 25 Nov 2026, first-hand on the walk's F45: the publisher's open
  /// chat did not change when the buyer answered «لا»): told by the server on the room's own stream (`event: deal`, 0520) and by a
  /// push about a notice naming it ([ChatNudge.moves]), so a room is not left on «بانتظار التأكيد» for want of a push that was capped,
  /// muted, never sent or dropped while a read was out. See [_heardTheMove].
  StreamSubscription<String>? _moves;
  late final bool _dealsBuilt;

  /// Whether the keyboard is up. The deal strip gives its room to the conversation while it is; told here, once each way,
  /// because a Scaffold hides the keyboard's inset from its body.
  bool _keyboardUp = false;

  /// Whether the composer holds anything worth sending. Tracked so the send
  /// button can show that it is live, instead of looking identical whether or
  /// not tapping it will do something.
  bool _canSend = false;

  /// A photograph on its way up (J-3): the attach button waits until it has been sent or refused.
  bool _sendingPhoto = false;

  /// The photograph picked and not yet sent. It waits in the message box, with its own «×», until
  /// the send button sends it with the words (owner, 8 Nov, item 2: a picked image stays in the box
  /// until send, like text). It went up the moment it was picked before.
  File? _pendingPhoto;

  /// Watches the room for messages the other party sends WHILE it is open.
  ///
  /// [ChatCubit.markRead] used to run only from `initState`, so anything that
  /// arrived after entry kept incrementing this reader's unread counter on the
  /// thread doc — the user read three messages live, walked back, and found
  /// the conversation bold with a "3" badge for exactly those messages.
  StreamSubscription<ChatStates>? _roomSub;

  /// Last incoming message already covered by a [ChatCubit.markRead] call, so
  /// re-emits of the same window don't fire a write per rebuild.
  String? _lastMarkedMessageId;

  /// This room's hold on the cubit's one live window ([ChatCubit.watchRoom]).
  /// A room opened over this one — a chat push tapped here — takes the window.
  late int _attachment;

  @override
  void initState() {
    super.initState();
    _cubit = BlocProvider.of<ChatCubit>(context);
    _dealsBuilt = widget.deals == null;
    _deals = widget.deals ?? DealCubit(DealApi.fromEnvironment(), widget.chatId);
    _asking = _deals.stream.listen(_askIfAsked);
    _moves = ChatNudge.moves.where((String id) => id == widget.chatId).listen((String _) => _heardTheMove());
    unawaited(_deals.load());
    WidgetsBinding.instance.addObserver(this);
    _attachment = _cubit.watchRoom(widget.chatId, myPhone: widget.myPhone);
    _cubit.markRead(chatId: widget.chatId, myPhone: widget.myPhone);
    _roomSub = _cubit.stream.listen(_markIncomingRead);
    _scroll.addListener(_onScroll);
    _composer.addListener(_onComposerChanged);
    unawaited(_loadThread());
  }

  /// Whether the project this conversation is about was cancelled (owner, 10 Nov: a status on the top of the
  /// project and of the chat, both sides). One read of the thread and, only for a conversation about a project,
  /// one of that project; nothing is drawn if either fails. A project a moderator's takedown cancelled is read from the thread's
  /// own card instead ([_takedownCancelled]): the board answers nothing for a hidden project, so the project's read never says it.
  late bool _projectCancelled = _takedownCancelled(widget.thread);

  /// Whether [thread]'s card says a moderator's takedown cancelled its project: the wire flag `takenDown` on a request's card of status `cancelled`. False for an absent
  /// flag (a server before it, and every other card), so the room is drawn as it is today.
  static bool _takedownCancelled(ChatThreadModel? thread) {
    final ChatAbout? about = thread?.about;
    return about is ChatAboutRequest && about.takenDown && about.status == ChatAboutStatus.cancelled;
  }

  /// The other party's picture, named by the same read of the thread: `''` until it lands, and for someone with none.
  String _otherImageUrl = '';

  /// What this conversation is about (0436; the owner, 12 Nov 2026: «every listing has its own chat»): the list's row at once, then
  /// the room's own read of the thread. Null for the pair's general conversation, which is about no advert.
  late ChatThreadModel? _about = widget.thread != null && widget.thread!.isAboutAdvert ? widget.thread : null;

  /// The other party deleted their account (0442; the owner, 13 Nov 2026, through general: «just in the chat write this account
  /// does not exist»): the list's row at once, then the room's own read of the thread. The room names them «حساب غير موجود»
  /// and says «هذا الحساب غير موجود» where the composer was: nothing can be sent to nobody. No notice, no push.
  late bool _otherGone = widget.thread?.otherGone ?? false;

  /// Who the room is with, as it draws them: «حساب غير موجود» once they deleted their account, whatever name it was opened with; else the
  /// name the thread itself gives them ([_threadName]), so the same chat is titled the same from every door; else the name it was opened with.
  /// The walk of 7 Dec 2026 (offrw walkfix N7): one hire chat was «عميل تجريبي» from its notice and «عميل» from «فتح المحادثة», which
  /// passed the project page's first name.
  String get _otherName => _otherGone ? ChatApi.gone : (_readName.isNotEmpty ? _readName : widget.otherName);

  /// The other party's name as [thread] gives it, or '' where it gives none: never their key (what [ChatThreadModel.otherName] falls back
  /// to), never the caller's own name (a thread that lists no other party), and never «أحد المستخدمين», which only says the server sent no
  /// name: the name the room was opened with is better than that.
  static String _threadName(ChatThreadModel? thread, String myPhone) {
    if (thread == null) return '';
    final String other = thread.otherParticipant(myPhone);
    if (other == myPhone) return '';
    final String name = (thread.participantNames[other] ?? '').trim();
    return name == ChatApi.someone || name == ChatApi.gone ? '' : name;
  }

  /// The list's row at once, then the room's own read of the thread.
  late String _readName = _threadName(widget.thread, widget.myPhone);

  /// Where the composer was, once the other party is gone.
  static const String goneNotice = 'هذا الحساب غير موجود';

  /// The advert this conversation is about CLOSED (0447; the owner's approved chats plan, 13 Nov 2026: the others' chats are
  /// read-only, the two who agreed keep writing): the list's row at once, then the room's own read of the thread, again each
  /// time the room reads again (a push heard, the app back, the room shown again), and a send the server refused for it (0448).
  /// Read-only: where the composer was, «هذه المحادثة مغلقة لأن الإعلان أُغلق»; the top card says the advert closed and offers
  /// no deal. Agreed: the composer stays, and the top card says they agreed and may go on. '' while open, and for a word this
  /// build does not know ([ChatThreadModel.closedAs]). A chat about no property, good or project never closes (0447's CHECK), so
  /// none of this reaches it.
  late String _closedAs = widget.thread?.closedAs ?? '';

  /// The refusals that closed this room ([_closedAs]): a read of the thread sent before one and answered after it is older
  /// than the refusal, and does not open the room again (the account's own read, E7, drops the same way).
  int _refusalsHeard = 0;

  /// Where the composer was, once the advert closed: «الإعلان» for a property or a good, «المشروع» for a project.
  static const String closedNotice = 'هذه المحادثة مغلقة لأن الإعلان أُغلق';
  static const String closedProjectNotice = 'هذه المحادثة مغلقة لأن المشروع أُغلق';

  /// The top card's line, read-only: what closed.
  static const String closedLine = 'تم إغلاق هذا الإعلان';
  static const String closedProjectLine = 'تم إغلاق هذا المشروع';

  /// The top card's line for the two who agreed. A project's says only that it closed: it closes done, and also cancelled after
  /// a hire (0390), where «اكتمل» would be untrue beside «تم إلغاء هذا المشروع».
  static const String agreedLine = 'تم الاتفاق وأُغلق الإعلان، ويمكنكما متابعة المحادثة';
  static const String agreedProjectLine = 'أُغلق المشروع، ويمكنكما متابعة المحادثة';

  /// Said beside a message the server refused because the advert closed, before the room's notice: what was typed is not lost.
  static const String notSent = 'لم تُرسل رسالتك';
  static const String copyUnsent = 'نسخ الرسالة';

  bool get _readOnly => _closedAs == ChatThreadModel.readOnly;

  /// Whether the conversation is about a project, by what the room knows of it: the read of the thread, else the list's row.
  bool get _aboutProject => (_about?.advertKind ?? widget.thread?.advertKind) == ChatAdvertKind.request.wire;

  String get _closedNotice => _aboutProject ? closedProjectNotice : closedNotice;

  /// The top card's line about the closing, or null while open.
  String? get _closedLine => switch (_closedAs) {
        ChatThreadModel.readOnly => _aboutProject ? closedProjectLine : closedLine,
        ChatThreadModel.agreed => _aboutProject ? agreedProjectLine : agreedLine,
        _ => null,
      };
  bool _openingAdvert = false;

  Future<void> _openAdvert() async {
    final ChatThreadModel? about = _about;
    if (about == null || _openingAdvert) return;
    _openingAdvert = true;
    final NavigatorState navigator = Navigator.of(context);
    const String gone = 'لم يعد هذا العنصر متاحًا';
    try {
      final Widget? page = await (widget.openAdvert ?? resolveNotificationTarget)(context, about.advertKind, about.advertId);
      if (!mounted) return;
      if (page == null) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text(gone)));
        return;
      }
      await navigator.push(MaterialPageRoute<void>(builder: (_) => page));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text(gone)));
    } finally {
      _openingAdvert = false;
    }
  }

  bool _openingOffer = false;

  /// The top card's offer row ([chatOfferLabel]): the page [resolveChatOffer] builds for this conversation, the same way the
  /// project's row opens the project; said and nothing opened where it cannot be read now.
  Future<void> _openOffer() async {
    final ChatThreadModel? about = _about;
    if (about == null || _openingOffer) return;
    _openingOffer = true;
    final NavigatorState navigator = Navigator.of(context);
    const String gone = 'لم يعد هذا العنصر متاحًا';
    try {
      final Widget? page = await (widget.openOffer ?? resolveChatOffer)(context, about, widget.otherPhone);
      if (!mounted) return;
      if (page == null) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text(gone)));
        return;
      }
      await navigator.push(MaterialPageRoute<void>(builder: (_) => page));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text(gone)));
    } finally {
      _openingOffer = false;
    }
  }

  /// The top card's milestones row ([chatMilestonesLine]): the page of this conversation's hire. Coming back reads the room
  /// again ([readAgain]), so the row says what the page left.
  Future<void> _openMilestones() async {
    final ChatThreadModel? about = _about;
    final ChatAbout? project = about?.about;
    if (about == null || project is! ChatAboutRequest) return;
    await Navigator.of(context).push(MaterialPageRoute<void>(
      builder: (_) => ProjectMilestonesPage(
        chatId: widget.chatId,
        otherName: _otherName,
        projectTitle: project.title.isEmpty ? about.projectSummary.trim() : project.title,
        agreedPrice: project.agreedPrice,
        store: _plans,
      ),
    ));
  }

  /// The price the customer accepted for this conversation's hire, null with none known (E8's lines).
  num? get _agreedPrice {
    final ChatAbout? project = _about?.about;
    return project is ChatAboutRequest ? project.agreedPrice : null;
  }

  /// The milestones' store (0482): the cards' answers, the «+»'s requests, and the page's.
  late final MilestoneStore _plans = widget.milestones ?? MilestonesApi.fromEnvironment();

  /// The step on its way from this room (a request's id, or `+` for the sheet's): every card's buttons and the «+» wait.
  String? _planBusy;

  /// The requests this room answered or took back, and how: their cards draw no buttons before the answer's own card comes.
  final Map<String, AskState> _endedHere = <String, AskState>{};

  /// Milestones are asked and answered here (design D; the owner, 18 Nov 2026): a project's chat whose hire is under way, both
  /// people here, the chat open. Every door refuses otherwise (`not_live`, `other_gone`), so nothing is offered. A project
  /// cancelled since is its hire's `cancelled`, which the room's own read of the thread names.
  bool get _plansLive {
    final ChatAbout? project = _about?.about;
    return project is ChatAboutRequest &&
        project.milestones != null &&
        project.hire == 'hired' &&
        !_otherGone &&
        !_readOnly;
  }

  /// The hire has ended: the project closed in this chat, finished from its page, or cancelled by the customer. A request
  /// still open then waits on nobody: its card says the project ended before the answer (0481: every door answers `not_live`).
  bool get _hireEnded {
    final ChatAbout? project = _about?.about;
    return project is ChatAboutRequest && (project.hire == 'done' || project.hire == 'cancelled');
  }

  /// One step from the chat: a card's answer, a request taken back, the close asked. A refusal is said in a line, and the
  /// conversation is asked again (replayed after its last message): the request may have moved since its card was read. The top
  /// card reads again either way.
  Future<void> _planStep(String key, Future<ProjectMilestones> Function() call, {String ask = '', AskState? ends}) async {
    if (_planBusy != null) return;
    setState(() => _planBusy = key);
    try {
      await call();
      if (!mounted) return;
      setState(() {
        _planBusy = null;
        if (ask.isNotEmpty && ends != null) _endedHere[ask] = ends;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _planBusy = null);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(milestoneFailureText(error))));
      ChatNudge.conversation(widget.chatId);
    }
    unawaited(_loadThread());
  }

  /// «قبول» on the other side's request; a close asks once more, as on the page: it is final. The hire's page is read first
  /// (C-a, the owner, 19 Nov 2026), as the «+» reads before the asker's warning, so the milestone not done that the question names
  /// is the one not done now; a read that failed is said in a line, and nothing is answered.
  Future<void> _acceptAsk(MessageAsk ask) async {
    if (_planBusy != null) return;
    if (ask.kind == ProjectAskKind.close) {
      final ProjectMilestones? page = await _readPlanPage();
      if (page == null || !mounted || !await confirmCloseAnswer(context, page: page, agreedPrice: _agreedPrice)) return;
    }
    // E8 (warn only): a milestone, or a change, that would take the agreed milestones past the price asks once more. The card in the
    // room does not hold the sum, so the hire's page is read first, only when there is a price to weigh it against.
    final MilestoneValues? asked = ask.values;
    final num? price = _agreedPrice;
    if ((ask.kind == ProjectAskKind.add || ask.kind == ProjectAskKind.change) && asked != null && price != null) {
      final ProjectMilestones? page = await _readPlanPage();
      if (page == null || !mounted) return;
      final String? over = milestoneOverPriceLine(
          agreedMilestoneHalalas(page.milestones, except: ask.kind == ProjectAskKind.change ? ask.milestoneId : null), asked.amount, price,
          lead: ask.kind == ProjectAskKind.change ? 'إذا قبلت التعديل' : 'إذا قبلتها');
      if (over != null &&
          !await confirmMilestoneStep(context,
              title: 'المراحل تتجاوز السعر المتفق عليه', body: '$over. يمكنك القبول، أو الرفض مع ذكر السبب.', yes: 'قبول رغم ذلك')) {
        return;
      }
      if (!mounted) return;
    }
    if (!mounted) return;
    await _planStep(ask.id, () => _plans.answer(ask.id, accept: true, revision: ask.revision),
        ask: ask.id, ends: AskState.accepted);
  }

  /// «رفض» with its reason (1–280 code points), in the reason sheet, which says its own refusals. A refused one asks the
  /// conversation again behind the sheet, as [_planStep] does: the request may have moved since its card was read (0487's
  /// `stale`), so closing the sheet shows it as it stands.
  Future<void> _refuseAsk(MessageAsk ask) async {
    if (_planBusy != null) return;
    final ProjectMilestones? page = await showMilestoneReasonSheet(
      context,
      heading: milestoneRefuseHeading(ask.kind),
      otherName: _otherName,
      send: (String reason) async {
        try {
          return await _plans.answer(ask.id, accept: false, reason: reason, revision: ask.revision);
        } catch (_) {
          if (mounted) {
            ChatNudge.conversation(widget.chatId);
            unawaited(_loadThread());
          }
          rethrow;
        }
      },
    );
    if (page == null || !mounted) return;
    setState(() => _endedHere[ask.id] = AskState.rejected);
    unawaited(_loadThread());
  }

  /// «سحب الطلب» on my own request.
  Future<void> _withdrawAsk(MessageAsk ask) =>
      _planStep(ask.id, () => _plans.withdraw(ask.id), ask: ask.id, ends: AskState.withdrawn);

  /// The «+» beside the camera (P1): a milestone proposed (F1), or the close asked (C1). The hire's page is read first: while a
  /// close is asked nothing new can be asked (0481's `closing`, which every door refuses with), so the sheet does not open and
  /// the room says whose close waits — the milestones page hides «مرحلة» the same way. Read, too, so the close's warning names
  /// a milestone not done as it stands now.
  Future<void> _plus() async {
    if (_planBusy != null) return;
    final ProjectMilestones? page = await _readPlanPage();
    if (page == null || !mounted) return;
    final OpenAsk? closing = page.closing;
    if (closing != null) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(closeWaitsLine(closing, otherName: _otherName))));
      return;
    }
    final ProjectMilestones planPage = page;
    final ChatAbout? project = _about?.about;
    final String title = project is ChatAboutRequest && project.title.isNotEmpty ? project.title : (_about?.projectSummary.trim() ?? '');
    final ChatPlanChoice? choice = await showChatPlanSheet(context, projectTitle: title, otherName: _otherName);
    if (!mounted || choice == null) return;
    switch (choice) {
      case ChatPlanChoice.addMilestone:
        final ProjectMilestones? page = await showMilestoneSheet(
          context,
          mode: MilestoneSheetMode.add,
          otherName: _otherName,
          agreedPrice: _agreedPrice,
          othersHalalas: agreedMilestoneHalalas(planPage.milestones),
          send: (MilestoneValues values) => _plans.propose(widget.chatId, values),
        );
        if (page != null && mounted) unawaited(_loadThread());
      case ChatPlanChoice.closeProject:
        await _askClose(page);
    }
  }

  /// The hire's page, for the «+»: null after a read that failed, which is said in a line.
  Future<ProjectMilestones?> _readPlanPage() async {
    setState(() => _planBusy = '+');
    try {
      final ProjectMilestones page = await _plans.page(widget.chatId);
      if (mounted) setState(() => _planBusy = null);
      return page;
    } catch (error) {
      if (!mounted) return null;
      setState(() => _planBusy = null);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(milestoneFailureText(error))));
      return null;
    }
  }

  /// C1: the warning names a milestone not done on [page] (read by the «+» just now), then the request.
  Future<void> _askClose(ProjectMilestones page) async {
    if (_planBusy != null) return;
    if (!await confirmCloseAsk(context, page: page, otherName: _otherName, agreedPrice: _agreedPrice) || !mounted) return;
    await _planStep('+', () => _plans.askClose(widget.chatId));
  }

  /// R3: the hire's page, as last read, while it says this person may rate the other side ([_readRating]); null while there is
  /// nothing to offer.
  ProjectMilestones? _rateOn;

  /// The rating box is up, or its send is out: the card's button waits.
  bool _rating = false;

  /// A rating this room sent and the store took: the card is not offered again, whatever a read sent before it says.
  bool _ratedHere = false;

  late final ReviewsApi _reviewsApi = ReviewsApi.fromEnvironment();
  ProjectReviews get _contractorReviews => widget.contractorReviews ?? _reviewsApi;
  PartyReviews get _customerReviews => widget.customerReviews ?? _reviewsApi;

  /// R3: whether this person may rate the other side of this chat's hire, read from the hire's page (`canReview`, 0389's
  /// `can_review`) once the hire has ended, closed or cancelled, and again each time the room reads again. Nothing is offered
  /// while the hire is under way, nor about an account that is gone; a read that fails changes nothing.
  Future<void> _readRating() async {
    if (!_hireEnded || _otherGone || _ratedHere) {
      if (_rateOn != null && mounted) setState(() => _rateOn = null);
      return;
    }
    try {
      final ProjectMilestones page = await _plans.page(widget.chatId);
      if (!mounted) return;
      final ProjectMilestones? offered = page.canReview && !page.otherGone && !_ratedHere ? page : null;
      if (offered != null || _rateOn != null) setState(() => _rateOn = offered);
    } catch (_) {
      // The card stays as the last read left it.
    }
  }

  /// «قيّم …» on the R3 card: the box the project's page opens, sent from the box — the customer's of the contractor (stars,
  /// the detailed scores and the words: F1, by the contractor's account), the contractor's of the customer (stars and words:
  /// F4, by the project). Said once the box closes: thanks, «already» (and the page read again, so the card says what the
  /// store says), or the refusal by name.
  Future<void> _rate() async {
    final ProjectMilestones? page = _rateOn;
    if (page == null || _rating) return;
    final me = _users()?.currentUserModel;
    final AskedService project = AskedService.fromJson(<String, dynamic>{'apiId': page.requestId});
    final bool customer = page.role == ProjectRole.customer;
    final ChatAbout? about = _about?.about;
    final String title = about is ChatAboutRequest && about.title.isNotEmpty ? about.title : (_about?.projectSummary.trim() ?? '');
    final RatingBoxOutcome outcome = RatingBoxOutcome();
    setState(() => _rating = true);
    await showModalBottomSheet<RateModel>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Colors.transparent,
      builder: (_) => customer
          ? ReviewComposerSheet(
              contractorName: _otherName,
              raterPhone: me?.phone ?? '',
              raterName: me?.name ?? '',
              raterImageUrl: me?.imageUrl ?? '',
              projectDate: '',
              projectSummary: title,
              onSend: (RateModel r) => outcome.send(() => _contractorReviews.review(
                  project, ServiceApplication.fromJson(<String, dynamic>{'contractorId': widget.otherPhone}), r)),
            )
          : CustomerReviewSheet(
              raterName: me?.name ?? '',
              // The box names who is rated and which project, from what the room already holds: the other side's name here, and the
              // title the customer's box carries (no read of its own).
              customerName: _otherName,
              projectSummary: title,
              onSend: (RateModel r) => outcome.send(() => _customerReviews.reviewParty(project, r)),
            ),
    );
    // What the send did, however the box closed: a box swiped away while its send was out still ends in its answer.
    await outcome.settled;
    if (!mounted) return;
    setState(() => _rating = false);
    if (outcome.already) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(customer ? 'سبق أن قيّمت هذا المقاول على هذا المشروع' : kRateCustomerAlready)));
      await _readRating();
      return;
    }
    final String? refused = outcome.refused;
    if (refused != null) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(refused)));
      return;
    }
    if (!outcome.taken) return;
    setState(() {
      _ratedHere = true;
      _rateOn = null;
    });
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('شكرًا على تقييمك')));
  }

  /// The signed-in account's cubit, or null when none is above the room (a test builds the room without one).
  UsersCubit? _users() {
    try {
      return BlocProvider.of<UsersCubit>(context, listen: false);
    } catch (_) {
      return null;
    }
  }

  /// The thread read again, then whether the hire's rating is offered (R3), which the thread's hire decides.
  Future<void> _loadThread() async {
    await _readThread();
    await _readRating();
  }

  Future<void> _readThread() async {
    final UsersCubit? users = _users();
    // No profile above the room (a test builds one without): nothing is read and the initials stay, as the room always did.
    if (users == null) return;
    final int refusals = _refusalsHeard;
    try {
      final thread = await _cubit.thread(widget.chatId, myPhone: widget.myPhone);
      if (thread == null || !mounted) return;
      final String picture = thread.otherImageUrl(widget.myPhone);
      if (picture != _otherImageUrl) setState(() => _otherImageUrl = picture);
      if (thread.otherGone != _otherGone) setState(() => _otherGone = thread.otherGone);
      final String name = _threadName(thread, widget.myPhone);
      if (name.isNotEmpty && name != _readName) setState(() => _readName = name);
      // The hire on it too: a project accepted, finished or un-hired since the row the room was opened with; and the offer
      // row's words (an offer made, taken back, or accepted since).
      if (thread.isAboutAdvert &&
          (_about == null ||
              _about!.advertId != thread.advertId ||
              chatHireLine(_about!) != chatHireLine(thread) ||
              chatOfferLabel(_about!) != chatOfferLabel(thread) ||
              !_sameMilestones(_about!, thread) ||
              // The hire's period (0503): agreed, or moved, since.
              chatPeriodLine(_about!) != chatPeriodLine(thread) ||
              chatPeriodMovedLine(_about!) != chatPeriodMovedLine(thread))) {
        setState(() => _about = thread);
      }
      // Closed, agreed, or open again (a property back on the market, a project opened again): as the server says now, unless a
      // send was refused for the closing while this read was out.
      if (refusals == _refusalsHeard && thread.closedAs != _closedAs) setState(() => _closedAs = thread.closedAs);
      // A project a moderator's takedown cancelled: the card says so (a project the board cannot read), and the banner is drawn from it.
      if (!_projectCancelled && _takedownCancelled(thread)) setState(() => _projectCancelled = true);
      // A cancelled project stays cancelled (0390): read once it is.
      if (thread.requestId.isEmpty || _projectCancelled) return;
      final project = await users.loadBoardProject(thread.requestId);
      if (!mounted || project == null || !project.isCancelled) return;
      setState(() => _projectCancelled = true);
    } catch (_) {
      // No band, and the initials stay.
    }
  }

  /// Whether [a] and [b] draw the same milestones row: none on both, or the same one.
  static bool _sameMilestones(ChatThreadModel a, ChatThreadModel b) {
    final ChatAbout? x = a.about, y = b.about;
    final ChatAboutMilestones? m = x is ChatAboutRequest ? x.milestones : null;
    final ChatAboutMilestones? n = y is ChatAboutRequest ? y.milestones : null;
    return m == null ? n == null : m.sameAs(n);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // On top again, after a room opened over this one was left: that room took
    // the window, so this one watches its own conversation again — one fresh
    // window. A menu, a dialog or a photo closed over the room took nothing,
    // and nothing is read for it.
    if (ModalRoute.isCurrentOf(context) == true && !_cubit.attached(_attachment)) {
      _attachment = _cubit.watchRoom(widget.chatId, myPhone: widget.myPhone);
    }
  }

  void _markIncomingRead(ChatStates state) {
    // Only while this room holds the window: under another room the states are
    // that room's conversation, and a room over its own conversation marks it.
    if (!_cubit.attached(_attachment)) return;
    if (state is! ChatRoomState || state.messages.isEmpty) return;
    final ChatMessageModel last = state.messages.last;
    if (last.isMine(widget.myPhone)) return;
    if (last.id == _lastMarkedMessageId) return;
    _lastMarkedMessageId = last.id;
    _cubit.markRead(chatId: widget.chatId, myPhone: widget.myPhone);
    // A milestones card (0481): what the top card's «المراحل» row says may have moved with it.
    if (last.ask != null) unawaited(_loadThread());
    // The other party is writing: they may have answered, or proposed, since the strip was read.
    unawaited(_deals.refresh());
  }

  /// E6 (the owner, 13 Nov 2026, first-hand: «the notfication should update the chat and show the dialog»): a read that brings
  /// a proposal waiting on THIS person (the publisher said «تم الاتفاق» naming them) asks it in a dialog as well as in the band,
  /// once per proposal in a run of the app ([DealQuestionsAsked]), so «لاحقًا» stays said. Any read does: the room opening, a
  /// push heard while it is shown, the app coming back, the room shown again. Only while the room is the page on top: a room
  /// under another page asks when it is shown again, because being shown again reads the deal ([readAgain]). Not to an account
  /// that is gone: no deal is drawn for one.
  void _askIfAsked(DealStripState s) {
    final Deal? deal = s.data?.deal;
    if (deal == null || deal.phase != DealPhase.proposed || deal.mine != DealSide.taker) return;
    // Not in a read-only chat either: the advert closed, and the card offers no deal there.
    if (!mounted || _otherGone || _readOnly || ModalRoute.of(context)?.isCurrent != true) return;
    if (!DealQuestionsAsked.first(deal.id)) return;
    unawaited(showDealAnswerDialog(context, cubit: _deals, deal: deal, name: _otherName).then((_) {
      // A proposal that came while this dialog was up was not asked over it (the room was not on top): asked now. The one just
      // closed is not asked again, answered or left for later.
      if (mounted) _askIfAsked(_deals.state);
    }));
  }

  /// The deal, read again when the room is shown again (a page over it closed) and when a push is heard while it is on screen
  /// (the owner, 12 Nov 2026: «every actions should push a notification and update the relevant page»). A deal push is a
  /// notice, not a message: it named the chat list or the ad (0396), and since 14 Nov it names this conversation, but it is
  /// told from a message by its type (`isChatMessagePush`), and a withdrawn or voided proposal comes as `system` (0396/0413,
  /// 0434, 0435), so none of them reaches the room through its conversation's nudge: before this, a party
  /// sitting in the room kept «بانتظار التأكيد» after the other side had answered or withdrawn. A push says the deal may have
  /// moved, so this reads at once, past [DealCubit.refresh]'s twenty seconds. The app coming back from the background reads
  /// it the same way ([ShownPageNudge.appIs]): a deal push that arrived while the app was away reached no room, so a room left
  /// open on the question's eve still showed the old strip (E6; the owner, 13 Nov 2026: «the request goes to the other side
  /// but doees not update»). The messages are the conversation's own (ChatNudge, and the room's window): only the strip is
  /// read here, and the thread (B4): the advert it is about may have closed, or opened again, since the room last read it.
  @override
  Future<void> readAgain() => Future.wait(<Future<void>>[_deals.load(), _loadThread()]);

  /// This conversation's deal or card moved ([_moves]): the strip and the card are read again at once, whether or not this room is
  /// the page on screen, and the inbox is told, because a deal that stops being proposed has read its question's notice on the
  /// server (0520, F59). ONE MOVE, ONE READ: the server's event and the push naming the notice come together, so what is heard before
  /// the event loop turns again is folded into one read (and one telling) before it starts (a stream controller hands its events on
  /// one microtask each, so a microtask would not fold them); a signal that comes while that read is out asks for ONE more when it
  /// ends ([readAgainAtOnce]: it may name a move the read in flight did not see), however many come; and the push's own read of
  /// the page ([ShownPageNudge]) is skipped while it is out.
  void _heardTheMove() {
    if (!mounted || _moveHeard != null) return;
    _moveHeard = Timer(Duration.zero, () {
      _moveHeard = null;
      if (!mounted) return;
      NoticesMoved.tell();
      readAgainAtOnce();
    });
  }

  /// A move is heard and its read not yet started ([_heardTheMove]).
  Timer? _moveHeard;

  @override
  void didChangeMetrics() {
    if (!mounted) return;
    final bool up = View.of(context).viewInsets.bottom > 0;
    if (up != _keyboardUp) setState(() => _keyboardUp = up);
  }

  void _onComposerChanged() => _refreshCanSend();

  void _refreshCanSend() {
    final bool can = _composer.text.trim().isNotEmpty || _pendingPhoto != null;
    if (can == _canSend) return;
    setState(() => _canSend = can);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    unawaited(_asking?.cancel());
    unawaited(_moves?.cancel());
    _moveHeard?.cancel();
    if (_dealsBuilt) unawaited(_deals.close());
    _roomSub?.cancel();
    _scroll
      ..removeListener(_onScroll)
      ..dispose();
    _composer
      ..removeListener(_onComposerChanged)
      ..dispose();
    // Detach the live listener — leaving it attached holds J7's connection
    // open. Only if this room still
    // holds it: the room beneath, uncovered, has already watched again. The
    // kept chats tab learns of this conversation either way, by its own id.
    _cubit.leaveRoom(_attachment, chatId: widget.chatId, otherParty: widget.otherPhone);
    super.dispose();
  }

  void _onScroll() {
    // The list is reversed, so "max extent" is the OLDEST end.
    if (!_scroll.hasClients) return;
    // A failed older page waits for «إعادة المحاولة» (ChatCubit.olderFailed).
    if (_cubit.olderFailed) return;
    if (_scroll.position.pixels >= _scroll.position.maxScrollExtent - 200) {
      _cubit.loadOlder();
    }
  }

  /// Sends what the box holds: the words, the waiting photograph, or both in one message (J-3).
  /// Both come back if the send fails, unless something new was typed or picked meanwhile; why it
  /// failed is the cubit's to say ([_say]).
  Future<void> _send() async {
    if (_sendingPhoto) return;
    final String text = _composer.text.trim();
    final File? photo = _pendingPhoto;
    if (text.isEmpty && photo == null) return;
    // A message or a photo sent: Nafath first (0498; the owner, 20 Nov 2026: «to message anyone you have to verify through
    // nafath first»). Before the composer is cleared, so what was typed stays when the sheet is closed unverified.
    if (!await requireNafath(context) || !mounted) return;
    _composer.clear();
    setState(() {
      _pendingPhoto = null;
      _sendingPhoto = photo != null;
    });
    _refreshCanSend();

    final bool ok = await _cubit.send(
      chatId: widget.chatId,
      senderPhone: widget.myPhone,
      recipientPhone: widget.otherPhone,
      text: text,
      photo: photo,
    );

    if (!mounted) return;
    // Refused because the advert closed (0448): the room closes at once, and says so with what was not sent, which can be
    // copied, because the box that held it gives way to the notice.
    final bool closedNow = !ok && _cubit.takeAdvertClosed(widget.chatId);
    if (closedNow) _refusalsHeard++;
    setState(() {
      _sendingPhoto = false;
      if (!ok && photo != null) _pendingPhoto ??= photo;
      if (closedNow) _closedAs = ChatThreadModel.readOnly;
    });
    // Put the text back so a failed send does not lose what they typed —
    // unless they typed something NEW during the (possibly long, offline)
    // await, which restoring the old text would silently destroy.
    if (!ok && _composer.text.trim().isEmpty) _composer.text = text;
    _refreshCanSend();
    if (closedNow) _sayNotSent(text);
  }

  /// Goes by itself: a bar with an action otherwise stays until it is dismissed (`SnackBar.persist`), over the notice it repeats.
  void _sayNotSent(String text) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      key: const ValueKey<String>('chatNotSentClosed'),
      persist: false,
      duration: const Duration(seconds: 6),
      content: Text('$notSent: $_closedNotice'),
      action: text.isEmpty
          ? null
          : SnackBarAction(label: copyUnsent, onPressed: () => unawaited(Clipboard.setData(ClipboardData(text: text)))),
    ));
  }

  /// A photograph from the gallery, into the message box — not sent until the send button.
  /// Picking again replaces the one waiting.
  Future<void> _pickPhoto() async {
    if (_sendingPhoto) return;
    final XFile? picked = await (widget.pickPhoto ??
        () => ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 2000, imageQuality: 85))();
    if (picked == null || !mounted) return;
    setState(() => _pendingPhoto = File(picked.path));
    _refreshCanSend();
  }

  /// What one action in this room failed with — a send, an older page, the content filter's reason — said once, as it happens. The cubit
  /// records it in the room's state ([ChatRoomState.error]); nothing else
  /// draws it.
  void _say(BuildContext context, ChatStates state) {
    final String? error = (state as ChatRoomState).error;
    if (error == null) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(error)));
  }

  /// Whether [state] is this conversation's. A room under another room hears
  /// that room's states (ChatRoomState.chatId) and draws none of them.
  bool _isMine(ChatStates state) => state is ChatRoomState && state.chatId == widget.chatId;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      // White chrome like the rest of the app, and the other party's avatar
      // beside their name — a conversation screen whose header is just a
      // string could be with anybody.
      appBar: AppBar(
        backgroundColor: AppTheme.surface,
        surfaceTintColor: AppTheme.surface,
        elevation: 0,
        foregroundColor: AppTheme.textPrimary,
        titleSpacing: 0,
        // A tap on who this is opens their public profile, reached through this thread (S-C1, the door `by-thread`: answered only
        // to a party of it, and to nobody for a blocked pair).
        title: InkWell(
          key: const ValueKey<String>('chatHeaderProfile'),
          onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
            builder: (_) => PublicProfilePage(door: ProfileDoor.thread, thing: widget.chatId),
          )),
          child: Row(
            children: <Widget>[
              // Their picture once the thread's read has named it (the room is handed a name and an
              // account, never an address); the first letter of their name until then, and for
              // someone with no picture.
              _PersonAvatar(key: const ValueKey<String>('chatHeaderAvatar'), name: _otherName, imageUrl: _otherImageUrl, size: 34.r),
              SizedBox(width: 10.w),
              Expanded(
                child: Text(
                  _otherName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 16.r,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.textPrimary,
                  ),
                ),
              ),
            ],
          ),
        ),
        actions: <Widget>[
          ModerationMenu(
            // Reported and blocked by account, which is what [otherPhone]
            // holds; the menu hides itself for anything that is not one.
            authorPhone: '',
            authorId: widget.otherPhone,
            authorName: _otherName,
            kind: ReportedContentKind.chatMessage,
            contentId: widget.chatId,
            // One-to-one chat is the surface Apple probes hardest on 1.2, and
            // the moderator needs the thread id to read what was actually sent.
            // The site's sentence; no phone — the report names both parties
            // already, and a summary is kept as it was written.
            contentSummary: 'محادثة مع $_otherName',
            onBlocked: () => Navigator.of(context).maybePop(),
          ),
        ],
      ),
      body: BlocListener<ChatCubit, ChatStates>(
        listenWhen: (_, s) => _isMine(s) && (s as ChatRoomState).error != null,
        listener: _say,
        child: Column(
          children: [
            // ONE card at the top (owner, 13 Nov 2026): what this conversation is about (0436; a tap opens it) and, under it in the
            // same card, the property deal (S-A): the publisher's question, the wait, the other person's question, or what came of it.
            // No deal is offered to an account that is gone (0435 voided any proposal naming it when it left), and none is drawn
            // while the keyboard is up; the first row stays.
            DealStrip(
              cubit: _deals,
              otherName: _otherName,
              hidden: _keyboardUp || _otherGone,
              // The keyboard alone: an account that is gone is offered no deal, and its wait is not said (0435 voided it).
              keyboardUp: _keyboardUp && !_otherGone,
              header: _about == null ? null : ChatAboutBand(
                      thread: _about!, onTap: _openAdvert, onOfferTap: _openOffer, onMilestonesTap: _openMilestones),
              aboutAdvertId: _about?.advertId,
              closedLine: _closedLine,
              agreed: _closedAs == ChatThreadModel.agreed,
              deals: !_readOnly,
            ),
            // «تم إلغاء هذا المشروع», to both sides, above the messages.
            if (_projectCancelled) const ProjectCancelledBanner(),
            Expanded(
              child: BlocBuilder<ChatCubit, ChatStates>(
                buildWhen: (_, s) => _isMine(s),
                builder: (context, state) {
                  if (state is! ChatRoomState) {
                    return const SizedBox.shrink();
                  }
                  if (state.loading && state.messages.isEmpty) {
                    return const _MessageSkeleton();
                  }
                  // A conversation closed to the user, with nothing in it:
                  // why, where the invitation to write would be.
                  if (_closedEmpty(state)) {
                    return AppEmptyState(
                      icon: Icons.block,
                      title: state.notice!,
                      tone: EmptyStateTone.error,
                    );
                  }
                  // Nobody to write to: the empty room says so, rather than inviting a first message.
                  if (_otherGone && state.messages.isEmpty) {
                    return const AppEmptyState(icon: Icons.person_off_outlined, title: goneNotice, tone: EmptyStateTone.error);
                  }
                  // Closed with nothing in it: the same, rather than inviting a first message nobody can send.
                  if (_readOnly && state.messages.isEmpty) {
                    return AppEmptyState(icon: Icons.lock_outline, title: _closedNotice, tone: EmptyStateTone.error);
                  }
                  // An ended hire's rating (R3) is offered even in a conversation with nothing in it.
                  if (state.messages.isEmpty && _rateOn == null) {
                    return _empty();
                  }
                  return _messageList(state);
                },
              ),
            ),
            // What the live window says, for as long as it holds — an outage,
            // or why the conversation ended — and the composer while the
            // conversation is open.
            BlocBuilder<ChatCubit, ChatStates>(
              buildWhen: (_, s) => _isMine(s),
              builder: (BuildContext context, ChatStates state) {
                final ChatRoomState? room = _isMine(state) ? state as ChatRoomState : null;
                final String? notice = room?.notice;
                final bool ended = room?.ended ?? false;
                // An empty room with nobody in it says so in its middle; one with messages, here, under them.
                final bool goneHere = _otherGone && !ended && (room?.messages.isNotEmpty ?? false);
                // The same for a chat closed with its advert; an account that is gone is said first, as the server refuses it
                // first (0448).
                final bool closedHere = _readOnly && !_otherGone && !ended && (room?.messages.isNotEmpty ?? false);
                return Column(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    if (notice != null && !_closedEmpty(room!)) _RoomNotice(text: notice, last: ended || _otherGone || _readOnly),
                    if (goneHere) const _RoomNotice(key: ValueKey<String>('chatGoneNotice'), text: goneNotice, last: true),
                    if (closedHere) _RoomNotice(key: const ValueKey<String>('chatClosedNotice'), text: _closedNotice, last: true),
                    if (!ended && !_otherGone && !_readOnly) _composerBar(),
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }

  /// Ended with no message to show: the body says why, and nothing else does.
  bool _closedEmpty(ChatRoomState state) => state.ended && state.notice != null && state.messages.isEmpty;

  Widget _empty() => const AppEmptyState(
        icon: Icons.forum_outlined,
        title: 'ابدأ المحادثة برسالة',
        message: 'اكتب رسالتك في الأسفل — سيصل إشعار للطرف الآخر فورًا.',
      );

  Widget _messageList(ChatRoomState state) {
    // Reversed so new messages appear at the bottom without manual scrolling.
    final List<ChatMessageModel> ordered = state.messages.reversed.toList();
    final _Cards cards = _Cards.of(state.messages, endedHere: _endedHere, live: _plansLive && !state.ended, hireEnded: _hireEnded);
    // R3, at the foot of the conversation: the newest thing in it, under the last message.
    final int foot = _rateOn != null && !_otherGone ? 1 : 0;

    return ListView.builder(
      controller: _scroll,
      reverse: true,
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 12.h),
      itemCount: foot + ordered.length + (state.loadingOlder || state.olderFailed ? 1 : 0),
      itemBuilder: (context, at) {
        if (at < foot) return ChatRateCard(otherName: _otherName, busy: _rating, onRate: () => unawaited(_rate()));
        final int index = at - foot;
        if (index >= ordered.length && !state.loadingOlder) {
          return ListEndFooter(
            loading: false,
            completed: false,
            error: 'تعذر تحميل الرسائل الأقدم',
            onRetry: _cubit.loadOlder,
          );
        }
        if (index >= ordered.length) {
          return Padding(
            padding: EdgeInsets.all(12.r),
            child: Center(
              child: SizedBox(
                width: 20.r,
                height: 20.r,
                child: CircularProgressIndicator(strokeWidth: 2, color: MyStyles.c2),
              ),
            ),
          );
        }
        return _bubble(ordered[index], cards);
      },
    );
  }

  Widget _bubble(ChatMessageModel message, _Cards cards) {
    final bool mine = message.isMine(widget.myPhone);
    final me = _users()?.currentUserModel;
    final MessageAsk? ask = message.ask;
    // A milestones card (design D): an answer or a withdrawal is a line across the chat, a request a card on its sender's side.
    if (ask != null && ask.isEnd) return MilestoneEndLine(key: ValueKey<String>('chatRow-${message.id}'), messageId: message.id, ask: ask);
    final Widget avatar = _PersonAvatar(
      key: ValueKey<String>('chatAvatar-${message.id}'),
      name: mine ? (me?.name ?? '') : _otherName,
      imageUrl: mine ? (me?.imageUrl ?? '') : _otherImageUrl,
      size: 30.r,
    );
    // The hire's card of the accepted offer's milestones (0503), on its sender's side; it opens the milestones page.
    final OfferMilestones? offer = message.offerMilestones;
    if (offer != null) {
      return _MessageRow(
        key: ValueKey<String>('chatRow-${message.id}'),
        mine: mine,
        avatar: avatar,
        child: OfferMilestonesCard(
          messageId: message.id,
          card: offer,
          today: riyadhToday(),
          time: _time(message.sentAt),
          onTap: () => unawaited(_openMilestones()),
        ),
      );
    }
    if (ask != null) {
      return _MessageRow(
        key: ValueKey<String>('chatRow-${message.id}'),
        mine: mine,
        avatar: avatar,
        child: MilestoneAskCard(
          messageId: message.id,
          ask: ask,
          state: cards.stateOf(ask),
          otherName: _otherName,
          thisYear: riyadhDate().year,
          today: riyadhDate(),
          time: _time(message.sentAt),
          actions: cards.carriesButtons(message.id, ask),
          busy: _planBusy != null,
          onAccept: () => unawaited(_acceptAsk(ask)),
          onReject: () => unawaited(_refuseAsk(ask)),
          onWithdraw: () => unawaited(_withdrawAsk(ask)),
        ),
      );
    }

    // Side follows who sent it, and the sender's picture sits beside it (_MessageRow)...
    return _MessageRow(
      key: ValueKey<String>('chatRow-${message.id}'),
      mine: mine,
      avatar: avatar,
      child: Container(
        key: ValueKey<String>('chatBubble-${message.id}'),
        constraints: BoxConstraints(maxWidth: 280.w),
        // A photo fills its bubble to the edges; the wide text padding around
        // one read as a picture in a frame.
        padding: message.hasImage ? EdgeInsets.all(5.r) : EdgeInsets.symmetric(horizontal: 14.w, vertical: 10.h),
        decoration: BoxDecoration(
          // An incoming bubble was pure white on a pure white page, with no
          // border and no shadow — invisible except for the text inside it.
          color: mine ? MyStyles.c2 : const Color(0xFFF1F3F2),
          border: mine ? null : Border.all(color: Colors.black.withValues(alpha: 0.05)),
          // Directional, not physical: the *side* a bubble sits on is chosen
          // with `AlignmentDirectional` (_MessageRow), so the clipped corner that
          // points back at its sender, the one beside the sender's picture, has
          // to follow the same axis. Naming bottomLeft/bottomRight put the tail
          // on the wrong corner as soon as the app started resolving RTL. Under
          // it the sender's own bubbles start from the right (reversed for
          // Arabic; owner, 12 Nov 2026), so their corner is the START one and
          // the other party's the END one. See the `locale:` note in `main.dart`.
          borderRadius: BorderRadiusDirectional.only(
            topStart: Radius.circular(14.r),
            topEnd: Radius.circular(14.r),
            bottomStart: Radius.circular(mine ? 2.r : 14.r),
            bottomEnd: Radius.circular(mine ? 14.r : 2.r),
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            if (message.hasImage) ...<Widget>[
              GestureDetector(
                // The same pinch-zoom viewer the rest of the app opens photos
                // in — a crack is examined here exactly like on a request.
                onTap: () => SitePhotoViewer.open(
                  context,
                  urls: <String>[message.imageUrl],
                ),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(10.r),
                  child: RemoteImage(
                    url: message.imageUrl,
                    width: 210.w,
                    height: 210.w,
                    backgroundColor: mine ? Colors.black12 : AppTheme.tint,
                  ),
                ),
              ),
              SizedBox(height: 2.h),
            ],
            // ...but text direction follows the content, so an English
            // message still reads correctly inside an Arabic screen.
            if (message.text.isNotEmpty)
              Padding(
                // Restores the text inset a photo bubble's tight padding took.
                padding: message.hasImage ? EdgeInsetsDirectional.only(start: 6.w, end: 6.w) : EdgeInsets.zero,
                child: Text(
                  message.text,
                  textDirection: _directionOf(message.text),
                  style: MyStyles.textsmall.copyWith(
                    color: mine ? Colors.white : Colors.black87,
                  ),
                ),
              ),
            SizedBox(height: 2.h),
            Padding(
              padding: message.hasImage ? EdgeInsetsDirectional.only(start: 6.w, bottom: 2.h) : EdgeInsets.zero,
              child: Text(
                _time(message.sentAt),
                style: TextStyle(
                  fontSize: 9.r,
                  color: mine ? Colors.white70 : Colors.black45,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// The waiting photograph, above the words, with «×» to take it out of the box.
  Widget _pendingPhotoPreview(File photo) {
    return Padding(
      padding: EdgeInsetsDirectional.only(start: 48.w, bottom: 6.h),
      child: Align(
        alignment: AlignmentDirectional.centerStart,
        child: Stack(
          clipBehavior: Clip.none,
          children: <Widget>[
            ClipRRect(
              borderRadius: BorderRadius.circular(10.r),
              child: Image.file(
                photo,
                key: const ValueKey<String>('chat-pending-photo'),
                width: 72.r,
                height: 72.r,
                fit: BoxFit.cover,
                cacheWidth: 216,
                errorBuilder: (BuildContext _, Object __, StackTrace? ___) => Container(
                  width: 72.r,
                  height: 72.r,
                  color: MyStyles.c1,
                  child: Icon(Icons.image_outlined, size: 24.r, color: MyStyles.c2),
                ),
              ),
            ),
            PositionedDirectional(
              top: -8.r,
              end: -8.r,
              child: Material(
                color: Colors.black87,
                shape: const CircleBorder(),
                child: IconButton(
                  tooltip: 'إزالة الصورة',
                  visualDensity: VisualDensity.compact,
                  constraints: BoxConstraints.tightFor(width: 28.r, height: 28.r),
                  padding: EdgeInsets.zero,
                  onPressed: _sendingPhoto
                      ? null
                      : () {
                          setState(() => _pendingPhoto = null);
                          _refreshCanSend();
                        },
                  icon: Icon(Icons.close, size: 16.r, color: Colors.white),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _composerBar() {
    final File? pending = _pendingPhoto;
    return Container(
      color: Colors.white,
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 8.h),
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            if (pending != null) _pendingPhotoPreview(pending),
            Row(
              children: [
                // P1 (design D): milestones and the close, on a project's chat whose hire is under way only.
                if (_plansLive)
                  IconButton(
                    key: const ValueKey<String>('chatPlanPlus'),
                    tooltip: 'المراحل وإغلاق المشروع',
                    onPressed: _planBusy == null ? () => unawaited(_plus()) : null,
                    icon: Icon(Icons.add_circle_outline, size: 24.r, color: MyStyles.c2),
                  ),
                IconButton(
                  tooltip: 'إرفاق صورة',
                  onPressed: _sendingPhoto ? null : _pickPhoto,
                  // The send button shows the photograph going up; this one only waits.
                  icon: Icon(Icons.photo_camera_outlined, size: 22.r, color: MyStyles.c2),
                ),
                Expanded(
                  child: TextField(
                    controller: _composer,
                    minLines: 1,
                    maxLines: 4,
                    // The server refuses a message over 4000 characters (chat-routes.ts); the site's box
                    // stops there too (main2's sweep, rule 1).
                    maxLength: kMaxChatMessageChars,
                    maxLengthEnforcement: MaxLengthEnforcement.enforced,
                    textInputAction: TextInputAction.send,
                    onSubmitted: (_) => _send(),
                    decoration: InputDecoration(
                      hintText: 'اكتب رسالتك',
                      counterText: '',
                      hintStyle: MyStyles.textsmall.copyWith(color: Colors.black38),
                      filled: true,
                      fillColor: MyStyles.c1.withValues(alpha: 0.4),
                      contentPadding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 10.h),
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(20.r),
                        borderSide: BorderSide.none,
                      ),
                    ),
                  ),
                ),
                SizedBox(width: 6.w),
                // Dims and shrinks slightly while there is nothing to send.
                AnimatedScale(
                  scale: _canSend ? 1 : 0.9,
                  duration: AppMotion.fast,
                  curve: AppMotion.enter,
                  child: AnimatedOpacity(
                    opacity: _canSend ? 1 : 0.45,
                    duration: AppMotion.fast,
                    child: CircleAvatar(
                      radius: 20.r,
                      backgroundColor: MyStyles.c2,
                      child: IconButton(
                        tooltip: 'إرسال',
                        icon: _sendingPhoto
                            ? SizedBox(
                                width: 16.r,
                                height: 16.r,
                                child: const CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                              )
                            : Icon(Icons.send, size: 18.r, color: Colors.white),
                        onPressed: _canSend && !_sendingPhoto ? _send : null,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  /// First strong character decides direction.
  TextDirection _directionOf(String text) {
    for (final int rune in text.runes) {
      if (rune >= 0x0600 && rune <= 0x06FF) return TextDirection.rtl;
      if ((rune >= 0x41 && rune <= 0x5A) || (rune >= 0x61 && rune <= 0x7A)) {
        return TextDirection.ltr;
      }
    }
    return TextDirection.rtl;
  }

  String _time(DateTime at) {
    final String h = at.hour.toString().padLeft(2, '0');
    final String m = at.minute.toString().padLeft(2, '0');
    return '$h:$m';
  }
}

/// What the room's live window says: an outage, until messages come again, or
/// why the conversation ended — the site's room draws it in the same place.
class _RoomNotice extends StatelessWidget {
  const _RoomNotice({super.key, required this.text, required this.last});

  final String text;

  /// Nothing below it — the conversation ended and the composer is gone — so it
  /// keeps clear of the system's bottom inset itself.
  final bool last;

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      bottom: last,
      child: Container(
        width: double.infinity,
        margin: EdgeInsets.fromLTRB(12.w, 4.h, 12.w, last ? 12.h : 4.h),
        padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 10.h),
        decoration: BoxDecoration(
          color: Colors.red.shade50,
          border: Border.all(color: Colors.red.shade200),
          borderRadius: BorderRadius.circular(12.r),
        ),
        child: Text(
          text,
          style: TextStyle(fontSize: 13.r, color: Colors.red.shade700),
        ),
      ),
    );
  }
}

/// Placeholder bubbles while the first page of a conversation loads.
///
/// Alternating sides and widths so it reads as a conversation arriving rather
/// than as a list of identical grey bars.
class _MessageSkeleton extends StatelessWidget {
  const _MessageSkeleton();

  static const List<bool> _sides = <bool>[false, true, false, false, true];
  static const List<double> _widths = <double>[0.55, 0.4, 0.7, 0.35, 0.6];

  @override
  Widget build(BuildContext context) {
    final double maxWidth = MediaQuery.sizeOf(context).width;

    return ShimmerScope(
      child: ListView.builder(
        reverse: true,
        physics: const NeverScrollableScrollPhysics(),
        padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 12.h),
        itemCount: _sides.length,
        itemBuilder: (BuildContext context, int index) => Align(
          alignment: _sides[index] ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart,
          child: Padding(
            padding: EdgeInsets.symmetric(vertical: 5.h),
            child: SkeletonBox(
              width: maxWidth * _widths[index],
              height: 40.h,
              radius: 14.r,
            ),
          ),
        ),
      ),
    );
  }
}

/// One message's row (owner, 12 Nov 2026: «the chat messages should be reversed as of Arabic, and put the avatar image beside each
/// message»): the bubble on its sender's side and the sender's picture beside it, at the screen's edge. What this person writes
/// starts from the right of an Arabic screen and what the other party writes ends on the left; both are chosen with
/// `AlignmentDirectional`, never `Alignment`, so the rule follows the app's direction and not a side of the glass.
class _MessageRow extends StatelessWidget {
  const _MessageRow({super.key, required this.mine, required this.avatar, required this.child});

  final bool mine;
  final Widget avatar;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final Widget bubble = Flexible(child: child);
    final Widget gap = SizedBox(width: 6.w);

    return Padding(
      padding: EdgeInsets.symmetric(vertical: 4.h),
      child: Align(
        alignment: mine ? AlignmentDirectional.centerStart : AlignmentDirectional.centerEnd,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          // The picture sits at the bubble's foot, where its clipped corner points.
          crossAxisAlignment: CrossAxisAlignment.end,
          children: mine ? <Widget>[avatar, gap, bubble] : <Widget>[bubble, gap, avatar],
        ),
      ),
    );
  }
}

/// A person in a circle: their picture when they have one, else the first letter of their name (a person glyph for no name,
/// or a name that is really a number).
class _PersonAvatar extends StatelessWidget {
  const _PersonAvatar({super.key, required this.name, required this.imageUrl, required this.size});

  final String name;

  /// `''` for no picture.
  final String imageUrl;
  final double size;

  /// First non-space character, or a person glyph when the name is empty or is
  /// really just a phone number.
  String? get _initial {
    final String trimmed = name.trim();
    if (trimmed.isEmpty) return null;
    final String first = trimmed.characters.first;
    return RegExp(r'[0-9+]').hasMatch(first) ? null : first;
  }

  @override
  Widget build(BuildContext context) {
    if (imageUrl.isNotEmpty) {
      return ClipOval(
        child: RemoteImage(url: imageUrl, width: size, height: size, fallbackIcon: Icons.person, backgroundColor: AppTheme.tint),
      );
    }
    final String? initial = _initial;

    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(color: AppTheme.tint, shape: BoxShape.circle),
      alignment: Alignment.center,
      child: initial == null
          ? Icon(Icons.person, size: size * 0.56, color: AppTheme.accent)
          : Text(
              initial,
              style: TextStyle(
                fontSize: size * 0.44,
                fontWeight: FontWeight.bold,
                color: AppTheme.accent,
              ),
            ),
    );
  }
}

/// What the room's offer row opens ([chatOfferLabel]; the owner, 17 Nov 2026, first-hand: «… the new one below it should navigate
/// to the contractor offer card»), read on tap, the way a notice opens a project: to the contractor, «عرضي على هذا المشروع» over
/// the board's row (D2); to the project's customer, their own project (D10) on «العرض المقبول» once this contractor is the hire,
/// and before that on «العروض على هذا المشروع» with this contractor's offer in view ([otherKey], the account the room is with).
/// Null where the row draws nothing, and where the project cannot be read now (gone, or no longer theirs) or is taken down: D10 reads a
/// standing takedown to its owner since 0511, to be replaced, and a taken-down project has no offers to open.
Future<Widget?> resolveChatOffer(BuildContext context, ChatThreadModel thread, String otherKey) async {
  final ChatAbout? about = thread.about;
  if (chatOfferLabel(thread).isEmpty || about is! ChatAboutRequest || !isApiId(thread.advertId)) return null;
  final UsersCubit users = context.read<UsersCubit>();
  if (about.mine) {
    final AskedService? mine = await users.mineDetailById(thread.advertId);
    if (mine == null || mine.takenDown) return null;
    return about.hire.isEmpty
        ? ProjectOffersPage(askedService: mine, focusContractorId: otherKey)
        : AcceptedOfferPage(askedService: mine);
  }
  final AskedService? project = await users.loadBoardProject(thread.advertId);
  return project == null ? null : MyQuotePage(askedService: project);
}

/// What the room knows of each milestones request from the cards it holds (oldest first): its newest card, and how it ended. A
/// card is read once, so one read before its answer still says open; the answer's card, or this room's own step, says it ended.
class _Cards {
  _Cards._(this._newest, this._ends, this._live, this._hireEnded);

  /// [hireEnded]: the project closed, finished or cancelled — a request still open then is over ([AskState.ended]).
  factory _Cards.of(List<ChatMessageModel> messages,
      {required Map<String, AskState> endedHere, required bool live, bool hireEnded = false}) {
    final Map<String, String> newest = <String, String>{};
    final Map<String, AskState> ends = <String, AskState>{...endedHere};
    for (final ChatMessageModel m in messages) {
      final MessageAsk? ask = m.ask;
      if (ask == null) continue;
      newest[ask.id] = m.id;
      final AskState? end = switch (ask.step) {
        AskStep.accepted => AskState.accepted,
        AskStep.rejected => AskState.rejected,
        AskStep.withdrawn => AskState.withdrawn,
        _ => ask.state == AskState.open ? null : ask.state,
      };
      if (end != null) ends[ask.id] = end;
    }
    return _Cards._(newest, ends, live, hireEnded);
  }

  final Map<String, String> _newest;
  final Map<String, AskState> _ends;
  final bool _live;
  final bool _hireEnded;

  AskState stateOf(MessageAsk ask) {
    final AskState state = _ends[ask.id] ?? ask.state;
    return state == AskState.open && _hireEnded ? AskState.ended : state;
  }

  /// Only the newest card of a request still open carries its buttons, in a chat whose hire is under way.
  bool carriesButtons(String messageId, MessageAsk ask) =>
      _live && ask.latest && _newest[ask.id] == messageId && stateOf(ask) == AskState.open;
}
