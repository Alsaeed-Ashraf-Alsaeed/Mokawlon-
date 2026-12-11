// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../data.dart';
import '../../data/api/api_client.dart';
import '../../data/api/api_messages.dart';
import '../../data/api/photo_uploads.dart';
import '../../data/models/asked_service_model.dart';
import '../../data/models/company_model.dart';
import '../../data/projects/project_schema.dart';
import '../../data/projects/project_type_search.dart';
import '../../data/projects/request_draft_rules.dart';
import '../../data/projects/trades_follow_type.dart';
import '../widgets/notifications/arabic_relative_time.dart' show arabicCounted;
import '../../logic/moderation/content_filter.dart';
import '../../logic/session/signed_in.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../../styles/my_style.dart';
import '../widgets/properties/location_picker.dart';
import '../widgets/place_picker.dart';
import '../widgets/custom_textformfield.dart';
import '../widgets/number_box_fit.dart';
import '../widgets/home/profile_section.dart';
import '../widgets/marked_field.dart';
import '../widgets/properties/spec_field_input.dart';
import '../widgets/quotes/riyal_amount_box.dart' show RiyalAmountFormatter;
import '../widgets/request/site_photos.dart';
import '../widgets/request/trade_picker.dart';
import '../widgets/reviews/review_words_limit.dart' show CodePointLimit;
import '../widgets/nafath/nafath_guard.dart';

/// Field ceilings: the API's draft schema (request-routes.ts), held in
/// `request_draft_rules.dart`, where a test reads them out of the route.
class _Limits {
  const _Limits._();

  static const int trades = kRequestMaxTrades;
}

/// The notice a restored draft opens with, on step 1 only (pathwalk F-sweep F11), beside its «تجاهل».
const String kRequestDraftRestored = 'استعدنا مسودة طلبك غير المنشور';

/// Publishing — or editing — one project request: a six-step wizard.
///
/// ## Why this replaced a bottom sheet
///
/// The sheet asked six things: a paragraph, some trades, two budget numbers, a
/// maps link and an urgency switch. A contractor reading the result could not
/// price it, so they phoned — and the offers that came back were guesses.
/// `data/projects/project_schema.dart` is the answer to that, and thirty-five
/// questions is not a thing a bottom sheet can ask.
///
/// It is also the same move `listing_form_page.dart` made for the marketplace,
/// and the mechanics here are that file's, deliberately, down to the two traps
/// its header documents:
///
/// * **Every answer lives in this `State`.** `PageView` disposes off-screen
///   pages, so a controller or a map held inside a step widget loses its
///   contents the moment the customer moves two steps away.
/// * **`NeverScrollableScrollPhysics`.** Navigation is the buttons only,
///   because a swipe would skip the per-step validation gate.
///
/// ## Editing
///
/// The same page serves both. `editAskedServiceDetails` could only rewrite the
/// paragraph and the photos, so a customer who picked the wrong city or the
/// wrong budget had to delete the request and lose its offers. Passing
/// [existing] opens the whole thing for editing — see `_submit`, which refuses
/// to touch a request that already carries offers without asking first.
/// Guideline 1.2 on a project: every free-text answer, not only the description — a catalogue
/// `text` field is published under the project as the paragraph is. The site's RequestForm has
/// always checked them all; the app checked the description alone (main2's parity sweep, rule 6).
String? requestTextRejection(String details, Map<String, dynamic> specs) =>
    ContentFilter.rejectionReasonForAll(<String?>[details, ...specs.values.whereType<String>()]);

class RequestFormPage extends StatefulWidget {
  const RequestFormPage({
    super.key,
    required this.cubit,
    required this.user,
    this.existing,
    this.initialDetails,
    this.initialBudgetMin = 0,
    this.initialBudgetMax = 0,
    this.initialServices = const <String>[],
    this.initialInspiration = const <String>[],
    this.inspirationSource,
  });

  final UsersCubit cubit;
  final UserModel user;

  /// The request being edited, or null when publishing a new one.
  final AskedService? existing;

  /// A starting text and budget range the form opens with, for a caller that
  /// already knows them, so the customer does not retype them.
  final String? initialDetails;
  final num initialBudgetMin;
  final num initialBudgetMax;
  final List<String> initialServices;

  /// Reference photos carried in from a دفتر أفكار.
  final List<String> initialInspiration;
  final String? inspirationSource;

  @override
  State<RequestFormPage> createState() => _RequestFormPageState();
}

class _RequestFormPageState extends State<RequestFormPage> {
  static const List<String> _stepTitles = <String>[
    'نوع المشروع',
    'تفاصيل العمل',
    'الموقع والوصول',
    'التوقيت',
    'التعاقد والميزانية',
    'الوصف والصور',
  ];

  /// Which catalogue section each step renders, or -1 for the steps that ask
  /// their own questions. Keeps `_validateStep` and the body in step with one
  /// another rather than repeating the mapping in two switches.
  static const List<int> _sectionOfStep = <int>[-1, 0, 1, 2, 3, -1];

  final PageController _pager = PageController();
  int _step = 0;

  // Step 1 — what kind of work, and what the contract covers.
  ProjectFamily _family = ProjectFamily.build;

  /// «ابحث عن الخدمة» on step 1 ([searchProjectTypes]).
  final TextEditingController _typeSearch = TextEditingController();
  String? _typeKey;
  ProjectScope? _scope;

  // Steps 2-5 — the generated answers.
  final Map<String, dynamic> _specs = <String, dynamic>{};

  // Step 3 — where.
  String _city = '';
  late final TextEditingController _locationUrl;

  /// The pin and the pasted link, as the property form's map step holds them
  /// ([PropertyLocationPicker]); [_locationUrl] mirrors the link for the draft and the checks.
  late final PropertyLocation _location;

  // Step 5 — the money and who it is for.
  late final TextEditingController _budgetMin;
  late final TextEditingController _budgetMax;
  List<String> _services = <String>[];
  bool _isUrgent = false;

  // Step 6 — how it reads.
  late final TextEditingController _details;
  late List<PickedPhoto> _images;
  late List<PickedPhoto> _inspiration;

  bool _busy = false;

  /// Photos still uploading in each gallery ([SitePhotoPicker.onUploadingChanged]): the save waits for them.
  int _uploadingSite = 0;
  int _uploadingInspiration = 0;
  bool get _photosUploading => _uploadingSite + _uploadingInspiration > 0;


  /// A refusal that names no field: the network, a duplicate project, a 400 about the body as a
  /// whole. Every problem a field can own is a [RequestProblem] instead, drawn on that field.
  String? _error;

  /// The highest step whose problems are drawn: a step's are shown once «التالي» was pressed on it,
  /// and every step's once «انشر طلبك» was. Computed from the answers on every build, so a problem
  /// fixed is gone the moment it is fixed, and a step not reached yet is never red.
  int _shownThrough = -1;

  /// What the server refused, each beside the value its field held then: shown until that value
  /// changes, so the field stays red with the server's reason until the customer touches it.
  final List<({RequestProblem problem, String snapshot})> _serverProblems =
      <({RequestProblem problem, String snapshot})>[];

  /// The galleries whose copy failed at the last publish: a photograph there that is still held by
  /// its address alone is then a problem on that gallery. Cleared at each publish, which tries again.
  final Set<RequestField> _uncopied = <RequestField>{};

  /// The problems drawn this build, read by every frame.
  List<RequestProblem> _shownNow = const <RequestProblem>[];

  /// One key per frame, so a tap on a problem can scroll to its field.
  final Map<String, GlobalKey> _frames = <String, GlobalKey>{};
  final FocusNode _detailsFocus = FocusNode(debugLabel: 'request-details');
  final FocusNode _budgetMinFocus = FocusNode(debugLabel: 'request-budget-min');
  final FocusNode _budgetMaxFocus = FocusNode(debugLabel: 'request-budget-max');

  /// Set once a draft has been offered back, so the notice does not reappear
  /// every time the customer steps backwards.
  bool _draftRestored = false;

  /// Set once the project is sent. The draft is cleared then, and the page's
  /// close must not write the sent form back as a draft (walk, 8 Nov: the next
  /// «انشر مشروعك» offered the project just posted as «مسودة طلبك غير المنشور»).
  bool _sent = false;

  bool get _isEditing => widget.existing != null;

  /// An edit of a project the moderators refused or took down (the only edit there is, 0511): its save makes a NEW project and
  /// sends it to them ([RequestFormRejectedEdit]).
  bool get _resubmits => widget.existing?.status == AskedServiceStatus.rejected || (widget.existing?.takenDown ?? false);

  ProjectTypeSpec? get _typeSpec =>
      _typeKey == null ? null : kProjectTypes[_typeKey];

  /// Who is signed in on this build, or `''` when nobody is — see
  /// [SignedIn.phone], which never throws. The draft store keys off it.
  static String get _sessionPhone => SignedIn.phone;

  @override
  void initState() {
    super.initState();
    final AskedService? existing = widget.existing;

    _details = TextEditingController(
        text: existing?.serviceDetails ?? widget.initialDetails ?? '');
    _locationUrl = TextEditingController(text: existing?.locationUrl ?? '');
    _location = PropertyLocation(
      lat: existing?.lat,
      lng: existing?.lng,
      locationUrl: existing?.locationUrl ?? '',
    );
    _budgetMin = TextEditingController(
        text: requestBudgetBoxText(existing?.budgetMin ?? widget.initialBudgetMin));
    _budgetMax = TextEditingController(
        text: requestBudgetBoxText(existing?.budgetMax ?? widget.initialBudgetMax));

    if (existing != null) {
      final ProjectTypeSpec? stored = kProjectTypes[existing.projectType];
      // A type the form no longer offers («توفير عمالة», legal issue 19; «نظافة ومكافحة حشرات», split on 20 Nov) is not kept: the
      // server refuses it (0575, `project_type_retired`), so the customer picks again, in its family, as for a type this build
      // does not know.
      if (stored != null) _family = stored.family;
      if (stored != null && stored.offered) {
        _typeKey = existing.projectType;
        // Only trust the stored scope when the type is one this build offers;
        // otherwise the pair is meaningless and the customer picks again.
        if (existing.contractScope.isNotEmpty) {
          _scope = projectScopeFrom(existing.contractScope);
        }
      }
      _specs.addAll(existing.specs);
      // Checked against the type, as a draft is: the old form could publish another type's trades. A trade the app no longer
      // offers («عامل») is left out: the server refuses it (`trade_retired`).
      _services = tradesFromSaved(
          saved: existing.services.where((String t) => !isRetiredTrade(t)).toList(), type: kProjectTypes[_typeKey], max: _Limits.trades);
      _isUrgent = existing.isUrgent;
    } else {
      _services = widget.initialServices.where((String t) => !isRetiredTrade(t)).take(_Limits.trades).toList();
    }

    // Each photograph beside the upload behind it (H4g-2): what an API edit
    // sends, null where a Firestore document or the migration knew an address
    // alone — and then the customer re-adds it, which the form says (H4a).
    _images = PickedPhoto.paired(existing?.images, existing?.siteUploadIds);
    _inspiration = PickedPhoto.paired(
        existing?.inspirationImages ?? widget.initialInspiration, existing?.inspirationUploadIds);
    _city = existing?.location ?? widget.user.location;
    // The 'الكل' sentinel is a filter value, not a place — an account holding
    // it must not leak it into a document the board filters on.
    _city = AllCities.spelled(_city);

    if (!_isEditing) _restoreDraft();
  }

  @override
  void dispose() {
    if (!_isEditing && !_sent) _saveDraft();
    _pager.dispose();
    _details.dispose();
    _locationUrl.dispose();
    _budgetMin.dispose();
    _budgetMax.dispose();
    _detailsFocus.dispose();
    _budgetMinFocus.dispose();
    _budgetMaxFocus.dispose();
    _typeSearch.dispose();
    super.dispose();
  }

  // ------------------------------------------------------------------ drafts

  static String _draftKey(String phone) => 'requestFormDraft|$phone';

  /// The sheet's key. Read once and deleted — see [_restoreDraft].
  static String _legacyDraftKey(String phone) => 'askServiceDraft|$phone';

  Map<String, dynamic> _draftJson() => <String, dynamic>{
        'savedAt': DateTime.now().toString(),
        'typeKey': _typeKey,
        'scope': _scope?.name,
        'specs': _specs,
        'city': _city,
        'locationUrl': _locationUrl.text,
        'lat': _location.lat,
        'lng': _location.lng,
        'budgetMin': _budgetMin.text,
        'budgetMax': _budgetMax.text,
        'services': _services,
        'isUrgent': _isUrgent,
        'details': _details.text,
        'images': _images.toDraft(),
        'inspiration': _inspiration.toDraft(),
      };

  Future<void> _saveDraft() async {
    final String phone = _sessionPhone;
    if (phone.isEmpty) return;
    // An empty form is not a draft worth keeping.
    if (_typeKey == null && _details.text.trim().isEmpty && _images.isEmpty) {
      return;
    }
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      await prefs.setString(_draftKey(phone), jsonEncode(_draftJson()));
    } catch (_) {
      // A draft that fails to persist must never break the form it shadows.
    }
  }

  Future<void> _clearDraft() async {
    final String phone = _sessionPhone;
    if (phone.isEmpty) return;
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      await prefs.remove(_draftKey(phone));
      await prefs.remove(_legacyDraftKey(phone));
    } catch (_) {}
  }

  /// Restores this form's draft, or migrates the sheet's one once.
  ///
  /// The migration is not politeness. Everyone mid-draft when this build lands
  /// holds a `askServiceDraft|` key and nothing else, and dropping it silently
  /// is exactly the loss the draft store was written to prevent — the header on
  /// the old one says so: a customer who loses a paragraph twice learns to type
  /// two words. The old shape has no type, no scope and no specs, so it
  /// restores as a half-filled form rather than a finished one, which is
  /// honest: those answers were never given.
  Future<void> _restoreDraft() async {
    final String phone = _sessionPhone;
    if (phone.isEmpty) return;

    Map<String, dynamic>? draft;
    bool migrated = false;
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      String? raw = prefs.getString(_draftKey(phone));
      if (raw == null) {
        raw = prefs.getString(_legacyDraftKey(phone));
        migrated = raw != null;
      }
      if (raw == null) return;

      final dynamic decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic>) return;
      final DateTime? savedAt =
          DateTime.tryParse((decoded['savedAt'] ?? '').toString());
      if (savedAt == null ||
          DateTime.now().difference(savedAt) > const Duration(days: 7)) {
        await prefs.remove(_draftKey(phone));
        await prefs.remove(_legacyDraftKey(phone));
        return;
      }
      // Taken over, so the next save writes the new shape and the old key never
      // resurfaces after the customer has moved on.
      if (migrated) await prefs.remove(_legacyDraftKey(phone));
      draft = decoded;
    } catch (_) {
      return;
    }
    if (!mounted) return;

    setState(() {
      final Map<String, dynamic> d = draft!;
      final String typeKey = (d['typeKey'] ?? '').toString();
      final ProjectTypeSpec? stored = kProjectTypes[typeKey];
      // A draft of a type the form no longer offers picks the type and its contract again, in its family, as an edit does
      // (legal issue 19).
      final bool retired = stored != null && !stored.offered;
      if (stored != null) _family = stored.family;
      if (stored != null && !retired) _typeKey = typeKey;
      final String scope = (d['scope'] ?? '').toString();
      if (scope.isNotEmpty && !retired) _scope = projectScopeFrom(scope);
      if (d['specs'] is Map) {
        _specs.addAll(Map<String, dynamic>.from(d['specs'] as Map));
      }
      final String city = AllCities.spelled((d['city'] ?? '').toString());
      if (city.isNotEmpty) _city = city;
      _locationUrl.text = (d['locationUrl'] ?? '').toString();
      _location.locationUrl = _locationUrl.text;
      if (d['lat'] is num && d['lng'] is num) {
        _location
          ..lat = (d['lat'] as num).toDouble()
          ..lng = (d['lng'] as num).toDouble();
      }
      _budgetMin.text = requestBudgetDraftText((d['budgetMin'] ?? '').toString());
      _budgetMax.text = requestBudgetDraftText((d['budgetMax'] ?? '').toString());
      // Checked against the restored type: the old form could save another type's trades.
      _services = tradesFromSaved(
          saved: _strings(d['services']).where((String t) => !isRetiredTrade(t)).toList(), type: kProjectTypes[_typeKey], max: _Limits.trades);
      _isUrgent = d['isUrgent'] == true;
      _details.text = (d['details'] ?? '').toString();
      _images = PickedPhoto.listFromDraft(d['images'], max: kMaxRequestImages);
      _inspiration = PickedPhoto.listFromDraft(d['inspiration'], max: kMaxRequestImages);
      _draftRestored = true;
    });
  }

  /// «تجاهل» on the restored draft: the form starts again as a new one, as it
  /// opens with no draft, and the draft is deleted. It used to hide the notice
  /// and keep every answer, so the next project went out with the last one's
  /// area, budget, trades, text and photographs (walk, 8 Nov).
  void _discardDraft() {
    setState(() {
      _draftRestored = false;
      _error = null;
      _shownThrough = -1;
      _serverProblems.clear();
      _family = ProjectFamily.build;
      _typeKey = null;
      _scope = null;
      _specs.clear();
      _city = AllCities.spelled(widget.user.location);
      _locationUrl.text = '';
      _location
        ..lat = null
        ..lng = null
        ..locationUrl = '';
      _budgetMin.text = requestBudgetBoxText(widget.initialBudgetMin);
      _budgetMax.text = requestBudgetBoxText(widget.initialBudgetMax);
      _services = widget.initialServices.where((String t) => !isRetiredTrade(t)).take(_Limits.trades).toList();
      _isUrgent = false;
      _details.text = widget.initialDetails ?? '';
      _images = PickedPhoto.paired(null, null);
      _inspiration = PickedPhoto.paired(widget.initialInspiration, null);
      _step = 0;
    });
    if (_pager.hasClients) _pager.jumpToPage(0);
    _clearDraft();
  }

  static List<String> _strings(dynamic raw) => raw is List
      ? raw.whereType<String>().where((String s) => s.trim().isNotEmpty).toList()
      : <String>[];

  // -------------------------------------------------------------- validation

  /// Every problem with the answers as they stand, each on its field (`request_draft_rules.dart`).
  ///
  /// It used to be one message per step, the first, and the submit's own reached the customer with
  /// nothing on screen: it set the message and then moved to the step, and moving cleared it. Now
  /// every problem is listed above the form and drawn on its field, red, with its sentence under it.
  List<RequestProblem> _problems() => requestProblems(
        spec: _typeSpec,
        scope: _scope,
        specs: _specs,
        cityChosen: AllCities.isPlace(_city),
        lat: _location.lat,
        lng: _location.lng,
        budgetMin: _budgetMin.text,
        budgetMax: _budgetMax.text,
        trades: _services,
        details: _details.text,
        sitePhotos: _images,
        inspiration: _inspiration,
        creating: !_isEditing,
        uncopied: _uncopied,
        rejects: ContentFilter.rejectionReason,
      );

  int _stepOf(RequestProblem p) => requestProblemStep(p, _typeSpec, _scope);

  List<RequestProblem> _problemsAt(int step) =>
      <RequestProblem>[for (final RequestProblem p in _problems()) if (_stepOf(p) == step) p];

  /// What the field a problem is about holds now: a server problem stands while this is unchanged.
  String _snapshotOf(RequestProblem p) {
    switch (p.field) {
      case RequestField.type:
        return '$_typeKey';
      case RequestField.scope:
        return '${_scope?.name}';
      case RequestField.spec:
        return jsonEncode(p.specKey == null ? _specs : _specs[p.specKey]);
      case RequestField.city:
        return _city;
      case RequestField.pin:
        return '${_location.lat},${_location.lng}';
      case RequestField.budgetMin:
      case RequestField.budgetMax:
        return '${_budgetMin.text}|${_budgetMax.text}';
      case RequestField.trades:
        return _services.join('|');
      case RequestField.details:
        return _details.text.trim();
      case RequestField.sitePhotos:
        return _images.urls.join('|');
      case RequestField.inspiration:
        return _inspiration.urls.join('|');
    }
  }

  /// The problems to draw: the answers' own, on the steps already tried, and the server's that still
  /// stand — in the order the form asks, first step first.
  List<RequestProblem> _shown() {
    final List<RequestProblem> all = <RequestProblem>[
      for (final RequestProblem p in _problems()) if (_stepOf(p) <= _shownThrough) p,
    ];
    for (final ({RequestProblem problem, String snapshot}) s in _serverProblems) {
      if (_snapshotOf(s.problem) == s.snapshot && !all.contains(s.problem)) all.add(s.problem);
    }
    return <RequestProblem>[
      for (int step = 0; step < kRequestSteps; step++)
        for (final RequestProblem p in all) if (_stepOf(p) == step) p,
    ];
  }

  /// Takes the customer to [p]'s field: its step, then the field scrolled into view, then the cursor
  /// in it when it is one that takes text.
  Future<void> _reveal(RequestProblem p) async {
    final int step = _stepOf(p);
    FocusScope.of(context).unfocus();
    if (step != _step) {
      setState(() => _step = step);
      if (_pager.hasClients) {
        await _pager.animateToPage(step, duration: const Duration(milliseconds: 280), curve: Curves.easeOutCubic);
      }
      if (!_isEditing) _saveDraft();
    }
    if (!mounted) return;
    // The step's page is built when the pager arrives on it: its frames exist from the next frame.
    await WidgetsBinding.instance.endOfFrame;
    if (!mounted) return;
    final BuildContext? at = _frames[p.frame]?.currentContext;
    if (at != null && at.mounted) {
      // The step's own scroll, and only it: `Scrollable.ensureVisible` would move the pager too.
      final ScrollableState? list = Scrollable.maybeOf(at);
      final RenderObject? box = at.findRenderObject();
      if (list != null && box != null) {
        await list.position.ensureVisible(box,
            alignment: 0.1, duration: const Duration(milliseconds: 250), curve: Curves.easeOutCubic);
      }
    }
    if (!mounted) return;
    switch (p.field) {
      case RequestField.details:
        _detailsFocus.requestFocus();
      case RequestField.budgetMin:
        _budgetMinFocus.requestFocus();
      case RequestField.budgetMax:
        _budgetMaxFocus.requestFocus();
      default:
        break;
    }
  }

  // ------------------------------------------------------------------ submit

  Future<void> _submit() async {
    final ProjectTypeSpec? spec = _typeSpec;
    final ProjectScope? scope = _scope;

    // A photo joins the gallery only once its upload is done, so a save sent now would go without it.
    if (_photosUploading) {
      setState(() => _error = RequestFormPageWait.text);
      return;
    }

    // Every step, not only the last. A restored draft can carry a stale answer
    // behind a gate that has already been passed, and an edit can invalidate a
    // step the customer never revisited. All of them listed, the first one shown.
    setState(() {
      _shownThrough = kRequestSteps - 1;
      _serverProblems.clear();
      _uncopied.clear();
      _error = null;
    });
    final List<RequestProblem> problems = _shown();
    if (problems.isNotEmpty) {
      await _reveal(problems.first);
      return;
    }
    if (spec == null || scope == null) return;

    // Only what this type and scope ask: another type's answers stay in the form, for a customer who
    // goes back to it, and never reach the server, which counts them against its ceiling.
    final Map<String, dynamic> specs = requestSpecsToSend(spec, scope, _specs);
    final String? specProblem = validateProjectSpecs(spec, scope, specs);
    if (specProblem != null) {
      setState(() => _error = specProblem);
      return;
    }

    final String details = _details.text.trim();

    // A warning, never a block: a customer may legitimately want two similar
    // projects (two villas on the same plan), and the app is in no position to
    // tell that from a double-tap.
    if (!_isEditing && widget.cubit.hasSimilarOpenRequest(details)) {
      final bool? proceed = await _confirm(
        title: 'طلب مشابه منشور بالفعل',
        body: 'لديك طلب مفتوح بنفس التفاصيل. نشر طلب مكرر يوزّع العروض على '
            'طلبين ويربك المقاولين. هل تريد النشر على أي حال؟',
        confirm: 'نشر',
      );
      if (proceed != true || !mounted) return;
    }

    // An edit that lands after offers have arrived changes what those offers
    // were priced against. The old edit sheet dodged this by refusing to touch
    // the trades or the budget at all; this asks instead, because a customer
    // who picked the wrong city needs a way back that is not deleting the
    // request and losing every offer on it.
    final int offers = widget.existing?.applicationsCount ?? 0;
    if (_isEditing && offers > 0) {
      final bool? proceed = await _confirm(
        title: 'لديك عروض على هذا الطلب',
        body: offersBeforeEditLine(offers),
        confirm: 'تعديل',
      );
      if (proceed != true || !mounted) return;
    }

    // Before the spinner: the picker is a sheet of its own, and opening it from
    // under a busy state leaves the form disabled behind it.
    final String city = await _resolveCity();
    if (!mounted) return;
    if (city.isEmpty) {
      setState(() => _error = 'اختر مدينتك قبل نشر الطلب');
      return;
    }

    // Nafath before the write (0498; the owner, 20 Nov 2026): a new project and an edit alike, the sheet over the form,
    // which goes on once verified. Closed unverified, nothing is sent and the form stays as it is.
    if (!await requireNafath(context) || !mounted) return;

    setState(() {
      _busy = true;
      _error = null;
    });

    // A new project keeps a photograph only by an upload of the customer's own: one carried in by
    // its address (an idea's, through «اطلب هذا», or an old draft's) is uploaded again first.
    if (!_isEditing && !await _copyUnsent()) {
      if (!mounted) return;
      setState(() => _busy = false);
      final List<RequestProblem> shown = _shown();
      if (shown.isNotEmpty) await _reveal(shown.first);
      return;
    }
    if (!mounted) return;

    final AskedService request = AskedService(
      customerName: widget.user.name,
      customerImageUrl: widget.user.imageUrl,
      customerPhone: widget.user.phone,
      serviceDetails: details,
      location: city,
      date: widget.existing?.date ?? DateTime.now().toString(),
      status: widget.existing?.status,
      completedAt: widget.existing?.completedAt ?? '',
      applicationsCount: offers,
      views: widget.existing?.views ?? 0,
      services: _services,
      budgetMin: budgetBoxValue(_budgetMin.text),
      budgetMax: budgetBoxValue(_budgetMax.text),
      images: _images.urls,
      inspirationImages: _inspiration.urls,
      isUrgent: _isUrgent,
      locationUrl: AskedService.mapsUrlOrEmpty(_locationUrl.text.trim()),
      projectType: spec.key,
      contractScope: scope.name,
      // Nulls stripped rather than stored: a cleared answer is an absent one,
      // and a stored null spends an entry against the rules' ceiling for
      // nothing.
      specs: specs,
      // What the API needs and the form does not show (H4g-2): the project's
      // API address, the district and the pin carried through from the whole
      // project the page opened, and the upload behind each photograph.
      apiId: widget.existing?.apiId ?? '',
      districtId: widget.existing?.districtId,
      // The pin the customer dropped on the map, or the one the project already had.
      lat: _location.lat,
      lng: _location.lng,
      siteUploadIds: _images.uploadIds,
      inspirationUploadIds: _inspiration.uploadIds,
    );

    try {
      if (_isEditing) {
        if (!await widget.cubit.updateAskedServiceFromCubit(request, context)) {
          if (!mounted) return;
          _refused(widget.cubit.lastRequestError, widget.cubit.lastRequestFailure);
          return;
        }
      } else {
        await widget.cubit.uploadAskedService(request, context);
      }
    } catch (e) {
      if (!mounted) return;
      _refused(e is ApiException ? e : null, e is ApiException ? (e.reason ?? e.code) : null);
      return;
    }

    _sent = true;
    await _clearDraft();
    if (!mounted) return;
    Navigator.of(context).pop(true);
  }

  /// Each photograph held by its address alone, in both galleries, replaced by an upload of a copy;
  /// false when one could not be, its gallery then named in [_uncopied] and the photograph kept.
  Future<bool> _copyUnsent() async {
    Future<List<PickedPhoto>> copied(List<PickedPhoto> photos, RequestField gallery) async {
      final List<PickedPhoto> out = <PickedPhoto>[];
      for (final PickedPhoto p in photos) {
        if (p.uploadId != null && p.uploadId!.isNotEmpty) {
          out.add(p);
          continue;
        }
        try {
          out.add(await widget.cubit.copyPublicPhoto(p.url));
        } catch (_) {
          out.add(p);
          _uncopied.add(gallery);
        }
      }
      return out;
    }

    final List<PickedPhoto> site = await copied(_images, RequestField.sitePhotos);
    final List<PickedPhoto> inspiration = await copied(_inspiration, RequestField.inspiration);
    if (!mounted) return false;
    setState(() {
      _images = site;
      _inspiration = inspiration;
    });
    return _uncopied.isEmpty;
  }

  /// A refused save: each problem the server named, on its field, kept until that field changes; or,
  /// when it named none, the one line above the form.
  void _refused(ApiException? e, String? token) {
    final List<RequestProblem> named = e == null ? const <RequestProblem>[] : problemsFromApi(e);
    setState(() {
      _busy = false;
      _serverProblems
        ..clear()
        ..addAll(<({RequestProblem problem, String snapshot})>[
          for (final RequestProblem p in named) (problem: p, snapshot: _snapshotOf(p)),
        ]);
      _error = named.isEmpty ? _failureText(token) : null;
    });
    // The first in the form's order, not the server's: the list above reads first step first.
    final List<RequestProblem> shown = _shown();
    if (shown.isNotEmpty) _reveal(shown.first);
  }

  /// The line under the form when a save is refused: the server's reason in
  /// the message table's words when it has them (H4g-2 — `unknown_trade`,
  /// `duplicate_request`, `photo_not_uploaded`…), else the one sentence the
  /// form always had.
  static String _failureText(String? code) =>
      writeFailureText(code, otherwise: 'تعذّر حفظ الطلب، حاول مرة أخرى');

  /// The city to file under, or `''` when the customer walked away from the
  /// picker — in which case the caller abandons the publish rather than falling
  /// back to something unmatchable.
  Future<String> _resolveCity() async {
    if (AllCities.isPlace(_city)) return _city;
    // No حي rung: a project stores a city and nothing finer, so offering one
    // would collect an answer nothing reads.
    final PlaceSelection? picked =
        await showPlacePicker(context, districts: false);
    if (picked == null || !AllCities.isPlace(picked.city) || !mounted) {
      return '';
    }
    await widget.cubit.updateLocationFromCubit(
      location: picked.city,
      phone: widget.user.phone,
      context: context,
    );
    if (mounted) setState(() => _city = picked.city);
    return picked.city;
  }

  Future<bool?> _confirm({
    required String title,
    required String body,
    required String confirm,
  }) {
    return showDialog<bool>(
      context: context,
      builder: (BuildContext ctx) => Directionality(
        textDirection: TextDirection.rtl,
        child: AlertDialog(
          title: Text(title,
              style: TextStyle(
                  fontSize: 16.r,
                  color: MyStyles.c2,
                  fontWeight: FontWeight.bold)),
          content: Text(body,
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 14.r, color: Colors.black87)),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('إلغاء'),
            ),
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              child: Text(confirm),
            ),
          ],
        ),
      ),
    );
  }

  // ------------------------------------------------------------- navigation

  void _goTo(int step) {
    FocusScope.of(context).unfocus();
    setState(() {
      _error = null;
      _step = step;
    });
    _pager.animateToPage(
      step,
      duration: const Duration(milliseconds: 280),
      curve: Curves.easeOutCubic,
    );
    if (!_isEditing) _saveDraft();
  }

  void _next() {
    final List<RequestProblem> here = _problemsAt(_step);
    if (here.isNotEmpty) {
      setState(() {
        if (_shownThrough < _step) _shownThrough = _step;
        _error = null;
      });
      _reveal(here.first);
      return;
    }
    if (_step < _stepTitles.length - 1) _goTo(_step + 1);
  }

  /// Applies a type choice, seeding the trades and narrowing the scope.
  void _pickType(ProjectTypeSpec spec) {
    setState(() {
      // Before [_typeKey] moves: the trades follow the type, keeping those added by hand.
      _services = tradesOnTypeChange(
        current: _services,
        from: kProjectTypes[_typeKey],
        to: spec,
        max: _Limits.trades,
      );
      _typeKey = spec.key;
      _error = null;
      // A scope the new type does not offer is not a scope: نقل عفش is never a
      // design appointment. Cleared rather than silently coerced.
      if (_scope != null && !spec.scopes.contains(_scope)) _scope = null;
      _scope ??= spec.scopes.length == 1 ? spec.scopes.first : null;
      // Seeded, not forced: the customer can add or remove any of them on the contract step. What
      // the seed prevents is the empty list that publishes to nobody; what following the type
      // prevents is a project published to another type's trades.
    });
  }

  // ------------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    _shownNow = _shown();
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(
        context,
        _isEditing ? 'تعديل الطلب' : 'انشر مشروعك',
      ),
      body: SafeArea(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: () => FocusScope.of(context).unfocus(),
          child: Column(
            children: <Widget>[
              _stepHeader(),
              if (_shownNow.isNotEmpty)
                Padding(
                  padding: EdgeInsets.fromLTRB(16.w, 8.h, 16.w, 0),
                  child: _summary(_shownNow),
                )
              else if (_error != null)
                Padding(
                  padding: EdgeInsets.fromLTRB(16.w, 8.h, 16.w, 0),
                  child: _banner(_error!, isError: true),
                ),
              Expanded(
                child: PageView(
                  controller: _pager,
                  // Buttons only: a swipe would skip the validation gate.
                  physics: const NeverScrollableScrollPhysics(),
                  children: <Widget>[
                    _stepType(),
                    _stepSection(1),
                    _stepLocation(),
                    _stepSection(3),
                    _stepContract(),
                    _stepDescription(),
                  ],
                ),
              ),
              _navBar(),
            ],
          ),
        ),
      ),
    );
  }

  Widget _stepHeader() {
    final Set<int> red = <int>{for (final RequestProblem p in _shownNow) _stepOf(p)};
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 4.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              for (int i = 0; i < _stepTitles.length; i++) ...<Widget>[
                Expanded(
                  child: Container(
                    key: ValueKey<String>('request-step-bar-$i'),
                    height: 4.h,
                    decoration: BoxDecoration(
                      color: red.contains(i)
                          ? _red
                          : (i <= _step ? AppTheme.accent : AppTheme.border),
                      borderRadius: BorderRadius.circular(4.r),
                    ),
                  ),
                ),
                if (i < _stepTitles.length - 1) SizedBox(width: 4.w),
              ],
            ],
          ),
          SizedBox(height: 8.h),
          Text(
            'الخطوة ${_step + 1} من ${_stepTitles.length} — '
            '${_stepTitles[_step]}',
            textAlign: TextAlign.start,
            style: TextStyle(
              fontSize: 12.5.r,
              fontWeight: FontWeight.bold,
              color: AppTheme.textSecondary,
            ),
          ),
        ],
      ),
    );
  }

  static const Color _red = kMarkRed;
  static const Color _redGround = kMarkRedGround;
  static const Color _redEdge = kMarkRedEdge;

  /// Every problem drawn, above the form, each a tap away from its field.
  Widget _summary(List<RequestProblem> shown) {
    final int n = shown.length;
    final String head = n == 1
        ? 'يوجد خطأ واحد — اضغط عليه للانتقال إليه'
        : 'يوجد ${arabicCounted(n, const <String>['خطأ', 'خطآن', 'أخطاء', 'خطأً'])} — اضغط على أي منها للانتقال إليه';
    return Container(
      key: const ValueKey<String>('request-problems'),
      padding: EdgeInsets.fromLTRB(12.w, 8.h, 12.w, 4.h),
      decoration: BoxDecoration(
        color: _redGround,
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: _redEdge),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.error_outline, size: 18.r, color: _red),
              SizedBox(width: 8.w),
              Expanded(
                child: Text(head,
                    style: TextStyle(fontSize: 12.r, height: 1.4, fontWeight: FontWeight.bold, color: _red)),
              ),
            ],
          ),
          ConstrainedBox(
            constraints: BoxConstraints(maxHeight: 118.h),
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  for (int i = 0; i < n; i++)
                    InkWell(
                      key: ValueKey<String>('request-problem-$i'),
                      onTap: _busy ? null : () => _reveal(shown[i]),
                      child: Padding(
                        padding: EdgeInsets.symmetric(vertical: 6.h),
                        child: Row(
                          children: <Widget>[
                            SizedBox(width: 26.w),
                            Expanded(
                              child: Text(
                                'الخطوة ${_stepOf(shown[i]) + 1} · ${shown[i].message}',
                                style: TextStyle(fontSize: 12.r, height: 1.4, color: _red),
                              ),
                            ),
                            Icon(Icons.arrow_forward, size: 14.r, color: _red),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  /// A field the form may find a problem in: red, with its sentence under it, while it has one.
  ///
  /// The tree is the same shape either way — the border and the ground go transparent, the padding
  /// stays — so a text field inside keeps its state and its cursor as it turns red or back, and the
  /// field does not move under the customer's finger as they fix it.
  Widget _framed(String id, Widget child) {
    // The budget frame also says, live, what its two boxes hold that no number can be read from: the same lines the step's gate gives, each once.
    final List<RequestProblem> here = id == 'budget'
        ? requestBudgetFrameProblems(shown: _shownNow, budgetMin: _budgetMin.text, budgetMax: _budgetMax.text)
        : <RequestProblem>[for (final RequestProblem p in _shownNow) if (p.frame == id) p];
    final List<String> said = <String>[for (final RequestProblem p in here) p.message];
    return MarkedFrame(
      frameKey: _frames.putIfAbsent(id, () => GlobalKey(debugLabel: 'request-$id')),
      message: said.isEmpty ? null : said.join('\n'),
      errorKey: ValueKey<String>('request-error-$id'),
      child: child,
    );
  }

  /// Whether the form already marks the frame [id]: its sentence is on screen, so the box under it stays silent (R48: one sentence).
  bool _marked(String id) => _shownNow.any((RequestProblem p) => p.frame == id);

  /// The moderator's reason, at the top of the first step of a refused project's edit ([RequestFormRejectedEdit]). In
  /// the step's own scroll rather than pinned over the form: it is read once, at the start, and then leaves the room.
  Widget _rejectionReason(String note) {
    return Container(
      key: const ValueKey<String>('request-rejection-reason'),
      padding: EdgeInsets.fromLTRB(12.w, 10.h, 12.w, 10.h),
      decoration: BoxDecoration(
        color: _redGround,
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: _redEdge),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.report_gmailerrorred_outlined, size: 18.r, color: _red),
              SizedBox(width: 8.w),
              Expanded(
                child: Text(RequestFormRejectedEdit.title,
                    style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: _red)),
              ),
            ],
          ),
          SizedBox(height: 6.h),
          Text(
            note.isEmpty ? RequestFormRejectedEdit.noReason : note,
            key: const ValueKey<String>('request-rejection-note'),
            style: TextStyle(fontSize: 12.5.r, height: 1.6, color: AppTheme.textPrimary),
          ),
          SizedBox(height: 6.h),
          Text(RequestFormRejectedEdit.next,
              style: TextStyle(fontSize: 11.5.r, height: 1.5, color: AppTheme.textSecondary)),
        ],
      ),
    );
  }

  Widget _banner(String message, {required bool isError}) {
    final Color ground =
        isError ? const Color(0xFFFDEDED) : const Color(0xFFEFF6EE);
    final Color edge =
        isError ? const Color(0xFFF5C6C4) : const Color(0xFFC7DFC4);
    final Color ink =
        isError ? const Color(0xFFB3261E) : const Color(0xFF2E6B33);
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
      decoration: BoxDecoration(
        color: ground,
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: edge),
      ),
      child: Row(
        children: <Widget>[
          Icon(isError ? Icons.error_outline : Icons.history,
              size: 18.r, color: ink),
          SizedBox(width: 8.w),
          Expanded(
            child: Text(
              message,
              style: TextStyle(fontSize: 12.r, height: 1.5, color: ink),
            ),
          ),
          if (!isError)
            TextButton(
              onPressed: _discardDraft,
              child: Text('تجاهل', style: TextStyle(fontSize: 12.r)),
            ),
        ],
      ),
    );
  }

  Widget _navBar() {
    final bool last = _step == _stepTitles.length - 1;
    return Container(
      padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 12.h),
      decoration: BoxDecoration(
        color: AppTheme.card,
        border: Border(top: BorderSide(color: AppTheme.border)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          // 0511: said before the send, so nobody is surprised that a sent project is not edited (M15).
          if (last) ...<Widget>[
            Text(
              _resubmits ? '${RequestFormRejectedEdit.makesNew} $kSendOnceNote' : kSendOnceNote,
              key: const ValueKey<String>('request-send-once-note'),
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 11.5.r, height: 1.5, color: AppTheme.textSecondary),
            ),
            SizedBox(height: 8.h),
          ],
          Row(
        children: <Widget>[
          if (_step > 0) ...<Widget>[
            Expanded(
              child: SizedBox(
                height: 38.h,
                child: OutlinedButton(
                  onPressed: _busy ? null : () => _goTo(_step - 1),
                  child: Text('السابق', style: TextStyle(fontSize: 13.r)),
                ),
              ),
            ),
            SizedBox(width: 10.w),
          ],
          Expanded(
            flex: 2,
            child: ProfileActionButton(
              text: last
                  ? (_photosUploading
                      ? 'جارٍ رفع الصور…'
                      : (_resubmits ? RequestFormRejectedEdit.resubmit : (_isEditing ? 'حفظ التعديلات' : 'انشر طلبك')))
                  : 'التالي',
              // `arrow_forward` is the one that points LEFT in this right-to-left app: the Material arrows
              // mirror with the text direction, so «next» is the forward arrow, drawn «←» (owner, 10 Nov 2026).
              icon: last ? Icons.send_outlined : Icons.arrow_forward,
              // While a photo uploads the save says «جارٍ رفع الصور…», and a tap says to wait ([_submit]).
              busy: _busy,
              onTap: last ? _submit : _next,
            ),
          ),
        ],
      ),
        ],
      ),
    );
  }

  /// A step's scroll. Every field built, not only those in view (a `ListView` builds lazily), so a
  /// tap on a problem at the foot of a long step finds its field to scroll to.
  Widget _stepBody(List<Widget> children) {
    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 24.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: children,
      ),
    );
  }

  Widget _label(String text, [String? hint]) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Text(
          text,
          textAlign: TextAlign.start,
          style: TextStyle(
            fontSize: 13.r,
            color: Colors.black54,
            fontWeight: FontWeight.w600,
          ),
        ),
        if (hint != null) ...<Widget>[
          SizedBox(height: 2.h),
          Text(
            hint,
            textAlign: TextAlign.start,
            style: TextStyle(
                fontSize: 11.r, height: 1.5, color: AppTheme.textFaint),
          ),
        ],
      ],
    );
  }

  // ------------------------------------------------------------------ step 1

  /// The family tiles, two to a row. Four do not fit one row of a 400 dp phone (the longest label would wrap to
  /// three lines), so they go in pairs, each tile half the row less the gap, and the two of a row are as tall as
  /// the taller. A fifth family would start a row of its own, with an empty place beside it.
  Widget _familyTiles() {
    const int perRow = 2;
    const List<ProjectFamily> all = ProjectFamily.values;
    return Column(
      children: <Widget>[
        for (int i = 0; i < all.length; i += perRow) ...<Widget>[
          if (i > 0) SizedBox(height: 8.h),
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                for (int j = i; j < i + perRow; j++) ...<Widget>[
                  if (j > i) SizedBox(width: 8.w),
                  Expanded(
                    child: j < all.length ? _familyTile(all[j]) : const SizedBox.shrink(),
                  ),
                ],
              ],
            ),
          ),
        ],
      ],
    );
  }

  Widget _familyTile(ProjectFamily family) {
    final bool on = _family == family;
    return GestureDetector(
      key: ValueKey<String>('family-${family.name}'),
      onTap: _busy ? null : () => setState(() => _family = family),
      child: Container(
        alignment: Alignment.center,
        padding: EdgeInsets.symmetric(vertical: 12.h, horizontal: 6.w),
        decoration: BoxDecoration(
          color: on ? AppTheme.accent : AppTheme.card,
          borderRadius: BorderRadius.circular(12.r),
          border: Border.all(color: on ? AppTheme.accent : AppTheme.border),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(
              family.label,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 12.r,
                fontWeight: FontWeight.w600,
                color: on ? Colors.white : Colors.black87,
              ),
            ),
            SizedBox(height: 4.h),
            // What is inside the tile, in the customer's words (owner, 20 Nov 2026: a hint under every selection).
            Text(
              family.hint,
              key: ValueKey<String>('family-hint-${family.name}'),
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 10.r,
                height: 1.4,
                color: on ? Colors.white.withValues(alpha: 0.85) : AppTheme.textFaint,
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// The services drawn under the family tiles: the family's offered ones only. A project filed under a type the form no
  /// longer offers opens with no type picked (legal issue 19, 11 Dec 2026: the server refuses one, 0575), so it is never drawn.
  List<ProjectTypeSpec> get _typesShown => offeredTypesInFamily(_family);

  /// One service: its name and, under it, what it covers. [withFamily] names the family too, for a search result.
  Widget _typeCard(ProjectTypeSpec t, {bool withFamily = false}) {
    final bool on = _typeKey == t.key;
    return Padding(
      padding: EdgeInsets.only(bottom: 8.h),
      child: GestureDetector(
        key: ValueKey<String>('type-${t.key}'),
        onTap: _busy
            ? null
            : () {
                if (withFamily) {
                  setState(() {
                    _family = t.family;
                    _typeSearch.clear();
                  });
                }
                _pickType(t);
              },
        child: Container(
          padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
          decoration: BoxDecoration(
            color: on ? AppTheme.accent.withValues(alpha: 0.08) : AppTheme.card,
            borderRadius: BorderRadius.circular(12.r),
            border: Border.all(color: on ? AppTheme.accent : AppTheme.border),
          ),
          child: Row(
            children: <Widget>[
              Icon(on ? Icons.radio_button_checked : Icons.radio_button_off,
                  size: 18.r, color: on ? AppTheme.accent : AppTheme.textFaint),
              SizedBox(width: 10.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(t.label,
                        style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.w600, color: Colors.black87)),
                    SizedBox(height: 2.h),
                    Text(withFamily ? '${t.family.label} · ${t.hint}' : t.hint,
                        key: ValueKey<String>('type-hint-${t.key}'),
                        style: TextStyle(fontSize: 11.r, height: 1.4, color: AppTheme.textFaint)),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// «ابحث عن الخدمة»: every offered service of every family, matched on its name, words, hint and trades.
  Widget _typeSearchField() {
    return TextField(
      key: const ValueKey<String>('type-search'),
      controller: _typeSearch,
      enabled: !_busy,
      onChanged: (_) => setState(() {}),
      textInputAction: TextInputAction.search,
      style: TextStyle(fontSize: 13.r),
      decoration: InputDecoration(
        isDense: true,
        prefixIcon: Icon(Icons.search, size: 18.r, color: AppTheme.textFaint),
        suffixIcon: _typeSearch.text.isEmpty
            ? null
            : IconButton(
                icon: Icon(Icons.close, size: 16.r, color: AppTheme.textFaint),
                onPressed: () => setState(_typeSearch.clear),
              ),
        hintText: 'ابحث عن الخدمة — مثال: سباك، مكيف، دهان',
        hintStyle: TextStyle(fontSize: 12.r, color: AppTheme.textFaint),
        filled: true,
        fillColor: AppTheme.card,
        border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(12.r), borderSide: BorderSide(color: AppTheme.border)),
        enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(12.r), borderSide: BorderSide(color: AppTheme.border)),
      ),
    );
  }

  Widget _stepType() {
    final ProjectTypeSpec? spec = _typeSpec;
    final bool searching = _typeSearch.text.trim().isNotEmpty;
    final List<ProjectTypeSpec> found = searching ? searchProjectTypes(_typeSearch.text) : const <ProjectTypeSpec>[];
    return _stepBody(<Widget>[
      // The restored draft's notice is step 1's first row, so it scrolls away with it and shows on this step only. It was
      // pinned above the pages and took its height from all six steps for the whole visit (pathwalk F-sweep F11).
      if (_draftRestored && _error == null && _shownNow.isEmpty) ...<Widget>[
        _banner(kRequestDraftRestored, isError: false),
        SizedBox(height: 12.h),
      ],
      if (_resubmits) ...<Widget>[
        _rejectionReason(RequestFormRejectedEdit.reasonOf(widget.existing!)),
        SizedBox(height: 16.h),
      ],
      _label('ما نوع المشروع؟',
          'ابحث باسم الخدمة، أو اختر المجال ثم الخدمة — الأسئلة بعدها تخص اختيارك وحده'),
      SizedBox(height: 10.h),
      _typeSearchField(),
      SizedBox(height: 12.h),
      if (!searching) ...<Widget>[
        _familyTiles(),
        SizedBox(height: 18.h),
        _label('الخدمة المطلوبة', 'اختر أقرب خدمة لعملك؛ تحت كل خدمة ما تشمله'),
        SizedBox(height: 8.h),
      ],
      _framed('type', Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          if (searching && found.isEmpty)
            Padding(
              padding: EdgeInsets.symmetric(vertical: 8.h),
              child: Text('لا توجد خدمة بهذا الاسم — جرّب كلمة أخرى، أو اختر «أخرى» من أي مجال',
                  key: const ValueKey<String>('type-search-empty'),
                  style: TextStyle(fontSize: 12.r, height: 1.5, color: AppTheme.textFaint)),
            ),
          for (final ProjectTypeSpec t in searching ? found : _typesShown) _typeCard(t, withFamily: searching),
        ],
      )),
      if (spec != null) ...<Widget>[
        SizedBox(height: 20.h),
        _label(
          'نطاق التعاقد',
          'ما الذي تريد من المقاول أن يشمله السعر؟ هذا ما يجعل عرضين قابلين '
              'للمقارنة',
        ),
        SizedBox(height: 8.h),
        _framed('scope', Column(children: <Widget>[
        for (final ProjectScope s in spec.scopes)
          Padding(
            padding: EdgeInsets.only(bottom: 8.h),
            child: GestureDetector(
              onTap: _busy ? null : () => setState(() => _scope = s),
              child: Container(
                padding:
                    EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
                decoration: BoxDecoration(
                  color: _scope == s
                      ? AppTheme.accent.withValues(alpha: 0.08)
                      : AppTheme.card,
                  borderRadius: BorderRadius.circular(12.r),
                  border: Border.all(
                    color: _scope == s ? AppTheme.accent : AppTheme.border,
                  ),
                ),
                child: Row(
                  children: <Widget>[
                    Icon(
                      _scope == s
                          ? Icons.radio_button_checked
                          : Icons.radio_button_off,
                      size: 18.r,
                      color: _scope == s
                          ? AppTheme.accent
                          : AppTheme.textFaint,
                    ),
                    SizedBox(width: 10.w),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Text(s.label,
                              style: TextStyle(
                                  fontSize: 13.r,
                                  fontWeight: FontWeight.w600,
                                  color: Colors.black87)),
                          SizedBox(height: 2.h),
                          Text(s.hint,
                              style: TextStyle(
                                  fontSize: 11.r,
                                  height: 1.4,
                                  color: AppTheme.textFaint)),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ])),
      ],
    ]);
  }

  // ------------------------------------------ steps 2, 4 and part of 5

  /// One catalogue section, rendered entirely from the schema.
  ///
  /// There is no per-question widget here and there must never be one: every
  /// [SpecField] the catalogue can declare is already drawn by
  /// [SpecFieldInput], which is what makes adding a question to
  /// `project_schema.dart` a one-file change.
  Widget _stepSection(int step) {
    final ProjectTypeSpec? spec = _typeSpec;
    final ProjectScope? scope = _scope;
    if (spec == null || scope == null) {
      return _stepBody(<Widget>[
        _label('اختر نوع المشروع أولًا'),
      ]);
    }
    final int index = _sectionOfStep[step];
    final SpecSection section = sectionsFor(spec, scope)[index];
    return _stepBody(<Widget>[_sectionHint(section), ..._sectionFields(section)]);
  }

  /// The line under a step's heading: what this step asks and why (owner, 20 Nov 2026).
  Widget _sectionHint(SpecSection section) {
    return Padding(
      padding: EdgeInsets.only(bottom: 14.h),
      child: Text(section.hint,
          key: ValueKey<String>('section-hint-${section.title}'),
          style: TextStyle(fontSize: 11.5.r, height: 1.5, color: AppTheme.textFaint)),
    );
  }

  List<Widget> _sectionFields(SpecSection section) {
    return <Widget>[
      // A follow-up ([SpecField.whenTrue]) is drawn once the question it follows is answered yes.
      for (final SpecField field in section.fields)
        if (!followUpHidden(field, _specs)) ...<Widget>[
        _framed('spec:${field.key}', SpecFieldInput(
          // Keyed on the pair as well as the field: moving between types must
          // rebuild the control rather than hand the new question the old
          // question's controller.
          key: ValueKey<String>('$_typeKey|${_scope?.name}|${field.key}'),
          field: field,
          value: _specs[field.key],
          enabled: !_busy,
          allowOther: true,
          alreadyMarked: _marked('spec:${field.key}'),
          onChanged: (Object? v) => setState(() {
            if (v == null) {
              _specs.remove(field.key);
            } else {
              _specs[field.key] = v;
            }
          }),
        )),
        SizedBox(height: 14.h),
      ],
    ];
  }

  // ------------------------------------------------------------------ step 3

  Widget _stepLocation() {
    final ProjectTypeSpec? spec = _typeSpec;
    final ProjectScope? scope = _scope;
    return _stepBody(<Widget>[
      _label('مدينة المشروع', 'يحدد أي المقاولين يصلهم طلبك'),
      SizedBox(height: 8.h),
      _framed('city', GestureDetector(
        onTap: _busy
            ? null
            : () async {
                // المنطقة ← المدينة, drilled down rather than searched flat.
                // The list this replaces held all 139 places as peers, so
                // الدرعية and الرياض sat a hundred rows apart.
                final PlaceSelection? picked = await showPlacePicker(
                  context,
                  selected: PlaceSelection(city: _city),
                  districts: false,
                );
                if (picked != null &&
                    AllCities.isPlace(picked.city) &&
                    mounted) {
                  setState(() {
                    _city = picked.city;
                    _error = null;
                  });
                }
              },
        child: Container(
          padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 14.h),
          decoration: BoxDecoration(
            color: AppTheme.card,
            borderRadius: BorderRadius.circular(12.r),
            border: Border.all(color: AppTheme.border),
          ),
          child: Row(
            children: <Widget>[
              Icon(Icons.location_city_outlined,
                  size: 18.r, color: AppTheme.textFaint),
              SizedBox(width: 10.w),
              Expanded(
                child: Text(
                  _city.isEmpty ? 'اختر المدينة' : _city,
                  style: TextStyle(
                    fontSize: 13.r,
                    color: _city.isEmpty ? AppTheme.textFaint : Colors.black87,
                  ),
                ),
              ),
              Icon(Icons.expand_more, size: 18.r, color: AppTheme.textFaint),
            ],
          ),
        ),
      )),
      SizedBox(height: 16.h),
      // The property form's own map (the owner, 6 Nov 2026: "make it like publish a property
      // where they pick the location then mapbox"): search, a pin on the map, and the pasted link
      // was kept as an option below it until the owner, 10 Nov 2026, asked for it gone. The city stays the step's own field above, so the picker's is
      // hidden; the map's camera follows it.
      _label('موقع المشروع على الخريطة', 'اختياري — المسافة نصف التسعير'),
      SizedBox(height: 8.h),
      _framed('pin', PropertyLocationPicker(
        value: _location..city = _city,
        enabled: !_busy,
        showPlaceField: false,
        // «إلغاء» to a city changed under a standing pin: the form's own city goes back.
        onRestoreCity: (String city) => setState(() => _city = city),
        // «المشروع», not «العقار» (pathwalk F06): the map's hint and its full-screen title name what the pin marks.
        subject: 'المشروع',
        onChanged: (PropertyLocation next) => setState(() {
          _locationUrl.text = next.locationUrl;
          _error = null;
        }),
      )),
      SizedBox(height: 20.h),
      if (spec != null && scope != null) ...<Widget>[
        // Not «الوصول للموقع»: that is the first question under it (`accessRoad`), and the step said it twice (pathwalk F06).
        _label('ظروف موقع العمل',
            'ما تراه صور المخططات لا يُظهر ممرًا ضيقًا ولا دورًا بلا مصعد'),
        SizedBox(height: 12.h),
        ..._sectionFields(sectionsFor(spec, scope)[1]),
      ],
    ]);
  }

  // ------------------------------------------------------------------ step 5

  Widget _stepContract() {
    final ProjectTypeSpec? spec = _typeSpec;
    final ProjectScope? scope = _scope;
    return _stepBody(<Widget>[
      if (spec != null && scope != null) ...<Widget>[
        _sectionHint(sectionsFor(spec, scope)[3]),
        ..._sectionFields(sectionsFor(spec, scope)[3]),
      ],
      _label('الميزانية التقريبية', 'اختياري — نطاق تقريبي يكفي'),
      SizedBox(height: 8.h),
      _framed('budget', Row(
        children: <Widget>[
          Expanded(
            child: CustomField(
              height: 52.h,
              // The question boxes' light round border, as every question box of this form draws (goods B19).
              questionBorder: true,
              controller: _budgetMin,
              focusNode: _budgetMinFocus,
              onChanged: (_) => setState(() {}),
              enabled: !_busy,
              keyType: TextInputType.number,
              inputFormatters: const <TextInputFormatter>[RiyalAmountFormatter()],
              // Digits stay left-to-right inside the RTL form, as in the offer sheet.
              textDirection: TextDirection.ltr,
              textAlign: TextAlign.right,
              hint: 'من',
              // Digits sized so that the ceiling is drawn whole at the phone's large text (goods E13).
              wholeText: widestLegalNumberText(places: 0, max: kRequestBudgetCeiling),
              onTap: () => adjustCursor(_budgetMin, setState),
            ),
          ),
          SizedBox(width: 10.w),
          Expanded(
            child: CustomField(
              height: 52.h,
              // The question boxes' light round border, as every question box of this form draws (goods B19).
              questionBorder: true,
              controller: _budgetMax,
              focusNode: _budgetMaxFocus,
              onChanged: (_) => setState(() {}),
              enabled: !_busy,
              keyType: TextInputType.number,
              inputFormatters: const <TextInputFormatter>[RiyalAmountFormatter()],
              textDirection: TextDirection.ltr,
              textAlign: TextAlign.right,
              hint: 'إلى',
              wholeText: widestLegalNumberText(places: 0, max: kRequestBudgetCeiling),
              onTap: () => adjustCursor(_budgetMax, setState),
            ),
          ),
        ],
      )),
      SizedBox(height: 20.h),
      _label('التخصصات المطلوبة',
          'اخترناها من نوع مشروعك — عدّلها إن أردت. هي التي تحدد من يصله طلبك'),
      SizedBox(height: 8.h),
      _framed('trades', TradePicker(
        selected: _services,
        maxSelection: _Limits.trades,
        onChanged: (List<String> next) => setState(() {
          _services = next;
          _error = null;
        }),
      )),
      SizedBox(height: 16.h),
      SwitchListTile(
        contentPadding: EdgeInsets.zero,
        value: _isUrgent,
        onChanged: _busy ? null : (bool v) => setState(() => _isUrgent = v),
        title: Text('هذا الطلب عاجل',
            style: TextStyle(fontSize: 13.r, color: Colors.black87)),
        subtitle: Text(
          'ادّعاء عاجل على مشروع ليس عاجلًا يكلّفك مصداقية عند كل مقاول يفتحه',
          style: TextStyle(
              fontSize: 11.r, height: 1.4, color: AppTheme.textFaint),
        ),
      ),
    ]);
  }

  // ------------------------------------------------------------------ step 6

  Widget _stepDescription() {
    return _stepBody(<Widget>[
      _label('اشرح المطلوب بكلماتك',
          'الأسئلة السابقة غطّت الأرقام — هنا ما لا تلتقطه خانة'),
      SizedBox(height: 8.h),
      _framed('details', CustomField(
        width: double.infinity,
        questionBorder: true,
        height: 150.h,
        maxLines: 7,
        maxLength: kRequestDetailsMaxChars,
        // The server's unit: code points, which a letter with its marks is more than one of.
        inputFormatters: const <TextInputFormatter>[CodePointLimit(kRequestDetailsMaxChars)],
        focusNode: _detailsFocus,
        controller: _details,
        enabled: !_busy,
        hint: 'مثال: ترميم حمامين في شقة مسكونة، مع تغيير السباكة بالكامل…',
        onChanged: (_) => setState(() {}),
        onTap: () => adjustCursor(_details, setState),
      )),
      SizedBox(height: 20.h),
      // The hint of the card that used to sit on a posted project (0511): nobody edits a project after sending it, so the photographs
      // are asked for NOW, and said why — a contractor who sees the site prices it; one who does not writes «السعر بعد المعاينة».
      _label('صور الموقع',
          'اختياري وحتى $kMaxRequestImages — أضف صور الموقع الآن: المقاول الذي يرى الموقع يعطيك سعرًا، والذي لا يراه يكتب «السعر بعد المعاينة»'),
      SizedBox(height: 8.h),
      _framed('sitePhotos', SitePhotoPicker(
        upload: widget.cubit.uploadPublicPhoto,
        photos: _images,
        enabled: !_busy,
        onChanged: (List<PickedPhoto> next) => setState(() => _images = next),
        // `mounted`: a picker removed mid-upload says «0» after its frame, and the form may be closing with it.
        onUploadingChanged: (int n) {
          if (!mounted) return;
          setState(() {
            _uploadingSite = n;
            if (!_photosUploading && _error == RequestFormPageWait.text) _error = null;
          });
        },
      )),
      if (_inspiration.isNotEmpty) ...<Widget>[
        SizedBox(height: 20.h),
        _label('صور مرجعية — الشكل المطلوب',
            widget.inspirationSource == null
                ? 'من دفتر أفكارك'
                : 'من ${widget.inspirationSource}'),
        SizedBox(height: 8.h),
        _framed('inspiration', SitePhotoPicker(
          upload: widget.cubit.uploadPublicPhoto,
          photos: _inspiration,
          enabled: !_busy,
          onChanged: (List<PickedPhoto> next) =>
              setState(() => _inspiration = next),
          onUploadingChanged: (int n) {
            if (!mounted) return;
            setState(() {
              _uploadingInspiration = n;
              if (!_photosUploading && _error == RequestFormPageWait.text) _error = null;
            });
          },
        )),
      ],
    ]);
  }
}

/// The edit's warning when offers have arrived, the count in its Arabic form: «وصلك عرض»,
/// «وصلك عرضان», «وصلك 5 عروض», «وصلك 25 عرضًا» (it said «وصلك 25 عروض»: walk of batch B1).
String offersBeforeEditLine(int offers) =>
    'وصلك ${arabicCounted(offers, const <String>['عرض', 'عرضان', 'عروض', 'عرضًا'])} على هذا الطلب. '
    'إعادة الإرسال تُنشئ مشروعًا جديدًا للمراجعة وتحذف هذا المشروع، فتنتهي العروض عليه ويُبلَّغ أصحابها، '
    'ولهم أن يقدّموا عروضهم على المشروع الجديد بعد نشره. هل تريد المتابعة؟';

/// What the form says when its save is tapped while a photo is still uploading ([SitePhotoPicker.onUploadingChanged]).
abstract final class RequestFormPageWait {
  static const String text = 'انتظر حتى يكتمل رفع الصور ثم انشر طلبك';
}

/// The edit of a project a moderator REFUSED or TOOK DOWN (pathwalk F14, 22 Nov 2026; the owner: «fix it»; 0511): the form says
/// why at its top, and its last button says what the save does. Saving that edit makes a NEW project for the moderators' queue
/// and deletes the old one (`request_replace`; core `editRequest`), so the button is the property form's word for the same act.
/// There is no other edit: a project that is open, closed by hand or waiting for review is not edited (`edit_locked`).
abstract final class RequestFormRejectedEdit {
  /// The heading over the moderator's reason, as the moderators' queue and the project plan name it.
  static const String title = 'سبب الرفض';

  /// Under the reason: what to do with it.
  static const String next = 'عدّل ما ذُكر، ثم اضغط «إعادة الإرسال للمراجعة» في الخطوة الأخيرة ليراجعه المشرف من جديد.';

  /// In place of the reason when the moderator gave none (the queue asks for one; a project refused before it did may not
  /// carry one).
  static const String noReason = 'رُفض هذا المشروع دون ذكر سبب.';

  /// In place of the reason when a report's takedown hid the project: no moderator wrote one (M14).
  static const String takenDown = 'أُخفي هذا المشروع بعد مراجعة بلاغ.';

  /// What the form says at its top about [existing], a project a moderator refused or took down: a report's takedown says so
  /// ([takenDown], no moderator wrote a reason); anything else says the moderator's own reason ('' when there is none, which
  /// [noReason] answers).
  ///
  /// MOD-CANCEL (MC-APP-PROJECT): a project a moderator CANCELLED ([AskedService.cancelledByModerator]) through the review door was
  /// hidden by no report, and carries the moderator's note as its reason: that note is said when there is one. With none, the
  /// takedown line stays, as it was before this change for every row a server hid.
  static String reasonOf(AskedService existing) {
    final String note = existing.reviewNote.trim();
    if (existing.takenDown && !(existing.cancelledByModerator && note.isNotEmpty)) return takenDown;
    return note;
  }

  /// The last step's button on this edit.
  static const String resubmit = 'إعادة الإرسال للمراجعة';

  /// What the save does (0511): the old project is deleted and a NEW one goes to the moderators; its offers end.
  static const String makesNew = 'يُرسل المشروع كمشروع جديد للمراجعة، ويُحذف هذا المشروع.';
}

/// Said on the last step of the post form, before the send (0511; the owner, 23 Nov 2026, «a user can't edit a project unless a
/// moderator took it down»; the site's post form says it word for word): nobody edits a project once it is sent.
const String kSendOnceNote = 'بعد الإرسال لا يُعدَّل المشروع إلا إذا رفضه المشرف';
