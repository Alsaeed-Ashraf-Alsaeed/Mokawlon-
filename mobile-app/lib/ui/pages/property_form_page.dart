// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../data.dart';
import '../../data/places.dart' show Districts;
import '../../data/api/api_messages.dart';
import '../../data/api/photo_uploads.dart';
import '../../data/models/company_model.dart';
import '../../data/models/property_model.dart';
import '../../data/nafath/nafath_gate.dart';
import '../../data/nafath/nafath_mfa.dart';
import '../../data/properties/maps_config.dart';
import '../../data/properties/property_schema.dart';
import '../../logic/moderation/content_filter.dart';
import '../../logic/properties_cubit/properties_cubit.dart';
import '../../logic/properties_cubit/properties_states.dart';
import '../../logic/session/signed_in.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/custom_textformfield.dart';
import '../widgets/home/profile_section.dart';
import '../widgets/properties/location_picker.dart';
import '../widgets/properties/property_card.dart';
import '../widgets/properties/spec_field_input.dart';
import '../widgets/nafath/nafath_notice.dart';
import '../widgets/nafath/nafath_verify_sheet.dart';
import '../widgets/request/site_photos.dart';

/// Field ceilings, mirroring the API's draft schema (property-routes.ts) and
/// `PROPERTY_LIMITS` in `webapp/src/lib/models/property.ts`.
/// ALL THREE MUST STAY IN SYNC — a form that accepts more than the API does
/// produces a publish that fails at the last step with nothing useful to say.
class _Limits {
  _Limits._();

  static const int title = 80;
  static const int titleMin = 5;
  static const int description = 2000;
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
/// on the screen before the button, not discovered after. Editing an
/// approved listing sends it back through review; renewing one whose REGA
/// licence lapsed additionally **clears the licence fields**, because the
/// licence is per-advertisement and a renewal on last year's number is an
/// unlicensed ad wearing an old badge.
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

class _PropertyFormPageState extends State<PropertyFormPage> {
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
  AdvertiserRole _role = AdvertiserRole.owner;
  late final TextEditingController _title;
  late final TextEditingController _description;
  late final TextEditingController _contact;
  late final TextEditingController _adLicense;
  late final TextEditingController _falLicense;
  late final TextEditingController _extraLicense;
  late final TextEditingController _rightsNotes;
  DateTime? _adLicenseExpiry;
  bool _hasDisputes = false;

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

  /// Who is signed in on this build, or '' when nobody is — see
  /// [SignedIn.phone], which never throws. The draft store and the submit path
  /// both key off it.
  static String get _sessionPhone => SignedIn.phone;
  PropertyTypeSpec? get _typeSpec =>
      _typeKey == null ? null : kPropertyTypes[_typeKey];
  bool get _isWanted => _offer?.group == PropertyOfferGroup.wanted;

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
  /// And it must not be WIDER either, which is what `!_isEditing` is for.
  /// `publisherIdentityOk()` guards `properties` **create** and nothing else,
  /// deliberately: whether advertisers who already published must be retired or
  /// grandfathered is REGA's call (`TODO.md` task 75), and create-only means
  /// the default is grandfathered. Blocking an edit would answer that question
  /// by accident, in the strictest direction — and editing is also how a lapsed
  /// licence is RENEWED, so it would strand an unverified advertiser with a
  /// listing they can neither renew nor correct.
  ///
  /// And since 18 Nov 2026 (owner: «at the last step ask them to verify through nafath to continue»), also while the
  /// server offers Nafath in the app ([_nafathOffered]), gate or not: the last step asks for it, and «إرسال للمراجعة»
  /// opens the Nafath sheet first.
  bool get _nafathBlocks =>
      !_isEditing &&
      !_nafathDone &&
      (_nafathGate.requiredForPublishers || _nafathOffered);

  /// The server answers `GET /nafath/mfa/current` (Nafath in the app is on). Read once, when the form opens.
  bool _nafathOffered = false;

  /// Verified: the account's flag, or the Nafath sheet just now.
  late bool _nafathDone = widget.user.nafathVerified;

  Future<void> _loadNafathOffer() async {
    if (_isEditing || _nafathDone) return;
    try {
      await NafathMfa.choose().current();
    } on NafathMfaFailure catch (_) {
      return;
    }
    if (mounted) setState(() => _nafathOffered = true);
  }

  /// The Nafath sheet over the form (the draft stays as it is). True once verified.
  Future<bool> _verifyNafath() async {
    final bool ok = await showNafathVerifySheet(context, gate: _nafathGate, onVerified: readMeAgain(context));
    if (ok && mounted) {
      setState(() {
        _nafathDone = true;
        _error = null;
      });
    }
    return ok;
  }

  Widget _nafathCard() {
    if (_isEditing) return const SizedBox.shrink();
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
    _price = TextEditingController(
        text: existing == null || existing.price <= 0
            ? ''
            : existing.price.toInt().toString());
    _area = TextEditingController(
        text: existing == null || existing.area <= 0
            ? ''
            : existing.area.toInt().toString());
    // No field asks for it any more (owner, 10 Nov 2026: contact is through the app only): a new
    // advert carries none, and an edit re-sends the stored one.
    _contact = TextEditingController(text: existing?.contactPhone ?? '');
    // A lapsed licence never carries over — see the class doc.
    final bool freshLicence = existing?.isLicenceExpired ?? false;
    _adLicense = TextEditingController(
        text: freshLicence ? '' : (existing?.adLicenseNumber ?? ''));
    _falLicense = TextEditingController(text: existing?.falLicenseNumber ?? '');
    _extraLicense =
        TextEditingController(text: existing?.extraLicenseNumber ?? '');
    _rightsNotes = TextEditingController(text: existing?.rightsNotes ?? '');
    if (!freshLicence && existing != null) {
      _adLicenseExpiry = DateTime.tryParse(existing.adLicenseExpiry);
    }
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
    if (!AllCities.isPlace(_location.city)) _location.city = '';

    if (!_isEditing) _restoreDraft();
  }

  @override
  void dispose() {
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
        'role': _role.name,
        'adLicense': _adLicense.text,
        'adLicenseExpiry': _adLicenseExpiry?.toString(),
        'falLicense': _falLicense.text,
        'extraLicense': _extraLicense.text,
        'rightsNotes': _rightsNotes.text,
        'hasDisputes': _hasDisputes,
      };

  Future<void> _saveDraft() async {
    final String phone = _sessionPhone;
    if (phone.isEmpty) return;
    // An empty form is not a draft worth keeping.
    if (_typeKey == null && _title.text.trim().isEmpty && _images.isEmpty) {
      return;
    }
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      await prefs.setString('propertyDraft|$phone', jsonEncode(_draftJson()));
    } catch (_) {}
  }

  Future<void> _clearDraft() async {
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
      final String city = (d['city'] ?? '').toString();
      if (AllCities.isPlace(city)) _location.city = city;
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
      _role = _roleFromName((d['role'] ?? '').toString());
      // No 'contact': the form asks no number now (a draft saved before that held what the owner typed there).
      _adLicense.text = (d['adLicense'] ?? '').toString();
      _adLicenseExpiry =
          DateTime.tryParse((d['adLicenseExpiry'] ?? '').toString());
      _falLicense.text = (d['falLicense'] ?? '').toString();
      _extraLicense.text = (d['extraLicense'] ?? '').toString();
      _rightsNotes.text = (d['rightsNotes'] ?? '').toString();
      _hasDisputes = d['hasDisputes'] == true;
    });
  }

  static AdvertiserRole _roleFromName(String name) {
    for (final AdvertiserRole role in AdvertiserRole.values) {
      if (role.name == name) return role;
    }
    return AdvertiserRole.owner;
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
        return validateSpecs(spec, _offer!, _specs);
      case 3:
        final String priceText = _price.text.trim();
        if (priceText.isNotEmpty) {
          final num? price = num.tryParse(priceText);
          if (price == null || price < 0 || price > 100000000000) {
            return 'أدخل سعرًا صحيحًا بالريال، أو اتركه فارغًا («على السوم»)';
          }
        }
        final String areaText = _area.text.trim();
        if (areaText.isNotEmpty) {
          final num? area = num.tryParse(areaText);
          if (area == null || area < 0 || area > 10000000) {
            return 'أدخل مساحة صحيحة بالمتر المربع';
          }
        }
        if (!_isWanted && _images.length < kMinPropertyImages) {
          return 'أضف $kMinPropertyImages صور على الأقل توضح العقار';
        }
        return null;
      case 4:
        final String title = _title.text.trim();
        if (title.length < _Limits.titleMin) {
          return 'اكتب عنوانًا واضحًا للإعلان — ${_Limits.titleMin} أحرف على الأقل';
        }
        if (_description.text.trim().length < 20) {
          return 'اكتب وصفًا للعقار — 20 حرفًا على الأقل';
        }
        if (!_isWanted) {
          if (_adLicense.text.trim().isEmpty) {
            return 'رقم ترخيص الإعلان العقاري مطلوب نظامًا — أصدره مجانًا من '
                'منصة الهيئة العامة للعقار ثم أدخله هنا';
          }
          if (_adLicenseExpiry == null) {
            return 'حدد تاريخ انتهاء ترخيص الإعلان';
          }
          if (!_adLicenseExpiry!.isAfter(DateTime.now())) {
            return 'ترخيص الإعلان منتهي الصلاحية — أصدر ترخيصًا جديدًا';
          }
        }
        if (_role != AdvertiserRole.owner &&
            _falLicense.text.trim().isEmpty) {
          return 'رقم رخصة فال مطلوب للوسطاء والمفوضين';
        }
        if (_offer?.extraLicenceLabel != null &&
            _extraLicense.text.trim().isEmpty) {
          return '${_offer!.extraLicenceLabel} مطلوب لهذا النوع من العروض';
        }
        if (_hasDisputes && _rightsNotes.text.trim().isEmpty) {
          return 'اذكر تفاصيل النزاع أو الحقوق المرتبطة بالعقار — الإفصاح '
              'مطلوب نظامًا';
        }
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
    if (!_isEditing &&
        cubit.myPendingCount >= PropertiesCubit.maxPendingPerUser) {
      setState(() => _error =
          'لديك ${PropertiesCubit.maxPendingPerUser} إعلانات قيد المراجعة — '
          'انتظر اعتمادها قبل إضافة المزيد');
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
      advertiserRole: _role,
      propertyType: _typeKey!,
      offerType: _offer!,
      region: existing?.region ?? '',
      city: _location.city,
      district: _location.district.trim(),
      lat: _location.lat,
      lng: _location.lng,
      locationUrl: _location.locationUrl.trim(),
      area: num.tryParse(_area.text.trim()) ?? 0,
      price: num.tryParse(_price.text.trim()) ?? 0,
      priceNegotiable: _negotiable,
      images: _isWanted ? <String>[] : _images.urls,
      uploadIds: _isWanted ? const <String?>[] : _images.uploadIds,
      specs: Map<String, dynamic>.from(_specs)
        ..removeWhere((String key, dynamic value) => value == null),
      adLicenseNumber: _isWanted ? '' : _adLicense.text.trim(),
      adLicenseExpiry:
          _isWanted || _adLicenseExpiry == null ? '' : _adLicenseExpiry.toString(),
      falLicenseNumber: _falLicense.text.trim(),
      extraLicenseNumber: _extraLicense.text.trim(),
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

  // ------------------------------------------------------------------ step 1

  Widget _stepTypeAndOffer() {
    final PropertyTypeSpec? spec = _typeSpec;
    return _stepBody(<Widget>[
      _label('التصنيف'),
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
      _label('نوع العقار'),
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
      if (spec != null) ...<Widget>[
        SizedBox(height: 18.h),
        _label('نوع العرض'),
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
    final List<SpecField> fields = fieldsFor(spec, _offer!);
    return _stepBody(<Widget>[
      _label(
        'مواصفات ${spec.label}',
        'الحقول المعلمة بـ * مطلوبة — البقية اختيارية وتزيد وضوح إعلانك',
      ),
      SizedBox(height: 12.h),
      for (final SpecField field in fields) ...<Widget>[
        SpecFieldInput(
          // Keyed by type+field so switching types rebuilds inputs rather
          // than reusing another type's controllers.
          key: ValueKey<String>('${spec.key}|${field.key}'),
          field: field,
          value: _specs[field.key],
          enabled: !_busy,
          allowOther: true,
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

  // ------------------------------------------------------------------ step 4

  Widget _stepPriceAndPhotos() {
    return _stepBody(<Widget>[
      _label(
        _offer?.group == PropertyOfferGroup.rent ? 'قيمة الإيجار' : 'السعر',
        'اتركه فارغًا ليظهر «على السوم»',
      ),
      SizedBox(height: 8.h),
      CustomField(
        width: double.infinity,
        height: 52.h,
        maxLength: 12,
        controller: _price,
        enabled: !_busy,
        perText: _offer?.priceUnitLabel ?? 'ريال',
        keyType: TextInputType.number,
        inputFormatters: <TextInputFormatter>[
          FilteringTextInputFormatter.digitsOnly,
        ],
        textDirection: TextDirection.ltr,
        textAlign: TextAlign.left,
        hint: 'مثال: 850000',
        onTap: () => adjustCursor(_price, setState),
      ),
      SizedBox(height: 10.h),
      Row(
        children: <Widget>[
          Expanded(
            child: Text(
              'السعر قابل للتفاوض',
              style: TextStyle(fontSize: 13.r, color: AppTheme.textPrimary),
            ),
          ),
          Switch(
            value: _negotiable,
            activeThumbColor: AppTheme.accent,
            onChanged:
                _busy ? null : (bool next) => setState(() => _negotiable = next),
          ),
        ],
      ),
      SizedBox(height: 14.h),
      _label('المساحة', 'بالمتر المربع'),
      SizedBox(height: 8.h),
      CustomField(
        width: double.infinity,
        height: 52.h,
        maxLength: 9,
        controller: _area,
        enabled: !_busy,
        perText: 'م²',
        keyType: TextInputType.number,
        inputFormatters: <TextInputFormatter>[
          FilteringTextInputFormatter.digitsOnly,
        ],
        textDirection: TextDirection.ltr,
        textAlign: TextAlign.left,
        hint: 'مثال: 180',
        onTap: () => adjustCursor(_area, setState),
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
      _label('عنوان الإعلان', 'سطر واحد يظهر على البطاقة'),
      SizedBox(height: 8.h),
      CustomField(
        width: double.infinity,
        height: 56.h,
        maxLength: _Limits.title,
        controller: _title,
        enabled: !_busy,
        hint: 'مثال: شقة 3 غرف حي النرجس — دور أول مع مصعد',
        onChanged: (_) => setState(() {}),
        onTap: () => adjustCursor(_title, setState),
      ),
      SizedBox(height: 14.h),
      _label('وصف العقار'),
      SizedBox(height: 8.h),
      CustomField(
        width: double.infinity,
        height: 130.h,
        maxLines: 6,
        maxLength: _Limits.description,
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
          for (final AdvertiserRole role in AdvertiserRole.values)
            ChoiceChip(
              label: Text(role.label, style: TextStyle(fontSize: 12.r)),
              selected: _role == role,
              selectedColor: AppTheme.tint,
              onSelected:
                  _busy ? null : (_) => setState(() => _role = role),
            ),
        ],
      ),
      if (!_isWanted) ...<Widget>[
        SizedBox(height: 18.h),
        _label(
          'رقم ترخيص الإعلان العقاري',
          'إلزامي نظامًا لكل إعلان — يصدر مجانًا من منصة الهيئة العامة للعقار '
              'ويظهر الرقم وتاريخ انتهائه على إعلانك',
        ),
        SizedBox(height: 8.h),
        CustomField(
          width: double.infinity,
          height: 52.h,
          maxLength: _Limits.licence,
          controller: _adLicense,
          enabled: !_busy,
          textDirection: TextDirection.ltr,
          textAlign: TextAlign.left,
          hint: 'مثال: 7200012345',
          onTap: () => adjustCursor(_adLicense, setState),
        ),
        SizedBox(height: 10.h),
        _expiryPicker(),
      ],
      if (_role != AdvertiserRole.owner) ...<Widget>[
        SizedBox(height: 14.h),
        _label('رقم رخصة فال للوساطة العقارية'),
        SizedBox(height: 8.h),
        CustomField(
          width: double.infinity,
          height: 52.h,
          maxLength: _Limits.licence,
          controller: _falLicense,
          enabled: !_busy,
          textDirection: TextDirection.ltr,
          textAlign: TextAlign.left,
          hint: 'مثال: 1100012345',
          onTap: () => adjustCursor(_falLicense, setState),
        ),
      ],
      if (_offer?.extraLicenceLabel != null) ...<Widget>[
        SizedBox(height: 14.h),
        _label(_offer!.extraLicenceLabel!),
        SizedBox(height: 8.h),
        CustomField(
          width: double.infinity,
          height: 52.h,
          maxLength: _Limits.licence,
          controller: _extraLicense,
          enabled: !_busy,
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
                : (bool next) => setState(() => _hasDisputes = next),
          ),
        ],
      ),
      if (_hasDisputes) ...<Widget>[
        SizedBox(height: 8.h),
        CustomField(
          width: double.infinity,
          height: 90.h,
          maxLines: 4,
          maxLength: _Limits.rightsNotes,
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

  Widget _expiryPicker() {
    final DateTime? expiry = _adLicenseExpiry;
    final String label = expiry == null
        ? 'تاريخ انتهاء الترخيص'
        : 'ينتهي في ${expiry.year}-${expiry.month.toString().padLeft(2, '0')}-${expiry.day.toString().padLeft(2, '0')}';
    return InkWell(
      borderRadius: BorderRadius.circular(14.r),
      onTap: _busy
          ? null
          : () async {
              FocusScope.of(context).unfocus();
              final DateTime now = DateTime.now();
              final DateTime? picked = await showDatePicker(
                context: context,
                initialDate: expiry ?? now.add(const Duration(days: 180)),
                firstDate: now,
                lastDate: now.add(const Duration(days: 366 * 3)),
              );
              if (picked != null) {
                setState(() => _adLicenseExpiry = picked);
              }
            },
      child: Container(
        height: 52.h,
        padding: EdgeInsets.symmetric(horizontal: 12.w),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(14.r),
          border: Border.all(color: AppTheme.border),
        ),
        child: Row(
          children: <Widget>[
            Icon(Icons.event_outlined, size: 20.r, color: AppTheme.accent),
            SizedBox(width: 10.w),
            Text(
              label,
              style: TextStyle(
                fontSize: 13.r,
                color: expiry == null
                    ? AppTheme.textFaint
                    : AppTheme.textPrimary,
              ),
            ),
          ],
        ),
      ),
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
      area: num.tryParse(_area.text.trim()) ?? 0,
      price: num.tryParse(_price.text.trim()) ?? 0,
      images: _images.urls,
      specs: _specs,
      adLicenseNumber: _adLicense.text.trim(),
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
