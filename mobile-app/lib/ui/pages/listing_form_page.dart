// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show ScrollCacheExtent;
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../data.dart';
import '../../data/places.dart' show Districts;
import '../../data/text_cut.dart' show codePointCount;
import '../../data/api/photo_uploads.dart';
import '../../data/form_number_text.dart';
import '../../data/marketplace/listing_form_plan.dart';
import '../../data/marketplace/listing_schema.dart';
import '../../data/marketplace/listing_words.dart';
import '../../data/models/company_model.dart';
import '../../logic/moderation/content_filter.dart';
import '../../logic/session/signed_in.dart';
import '../../data/models/listing_model.dart';
import '../../logic/listings_cubit/listings_cubit.dart';
import '../../logic/listings_cubit/listings_states.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/marked_field.dart';
import '../widgets/place_picker.dart';
import '../widgets/custom_textformfield.dart';
import '../widgets/number_box_fit.dart';
import '../widgets/marketplace/form_number_formatter.dart';
import '../widgets/marketplace/goods_date_field.dart';
import '../widgets/quotes/quote_terms.dart' show quoteDate, riyadhToday;
import '../widgets/reviews/review_words_limit.dart' show CodePointCounter, CodePointLimit;
import '../widgets/home/profile_section.dart';
import '../widgets/properties/spec_field_input.dart';
import '../widgets/request/site_photos.dart';
import '../widgets/nafath/nafath_guard.dart';

/// Field ceilings, mirroring the API's draft schema (`DRAFT_BODY`,
/// listing-routes.ts) and `LISTING_LIMITS` in `webapp/src/lib/models/listing.ts`.
///
/// ALL THREE MUST STAY IN SYNC — a form that accepts more than the API does
/// produces a publish that fails at the last step with nothing useful to say.
///
/// Every number here is a count of CODE POINTS, which is what the server counts (`title` 5 to 80 and `description` to 2000, Ajv; `CHECK (length(title) BETWEEN 1 AND 80)`,
/// 0090_listings.sql): the boxes carry a [CodePointLimit] and the description a [CodePointCounter], never a text field's own `maxLength` (it counts what a reader sees as one
/// letter, so 80 letters typed with their fatha passed the field and were refused by the server at the send), and the step's gate counts them the same way, of the trimmed text.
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

  /// «الماركة» and «الموديل» (the model's is [kListingModelMaxLength], one number for the box, the fold of an old part's number and the server) are bounded in CODE POINTS, which is what the
  /// server counts (`brand` and `model` `maxLength: 40`, Ajv; `CHECK (length(brand) <= 40)`, 0090_listings.sql): the boxes carry a [CodePointLimit], not a text field's own `maxLength`, which counts
  /// what a reader sees as one letter, so forty letters typed with their marks passed the field and were refused by the server at the send.
  static const int brand = 40;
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
/// The steps are the site's five sections — الصنف ونوع العرض,
/// مواصفات X, الكمية والسعر, الموقع, العنوان والصور (a wish, which has no photographs: العنوان والوصف) — because a
/// seller who starts on the phone and finishes in the browser must be asked
/// the same things in the same order (the site still calls the fourth «الموقع والتواصل» until it
/// catches up). Steps 2 to 5 follow the mode: a sale, a hire, a wish.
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
    @visibleForTesting this.openOnStep = 0,
  }) : assert(openOnStep >= 0 && openOnStep < 5, 'the form has five steps, 0 to 4');

  /// The publishing account — name and photo are snapshotted onto the listing
  /// so cards draw a seller without a second read.
  final UserModel user;

  /// The listing being edited, or `null` when composing a new one.
  final Listing? existing;

  /// The step the form opens on (0 to 4): always the first, in the app. A test of what a send does with a problem it finds in a step already passed (§8.1.2) opens
  /// the form on the last step, because the buttons only ever let a seller forward through the gates, and a stale answer behind one cannot be made by tapping.
  final int openOnStep;

  @override
  State<ListingFormPage> createState() => _ListingFormPageState();
}

class _ListingFormPageState extends State<ListingFormPage> {
  static const List<String> _stepTitles = <String>[
    'الصنف ونوع الإعلان',
    'المواصفات',
    'الكمية والسعر',
    'الموقع',
    'العنوان والصور',
  ];

  /// The title of step [i], which follows the mode for step 3 (goods plan §3.3: «مدة الإيجار والسعر», «الكمية والميزانية», …) and, for step 5, whether the step draws photographs: a wish
  /// has none, so it is «العنوان والوصف» (§3.5). The banner a send raises over a step says its number alone («الخطوة 5: »), so only the header carries the name.
  String _titleOf(int i) => i == 2
      ? listingStepThreeTitle(_mode)
      : i == 4
          ? listingStepFiveTitle(photos: _showsPhotos)
          : _stepTitles[i];

  late final PageController _pager = PageController(initialPage: widget.openOnStep);
  late int _step = widget.openOnStep;

  // Step 1 — what and how.
  ListingFamily _family = ListingFamily.materials;
  ListingGroup? _group;
  String? _typeKey;

  /// The chip picked in step 1: «للبيع», «للإيجار» or «مطلوب». After «مطلوب» the offer is still unknown until «شراء» or «استئجار» is
  /// picked (a type never rented has only the one way, so it is known at once), which is why the chip is kept apart from [_offer].
  ListingOfferChoice? _choice;

  /// The stored offer, always one of the four modes' keys (`sale`, `rent`, `wantedBuy`, `wantedRent`): a form never writes an old key.
  ListingOfferType? _offer;

  // Step 2 — the generated answers.
  final Map<String, dynamic> _specs = <String, dynamic>{};

  /// The questions whose «أخرى» the seller PICKED in this form and has written nothing after: the box under it is on screen, and the bare answer is marked until something is written
  /// (§3.2). An answer a row was saved with is not in it, so an old «أخرى» that a question lists itself stays a good answer until the seller touches it.
  final Set<String> _unwrittenOther = <String>{};

  // Step 3 — how much, and for how much.
  late final TextEditingController _quantity;

  /// What deals had taken of the good when the form read it (B10 PT1c-d), sent back with the edit: the server refuses the save
  /// (`taken_since`) when a deal took more since. Read again after that refusal, so the next save carries what is true now.
  num? _soldQuantity;
  late final TextEditingController _minOrder;
  late final TextEditingController _price;
  String _unit = '';

  /// The period a rent, or a wish to rent, is priced by: one of the six, and the whole of its «per». Null until one is picked. A sale has none: it is
  /// priced per its unit, or not at all.
  ListingPriceUnit? _period;
  bool _negotiable = false;

  /// An edit: whether the price, the unit or the period was changed since the form opened. Untouched, the old free-text price an advert migrated with
  /// stays as it was; touched, it is dropped, because «من ٥٠٠ إلى ١٠٠٠» no longer describes the number beside it (goods plan §10.4).
  bool _priceTouched = false;

  /// The total an old sale was priced as, emptied on opening: said under the price until a price is typed (§2.3).
  num? _emptiedTotal;

  // Step 4 — where.
  String _city = '';
  late final TextEditingController _district;
  late final TextEditingController _contact;

  // Step 5 — how it reads, and what it looks like.
  late final TextEditingController _title;
  late final TextEditingController _description;
  late final TextEditingController _brand;
  late final TextEditingController _model;

  /// The type under which the good the form was opened over (an edit, a restored draft) holds a model, or null. «الموديل» is asked only of what has models ([listingAsksModel]); a
  /// model a good already holds under a type that does not ask it stays on screen so the seller sees it and may clear it, and it is sent while it is there (§10, [listingShowsModel]).
  String? _modelHeldFor;

  /// The questions of [kNeverAskedOfType] the good this form was opened over is still ASKED (an old part whose «رقم القطعة» could not fold into the model, [ListingOpening.held]): passed to every door that asks, checks or sends the answers of
  /// step 2, so it is drawn, checked and sent back (R7). It goes with the answers it is about: a different offer or a different type clears the answers, and this with them, as it clears nothing of the model's.
  Set<String> _heldSpecs = <String>{};
  late List<PickedPhoto> _images;

  /// Whether the wish this edit opened over holds photographs. The server takes photographs on a wish, so an older row can hold some; the section is then drawn (optional, with
  /// the photographs it holds) and they are sent, so the seller sees them and may remove or add (§10, [listingShowsPhotos]). Never true for a new wish or a wish with none. It
  /// ends when the seller picks another offer: a sale or a hire asks its own photographs, and coming back to «مطلوب» asks first and takes them off (§10.5).
  bool _wishPhotosHeld = false;

  /// Whether the good this edit opened over is a wish. The page title keeps that mode while a change of the family or the group has cleared the step-1 choice ([listingPageTitle]).
  bool _openedWanted = false;

  bool _busy = false;

  /// What the banner says when it is not about fields: a send refused as a whole, the session ended, photos still uploading, a refusal that names no field the
  /// form draws. A problem a field owns is a mark ([_marks]) instead, and the banner follows it.
  String? _error;

  /// The fields marked red, by id ([ListingFieldIds]) → the sentence under each, in the order the fields are drawn (goods plan §8.1). Every missing or wrong field
  /// of a step is here at once; the banner shows the first. A mark clears when ITS field changes ([_unmark]), the others stay, and all of them go when the
  /// seller leaves the step.
  final Map<String, String> _marks = <String, String>{};

  /// «الخطوة 3: » while the marks were found by a send that took the seller back to an earlier step; empty otherwise (§8.1.2).
  String _marksPrefix = '';

  /// How many scrolls to a field are running now, each of which needs every field of the step built; the list builds only what is near the
  /// screen while this is zero.
  int _scrollsNeedingAll = 0;

  /// How far the step's list builds ahead while a scroll needs every field: more than any step is tall (the biggest, a tower crane for rent, is about 4,000 px).
  static const double _buildEverything = 100000;

  /// The text fields the cursor goes to when one of them is the first marked, by the id they are marked under.
  final Map<String, FocusNode> _focus = <String, FocusNode>{
    for (final String id in _textFieldIds) id: FocusNode(debugLabel: 'goods-$id'),
  };
  static const List<String> _textFieldIds = <String>[
    ListingFieldIds.quantity,
    ListingFieldIds.minOrder,
    ListingFieldIds.price,
    ListingFieldIds.title,
    ListingFieldIds.description,
    ListingFieldIds.brand,
    ListingFieldIds.model,
  ];

  /// Whether the good was sent: from then on the form is finished, and `dispose` must not save a draft of a good that is already published (§10.1).
  bool _sent = false;

  /// The day a restored draft was saved, while the form says it was restored («استعدنا إعلانك الذي لم يُرسل بعد») and offers «ابدأ من جديد».
  String? _restoredFrom;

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

  /// An edit of a good deals sold out that is still approved (goods PT2c, partial plan §2.6): its stored quantity is the stock before
  /// the last deal, which is not what it has now, so the box opens EMPTY under [kListingRestateHint]. Once the restating edit is sent
  /// (pending) or refused, the stored quantity is the seller's new one, and it opens as stored.
  bool get _restates {
    final Listing? l = widget.existing;
    return l != null && l.mustRestate && l.status == ListingStatus.approved;
  }

  ListingTypeSpec? get _typeSpec =>
      _typeKey == null ? null : kListingTypes[_typeKey];

  /// The mode the offer reads as; null until an offer is known.
  ListingMode? get _mode => _offer == null ? null : listingModeOf(_offer!);

  bool get _isWanted => _mode?.isWanted ?? false;

  /// Whether step 5 draws the photographs now, and the send carries them: the offer asks them, or the wish being edited holds some.
  bool get _showsPhotos => listingShowsPhotos(_mode, held: _wishPhotosHeld);

  /// Whether step 5 draws «الموديل» now: the type asks it, or the good holds one under this type.
  bool get _showsModel {
    final ListingTypeSpec? spec = _typeSpec;
    return spec != null && listingShowsModel(spec, held: _modelHeldFor == spec.key);
  }

  /// Who is signed in on this build, or `''` when nobody is — see
  /// [SignedIn.phone], which never throws. The draft store and the submit path
  /// both key off it.
  static String get _sessionPhone => SignedIn.phone;

  @override
  void initState() {
    super.initState();
    final Listing? existing = widget.existing;
    final ListingTypeSpec? existingSpec = existing == null ? null : kListingTypes[existing.category];
    // An edit opens as the form would have written it (§2.3): the four old rents are «للإيجار» with the period they were priced by, «تصفية» and «مبادلة»
    // are «للبيع», a sale priced as a whole lot is asked for its unit price again, and a unit the type no longer sells in is asked again.
    final ListingOpening? opened = existing == null
        ? null
        : openListingInForm(
            spec: existingSpec,
            stored: existing.offerType,
            storedPriceUnit: existing.priceUnit == ListingPriceUnit.unstated ? null : existing.priceUnit,
            unit: existing.unit,
            quantity: existing.quantity <= 0 || _restates ? '' : _plain(existing.quantity),
            minOrder: existing.minOrder <= 0 ? '' : _plain(existing.minOrder),
            price: existing.price <= 0 ? '' : _plain(existing.price),
            specs: existing.specs,
            model: existing.model,
          );
    _title = TextEditingController(text: existing?.title ?? '');
    _description = TextEditingController(text: existing?.description ?? '');
    _brand = TextEditingController(text: existing?.brand ?? '');
    // The opening's model: the good's own, or an old part's number folded into it (the edit and the draft read the same one).
    _model = TextEditingController(text: opened?.model ?? '');
    // No field asks for it any more (owner, 10 Nov 2026: contact is through the app only), so a new
    // listing carries none — the login number is never published — and an edit re-sends the stored one.
    _contact = TextEditingController(text: existing?.contactPhone ?? '');
    _district = TextEditingController(text: existing?.district ?? '');
    _quantity = TextEditingController(text: opened?.quantity ?? '');
    _minOrder = TextEditingController(text: opened?.minOrder ?? '');
    _price = TextEditingController(text: opened?.price ?? '');

    if (existing != null && opened != null) {
      if (kListingTypes.containsKey(existing.category)) {
        _typeKey = existing.category;
        _group = kListingTypes[existing.category]!.group;
        _family = _group!.family;
      }
      _offer = opened.offer;
      _choice = opened.offer == null ? null : choiceOfOffer(opened.offer!);
      _unit = opened.unit;
      _period = opened.period;
      _emptiedTotal = opened.emptiedTotal;
      _negotiable = existing.priceNegotiable;
      _specs.addAll(opened.specs);
      _heldSpecs = <String>{...opened.held};
      _applyOnlyUnit();
      if (_typeKey != null && opened.model.trim().isNotEmpty) _modelHeldFor = _typeKey;
    }
    _images = PickedPhoto.paired(existing?.images, existing?.uploadIds);
    _soldQuantity = existing?.soldQuantity;
    _wishPhotosHeld = existing != null && _isWanted && _images.isNotEmpty;
    // The STORED offer, not the folded one: a wish its type no longer offers (a cement wishing to rent) is folded to another offer above, and the title still says «تعديل الطلب».
    _openedWanted = existing != null && listingModeOf(existing.offerType).isWanted;
    _city = existing?.city ?? widget.user.location;
    // The 'الكل' sentinel is a filter value, not a place — an account that
    // holds it must not leak it into the form.
    _city = AllCities.spelled(_city);

    if (!_isEditing) _restoreDraft();
  }

  @override
  void dispose() {
    // Never after a send: the draft was cleared when the good went, and saving again here put the published good back as a draft (§10.1).
    if (!_isEditing && !_sent) _saveDraft();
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
    for (final FocusNode node in _focus.values) {
      node.dispose();
    }
    super.dispose();
  }

  static String _plain(num value) =>
      value == value.roundToDouble() ? '${value.toInt()}' : '$value';

  // ------------------------------------------------------- what picking does

  /// A type sold in one unit only has it picked for the seller, and its quantity starts at 1 (§3.3). Only when there is no unit yet, and only for a mode
  /// that has one: it never replaces a unit the seller chose or a quantity they typed.
  void _applyOnlyUnit() {
    final ListingTypeSpec? spec = _typeSpec;
    final ListingMode? mode = _mode;
    if (spec == null || mode == null || mode.isTimed || _unit.isNotEmpty) return;
    final String? only = onlyUnitOf(spec);
    if (only == null) return;
    _unit = only;
    if (_quantity.text.trim().isEmpty) _quantity.text = '1';
  }

  /// Everything step 2 and step 3 hold, after the offer or the way of wanting changed: what was answered for a sale means nothing for a hire (§3.1).
  void _clearAfterOffer() {
    _specs.clear();
    _heldSpecs.clear();
    _unwrittenOther.clear();
    _unit = '';
    _period = null;
    _quantity.clear();
    _minOrder.clear();
    _price.clear();
    _negotiable = false;
    _emptiedTotal = null;
    _priceTouched = true;
  }

  /// A different family or group: the type and everything after it go (§3.1).
  void _clearFromType() {
    _typeKey = null;
    _choice = null;
    _offer = null;
    _clearAfterOffer();
  }

  /// A different type: its answers go, its offer stays when it still offers it, and its unit stays when it still sells in it.
  void _pickType(ListingTypeSpec type) {
    if (_typeKey == type.key) return;
    _unmark(ListingFieldIds.type);
    _typeKey = type.key;
    _specs.clear();
    _heldSpecs.clear();
    _unwrittenOther.clear();
    final ListingOfferType? before = _offer;
    if (_choice != null && !offerChoicesFor(type).contains(_choice)) {
      _choice = null;
      _offer = null;
    } else if (_choice != null && (_offer == null || !type.offerTypes.contains(_offer))) {
      // «مطلوب» picked on a type that is hired and not yet «شراء» or «استئجار» (no offer yet), then a type that is never hired: its only way of wanting is
      // picked for the seller, as a chip would. Otherwise the page says «مطلوب للشراء» and the send says «اختر ما تطلبه», with no chip to tap.
      _offer = offerForChoice(type, _choice!);
    }
    if (_offer != before) {
      _clearAfterOffer();
    } else {
      // Cement is sold in bags and rebar in tons: a unit from the previous type is nonsense here (§3.1), and with it goes what the old free-text price
      // was per (§10.4).
      if (!type.units.contains(_unit)) {
        _unit = '';
        _priceTouched = true;
      }
    }
    _applyOnlyUnit();
  }

  /// A chip of step 1. Taking an edited good to «مطلوب» takes its photographs off it (a wish carries none), so that is asked first (§10.5). A wish that HOLDS photographs ([_wishPhotosHeld])
  /// is not asked: it is already a wish, and the seller who changed the family or the group (which clears the choice) and taps «مطلوب» again is still on it, with its photographs on
  /// screen. The hold stays through «مطلوب» and ends when a sale or a hire is picked.
  Future<void> _pickChoice(ListingTypeSpec spec, ListingOfferChoice choice) async {
    if (_choice == choice) return;
    if (choice == ListingOfferChoice.wanted && _isEditing && !_isWanted && _images.isNotEmpty && !_wishPhotosHeld) {
      final bool? go = await showDialog<bool>(
        context: context,
        builder: (BuildContext context) => AlertDialog(
          content: Text(kFormWantedDropsPhotos, style: TextStyle(fontSize: 13.r, height: 1.6)),
          actions: <Widget>[
            TextButton(onPressed: () => Navigator.of(context).pop(false), child: const Text(kFormCancel)),
            TextButton(onPressed: () => Navigator.of(context).pop(true), child: const Text(kFormContinue)),
          ],
        ),
      );
      if (go != true || !mounted) return;
      _images = <PickedPhoto>[];
    }
    setState(() {
      _unmark(ListingFieldIds.offer);
      _unmark(ListingFieldIds.wantedKind);
      _wishPhotosHeld = choice == ListingOfferChoice.wanted && _wishPhotosHeld;
      _choice = choice;
      _offer = offerForChoice(spec, choice);
      _clearAfterOffer();
      _applyOnlyUnit();
    });
    // «مطلوب» opens «ماذا تطلب؟» (a type never rented, the one line that says it).
    if (choice == ListingOfferChoice.wanted) _scrollToNew(ListingFieldIds.wantedKind);
  }

  void _pickWantedKind(ListingOfferType kind) {
    if (_offer == kind) return;
    setState(() {
      _unmark(ListingFieldIds.wantedKind);
      _offer = kind;
      _clearAfterOffer();
      _applyOnlyUnit();
    });
  }

  // ------------------------------------------------------------------ drafts

  Map<String, dynamic> _draftJson() => <String, dynamic>{
        'savedAt': DateTime.now().toString(),
        'typeKey': _typeKey,
        'offer': _offer?.name,
        // Kept apart from the offer: «مطلوب» is picked before the way of wanting is.
        'offerChoice': _choice?.name,
        // An old part's number is kept only while it is held: a folded one is the model's now, and would fold (or be held) again on the next restore.
        'specs': specsKeptInDraft(_specs, _heldSpecs),
        'quantity': _quantity.text,
        'minOrder': _minOrder.text,
        'unit': _unit,
        'price': _price.text,
        'period': _period?.name,
        'negotiable': _negotiable,
        'city': _city,
        'district': _district.text,
        'title': _title.text,
        'description': _description.text,
        'brand': _brand.text,
        // What was typed for a type that does not ask it is not kept: it would come back on screen when the draft is restored.
        'model': _showsModel ? _model.text : '',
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
    final DateTime savedAt;
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      final String? raw = prefs.getString('listingDraft|$phone');
      if (raw == null) return;
      final dynamic decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic>) return;
      final DateTime? saved = DateTime.tryParse((decoded['savedAt'] ?? '').toString());
      if (saved == null ||
          DateTime.now().difference(saved) > const Duration(days: 7)) {
        await prefs.remove('listingDraft|$phone');
        return;
      }
      draft = decoded;
      savedAt = saved;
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
      final ListingTypeSpec? spec = _typeSpec;
      // The draft is read as today's catalogue would write it (§10.2): an old offer is the mode it reads as, and anything the type no longer offers (the
      // offer, the unit, the period) is cleared, not restored into a form that cannot draw it.
      final String offerName = (d['offer'] ?? '').toString();
      ListingPriceUnit? storedUnit = _priceUnitFromName((d['period'] ?? d['priceUnitPick'] ?? '').toString());
      // A draft saved before the modes has no `period` key and says what its «السعر لكل» was in `priceUnitPick`; with none picked, a wish was priced as a
      // whole (the old default for a wish, §2.3), which a unit price or a period price is not. A draft of today always has the key.
      if (storedUnit == null && !d.containsKey('period') && offerName.isNotEmpty && listingModeOf(listingOfferTypeFrom(offerName)).isWanted) {
        storedUnit = ListingPriceUnit.total;
      }
      final String draftModel = (d['model'] ?? '').toString();
      final ListingOpening? opening = offerName.isEmpty
          ? null
          : openListingInForm(
              spec: spec,
              stored: listingOfferTypeFrom(offerName),
              storedPriceUnit: storedUnit,
              unit: (d['unit'] ?? '').toString(),
              quantity: (d['quantity'] ?? '').toString(),
              minOrder: (d['minOrder'] ?? '').toString(),
              price: (d['price'] ?? '').toString(),
              specs: d['specs'] is Map ? Map<String, dynamic>.from(d['specs'] as Map) : const <String, dynamic>{},
              model: draftModel,
            );
      if (opening != null) {
        _offer = opening.offer;
        _heldSpecs = <String>{...opening.held};
        _choice = opening.offer == null ? null : choiceOfOffer(opening.offer!);
        _specs.addAll(opening.specs);
        _noteUnwrittenOthers();
        _quantity.text = opening.quantity;
        _minOrder.text = opening.minOrder;
        _unit = opening.unit;
        _price.text = opening.price;
        _period = opening.period;
        _emptiedTotal = opening.emptiedTotal;
      } else {
        // Nothing picked as an offer yet, or only «مطلوب» (the way of wanting still to pick).
        if (d['offerChoice'] == ListingOfferChoice.wanted.name && spec != null && offerChoicesFor(spec).contains(ListingOfferChoice.wanted)) {
          _choice = ListingOfferChoice.wanted;
          _offer = offerForChoice(spec, ListingOfferChoice.wanted);
        }
        if (d['specs'] is Map) _specs.addAll(Map<String, dynamic>.from(d['specs'] as Map));
        _noteUnwrittenOthers();
        _quantity.text = (d['quantity'] ?? '').toString();
        _minOrder.text = (d['minOrder'] ?? '').toString();
        _price.text = (d['price'] ?? '').toString();
        final String unit = (d['unit'] ?? '').toString();
        _unit = spec == null || spec.units.contains(unit) ? unit : '';
      }
      _applyOnlyUnit();
      _negotiable = d['negotiable'] == true;
      final String city = AllCities.spelled((d['city'] ?? '').toString());
      if (city.isNotEmpty) _city = city;
      _district.text = (d['district'] ?? '').toString();
      // No 'contact': the form asks no number now, and a draft saved before that held the login number the form used to fill in.
      _title.text = (d['title'] ?? '').toString();
      _description.text = (d['description'] ?? '').toString();
      _brand.text = (d['brand'] ?? '').toString();
      // The opening's model, not the draft's own: an old part's number folded into it must not be written over.
      _model.text = opening?.model ?? draftModel;
      // A model a draft holds is shown even where the type does not ask it (a draft of an earlier version), so it is seen and not lost.
      if (_typeKey != null && _model.text.trim().isNotEmpty) _modelHeldFor = _typeKey;
      if (d['images'] is List) {
        _images = PickedPhoto.listFromDraft(d['images'], max: kMaxListingImages);
      }
      _restoredFrom = '${savedAt.day}/${savedAt.month}/${savedAt.year}';
    });
  }

  /// «ابدأ من جديد»: the restored draft is forgotten, and the form is empty again (§10.2).
  Future<void> _startOver() async {
    await _clearDraft();
    if (!mounted) return;
    setState(() {
      _restoredFrom = null;
      _family = ListingFamily.materials;
      _group = null;
      _clearFromType();
      _city = AllCities.spelled(widget.user.location);
      _district.clear();
      _title.clear();
      _description.clear();
      _brand.clear();
      _model.clear();
      _modelHeldFor = null;
      _images = <PickedPhoto>[];
      _error = null;
      _marks.clear();
      _marksPrefix = '';
      _step = 0;
    });
    _pager.jumpToPage(0);
  }

  static ListingPriceUnit? _priceUnitFromName(String name) {
    for (final ListingPriceUnit u in ListingPriceUnit.values) {
      if (u != ListingPriceUnit.unstated && u.name == name) return u;
    }
    return null;
  }

  // -------------------------------------------------------------- validation

  /// EVERYTHING wrong with [step], in the order the fields are drawn (goods plan §8.1): every missing or wrong field at once, each by the id it is marked
  /// under. The banner says the first; every one is framed red. Empty when the step is fine.
  List<ListingProblem> _problemsOf(int step) {
    switch (step) {
      case 0:
        // The rows are drawn one after the other (the type once a group is picked, the offer once a type is, the way of wanting once «مطلوب» is), so the one that
        // is missing is the only one there is to mark.
        if (_group == null) return const <ListingProblem>[(field: ListingFieldIds.group, message: kFormErrorGroup)];
        if (_typeKey == null) return const <ListingProblem>[(field: ListingFieldIds.type, message: kFormErrorType)];
        if (_choice == null) return const <ListingProblem>[(field: ListingFieldIds.offer, message: kFormErrorOffer)];
        if (_offer == null) return const <ListingProblem>[(field: ListingFieldIds.wantedKind, message: kFormErrorWantedKind)];
        return const <ListingProblem>[];
      case 1:
        final ListingTypeSpec? spec = _typeSpec;
        if (spec == null || _offer == null) return const <ListingProblem>[(field: ListingFieldIds.type, message: 'اختر الصنف أولًا')];
        // The catalogue's checks, and each day against the range its picker offers: a draft's or an edit's day outside it is marked, whether the step is checked or the good is sent.
        return listingStepTwoProblems(spec: spec, offer: _offer!, specs: _specs, today: quoteDate(riyadhToday()), unwrittenOthers: _unwrittenOther, held: _heldSpecs);
      case 2:
        final ListingTypeSpec? spec = _typeSpec;
        if (spec == null || _offer == null) return const <ListingProblem>[(field: ListingFieldIds.type, message: 'اختر الصنف أولًا')];
        return listingStepThreeProblems(
          spec: spec,
          offer: _offer!,
          unit: _unit,
          period: _period,
          quantityText: _quantity.text,
          minOrderText: _minOrder.text,
          priceText: _price.text,
          specs: _specs,
          unwrittenOthers: _unwrittenOther,
        );
      case 3:
        if (!AllCities.isPlace(_city)) return const <ListingProblem>[(field: ListingFieldIds.place, message: 'اختر المدينة من القائمة')];
        final String? district = Districts.refusalFor(_city, _district.text);
        if (district != null) return <ListingProblem>[(field: ListingFieldIds.place, message: district)];
        return const <ListingProblem>[];
      case 4:
        final List<ListingProblem> problems = <ListingProblem>[];
        final String title = _title.text.trim();
        // The same Guideline 1.2 gate every public field passes through, said on the field that holds the word.
        String? filtered(TextEditingController c) => ContentFilter.rejectionReason(c.text);
        // In CODE POINTS of the trimmed text, which is what the server counts and what is sent (title 5 to 80, description to 2000, brand and model to 40). The boxes stop typing at the limit, so the
        // «too long» sentences are for a text the boxes did not stop: a draft an older build saved, where a letter with its fatha counted as one.
        final int titlePoints = codePointCount(title);
        if (titlePoints < _Limits.titleMin) {
          problems.add((
            field: ListingFieldIds.title,
            message: listingTitleTooShort(_mode, _Limits.titleMin),
          ));
        } else if (titlePoints > _Limits.title) {
          problems.add((field: ListingFieldIds.title, message: listingTitleTooLong(_Limits.title)));
        } else if (filtered(_title) != null) {
          problems.add((field: ListingFieldIds.title, message: filtered(_title)!));
        }
        for (final (String, TextEditingController, int, String) f in <(String, TextEditingController, int, String)>[
          (ListingFieldIds.description, _description, _Limits.description, listingDescriptionTooLong(_Limits.description)),
          (ListingFieldIds.brand, _brand, _Limits.brand, listingBrandTooLong(_Limits.brand)),
          // A model the form does not draw is not sent, so it is not read either.
          if (_showsModel) (ListingFieldIds.model, _model, kListingModelMaxLength, listingModelTooLong(kListingModelMaxLength)),
        ]) {
          final String? obscene = filtered(f.$2);
          if (codePointCount(f.$2.text.trim()) > f.$3) {
            problems.add((field: f.$1, message: f.$4));
          } else if (obscene != null) {
            problems.add((field: f.$1, message: obscene));
          }
        }
        // The حي is picked from the city's list in step 4, so the gate reads it for the banner alone.
        final String? district = filtered(_district);
        if (district != null) problems.add((field: '', message: district));
        if (listingAsksPhotos(_mode) && _images.length < kMinListingImages) {
          problems.add((
            field: ListingFieldIds.photos,
            message: kMinListingImages == 1 ? 'أضف صورة واحدة على الأقل توضح المعروض' : 'أضف $kMinListingImages صور على الأقل توضح المعروض',
          ));
        }
        return problems;
      default:
        return const <ListingProblem>[];
    }
  }

  // ------------------------------------------------------------------- marks

  /// The key of the frame of the field [id]. A plain key, not a global one: a step is a lazy list, and a global key on a child of one is moved between its places when the
  /// questions above it come and go (the unit changes), which trips the framework's check of the list's semantics. The frame is found by walking the tree for this key.
  static Key _frameKeyOf(String id) => ValueKey<String>('goods-frame-$id');

  /// The context of the frame of the field [id] while it is built (a lazy list builds only what is near the screen, or every field while a scroll needs it), or null.
  BuildContext? _frameContext(String id) {
    final Key want = _frameKeyOf(id);
    BuildContext? found;
    void visit(Element element) {
      if (found != null) return;
      if (element.widget.key == want) {
        found = element;
        return;
      }
      element.visitChildren(visit);
    }

    context.visitChildElements(visit);
    return found;
  }

  /// Whether the form asks [id] now: a fixed field always is, a question of the catalogue only while it is drawn (the unit picked decides which of the
  /// questions bound to it are, «نطاق التوصيل» whether «السعر شامل التوصيل» is). A mark on a question that has since gone is not shown.
  bool _asked(String id) {
    if (!id.startsWith('spec:')) return true;
    final ListingTypeSpec? spec = _typeSpec;
    final ListingOfferType? offer = _offer;
    if (spec == null || offer == null) return false;
    final String key = id.substring('spec:'.length);
    bool has(Iterable<SpecField> fields) => fields.any((SpecField f) => f.key == key);
    return has(askedInStepTwo(spec, offer, held: _heldSpecs)) || has(unitBoundFieldsFor(spec, offer, _unit)) || has(priceTermFieldsFor(spec, offer, _specs));
  }

  /// The sentence under the field [id], or null while it has no problem.
  String? _markOf(String id) {
    final String? said = _marks[id];
    return said != null && _asked(id) ? said : null;
  }

  /// The first mark still standing, which is the one the banner says (§8.1.2).
  String? get _firstMark {
    for (final MapEntry<String, String> e in _marks.entries) {
      if (_asked(e.key)) return e.value;
    }
    return null;
  }

  /// The banner: a problem of the form as a whole, else the first mark; nothing once the last mark is gone.
  String? get _banner {
    if (_error != null) return _error;
    final String? first = _firstMark;
    return first == null ? null : '$_marksPrefix$first';
  }

  /// The field [id] changed: its mark goes, the others stay, and the prefix goes with the last of them. Call inside a `setState`.
  void _unmark(String id) {
    _marks.remove(id);
    if (_marks.isEmpty) _marksPrefix = '';
  }

  /// The unit or the quantity changed: a standing mark on the quantity or on the lowest order says what was true before (the unit it was counted in, the number it was
  /// compared with). Each is checked again against what the form holds now, by the step's own check: one that still holds is worded again, one that no longer holds goes,
  /// and none is added, so a field the seller was not told about stays unmarked until «التالي» (review L1). Call inside a `setState`, after the change.
  void _rewordMarks() {
    const List<String> counted = <String>[ListingFieldIds.quantity, ListingFieldIds.minOrder];
    if (!counted.any(_marks.containsKey)) return;
    final List<ListingProblem> now = _problemsOf(2);
    for (final String id in counted) {
      if (!_marks.containsKey(id)) continue;
      final String? said = now.where((ListingProblem p) => p.field == id).map((ListingProblem p) => p.message).firstOrNull;
      if (said == null) {
        _unmark(id);
      } else {
        _marks[id] = said;
      }
    }
  }

  /// A text field typed in: its mark goes (a rebuild only when it had one).
  void _edited(String id) {
    if (_marks.containsKey(id)) setState(() => _unmark(id));
  }

  /// A field of the form: framed red with its sentence under it while it has a mark, the same tree either way (see [MarkedFrame]).
  Widget _framed(String id, Widget child) => MarkedFrame(
        key: _frameKeyOf(id),
        message: _markOf(id),
        errorKey: ValueKey<String>('goods-error-$id'),
        child: child,
      );

  /// What a framed block of the form is made of: its label (with the hint under it), a little space, then the control.
  Widget _question(Widget label, Widget control) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[label, SizedBox(height: 8.h), control],
      );

  /// Lines up what has no frame (a note, a preview line) with what has: the frame is inset by its padding and its border.
  Widget _aligned(Widget child) => Padding(padding: EdgeInsets.symmetric(horizontal: 6.5.r), child: child);

  /// A pick has opened [id]'s question: on the next frame, when its top is below the view, scrolls it up near the top; never up, never when in view (§8.2). The step
  /// builds every field for that frame and until the scroll lands, because a question far below the screen has no place in a lazy list ([_scrollsNeedingAll]).
  void _scrollToNew(String id) {
    if (!mounted) return;
    setState(() => _scrollsNeedingAll++);
    unawaited(scrollToNewContext(() => _frameContext(id)).whenComplete(_scrollDone));
  }

  /// A scroll that needed every field built has landed: the step goes back to building only what is near the screen.
  void _scrollDone() {
    if (mounted) setState(() => _scrollsNeedingAll--);
  }

  /// The step [id] is on, for taking the seller to it.
  static int _stepOf(String id) {
    switch (id) {
      case ListingFieldIds.family:
      case ListingFieldIds.group:
      case ListingFieldIds.type:
      case ListingFieldIds.offer:
      case ListingFieldIds.wantedKind:
        return 0;
      case ListingFieldIds.unit:
      case ListingFieldIds.quantity:
      case ListingFieldIds.minOrder:
      case ListingFieldIds.period:
      case ListingFieldIds.price:
        return 2;
      case ListingFieldIds.place:
        return 3;
      default:
        return id.startsWith('spec:') ? 1 : 4;
    }
  }

  /// Marks [problems] of [step], goes to that step when the seller is not on it, and takes them to the first marked field: wait for the page to arrive, scroll
  /// the field to about an eighth from the top (300 ms), put the cursor in it when it takes text, one light tap of the phone (§8.1.4). [step] is another than the
  /// one the seller is on only when a send found the problem: the banner then says which step, «الخطوة 3: اكتب …» (§8.1.2).
  Future<void> _showProblems(int step, List<ListingProblem> problems) async {
    FocusScope.of(context).unfocus();
    final bool jump = step != _step;
    setState(() {
      _error = null;
      _marks.clear();
      for (final ListingProblem p in problems) {
        _marks.putIfAbsent(p.field, () => p.message);
      }
      _marksPrefix = jump ? 'الخطوة ${step + 1}: ' : '';
      _step = step;
      // The first marked field may be far below the screen, and a lazy list has no place for it yet: every field is built until the scroll has landed.
      _scrollsNeedingAll++;
    });
    try {
      unawaited(HapticFeedback.lightImpact());
      if (jump && _pager.hasClients) {
        await _pager.animateToPage(step, duration: const Duration(milliseconds: 280), curve: Curves.easeOutCubic);
      }
      if (!mounted) return;
      // The step's page is built when the pager arrives on it: its frames exist from the next frame.
      await WidgetsBinding.instance.endOfFrame;
      if (!mounted) return;
      final String? first = _marks.keys.where((String id) => _asked(id) && _frameContext(id) != null).firstOrNull;
      if (first == null) return;
      await revealContext(_frameContext(first));
      if (mounted) _focusField(first);
    } finally {
      _scrollDone();
    }
  }

  /// Puts the cursor in the marked field [id] when it takes text (§8.1.4). Seven fields of the form own a [FocusNode] ([_focus]). A typed question of the catalogue is drawn
  /// by `SpecFieldInput`, which keeps its own and is not touched: the first text box under the field's frame is asked for the keyboard instead. A choice has no text box, and is
  /// not focused.
  void _focusField(String id) {
    final FocusNode? own = _focus[id];
    if (own != null) {
      own.requestFocus();
      return;
    }
    final BuildContext? frame = _frameContext(id);
    if (frame == null || !frame.mounted) return;
    EditableTextState? box;
    void visit(Element element) {
      if (box != null) return;
      if (element is StatefulElement && element.state is EditableTextState) {
        box = element.state as EditableTextState;
        return;
      }
      element.visitChildren(visit);
    }

    (frame as Element).visitChildren(visit);
    box?.requestKeyboard();
  }

  // ------------------------------------------------------------------ submit

  /// The good as the seller has filled it in. What is sent is decided by the mode (goods plan §2.1): a rent sends its period, even with no price, and
  /// no unit, no quantity and no lowest order; a sale or a wish to buy sends its unit and quantity, and «لكل وحدة» only with a price. A question the
  /// seller was not shown is never sent, whatever was typed before the mode or the unit changed.
  Listing _buildListing(String uid) {
    final Listing? existing = widget.existing;
    final DateTime now = DateTime.now();
    final ListingTypeSpec spec = _typeSpec!;
    final ListingOfferType offer = _offer!;
    final ListingMode offerMode = listingModeOf(offer);
    final ListingSentShape shape = listingSentShape(
      mode: offerMode,
      unit: _unit,
      period: _period,
      quantityText: _quantity.text,
      minOrderText: _minOrder.text,
      priceText: _price.text,
    );
    // The answers the mode asked, and no others (§5.2): what the board filters on («الحالة», «نطاق التوصيل») is read from them too, so a wish that held a delivery
    // scope in a draft does not publish one.
    final Map<String, dynamic> specs = specsToSend(spec, offer, shape.unit, _specs, held: _heldSpecs);
    final ListingDeliveryScope deliveryScope = deliveryScopeFromOption(specs['deliveryScope'] as String?);
    return Listing(
      id: existing?.id ?? '',
      ownerPhone: uid,
      ownerName: widget.user.name,
      ownerImageUrl: widget.user.imageUrl,
      contactPhone: _contact.text.trim(),
      title: _title.text.trim(),
      description: _description.text.trim(),
      category: _typeKey!,
      offerType: offer,
      // Lifted out of `specs` into fields of their own, which the API takes as
      // such and its board filters on (H1's `condition`, `brand`).
      condition: conditionFromOption(specs['condition'] as String?),
      brand: _brand.text.trim(),
      // What the form asks of this type: a good whose type does not ask «الموديل» sends none (a model it already holds is shown, so it is sent while it is there).
      model: listingModelSent(spec, _model.text, held: _modelHeldFor == spec.key),
      quantity: shape.quantity,
      unit: shape.unit,
      minOrder: shape.minOrder,
      price: shape.price,
      // A rent is priced by its period, and keeps it with no price («إيجار يومي · السعر عند الطلب»); a sale or a wish to buy is per its unit, or has no
      // «per» without a price: «السعر عند الطلب» has no unit to be per, and storing one would render as «0 ريال / طن».
      priceUnit: shape.priceUnit,
      priceNegotiable: _isWanted ? false : _negotiable,
      // Never written by this form. It exists for the 624 migrated listings whose price was free text — «من ٥٠٠ إلى ١٠٠٠» — and is preserved on an
      // edit rather than re-typed, until the price, the unit or the period is changed: then it describes nothing (§10.4). Also when the opener EMPTIED
      // the price (an old total, a time unit on a sale: `_emptiedTotal`; a wish budgeted as a whole is emptied too, but picking its period already
      // counts as touching the price) and it is still empty: the words describe a price that is no longer sent, and the server refuses a pair that
      // disagrees (`price_text_disagrees`, goods E1), which an old listing left alone used to answer 500.
      priceText: (_priceTouched || _emptiedTotal != null) ? '' : (existing?.priceText ?? ''),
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
      deliveryAvailable: deliveryAvailableFor(deliveryScope),
      deliveryScope: deliveryScope,
      images: listingShowsPhotos(offerMode, held: _wishPhotosHeld) ? _images.urls : <String>[],
      uploadIds: listingShowsPhotos(offerMode, held: _wishPhotosHeld) ? _images.uploadIds : const <String?>[],
      specs: specs,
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
      // What deals had taken when the form was read (B10 PT1c-d): the save sends it back, and the server refuses it
      // (`taken_since`) when a deal took more meanwhile, so the form never writes the old amount over the new one.
      soldQuantity: _soldQuantity,
    );
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    // A photo joins the list only once its upload is done, so a send now would go without it.
    if (_photosUploading) {
      setState(() => _error = ListingFormPageWait.text);
      return;
    }
    // Every step, not just the last — an edited draft can carry a stale answer
    // behind an already-passed gate. The first step with a problem is where the seller is taken, with all of its problems marked (§8.1).
    for (int step = 0; step < _stepTitles.length; step++) {
      final List<ListingProblem> problems = _problemsOf(step);
      if (problems.isNotEmpty) {
        await _showProblems(step, problems);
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

    final Listing listing = _buildListing(uid);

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
      final String? named = state is ListingsActionFailureState ? state.field : null;
      // A district the catalogue does not hold for the city, in the site's sentence (rule 3).
      final String said = code == 'unknown_district'
          ? Districts.refusal(_city.trim())
          : ListingsCubit.failureText(code, otherwise: 'تعذر إرسال الإعلان، برجاء المحاولة مرة أخرى');
      // A refusal that names a field the form draws is marked on that field, like a problem found here (§8.1.6); one that names none, or one the form does not
      // show for this offer, is the banner alone.
      final String? field = code == 'unknown_district' ? ListingFieldIds.place : _formFieldOf(named);
      // A DEAL TOOK SOME WHILE THIS FORM WAS OPEN (B10 PT1c-d, `taken_since`): the good is read again, so the quantity box shows what
      // is there now and the next save carries what deals have taken since. Without it the same save is refused again, every time.
      if (code == 'taken_since' && _isEditing) {
        final Listing? fresh = await cubit.mineDetail(widget.existing!.id);
        if (!mounted) return;
        if (fresh != null && fresh.soldQuantity != null) {
          _soldQuantity = fresh.soldQuantity;
          _quantity.text = fresh.quantity <= 0 ? '' : _plain(fresh.quantity);
        }
      }
      if (field != null && _fieldShown(field)) {
        await _showProblems(_stepOf(field), <ListingProblem>[(field: field, message: said)]);
        return;
      }
      setState(() {
        _marks.clear();
        _marksPrefix = '';
        _error = said;
      });
      return;
    }
    // The good is sent: the form is finished, and leaving it saves no draft (§10.1).
    _sent = true;
    // An edit says what became of it, in the cubit's words: back into review, or — nothing
    // changed — kept as it was (R22-W13-1). Read now, before the draft's await lets another
    // state in.
    final ListingsStates done = cubit.state;
    final String said =
        _isEditing && done is ListingsActionSuccessState ? done.message : 'تم إرسال إعلانك للمراجعة';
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
      // The marks are a step's: leaving it, they go.
      _marks.clear();
      _marksPrefix = '';
      _step = step;
    });
    _pager.animateToPage(
      step,
      duration: const Duration(milliseconds: 280),
      curve: Curves.easeOutCubic,
    );
    if (!_isEditing) _saveDraft();
  }

  Future<void> _next() async {
    final List<ListingProblem> problems = _problemsOf(_step);
    if (problems.isNotEmpty) {
      await _showProblems(_step, problems);
      return;
    }
    if (_step < _stepTitles.length - 1) _goTo(_step + 1);
  }

  /// The field of this form a body field the server named is (listing-routes.ts's `draftRefusal`), or null when it is none the form has: `categoryKey` is the
  /// type, `offerType` the offer, `unitKey` the unit, `priceUnit` the period (a rent's), `quantity`, `minOrder`, `price` the price (the old words that disagree
  /// with it, E1), `cityId` the place, `photos` and `uploadIds` the photographs.
  static String? _formFieldOf(String? named) {
    switch (named) {
      case 'categoryKey':
        return ListingFieldIds.type;
      case 'offerType':
        return ListingFieldIds.offer;
      case 'unitKey':
        return ListingFieldIds.unit;
      case 'priceUnit':
        return ListingFieldIds.period;
      case 'quantity':
        return ListingFieldIds.quantity;
      case 'minOrder':
        return ListingFieldIds.minOrder;
      case 'price':
        return ListingFieldIds.price;
      case 'cityId':
        return ListingFieldIds.place;
      case 'photos':
      case 'uploadIds':
        return ListingFieldIds.photos;
    }
    return null;
  }

  /// Whether the form draws the field [id] for the offer picked: a rent has a period and no unit, a quantity or a lowest order; only a sale has a lowest order; a
  /// wish carries no photographs. A refusal that names a field the form does not draw cannot be shown on it.
  bool _fieldShown(String id) {
    final ListingMode? mode = _mode;
    if (mode == null) return false;
    switch (id) {
      case ListingFieldIds.unit:
      case ListingFieldIds.quantity:
        return !mode.isTimed;
      case ListingFieldIds.minOrder:
        return mode == ListingMode.sale;
      case ListingFieldIds.period:
        return mode.isTimed;
      case ListingFieldIds.photos:
        return listingShowsPhotos(mode, held: _wishPhotosHeld);
      default:
        return true;
    }
  }

  // ------------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(
        context,
        listingPageTitle(editing: _isEditing, wanted: _choice == null ? null : _choice == ListingOfferChoice.wanted, openedWanted: _openedWanted),
      ),
      body: SafeArea(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: () => FocusScope.of(context).unfocus(),
          child: Column(
            children: <Widget>[
              _stepHeader(),
              if (_banner != null)
                Padding(
                  padding: EdgeInsets.fromLTRB(16.w, 8.h, 16.w, 0),
                  child: _errorBanner(_banner!),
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
            'الخطوة ${_step + 1} من ${_stepTitles.length} — ${_titleOf(_step)}',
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

  /// A draft that was restored says so, and says when it was saved, and offers a way to begin again (goods plan §10.2).
  /// Step 1's first row (pathwalk F-sweep F11): the step body gives it its side inset.
  Widget _restoredBanner() {
    return Container(
      key: const ValueKey<String>('draft-restored'),
      padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 6.h),
      decoration: BoxDecoration(
        color: const Color(0xFFE8F0F7),
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: Row(
        children: <Widget>[
          Expanded(
            child: Text(
              listingDraftRestored(_restoredFrom!),
              style: TextStyle(fontSize: 11.5.r, height: 1.5, color: const Color(0xFF2E6FA8)),
            ),
          ),
          TextButton(
            key: const ValueKey<String>('draft-start-over'),
            onPressed: _busy ? null : _startOver,
            child: Text(kFormStartOver, style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );
  }

  Widget _errorBanner(String message) {
    return Container(
      key: const ValueKey<String>('goods-error-banner'),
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

  /// A step's page: a LAZY list, which builds only what is near the screen. The biggest step is step 2 of a tower crane for rent, 34 questions and 76 chips: built whole it
  /// is about 4,300 elements, where the lazy list holds about 600 (measured in `listing_form_errors_test`), and every tap on a chip or key in a field builds the page again.
  /// A scroll to a field far below the screen (a marked field, a question a pick has opened) needs that field built, so while one runs the list builds every field of the
  /// step ([_scrollsNeedingAll]) and goes back to the lazy list the frame after the scroll has landed.
  Widget _stepBody(List<Widget> children) {
    return ListView(
      padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 24.h),
      scrollCacheExtent: _scrollsNeedingAll > 0 ? const ScrollCacheExtent.pixels(_buildEverything) : null,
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
      // The restored draft's notice is this step's first row, so it scrolls away with it and shows on step 1 only. It was
      // pinned above the pages and took its height from all five steps for the whole visit (pathwalk F-sweep F11).
      if (_restoredFrom != null) ...<Widget>[
        _restoredBanner(),
        SizedBox(height: 12.h),
      ],
      // Family first, then group, then type. A hundred-odd types in one flat
      // wrap is not a picker anybody reads, and the family is the question a
      // seller can answer without thinking: is this stuff, a machine, a tool
      // or a part? «أخرى» is fifth and last, for the seller none of the four
      // fits — without it that seller picks a wrong one, and a wrong family is
      // a listing filed where nobody looks for it.
      // Every question is framed, the family too (which is never wrong: it starts on «مواد بناء»), so that they all stand in the same line (§8.1.3).
      _framed(
        ListingFieldIds.family,
        _question(
          // The words about the item follow the mode, as the page's title does (goods D1): a wish asks what is wanted.
          _label(listingFamilyLabel(wanted: _isWanted), listingFamilyHint(wanted: _isWanted)),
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
                      : (_) {
                          if (_family == family) return;
                          setState(() {
                            _family = family;
                            // A group from another family is no longer valid, and
                            // neither are the answers under it.
                            _group = null;
                            _clearFromType();
                          });
                          _scrollToNew(ListingFieldIds.group);
                        },
                ),
            ],
          ),
        ),
      ),
      SizedBox(height: 12.h),
      _framed(
        ListingFieldIds.group,
        _question(
          _label(kFormGroupLabel, kFormGroupHint),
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
                      : (_) {
                          if (_group == group) return;
                          setState(() {
                            _unmark(ListingFieldIds.group);
                            _group = group;
                            _clearFromType();
                          });
                          _scrollToNew(ListingFieldIds.type);
                        },
                ),
            ],
          ),
        ),
      ),
      if (_group != null) ...<Widget>[
        SizedBox(height: 12.h),
        _framed(
          ListingFieldIds.type,
          _question(
            _label(kFormTypeLabel, listingTypeHint(wanted: _isWanted)),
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
                        : (_) {
                            setState(() => _pickType(type));
                            _scrollToNew(ListingFieldIds.offer);
                          },
                  ),
              ],
            ),
          ),
        ),
      ],
      if (spec != null) ...<Widget>[
        SizedBox(height: 12.h),
        // The modes the type HAS, not its old nine: «للبيع», «للإيجار» when it is rented, «مطلوب» (§3.1).
        _framed(
          ListingFieldIds.offer,
          _question(
            _label(kFormOfferLabel, listingOfferHint(rentable: typeIsRented(spec))),
            Wrap(
              spacing: 8.w,
              runSpacing: 8.h,
              children: <Widget>[
                for (final ListingOfferChoice choice in offerChoicesFor(spec))
                  ChoiceChip(
                    key: ValueKey<String>('offer-choice-${choice.name}'),
                    label: Text(choice.label, style: TextStyle(fontSize: 12.r)),
                    selected: _choice == choice,
                    selectedColor: AppTheme.tint,
                    labelStyle: TextStyle(
                      fontSize: 12.r,
                      fontWeight: _choice == choice ? FontWeight.bold : FontWeight.normal,
                      color: _choice == choice ? AppTheme.accent : AppTheme.textSecondary,
                    ),
                    onSelected: _busy ? null : (_) => _pickChoice(spec, choice),
                  ),
              ],
            ),
          ),
        ),
        if (_choice == ListingOfferChoice.wanted) ...<Widget>[
          SizedBox(height: 12.h),
          _framed(
            ListingFieldIds.wantedKind,
            _question(
              _label(kFormWantedKindLabel, kFormWantedKindHint),
              typeIsRented(spec)
                  ? Wrap(
                      spacing: 8.w,
                      runSpacing: 8.h,
                      children: <Widget>[
                        for (final ListingOfferType kind in wantedKindsFor(spec))
                          ChoiceChip(
                            key: ValueKey<String>('wanted-kind-${kind.name}'),
                            label: Text(kind == ListingOfferType.wantedBuy ? kFormWantedBuyChip : kFormWantedRentChip,
                                style: TextStyle(fontSize: 12.r)),
                            selected: _offer == kind,
                            selectedColor: AppTheme.tint,
                            labelStyle: TextStyle(
                              fontSize: 12.r,
                              fontWeight: _offer == kind ? FontWeight.bold : FontWeight.normal,
                              color: _offer == kind ? AppTheme.accent : AppTheme.textSecondary,
                            ),
                            onSelected: _busy ? null : (_) => _pickWantedKind(kind),
                          ),
                      ],
                    )
                  // A type never rented can only be wanted to buy, so there is nothing to choose: a line says so.
                  : Text(
                      kFormWantedBuyOnly,
                      key: const ValueKey<String>('wanted-buy-only'),
                      style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: AppTheme.accent),
                    ),
            ),
          ),
          SizedBox(height: 12.h),
          _aligned(_note(kFormWantedNote)),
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
            'اختر الصنف ونوع العرض أولًا',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 13.r, color: AppTheme.textSecondary),
          ),
        ),
      ]);
    }
    // What step 3 asks instead (the unit-bound questions, the price terms) and the two minimums step 3's own replaces are not asked here (§5.3, §3.3).
    final List<SpecField> fields = askedInStepTwo(spec, _offer!, held: _heldSpecs);
    return _stepBody(<Widget>[
      _aligned(_label(
        listingStepTwoTitle(spec),
        listingStepTwoLine(listingModeOf(_offer!), listingStepTwoSubject(spec), anyRequired: fields.any((SpecField f) => f.required)),
      )),
      SizedBox(height: 8.h),
      for (final SpecField field in fields) ...<Widget>[
        _framed(
          ListingFieldIds.spec(field.key),
          // Keyed by type+offer+field so switching either rebuilds the inputs rather than reusing another question's controller.
          _specInput(field, key: ValueKey<String>('${spec.key}|${_offer!.name}|${field.key}')),
        ),
        SizedBox(height: 8.h),
      ],
    ]);
  }

  ValueChanged<dynamic> _setSpec(SpecField field) => (dynamic value) {
        final dynamic before = _specs[field.key];
        setState(() {
          _unmark(ListingFieldIds.spec(field.key));
          if (value == null) {
            _specs.remove(field.key);
          } else {
            _specs[field.key] = value;
          }
          // A bare «أخرى» that was not there is the seller's pick, and is to be written; anything else is not (it was written, or taken away).
          if (holdsBareOther(value) && !holdsBareOther(before)) {
            _unwrittenOther.add(field.key);
          } else if (!holdsBareOther(value)) {
            _unwrittenOther.remove(field.key);
          }
        });
        // A pick that turns the answer into «أخرى» opens its box: on the next frame, when it is below the view, it is scrolled to (§8.2).
        if (holdsOtherAnswer(value) && !holdsOtherAnswer(before)) _scrollToOtherBox(ListingFieldIds.spec(field.key));
      };

  /// The questions a draft or a saved good holds a bare «أخرى» for are the ones the seller left half-made when the form closed, and are to be written (a draft is the
  /// seller's own session; a saved good is not, and is not noted).
  void _noteUnwrittenOthers() {
    for (final MapEntry<String, dynamic> e in _specs.entries) {
      if (holdsBareOther(e.value)) _unwrittenOther.add(e.key);
    }
  }

  /// The box under the «أخرى» of the question [id], while the list has it built (it is next to the chip that was just tapped, so it is), or null.
  BuildContext? _otherBoxContext(String id) {
    final BuildContext? frame = _frameContext(id);
    if (frame == null || !frame.mounted) return null;
    BuildContext? found;
    const Key want = ValueKey<String>('spec-other-text');
    void visit(Element element) {
      if (found != null) return;
      if (element.widget.key == want) {
        found = element;
        return;
      }
      element.visitChildren(visit);
    }

    (frame as Element).visitChildren(visit);
    return found;
  }

  /// A pick has opened the «أخرى» box of [id]: on the next frame, when its top is below the view, or less than [kInViewMargin] above its foot, it is scrolled up near the top. Never up,
  /// never when it is in view (§8.2). Found by the frame's context, as every scroll of this form is; a global key in a lazy list is not safe.
  void _scrollToOtherBox(String id) {
    if (!mounted) return;
    unawaited(scrollToNewContext(() => _otherBoxContext(id)));
  }

  /// One question of the catalogue, drawn as its kind asks (§3.2): a day is a date field, every other is the shared input, which offers «أخرى» to write in on every choice but
  /// the two the board indexes ([listingAcceptsOther]). [optional]: a wish requires nothing.
  Widget _specInput(SpecField f, {required Key key, bool optional = false}) {
    if (kListingDateKeys.contains(f.key)) {
      final range = listingDateRange(f.key, quoteDate(riyadhToday()))!;
      return GoodsDateField(key: key, field: f, value: _specs[f.key], first: range.first, last: range.last, enabled: !_busy, onChanged: _setSpec(f));
    }
    return SpecFieldInput(
      key: key,
      field: f,
      value: _specs[f.key],
      enabled: !_busy,
      optional: optional,
      allowOther: listingAcceptsOther(f),
      alreadyMarked: _markOf(ListingFieldIds.spec(f.key)) != null,
      // setState, not a bare mutation: `SpecFieldInput` is controlled: it draws its chips and its switch from `widget.value` and keeps no copy. Writing into the map without
      // rebuilding stores the answer and changes nothing on screen.
      onChanged: _setSpec(f),
    );
  }

  // ------------------------------------------------------------------ step 3

  /// The sentence a goods step-3 number box says for [text] as a box of [kind]: IN-3's own for a digit after the point of a whole-number box (a counted unit's quantity and lowest order), else the reader's
  /// ([listingNumberTextSentence]); null when there is nothing to say. The gate says the same words.
  String? _numberBoxSentence(String text, NumberBoxKind kind) =>
      readFormNumber(text, kind).problem == NumberTextProblem.fraction ? listingErrorWholeNumber(_unit) : listingNumberTextSentence(text, kind);

  /// One number field of step 3: its unit or what it is per drawn INSIDE it as a pill, there even while it is empty, and greyed with the sentence that says
  /// what to pick first until there is something to count in or be per (§3.3). The shared [CustomField] is the same as ever; the pill is its own option.
  Widget _numberField({
    required Key fieldKey,
    required TextEditingController controller,
    required bool enabled,
    required String pill,
    required String example,
    required String pickFirst,
    required int places,
    required num max,
    required NumberBoxKind kind,
    required String markId,
    required FocusNode focusNode,
    required ValueChanged<String> onChanged,
  }) {
    // The box KEEPS what it cannot read and names it under itself (goods IN-4): a comma, a thousands mark, a space or a second point is written through as typed, because a mark dropped at the key is silent
    // and the next digit lands after the gap («4,5» was 45). A counted unit's whole-number box also keeps a point (IN-3: «2.5» was 25) and says IN-3's own sentence for it. One sentence, the reader's
    // ([readFormNumber]), the same words the gate says; not while the form marks this field already (one sentence under a question, not two): the mark carries the same sentence.
    final String? says = !enabled || _markOf(markId) != null ? null : _numberBoxSentence(controller.text, kind);
    final bool fraction = says != null && readFormNumber(controller.text, kind).problem == NumberTextProblem.fraction;
    final Widget field = Opacity(
      opacity: enabled ? 1 : 0.5,
      child: CustomField(
        key: fieldKey,
        width: double.infinity,
        height: 52.h,
        // The question boxes' light round border, as every question box of this form draws (goods B19).
        questionBorder: true,
        controller: controller,
        focusNode: focusNode,
        enabled: !_busy && enabled,
        pill: pill.isEmpty ? null : pill,
        // Its digits sized so that its widest legal value, the ceiling with every decimal written, is drawn whole at the phone's large text (goods E13).
        wholeText: widestLegalNumberText(places: places, max: max),
        keyType: TextInputType.numberWithOptions(decimal: places > 0),
        // The formatter is the only limiter (a `maxLength` of the field would count the marks): 15 digits and a point, the marks and spaces free, three decimals kept so that a third decimal of a price is NAMED
        // («10.000» was «10.00»: ten riyals) and a measure's is read.
        inputFormatters: <TextInputFormatter>[FormNumberFormatter(places: 3, maxLength: 15, keepsMarks: true)],
        textDirection: TextDirection.ltr,
        textAlign: TextAlign.left,
        hint: enabled ? example : pickFirst,
        onChanged: onChanged,
        onTap: () => adjustCursor(controller, setState),
      ),
    );
    // ALWAYS a column, with the sentence a later child: the box keeps its place in the tree when the sentence comes and goes, so it keeps its focus and the keyboard stays open while the seller types.
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        field,
        if (says != null) ...<Widget>[
          SizedBox(height: 4.h),
          Text(
            says,
            key: ValueKey<String>('${fraction ? 'goods-whole-' : 'goods-marks-'}$markId'),
            style: TextStyle(fontSize: 11.5.r, height: 1.5, color: const Color(0xFFB3261E)),
          ),
        ],
      ],
    );
  }

  Widget _stepQuantityAndPrice() {
    final ListingTypeSpec? spec = _typeSpec;
    final ListingOfferType? offer = _offer;
    if (spec == null || offer == null) {
      return _stepBody(<Widget>[
        Padding(
          padding: EdgeInsets.symmetric(vertical: 40.h),
          child: Text(
            'اختر الصنف ونوع العرض أولًا',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 13.r, color: AppTheme.textSecondary),
          ),
        ),
      ]);
    }
    final ListingMode mode = listingModeOf(offer);
    final bool timed = mode.isTimed;
    // What the number fields wait for: a unit to count in (a sale, a wish to buy), or a period to be per (a rent, a wish to rent).
    final bool ready = timed ? _period != null : _unit.isNotEmpty;
    final String pill = listingPricePill(mode, unit: _unit, period: _period);
    final int quantityPlaces = listingUnitDecimals(_unit);
    final NumberBoxKind quantityKind = listingQuantityKind(_unit);
    final num? quantity = parseFormNumber(_quantity.text, kind: quantityKind);
    final num? price = parseFormNumber(_price.text, kind: NumberBoxKind.money);
    // A text a box keeps and names is not read as a number anywhere on the page: the preview and the total below wait until it is mended (the gate refuses it by name at «التالي»).
    final bool priceNamed = listingNumberTextSentence(_price.text, NumberBoxKind.money) != null;
    final bool quantityNamed = listingNumberTextSentence(_quantity.text, quantityKind) != null;

    final List<Widget> children = <Widget>[];

    // ---- what it is counted in, or what it is priced by
    if (timed) {
      children.add(_framed(
        ListingFieldIds.period,
        _question(
          _label(listingPeriodFieldLabel(mode), listingPeriodFieldHint(mode)),
          Wrap(
            spacing: 8.w,
            runSpacing: 8.h,
            children: <Widget>[
              for (final ListingPriceUnit period in kListingPeriods)
                ChoiceChip(
                  key: ValueKey<String>('period-${period.name}'),
                  label: Text(listingPeriodWords(period)!.chip, style: TextStyle(fontSize: 12.r)),
                  selected: _period == period,
                  selectedColor: AppTheme.tint,
                  onSelected: _busy
                      ? null
                      : (bool on) {
                          if (!on || _period == period) return;
                          setState(() {
                            _unmark(ListingFieldIds.period);
                            _period = period;
                            _priceTouched = true;
                          });
                          // The period opens the price, which was greyed until now.
                          _scrollToNew(ListingFieldIds.price);
                        },
                ),
            ],
          ),
        ),
      ));
    } else {
      final String? only = onlyUnitOf(spec);
      children.add(_framed(
        ListingFieldIds.unit,
        _question(
          _label(listingUnitFieldLabel(mode), listingUnitFieldHint(mode)),
          only != null
              // Sold in one unit only: it is picked, and said, and there is nothing to choose.
              ? Text(
                  listingFixedUnitLine(mode, only),
                  key: const ValueKey<String>('fixed-unit'),
                  style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: AppTheme.accent),
                )
              : Wrap(
                  spacing: 8.w,
                  runSpacing: 8.h,
                  children: <Widget>[
                    for (final String unit in spec.units)
                      ChoiceChip(
                        key: ValueKey<String>('unit-$unit'),
                        label: Text(listingUnitChip(unit), style: TextStyle(fontSize: 12.r)),
                        selected: _unit == unit,
                        selectedColor: AppTheme.tint,
                        // Tapping the chip that is already picked deselects it (a ChoiceChip says so with `false`): nothing changes, and a migrated free-text
                        // price is not dropped for it (§10.4).
                        onSelected: _busy
                            ? null
                            : (bool on) {
                                if (!on || _unit == unit) return;
                                setState(() {
                                  _unmark(ListingFieldIds.unit);
                                  _unit = unit;
                                  _priceTouched = true;
                                  _rewordMarks();
                                });
                                // The unit opens the questions bound to it, and the quantity: the first of them is where the seller goes on.
                                final List<SpecField> bound = unitBoundFieldsFor(spec, offer, unit);
                                _scrollToNew(bound.isEmpty ? ListingFieldIds.quantity : ListingFieldIds.spec(bound.first.key));
                              },
                      ),
                  ],
                ),
        ),
      ));
      // What the quantity is made of, right under the unit and worded with it (§5.3).
      for (final SpecField f in unitBoundFieldsFor(spec, offer, _unit)) {
        children
          ..add(SizedBox(height: 8.h))
          ..add(_framed(
            ListingFieldIds.spec(f.key),
            _specInput(f, key: ValueKey<String>('${spec.key}|${offer.name}|3|${f.key}|$_unit'), optional: mode.isWanted),
          ));
      }
      children
        ..add(SizedBox(height: 12.h))
        ..add(_framed(
          ListingFieldIds.quantity,
          _question(
            _label(listingQuantityLabel(mode), ready ? (_restates ? kListingRestateHint : listingQuantityHint(mode, _unit)) : null),
            _numberField(
              fieldKey: const ValueKey<String>('goods-quantity'),
              controller: _quantity,
              enabled: ready,
              pill: ready ? listingUnitPill(_unit) : '',
              example: 'مثال: 200',
              pickFirst: listingPickFirst(mode),
              places: quantityPlaces,
              max: kMaxListingQuantity,
              kind: quantityKind,
              markId: ListingFieldIds.quantity,
              focusNode: _focus[ListingFieldIds.quantity]!,
              onChanged: (_) => setState(() {
                _unmark(ListingFieldIds.quantity);
                _rewordMarks();
              }),
            ),
          ),
        ));
      if (mode == ListingMode.sale) {
        children
          ..add(SizedBox(height: 8.h))
          ..add(_framed(
            ListingFieldIds.minOrder,
            _question(
              _label(kFormMinOrderLabel, ready ? listingMinOrderHint(_unit) : null),
              _numberField(
                fieldKey: const ValueKey<String>('goods-min-order'),
                controller: _minOrder,
                enabled: ready,
                pill: ready ? listingUnitPill(_unit) : '',
                example: 'مثال: 10',
                pickFirst: listingPickFirst(mode),
                places: quantityPlaces,
                max: kMaxListingQuantity,
                kind: quantityKind,
                markId: ListingFieldIds.minOrder,
                focusNode: _focus[ListingFieldIds.minOrder]!,
                onChanged: (_) => setState(() => _unmark(ListingFieldIds.minOrder)),
              ),
            ),
          ));
      }
    }

    // ---- the price (or the budget), what it is per, and what will be shown
    children
      ..add(SizedBox(height: 12.h))
      ..add(_framed(
        ListingFieldIds.price,
        _question(
          _label(
            listingPriceFieldLabel(mode, unit: _unit, period: _period),
            ready ? listingPriceHint(mode, unit: _unit, period: _period) : null,
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              if (_emptiedTotal != null && _price.text.trim().isEmpty) ...<Widget>[
                _note(timed ? listingOldBudgetPeriodNote(_emptiedTotal!) : listingOldTotalNote(_emptiedTotal!, _unit, wanted: mode.isWanted)),
                SizedBox(height: 8.h),
              ],
              _numberField(
                fieldKey: const ValueKey<String>('goods-price'),
                controller: _price,
                enabled: ready,
                pill: pill,
                example: 'مثال: 900',
                pickFirst: listingPickFirst(mode),
                places: 2,
                max: kMaxListingPrice,
                kind: NumberBoxKind.money,
                markId: ListingFieldIds.price,
                focusNode: _focus[ListingFieldIds.price]!,
                onChanged: (_) => setState(() {
                  _unmark(ListingFieldIds.price);
                  _priceTouched = true;
                }),
              ),
            ],
          ),
        ),
      ));
    if (ready) {
      // While the price is a text the box names («4,5» reads as no price, «10.000» as ten) the preview would say «السعر عند الطلب» or ten riyals, which is not what the seller wrote: it waits for the mend.
      if (!priceNamed) {
        children
          ..add(SizedBox(height: 2.h))
          // What the card will say, which is what the card's own reader says of this draft: «900 ريال / طن», «إيجار يومي · السعر عند الطلب».
          ..add(_aligned(Text(
            listingPricePreview(_previewPriceLabel()),
            key: const ValueKey<String>('price-preview'),
            style: TextStyle(fontSize: 11.5.r, height: 1.5, color: AppTheme.textSecondary),
          )));
      }
      if (mode == ListingMode.sale && !priceNamed && !quantityNamed && quantity != null && quantity > 0 && price != null && price > 0) {
        children
          ..add(SizedBox(height: 4.h))
          ..add(_aligned(Text(
            listingTotalHelper(quantity, price),
            key: const ValueKey<String>('price-total'),
            style: TextStyle(fontSize: 11.5.r, height: 1.5, color: AppTheme.textFaint),
          )));
      }
    }

    // ---- what the price includes and how it is paid, under the price (§3.3)
    for (final SpecField f in priceTermFieldsFor(spec, offer, _specs)) {
      children
        ..add(SizedBox(height: 8.h))
        ..add(_framed(
          ListingFieldIds.spec(f.key),
          _specInput(f, key: ValueKey<String>('${spec.key}|${offer.name}|3|${f.key}'), optional: mode.isWanted),
        ));
    }

    // ---- «السعر قابل للتفاوض»: an offer's, not a wish's
    if (!mode.isWanted) {
      children
        ..add(SizedBox(height: 10.h))
        ..add(_aligned(Row(
          children: <Widget>[
            Expanded(child: _label(kFormNegotiableLabel, mode == ListingMode.rent ? kFormNegotiableHintRent : kFormNegotiableHint)),
            Switch(
              value: _negotiable,
              activeThumbColor: AppTheme.accent,
              onChanged: _busy ? null : (bool next) => setState(() => _negotiable = next),
            ),
          ],
        )));
    }
    return _stepBody(children);
  }

  /// The price as the card will say it for what has been filled in so far.
  String _previewPriceLabel() {
    final Listing draft = _buildListing('');
    return draft.priceLabel;
  }

  // ------------------------------------------------------------------ step 4

  Widget _stepLocationAndContact() {
    // What the place is the place OF follows the mode (§3.4): the goods, the machine, where a wish wants it.
    final ListingFieldWords place = listingPlaceWords(_mode);
    return _stepBody(<Widget>[
      // المنطقة ← المدينة ← الحي, all picked. The حي was a free-text box, and a
      // listing filed under «المستودعات — طريق الخرج» is invisible to every
      // filter — the same defect the city field was fixed for, one level down.
      _framed(
        ListingFieldIds.place,
        PlaceField(
          value: PlaceSelection(city: _city, district: _district.text.trim()),
          enabled: !_busy,
          label: place.label,
          description: place.hint,
          // The line over the field already says «المنطقة ثم المدينة ثم الحي…», so the empty field says only what to do.
          hint: 'اختر الموقع',
          onChanged: (PlaceSelection picked) {
            // The picker never offers 'الكل' as a place, but the guard stays:
            // this is the value the marketplace filters compare by equality.
            if (!AllCities.isPlace(picked.city)) return;
            setState(() {
              _unmark(ListingFieldIds.place);
              _city = picked.city;
              _district.text = picked.district;
            });
          },
        ),
      ),
    ]);
  }

  // ------------------------------------------------------------------ step 5

  Widget _stepTitleAndPhotos() {
    // Every line of this step follows the mode (§3.5): what a title looks like, what to say about the thing, who looks for its make, and whether it has photographs.
    final ListingMode? mode = _mode;
    final ListingFieldWords brand = listingBrandWords(mode);
    final ListingTypeSpec? spec = _typeSpec;
    final ListingFieldWords model = listingModelWords(mode, spec);
    final ListingFieldWords photos = listingPhotosWords(mode);
    final String? modelExample = spec == null ? null : listingModelExample(spec, mode: mode);
    return _stepBody(<Widget>[
      _framed(
        ListingFieldIds.title,
        _question(
          _label(listingTitleLabel(mode), kListingTitleHint),
          CustomField(
            key: const ValueKey<String>('goods-title'),
            questionBorder: true,
            width: double.infinity,
            height: 56.h,
            inputFormatters: const <TextInputFormatter>[CodePointLimit(_Limits.title)],
            controller: _title,
            focusNode: _focus[ListingFieldIds.title],
            enabled: !_busy,
            hint: 'مثال: ${listingTitleExample(spec?.group.family ?? _family, mode, type: spec)}',
            onChanged: (_) => setState(() => _unmark(ListingFieldIds.title)),
            onTap: () => adjustCursor(_title, setState),
          ),
        ),
      ),
      SizedBox(height: 8.h),
      _framed(
        ListingFieldIds.description,
        _question(
          _label('الوصف', listingDescriptionHint(mode)),
          // The counter is the field's own counter slot (under the border, hugging the box as Flutter's own did) and reads CODE POINTS (the server's unit); the box's own `maxLength` counted
          // letters as a reader sees them and is gone.
          CustomField(
            key: const ValueKey<String>('goods-description'),
            questionBorder: true,
            width: double.infinity,
            height: 130.h,
            maxLines: 6,
            inputFormatters: const <TextInputFormatter>[CodePointLimit(_Limits.description)],
            counter: CodePointCounter(key: const ValueKey<String>('goods-description-counter'), controller: _description, max: _Limits.description),
            controller: _description,
            focusNode: _focus[ListingFieldIds.description],
            enabled: !_busy,
            // The line above says what to write for this mode; a placeholder that said it for a sale only («المعروض») would be wrong for a hire and a wish.
            hint: '',
            onChanged: (_) => _edited(ListingFieldIds.description),
            onTap: () => adjustCursor(_description, setState),
          ),
        ),
      ),
      SizedBox(height: 12.h),
      // Asked of every family, not only equipment. Shown for materials too
      // because the board's brand filter reads this exact field, and a form
      // that hid it for materials left that filter matching nothing on the
      // majority of the catalogue.
      _framed(
        ListingFieldIds.brand,
        _question(
          _label(brand.label, brand.hint),
          CustomField(
            key: const ValueKey<String>('goods-brand'),
            questionBorder: true,
            width: double.infinity,
            height: 52.h,
            inputFormatters: const <TextInputFormatter>[CodePointLimit(_Limits.brand)],
            controller: _brand,
            focusNode: _focus[ListingFieldIds.brand],
            enabled: !_busy,
            hint: 'مثال: أسمنت اليمامة / كاتربيلر',
            onChanged: (_) => _edited(ListingFieldIds.brand),
            onTap: () => adjustCursor(_brand, setState),
          ),
        ),
      ),
      // «الموديل» only of what has models (§3.5, F32): equipment, tools, spare parts, and the electrical, sanitary and building-systems goods. Never of sand or cement. A model the
      // good already holds stays drawn (and sent) so the seller sees it and may clear it.
      if (_showsModel) ...<Widget>[
        SizedBox(height: 8.h),
        _framed(
          ListingFieldIds.model,
          _question(
            _label(model.label, model.hint),
            CustomField(
              key: const ValueKey<String>('goods-model'),
              questionBorder: true,
              width: double.infinity,
              height: 52.h,
              inputFormatters: const <TextInputFormatter>[CodePointLimit(kListingModelMaxLength)],
              controller: _model,
              focusNode: _focus[ListingFieldIds.model],
              enabled: !_busy,
              hint: modelExample == null ? '' : 'مثال: $modelExample',
              onChanged: (_) => _edited(ListingFieldIds.model),
              onTap: () => adjustCursor(_model, setState),
            ),
          ),
        ),
      ],
      // A sale and a hire carry photographs; a wish describes what is looked for and carries none (§3.5), unless the wish being edited already holds some (optional, then).
      if (_showsPhotos) ...<Widget>[
        SizedBox(height: 12.h),
        _framed(
          ListingFieldIds.photos,
          _question(
            _label(photos.label, photos.hint),
            SitePhotoPicker(
              upload: context.read<UsersCubit>().uploadPublicPhoto,
              photos: _images,
              enabled: !_busy,
              maxImages: kMaxListingImages,
              onChanged: (List<PickedPhoto> next) => setState(() {
                _unmark(ListingFieldIds.photos);
                _images = next;
              }),
              onUploadingChanged: _uploadingNow,
            ),
          ),
        ),
      ],
      SizedBox(height: 18.h),
      // Said before the button, not discovered after it.
      _aligned(_note(
        'يُراجع فريق مقاولون كل إعلان قبل نشره. سيصلك إشعار عند الاعتماد أو '
        'الرفض مع السبب، وتجده في «عروضي» على أي حال.',
      )),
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
  static const String text = 'انتظر حتى يكتمل رفع الصور ثم أرسل إعلانك للمراجعة';
}
