// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../data.dart';
import '../../data/places.dart' show Districts;
import '../../data/api/photo_uploads.dart';
import '../../data/marketplace/listing_schema.dart';
import '../../data/models/company_model.dart';
import '../../logic/moderation/content_filter.dart';
import '../../logic/session/signed_in.dart';
import '../../data/models/listing_model.dart';
import '../../logic/listings_cubit/listings_cubit.dart';
import '../../logic/listings_cubit/listings_states.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/place_picker.dart';
import '../widgets/custom_textformfield.dart';
import '../widgets/home/profile_section.dart';
import '../widgets/properties/spec_field_input.dart';
import '../widgets/request/site_photos.dart';
import '../widgets/nafath/nafath_guard.dart';

/// Field ceilings, mirroring the API's draft schema (`DRAFT_BODY`,
/// listing-routes.ts) and `LISTING_LIMITS` in `webapp/src/lib/models/listing.ts`.
///
/// ALL THREE MUST STAY IN SYNC — a form that accepts more than the API does
/// produces a publish that fails at the last step with nothing useful to say.
class _Limits {
  _Limits._();

  static const int title = 80;
  static const int titleMin = 5;
  static const int description = 2000;

  /// Kept although nothing types into the حي any more: it is the ceiling
  /// `firestore.rules` enforces on the Firestore field, and the number the
  /// site's `LISTING_LIMITS.district` mirrors; the API takes a district by id.
  /// Deleting it here would leave the rule as the only place the number is
  /// written down.
  // ignore: unused_field
  static const int district = 60;
  static const int brand = 40;
  static const int model = 40;
}

/// Publishing — or re-publishing — one marketplace listing: a five-step wizard.
///
/// ## What it replaces
///
/// A bottom sheet in `profile_sheets.dart` that asked three questions and
/// **hardcoded `comment: 'comment'`** as the description. 623 of the 624
/// listings in production carry that literal string, because every listing
/// created in the app for a year and a half was written by it.
///
/// ## Why a wizard rather than one scroll
///
/// It asks twenty-plus questions, and *which* questions depends on the first
/// answer: the type picked in step one decides the whole of step two, and the
/// family that type belongs to decides whether the seller is asked about
/// package weight or engine hours. A single scroll of that is unreadable.
///
/// The steps mirror the site's five sections exactly — الصنف ونوع العرض,
/// مواصفات X, الكمية والسعر, الموقع والتواصل, العنوان والصور — because a
/// seller who starts on the phone and finishes in the browser must be asked
/// the same things in the same order.
///
/// ## PageView mechanics that bite
///
/// Off-screen pages get disposed, so **every answer lives in this `State`** —
/// controllers, the specs map, the image list — never in the step widgets.
/// Navigation is by the buttons only (`NeverScrollableScrollPhysics`): a swipe
/// would skip the per-step validation gate.
///
/// ## The draft
///
/// A five-step form must survive a phone call. Answers are snapshotted into
/// `SharedPreferences` on every step change and restored for seven days.
/// Photos are already uploaded by the picker, so the draft holds their URLs,
/// not their bytes.
///
/// ## What happens on submit
///
/// The listing is written at [ListingStatus.pending] and is invisible to
/// everybody but its seller and the moderators until one lets it through —
/// said on the screen before the button, not discovered after. Editing an
/// approved listing sends it back through review.
class ListingFormPage extends StatefulWidget {
  const ListingFormPage({
    super.key,
    required this.user,
    this.existing,
  });

  /// The publishing account — name and photo are snapshotted onto the listing
  /// so cards draw a seller without a second read.
  final UserModel user;

  /// The listing being edited, or `null` when composing a new one.
  final Listing? existing;

  @override
  State<ListingFormPage> createState() => _ListingFormPageState();
}

class _ListingFormPageState extends State<ListingFormPage> {
  static const List<String> _stepTitles = <String>[
    'الصنف ونوع العرض',
    'المواصفات',
    'الكمية والسعر',
    'الموقع والتواصل',
    'العنوان والصور',
  ];

  final PageController _pager = PageController();
  int _step = 0;

  // Step 1 — what and how.
  ListingFamily _family = ListingFamily.materials;
  ListingGroup? _group;
  String? _typeKey;
  ListingOfferType? _offer;

  // Step 2 — the generated answers.
  final Map<String, dynamic> _specs = <String, dynamic>{};

  // Step 3 — how much, and for how much.
  late final TextEditingController _quantity;
  late final TextEditingController _minOrder;
  late final TextEditingController _price;
  String _unit = '';
  /// What the seller chose for «السعر لكل», or what the listing being edited already said; `null` until one of the two.
  ///
  /// The unit sent and drawn is [_priceUnit], derived from this, so that a seller who has chosen nothing gets the unit of
  /// the offer they are making (an item for sale is priced by its own unit, a hire by its period), and one who changes the
  /// offer afterwards is not left holding a choice the new offer does not take. «الإجمالي» was the default here once, to
  /// add no claim the seller never made; it read as 45 riyals for 500 م² (pathwalk F42, owner 25 Nov 2026: «30-fix it»).
  ListingPriceUnit? _priceUnitPick;
  bool _negotiable = false;

  // Step 4 — where, and who to call.
  String _city = '';
  late final TextEditingController _district;
  late final TextEditingController _contact;

  // Step 5 — how it reads, and what it looks like.
  late final TextEditingController _title;
  late final TextEditingController _description;
  late final TextEditingController _brand;
  late final TextEditingController _model;
  late List<PickedPhoto> _images;

  bool _busy = false;
  String? _error;

  /// Photos still uploading ([SitePhotoPicker.onUploadingChanged]): the send waits for them, as the project form's
  /// does — a photo joins [_images] only once its upload is done.
  int _uploading = 0;
  bool get _photosUploading => _uploading > 0;

  void _uploadingNow(int n) {
    if (!mounted) return;
    setState(() {
      _uploading = n;
      if (!_photosUploading && _error == ListingFormPageWait.text) _error = null;
    });
  }

  bool get _isEditing => widget.existing != null;

  ListingTypeSpec? get _typeSpec =>
      _typeKey == null ? null : kListingTypes[_typeKey];

  bool get _isWanted => _offer?.group == ListingOfferGroup.wanted;

  /// An edit of a listing saved with a time unit on an offer that takes none (a migrated «للبيع» advert read «يومي» out of its free text):
  /// the edit KEEPS it, as a choice beside the offer's own, while the offer is still the one it was saved with. The API accepts the unit
  /// unchanged on that same offer and refuses it on any other (`price_unit_not_for_offer`: the whole pairing is what is left alone), so
  /// the choice goes the moment the seller picks another offer, and comes back with the first.
  ListingPriceUnit? get _keptTimedUnit {
    final Listing? existing = widget.existing;
    if (existing == null || _offer != existing.offerType) return null;
    return existing.priceUnit.isTimed && !existing.offerType.takesTimedPrice ? existing.priceUnit : null;
  }

  /// The choices of «السعر لكل» for the offer made: per hour, day, week and month only for a rent ([priceUnitsFor]).
  List<ListingPriceUnit> get _priceUnitChoices {
    final ListingOfferType? offer = _offer;
    if (offer == null) return const <ListingPriceUnit>[ListingPriceUnit.total];
    final List<ListingPriceUnit> units = priceUnitsFor(offer);
    final ListingPriceUnit? kept = _keptTimedUnit;
    return kept != null && !units.contains(kept) ? <ListingPriceUnit>[...units, kept] : units;
  }

  /// What is sent and what is drawn selected: the seller's choice when this offer takes it, else the offer's default.
  ListingPriceUnit get _priceUnit {
    final ListingOfferType? offer = _offer;
    final ListingPriceUnit? pick = _priceUnitPick;
    if (offer == null) return pick ?? ListingPriceUnit.total;
    return pick != null && _priceUnitChoices.contains(pick) ? pick : defaultPriceUnitFor(offer);
  }

  ListingDeliveryScope get _deliveryScope =>
      deliveryScopeFromOption(_specs['deliveryScope'] as String?);

  /// Who is signed in on this build, or `''` when nobody is — see
  /// [SignedIn.phone], which never throws. The draft store and the submit path
  /// both key off it.
  static String get _sessionPhone => SignedIn.phone;

  @override
  void initState() {
    super.initState();
    final Listing? existing = widget.existing;
    _title = TextEditingController(text: existing?.title ?? '');
    _description = TextEditingController(text: existing?.description ?? '');
    _brand = TextEditingController(text: existing?.brand ?? '');
    _model = TextEditingController(text: existing?.model ?? '');
    // No field asks for it any more (owner, 10 Nov 2026: contact is through the app only), so a new
    // listing carries none — the login number is never published — and an edit re-sends the stored one.
    _contact = TextEditingController(text: existing?.contactPhone ?? '');
    _district = TextEditingController(text: existing?.district ?? '');
    _quantity = TextEditingController(
        text: existing == null || existing.quantity <= 0
            ? ''
            : _plain(existing.quantity));
    _minOrder = TextEditingController(
        text: existing == null || existing.minOrder <= 0
            ? ''
            : _plain(existing.minOrder));
    _price = TextEditingController(
        text: existing == null || existing.price <= 0
            ? ''
            : existing.price.toInt().toString());

    if (existing != null) {
      if (kListingTypes.containsKey(existing.category)) {
        _typeKey = existing.category;
        _group = kListingTypes[existing.category]!.group;
        _family = _group!.family;
      }
      _offer = existing.offerType;
      _unit = existing.unit;
      // A listing saved without a price says `unstated`: nothing was chosen, so the offer's own default applies once one is typed.
      _priceUnitPick = existing.priceUnit == ListingPriceUnit.unstated ? null : existing.priceUnit;
      _negotiable = existing.priceNegotiable;
      _specs.addAll(existing.specs);
    }
    _images = PickedPhoto.paired(existing?.images, existing?.uploadIds);
    _city = existing?.city ?? widget.user.location;
    // The 'الكل' sentinel is a filter value, not a place — an account that
    // holds it must not leak it into the form.
    if (!AllCities.isPlace(_city)) _city = '';

    if (!_isEditing) _restoreDraft();
  }

  @override
  void dispose() {
    if (!_isEditing) _saveDraft();
    _pager.dispose();
    _title.dispose();
    _description.dispose();
    _brand.dispose();
    _model.dispose();
    _contact.dispose();
    _district.dispose();
    _quantity.dispose();
    _minOrder.dispose();
    _price.dispose();
    super.dispose();
  }

  static String _plain(num value) =>
      value == value.roundToDouble() ? '${value.toInt()}' : '$value';

  // ------------------------------------------------------------------ drafts

  Map<String, dynamic> _draftJson() => <String, dynamic>{
        'savedAt': DateTime.now().toString(),
        'typeKey': _typeKey,
        'offer': _offer?.name,
        'specs': _specs,
        'quantity': _quantity.text,
        'minOrder': _minOrder.text,
        'unit': _unit,
        'price': _price.text,
        // Only a choice made. The key was `priceUnit` and held «الإجمالي» for a seller who chose nothing; a draft of that
        // kind is not read as a choice (the key is new).
        'priceUnitPick': _priceUnitPick?.name,
        'negotiable': _negotiable,
        'city': _city,
        'district': _district.text,
        'title': _title.text,
        'description': _description.text,
        'brand': _brand.text,
        'model': _model.text,
        'images': _images.toDraft(),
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
      await prefs.setString('listingDraft|$phone', jsonEncode(_draftJson()));
    } catch (_) {}
  }

  Future<void> _clearDraft() async {
    final String phone = _sessionPhone;
    if (phone.isEmpty) return;
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      await prefs.remove('listingDraft|$phone');
    } catch (_) {}
  }

  Future<void> _restoreDraft() async {
    final String phone = _sessionPhone;
    if (phone.isEmpty) return;
    final Map<String, dynamic> draft;
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      final String? raw = prefs.getString('listingDraft|$phone');
      if (raw == null) return;
      final dynamic decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic>) return;
      final DateTime? savedAt =
          DateTime.tryParse((decoded['savedAt'] ?? '').toString());
      if (savedAt == null ||
          DateTime.now().difference(savedAt) > const Duration(days: 7)) {
        await prefs.remove('listingDraft|$phone');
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
      if (kListingTypes.containsKey(typeKey)) {
        _typeKey = typeKey;
        _group = kListingTypes[typeKey]!.group;
        _family = _group!.family;
      }
      final String offer = (d['offer'] ?? '').toString();
      if (offer.isNotEmpty) _offer = listingOfferTypeFrom(offer);
      if (d['specs'] is Map) {
        _specs.addAll(Map<String, dynamic>.from(d['specs'] as Map));
      }
      _quantity.text = (d['quantity'] ?? '').toString();
      _minOrder.text = (d['minOrder'] ?? '').toString();
      _unit = (d['unit'] ?? '').toString();
      _price.text = (d['price'] ?? '').toString();
      _priceUnitPick = _priceUnitFromName((d['priceUnitPick'] ?? '').toString());
      _negotiable = d['negotiable'] == true;
      final String city = (d['city'] ?? '').toString();
      if (AllCities.isPlace(city)) _city = city;
      _district.text = (d['district'] ?? '').toString();
      // No 'contact': the form asks no number now, and a draft saved before that held the login number the form used to fill in.
      _title.text = (d['title'] ?? '').toString();
      _description.text = (d['description'] ?? '').toString();
      _brand.text = (d['brand'] ?? '').toString();
      _model.text = (d['model'] ?? '').toString();
      if (d['images'] is List) {
        _images = PickedPhoto.listFromDraft(d['images'], max: kMaxListingImages);
      }
    });
  }

  static ListingPriceUnit? _priceUnitFromName(String name) {
    for (final ListingPriceUnit u in ListingPriceUnit.values) {
      if (u != ListingPriceUnit.unstated && u.name == name) return u;
    }
    return null;
  }

  // -------------------------------------------------------------- validation

  /// The first thing wrong with [step], or `null`. One message, like every
  /// form here — a listing is one post from the seller's point of view.
  String? _validateStep(int step) {
    switch (step) {
      case 0:
        if (_group == null) return 'اختر القسم';
        if (_typeKey == null) return 'اختر الصنف';
        if (_offer == null) return 'اختر نوع العرض';
        return null;
      case 1:
        final ListingTypeSpec? spec = _typeSpec;
        if (spec == null || _offer == null) return 'اختر الصنف أولاً';
        return validateListingSpecs(spec, _offer!, _specs);
      case 2:
        // A «مطلوب» post is asking, not offering: it has no stock to count and
        // no price to name. The same exemption the catalogue makes by not
        // asking it `kSupplyFields` at all.
        if (!_isWanted) {
          if (_unit.trim().isEmpty) return 'اختر وحدة البيع';
          final num? q = num.tryParse(_quantity.text.trim());
          if (q == null || q <= 0) return 'أدخل الكمية';
          final num mo = num.tryParse(_minOrder.text.trim()) ?? 0;
          if (mo > q) return 'أقل كمية للطلب أكبر من الكمية المتوفرة';
        }
        final String priceText = _price.text.trim();
        if (priceText.isNotEmpty) {
          final num? price = num.tryParse(priceText);
          if (price == null || price < 0 || price > 100000000000) {
            return 'أدخل سعراً صحيحاً بالريال، أو اتركه فارغاً '
                '(«السعر عند الطلب»)';
          }
        }
        return null;
      case 3:
        if (!AllCities.isPlace(_city)) return 'اختر المدينة من القائمة';
        final String? district = Districts.refusalFor(_city, _district.text);
        if (district != null) return district;
        return null;
      case 4:
        final String title = _title.text.trim();
        if (title.length < _Limits.titleMin) {
          return 'اكتب عنواناً واضحاً للعرض — ${_Limits.titleMin} أحرف على '
              'الأقل';
        }
        if (!_isWanted && _images.length < kMinListingImages) {
          return kMinListingImages == 1
              ? 'أضف صورة واحدة على الأقل توضح المعروض'
              : 'أضف $kMinListingImages صور على الأقل توضح المعروض';
        }
        // The same Guideline 1.2 gate every public field passes through.
        final String? obscene = ContentFilter.rejectionReasonForAll(<String?>[
          title,
          _description.text,
          _brand.text,
          _model.text,
          _district.text,
        ]);
        if (obscene != null) return obscene;
        return null;
      default:
        return null;
    }
  }

  // ------------------------------------------------------------------ submit

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    // A photo joins the list only once its upload is done, so a send now would go without it.
    if (_photosUploading) {
      setState(() => _error = ListingFormPageWait.text);
      return;
    }
    // Every step, not just the last — an edited draft can carry a stale answer
    // behind an already-passed gate.
    for (int step = 0; step < _stepTitles.length; step++) {
      final String? problem = _validateStep(step);
      if (problem != null) {
        setState(() {
          _error = problem;
          if (step != _step && step < _stepTitles.length - 1) {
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
          _error = 'انتهت جلسة الدخول. سجّل الدخول مرة أخرى لنشر عرضك');
      return;
    }

    final ListingsCubit cubit = context.read<ListingsCubit>();
    if (!_isEditing && cubit.myPendingCount >= ListingsCubit.maxPendingPerUser) {
      setState(() => _error = ListingsCubit.tooManyPendingText);
      return;
    }

    // Nafath before the write (0498; the owner, 20 Nov 2026): a new good and an edit alike (an edit sends it back to
    // review), the sheet over the form, which goes on once verified.
    if (!await requireNafath(context) || !mounted) return;

    setState(() {
      _busy = true;
      _error = null;
    });

    final Listing? existing = widget.existing;
    final DateTime now = DateTime.now();
    final num price = num.tryParse(_price.text.trim()) ?? 0;
    final Listing listing = Listing(
      id: existing?.id ?? '',
      ownerPhone: uid,
      ownerName: widget.user.name,
      ownerImageUrl: widget.user.imageUrl,
      contactPhone: _contact.text.trim(),
      title: _title.text.trim(),
      description: _description.text.trim(),
      category: _typeKey!,
      offerType: _offer!,
      // Lifted out of `specs` into fields of their own, which the API takes as
      // such and its board filters on (H1's `condition`, `brand`).
      condition: conditionFromOption(_specs['condition'] as String?),
      brand: _brand.text.trim(),
      model: _model.text.trim(),
      quantity: num.tryParse(_quantity.text.trim()) ?? 0,
      unit: _unit,
      minOrder: num.tryParse(_minOrder.text.trim()) ?? 0,
      price: price,
      // «السعر عند الطلب» has no unit to be per. Storing one would render as
      // «0 ريال / طن».
      priceUnit: price > 0 ? _priceUnit : ListingPriceUnit.unstated,
      priceNegotiable: _negotiable,
      // Never written by this form. It exists for the 624 migrated listings
      // whose price was free text — «من ٥٠٠ إلى ١٠٠٠» — and is preserved on
      // an edit rather than re-typed.
      priceText: existing?.priceText ?? '',
      // No tax is asked (the owner, 18 Nov 2026): an edit keeps what the advert already held.
      vatIncluded: existing?.vatIncluded ?? false,
      region: AllCities.regionOf(_city),
      city: _city,
      district: _district.text.trim(),
      placeTags: listingPlaceTags(_city, _district.text.trim()),
      locationUrl: existing?.locationUrl ?? '',
      // Derived from «نطاق التوصيل», never asked separately — see the note on
      // `deliveryAvailable` in `webapp/src/components/me/ListingForm.tsx`,
      // which had a second control for the same fact and could contradict it.
      deliveryAvailable: deliveryAvailableFor(_deliveryScope),
      deliveryScope: _deliveryScope,
      images: _isWanted ? <String>[] : _images.urls,
      uploadIds: _isWanted ? const <String?>[] : _images.uploadIds,
      specs: Map<String, dynamic>.from(_specs)
        ..removeWhere((String key, dynamic value) => value == null),
      // An edit keeps its original date — no queue jumping; the run restarts.
      date: existing?.date ?? now.toString(),
      expiresAt:
          now.add(const Duration(days: kListingDurationDays)).toString(),
      status: ListingStatus.pending,
      dealStatus: existing?.dealStatus ?? ListingDealStatus.available,
      reviewNote: '',
      reviewedAt: '',
      reviewedBy: '',
      isActive: true,
      views: existing?.views ?? 0,
      legacySlug: existing?.legacySlug ?? '',
    );

    late final bool ok;
    try {
      ok = _isEditing
          ? await cubit.resubmit(listing)
          : await cubit.publish(listing) != null;
    } finally {
      // Always, even if the call throws. `_busy` disables every control on the
      // form; leaving it set turns a failed submit into a screen where nothing
      // responds and the only way out is to kill the app and lose the draft.
      if (mounted) setState(() => _busy = false);
    }

    if (!mounted) return;
    if (!ok) {
      // THE SERVER'S OWN REASON when it has one (H4d-1) — a unit the catalogue does not pair, a
      // photograph with no upload — and «عروضي»'s sentence for each failure it names: the eleventh
      // listing waiting arrives as the cubit's token, not the server's code, and read through
      // `kApiMessages` alone it fell to the general sentence. A seller has to be able to act on it.
      final ListingsStates state = cubit.state;
      final String? code = state is ListingsActionFailureState ? state.error : null;
      // A district the catalogue does not hold for the city, in the site's sentence (rule 3).
      if (code == 'unknown_district') {
        setState(() => _error = Districts.refusal(_city.trim()));
        return;
      }
      setState(() => _error =
          ListingsCubit.failureText(code, otherwise: 'تعذر إرسال العرض، برجاء المحاولة مرة أخرى'));
      return;
    }
    // An edit says what became of it, in the cubit's words: back into review, or — nothing
    // changed — kept as it was (R22-W13-1). Read now, before the draft's await lets another
    // state in.
    final ListingsStates done = cubit.state;
    final String said =
        _isEditing && done is ListingsActionSuccessState ? done.message : 'تم إرسال عرضك للمراجعة';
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
        _isEditing ? 'تعديل العرض' : 'أضف عرضاً للسوق',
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
                    _stepSpecs(),
                    _stepQuantityAndPrice(),
                    _stepLocationAndContact(),
                    _stepTitleAndPhotos(),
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
            style: TextStyle(
                fontSize: 11.r, height: 1.5, color: AppTheme.textFaint),
          ),
        ],
      ],
    );
  }

  // ------------------------------------------------------------------ step 1

  Widget _stepTypeAndOffer() {
    final ListingTypeSpec? spec = _typeSpec;
    return _stepBody(<Widget>[
      // Family first, then group, then type. A hundred-odd types in one flat
      // wrap is not a picker anybody reads, and the family is the question a
      // seller can answer without thinking: is this stuff, a machine, a tool
      // or a part? «أخرى» is fifth and last, for the seller none of the four
      // fits — without it that seller picks a wrong one, and a wrong family is
      // a listing filed where nobody looks for it.
      _label('نوع المعروض'),
      SizedBox(height: 8.h),
      Wrap(
        spacing: 8.w,
        runSpacing: 8.h,
        children: <Widget>[
          for (final ListingFamily family in ListingFamily.values)
            ChoiceChip(
              label: Text(family.label, style: TextStyle(fontSize: 12.r)),
              selected: _family == family,
              selectedColor: AppTheme.tint,
              onSelected: _busy
                  ? null
                  : (_) => setState(() {
                        if (_family == family) return;
                        _family = family;
                        // A group from another family is no longer valid, and
                        // neither are the answers under it.
                        _group = null;
                        _typeKey = null;
                        _offer = null;
                        _specs.clear();
                        _unit = '';
                      }),
            ),
        ],
      ),
      SizedBox(height: 18.h),
      _label('القسم'),
      SizedBox(height: 8.h),
      Wrap(
        spacing: 8.w,
        runSpacing: 8.h,
        children: <Widget>[
          for (final ListingGroup group in groupsInFamily(_family))
            ChoiceChip(
              label: Text(group.label, style: TextStyle(fontSize: 12.r)),
              selected: _group == group,
              selectedColor: AppTheme.tint,
              onSelected: _busy
                  ? null
                  : (_) => setState(() {
                        if (_group == group) return;
                        _group = group;
                        _typeKey = null;
                        _offer = null;
                        _specs.clear();
                        _unit = '';
                      }),
            ),
        ],
      ),
      if (_group != null) ...<Widget>[
        SizedBox(height: 18.h),
        _label('الصنف'),
        SizedBox(height: 8.h),
        Wrap(
          spacing: 8.w,
          runSpacing: 8.h,
          children: <Widget>[
            for (final ListingTypeSpec type in typesInGroup(_group!))
              ChoiceChip(
                label: Text(type.label, style: TextStyle(fontSize: 12.r)),
                selected: _typeKey == type.key,
                selectedColor: AppTheme.tint,
                labelStyle: TextStyle(
                  fontSize: 12.r,
                  fontWeight: _typeKey == type.key
                      ? FontWeight.bold
                      : FontWeight.normal,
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
                            // Cement is sold in أكياس and rebar in أطنان — a
                            // unit from the previous type is nonsense here.
                            if (!type.units.contains(_unit)) _unit = '';
                          }
                          _typeKey = type.key;
                        }),
              ),
          ],
        ),
      ],
      if (spec != null) ...<Widget>[
        SizedBox(height: 18.h),
        _label('نوع العرض'),
        SizedBox(height: 8.h),
        Wrap(
          spacing: 8.w,
          runSpacing: 8.h,
          children: <Widget>[
            for (final ListingOfferType offer in spec.offerTypes)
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
                    // The offer group changes which questions step 2 asks, so
                    // answers that no longer apply have to go with it.
                    : (_) => setState(() {
                          if (_offer?.group != offer.group) _specs.clear();
                          _offer = offer;
                        }),
              ),
          ],
        ),
        if (_isWanted) ...<Widget>[
          SizedBox(height: 12.h),
          _note(
            'إعلان «مطلوب» يصف ما تبحث عنه — لا يحتاج صوراً ولا كمية ولا '
            'سعراً.',
          ),
        ],
      ],
    ]);
  }

  // ------------------------------------------------------------------ step 2

  Widget _stepSpecs() {
    final ListingTypeSpec? spec = _typeSpec;
    if (spec == null || _offer == null) {
      return _stepBody(<Widget>[
        Padding(
          padding: EdgeInsets.symmetric(vertical: 40.h),
          child: Text(
            'اختر الصنف ونوع العرض أولاً',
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
        'الحقول المعلمة بـ * مطلوبة — البقية اختيارية وتزيد وضوح عرضك',
      ),
      SizedBox(height: 12.h),
      for (final SpecField field in fields) ...<Widget>[
        SpecFieldInput(
          // Keyed by type+offer+field so switching either rebuilds the inputs
          // rather than reusing another question's controller.
          key: ValueKey<String>('${spec.key}|${_offer!.name}|${field.key}'),
          field: field,
          value: _specs[field.key],
          enabled: !_busy,
          // setState, not a bare mutation: `SpecFieldInput` is controlled — it
          // draws its chips and its switch from `widget.value` and keeps no
          // copy. Writing into the map without rebuilding stores the answer
          // and changes nothing on screen.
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

  // ------------------------------------------------------------------ step 3

  Widget _stepQuantityAndPrice() {
    final ListingTypeSpec? spec = _typeSpec;
    final List<String> units = spec?.units ?? kListingUnits;
    return _stepBody(<Widget>[
      if (_isWanted)
        _note(
          'عرض «مطلوب» — الكمية والسعر اختياريان، اكتب ما تبحث عنه وميزانيتك '
          'إن أردت.',
        ),
      if (_isWanted) SizedBox(height: 14.h),
      _label('وحدة البيع', 'كيف يُباع هذا الصنف: بالطن، بالكيس، بالمتر…'),
      SizedBox(height: 8.h),
      Wrap(
        spacing: 8.w,
        runSpacing: 8.h,
        children: <Widget>[
          for (final String unit in units)
            ChoiceChip(
              label: Text(unit, style: TextStyle(fontSize: 12.r)),
              selected: _unit == unit,
              selectedColor: AppTheme.tint,
              onSelected:
                  _busy ? null : (_) => setState(() => _unit = unit),
            ),
        ],
      ),
      SizedBox(height: 18.h),
      _label('الكمية المتوفرة'),
      SizedBox(height: 8.h),
      CustomField(
        width: double.infinity,
        height: 52.h,
        maxLength: 9,
        controller: _quantity,
        enabled: !_busy,
        perText: _unit.isEmpty ? null : _unit,
        keyType: TextInputType.number,
        inputFormatters: <TextInputFormatter>[
          FilteringTextInputFormatter.digitsOnly,
        ],
        textDirection: TextDirection.ltr,
        textAlign: TextAlign.left,
        hint: 'مثال: 200',
        onChanged: (_) => setState(() {}),
        onTap: () => adjustCursor(_quantity, setState),
      ),
      SizedBox(height: 14.h),
      _label('أقل كمية للطلب', 'اتركها فارغة إذا كنت تبيع أي كمية'),
      SizedBox(height: 8.h),
      CustomField(
        width: double.infinity,
        height: 52.h,
        maxLength: 9,
        controller: _minOrder,
        enabled: !_busy,
        perText: _unit.isEmpty ? null : _unit,
        keyType: TextInputType.number,
        inputFormatters: <TextInputFormatter>[
          FilteringTextInputFormatter.digitsOnly,
        ],
        textDirection: TextDirection.ltr,
        textAlign: TextAlign.left,
        hint: 'مثال: 10',
        onTap: () => adjustCursor(_minOrder, setState),
      ),
      SizedBox(height: 18.h),
      _label('السعر', 'اتركه فارغاً ليظهر «السعر عند الطلب»'),
      SizedBox(height: 8.h),
      CustomField(
        width: double.infinity,
        height: 52.h,
        maxLength: 12,
        controller: _price,
        enabled: !_busy,
        perText: 'ريال',
        keyType: TextInputType.number,
        inputFormatters: <TextInputFormatter>[
          FilteringTextInputFormatter.digitsOnly,
        ],
        textDirection: TextDirection.ltr,
        textAlign: TextAlign.left,
        hint: 'مثال: 900',
        onChanged: (_) => setState(() {}),
        onTap: () => adjustCursor(_price, setState),
      ),
      SizedBox(height: 12.h),
      _label(
        'السعر لكل',
        // The whole point of this control: «٩٠٠ ريال» and «٩٠٠ ريال / طن» are
        // different offers, and the marketplace this replaces could not tell
        // them apart because price was free text.
        'يظهر بجانب السعر — «٩٠٠ ريال / طن» ليست «٩٠٠ ريال»',
      ),
      SizedBox(height: 8.h),
      Wrap(
        spacing: 8.w,
        runSpacing: 8.h,
        children: <Widget>[
          for (final ListingPriceUnit u in _priceUnitChoices)
            ChoiceChip(
              label: Text(
                u == ListingPriceUnit.perUnit && _unit.isNotEmpty
                    ? 'لكل $_unit'
                    : u.label,
                style: TextStyle(fontSize: 12.r),
              ),
              selected: _priceUnit == u,
              selectedColor: AppTheme.tint,
              onSelected:
                  _busy ? null : (_) => setState(() => _priceUnitPick = u),
            ),
        ],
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
    ]);
  }

  // ------------------------------------------------------------------ step 4

  Widget _stepLocationAndContact() {
    return _stepBody(<Widget>[
      // المنطقة ← المدينة ← الحي, all picked. The حي was a free-text box, and a
      // listing filed under «المستودعات — طريق الخرج» is invisible to every
      // filter — the same defect the city field was fixed for, one level down.
      PlaceField(
        value: PlaceSelection(city: _city, district: _district.text.trim()),
        enabled: !_busy,
        label: 'الموقع',
        hint: 'اختر المنطقة ثم المدينة ثم الحي',
        onChanged: (PlaceSelection picked) {
          // The picker never offers 'الكل' as a place, but the guard stays:
          // this is the value the marketplace filters compare by equality.
          if (!AllCities.isPlace(picked.city)) return;
          setState(() {
            _city = picked.city;
            _district.text = picked.district;
          });
        },
      ),
    ]);
  }

  // ------------------------------------------------------------------ step 5

  Widget _stepTitleAndPhotos() {
    return _stepBody(<Widget>[
      _label('عنوان العرض', 'سطر واحد يظهر على البطاقة'),
      SizedBox(height: 8.h),
      CustomField(
        width: double.infinity,
        height: 56.h,
        maxLength: _Limits.title,
        controller: _title,
        enabled: !_busy,
        hint: 'مثال: أسمنت مقاوم — أسمنت اليمامة، توصيل للرياض',
        onChanged: (_) => setState(() {}),
        onTap: () => adjustCursor(_title, setState),
      ),
      SizedBox(height: 14.h),
      _label('الوصف', 'اختياري — لكنه ما يقنع المشتري بمراسلتك'),
      SizedBox(height: 8.h),
      CustomField(
        width: double.infinity,
        height: 130.h,
        maxLines: 6,
        maxLength: _Limits.description,
        controller: _description,
        enabled: !_busy,
        hint: 'اشرح حالة المعروض، مصدره، وما يميّزه…',
        onTap: () => adjustCursor(_description, setState),
      ),
      SizedBox(height: 18.h),
      // Asked of every family, not only equipment. Shown for materials too
      // because the board's brand filter reads this exact field, and a form
      // that hid it for materials left that filter matching nothing on the
      // majority of the catalogue.
      _label('الماركة', 'اختياري — لكن المشترين يبحثون بها'),
      SizedBox(height: 8.h),
      CustomField(
        width: double.infinity,
        height: 52.h,
        maxLength: _Limits.brand,
        controller: _brand,
        enabled: !_busy,
        hint: 'مثال: أسمنت اليمامة / كاتربيلر',
        onTap: () => adjustCursor(_brand, setState),
      ),
      SizedBox(height: 14.h),
      _label('الموديل', 'اختياري'),
      SizedBox(height: 8.h),
      CustomField(
        width: double.infinity,
        height: 52.h,
        maxLength: _Limits.model,
        controller: _model,
        enabled: !_busy,
        hint: 'مثال: 320D',
        onTap: () => adjustCursor(_model, setState),
      ),
      if (!_isWanted) ...<Widget>[
        SizedBox(height: 18.h),
        _label(
          'صور المعروض',
          '${kMinListingImages == 1 ? 'صورة واحدة' : '$kMinListingImages صور'} '
              'على الأقل وحتى $kMaxListingImages — صور واضحة تسرّع اعتماد '
              'العرض',
        ),
        SizedBox(height: 8.h),
        SitePhotoPicker(
          upload: context.read<UsersCubit>().uploadPublicPhoto,
          photos: _images,
          enabled: !_busy,
          maxImages: kMaxListingImages,
          onChanged: (List<PickedPhoto> next) => setState(() => _images = next),
          onUploadingChanged: _uploadingNow,
        ),
      ],
      SizedBox(height: 18.h),
      // Said before the button, not discovered after it.
      _note(
        'يُراجع فريق مقاولون كل عرض قبل نشره. سيصلك إشعار عند الاعتماد أو '
        'الرفض مع السبب، وتجده في «عروضي» على أي حال.',
      ),
    ]);
  }

  Widget _note(String text) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
      decoration: BoxDecoration(
        color: const Color(0xFFE8F0F7),
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: Text(
        text,
        textAlign: TextAlign.start,
        style: TextStyle(
          fontSize: 11.5.r,
          height: 1.6,
          color: const Color(0xFF2E6FA8),
        ),
      ),
    );
  }
}

/// What the form says when its send is tapped while a photo is still uploading ([SitePhotoPicker.onUploadingChanged]).
abstract final class ListingFormPageWait {
  static const String text = 'انتظر حتى يكتمل رفع الصور ثم أرسل عرضك للمراجعة';
}
