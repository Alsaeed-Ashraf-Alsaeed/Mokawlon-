// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../data.dart';
import '../../data/arabic_text.dart' show toLatinDigits;
import '../../data/form_number_text.dart';
import '../../data/places.dart' show Districts;
import '../../data/text_cut.dart' show codePointCount;
import '../../data/api/api_messages.dart';
import '../../data/api/photo_uploads.dart';
import '../../data/models/company_model.dart';
import '../../data/models/property_model.dart';
import '../../data/nafath/nafath_gate.dart';
import '../../data/nafath/nafath_mfa.dart';
import '../../data/properties/maps_config.dart';
import '../../data/properties/property_number_boxes.dart';
import '../../data/properties/property_schema.dart';
import '../../data/rega/rega_checks.dart';
import '../../logic/moderation/content_filter.dart';
import '../../logic/properties_cubit/properties_cubit.dart';
import '../../logic/properties_cubit/properties_states.dart';
import '../../logic/session/signed_in.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../logic/users_cubit/users_states.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/custom_textformfield.dart';
import '../widgets/home/profile_section.dart';
import '../widgets/latin_digits_formatter.dart';
import '../widgets/marketplace/form_number_formatter.dart';
import '../widgets/properties/location_picker.dart';
import '../widgets/properties/property_card.dart';
import '../widgets/properties/spec_field_input.dart';
import '../widgets/nafath/nafath_notice.dart';
import '../widgets/nafath/nafath_verify_sheet.dart';
import '../widgets/reads_again_when_shown.dart';
import '../widgets/rega/fal_check_card.dart';
import '../widgets/request/site_photos.dart';
import '../widgets/notifications/arabic_relative_time.dart' show arabicDayOf;
import '../widgets/reviews/review_words_limit.dart' show CodePointCounter, CodePointLimit;

/// Field ceilings, mirroring the API's draft schema (property-routes.ts) and
/// `PROPERTY_LIMITS` in `webapp/src/lib/models/property.ts`.
/// ALL THREE MUST STAY IN SYNC — a form that accepts more than the API does
/// produces a publish that fails at the last step with nothing useful to say.
///
/// Every number here is a count of CODE POINTS, which is what the server counts (`title` 5 to 80, `description` to 2000, the three licence numbers to 40 and
/// `rightsNotes` to 500: Ajv `minLength`/`maxLength` in property-routes.ts, `length()` in the table's CHECKs, 0080_properties.sql). The boxes carry a [CodePointLimit], and the
/// description and the rights notes a [CodePointCounter], never a text field's own `maxLength`: it counts what a reader sees as one letter, so 80 letters typed with their
/// fatha (160 code points) passed the field and were refused by the server at the send. The step's two minimums count the trimmed text the same way.
class _Limits {
  _Limits._();

  static const int title = 80;
  static const int titleMin = 5;
  static const int description = 2000;
  static const int descriptionMin = 20;
  static const int licence = 40;
  static const int rightsNotes = 500;
}

/// Publishing — or re-publishing — one property listing: a five-step wizard.
///
/// A `PageView` where the sponsored-ad form is a single scroll, because this
/// asks twenty-plus questions and *which* questions depends on the first
/// answer: the type picked in step one decides the whole of step three. The
/// steps are (1) النوع والعرض, (2) الموقع, (3) المواصفات — generated from
/// `kPropertyTypes`, (4) السعر والصور, (5) الترخيص والمراجعة.
///
/// ## PageView mechanics that bite
///
/// Off-screen pages get disposed, so **every answer lives in this `State`**
/// — controllers, the specs map, the location object — never in the step
/// widgets. Navigation is by the buttons only (`NeverScrollableScrollPhysics`):
/// a swipe would skip the per-step validation gate.
///
/// ## The draft
///
/// A five-step form must survive a phone call. Answers are snapshotted into
/// `SharedPreferences` on every step change and restored for seven days —
/// the `_RequestDraftStore` pattern. Photos are already uploaded by the
/// picker, so the draft holds their URLs, not their bytes.
///
/// ## What happens on submit
///
/// The listing is written at [PropertyStatus.pending] and is invisible to
/// everybody but its author and the admins until one lets it through — said
/// on the screen before the button, not discovered after. Only an advert
/// that is not published is edited — waiting for review, or refused (legal
/// issue 6, the owner, 7 Dec 2026: a published one is deleted and posted
/// again, and «عقاراتي» says so in a dialog instead of opening this form);
/// the edit sends it back through review. Editing one whose REGA licence
/// lapsed additionally **clears the licence fields**, because the licence is
/// per-advertisement and a renewal on last year's number is an unlicensed ad
/// wearing an old badge.
class PropertyFormPage extends StatefulWidget {
  const PropertyFormPage({
    super.key,
    required this.user,
    required this.cubit,
    this.existing,
  });

  /// The publishing account — name and photo are snapshotted onto the
  /// listing so cards draw an author without a second read.
  final UserModel user;

  /// Needed only by [SitePhotoPicker], which uploads through it.
  final UsersCubit cubit;

  /// The listing being edited, or `null` when composing a new one.
  final Property? existing;

  @override
  State<PropertyFormPage> createState() => _PropertyFormPageState();
}

class _PropertyFormPageState extends State<PropertyFormPage> with ReadsAgainWhenShown<PropertyFormPage> {
  static const List<String> _stepTitles = <String>[
    'النوع والعرض',
    'الموقع',
    'المواصفات',
    'السعر والصور',
    'الترخيص والإرسال',
  ];

  final PageController _pager = PageController();
  int _step = 0;

  // Step 1 — what and how.
  PropertyGroup _group = PropertyGroup.residential;
  String? _typeKey;
  PropertyOfferType? _offer;

  // Step 2 — where.
  late final PropertyLocation _location;

  // Step 3 — the generated answers.
  final Map<String, dynamic> _specs = <String, dynamic>{};

  // Step 4 — price and photos.
  late final TextEditingController _price;
  late final TextEditingController _area;
  bool _negotiable = false;
  late List<PickedPhoto> _images;

  // Step 5 — the licence block.
  /// «صفة المعلن»: the advertiser type of a REGA ad, which nobody's silent default may be sent as (pathwalk, 28 Nov 2026, Q2 item 2; the B2 review's
  /// N-3). A NEW advertisement starts with NONE chosen (null); an edit starts on the advertisement's own role, a restored draft on the draft's
  /// (null when it had none, or a name that is no role). Going on with none says [PropertyFormPageRole.missing] and sends and saves nothing.
  AdvertiserRole? _role;
  late final TextEditingController _title;
  late final TextEditingController _description;
  late final TextEditingController _contact;
  late final TextEditingController _adLicense;
  late final TextEditingController _falLicense;
  late final TextEditingController _extraLicense;
  late final TextEditingController _rightsNotes;
  bool _hasDisputes = false;

  // 0484 — «تحقق الآن» at الهيئة العامة للعقار (the owner, 18 Nov 2026). The ad licence is checked for the number, the
  // type and the city the advertisement is sent with: change one and the ✓ goes, since the check no longer fits it.
  // The end date is REGA's, from the check: the form asks none.
  AdLicenceCheck? _adCheck;
  String? _adCheckKey;

  /// When [_adCheck] was made: the draft keeps a valid check for [kAdCheckKeptFor] (A9: an app closed after
  /// «تحقق الآن» reopens with its ✓), the server's own window (rega_ad_check_fits, 0484), which still decides at send.
  DateTime? _adCheckAt;
  String? _adAnswer;
  bool _adChecking = false;

  /// The account's FAL, as [FalCheckCard] last read or checked it; null until then.
  FalView? _fal;

  /// A licence number as it is checked and sent: the digits of every script as 0-9 (an Arabic keyboard types ٧٠٠…, and the server does not fold them: it refused them), trimmed. The box folds them
  /// as they are typed ([LatinDigitsFormatter]); a draft or an advert that was stored with others shows as it was stored and is read through here, at the check and at the send.
  static String _licenceOf(TextEditingController c) => toLatinDigits(c.text).trim();

  String get _adKey => '${_adLicense.text.trim()}|$_typeKey|${_location.city.trim()}';

  /// The check the edited advertisement already holds stands while the number, the type and the city are its own
  /// (core's `licenceOf`: an edit of the description is not a new licence).
  bool get _adCheckStands {
    final Property? e = widget.existing;
    return e != null &&
        e.adLicenceChecked &&
        !e.isLicenceExpired &&
        e.adLicenseNumber.trim() == _licenceOf(_adLicense) &&
        e.propertyType == _typeKey &&
        e.city.trim() == _location.city.trim();
  }

  bool get _adCheckFits => _adCheck != null && _adCheck!.valid && _adCheckKey == _adKey;
  bool get _adLicenceOk => _adCheckStands || _adCheckFits;

  /// FAL is asked once per account, when an advertisement BECOMES a broker's: a new one, or an owner's turned
  /// broker's. A broker's advertisement being edited keeps the FAL it was posted under; a «مطلوب» asks none (N6).
  bool get _falNeeded =>
      !_isWanted &&
      _role == AdvertiserRole.broker &&
      widget.existing?.advertiserRole != AdvertiserRole.broker;
  bool get _falOk => _fal?.current == true;

  /// The roles offered: «مفوّض عن المالك» is no longer, except on an advertisement that already has it (0484).
  List<AdvertiserRole> get _roles => <AdvertiserRole>[
        AdvertiserRole.owner,
        AdvertiserRole.broker,
        if (widget.existing?.advertiserRole == AdvertiserRole.agent) AdvertiserRole.agent,
      ];

  /// «تحقق الآن» on the ad licence. 0559 (legal issue 7): REGA's holder is compared with the person's Nafath identity, so
  /// a person not yet verified is answered `nafath_required`: the Nafath sheet opens over the form, and once it says
  /// verified the licence is asked once more ([afterNafath]).
  Future<void> _checkAdLicence({bool afterNafath = false}) async {
    FocusScope.of(context).unfocus();
    final String number = _licenceOf(_adLicense);
    if (number.isEmpty || _typeKey == null) {
      setState(() => _adAnswer = 'أدخل رقم ترخيص الإعلان أولًا');
      return;
    }
    final String key = _adKey;
    setState(() {
      _adChecking = true;
      _adAnswer = null;
    });
    String? answer;
    AdLicenceCheck? valid;
    bool nafathFirst = false;
    try {
      final AdLicenceCheck r = await RegaChecks.choose().adLicence(
          number: number, propertyType: _typeKey!, city: _location.city.trim(), propertyId: widget.existing?.id);
      if (r.valid) {
        valid = r;
      } else {
        answer = adLicenceAnswerText(r.status);
      }
    } on RegaFailure catch (e) {
      answer = adLicenceAnswerText(e.code);
      nafathFirst = e.code == 'nafath_required';
    } catch (_) {
      answer = regaFailureText('unavailable');
    }
    if (!mounted) return;
    setState(() {
      _adChecking = false;
      // The answer is for the number it was asked about: one typed meanwhile asks again.
      if (key != _adKey) return;
      _adCheck = valid;
      _adCheckKey = valid == null ? null : key;
      _adCheckAt = valid == null ? null : DateTime.now();
      _adAnswer = answer;
      if (valid != null && _error != null) _error = null;
    });
    _saveSoon();
    if (nafathFirst && !afterNafath && key == _adKey && await _verifyNafath(why: kRegaNafathFirstText) && mounted) {
      await _checkAdLicence(afterNafath: true);
    }
  }

  void _pickRole(AdvertiserRole role) {
    setState(() {
      _role = role;
      if (_error == PropertyFormPageRole.missing) _error = null;
    });
    _saveSoon();
  }

  void _falNow(FalView? fal) => setState(() {
        _fal = fal;
        if (_falOk && _error == PropertyFormPageLicence.falUnchecked) _error = null;
      });

  bool _busy = false;
  String? _error;

  /// Photos still uploading ([SitePhotoPicker.onUploadingChanged]): the send waits for them, as the project form's
  /// does — a photo joins [_images] only once its upload is done, and the photos are on step 4, the send on step 5.
  int _uploading = 0;
  bool get _photosUploading => _uploading > 0;

  void _uploadingNow(int n) {
    if (!mounted) return;
    setState(() {
      _uploading = n;
      if (!_photosUploading && _error == PropertyFormPageWait.text) _error = null;
    });
  }

  bool get _isEditing => widget.existing != null;

  /// An edit of an advert the moderators REFUSED: its first step opens on their reason ([PropertyFormRejectedEdit]; pathwalk F32, the
  /// owner on 25 Nov 2026: «fix it with displaying the rejection message on the top»), as a refused project's edit does.
  bool get _refused => widget.existing?.status == PropertyStatus.rejected;

  /// Who is signed in on this build, or '' when nobody is — see
  /// [SignedIn.phone], which never throws. The draft store and the submit path
  /// both key off it.
  static String get _sessionPhone => SignedIn.phone;
  PropertyTypeSpec? get _typeSpec =>
      _typeKey == null ? null : kPropertyTypes[_typeKey];
  bool get _isWanted => _offer?.group == PropertyOfferGroup.wanted;

  /// The area question «المواصفات» opens with, in the type's words ([PropertyTypeSpec.area]): «مساحة الشقة», «مساحة
  /// الأرض». A «مطلوب» ad asks what the seeker needs, roughly ([kWantedArea]). Null before a type and an offer are
  /// picked, and for a type that has no area (a bed, a parking bay, an advertising board): no area is asked of it.
  AreaQuestion? get _areaQuestion {
    final PropertyTypeSpec? spec = _typeSpec;
    if (spec == null || _offer == null || spec.area == null) return null;
    return _isWanted ? kWantedArea : spec.area;
  }

  /// What is wrong with the area typed at the top of «المواصفات», or null. Required only where the type says so
  /// (land, a farm, a warehouse, a factory: sold by their area), and never on a «مطلوب» ad ([kWantedArea]).
  String? _areaProblem() {
    final AreaQuestion? q = _areaQuestion;
    if (q == null) return null;
    final String text = _area.text.trim();
    // What the box holds and the reader names (a comma, a second point, a third decimal: the column holds two places) is said by name, never read as another number.
    final String? named = text.isEmpty ? null : propertyBoxSentence(text, NumberBoxKind.measure, q.label, twoPlaces: true);
    if (named != null) return named;
    final num? area = text.isEmpty ? null : propertyBoxNumber(text, NumberBoxKind.measure, twoPlaces: true);
    if (text.isNotEmpty && (area == null || area < 0 || area > 10000000)) {
      return 'أدخل مساحة صحيحة بالمتر المربع';
    }
    if (q.required && (area == null || area <= 0)) return 'أدخل ${q.label} بالمتر المربع';
    return null;
  }

  /// The area this write sends. A type with no area question sends none, except that an edit of the same type keeps
  /// the area the advert already holds, unseen, as the server keeps the answers a type no longer asks (batch 3a).
  num get _areaToSend {
    if (_areaQuestion != null) return propertyBoxNumber(_area.text, NumberBoxKind.measure, twoPlaces: true) ?? 0;
    final Property? existing = widget.existing;
    return existing != null && existing.propertyType == _typeKey ? existing.area : 0;
  }

  /// The answers this write sends and step 3 checks: only what it asked ([askedAnswers]) — an answer left from another
  /// offer, or under a «نعم» since turned «لا», never reaches the advert — and never an empty one.
  Map<String, dynamic> get _askedSpecs {
    final PropertyTypeSpec? spec = _typeSpec;
    if (spec == null || _offer == null) return <String, dynamic>{};
    return askedAnswers(spec, _offer!, _specs)..removeWhere((String key, dynamic value) => value == null);
  }

  /// النفاذ الوطني الموحد, as the API will apply it to this write (`nafath_required`).
  ///
  /// Off until the document says otherwise, and read lazily HERE rather than at
  /// launch — the overwhelming majority of sessions never open this screen, and
  /// a document read on every cold start to word one paragraph is a bill for
  /// nothing. See [NafathConfig.cached].
  NafathGate _nafathGate = NafathGate.off;

  /// True when this account would be refused by `publisherIdentityOk()`.
  ///
  /// The rule gates EVERY create, «مطلوب» included, so this must too — a client
  /// check narrower than the rule sends somebody through five steps to be
  /// refused by the server at the end.
  ///
  /// An edit too while the gate is on (0498; the owner, 20 Nov 2026, of property adverts: «1- yes anythng should require
  /// nafath»): an edit sends the advert back to review, and the server refuses it to an unverified owner as it refuses
  /// a new one. Until 0498 the guard held creates only, and this held edits out with it (grandfathered by default,
  /// `TODO.md` task 75); the owner's word settles that question, and «لا يمكن» comes before the edit, not after it.
  ///
  /// And since 18 Nov 2026 (owner: «at the last step ask them to verify through nafath to continue»), also while the
  /// server offers Nafath in the app ([_nafathOffered]), gate or not: the last step of a NEW advert asks for it, and
  /// «إرسال للمراجعة» opens the Nafath sheet first.
  bool get _nafathBlocks =>
      !_nafathDone &&
      (_nafathGate.requiredForPublishers || (!_isEditing && _nafathOffered));

  /// Nafath in the app is on: `GET /nafath/mfa/current` answered, or failed for any reason but `not_configured` (the
  /// one answer that says it is off). A server that did not answer, or answered an error, does not let the form skip
  /// the step: the card stays, and the sheet says why if it cannot start. Read when the form opens and again each
  /// time it is shown.
  bool _nafathOffered = false;

  /// Verified: the account's flag, the Nafath sheet just now, or the account as [UsersCubit] holds it now (verified on
  /// another page, or read again while this one was covered). Only ever goes from false to true.
  late bool _nafathDone = widget.user.nafathVerified;

  UsersCubit? get _users {
    try {
      return context.read<UsersCubit>();
    } catch (_) {
      return null;
    }
  }

  StreamSubscription<UserStates>? _usersHeard;

  void _followMe() {
    if (!mounted || _nafathDone || _users?.currentUserModel?.nafathVerified != true) return;
    setState(() {
      _nafathDone = true;
      _error = null;
    });
  }

  Future<void> _loadNafathOffer() async {
    if (_isEditing || _nafathDone) return;
    bool offered = true;
    try {
      await NafathMfa.choose().current();
    } on NafathMfaFailure catch (e) {
      offered = e.code != 'not_configured';
    } catch (_) {}
    if (mounted && offered != _nafathOffered) setState(() => _nafathOffered = offered);
  }

  /// Back on screen, or a push heard while it is (the owner, 12 Nov 2026): the account read again (a Nafath decided
  /// elsewhere), and whether Nafath is on. The FAL card reads itself again ([FalCheckCard]). What was typed stays.
  @override
  Future<void> readAgain() async {
    if (_nafathDone) return;
    try {
      await _users?.readMeAgain();
    } catch (_) {}
    _followMe();
    await _loadNafathOffer();
  }

  /// The Nafath sheet over the form (the draft stays as it is), saying [why] when given. True once verified.
  Future<bool> _verifyNafath({String? why}) async {
    final bool ok = await showNafathVerifySheet(context, gate: _nafathGate, onVerified: readMeAgain(context), why: why);
    if (ok && mounted) {
      setState(() {
        _nafathDone = true;
        _error = null;
      });
    }
    return ok;
  }

  Widget _nafathCard() {
    if (_isEditing && !_nafathBlocks) return const SizedBox.shrink();
    if (_nafathDone) {
      return Padding(
        padding: EdgeInsets.only(bottom: 14.h),
        child: Row(
          key: const ValueKey<String>('nafathVerifiedLine'),
          children: <Widget>[
            Icon(Icons.verified, color: Colors.green.shade700, size: 20.r),
            SizedBox(width: 6.w),
            Text('موثّق عبر نفاذ', style: AppTheme.sectionTitle.copyWith(color: Colors.green.shade800)),
          ],
        ),
      );
    }
    if (!_nafathBlocks) return const SizedBox.shrink();
    return Container(
      key: const ValueKey<String>('nafathStepCard'),
      margin: EdgeInsets.only(bottom: 14.h),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: Colors.orange.shade50,
        borderRadius: AppTheme.radius,
        border: Border.all(color: Colors.orange.shade200),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(children: <Widget>[
            Icon(Icons.gpp_maybe_outlined, color: Colors.orange.shade800, size: 20.r),
            SizedBox(width: 8.w),
            Expanded(child: Text('التوثيق عبر النفاذ الوطني مطلوب للنشر', style: AppTheme.sectionTitle)),
          ]),
          SizedBox(height: 6.h),
          Text('وثّق هويتك مرة واحدة عبر تطبيق نفاذ لتتمكن من إرسال إعلانك للمراجعة. يبقى إعلانك كما كتبته.',
              style: AppTheme.caption.copyWith(height: 1.8)),
          SizedBox(height: 10.h),
          SizedBox(
            height: 42.h,
            child: ElevatedButton(
              key: const ValueKey<String>('nafathStepCta'),
              onPressed: _busy ? null : _verifyNafath,
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.accent,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
              ),
              child: Text('توثيق عبر نفاذ',
                  style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold, color: Colors.white)),
            ),
          ),
        ],
      ),
    );
  }

  @override
  void initState() {
    super.initState();
    _loadNafathGate();
    _loadNafathOffer();
    final Property? existing = widget.existing;
    _title = TextEditingController(text: existing?.title ?? '');
    _description = TextEditingController(text: existing?.description ?? '');
    // With the places the advert holds (the columns hold two): 4500.46 opens as 4500.46, and an edit that does not touch the box sends it back as it was. It was cut to whole riyals and metres.
    _price = TextEditingController(text: existing == null || existing.price <= 0 ? '' : plainBoxNumber(existing.price));
    _area = TextEditingController(text: existing == null || existing.area <= 0 ? '' : plainBoxNumber(existing.area));
    // No field asks for it any more (owner, 10 Nov 2026: contact is through the app only): a new
    // advert carries none, and an edit re-sends the stored one.
    _contact = TextEditingController(text: existing?.contactPhone ?? '');
    // A lapsed licence never carries over — see the class doc.
    final bool freshLicence = existing?.isLicenceExpired ?? false;
    _adLicense = TextEditingController(text: freshLicence ? '' : existing?.adLicenseNumber ?? '');
    _falLicense = TextEditingController(text: existing?.falLicenseNumber ?? '');
    _extraLicense = TextEditingController(text: existing?.extraLicenseNumber ?? '');
    _rightsNotes = TextEditingController(text: existing?.rightsNotes ?? '');
    if (existing != null) {
      _typeKey =
          kPropertyTypes.containsKey(existing.propertyType) ? existing.propertyType : null;
      _group = existing.group;
      _offer = existing.offerType;
      _role = existing.advertiserRole;
      _hasDisputes = existing.hasDisputes;
      _negotiable = existing.priceNegotiable;
      _specs.addAll(existing.specs);
    }
    _images = PickedPhoto.paired(existing?.images, existing?.uploadIds);
    _location = PropertyLocation(
      city: existing?.city ?? widget.user.location,
      district: existing?.district ?? '',
      lat: existing?.lat,
      lng: existing?.lng,
      locationUrl: existing?.locationUrl ?? '',
    );
    // The 'الكل' sentinel is a filter value, not a place — an account that
    // holds it must not leak it into the form.
    _location.city = AllCities.spelled(_location.city);

    if (!_isEditing) _restoreDraft();
    for (final TextEditingController typed in <TextEditingController>[
      _title, _description, _price, _area, _adLicense, _falLicense, _extraLicense, _rightsNotes,
    ]) {
      typed.addListener(_saveSoon);
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // An edit too since 0498: its «إعادة الإرسال للمراجعة» asks for Nafath while the gate is on.
    if (_usersHeard == null) {
      _usersHeard = _users?.stream.listen((_) => _followMe());
      _followMe();
    }
  }

  @override
  void dispose() {
    _draftSoon?.cancel();
    unawaited(_usersHeard?.cancel());
    if (!_isEditing) _saveDraft();
    _pager.dispose();
    _title.dispose();
    _description.dispose();
    _price.dispose();
    _area.dispose();
    _contact.dispose();
    _adLicense.dispose();
    _falLicense.dispose();
    _extraLicense.dispose();
    _rightsNotes.dispose();
    super.dispose();
  }

  // ------------------------------------------------------------------ drafts

  Map<String, dynamic> _draftJson() => <String, dynamic>{
        'savedAt': DateTime.now().toString(),
        // This build's drafts: the `role` in one is only ever a choice ([kPropertyDraftVersion]).
        'draftVersion': kPropertyDraftVersion,
        'typeKey': _typeKey,
        'offer': _offer?.name,
        'title': _title.text,
        'description': _description.text,
        'city': _location.city,
        'district': _location.district,
        'lat': _location.lat,
        'lng': _location.lng,
        'locationUrl': _location.locationUrl,
        'specs': _specs,
        'price': _price.text,
        'area': _area.text,
        'negotiable': _negotiable,
        'images': _images.toDraft(),
        // None picked is none saved: a draft never holds a role nobody chose.
        'role': _role?.name,
        'adLicense': _adLicense.text,
        'falLicense': _falLicense.text,
        'extraLicense': _extraLicense.text,
        'rightsNotes': _rightsNotes.text,
        'hasDisputes': _hasDisputes,
        if (_adCheckFits && _adCheckAt != null)
          'adCheck': <String, Object?>{
            'checkId': _adCheck!.checkId,
            'expiresOn': _adCheck!.expiresOn,
            'key': _adCheckKey,
            'at': _adCheckAt!.toIso8601String(),
          },
      };

  Timer? _draftSoon;

  /// The draft kept as it is typed, a moment after the last change, and not only when the step changes or the form
  /// closes: an app killed on the last step (the licences, typed and not yet sent) loses nothing. An edit keeps none.
  void _saveSoon() {
    if (_isEditing || !mounted) return;
    _draftSoon?.cancel();
    _draftSoon = Timer(kDraftSaveAfter, _saveDraft);
  }

  /// Sent: the draft is gone for good, and neither the closing form ([dispose]) nor a save still pending
  /// ([_saveSoon]) writes the sent advertisement back as one.
  bool _draftDone = false;

  Future<void> _saveDraft() async {
    final String phone = _sessionPhone;
    if (phone.isEmpty || _draftDone) return;
    // An empty form is not a draft worth keeping.
    if (_typeKey == null && _title.text.trim().isEmpty && _images.isEmpty) {
      return;
    }
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      if (_draftDone) return;
      await prefs.setString('propertyDraft|$phone', jsonEncode(_draftJson()));
    } catch (_) {}
  }

  Future<void> _clearDraft() async {
    _draftDone = true;
    _draftSoon?.cancel();
    final String phone = _sessionPhone;
    if (phone.isEmpty) return;
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      await prefs.remove('propertyDraft|$phone');
    } catch (_) {}
  }

  Future<void> _restoreDraft() async {
    final String phone = _sessionPhone;
    if (phone.isEmpty) return;
    final Map<String, dynamic> draft;
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      final String? raw = prefs.getString('propertyDraft|$phone');
      if (raw == null) return;
      final dynamic decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic>) return;
      final DateTime? savedAt =
          DateTime.tryParse((decoded['savedAt'] ?? '').toString());
      if (savedAt == null ||
          DateTime.now().difference(savedAt) > const Duration(days: 7)) {
        await prefs.remove('propertyDraft|$phone');
        return;
      }
      draft = decoded;
    } catch (_) {
      return;
    }
    if (!mounted) return;
    setState(() {
      final Map<String, dynamic> d = draft;
      final String typeKey = (d['typeKey'] ?? '').toString();
      if (kPropertyTypes.containsKey(typeKey)) {
        _typeKey = typeKey;
        _group = kPropertyTypes[typeKey]!.group;
      }
      final String offer = (d['offer'] ?? '').toString();
      if (offer.isNotEmpty) _offer = propertyOfferTypeFrom(offer);
      _title.text = (d['title'] ?? '').toString();
      _description.text = (d['description'] ?? '').toString();
      final String city = AllCities.spelled((d['city'] ?? '').toString());
      if (city.isNotEmpty) _location.city = city;
      _location.district = (d['district'] ?? '').toString();
      _location.lat = (d['lat'] as num?)?.toDouble();
      _location.lng = (d['lng'] as num?)?.toDouble();
      _location.locationUrl = (d['locationUrl'] ?? '').toString();
      if (d['specs'] is Map) {
        _specs.addAll(Map<String, dynamic>.from(d['specs'] as Map));
      }
      _price.text = (d['price'] ?? '').toString();
      _area.text = (d['area'] ?? '').toString();
      _negotiable = d['negotiable'] == true;
      if (d['images'] is List) {
        _images = PickedPhoto.listFromDraft(d['images'], max: kMaxPropertyImages);
      }
      // The draft's own role; none when it had none or a name that is no role. A draft is a NEW advertisement's, and «مفوّض» is not offered on one
      // (0484): it comes back with none, never as the owner, which nobody chose. A draft WITHOUT this build's marker is an earlier build's, whose
      // `role` was `owner` unless the person picked another, so its «owner» cannot be told from a pick: it comes back with none, and the person
      // chooses (the Q2 review's D-2, the lead's call, 28 Nov).
      final Object? version = d['draftVersion'];
      final bool ours = version is num && version >= kPropertyDraftVersion;
      _role = ours ? _roleFromName((d['role'] ?? '').toString()) : null;
      if (_role == AdvertiserRole.agent) _role = null;
      // No 'contact': the form asks no number now (a draft saved before that held what the owner typed there).
      _adLicense.text = (d['adLicense'] ?? '').toString();
      _falLicense.text = (d['falLicense'] ?? '').toString();
      _extraLicense.text = (d['extraLicense'] ?? '').toString();
      _rightsNotes.text = (d['rightsNotes'] ?? '').toString();
      _hasDisputes = d['hasDisputes'] == true;
      // A9: a check the draft kept comes back as ✓ while it is for this very number, type and city and younger than
      // the server's window; anything else is asked again. The server still decides at send (licence_unchecked).
      final Object? kept = d['adCheck'];
      if (kept is Map) {
        final Object? id = kept['checkId'], key = kept['key'], ends = kept['expiresOn'];
        final DateTime? at = DateTime.tryParse((kept['at'] ?? '').toString());
        if (id is String && id.isNotEmpty && key == _adKey && at != null &&
            DateTime.now().difference(at) < kAdCheckKeptFor) {
          _adCheck = AdLicenceCheck(status: 'valid', checkId: id, expiresOn: ends is String ? ends : null);
          _adCheckKey = _adKey;
          _adCheckAt = at;
        }
      }
    });
  }

  /// The role a draft names, or null: an empty name, or one that is no role, is no choice (it used to fall back to the owner).
  static AdvertiserRole? _roleFromName(String name) {
    for (final AdvertiserRole role in AdvertiserRole.values) {
      if (role.name == name) return role;
    }
    return null;
  }

  // -------------------------------------------------------------- validation

  /// The first thing wrong with [step], or `null`. One message, like every
  /// form here — a listing is one post from the author's point of view.
  String? _validateStep(int step) {
    switch (step) {
      case 0:
        if (_typeKey == null) return 'اختر نوع العقار';
        if (_offer == null) return 'اختر نوع العرض';
        return null;
      case 1:
        if (!AllCities.isPlace(_location.city)) {
          return 'اختر المدينة من القائمة';
        }
        final String? district = Districts.refusalFor(_location.city, _location.district);
        if (district != null) return district;
        // The pin, not the city, is what puts a listing on the map.
        //
        // It used to be optional, and the write simply omitted lat/lng when it
        // was missing. A seller who skipped the map got a listing that looked
        // published everywhere except the one place buyers browse, and nothing
        // ever told them. «مطلوب» is exempt for the same reason it is exempt
        // from the photo floor and the ad licence: there is no property yet to
        // point at. `MapsConfig.configured` guards the guard — [PinMap] draws
        // nothing without a token, and a required field that is not on the
        // screen is a form that cannot be submitted at all.
        if (!_isWanted &&
            MapsConfig.configured &&
            !MapsConfig.insideKingdom(_location.lat, _location.lng)) {
          return 'حدد موقع العقار على الخريطة — بالبحث عن العنوان أو بالضغط '
              'على الخريطة';
        }
        return null;
      case 2:
        final PropertyTypeSpec? spec = _typeSpec;
        if (spec == null || _offer == null) return 'اختر نوع العقار أولًا';
        // In the order the step draws them: the area first.
        return _areaProblem() ?? validateSpecs(spec, _offer!, _askedSpecs);
      case 3:
        final String priceText = _price.text.trim();
        if (priceText.isNotEmpty) {
          // What the box holds and the reader names (a comma, a second point, a third decimal of a «ريال» box) is said by name, never read as another number.
          final String? named = propertyBoxSentence(priceText, NumberBoxKind.money, _priceLabel);
          if (named != null) return named;
          final num? price = propertyBoxNumber(priceText, NumberBoxKind.money);
          if (price == null || price < 0 || price > 100000000000) {
            return 'أدخل سعرًا صحيحًا بالريال، أو اتركه فارغًا («على السوم»)';
          }
        }
        if (!_isWanted && _images.length < kMinPropertyImages) {
          return 'أضف $kMinPropertyImages صور على الأقل توضح العقار';
        }
        return null;
      case 4:
        final String title = _title.text.trim();
        // In CODE POINTS of the trimmed text, which is what the server counts and what is sent: 4 emoji are 8 UTF-16 units and 4 code points.
        if (codePointCount(title) < _Limits.titleMin) {
          return 'اكتب عنوانًا واضحًا للإعلان — ${_Limits.titleMin} أحرف على الأقل';
        }
        // The maximums, in the same unit and on the same trimmed text, in the order the step draws the boxes: the boxes stop typing at the limit, so these are for a text
        // the boxes did not stop, a draft an older build saved (PropertyFormPageTooLong).
        if (codePointCount(title) > _Limits.title) return PropertyFormPageTooLong.title(_Limits.title);
        if (codePointCount(_description.text.trim()) < _Limits.descriptionMin) {
          return 'اكتب وصفًا للعقار — ${_Limits.descriptionMin} حرفًا على الأقل';
        }
        if (codePointCount(_description.text.trim()) > _Limits.description) return PropertyFormPageTooLong.description(_Limits.description);
        // In the order the step draws them: the words, then «صفة المعلن», then the licences.
        if (_role == null) return PropertyFormPageRole.missing;
        if (!_isWanted) {
          if (_adLicense.text.trim().isEmpty) {
            return 'رقم ترخيص الإعلان العقاري مطلوب نظامًا — أصدره مجانًا من '
                'منصة الهيئة العامة للعقار ثم أدخله هنا';
          }
          if (!_adLicenceOk) return PropertyFormPageLicence.adUnchecked;
          if (_falNeeded && !_falOk) return PropertyFormPageLicence.falUnchecked;
        }
        // An advertisement that already has «مفوّض» keeps its typed FAL number (0484 checks only a broker's).
        if (_role == AdvertiserRole.agent && _falLicense.text.trim().isEmpty) {
          return 'رقم رخصة فال مطلوب للمفوّض عن المالك';
        }
        if (_offer?.extraLicenceLabel != null &&
            _extraLicense.text.trim().isEmpty) {
          return '${_offer!.extraLicenceLabel} مطلوب لهذا النوع من العروض';
        }
        if (_hasDisputes && _rightsNotes.text.trim().isEmpty) {
          return 'اذكر تفاصيل النزاع أو الحقوق المرتبطة بالعقار — الإفصاح '
              'مطلوب نظامًا';
        }
        // Whether or not the switch is on: the send carries `_rightsNotes.text.trim()` either way and the server bounds it either way.
        if (codePointCount(_rightsNotes.text.trim()) > _Limits.rightsNotes) return PropertyFormPageTooLong.rightsNotes(_Limits.rightsNotes);
        // The same Guideline 1.2 gate every public field passes through.
        final String? obscene = ContentFilter.rejectionReasonForAll(<String?>[
          title,
          _description.text,
          _location.district,
          _rightsNotes.text,
        ]);
        if (obscene != null) return obscene;
        return null;
      default:
        return null;
    }
  }

  // ------------------------------------------------------------------ submit

  Future<void> _loadNafathGate() async {
    final NafathGate gate = await NafathConfig.cached();
    if (!mounted) return;
    setState(() => _nafathGate = gate);
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    // A photo joins the list only once its upload is done, so a send now would go without it.
    if (_photosUploading) {
      setState(() => _error = PropertyFormPageWait.text);
      return;
    }
    // The cap of five waiting adverts FIRST, as the server asks it (G9, 18 Nov 2026): a publisher at the cap is told so
    // before being sent to verify a licence at REGA for an advert that cannot go.
    if (!_isEditing && context.read<PropertiesCubit>().myPendingCount >= PropertiesCubit.maxPendingPerUser) {
      setState(() => _error = PropertyFormPageCap.text);
      return;
    }

    // Everything, not just step 5 — an edited draft can carry a stale answer
    // behind an already-passed gate.
    for (int step = 0; step < _stepTitles.length; step++) {
      final String? problem = _validateStep(step);
      if (problem != null) {
        setState(() {
          _error = problem;
          if (step != _step && step < 4) {
            _step = step;
            _pager.jumpToPage(step);
          }
        });
        return;
      }
    }

    // The session, not `widget.user.phone`: the account the tokens name. The
    // bearer decides who publishes.
    final String uid = _sessionPhone;
    if (uid.isEmpty) {
      setState(() =>
          _error = 'انتهت جلسة الدخول. سجّل الدخول مرة أخرى لنشر إعلانك');
      return;
    }

    // The same refusal `publisherIdentityOk()` will give, given here instead of
    // after the upload. The banner on step 1 has been saying so throughout;
    // this is the enforcement's courtesy copy, not the enforcement.
    // Not verified: the Nafath sheet first, over the form, and the submit goes on once it says verified.
    if (_nafathBlocks && !await _verifyNafath()) {
      if (mounted) {
        setState(() => _error = 'وثّق هويتك عبر النفاذ الوطني لإرسال إعلانك للمراجعة.');
      }
      return;
    }
    if (!mounted) return;

    final PropertiesCubit cubit = context.read<PropertiesCubit>();
    // Asked again after the Nafath sheet: an advert sent from another screen meanwhile counts too.
    if (!_isEditing && cubit.myPendingCount >= PropertiesCubit.maxPendingPerUser) {
      setState(() => _error = PropertyFormPageCap.text);
      return;
    }

    setState(() {
      _busy = true;
      _error = null;
    });

    final Property? existing = widget.existing;
    final DateTime now = DateTime.now();
    final Property property = Property(
      id: existing?.id ?? '',
      title: _title.text.trim(),
      description: _description.text.trim(),
      ownerPhone: uid,
      ownerName: widget.user.name,
      ownerImageUrl: widget.user.imageUrl,
      contactPhone: _contact.text.trim(),
      // Chosen: `_validateStep(4)` above refused the send without one, and a role is never put back to none.
      advertiserRole: _role!,
      propertyType: _typeKey!,
      offerType: _offer!,
      region: existing?.region ?? '',
      city: _location.city,
      district: _location.district.trim(),
      lat: _location.lat,
      lng: _location.lng,
      locationUrl: _location.locationUrl.trim(),
      area: _areaToSend,
      price: propertyBoxNumber(_price.text, NumberBoxKind.money) ?? 0,
      priceNegotiable: _negotiable,
      images: _isWanted ? <String>[] : _images.urls,
      uploadIds: _isWanted ? const <String?>[] : _images.uploadIds,
      specs: _askedSpecs,
      adLicenseNumber: _isWanted ? '' : _licenceOf(_adLicense),
      // REGA's end date comes from the check, on the server; the edit of a standing check names none.
      adLicenseExpiry: '',
      adLicenceCheckId: _isWanted || _adCheckStands || !_adCheckFits ? null : _adCheck!.checkId,
      // A broker's FAL is the account's, checked once; only an old «مفوّض» advertisement sends a typed one.
      falLicenseNumber: _role == AdvertiserRole.agent ? _licenceOf(_falLicense) : '',
      extraLicenseNumber: _licenceOf(_extraLicense),
      hasDisputes: _hasDisputes,
      rightsNotes: _rightsNotes.text.trim(),
      // An edit keeps its original date — no queue jumping; the run restarts.
      date: existing?.date ?? now.toString(),
      expiresAt:
          now.add(const Duration(days: kPropertyDurationDays)).toString(),
      status: PropertyStatus.pending,
      dealStatus: existing?.dealStatus ?? PropertyDealStatus.available,
      isActive: existing?.isActive ?? true,
    );

    late final bool ok;
    try {
      ok = _isEditing
          ? await cubit.resubmit(property)
          : await cubit.publish(property) != null;
    } finally {
      // Always, even if the call throws.
      //
      // `_busy` disables every control on the form — the step buttons, the
      // chips, the spec fields, the photo picker. Leaving it set turns a
      // failed submit into a screen where nothing responds to anything, and
      // the only way out is to kill the app and lose the whole draft. The
      // cubit swallows its own errors today, so this guards the code above it:
      // building the Property dereferences `_typeKey!` and `_offer!`, and a
      // step-validation gap upstream would surface here as a dead form rather
      // than as the crash it is.
      if (mounted) setState(() => _busy = false);
    }

    if (!mounted) return;

    if (!ok) {
      // THE SERVER'S OWN REASON when it has one (H4e-2): a licence refusal names its field, and a
      // person filling in the form has to be able to act on it — «الرخصة منتهية» is not «تعذر».
      final PropertiesStates state = cubit.state;
      final String? code = state is PropertiesActionFailureState ? state.error : null;
      // A district the catalogue does not hold for the city, in the site's sentence (rule 3).
      if (code == 'unknown_district') {
        setState(() => _error = Districts.refusal(_location.city.trim()));
        return;
      }
      setState(() => _error = writeFailureText(code, otherwise: 'تعذر إرسال الإعلان، برجاء المحاولة مرة أخرى'));
      return;
    }
    // An edit says what became of it, in the cubit's words: back into review, or — nothing
    // changed — kept as it was (R22-W13-1). Read now, before the draft's await lets another
    // state in.
    final PropertiesStates done = cubit.state;
    final String said = (_isEditing && done is PropertiesActionSuccessState ? done.message : null) ??
        'تم إرسال إعلانك العقاري للمراجعة';
    await _clearDraft();
    if (!mounted) return;
    showDoneToast(said, context);
    Navigator.of(context).pop(true);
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

  // ------------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(
        context,
        _isEditing ? 'تعديل الإعلان العقاري' : 'إضافة عقار',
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
                  child: _errorBanner(_error!),
                ),
              Expanded(
                child: PageView(
                  controller: _pager,
                  // Buttons only: a swipe would skip the validation gate.
                  physics: const NeverScrollableScrollPhysics(),
                  children: <Widget>[
                    _stepTypeAndOffer(),
                    _stepLocation(),
                    _stepSpecs(),
                    _stepPriceAndPhotos(),
                    _stepLicenceAndReview(),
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
                      color: i <= _step
                          ? AppTheme.accent
                          : AppTheme.border,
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
            'الخطوة ${_step + 1} من ${_stepTitles.length} — ${_stepTitles[_step]}',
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

  /// The moderator's reason, at the top of the first step of a refused advert's edit ([PropertyFormRejectedEdit]): the project
  /// form's block (request_form_page.dart), with the property's words.
  Widget _rejectionReason(String note) {
    const Color red = Color(0xFFB3261E);
    return Container(
      key: const ValueKey<String>('property-rejection-reason'),
      padding: EdgeInsets.fromLTRB(12.w, 10.h, 12.w, 10.h),
      decoration: BoxDecoration(
        color: const Color(0xFFFDEDED),
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: const Color(0xFFF5C6C4)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.report_gmailerrorred_outlined, size: 18.r, color: red),
              SizedBox(width: 8.w),
              Expanded(
                child: Text(PropertyFormRejectedEdit.title,
                    style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: red)),
              ),
            ],
          ),
          SizedBox(height: 6.h),
          Text(
            note.isEmpty ? PropertyFormRejectedEdit.noReason : note,
            key: const ValueKey<String>('property-rejection-note'),
            style: TextStyle(fontSize: 12.5.r, height: 1.6, color: AppTheme.textPrimary),
          ),
          SizedBox(height: 6.h),
          Text(PropertyFormRejectedEdit.next,
              style: TextStyle(fontSize: 11.5.r, height: 1.5, color: AppTheme.textSecondary)),
        ],
      ),
    );
  }

  Widget _errorBanner(String message) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
      decoration: BoxDecoration(
        color: const Color(0xFFFDEDED),
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: const Color(0xFFF5C6C4)),
      ),
      child: Row(
        children: <Widget>[
          Icon(Icons.error_outline, size: 18.r, color: const Color(0xFFB3261E)),
          SizedBox(width: 8.w),
          Expanded(
            child: Text(
              message,
              style: TextStyle(
                fontSize: 12.r,
                height: 1.5,
                color: const Color(0xFFB3261E),
              ),
            ),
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
                  ? (_photosUploading
                      ? 'جارٍ رفع الصور…'
                      : (_isEditing ? 'إعادة الإرسال للمراجعة' : 'إرسال للمراجعة'))
                  : 'التالي',
              // `arrow_forward` is the one that points LEFT in this right-to-left app: the Material arrows
              // mirror with the text direction, so «next» is the forward arrow, drawn «←» (owner, 10 Nov 2026).
              icon: last ? Icons.fact_check_outlined : Icons.arrow_forward,
              // While a photo uploads the send says «جارٍ رفع الصور…», and a tap says to wait ([_submit]).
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
            style:
                TextStyle(fontSize: 11.r, height: 1.5, color: AppTheme.textFaint),
          ),
        ],
      ],
    );
  }

  /// What the picked type or offer means, under its chips: a small tinted line, so it reads as the answer to the
  /// choice just made rather than as one more question.
  Widget _chosenLine(String text, Key key) {
    return Container(
      key: key,
      width: double.infinity,
      padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
      decoration: BoxDecoration(
        color: AppTheme.tint.withValues(alpha: .35),
        borderRadius: BorderRadius.circular(10.r),
      ),
      child: Text(
        text,
        textAlign: TextAlign.start,
        style: TextStyle(fontSize: 11.5.r, height: 1.5, color: AppTheme.textSecondary),
      ),
    );
  }

  /// The price box's own name: the amount of a rent, or the price.
  String get _priceLabel => _offer?.group == PropertyOfferGroup.rent ? 'قيمة الإيجار' : 'السعر';

  /// The sentence under a number box that KEEPS what it cannot read (a comma, a second point, a third decimal), or nothing: the shared reader's words ([propertyBoxSentence]), the same the step's gate
  /// refuses with. It reads the box's controller itself, so it is there from the first frame for a restored text and goes the moment the text is mended, whoever rebuilds the page.
  Widget _numberSentence(TextEditingController controller, NumberBoxKind kind, String label, Key key, {bool twoPlaces = false}) {
    return ListenableBuilder(
      listenable: controller,
      builder: (BuildContext context, Widget? _) {
        final String? words = propertyBoxSentence(controller.text, kind, label, twoPlaces: twoPlaces);
        if (words == null) return const SizedBox.shrink();
        return Padding(
          padding: EdgeInsets.only(top: 4.h),
          child: Text(
            words,
            key: key,
            textAlign: TextAlign.start,
            style: TextStyle(fontSize: 11.5.r, height: 1.5, color: const Color(0xFFB3261E)),
          ),
        );
      },
    );
  }

  /// The line under the price: what the amount is under the chosen offer, and that an empty one reads «على السوم».
  String get _priceHint {
    final String what =
        _typeKey == 'bedSpace' ? 'سعر السرير الواحد' : (_offer?.priceHint ?? 'السعر المطلوب');
    return '$what — اتركه فارغًا ليظهر «على السوم»';
  }

  // ------------------------------------------------------------------ step 1

  Widget _stepTypeAndOffer() {
    final PropertyTypeSpec? spec = _typeSpec;
    return _stepBody(<Widget>[
      // The moderator's reason, first on the first step and in its scroll: read once at the start, then it leaves the room.
      if (_refused) ...<Widget>[
        _rejectionReason(widget.existing!.reviewNote.trim()),
        SizedBox(height: 16.h),
      ],
      _label('التصنيف', 'اختر المجموعة ثم النوع بالضبط — الأسئلة التالية تتغير حسبه'),
      SizedBox(height: 8.h),
      Wrap(
        spacing: 8.w,
        runSpacing: 8.h,
        children: <Widget>[
          for (final PropertyGroup group in PropertyGroup.values)
            ChoiceChip(
              label: Text(group.label, style: TextStyle(fontSize: 12.r)),
              selected: _group == group,
              selectedColor: AppTheme.tint,
              onSelected: _busy
                  ? null
                  : (_) => setState(() {
                        _group = group;
                        // A type from another group is no longer valid.
                        if (_typeSpec?.group != group) {
                          _typeKey = null;
                          _offer = null;
                          _specs.clear();
                        }
                      }),
            ),
        ],
      ),
      SizedBox(height: 18.h),
      _label('نوع العقار', 'اختر أقرب نوع لعقارك'),
      SizedBox(height: 8.h),
      Wrap(
        spacing: 8.w,
        runSpacing: 8.h,
        children: <Widget>[
          for (final PropertyTypeSpec type in typesInGroup(_group))
            ChoiceChip(
              label: Text(type.label, style: TextStyle(fontSize: 12.r)),
              selected: _typeKey == type.key,
              selectedColor: AppTheme.tint,
              labelStyle: TextStyle(
                fontSize: 12.r,
                fontWeight:
                    _typeKey == type.key ? FontWeight.bold : FontWeight.normal,
                color: _typeKey == type.key
                    ? AppTheme.accent
                    : AppTheme.textSecondary,
              ),
              onSelected: _busy
                  ? null
                  : (_) => setState(() {
                        if (_typeKey != type.key) {
                          // The questions belong to the type; answers from
                          // another type would be smuggled junk.
                          _specs.clear();
                          if (_offer != null &&
                              !type.offerTypes.contains(_offer)) {
                            _offer = null;
                          }
                        }
                        _typeKey = type.key;
                      }),
            ),
        ],
      ),
      if (spec != null && spec.description.isNotEmpty) ...<Widget>[
        SizedBox(height: 8.h),
        _chosenLine(spec.description, const ValueKey<String>('typeDescription')),
      ],
      if (spec != null) ...<Widget>[
        SizedBox(height: 18.h),
        _label('نوع العرض', 'كيف تعرض العقار'),
        SizedBox(height: 8.h),
        Wrap(
          spacing: 8.w,
          runSpacing: 8.h,
          children: <Widget>[
            for (final PropertyOfferType offer in spec.offerTypes)
              ChoiceChip(
                label: Text(offer.label, style: TextStyle(fontSize: 12.r)),
                selected: _offer == offer,
                selectedColor: AppTheme.tint,
                labelStyle: TextStyle(
                  fontSize: 12.r,
                  fontWeight:
                      _offer == offer ? FontWeight.bold : FontWeight.normal,
                  color: _offer == offer
                      ? AppTheme.accent
                      : AppTheme.textSecondary,
                ),
                onSelected: _busy
                    ? null
                    : (_) => setState(() => _offer = offer),
              ),
          ],
        ),
        // «مطلوب» has its own box below, which says the same and more.
        if (_offer != null && !_isWanted) ...<Widget>[
          SizedBox(height: 8.h),
          _chosenLine(_offer!.hint, const ValueKey<String>('offerHint')),
        ],
        if (_isWanted) ...<Widget>[
          SizedBox(height: 12.h),
          Container(
            padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
            decoration: BoxDecoration(
              color: const Color(0xFFE8F0F7),
              borderRadius: BorderRadius.circular(12.r),
            ),
            child: Text(
              'إعلان «مطلوب» يصف ما تبحث عنه — لا يحتاج صورًا ولا ترخيص '
              'إعلان عقاري.',
              style: TextStyle(
                fontSize: 11.5.r,
                height: 1.6,
                color: const Color(0xFF2E6FA8),
              ),
            ),
          ),
        ],
      ],
    ]);
  }

  // ------------------------------------------------------------------ step 2

  Widget _stepLocation() {
    return _stepBody(<Widget>[
      PropertyLocationPicker(
        value: _location,
        enabled: !_busy,
        pinRequired: !_isWanted,
        // The pin is the location; the picker asks for no pasted maps link (owner, 10 Nov 2026: "remove
        // google maps link from there too"). A link a stored ad already carries is kept as it is, and the
        // detail page builds its «افتح في الخرائط» from the pin when there is none.
        onChanged: (_) => setState(() {}),
      ),
    ]);
  }

  // ------------------------------------------------------------------ step 3

  Widget _stepSpecs() {
    final PropertyTypeSpec? spec = _typeSpec;
    if (spec == null || _offer == null) {
      return _stepBody(<Widget>[
        Padding(
          padding: EdgeInsets.symmetric(vertical: 40.h),
          child: Text(
            'اختر نوع العقار ونوع العرض أولًا',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 13.r, color: AppTheme.textSecondary),
          ),
        ),
      ]);
    }
    // What this type is asked under this offer, given the answers so far: a «نعم» to مسبح opens مسبح مدفأ.
    final List<SpecField> fields = askedFields(spec, _offer!, _specs);
    final AreaQuestion? area = _areaQuestion;
    return _stepBody(<Widget>[
      _label(
        _isWanted ? 'مواصفات ${spec.label} المطلوب' : 'مواصفات ${spec.label}',
        // «مطلوب» requires nothing, so it draws no «*» to explain.
        _isWanted
            ? 'كل الحقول اختيارية — اذكر ما يهمك فيما تبحث عنه'
            : 'الحقول المعلمة بـ * مطلوبة — البقية اختيارية وتزيد وضوح إعلانك',
      ),
      SizedBox(height: 12.h),
      if (area != null) ...<Widget>[
        _areaInput(area),
        SizedBox(height: 14.h),
      ],
      for (final SpecField field in fields) ...<Widget>[
        SpecFieldInput(
          // Keyed by type+field so switching types rebuilds inputs rather
          // than reusing another type's controllers.
          key: ValueKey<String>('${spec.key}|${field.key}'),
          field: field,
          value: _specs[field.key],
          enabled: !_busy,
          allowOther: true,
          optional: _isWanted,
          // The page marks no box of its own (only its banner), so the box says its own sentence.
          // setState, not a bare mutation: [SpecFieldInput] is controlled —
          // it draws its chips and its switch from `widget.value` and keeps no
          // copy of its own. Writing into the map without rebuilding stored
          // the answer and changed nothing on screen, so every one of these
          // fields looked broken: tap مكيف, nothing highlights; flick the
          // switch, it snaps back. The value was being kept the whole time.
          onChanged: (dynamic value) {
            setState(() {
              if (value == null) {
                _specs.remove(field.key);
              } else {
                _specs[field.key] = value;
              }
            });
          },
        ),
        SizedBox(height: 14.h),
      ],
    ]);
  }

  /// The area question, drawn as the generated questions are: its words, a red «*» where it must be answered, and its
  /// hint under it. Stored in the advert's own `area`, which the board's area filter and sort read, not in `specs`.
  Widget _areaInput(AreaQuestion q) {
    return Column(
      key: const ValueKey<String>('areaQuestion'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Row(
          children: <Widget>[
            Flexible(
              child: Text(
                q.label,
                textAlign: TextAlign.start,
                style: TextStyle(fontSize: 13.r, color: Colors.black54, fontWeight: FontWeight.w600),
              ),
            ),
            if (q.required)
              Text(' *', style: TextStyle(fontSize: 13.r, color: const Color(0xFFB3261E))),
          ],
        ),
        SizedBox(height: 2.h),
        Text(
          q.hint,
          key: const ValueKey<String>('areaHint'),
          textAlign: TextAlign.start,
          style: TextStyle(fontSize: 11.r, height: 1.5, color: AppTheme.textFaint),
        ),
        SizedBox(height: 8.h),
        // The column holds two places: «٫» and the digits of every script are read, and what cannot be read, or has a third decimal, is KEPT and named under the box (see the price box).
        CustomField(
          key: const ValueKey<String>('areaField'),
          questionBorder: true,
          width: double.infinity,
          height: 52.h,
          controller: _area,
          enabled: !_busy,
          perText: 'م²',
          keyType: const TextInputType.numberWithOptions(decimal: true),
          inputFormatters: <TextInputFormatter>[FormNumberFormatter(places: 3, maxLength: 11, keepsMarks: true)],
          textDirection: TextDirection.ltr,
          textAlign: TextAlign.left,
          hint: 'مثال: 180',
          onTap: () => adjustCursor(_area, setState),
        ),
        _numberSentence(_area, NumberBoxKind.measure, q.label, const ValueKey<String>('property-marks-area'), twoPlaces: true),
      ],
    );
  }

  // ------------------------------------------------------------------ step 4

  Widget _stepPriceAndPhotos() {
    return _stepBody(<Widget>[
      _label(_priceLabel, _priceHint),
      SizedBox(height: 8.h),
      // Two places (halalas), the digits of every script and «٫» read as they are meant, and what cannot be read KEPT and named under the box, never dropped (a comma was dropped, «4,5» was 45). The formatter is
      // the only limiter: a `maxLength` of the field would count the marks.
      Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          CustomField(
            key: const ValueKey<String>('priceField'),
            questionBorder: true,
            width: double.infinity,
            height: 52.h,
            controller: _price,
            enabled: !_busy,
            perText: _offer?.priceUnitLabel ?? 'ريال',
            keyType: const TextInputType.numberWithOptions(decimal: true),
            inputFormatters: <TextInputFormatter>[FormNumberFormatter(places: 3, maxLength: 15, keepsMarks: true)],
            textDirection: TextDirection.ltr,
            textAlign: TextAlign.left,
            hint: 'مثال: 850000',
            onTap: () => adjustCursor(_price, setState),
          ),
          _numberSentence(_price, NumberBoxKind.money, _priceLabel, const ValueKey<String>('property-marks-price')),
        ],
      ),
      SizedBox(height: 10.h),
      Row(
        children: <Widget>[
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  'السعر قابل للتفاوض',
                  style: TextStyle(fontSize: 13.r, color: AppTheme.textPrimary),
                ),
                SizedBox(height: 2.h),
                Text(
                  'يرى المهتم أن السعر قابل للنقاش',
                  style: TextStyle(fontSize: 11.r, height: 1.5, color: AppTheme.textFaint),
                ),
              ],
            ),
          ),
          Switch(
            value: _negotiable,
            activeThumbColor: AppTheme.accent,
            onChanged:
                _busy ? null : (bool next) {
                  setState(() => _negotiable = next);
                  _saveSoon();
                },
          ),
        ],
      ),
      if (!_isWanted) ...<Widget>[
        SizedBox(height: 18.h),
        _label(
          'صور العقار',
          '$kMinPropertyImages صور على الأقل وحتى $kMaxPropertyImages — '
              'صور واضحة من الداخل والخارج تسرّع اعتماد الإعلان',
        ),
        SizedBox(height: 8.h),
        SitePhotoPicker(
          upload: widget.cubit.uploadPublicPhoto,
          photos: _images,
          enabled: !_busy,
          maxImages: kMaxPropertyImages,
          onChanged: (List<PickedPhoto> next) => setState(() => _images = next),
          onUploadingChanged: _uploadingNow,
        ),
      ],
    ]);
  }

  // ------------------------------------------------------------------ step 5

  Widget _stepLicenceAndReview() {
    return _stepBody(<Widget>[
      // النفاذ, at the last step (owner, 18 Nov 2026).
      _nafathCard(),
      _label('عنوان الإعلان', 'سطر واحد يظهر على البطاقة: النوع، أهم ميزة، الحي'),
      SizedBox(height: 8.h),
      CustomField(
        key: const ValueKey<String>('propertyTitleField'),
        questionBorder: true,
        width: double.infinity,
        height: 56.h,
        inputFormatters: const <TextInputFormatter>[CodePointLimit(_Limits.title)],
        controller: _title,
        enabled: !_busy,
        hint: 'مثال: شقة 3 غرف حي النرجس — دور أول مع مصعد',
        onChanged: (_) => setState(() {}),
        onTap: () => adjustCursor(_title, setState),
      ),
      SizedBox(height: 14.h),
      _label('وصف العقار', 'حالة العقار، أهم ما يميزه، وما حوله من خدمات'),
      SizedBox(height: 8.h),
      // The counter is the field's own counter slot (under the border, hugging the box as Flutter's own did) and reads CODE POINTS (the server's unit).
      CustomField(
        key: const ValueKey<String>('propertyDescriptionField'),
        questionBorder: true,
        width: double.infinity,
        height: 130.h,
        maxLines: 6,
        inputFormatters: const <TextInputFormatter>[CodePointLimit(_Limits.description)],
        counter: CodePointCounter(controller: _description, max: _Limits.description),
        controller: _description,
        enabled: !_busy,
        hint: 'اشرح حالة العقار وما يميزه وما حوله من خدمات…',
        onTap: () => adjustCursor(_description, setState),
      ),
      SizedBox(height: 18.h),
      _label('صفة المعلن', 'يشترط النظام تحديد صفة المعلن في كل إعلان عقاري'),
      SizedBox(height: 8.h),
      Wrap(
        spacing: 8.w,
        runSpacing: 8.h,
        children: <Widget>[
          for (final AdvertiserRole role in _roles)
            ChoiceChip(
              key: ValueKey<String>('role-${role.name}'),
              label: Text(role.label, style: TextStyle(fontSize: 12.r)),
              selected: _role == role,
              selectedColor: AppTheme.tint,
              onSelected: _busy ? null : (_) => _pickRole(role),
            ),
        ],
      ),
      if (!_isWanted) ...<Widget>[
        SizedBox(height: 18.h),
        _label(
          'رقم ترخيص الإعلان العقاري',
          'إلزامي نظامًا لكل إعلان — يصدر مجانًا من منصة الهيئة العامة للعقار، '
              'ونتحقق منه لدى الهيئة. يظهر رقم الترخيص على إعلانك',
        ),
        SizedBox(height: 8.h),
        CustomField(
          key: const ValueKey<String>('adLicenceField'),
          questionBorder: true,
          width: double.infinity,
          height: 52.h,
          controller: _adLicense,
          enabled: !_busy,
          // The digits of every script as 0-9, as they are typed (the check at REGA and the send carry 0-9), and then the limit in code points.
          inputFormatters: const <TextInputFormatter>[LatinDigitsFormatter(), CodePointLimit(_Limits.licence)],
          textDirection: TextDirection.ltr,
          textAlign: TextAlign.left,
          hint: 'مثال: 7200012345',
          onChanged: (_) => setState(() => _adAnswer = null),
          onTap: () => adjustCursor(_adLicense, setState),
        ),
        SizedBox(height: 8.h),
        _checkRow(
          keyName: 'adLicence',
          ok: _adLicenceOk,
          okText: _adOkText(),
          busy: _adChecking,
          answer: _adAnswer,
          onCheck: _checkAdLicence,
        ),
      ],
      if (_falNeeded) ...<Widget>[
        SizedBox(height: 14.h),
        // The account's FAL, read when the card is shown (FalCheckCard).
        FalCheckCard(enabled: !_busy, onChanged: _falNow, verifyNafath: () => _verifyNafath(why: kRegaNafathFirstText)),
      ],
      if (_role == AdvertiserRole.agent) ...<Widget>[
        SizedBox(height: 14.h),
        _label('رقم رخصة فال للوساطة العقارية', 'رخصة الوسيط العقاري من الهيئة العامة للعقار'),
        SizedBox(height: 8.h),
        CustomField(
          key: const ValueKey<String>('falLicenceField'),
          questionBorder: true,
          width: double.infinity,
          height: 52.h,
          controller: _falLicense,
          enabled: !_busy,
          inputFormatters: const <TextInputFormatter>[LatinDigitsFormatter(), CodePointLimit(_Limits.licence)],
          textDirection: TextDirection.ltr,
          textAlign: TextAlign.left,
          hint: 'مثال: 1100012345',
          onTap: () => adjustCursor(_falLicense, setState),
        ),
      ],
      if (_offer?.extraLicenceLabel != null) ...<Widget>[
        SizedBox(height: 14.h),
        _label(_offer!.extraLicenceLabel!, _offer!.extraLicenceHint),
        SizedBox(height: 8.h),
        CustomField(
          key: const ValueKey<String>('extraLicenceField'),
          questionBorder: true,
          width: double.infinity,
          height: 52.h,
          controller: _extraLicense,
          enabled: !_busy,
          inputFormatters: const <TextInputFormatter>[LatinDigitsFormatter(), CodePointLimit(_Limits.licence)],
          textDirection: TextDirection.ltr,
          textAlign: TextAlign.left,
          hint: 'رقم الترخيص',
          onTap: () => adjustCursor(_extraLicense, setState),
        ),
      ],
      SizedBox(height: 14.h),
      Row(
        children: <Widget>[
          Expanded(
            child: _label(
              'يوجد نزاع أو حقوق على العقار',
              'يشترط النظام الإفصاح عن النزاعات والحقوق المرتبطة بالعقار',
            ),
          ),
          Switch(
            value: _hasDisputes,
            activeThumbColor: AppTheme.accent,
            onChanged: _busy
                ? null
                : (bool next) {
                    setState(() => _hasDisputes = next);
                    _saveSoon();
                  },
          ),
        ],
      ),
      if (_hasDisputes) ...<Widget>[
        SizedBox(height: 8.h),
        CustomField(
          key: const ValueKey<String>('rightsNotesField'),
          questionBorder: true,
          width: double.infinity,
          height: 90.h,
          maxLines: 4,
          inputFormatters: const <TextInputFormatter>[CodePointLimit(_Limits.rightsNotes)],
          counter: CodePointCounter(controller: _rightsNotes, max: _Limits.rightsNotes),
          controller: _rightsNotes,
          enabled: !_busy,
          hint: 'مثال: رهن لصالح بنك، دعوى قائمة، حق انتفاع…',
          onTap: () => adjustCursor(_rightsNotes, setState),
        ),
      ],
      SizedBox(height: 18.h),
      _label('معاينة الإعلان', 'هكذا سيظهر إعلانك في قسم العقارات'),
      SizedBox(height: 8.h),
      _preview(),
      SizedBox(height: 16.h),
      Text(
        'تتم مراجعة كل إعلان قبل نشره. بإرسال الإعلان فإنك تقر بصحة البيانات '
        'وبمسؤوليتك النظامية عن الإعلان وترخيصه، وتوافق على شروط الاستخدام.',
        textAlign: TextAlign.center,
        style: TextStyle(fontSize: 11.r, height: 1.6, color: AppTheme.textFaint),
      ),
    ]);
  }

  String _adOkText() {
    final String? ends = _adCheckFits ? _adCheck!.expiresOn : (widget.existing?.adLicenseExpiry ?? '');
    final String day = arabicDayOf(ends ?? '');
    return day.isEmpty
        ? 'تم التحقق لدى الهيئة العامة للعقار'
        : 'تم التحقق لدى الهيئة العامة للعقار — ينتهي الترخيص في $day';
  }

  /// «تحقق الآن», and what came back: ✓ in green, or the answer in red. The ✓ is for the number, type and city it was
  /// checked for, so it goes the moment one of them changes.
  Widget _checkRow({
    required String keyName,
    required bool ok,
    required String okText,
    required bool busy,
    required String? answer,
    required VoidCallback onCheck,
  }) {
    final Widget status;
    if (busy) {
      status = Row(children: <Widget>[
        SizedBox(width: 16.r, height: 16.r, child: const CircularProgressIndicator(strokeWidth: 2)),
        SizedBox(width: 8.w),
        Expanded(child: Text('جارٍ التحقق لدى الهيئة العامة للعقار…', style: AppTheme.caption)),
      ]);
    } else if (ok) {
      status = Row(key: ValueKey<String>('${keyName}Ok'), children: <Widget>[
        Icon(Icons.verified, color: Colors.green.shade700, size: 18.r),
        SizedBox(width: 6.w),
        Expanded(
            child: Text(okText,
                style: TextStyle(fontSize: 12.r, height: 1.6, color: Colors.green.shade800, fontWeight: FontWeight.w600))),
      ]);
    } else if (answer != null) {
      status = Text(answer,
          key: ValueKey<String>('${keyName}Answer'),
          style: TextStyle(fontSize: 12.r, height: 1.6, color: Colors.red.shade700));
    } else {
      status = Text('لم يتم التحقق بعد', style: AppTheme.caption);
    }
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: <Widget>[
        Expanded(child: status),
        if (!ok) ...<Widget>[
          SizedBox(width: 8.w),
          SizedBox(
            height: 38.h,
            child: ElevatedButton(
              key: ValueKey<String>('${keyName}Check'),
              onPressed: _busy || busy ? null : onCheck,
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.accent,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
              ),
              child: Text('تحقق الآن',
                  style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: Colors.white)),
            ),
          ),
        ],
      ],
    );
  }

  Widget _preview() {
    final Property preview = Property(
      id: 'preview',
      title: _title.text.trim().isEmpty ? 'عنوان الإعلان' : _title.text.trim(),
      description: _description.text.trim(),
      ownerPhone: widget.user.phone,
      ownerName: widget.user.name,
      date: DateTime.now().toString(),
      propertyType: _typeKey ?? 'apartment',
      offerType: _offer ?? PropertyOfferType.sale,
      city: _location.city,
      district: _location.district,
      area: propertyBoxNumber(_area.text, NumberBoxKind.measure, twoPlaces: true) ?? 0,
      price: propertyBoxNumber(_price.text, NumberBoxKind.money) ?? 0,
      images: _images.urls,
      specs: _specs,
      // The number and its badge only once checked at REGA (G9): a typed number is not a licence yet.
      adLicenseNumber: _adLicenceOk ? _adLicense.text.trim() : '',
      adLicenseExpiry: _adLicenceOk ? (_adCheckFits ? _adCheck!.expiresOn ?? '' : widget.existing?.adLicenseExpiry ?? '') : '',
      adLicenceChecked: _adLicenceOk,
      falVerified: _role == AdvertiserRole.broker && (_falNeeded ? _falOk : widget.existing?.falVerified == true),
      // The card draws no role; none picked yet is only a placeholder for the preview, never sent (the send needs a chosen one).
      advertiserRole: _role ?? AdvertiserRole.owner,
      status: PropertyStatus.approved,
    );
    return IgnorePointer(
      child: PropertyCard(property: preview, onTap: () {}),
    );
  }
}

/// What the form says when its send is tapped while a photo is still uploading ([SitePhotoPicker.onUploadingChanged]).
abstract final class PropertyFormPageWait {
  static const String text = 'انتظر حتى يكتمل رفع الصور ثم أرسل إعلانك للمراجعة';
}

/// What step 5 says when a licence was not checked at REGA (0484).
abstract final class PropertyFormPageLicence {
  static const String adUnchecked = 'تحقق من ترخيص الإعلان لدى الهيئة العامة للعقار — اضغط «تحقق الآن»';
  static const String falUnchecked = 'وثّق رخصة فال لدى الهيئة العامة للعقار — اضغط «تحقق الآن» في بطاقة رخصة فال';
}

/// What step 5 says when «صفة المعلن» has not been chosen (pathwalk, 28 Nov 2026, Q2 item 2): the shape of the complaint form's «برجاء اختيار نوع
/// الشكوى» and the report sheet's «برجاء اختيار سبب البلاغ».
abstract final class PropertyFormPageRole {
  static const String missing = 'برجاء اختيار صفة المعلن';
}

/// What step 5 says when a box holds more than the server takes, in CODE POINTS, the unit the server counts in (pathwalk, 6 Dec 2026, CPP-TOO-LONG; goods' `listingTitleTooLong` and
/// `listingDescriptionTooLong`, listing_form_plan.dart). The boxes stop TYPING at the limit but never cut a text that is LOADED into them, so a draft an older build saved, which counted
/// what a reader sees as one letter (41 letters with a fatha are 82 code points), comes back whole and used to be sent, and the server answered 400 `validation_failed` and the banner said
/// «أحد الحقول غير صحيح» and named no box. Each sentence is a function of the limit, so a sentence and its number cannot part. The title draws no counter, so its sentence says «مع التشكيل»
/// and tells the person why a title that looks short is too long; the description and the rights notes draw a counter that reads code points, so theirs do not.
abstract final class PropertyFormPageTooLong {
  static String title(int max) => 'عنوان الإعلان أطول من $max حرفًا مع التشكيل';
  static String description(int max) => 'وصف العقار أطول من $max حرف';
  static String rightsNotes(int max) => 'تفاصيل النزاع أو الحقوق أطول من $max حرف';
}

/// How long after the last change the form keeps its draft ([_PropertyFormPageState._saveSoon]).
const Duration kDraftSaveAfter = Duration(milliseconds: 600);

/// Written as `draftVersion` in every draft this build saves. Version 2 is the first whose `role` is only ever a choice (null while none is picked):
/// every draft before it saved `owner` for a form nobody had picked a role on, so a draft without this number, or under it, comes back with no role
/// chosen ([_PropertyFormPageState._restoreDraft]). The site's `propertyDraft.ts` is to write and read the same key when the site resumes (CATCH-UP).
const int kPropertyDraftVersion = 2;

/// How long a draft keeps a valid ad-licence check: the server's window for a check to stand at send (0484, 24 h).
const Duration kAdCheckKeptFor = Duration(hours: 24);

/// The cap of five waiting adverts, said before anything else on a send (G9).
abstract final class PropertyFormPageCap {
  static const String text =
      'لديك ${PropertiesCubit.maxPendingPerUser} إعلانات قيد المراجعة — انتظر اعتمادها قبل إضافة المزيد';
}

/// The edit of an advert a moderator REFUSED (pathwalk F32, 25 Nov 2026; the owner: «fix it with displaying the rejection message on
/// the top»): the form says why at its top, in the words the refused project's form uses (`RequestFormRejectedEdit`), and the last
/// step's button, which says «إعادة الإرسال للمراجعة» on every edit, is what the note points to.
abstract final class PropertyFormRejectedEdit {
  /// The heading over the moderator's reason, as «عقاراتي»'s card, the moderators' queue and the project form name it.
  static const String title = 'سبب الرفض';

  /// Under the reason: what to do with it.
  static const String next = 'عدّل ما ذُكر، ثم اضغط «إعادة الإرسال للمراجعة» في الخطوة الأخيرة ليراجعه المشرف من جديد.';

  /// In place of the reason when the moderator gave none (an advert refused before the queue asked for one may not carry one).
  static const String noReason = 'رُفض هذا الإعلان دون ذكر سبب.';
}
