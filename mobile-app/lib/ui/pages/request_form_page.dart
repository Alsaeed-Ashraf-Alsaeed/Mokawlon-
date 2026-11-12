// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
import '../../data/projects/project_prefill.dart';
import '../../data/projects/project_schema.dart';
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
import '../widgets/home/profile_section.dart';
import '../widgets/properties/spec_field_input.dart';
import '../widgets/request/site_photos.dart';
import '../widgets/request/trade_picker.dart';

/// Field ceilings, mirroring the API's draft schema (request-routes.ts) and the
/// site's form.
///
/// ALL THREE MUST STAY IN SYNC — a form that accepts more than the API does
/// produces a publish that fails at the last step with nothing useful to say.
class _Limits {
  const _Limits._();

  static const int details = 4000;
  static const int trades = 5;
  static const num budgetCeiling = 100000000;

  /// Words, the way the old sheet counted them, so the three-word floor keeps
  /// meaning exactly what it has always meant.
  static int wordCount(String text) =>
      text.trim().split(RegExp(r'\s+')).where((String w) => w.isNotEmpty).length;
}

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
  String? _typeKey;
  ProjectScope? _scope;

  // Steps 2-5 — the generated answers.
  final Map<String, dynamic> _specs = <String, dynamic>{};

  /// Whether «نوع العقار» holds what «نوع المبنى» filled (project_prefill.dart) rather than the customer's own pick: only a
  /// filled answer follows the sub-type, and the customer's own tap on «نوع العقار» makes it theirs.
  bool _kindFilled = false;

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
  String? _error;

  /// Set once a draft has been offered back, so the notice does not reappear
  /// every time the customer steps backwards.
  bool _draftRestored = false;

  /// Set once the project is sent. The draft is cleared then, and the page's
  /// close must not write the sent form back as a draft (walk, 8 Nov: the next
  /// «انشر مشروعك» offered the project just posted as «مسودة طلبك غير المنشور»).
  bool _sent = false;

  bool get _isEditing => widget.existing != null;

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
        text: _money(existing?.budgetMin ?? widget.initialBudgetMin));
    _budgetMax = TextEditingController(
        text: _money(existing?.budgetMax ?? widget.initialBudgetMax));

    if (existing != null) {
      if (kProjectTypes.containsKey(existing.projectType)) {
        _typeKey = existing.projectType;
        _family = kProjectTypes[existing.projectType]!.family;
        // Only trust the stored scope when the type is one this build knows;
        // otherwise the pair is meaningless and the customer picks again.
        if (existing.contractScope.isNotEmpty) {
          _scope = projectScopeFrom(existing.contractScope);
        }
      }
      _specs.addAll(existing.specs);
      // Checked against the type, as a draft is: the old form could publish another type's trades.
      _services = tradesFromSaved(
          saved: <String>[...existing.services], type: kProjectTypes[_typeKey], max: _Limits.trades);
      _isUrgent = existing.isUrgent;
    } else {
      _services = <String>[...widget.initialServices.take(_Limits.trades)];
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
    if (!AllCities.isPlace(_city)) _city = '';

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
    super.dispose();
  }

  static String _money(num value) => value <= 0 ? '' : value.toInt().toString();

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
      if (kProjectTypes.containsKey(typeKey)) {
        _typeKey = typeKey;
        _family = kProjectTypes[typeKey]!.family;
      }
      final String scope = (d['scope'] ?? '').toString();
      if (scope.isNotEmpty) _scope = projectScopeFrom(scope);
      if (d['specs'] is Map) {
        _specs.addAll(Map<String, dynamic>.from(d['specs'] as Map));
      }
      final String city = (d['city'] ?? '').toString();
      if (AllCities.isPlace(city)) _city = city;
      _locationUrl.text = (d['locationUrl'] ?? '').toString();
      _location.locationUrl = _locationUrl.text;
      if (d['lat'] is num && d['lng'] is num) {
        _location
          ..lat = (d['lat'] as num).toDouble()
          ..lng = (d['lng'] as num).toDouble();
      }
      _budgetMin.text = (d['budgetMin'] ?? '').toString();
      _budgetMax.text = (d['budgetMax'] ?? '').toString();
      // Checked against the restored type: the old form could save another type's trades.
      _services = tradesFromSaved(saved: _strings(d['services']), type: kProjectTypes[_typeKey], max: _Limits.trades);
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
      _family = ProjectFamily.build;
      _typeKey = null;
      _scope = null;
      _specs.clear();
      _kindFilled = false;
      _city = AllCities.isPlace(widget.user.location) ? widget.user.location : '';
      _locationUrl.text = '';
      _location
        ..lat = null
        ..lng = null
        ..locationUrl = '';
      _budgetMin.text = _money(widget.initialBudgetMin);
      _budgetMax.text = _money(widget.initialBudgetMax);
      _services = <String>[...widget.initialServices.take(_Limits.trades)];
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

  /// The first thing wrong with [step], or `null`.
  ///
  /// One message, never a list: a list of errors is a list nobody reads, and
  /// the first one is the one the customer is about to fix. The catalogue steps
  /// delegate to `validateProjectSpecsSection`, which reports only its own
  /// section's problems — a gate that complained about a screen the customer
  /// has not reached yet is a form that refuses to advance for no visible
  /// reason.
  String? _validateStep(int step) {
    final ProjectTypeSpec? spec = _typeSpec;
    final ProjectScope? scope = _scope;

    switch (step) {
      case 0:
        if (spec == null) return 'اختر نوع المشروع';
        if (scope == null) return 'اختر نطاق التعاقد';
        return null;

      case 2:
        if (!AllCities.isPlace(_city)) return 'اختر مدينة المشروع';
        // No pasted-link check any more: the form has no link field (owner, 10 Nov 2026: "google map link
        // remove it"), so a link the customer cannot see or fix must not stop them. One that an old draft
        // or an edited request still carries is cleaned by `mapsUrlOrEmpty` on the way out.
        break;

      case 4:
        final num min = num.tryParse(_budgetMin.text.trim()) ?? 0;
        final num max = num.tryParse(_budgetMax.text.trim()) ?? 0;
        // Caught rather than swapped silently: a customer who typed 500,000
        // then 300,000 meant something, and guessing which is which puts a
        // number they never chose in front of every contractor.
        if (min > 0 && max > 0 && min > max) {
          return 'أقل ميزانية يجب أن تكون أصغر من أعلى ميزانية';
        }
        if (min > _Limits.budgetCeiling || max > _Limits.budgetCeiling) {
          return 'الميزانية أكبر من المسموح';
        }
        // The site has always required a trade and the app never did, and the
        // app was wrong: `onAskedServiceCreated` returns early on an empty
        // `services`, so an uncategorised request is published to nobody and
        // says nothing about it. The catalogue seeds these from the project
        // type, so this asks the customer to confirm rather than to guess.
        if (_services.isEmpty) {
          return 'اختر تخصصاً واحداً على الأقل ليصل طلبك للمقاولين';
        }
        break;

      case 5:
        final String details = _details.text.trim();
        if (_Limits.wordCount(details) < 3) {
          return 'لا يمكن أن تكون تفاصيل الخدمة أقل من ثلاث كلمات';
        }
        // Guideline 1.2: objectionable material is refused before it is posted.
        return requestTextRejection(details, _specs);
    }

    // The catalogue steps.
    final int section = _sectionOfStep[step];
    if (section < 0) return null;
    if (spec == null || scope == null) return 'اختر نوع المشروع أولاً';
    return validateProjectSpecsSection(spec, scope, _specs, section);
  }

  // ------------------------------------------------------------------ submit

  Future<void> _submit() async {
    final ProjectTypeSpec? spec = _typeSpec;
    final ProjectScope? scope = _scope;

    // Every step, not only the last. A restored draft can carry a stale answer
    // behind a gate that has already been passed, and an edit can invalidate a
    // step the customer never revisited.
    for (int step = 0; step < _stepTitles.length; step++) {
      final String? problem = _validateStep(step);
      if (problem != null) {
        setState(() => _error = problem);
        if (step != _step) _goTo(step);
        return;
      }
    }
    if (spec == null || scope == null) return;

    // The whole map at once, on top of the per-section gates: a spec written by
    // a draft from an older catalogue can hold a key this pair never asks.
    final String? specProblem = validateProjectSpecs(spec, scope, _specs);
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

    setState(() {
      _busy = true;
      _error = null;
    });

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
      budgetMin: num.tryParse(_budgetMin.text.trim()) ?? 0,
      budgetMax: num.tryParse(_budgetMax.text.trim()) ?? 0,
      images: _images.urls,
      inspirationImages: _inspiration.urls,
      isUrgent: _isUrgent,
      locationUrl: AskedService.mapsUrlOrEmpty(_locationUrl.text.trim()),
      projectType: spec.key,
      contractScope: scope.name,
      // Nulls stripped rather than stored: a cleared answer is an absent one,
      // and a stored null spends an entry against the rules' ceiling for
      // nothing.
      specs: <String, dynamic>{
        for (final MapEntry<String, dynamic> e in _specs.entries)
          if (!specAnswerMissing(e.value)) e.key: e.value,
      },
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
          setState(() {
            _busy = false;
            _error = _failureText(widget.cubit.lastRequestFailure);
          });
          return;
        }
      } else {
        await widget.cubit.uploadAskedService(request, context);
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = _failureText(e is ApiException ? (e.reason ?? e.code) : null);
      });
      return;
    }

    _sent = true;
    await _clearDraft();
    if (!mounted) return;
    Navigator.of(context).pop(true);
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
    final String? problem = _validateStep(_step);
    if (problem != null) {
      setState(() => _error = problem);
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
              if (_error != null)
                Padding(
                  padding: EdgeInsets.fromLTRB(16.w, 8.h, 16.w, 0),
                  child: _banner(_error!, isError: true),
                ),
              if (_draftRestored && _error == null)
                Padding(
                  padding: EdgeInsets.fromLTRB(16.w, 8.h, 16.w, 0),
                  child: _banner('استعدنا مسودة طلبك غير المنشور',
                      isError: false),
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
                    height: 4.h,
                    decoration: BoxDecoration(
                      color: i <= _step ? AppTheme.accent : AppTheme.border,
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
      child: Row(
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
                  ? (_isEditing ? 'حفظ التعديلات' : 'أنشر طلبك')
                  : 'التالي',
              // `arrow_forward` is the one that points LEFT in this right-to-left app: the Material arrows
              // mirror with the text direction, so «next» is the forward arrow, drawn «←» (owner, 10 Nov 2026).
              icon: last ? Icons.send_outlined : Icons.arrow_forward,
              busy: _busy,
              onTap: last ? _submit : _next,
            ),
          ),
        ],
      ),
    );
  }

  ListView _stepBody(List<Widget> children) {
    return ListView(
      padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 24.h),
      children: children,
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
        child: Text(
          family.label,
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: 12.r,
            fontWeight: FontWeight.w600,
            color: on ? Colors.white : Colors.black87,
          ),
        ),
      ),
    );
  }

  Widget _stepType() {
    final ProjectTypeSpec? spec = _typeSpec;
    return _stepBody(<Widget>[
      _label('ما نوع المشروع؟', 'اختر الأقرب — الأسئلة بعدها تتبع اختيارك'),
      SizedBox(height: 10.h),
      _familyTiles(),
      SizedBox(height: 18.h),
      _label('التخصص'),
      SizedBox(height: 8.h),
      Wrap(
        spacing: 8.w,
        runSpacing: 8.h,
        children: <Widget>[
          for (final ProjectTypeSpec t in typesInFamily(_family))
            ChoiceChip(
              label: Text(t.label, style: TextStyle(fontSize: 12.r)),
              selected: _typeKey == t.key,
              onSelected: _busy ? null : (_) => _pickType(t),
            ),
        ],
      ),
      if (spec != null) ...<Widget>[
        SizedBox(height: 20.h),
        _label(
          'نطاق التعاقد',
          'ما الذي تريد من المقاول أن يشمله السعر؟ هذا ما يجعل عرضين قابلين '
              'للمقارنة',
        ),
        SizedBox(height: 8.h),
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
        _label('اختر نوع المشروع أولاً'),
      ]);
    }
    final int index = _sectionOfStep[step];
    final SpecSection section = sectionsFor(spec, scope)[index];
    return _stepBody(_sectionFields(section));
  }

  /// «نوع المبنى» became [subType]: «نوع العقار» follows it unless the customer picked it themselves.
  void _prefillKind(Object? subType) {
    final ({String? kind, bool filled}) next =
        prefillPropertyKind(subType: subType, kind: _specs['propertyKind'], filled: _kindFilled);
    if (next.kind == null) {
      _specs.remove('propertyKind');
    } else {
      _specs['propertyKind'] = next.kind;
    }
    _kindFilled = next.filled;
  }

  List<Widget> _sectionFields(SpecSection section) {
    return <Widget>[
      for (final SpecField field in section.fields) ...<Widget>[
        SpecFieldInput(
          // Keyed on the pair as well as the field: moving between types must
          // rebuild the control rather than hand the new question the old
          // question's controller.
          key: ValueKey<String>('$_typeKey|${_scope?.name}|${field.key}'),
          field: field,
          value: _specs[field.key],
          enabled: !_busy,
          allowOther: true,
          onChanged: (Object? v) => setState(() {
            if (v == null) {
              _specs.remove(field.key);
            } else {
              _specs[field.key] = v;
            }
            if (field.key == 'propertyKind') _kindFilled = false;
            if (field.key == 'buildingSubType') _prefillKind(v);
          }),
        ),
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
      GestureDetector(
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
      ),
      SizedBox(height: 16.h),
      // The property form's own map (the owner, 6 Nov 2026: "make it like publish a property
      // where they pick the location then mapbox"): search, a pin on the map, and the pasted link
      // was kept as an option below it until the owner, 10 Nov 2026, asked for it gone. The city stays the step's own field above, so the picker's is
      // hidden; the map's camera follows it.
      _label('موقع المشروع على الخريطة', 'اختياري — المسافة نصف التسعير'),
      SizedBox(height: 8.h),
      PropertyLocationPicker(
        value: _location..city = _city,
        enabled: !_busy,
        showPlaceField: false,
        onChanged: (PropertyLocation next) => setState(() {
          _locationUrl.text = next.locationUrl;
          _error = null;
        }),
      ),
      SizedBox(height: 20.h),
      if (spec != null && scope != null) ...<Widget>[
        _label('الوصول للموقع',
            'ما تراه صور المخططات لا يُظهر ممراً ضيقاً ولا دوراً بلا مصعد'),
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
      if (spec != null && scope != null)
        ..._sectionFields(sectionsFor(spec, scope)[3]),
      _label('الميزانية التقريبية', 'اختياري — نطاق تقريبي يكفي'),
      SizedBox(height: 8.h),
      Row(
        children: <Widget>[
          Expanded(
            child: CustomField(
              height: 52.h,
              maxLength: 9,
              controller: _budgetMin,
              enabled: !_busy,
              keyType: TextInputType.number,
              inputFormatters: <TextInputFormatter>[
                FilteringTextInputFormatter.digitsOnly,
              ],
              hint: 'من',
              onTap: () => adjustCursor(_budgetMin, setState),
            ),
          ),
          SizedBox(width: 10.w),
          Expanded(
            child: CustomField(
              height: 52.h,
              maxLength: 9,
              controller: _budgetMax,
              enabled: !_busy,
              keyType: TextInputType.number,
              inputFormatters: <TextInputFormatter>[
                FilteringTextInputFormatter.digitsOnly,
              ],
              hint: 'إلى',
              onTap: () => adjustCursor(_budgetMax, setState),
            ),
          ),
        ],
      ),
      SizedBox(height: 20.h),
      _label('التخصصات المطلوبة',
          'اخترناها من نوع مشروعك — عدّلها إن أردت. هي التي تحدد من يصله طلبك'),
      SizedBox(height: 8.h),
      TradePicker(
        selected: _services,
        maxSelection: _Limits.trades,
        onChanged: (List<String> next) => setState(() {
          _services = next;
          _error = null;
        }),
      ),
      SizedBox(height: 16.h),
      SwitchListTile(
        contentPadding: EdgeInsets.zero,
        value: _isUrgent,
        onChanged: _busy ? null : (bool v) => setState(() => _isUrgent = v),
        title: Text('هذا الطلب عاجل',
            style: TextStyle(fontSize: 13.r, color: Colors.black87)),
        subtitle: Text(
          'ادّعاء عاجل على مشروع ليس عاجلاً يكلّفك مصداقية عند كل مقاول يفتحه',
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
      CustomField(
        width: double.infinity,
        height: 150.h,
        maxLines: 7,
        maxLength: _Limits.details,
        controller: _details,
        enabled: !_busy,
        hint: 'مثال: ترميم حمامين في شقة مسكونة، مع تغيير السباكة بالكامل…',
        onChanged: (_) => setState(() {}),
        onTap: () => adjustCursor(_details, setState),
      ),
      SizedBox(height: 20.h),
      _label('صور الموقع',
          'اختياري وحتى $kMaxRequestImages — صورة واحدة توفّر زيارة معاينة'),
      SizedBox(height: 8.h),
      SitePhotoPicker(
        upload: widget.cubit.uploadPublicPhoto,
        photos: _images,
        enabled: !_busy,
        onChanged: (List<PickedPhoto> next) => setState(() => _images = next),
      ),
      if (_inspiration.isNotEmpty) ...<Widget>[
        SizedBox(height: 20.h),
        _label('صور مرجعية — الشكل المطلوب',
            widget.inspirationSource == null
                ? 'من دفتر أفكارك'
                : 'من ${widget.inspirationSource}'),
        SizedBox(height: 8.h),
        SitePhotoPicker(
          upload: widget.cubit.uploadPublicPhoto,
          photos: _inspiration,
          enabled: !_busy,
          onChanged: (List<PickedPhoto> next) =>
              setState(() => _inspiration = next),
        ),
      ],
    ]);
  }
}

/// The edit's warning when offers have arrived, the count in its Arabic form: «وصلك عرض»,
/// «وصلك عرضان», «وصلك 5 عروض», «وصلك 25 عرضًا» (it said «وصلك 25 عروض»: walk of batch B1).
String offersBeforeEditLine(int offers) =>
    'وصلك ${arabicCounted(offers, const <String>['عرض', 'عرضان', 'عروض', 'عرضًا'])} على هذا الطلب، '
    'وسُعّرت على تفاصيله الحالية. تعديلها قد يجعل تلك الأسعار غير دقيقة. هل تريد المتابعة؟';
