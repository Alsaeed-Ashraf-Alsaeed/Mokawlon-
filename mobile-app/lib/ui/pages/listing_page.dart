// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:real_state/data/api/saved_remote.dart' show isApiId;
import 'package:real_state/data/api/public_profile_api.dart' show ProfileDoor, PublicProfile, PublicProfileApi, PublicProfileStore;
import 'package:real_state/ui/pages/public_profile_page.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/marketplace/listing_form_plan.dart' show askedFor, isListingDay, kListingDateKeys, kRentServiceScopeLabel, listingModelRowLabel;
import '../../data/marketplace/listing_schema.dart';
import '../../data/marketplace/listing_words.dart';
import '../../data/models/content_report_model.dart';
import '../../data/models/company_model.dart';
import '../../data/advert_age.dart';
import '../../data/models/listing_model.dart';
import '../../data/api/chat_store.dart' show ChatOpened, ChatParty;
import '../../logic/chat_cubit/chat_cubit.dart';
import '../../logic/listings_cubit/listings_cubit.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../main.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/own_content_banner.dart';
import '../../styles/my_style.dart';
import '../widgets/badges/official_badge.dart';
import '../widgets/home/remote_image.dart';
import '../widgets/marketplace/listing_card.dart';
import '../widgets/marketplace/save_listing_button.dart';
import '../../data/api/content_ref.dart';
import '../widgets/moderation/moderation_menu.dart';
import '../widgets/notifications/arabic_relative_time.dart';
import '../widgets/quotes/minute_clock.dart' show MinuteClock;
import 'chat_room_page.dart';
import 'property_page.dart' show kPropertyGoneLine;
import '../../data/api/api_client.dart' show ApiException;
import 'package:real_state/ui/widgets/moderator_takedown.dart';
import 'package:real_state/data/api/listing_queue_api.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import '../widgets/own_hold.dart';
import '../widgets/quotes/quote_terms.dart' show quoteDayLabel, riyadhToday;
import '../widgets/quotes/step_comment.dart' show isolatedPersonName;
import 'package:real_state/data/models/ratings_summary_model.dart';
import 'package:real_state/ui/widgets/profile/profile_rating_card.dart';
import '../widgets/nafath/nafath_guard.dart';

/// Opens the detail page, carrying the marketplace's cubit onto the route.
///
/// A free function rather than a method so every caller — the board, «عروضي»,
/// the review queue, a notification tap — pushes it the same way, with the
/// same providers. The cubit has to travel: the page counts a view through it.
void openListingPage(BuildContext context, Listing listing, {Widget? reviewBar}) {
  final ListingsCubit cubit = context.read<ListingsCubit>();
  Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (BuildContext ctx) => BlocProvider<ListingsCubit>.value(
        value: cubit,
        child: ListingPage(listing: listing, reviewBar: reviewBar),
      ),
    ),
  );
}

/// The text of «مشاركة»: what is offered and its price as the card says them («للإيجار · 450 ريال / يوم», «مطلوب للشراء · الميزانية 900 ريال / طن»),
/// where it is, and the link. A wish is a «طلب» and not a «عرض» (goods plan F29).
String listingShareMessage(Listing listing) {
  final List<String> lines = <String>[listing.mode.isWanted ? 'طلب من سوق مقاولون:' : 'عرض من سوق مقاولون:', ''];
  lines.add(listing.title);
  if (listing.city.trim().isNotEmpty) {
    lines.add('الموقع: ${listing.city}'
        '${listing.district.trim().isEmpty ? '' : ' — ${listing.district}'}');
  }
  lines.add('${listing.offerLabel} · ${listing.priceLabel}');
  // The site URL, so whoever receives this lands on the listing rather than
  // on a paragraph — a share with no link is a dead end.
  lines.add('');
  lines.add('https://mokawlon.com/marketplace/${listing.id}');
  return lines.join('\n');
}

/// One listing, in full: gallery, price, the facts a buyer checks first, every
/// answered spec, the description, and the contact bar.
///
/// ## What it replaces
///
/// `full_good_page.dart`, which showed a name, a price, a city and a
/// description that was the literal string «comment» on 623 of the 624
/// listings in production — because the app's publish sheet hardcoded it.
/// Everything a buyer needs in order to decide had nowhere to be stored, let
/// alone shown.
///
/// The specs section replays [fieldsFor], never `specs.keys`. Four
/// consequences, each deliberate and each taken from the property detail page:
/// display order is the catalogue's, so two listings of the same type read the
/// same way down the page; a key left behind by an older build is dropped
/// rather than rendered as a bare Latin identifier; a `false` boolean renders
/// nothing, because «لا» rows are noise the absence already carries; and a
/// number is shown with its unit, which is the difference between «180» and
/// «180 م²».
class ListingPage extends StatefulWidget {
  const ListingPage({super.key, required this.listing, this.reviewBar, this.profiles});

  final Listing listing;

  /// Where the seller's public profile is read; the API unless a test hands its own.
  final PublicProfileStore? profiles;

  /// A moderator's approve and reject, when the page is opened from a review queue
  /// ([ReviewDecisionBar]); it stands where the contact bar would.
  final Widget? reviewBar;

  @override
  State<ListingPage> createState() => _ListingPageState();
}

class _ListingPageState extends State<ListingPage> with ReadsAgainWhenShown<ListingPage>, OwnHold<ListingPage> {
  /// Shown again (a page above it popped), or a push heard while it is on screen: the listing read again. A board's card
  /// is read whole again; a listing handed in whole (the viewer's own, a notice's) is read again the way a notice reads
  /// it — the reader's own first, then the public read — so a decision, a deal answer or an edit that lands while it is
  /// open shows (the owner, 12 Nov 2026: «every push FCM notification should refresh its relevant page»; until 16 Nov
  /// such a listing was left as it was). What the read answered is drawn by [_draw].
  @override
  Future<void> readAgain() async => _draw(await _readWhole());

  /// The good, whole. The viewer's own through the owner's door first (`/me/listings/:id`, any state), then the public one; a stranger's card
  /// through the public door alone. A card of «عروضي» is the viewer's own (goods B3a): a pending or refused good answers 404 at the public door,
  /// so before B3a the page drew the card as the good (F19). The viewer's own is [_own], the server's word included, as the property page's
  /// `mineFirst`: a board's card names no owner, and the public door alone would answer the owner's own paused good with a 404.
  Future<ListingReread> _readWhole() {
    final ListingsCubit cubit = context.read<ListingsCubit>();
    final String id = widget.listing.id;
    return cubit.readWholeAgain(id, mineFirst: isApiId(id) && (!widget.listing.isCard || _own));
  }

  /// What a read of the good whole answered, drawn (goods polish P1; pathwalk's walk, 9 Dec: a met wish's page, read again after the
  /// supplier's yes, still offered «مراسلة»). The good a door answered replaces what is drawn. «Gone», every door asked answering 404,
  /// takes «مراسلة» away from a good whose «مراسلة» opens by the good ([_byTheGood]: drawn live, or closed and taken by this viewer)
  /// ([_gone]): the door behind that button answers the good with a 404 too, and the bar says instead what the property page says of
  /// its advert ([kPropertyGoneLine]: one sentence for both ad pages). So does a tap on «مراسلة» that meets that 404 ([_message]). Any
  /// other good drawn as not live is not news, and keeps its bar. A read that could not be made keeps everything drawn: a blip is not
  /// a close. Since goods P1b a good that closed with this viewer as its taker is FOUND, not gone: drawn closed, its «مراسلة» theirs.
  void _draw(ListingReread read) {
    if (!mounted) return;
    final Listing? whole = read.listing;
    if (whole != null) {
      setState(() {
        _whole = whole;
        _gone = false;
      });
    } else if (read.gone && _byTheGood) {
      setState(() => _gone = true);
    }
  }

  /// True once a read of this good answered «gone», or a tap on «مراسلة» met the server's 404, while «مراسلة» opened by the good
  /// ([_byTheGood]; [_draw], [_message]); false again when a door answers it.
  bool _gone = false;

  /// The listing as drawn: the one handed in, until the listing read whole
  /// replaces a board's card ([Listing.isCard]).
  Listing get listing => _whole ?? widget.listing;
  Listing? _whole;

  late final PublicProfileStore _profiles = widget.profiles ?? PublicProfileApi.fromEnvironment();

  /// The seller as their public profile shows them, read once through this listing (the door `by-listing`), after the page is up and never on the way
  /// to its first frame, as the property page reads its publisher's. It carries the seller's official marks, which the listing's own read does not: the
  /// «نفاذ» beside «المعلن» (the owner, 25 Nov 2026, pathwalk 33: «1-yes»; his rule of 21 Nov, every viewer sees every badge). Null while it is read
  /// and when it cannot be, so the line stays as it was.
  PublicProfile? _sellerProfile;

  int _photo = 0;
  bool _openingChat = false;

  /// The server's word that this listing is the viewer's, where the row cannot say ([_isMine]).
  bool _mineOnServer = false;

  @override
  void initState() {
    super.initState();
    final ListingsCubit cubit = context.read<ListingsCubit>();
    // Not for a listing that is no longer live (sold, or still waiting for review): the door answers a live one only (`listings_live`), so the read could
    // only be refused, and the line then names the seller with no mark.
    if (widget.listing.id.isNotEmpty && widget.listing.status == ListingStatus.approved && widget.listing.dealStatus != ListingDealStatus.sold) {
      WidgetsBinding.instance.addPostFrameCallback((_) async {
        final PublicProfile? who = await _profiles.load(ProfileDoor.listing, widget.listing.id).catchError((Object _) => null);
        if (mounted && who != null) setState(() => _sellerProfile = who);
      });
    }
    // One opening, counted by H8 (VIEW-COUNTS, the owner, 6 Nov 2026) — see the cubit.
    cubit.registerListingView(listing);
    // A board's card is not the listing: one read, the listing whole (H2),
    // where the page drew no contact number, which H1 withholds — the property
    // page's gap, found there (rev22, O-2). A card that no longer resolves
    // keeps drawing the card, without the «مراسلة» its door would refuse ([_draw]).
    if (widget.listing.isCard) _readWhole().then(_draw);
    // No «مراسلة», call or WhatsApp on your own advert (the owner, 2 Nov 2026). The row names
    // no seller, so the viewer's own door is asked once; only its 200 takes the bar away.
    if (!_isMine) {
      // Nobody signed in has no listing of his own to wait for.
      if (cubit.phone.isNotEmpty) startOwnHold();
      cubit.ownsOnServer(listing.id).then((bool mine) {
        if (!mounted) return;
        setState(() {
          releaseOwnHold();
          if (mine) _mineOnServer = true;
        });
      });
    }
  }

  bool get _isMine {
    final ListingsCubit cubit = context.read<ListingsCubit>();
    // The row handed in counts as well as what is drawn: a listing read again by the public door names no owner, and the page
    // must not stop being its owner's because that read answered (as the property page's [_isMine]; the review of 23 Nov 2026).
    return cubit.phone.isNotEmpty && (cubit.phone == listing.ownerPhone || cubit.phone == widget.listing.ownerPhone);
  }

  /// The viewer's own listing, by the row or by the server's word ([_mineOnServer]): the page offers them what a buyer is
  /// offered, less what makes no sense on one's own item — the heart, «إخفاء المحتوى», «مراسلة», the report menu (the owner,
  /// 23 Nov 2026, pathwalk item 19, from the property page to this one).
  bool get _own => _isMine || _mineOnServer;

  /// A CLOSED good: sold, rented, or a wish met («تم البيع» on the row, whatever the mode calls it). Since goods P1b (the owner, 9 Dec
  /// 2026: «4-a») it opens for its owner and for whoever took it, and for nobody else, so its page offers none of what is for a good
  /// still offered: no heart, no «مشاركة» (its link answers everybody else a 404), no report, no «قابل للتفاوض», and no stars (read
  /// through the live-only profile door, they would come back as zeros). The property page's `_closed`, the same rule (pwJ review N4).
  bool get _closed => listing.dealStatus == ListingDealStatus.sold;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(
        context,
        listing.typeLabel,
        actions: <Widget>[
          // Not on your own listing: nobody saves their own item to a shortlist. Nor on a closed one ([_closed]).
          if (!ownHeld && !_own && !_closed) SaveListingButton(listing: listing),
          // Not on a closed good: the link it shares answers everybody but its parties with a 404.
          if (!_closed)
            IconButton(
              tooltip: 'مشاركة',
              icon: Icon(Icons.share_outlined,
                  size: 20.r, color: AppTheme.textPrimary),
              onPressed: _share,
            ),
          // G3: a listed moderator takes a live listing down from here (the review door's rejection). Never on his OWN listing:
          // the red «إخفاء المحتوى» would hide his own item from himself. Someone else's keeps it.
          if (!ownHeld && !_own)
            ModeratorTakedownButton(
              live: listingIsLive(listing),
              hide: (String note) => ListingQueueApi.fromEnvironment().decide(listing.id, approve: false, seen: listing.status.name, note: note),
            ),
          // By the listing's id (REPORT-BY-CONTENT): the row names no author, and the server finds whom. None on
          // your own, by the row or by the server's word ([_mineOnServer]), and none on a closed good ([_closed]).
          if (!ownHeld && !_own && !_closed)
            ModerationMenu(
              authorPhone: listing.ownerPhone,
              authorName: listing.ownerName,
              // `good` is the stored report kind for a marketplace item and has
              // been since before the rebuild. Renaming it would orphan every
              // report already filed, for a word only moderators read.
              kind: ReportedContentKind.good,
              contentId: listing.id,
              contentSummary: listing.title,
              content: contentRefOf(ContentRefKind.listing, listing.id),
              // The server's 409 `self` is its word that this is the viewer's own, where the own door failed (rev22's F-2).
              onOwnContent: () {
                if (mounted) setState(() => _mineOnServer = true);
              },
              iconColor: AppTheme.textPrimary,
              onBlocked: () => Navigator.of(context).maybePop(),
            ),
        ],
      ),
      body: ListView(
        padding: EdgeInsets.only(bottom: 20.h),
        children: <Widget>[
          // «إعلانك», to the publisher only: by the row or by the server's word, as the contact bar and the report menu are.
          if (_isMine || _mineOnServer) const OwnContentBanner.advert(),
          if (listing.images.isNotEmpty) _gallery(),
          Padding(
            padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                _headline(),
                SizedBox(height: 10.h),
                _priceRow(),
                if (listing.metaLine.isNotEmpty) ...<Widget>[
                  SizedBox(height: 10.h),
                  Text(
                    listing.metaLine,
                    textAlign: TextAlign.start,
                    style: TextStyle(
                        fontSize: 13.r, color: AppTheme.textSecondary),
                  ),
                ],
                SizedBox(height: 16.h),
                _factsGrid(),
                if (_answeredSpecs().isNotEmpty) ...<Widget>[
                  SizedBox(height: 18.h),
                  _sectionTitle(listing.family == ListingFamily.equipment
                      ? 'بيانات المعدة'
                      : 'المواصفات'),
                  SizedBox(height: 8.h),
                  _specsGrid(),
                ],
                if (listing.description.trim().isNotEmpty) ...<Widget>[
                  SizedBox(height: 18.h),
                  _sectionTitle('الوصف'),
                  SizedBox(height: 8.h),
                  Text(
                    listing.description,
                    textAlign: TextAlign.start,
                    style: TextStyle(
                      fontSize: 13.r,
                      height: 1.7,
                      color: AppTheme.textPrimary,
                    ),
                  ),
                ],
                SizedBox(height: 16.h),
                _sellerLine(),
                SizedBox(height: 10.h),
                _footerLine(),
                SizedBox(height: 14.h),
                _mediationNote(),
              ],
            ),
          ),
        ],
      ),
      bottomNavigationBar: widget.reviewBar ?? (_own ? null : (_gone ? _goneBar() : _contactBar())),
    );
  }

  // ----------------------------------------------------------------- gallery

  Widget _gallery() {
    return SizedBox(
      height: 240.h,
      child: Stack(
        children: <Widget>[
          PageView.builder(
            itemCount: listing.images.length,
            onPageChanged: (int page) => setState(() => _photo = page),
            itemBuilder: (BuildContext ctx, int idx) => RemoteImage(
              url: listing.images[idx],
              width: double.infinity,
              height: 240.h,
              fallbackIcon: Icons.inventory_2_outlined,
            ),
          ),
          if (listing.images.length > 1)
            PositionedDirectional(
              bottom: 10.h,
              end: 12.w,
              child: Container(
                padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
                decoration: BoxDecoration(
                  color: Colors.black.withValues(alpha: .55),
                  borderRadius: BorderRadius.circular(20.r),
                ),
                child: Text(
                  '${_photo + 1} / ${listing.images.length}',
                  textDirection: TextDirection.ltr,
                  style: TextStyle(fontSize: 11.r, color: Colors.white),
                ),
              ),
            ),
        ],
      ),
    );
  }

  // ------------------------------------------------------------------ header

  Widget _headline() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Wrap(
          spacing: 6.w,
          runSpacing: 6.h,
          children: <Widget>[
            ListingOfferChip(offerType: listing.offerType, onPhoto: false),
            if (_isMine) ListingStatusPill(listing: listing),
            // «محجوز» / «تم البيع», in the words of what is offered: «قيد الاتفاق» / «تمت تلبية الطلب» on a wanted post, «تم التأجير» on a rent.
            if (listing.dealStatus != ListingDealStatus.available && !_isMine && listing.statusLabel.isNotEmpty)
              Container(
                padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
                decoration: BoxDecoration(
                  color: const Color(0xFFB8860B).withValues(alpha: .12),
                  borderRadius: BorderRadius.circular(20.r),
                ),
                child: Text(
                  listing.statusLabel,
                  style: TextStyle(
                    fontSize: 10.r,
                    fontWeight: FontWeight.bold,
                    color: const Color(0xFFB8860B),
                  ),
                ),
              ),
          ],
        ),
        SizedBox(height: 8.h),
        Text(
          listing.title,
          textAlign: TextAlign.start,
          style: TextStyle(
            fontSize: 17.r,
            height: 1.4,
            fontWeight: FontWeight.bold,
            color: AppTheme.textPrimary,
          ),
        ),
      ],
    );
  }

  Widget _priceRow() {
    // «السعر عند الطلب» is not a price, and 29% of the migrated listings show
    // it. In the accent green at 20pt it read as one — the card already dims
    // it and the two surfaces should agree.
    final bool onRequest = listing.priceOnRequest;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: <Widget>[
        Flexible(
          child: Text(
            listing.priceLabel,
            style: TextStyle(
              fontSize: onRequest ? 16.r : 20.r,
              fontWeight: FontWeight.bold,
              color: onRequest ? AppTheme.textSecondary : AppTheme.accent,
            ),
          ),
        ),
        // Not on a closed good ([_closed]): nothing is left to negotiate.
        if (listing.priceNegotiable && !_closed) ...<Widget>[
          SizedBox(width: 8.w),
          Container(
            padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
            decoration: BoxDecoration(
              color: AppTheme.tint,
              borderRadius: BorderRadius.circular(20.r),
            ),
            child: Text(
              'قابل للتفاوض',
              style: TextStyle(fontSize: 10.r, color: AppTheme.accent),
            ),
          ),
        ],
      ],
    );
  }

  /// The handful a buyer checks before anything else — and none of which the
  /// shape this replaces could store at all.
  Widget _factsGrid() {
    final List<MapEntry<String, String>> facts = <MapEntry<String, String>>[];
    void add(String label, String value) {
      if (value.trim().isEmpty) return;
      facts.add(MapEntry<String, String>(label, value.trim()));
    }

    // The facts a person checks first, by what is offered (goods plan §6): a sale's quantity and lowest order; a rent's period, operator
    // and shortest hire; a wanted post's quantity, budget and duration. A rent has no quantity, and neither has a wish to rent.
    final ListingMode mode = listing.mode;
    switch (mode) {
      case ListingMode.sale:
        add('الكمية المتوفرة', listing.quantityText);
        add('أقل كمية للطلب', listing.minOrderText);
      case ListingMode.rent:
        final ListingPriceUnit? per = listing.period;
        if (per != null) add('مدة التسعير', listingPeriodWords(per)!.chip);
        add('التأجير مع مشغّل', _rentOperatorAnswer());
        add('أقل مدة إيجار', _specText('minRentalPeriod'));
      case ListingMode.wantedBuy:
        add('الكمية المطلوبة', listing.quantityText);
        add('الميزانية', listing.priceFigure.isEmpty ? 'غير محددة' : listing.priceFigure);
        add('المدة المطلوبة', _specText('neededDuration'));
      case ListingMode.wantedRent:
        add('الميزانية', listing.priceFigure.isEmpty ? 'غير محددة' : listing.priceFigure);
        add('المدة المطلوبة', _specText('neededDuration'));
    }
    // «أي حالة» folds onto no stored condition (the board has none for it), so a wish that accepts any is read from its own answer.
    final String anyCondition = mode.isWanted && _specText('condition') == 'أي حالة' ? 'أي حالة' : '';
    add(mode.isWanted ? 'الحالة المقبولة' : 'الحالة', listing.condition.label.isNotEmpty ? listing.condition.label : anyCondition);
    add('الماركة', listing.brand);
    // «الموديل أو رقم القطعة» of a spare part (its box holds the number too), «الموديل» of everything else.
    add(listingModelRowLabel(listing.spec), listing.model);
    add(
      'الموقع',
      <String>[listing.district, listing.city]
          .where((String s) => s.trim().isNotEmpty)
          .join('، '),
    );
    // A hire was asked «نطاق الخدمة» (where the machine goes), not «نطاق التوصيل»: its page says it in the same words.
    if (listing.deliveryAvailable) add(mode == ListingMode.rent ? kRentServiceScopeLabel : 'التوصيل', listing.deliveryScope.label);

    if (facts.isEmpty) return const SizedBox.shrink();
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
      decoration: BoxDecoration(
        color: AppTheme.card,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppTheme.border),
      ),
      child: Wrap(
        spacing: 18.w,
        runSpacing: 12.h,
        children: <Widget>[
          for (final MapEntry<String, String> fact in facts)
            SizedBox(
              width: 140.w,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  Text(
                    fact.key,
                    style: TextStyle(
                        fontSize: 11.r, color: AppTheme.textSecondary),
                  ),
                  SizedBox(height: 2.h),
                  Text(
                    fact.value,
                    style: TextStyle(
                      fontSize: 12.5.r,
                      fontWeight: FontWeight.bold,
                      color: AppTheme.textPrimary,
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  /// A text answer of the specs, trimmed; '' for none.
  String _specText(String key) {
    final dynamic v = listing.specs[key];
    return v is String ? v.trim() : '';
  }

  /// «التأجير مع مشغّل» as its owner answered it; an old «إيجار مع مشغّل» whose question was never answered says «مع مشغل».
  String _rentOperatorAnswer() {
    final String answer = _specText('withOperator');
    if (answer.isNotEmpty) return answer;
    return listing.offerType == ListingOfferType.withOperator ? 'مع مشغل' : '';
  }

  Widget _sectionTitle(String text) {
    return Text(
      text,
      style: TextStyle(
        fontSize: 14.r,
        fontWeight: FontWeight.bold,
        color: AppTheme.textPrimary,
      ),
    );
  }

  /// Catalogue answers that the facts grid above has already shown.
  ///
  /// These three are asked once, in `specs`, and then LIFTED onto the document
  /// so the board can filter on them — `condition` and `deliveryScope` drive
  /// two of the board's filters, and `vatIncluded` is a fact a buyer reads off
  /// the price. Replaying them here as well printed «الحالة: جديد» twice on
  /// the same screen, a few centimetres apart.
  static const Set<String> _liftedToFacts = <String>{
    'condition',
    'deliveryScope',
    'vatIncluded',
  };

  /// What the facts grid of a rent, or a wanted post, shows from the specs, so the specs grid does not say it a second time.
  static const Map<ListingMode, Set<String>> _liftedByMode = <ListingMode, Set<String>>{
    ListingMode.sale: <String>{},
    ListingMode.rent: <String>{'withOperator', 'minRentalPeriod'},
    ListingMode.wantedBuy: <String>{'neededDuration'},
    ListingMode.wantedRent: <String>{'neededDuration'},
  };

  /// The answered questions, in the catalogue's own order.
  List<MapEntry<SpecField, String>> _answeredSpecs() {
    final ListingTypeSpec? spec = listing.spec;
    if (spec == null) return const <MapEntry<SpecField, String>>[];
    final List<MapEntry<SpecField, String>> rows =
        <MapEntry<SpecField, String>>[];
    // Each answer is labelled as the form ASKED it for this listing's mode (a wish says «سنة الصنع (من)», «الحالة المقبولة», «مطلوب نقلها للموقع», «المشغّل»; a hire «نطاق الخدمة»), and a
    // key the mode does not ask (an old row held it) keeps the catalogue's own wording, so it is still shown.
    final Map<String, SpecField> asked = <String, SpecField>{for (final SpecField f in askedFor(spec, listing.offerType)) f.key: f};
    for (final SpecField declared in fieldsFor(spec, listing.offerType)) {
      final SpecField field = asked[declared.key] ?? declared;
      if (_liftedToFacts.contains(field.key)) continue;
      if (_liftedByMode[listing.mode]!.contains(field.key)) continue;
      final dynamic value = listing.specs[field.key];
      if (value == null) continue;
      String label;
      if (value is bool) {
        if (!value) continue; // «لا» rows are noise; absence says it.
        label = 'نعم';
      } else if (value is List) {
        final String joined = value.whereType<String>().join('، ');
        if (joined.isEmpty) continue;
        label = joined;
      } else if (value is num) {
        label = '${_n(value)}${field.unit == null ? '' : ' ${field.unit}'}';
      } else {
        final String text = '$value'.trim();
        if (text.isEmpty) continue;
        // A day the form's picker stored is said as the app says a day everywhere; an old row's free text is as it was written.
        label = kListingDateKeys.contains(field.key) && isListingDay(text) ? quoteDayLabel(text, today: riyadhToday()) : text;
      }
      rows.add(MapEntry<SpecField, String>(field, label));
    }
    return rows;
  }

  Widget _specsGrid() {
    final List<MapEntry<SpecField, String>> rows = _answeredSpecs();
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 4.h),
      decoration: BoxDecoration(
        color: AppTheme.card,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(
        children: <Widget>[
          for (int i = 0; i < rows.length; i++) ...<Widget>[
            if (i > 0) Divider(height: 1, color: AppTheme.border),
            Padding(
              padding: EdgeInsets.symmetric(vertical: 9.h),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Expanded(
                    child: Text(
                      rows[i].key.label,
                      textAlign: TextAlign.start,
                      style: TextStyle(
                          fontSize: 12.r, color: AppTheme.textSecondary),
                    ),
                  ),
                  SizedBox(width: 10.w),
                  Flexible(
                    child: Text(
                      rows[i].value,
                      textAlign: TextAlign.end,
                      style: TextStyle(
                        fontSize: 12.r,
                        fontWeight: FontWeight.bold,
                        color: AppTheme.textPrimary,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _sellerLine() {
    if (listing.ownerName.trim().isEmpty) return const SizedBox.shrink();
    // The seller opens the seller's public profile, reached through this listing (S-C1, the door `by-listing`). Their name
    // and picture are the detail's (S-C3, gen4 a8ee3e11: sellerName, sellerImageUrl), the ones that profile shows; before
    // S-C3 the detail carried no name, so on the API build this line never showed. A board's card carries neither.
    final String picture = listing.ownerImageUrl.trim();
    return InkWell(
      key: const ValueKey<String>('listingPublisherProfile'),
      // The door answers a LIVE listing's seller only (`listings_live`): a good that is sold, waiting for review, paused or expired would open its
      // profile page on a refusal, so it opens none. A live good opens it even when the mark's read failed (a dropped network): the page asks again.
      onTap: listing.id.isEmpty || !listing.isLive
          ? null
          : () => Navigator.of(context).push(MaterialPageRoute<void>(
              builder: (_) => PublicProfilePage(door: ProfileDoor.listing, thing: listing.id, initial: _sellerProfile, store: _profiles))),
      child: Row(
        children: <Widget>[
          if (picture.isEmpty)
            Icon(Icons.storefront_outlined, size: 14.r, color: AppTheme.textFaint)
          else
            RemoteAvatar(
              key: const ValueKey<String>('listingPublisherAvatar'),
              url: picture,
              radius: 11.r,
              backgroundColor: AppTheme.tint,
            ),
          SizedBox(width: 5.w),
          Flexible(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                // The seller's official mark beside the name, as the property page's «المعلن» row draws its publisher's: «نفاذ» from the profile.
                // Never a number. (A goods seller has no «فال»: that is a broker's.)
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Flexible(
                      child: Text(
                        // The seller's name as ONE isolate (goods E16, offrw N2's rule): a Latin name keeps its letters in their own order and its full stop at its end.
                        'المعلن: ${isolatedPersonName(listing.ownerName)}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary),
                      ),
                    ),
                    // The profile's word when it answered (a live good: the account as it stands now), or the queue's flag on the row a moderator opened (a good
                    // waiting for review is not asked of the profile door; the row is a copy read earlier, so it speaks only for a profile that did not answer):
                    // every viewer sees every badge, the moderators too (the owner, 21 Nov 2026). The platform's own seal first (27 Nov 2026).
                    if (_sellerProfile?.verified ?? widget.listing.publisherVerified) ...<Widget>[
                      SizedBox(width: 6.w),
                      OfficialBadge(OfficialMark.mokawlon, key: const ValueKey<String>('listingPublisherVerified'), size: 16.r),
                    ],
                    if (_sellerProfile?.nafathVerified ?? (widget.listing.nafathVerified ?? false)) ...<Widget>[
                      SizedBox(width: 6.w),
                      OfficialBadge(OfficialMark.nafath, key: const ValueKey<String>('listingPublisherNafath'), size: 16.r),
                    ],
                  ],
                ),
                // The seller's stars (owner, 14 Nov 2026): the detail's copy of their profile's card; a board's card carries none.
                // None for a closed good ([_closed]): its card is read through the live-only profile door, and a card of zeros would
                // say «لا توجد تقييمات بعد» ([kRatingCardNone]) over a seller who has some.
                if (listing.ownerRatings case final RatingsSummary stars when !_closed)
                  Padding(
                    padding: EdgeInsetsDirectional.only(top: 3.h),
                    child: PublisherRatingLine(key: const ValueKey<String>('listingPublisherStars'), summary: stars),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _footerLine() {
    final DateTime? published = DateTime.tryParse(listing.date);
    return Row(
      children: <Widget>[
        Icon(Icons.schedule, size: 13.r, color: AppTheme.textFaint),
        SizedBox(width: 4.w),
        // Each minute while the page is shown (F-sweep F38).
        MinuteClock(
          builder: (BuildContext _, DateTime now) => Text(
            advertAgeLine(
              approved: listing.status == ListingStatus.approved,
              pending: listing.status == ListingStatus.pending,
              ago: published == null ? null : arabicRelativeTime(published, now: now),
              fallback: 'عرض في السوق',
            ),
            style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
          ),
        ),
        const Spacer(),
        // The public listing and /me/listings serve `views` (listingJsonFromApi); none yet is not drawn as «0 مشاهدة».
        if (listing.views > 0) ...<Widget>[
          Icon(Icons.visibility_outlined, size: 13.r, color: AppTheme.textFaint),
          SizedBox(width: 4.w),
          Text(
            '${listing.views} مشاهدة',
            style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
          ),
        ],
      ],
    );
  }

  /// What the platform is and is not, in the buyer's own words. Same sentence
  /// as the site's, verbatim — a buyer who reads it in the browser and then
  /// opens the phone must find the same undertaking.
  Widget _mediationNote() {
    return Container(
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: AppTheme.tint.withValues(alpha: .5),
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: Text(
        // The parties are the mode's («البائع والمشتري» only on a sale): `listing_words.dart`.
        listingMediationNote(listing.mode),
        textAlign: TextAlign.start,
        style: TextStyle(
            fontSize: 11.r, height: 1.7, color: AppTheme.textSecondary),
      ),
    );
  }

  /// A number as a person writes it: no trailing «.0» on a whole quantity.
  static String _n(num value) =>
      value == value.roundToDouble() ? '${value.toInt()}' : '$value';

  // ----------------------------------------------------------------- actions

  /// «مراسلة», the one door to the publisher (owner, 10 Nov 2026: contact is through the app only — no
  /// call and no WhatsApp between users), drawn where the chat can open a conversation with them
  /// ([_publisher]). The API names no publisher's phone (D1); the listing's number is never shown
  /// or dialled, it only names the party where the row carries no account.
  Widget _contactBar() {
    final String phone = listing.contactPhone.trim().isEmpty
        ? listing.ownerPhone.trim()
        : listing.contactPhone.trim();
    if (!BlocProvider.of<ChatCubit>(context).canOpen(_publisher(phone))) return const SizedBox.shrink();
    return Container(
      padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 12.h),
      decoration: BoxDecoration(
        color: AppTheme.card,
        border: Border(top: BorderSide(color: AppTheme.border)),
      ),
      child: SafeArea(
        top: false,
        child: SizedBox(
          width: double.infinity,
          height: 44.h,
          child: ElevatedButton.icon(
            onPressed: _openingChat ? null : () => _message(phone),
            icon: _openingChat
                ? SizedBox(
                    width: 17.r,
                    height: 17.r,
                    child: const CircularProgressIndicator(
                      strokeWidth: 2,
                      valueColor: AlwaysStoppedAnimation<Color>(Colors.white),
                    ),
                  )
                : Icon(Icons.forum_outlined, size: 17.r, color: Colors.white),
            label: Text(
              'مراسلة',
              style: TextStyle(
                fontSize: 13.r,
                color: Colors.white,
                fontWeight: FontWeight.bold,
              ),
            ),
            style: ElevatedButton.styleFrom(
              elevation: 0,
              backgroundColor: MyStyles.c2,
              disabledBackgroundColor: MyStyles.c2.withValues(alpha: 0.6),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12.r),
              ),
            ),
          ),
        ),
      ),
    );
  }

  /// Where «مراسلة» stood, on a good that went while its page was open ([_gone]): the property page's sentence for an advert gone the
  /// same way ([kPropertyGoneLine], one for both ad pages), on a bar of the same height, so the page does not jump and nobody presses a
  /// door that answers 404.
  Widget _goneBar() {
    return Container(
      key: const ValueKey<String>('listing-gone-bar'),
      padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 12.h),
      decoration: BoxDecoration(
        color: AppTheme.card,
        border: Border(top: BorderSide(color: AppTheme.border)),
      ),
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: 44.h,
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: <Widget>[
              Icon(Icons.info_outline, size: 17.r, color: AppTheme.textSecondary),
              SizedBox(width: 6.w),
              Flexible(
                child: Text(
                  kPropertyGoneLine,
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 13.r, color: AppTheme.textSecondary, fontWeight: FontWeight.w600),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// Opens the in-app conversation with whoever published this.
  ///
  /// See the note on `_contactBar` in `each_worker_page.dart`: a listing whose
  /// only two actions leave for the phone app or WhatsApp is what App Review
  /// called "only offer services via phone and WhatsApp".
  Future<void> _message(String phone) async {
    if (isGuestUser) {
      showAlertToast(listingGuestMessageToast(listing.mode), context);
      return;
    }
    final NavigatorState navigator = Navigator.of(context);
    final ChatCubit chatCubit = BlocProvider.of<ChatCubit>(context);
    final UserModel? me = context.read<UsersCubit>().currentUserModel;
    final String myPhone = me?.phone ?? userPhone ?? '';
    final ChatParty other = _publisher(phone);
    if (myPhone.isEmpty || myPhone == other.phone) return;
    // Contact: Nafath first (0498; the owner, 20 Nov 2026: «to message anyone you have to verify through nafath first»).
    if (!await requireNafath(context) || !mounted) return;

    setState(() => _openingChat = true);
    try {
      final ChatOpened chat = await chatCubit.open(
        myPhone: myPhone,
        myName: me?.name ?? 'مهتم',
        other: other,
        projectSummary: listing.title,
      );
      if (!mounted) return;
      await navigator.push(
        MaterialPageRoute<void>(
          builder: (_) => BlocProvider<ChatCubit>.value(
            value: chatCubit,
            child: ChatRoomPage(
              chatId: chat.chatId,
              myPhone: myPhone,
              otherPhone: chat.otherKey,
              otherName: listing.ownerName,
            ),
          ),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      // The good the room is opened by is no longer there for this viewer (met, sold, paused, taken down): the server's 404 (J2 by
      // advert reads the live set). Said as what it is, and the bar stops offering the tap, as on the property page. So for a closed
      // good its taker opened by the good ([_byTheGood]): a 404 there is that good gone for them too. A good drawn as not live and
      // not theirs opens by its party, not by the good, so its refusal keeps its own words.
      if (error is ApiException && error.status == 404 && _byTheGood) {
        setState(() => _gone = true);
        showAlertToast(kPropertyGoneLine, context);
        return;
      }
      showAlertToast(ChatCubit.openFailure(error), context);
    } finally {
      if (mounted) setState(() => _openingChat = false);
    }
  }

  /// Who «مراسلة» opens a conversation with: the publisher, by this listing,
  /// whose publisher the server finds (J2 by advert, owner 27 Oct 2026). The
  /// API names neither the publisher's account nor their login phone on the
  /// page (D1: no handle to group one advertiser's adverts by). The phone the
  /// party still carries — the account phone, else the contact number — is
  /// how Firestore addressed them.
  ///
  /// By this listing only while it is live, as the property page names its
  /// advert: J2 by advert answers one nobody else can see with 404 (rev22,
  /// Q-N3). And on a CLOSED good read by a person who took it (the server's
  /// word, [Listing.takenByYou]; goods P1b): there the server finds THEIR
  /// chat with the seller and opens no new one, so nobody else is offered it.
  ChatParty _publisher(String phone) => ChatParty(
        name: listing.ownerName,
        phone: listing.ownerPhone.trim().isEmpty ? phone : listing.ownerPhone.trim(),
        listingId: _byTheGood ? listing.id : '',
      );

  /// «مراسلة» opens BY THE GOOD ([_publisher]): a live good, or a closed one this viewer took. A 404 from that door is the good gone
  /// for this viewer ([_draw], [_message]).
  bool get _byTheGood => listing.isLive || listing.takenByYou;

  Future<void> _share() async {
    final String message = listingShareMessage(listing);
    await openExternalUri(
      context,
      whatsAppShareUri(message: message),
      failureMessage: 'تعذر فتح واتساب، تأكد من تثبيته',
    );
  }
}
