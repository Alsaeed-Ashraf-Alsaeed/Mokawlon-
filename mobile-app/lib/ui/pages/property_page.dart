// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:real_state/data/api/saved_remote.dart' show isApiId;
import 'package:real_state/data/api/public_profile_api.dart' show ProfileDoor, PublicProfile, PublicProfileApi, PublicProfileStore;
import 'package:real_state/ui/pages/public_profile_page.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/api_client.dart' show ApiException;
import '../../data/models/company_model.dart';
import '../../data/models/content_report_model.dart';
import '../../data/advert_age.dart';
import '../../data/models/property_model.dart';
import '../widgets/properties/property_facts.dart';
import '../../data/properties/property_schema.dart';
import '../../data/api/chat_store.dart' show ChatOpened, ChatParty;
import '../../logic/chat_cubit/chat_cubit.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../main.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/badges/official_badge.dart';
import '../widgets/own_content_banner.dart';
import '../../styles/my_style.dart';
import 'chat_room_page.dart';
import '../widgets/home/animations.dart' show SkeletonBox;
import '../widgets/home/remote_image.dart';
import '../../data/api/content_ref.dart';
import '../widgets/moderation/moderation_menu.dart';
import '../widgets/notifications/arabic_relative_time.dart';
import '../widgets/quotes/minute_clock.dart' show MinuteClock;
import '../widgets/properties/deal_outcome.dart';
import '../widgets/properties/location_picker.dart';
import '../widgets/properties/property_card.dart';
import '../widgets/properties/saved_location_map.dart';
import '../widgets/properties/save_property_button.dart';
import '../../logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/ui/widgets/moderator_takedown.dart';
import 'package:real_state/data.dart' show Moderators;
import 'package:real_state/data/api/property_queue_api.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import '../widgets/own_hold.dart';
import 'package:real_state/data/models/ratings_summary_model.dart';
import 'package:real_state/ui/widgets/profile/profile_rating_card.dart';
import '../widgets/nafath/nafath_guard.dart';

/// The label of the broker's FAL number on an advert's page: every viewer's row and the moderator's (the owner, 7 Dec 2026).
const String kFalNumberLabel = 'رقم رخصة فال';

/// One listing, in full: gallery, price, the answered specs, the description,
/// the REGA disclosure strip, the map link, similar listings, and the
/// contact bar.
///
/// The disclosure strip is not decoration. Art. 5 of the advertising
/// regulation requires the advertiser's name, the licence number shown
/// prominently, its expiry, and the FAL number for brokers — so they are a
/// bordered block above the fold of the details, not a line buried in text.
/// The owner decided otherwise for the numbers (12 and 13 Nov 2026): a viewer
/// reads every licence as a badge ([kVerifiedAd] while the ad's licence is
/// live, [kFalLicensed], an extra licence's issuer, and each licence the specs
/// hold, [kLicenceSpecBadges]) — EXCEPT the ad licence's own number, which
/// every viewer reads since 18 Nov 2026 (the owner: «licence number should be
/// there as REGA said»). A moderator still reads every number, and the expiry.
/// Since 0484 the FAL and the extra licence's badges are the server's marks
/// ([Property.falVerified], [Property.extraLicensed]). The extra licence's number
/// is no viewer's, so the public detail serves it as '' (to a moderator as well);
/// the broker's FAL number is every viewer's since 7 Dec 2026 (the owner: «the
/// broker licence number should be displayed»), a broker's or an agent's advert's.
/// Since pwR5-PQ the public detail serves no licence number of the specs either: it names the questions in
/// [Property.specLicences] and the page draws each as its badge. A moderator reads the numbers on the review queue's
/// ROW (the page opened from it), which carries every one, and the page keeps them through its own re-read
/// ([Property.keepModeratorFields]).
/// Since 21 Nov 2026 every badge shows to EVERY viewer, a moderator and the
/// review queue's page included (the owner: «every one who sees the listing
/// should see the badges»): a moderator reads the numbers beside them.
class PropertyPage extends StatefulWidget {
  const PropertyPage({super.key, required this.property, this.reviewBar, this.profiles, this.moderatorRow});

  final Property property;

  /// Where the publisher's picture and kind are read (the ad's door to their profile); a test hands its own.
  final PublicProfileStore? profiles;

  /// PQ-NIT3: the moderator's own door for this advert (`GET /admin/properties/:id`, [PropertyQueueApi.one]), which the review queue hands
  /// every page it opens. Null (a page opened anywhere else): no such read, and a moderator's page keeps the row's numbers, as before.
  final Future<Property?> Function(String id)? moderatorRow;

  /// A moderator's approve and reject, when the page is opened from a review queue
  /// ([ReviewDecisionBar]); it stands where the contact bar would.
  final Widget? reviewBar;

  @override
  State<PropertyPage> createState() => _PropertyPageState();
}

/// Where «مراسلة» was, on an advert drawn as live that the server since answers «no such advert» for this viewer: closed with someone
/// else, withdrawn, taken down or expired while the page was open (pathwalk, 9 Dec 2026). The board's map says the same of a pin.
const String kPropertyGoneLine = 'لم يعد هذا الإعلان متاحًا';

class _PropertyPageState extends State<PropertyPage> with ReadsAgainWhenShown<PropertyPage>, OwnHold<PropertyPage> {
  /// Shown again (a page above it popped), or a push heard while it is on screen: the advert read again. A board's card
  /// is read whole again, so a price, a photograph or a closed deal changed since shows. An advert handed in whole (the
  /// viewer's own, a notice's) is read again the way a notice reads it — the reader's own first, then the public read —
  /// so a second decision, a deal answer or an edit that lands while it is open shows as well (the owner, 12 Nov 2026:
  /// «every push FCM notification should refresh its relevant page»; until 16 Nov such an advert was left as it was).
  /// A read that answers nothing (gone, hidden, failed) keeps what is drawn.
  ///
  /// A MODERATOR'S ROW keeps its moderator-only fields through that read (pwR5-PQ, review MEDIUM-1): for a LIVE advert opened from «المنشورة»
  /// or «الكل» the only door that answers is the public one, whose copy serves no FAL or extra licence number, no contact number and, since
  /// this batch, no licence number of the specs; the read replaced the row and the numbers vanished ([Property.keepModeratorFields], the
  /// way the seal and «نفاذ» below fall back to the row's word).
  ///
  /// PQ-NIT3 (the PQ delta review's NIT-3): the numbers kept are the advert's NOW. With the public copy the page reads the moderator's own door
  /// ([PropertyPage.moderatorRow]), and keeps ITS numbers: the row the page was opened with may hold one the seller has since changed (a
  /// takedown, an edit, a second approval, all while the page was open). Where that door answers nothing (an older server, the step-up
  /// lapsed, no connection) the row's, as before. Where the public door answers nothing (taken down, waiting again) and the moderator's does,
  /// the page draws the moderator's row: what the advert is now, not what it was. Two reads never overlap: the mixin runs one at a time
  /// ([ReadsAgainWhenShown]), so no older answer lands over a newer one.
  @override
  Future<void> readAgain() async {
    final PropertiesCubit cubit = context.read<PropertiesCubit>();
    final Property row = widget.property;
    final bool keeps = _moderating && !row.isCard;
    final List<Property?> got = await Future.wait(<Future<Property?>>[
      _readWhole(cubit),
      if (keeps) _moderatorRead(row.id),
    ]);
    if (!mounted) return;
    final Property? fresh = keeps ? got[1] : null;
    final Property? whole = got[0] ?? fresh;
    if (whole == null) {
      if (_heardGone(cubit)) setState(() => _gone = true);
      return;
    }
    if (keeps && !identical(whole, fresh) && !identical(row, whole)) whole.keepModeratorFields(fresh ?? row);
    setState(() {
      _whole = whole;
      _gone = false;
    });
  }

  /// Whether the read that just answered nothing was the server's «no such advert» for an advert this page draws as live. A failed read
  /// keeps what is drawn, as it always did: no connection is not a closed advert.
  bool _heardGone(PropertiesCubit cubit) => property.isLive && cubit.heardGone(widget.property.id);

  /// The server said this advert is no longer there for this viewer ([kPropertyGoneLine]); a later read that finds it again clears it.
  bool _gone = false;

  /// The moderator's own door for this advert; null where it answers nothing (none, an older server, a refusal, no connection).
  Future<Property?> _moderatorRead(String id) async {
    try {
      final Future<Property?> Function(String id)? given = widget.moderatorRow;
      return given == null ? null : await given(id);
    } catch (_) {
      return null;
    }
  }

  /// The advert whole: the reader's own first when it can be the viewer's — an advert handed in whole (a notice's), or a row
  /// the page knows is theirs ([_own]: «عقاراتي»'s card, which carries no description, no specs, no district,
  /// one photograph) — then the public read. A board's card that is not the viewer's goes straight to the public read, as it
  /// always did: no second request for a stranger's advert. Null when neither answers (gone, hidden, failed): the page keeps
  /// what it draws.
  Future<Property?> _readWhole(PropertiesCubit cubit) async {
    final String id = widget.property.id;
    final bool mineFirst = isApiId(id) && (!widget.property.isCard || _own);
    return (mineFirst ? await cubit.mineDetail(id) : null) ?? await cubit.loadById(id);
  }

  late final PublicProfileStore _profiles = widget.profiles ?? PublicProfileApi.fromEnvironment();

  /// The publisher as their public profile shows them, read once through this ad, after the page is up (never on the way
  /// to its first frame). Their picture goes on the «المعلن» row (until then the advert's own copy, when the advert whole
  /// carries one: [Property.ownerImageUrl]), and the profile page opens with it already read. Null while it is read and
  /// when it cannot be: the row then keeps the advert's copy, else its plain icon, and the tap reads the profile itself.
  PublicProfile? _publisherProfile;

  /// The publisher's platform badge: the profile's word when it answered (a live advert: the account as it stands now), else the moderators'
  /// queue's flag on the row they opened (an advert still waiting for review is not asked of the profile door, which answers a live advert only):
  /// every viewer sees every badge, the review queue too (the owner, 21 Nov 2026; pathwalk item 50). The row is a copy read earlier, so it speaks
  /// only for a profile that did not answer: «not verified» from the profile beats a stale «verified» on the row (REVIEW N1).
  /// [Property.publisherVerified] is false on every row that is not a queue's.
  bool get _publisherVerified => _publisherProfile?.verified ?? (widget.property.publisherVerified || property.publisherVerified);

  /// The publisher's «نفاذ», read the same two ways (S-C3b: the page named the mark only from the profile door, so a moderator reviewing a
  /// waiting advert never saw it on the page, only «✓ نفاذ» in the queue's checklist).
  bool get _publisherNafath => _publisherProfile?.nafathVerified ?? (widget.property.nafathVerified || property.nafathVerified);

  /// The advert as drawn: the one handed in, until the advert read whole
  /// replaces a board's card ([Property.isCard]).
  Property get property => _whole ?? widget.property;
  Property? _whole;

  int _photo = 0;
  List<Property>? _similar;

  /// True while [_message] is opening the thread.
  bool _openingChat = false;

  /// The server's word that this property is the viewer's, where the row cannot say ([_isMine]).
  bool _mineOnServer = false;

  /// True from a board's card's first frame until the advert's own read answers, whatever it answers. The card names no
  /// publisher, so meanwhile the «المعلن» row holds a placeholder: it read «أحد المستخدمين» for that moment and then changed
  /// to the name (mokawlon-25's crop on 5558, 12 Nov 2026). An advert handed in whole has no such read.
  bool _readingWhole = false;

  @override
  void initState() {
    super.initState();
    // Not for a CLOSED advert: the profile door answers a live advert only (profile_subject), so the read could only be refused. The
    // «المعلن» row then names the publisher from the advert itself, with no stars and no tap (25 Nov 2026).
    if (widget.property.id.isNotEmpty && widget.property.dealStatus != PropertyDealStatus.closed) {
      WidgetsBinding.instance.addPostFrameCallback((_) async {
        final PublicProfile? who = await _profiles.load(ProfileDoor.property, widget.property.id).catchError((Object _) => null);
        if (mounted && who != null) setState(() => _publisherProfile = who);
      });
    }
    final PropertiesCubit cubit = context.read<PropertiesCubit>();
    // One opening, counted by G11 (VIEW-COUNTS, the owner, 6 Nov 2026) — once per device, signed in,
    // the owner's own never; see the cubit.
    cubit.registerPropertyView(property);
    // A board's card is not the advert: one read, the advert whole (G3), where
    // the page drew the card's one photograph, no contact number, no
    // advertiser and no disputes (rev22, O-2). A card that no longer resolves
    // keeps drawing the card: the page never goes blank.
    if (widget.property.isCard) {
      _readingWhole = true;
      _readWhole(cubit).then((Property? whole) {
        if (!mounted) return;
        setState(() {
          _readingWhole = false;
          if (whole != null) _whole = whole;
          if (whole == null && _heardGone(cubit)) _gone = true;
        });
      });
    }
    cubit.loadSimilar(property).then((List<Property> similar) {
      if (mounted) setState(() => _similar = similar);
    });
    // No «مراسلة», call or WhatsApp on your own advert (the owner, 2 Nov 2026). The row names
    // no author, so the viewer's own door is asked once; only its 200 takes the bar away.
    if (!_isMine) {
      // Nobody signed in has no advert of his own to wait for.
      if (cubit.phone.isNotEmpty) startOwnHold();
      cubit.ownsOnServer(property.id).then((bool mine) {
        if (!mounted) return;
        setState(() {
          releaseOwnHold();
          if (mine) _mineOnServer = true;
        });
      });
    }
  }

  bool get _isMine {
    final PropertiesCubit cubit = context.read<PropertiesCubit>();
    // The row handed in counts as well as what is drawn: an advert read whole by the public door names no owner, and the page
    // must not stop being its owner's because a second read answered from there.
    return cubit.phone.isNotEmpty && (cubit.phone == property.ownerPhone || cubit.phone == widget.property.ownerPhone);
  }

  /// The viewer's own advert, by the row or by the server's word ([_mineOnServer]): the page offers them what a buyer is
  /// offered, less what makes no sense on one's own ad — the heart, «إخفاء المحتوى», «مراسلة», the report menu.
  bool get _own => _isMine || _mineOnServer;

  /// A CLOSED advert (taken, or closed by hand), opened by its owner or by the person who took it: the only two who can open one (the
  /// owner, 25 Nov 2026: «the owner and the buyer can still open the advertise»; the server answers anybody else the 404 of an advert
  /// that never existed). It is history: «تم البيع» / «تم التأجير» in the header, no heart, no report.
  bool get _closed => property.dealStatus == PropertyDealStatus.closed;

  /// The signed-in account, which names the viewer on their own advert's «المعلن» row; null with nobody signed in, and in
  /// a tree that holds no [UsersCubit].
  UserModel? get _me {
    try {
      return context.read<UsersCubit>().currentUserModel;
    } on ProviderNotFoundException {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(
        context,
        property.typeLabel,
        actions: <Widget>[
          // Not on your own advert: nobody saves their own listing to a shortlist (the owner, 23 Nov 2026, pathwalk item 19).
          // Nor on a closed one: nobody shortlists an advert that is no longer offered.
          if (!ownHeld && !_own && !_closed) SavePropertyButton(property: property),
          // Not on a closed advert: the link it shares answers everybody else the 404 of an advert that never existed (pwJ review N4).
          if (!_closed)
            IconButton(
              tooltip: 'مشاركة',
              icon: Icon(Icons.share_outlined,
                  size: 20.r, color: AppTheme.textPrimary),
              onPressed: _share,
            ),
          // G3: a listed moderator takes a live property down from here (the review door's rejection). Never on his OWN
          // advert, where the red «إخفاء المحتوى» hid his own ad from himself (the owner, 23 Nov 2026, item 19; the walk's
          // owner was also a listed moderator). The owner's own switch for pausing an ad is «عقاراتي»'s.
          if (!ownHeld && !_own)
            ModeratorTakedownButton(
              live: propertyIsLive(property),
              hide: (String note) => PropertyQueueApi.fromEnvironment().decide(property.id, approve: false, seen: property.status.name, note: note),
            ),
          // By the property's id (REPORT-BY-CONTENT): the row names no author, and the server finds whom. None on
          // your own, by the row or by the server's word ([_mineOnServer]).
          if (!ownHeld && !_own && !_closed)
            ModerationMenu(
              authorPhone: property.ownerPhone,
              authorName: property.ownerName,
              kind: ReportedContentKind.property,
              contentId: property.id,
              contentSummary: property.title,
              content: contentRefOf(ContentRefKind.property, property.id),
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
          if (_own) const OwnContentBanner.advert(),
          if (property.hasImages) _gallery(),
          Padding(
            padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                _headline(),
                // To its owner, opened from «عقاراتي»: who took it, the chat, the rating it earned (0424), on a line that starts at the
                // title, so nothing stands between them. Read from the row handed in, never from the advert read whole: only the
                // owner's list serves the two fields.
                if (_own && showsDealOutcome(widget.property))
                  DealOutcome(property: widget.property, margin: EdgeInsets.only(bottom: 12.h))
                else
                  SizedBox(height: 10.h),
                _priceRow(),
                SizedBox(height: 10.h),
                _locationRow(),
                _mapPreview(),
                SizedBox(height: 16.h),
                _disclosureStrip(),
                if (property.hasDisputes) ...<Widget>[
                  SizedBox(height: 12.h),
                  _disputesNote(),
                ],
                if (_facts().isNotEmpty) ...<Widget>[
                  SizedBox(height: 18.h),
                  _sectionTitle('المواصفات'),
                  SizedBox(height: 8.h),
                  _specsGrid(),
                ],
                if (property.description.trim().isNotEmpty) ...<Widget>[
                  SizedBox(height: 18.h),
                  _sectionTitle('الوصف'),
                  SizedBox(height: 8.h),
                  Text(
                    property.description,
                    textAlign: TextAlign.start,
                    style: TextStyle(
                      fontSize: 13.r,
                      height: 1.7,
                      color: AppTheme.textPrimary,
                    ),
                  ),
                ],
                SizedBox(height: 16.h),
                _footerLine(),
              ],
            ),
          ),
          if (_similar != null && _similar!.isNotEmpty) ...<Widget>[
            SizedBox(height: 18.h),
            Padding(
              padding: EdgeInsets.symmetric(horizontal: 16.w),
              child: _sectionTitle('عقارات مشابهة'),
            ),
            SizedBox(height: 10.h),
            SizedBox(
              height: propertyCardHeight(context),
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                padding: EdgeInsets.symmetric(horizontal: 16.w),
                itemCount: _similar!.length,
                separatorBuilder: (BuildContext ctx, int idx) =>
                    SizedBox(width: 12.w),
                itemBuilder: (BuildContext ctx, int idx) => PropertyCard(
                  property: _similar![idx],
                  width: 250.w,
                  onTap: () => _openSimilar(_similar![idx]),
                ),
              ),
            ),
          ],
        ],
      ),
      bottomNavigationBar: widget.reviewBar ?? (_own ? null : _contactBar()),
    );
  }

  void _openSimilar(Property similar) {
    final PropertiesCubit cubit = context.read<PropertiesCubit>();
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => BlocProvider<PropertiesCubit>.value(
          value: cubit,
          child: PropertyPage(property: similar),
        ),
      ),
    );
  }

  // ----------------------------------------------------------------- gallery

  Widget _gallery() {
    return SizedBox(
      height: 240.h,
      child: Stack(
        children: <Widget>[
          PageView.builder(
            itemCount: property.images.length,
            onPageChanged: (int page) => setState(() => _photo = page),
            itemBuilder: (BuildContext ctx, int idx) => RemoteImage(
              url: property.images[idx],
              width: double.infinity,
              height: 240.h,
              fallbackIcon: Icons.home_work_outlined,
            ),
          ),
          if (property.images.length > 1)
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
                  '${_photo + 1} / ${property.images.length}',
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

  /// An offer whose ad licence is live AND was checked at REGA: «إعلان موثّق», REGA's mark beside «للبيع»/«للإيجار» and REGA's
  /// mark beside the number all stand on it, for every viewer, a moderator and the review queue's page included (the owner,
  /// 21 Nov 2026: «why the verification badge beside the title in the other user not the publisher is not displayed», read on a
  /// moderator's phone, then «every one who sees the listing should see the badges»). A moderator reads the number and its
  /// expiry as well ([_licenceNumbers]). The CHECK is the server's word ([Property.adLicenceChecked]; the owner, 25 Nov 2026:
  /// «ad should be verified to display it is verified»): a typed number nobody checked is shown as a number, never as «موثّق»
  /// (it read «إعلان موثّق» beside the moderator's «✗ ترخيص الإعلان لدى الهيئة», pathwalk F31).
  bool get _adLicenceLive =>
      property.offerGroup != PropertyOfferGroup.wanted &&
      property.adLicenseNumber.trim().isNotEmpty &&
      !property.isLicenceExpired &&
      property.adLicenceChecked;

  Widget _headline() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Wrap(
          spacing: 6.w,
          runSpacing: 6.h,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: <Widget>[
            PropertyOfferChip(offerType: property.offerType),
            // REGA's mark and «موثّق من الهيئة العامة للعقار» beside «للبيع»/«للإيجار», on the same rule as «إعلان موثّق»:
            // an offer whose ad licence is live, to anyone but a moderator (the owner, 19 Nov 2026: «the verification icon
            // should be also beside the for sale or rent below the image … to the left of the icon verified by REGA»).
            if (_adLicenceLive)
              OfficialBadge(OfficialMark.rega,
                  key: const ValueKey<String>('propertyOfferRega'), size: 20.r, text: kVerifiedByRega),
            if (_isMine)
              PropertyStatusPill(property: property)
            else if (_closed)
              ClosedAdPill(key: const ValueKey<String>('propertyClosedPill'), property: property),
            if (property.dealStatus == PropertyDealStatus.reserved && !_isMine)
              Container(
                padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
                decoration: BoxDecoration(
                  color: const Color(0xFFB8860B).withValues(alpha: .12),
                  borderRadius: BorderRadius.circular(20.r),
                ),
                child: Text(
                  'محجوز',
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
          property.title,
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
    // A WRAP, not a row: the price, what it is by, «قابل للتفاوض» and the price by the metre are four things of one line at the
    // default text size and may not be at a large one — a row overflowed by 34 px at 360 wide × 1.6 and by 129 px at 300 × 2.0
    // with a price of 45,000,000 (the review of 23 Nov 2026). Each goes to the next line whole instead.
    return Wrap(
      spacing: 6.w,
      runSpacing: 4.h,
      crossAxisAlignment: WrapCrossAlignment.end,
      children: <Widget>[
        // A «مطلوب» ad's amount is what the seeker can spend, not an asking price: said, as the form asked it («الميزانية»).
        if (property.offerGroup == PropertyOfferGroup.wanted && !property.priceOnRequest)
          Padding(
            padding: EdgeInsets.only(bottom: 3.h),
            child: Text('الميزانية', key: const ValueKey<String>('propertyBudget'),
                style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
          ),
        Text(
          propertyPriceLabel(property),
          style: TextStyle(
            fontSize: 20.r,
            fontWeight: FontWeight.bold,
            color: AppTheme.accent,
          ),
        ),
        if (!property.priceOnRequest)
          Padding(
            padding: EdgeInsets.only(bottom: 3.h),
            child: Text(
              property.offerType.priceUnitLabel,
              style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary),
            ),
          ),
        // Nor «قابل للتفاوض» on a closed advert: nothing is negotiated on what is sold (pwJ review N4).
        if (property.priceNegotiable && !_closed)
          Container(
            margin: EdgeInsetsDirectional.only(start: 2.w),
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
        if (pricePerMeterWords(property) case final String perMeter)
          Padding(
            padding: EdgeInsets.only(bottom: 3.h),
            child: Text(
              perMeter,
              key: const ValueKey<String>('propertyPricePerMeter'),
              style: TextStyle(fontSize: 11.r, color: AppTheme.textSecondary),
            ),
          ),
      ],
    );
  }

  /// The pin, shown: a picture of it that opens the map, read-only, in Arabic ([SavedLocationMap]). It drew nothing for
  /// a viewer until 23 Nov 2026 because the API's detail did not carry the pin (pathwalk F28); the owner's own page
  /// had it from its own read.
  ///
  /// A «مطلوب» advert draws its pin too (what the user adds is shown), but as the district it is looking in, titled
  /// «الموقع المطلوب»: not a close-up of a plot it does not have.
  Widget _mapPreview() {
    final bool wanted = property.offerGroup == PropertyOfferGroup.wanted;
    return SavedLocationMap(
      lat: property.lat,
      lng: property.lng,
      mapsUrl: propertyMapsUrl(locationUrl: property.locationUrl, lat: property.lat, lng: property.lng),
      title: wanted ? 'الموقع المطلوب' : null,
      zoom: wanted ? 13 : 16,
    );
  }

  Widget _locationRow() {
    final String mapsUrl = propertyMapsUrl(
      locationUrl: property.locationUrl,
      lat: property.lat,
      lng: property.lng,
    );
    return Row(
      children: <Widget>[
        Icon(Icons.place_outlined, size: 16.r, color: AppTheme.textSecondary),
        SizedBox(width: 4.w),
        Expanded(
          child: Text(
            <String>[
              if (property.city.trim().isNotEmpty) property.city,
              if (property.district.trim().isNotEmpty) property.district,
            ].join(' — '),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 12.5.r, color: AppTheme.textSecondary),
          ),
        ),
        if (mapsUrl.isNotEmpty)
          TextButton.icon(
            onPressed: () => openExternalUri(
              context,
              Uri.parse(mapsUrl),
              failureMessage: 'تعذر فتح الخرائط على هذا الجهاز',
            ),
            icon: Icon(Icons.map_outlined, size: 16.r),
            label: Text('افتح في الخرائط', style: TextStyle(fontSize: 11.5.r)),
          ),
      ],
    );
  }

  // -------------------------------------------------------------- disclosure

  Widget _disclosureStrip() {
    final bool wanted = property.offerGroup == PropertyOfferGroup.wanted;
    final DateTime? expiry = DateTime.tryParse(property.adLicenseExpiry);
    final String expiryLabel = expiry == null ? '' : arabicDayOf(property.adLicenseExpiry);
    // The licence badges: [kVerifiedAd] while the ad's licence is live (the board's card's rule), an extra licence's issuer, each
    // licence the specs hold. (The publisher's own marks, the platform's seal, «نفاذ» and «فال», are not chips: they stand beside the name,
    // in the «المعلن» row below.) Every viewer reads them, a moderator too, who reads the numbers as well where the advert carries them
    // ([_licenceNumbers], and the specs table): the owner, 21 Nov 2026, «every one who sees the listing should see the badges».
    final bool moderating = _moderating;
    // The owner's own rows carry the number; the public detail only the mark.
    final String? extraBadge = property.extraLicensed || property.extraLicenseNumber.trim().isNotEmpty
        ? property.offerType.extraLicenceBadge ?? kLicensed
        : null;
    final List<Widget> badges = <Widget>[
      if (_adLicenceLive)
        const AppChip(key: ValueKey<String>('propertyVerifiedAd'), label: kVerifiedAd, icon: Icons.verified),
      if (extraBadge != null)
        AppChip(
          key: const ValueKey<String>('propertyExtraLicensed'),
          label: extraBadge,
          icon: Icons.workspace_premium_outlined,
        ),
      for (final MapEntry<String, String> licence in _specLicenceBadges(shown: extraBadge))
        AppChip(
          key: ValueKey<String>('propertySpecLicence-${licence.key}'),
          label: licence.value,
          icon: Icons.workspace_premium_outlined,
        ),
    ];
    // The viewer, on their own advert only: the «المعلن» row below names them from their account.
    final bool mine = _own;
    final UserModel? me = mine ? _me : null;
    // The advert's own copy of its publisher's picture (S-C3, the detail's advertiserImageUrl): drawn as soon as the advert
    // whole is in hand, before the profile's read below lands; a board's card carries none.
    final String bodyPicture = property.ownerImageUrl.trim();
    final String myName = me?.name.trim() ?? '';
    // No name yet, and the advert's own read still to answer: a placeholder, not «أحد المستخدمين» (that is the answer of a
    // read that came back with no name, or of an advert handed in without one).
    final bool nameAwaited = myName.isEmpty && property.ownerName.trim().isEmpty && _readingWhole;
    final String publisher = myName.isNotEmpty
        ? myName
        : property.ownerName.trim().isEmpty
            ? 'أحد المستخدمين'
            : property.ownerName;
    return Container(
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: AppTheme.card,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          // The publisher, with their picture, opens their profile, reached through this ad (S-C1, the door `by-property`); a
          // contractor's is their contractor page (owner, 12 Nov 2026: «the property details page should have the avatar of
          // the user who published it, tappable»). A moderator's review opens this same page, but the door resolves LIVE ads only
          // (profile_subject, 0427): an ad still waiting for review answers 404, so there the row keeps its icon and the tap says
          // the profile is not available, until the moderators' own door (gen4's S-C3b) lands.
          //
          // THE VIEWER'S OWN ADVERT names the viewer, with their picture, from their account ([_me]): the owner's own reads
          // carry no name for its owner, and the door answers only while the advert is live, so a closed or waiting ad of
          // theirs read «أحد المستخدمين» with no picture (phone's crop, 12 Nov 2026). Its tap waits for the door: a profile
          // the door could not open is not offered.
          InkWell(
            key: const ValueKey<String>('propertyPublisherProfile'),
            onTap: property.id.isEmpty || _closed || (mine && _publisherProfile == null)
                ? null
                : () => Navigator.of(context).push(MaterialPageRoute<void>(
                    builder: (_) => PublicProfilePage(door: ProfileDoor.property, thing: property.id, initial: _publisherProfile, store: _profiles))),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                _disclosureRow(
                  Icons.person_outline,
                  'المعلن',
                  '$publisher — ${property.advertiserRole.label}',
                  // Beside the name, the official marks, never a number, in the one order: the platform's seal first (the owner, 27 Nov 2026: it
                  // replaced the chip «حساب موثق» that stood among the licence badges), «نفاذ» (19 Nov 2026), then «فال» for a broker's advert
                  // whose account FAL is current. The first two come from the publisher's profile, or from the queue's row on the page a moderator
                  // opened for an advert still waiting ([_publisherVerified], [_publisherNafath]).
                  after: <Widget>[
                    if (_publisherVerified)
                      OfficialBadge(OfficialMark.mokawlon, key: const ValueKey<String>('propertyPublisherVerified'), size: 16.r),
                    if (_publisherNafath)
                      OfficialBadge(OfficialMark.nafath, key: const ValueKey<String>('propertyPublisherNafath'), size: 16.r),
                    if (property.falVerified)
                      OfficialBadge(OfficialMark.fal, key: const ValueKey<String>('propertyFalLicensed'), size: 16.r),
                  ],
                  awaited: nameAwaited
                      ? SkeletonBox(key: const ValueKey<String>('propertyPublisherAwaited'), width: 96.w, height: 11.r, radius: 4.r)
                      : null,
                  lead: _publisherProfile == null && me == null && bodyPicture.isEmpty
                      ? null
                      : RemoteAvatar(
                          key: const ValueKey<String>('propertyPublisherAvatar'),
                          url: _publisherProfile?.imageUrl ?? (bodyPicture.isNotEmpty ? bodyPicture : null) ?? me?.imageUrl ?? '',
                          radius: 14.r,
                          backgroundColor: AppTheme.tint,
                        ),
                ),
                // The advertiser's stars (owner, 14 Nov 2026): the detail's own copy of their profile's card, else the profile's
                // read once it lands; nothing until one of them is in hand (a board's card carries none).
                // None for a closed advert: its ratings are read through the live-only profile door, and a card of zeros would say
                // «لا تقييمات» over a publisher who has some.
                if (property.ownerRatings ?? _publisherProfile?.ratings case final RatingsSummary stars when !_closed)
                  Padding(
                    padding: EdgeInsetsDirectional.only(top: 6.h),
                    child: PublisherRatingLine(key: const ValueKey<String>('propertyPublisherStars'), summary: stars),
                  ),
              ],
            ),
          ),
          // Every licence as a badge, never its number (owner, 12 Nov 2026: «in the property details page don't display
          // the ad verification number, hide it and write verified ad»; 13 Nov, asked whether one tap away would do: «no
          // licence number but type verified», then «any licence don't show the number just show a badge as nafath
          // licensed fal licensed and so on»), except two numbers every viewer reads below: the ad licence's (18 Nov) and
          // the broker's FAL (7 Dec). A moderator, who checks the licences, reads their numbers beside the badges,
          // and the ad's expiry: on the review queue's page ([PropertyPage.reviewBar]) and wherever a listed moderator opens
          // the advert.
          if (moderating) ..._licenceNumbers(wanted: wanted, expiryLabel: expiryLabel),
          // The ad licence's number, to every viewer (REGA; the owner, 18 Nov 2026), while it is live.
          if (!moderating && !wanted && property.adLicenseNumber.trim().isNotEmpty && !property.isLicenceExpired) ...<Widget>[
            SizedBox(height: 8.h),
            // REGA's mark beside the number (the owner, 19 Nov 2026), once the advert's licence was checked there; the number itself
            // is shown on every advert (the owner, 18 Nov 2026).
            _disclosureRow(Icons.confirmation_number_outlined, 'رقم ترخيص الإعلان', property.adLicenseNumber.trim(),
                lead: property.adLicenceChecked
                    ? OfficialBadge(OfficialMark.rega,
                        key: const ValueKey<String>('propertyAdLicenceRega'), size: 18.r, labelled: false)
                    : null),
          ],
          // The broker's FAL number, to every viewer (the owner, 7 Dec 2026: «the broker licence number should be displayed»;
          // Brokerage Law م١٠/٧: a broker names their licence in any advert). The public detail sends it for a broker's or an agent's
          // advert only, never a «مطلوب» one's (core's propertyById), and the page asks the same of the copy it holds: the owner's own
          // copy carries the row's number whatever the role. The «فال» badge beside the publisher's name stays the mark that it was checked.
          if (!moderating && !wanted && property.advertiserRole != AdvertiserRole.owner &&
              property.falLicenseNumber.trim().isNotEmpty) ...<Widget>[
            SizedBox(height: 8.h),
            KeyedSubtree(
              key: const ValueKey<String>('propertyFalNumber'),
              child: _disclosureRow(Icons.badge_outlined, kFalNumberLabel, property.falLicenseNumber.trim()),
            ),
          ],
          // The advertiser's disclosure of disputes and rights, said whichever way it went (Art. 5; pathwalk F28, item 20: the
          // page drew it only when there was one, so an advert that declared none said nothing). Not from a board's card,
          // which carries no such field and would be claiming «لا يوجد» for it; not for a «مطلوب» ad, which has no property.
          if (!wanted && !property.isCard && !property.hasDisputes) ...<Widget>[
            SizedBox(height: 8.h),
            _disclosureRow(Icons.gavel_outlined, 'نزاع أو حقوق على العقار', 'لا يوجد — بإفصاح المعلن'),
          ],
          if (badges.isNotEmpty) ...<Widget>[
            SizedBox(height: 8.h),
            Wrap(spacing: 6.w, runSpacing: 6.h, children: badges),
          ],
          SizedBox(height: 8.h),
          Text(
            advertResponsibilityNote(approved: property.status == PropertyStatus.approved),
            style: TextStyle(fontSize: 10.r, height: 1.5, color: AppTheme.textFaint),
          ),
        ],
      ),
    );
  }

  /// Whether the licences' numbers are drawn, beside the badges every viewer reads: to a moderator, who checks them, on
  /// the review queue's page ([PropertyPage.reviewBar]) and wherever a listed moderator opens the advert.
  bool get _moderating => widget.reviewBar != null || Moderators.drawsTab();

  /// The badges for the licences this advert's specs hold ([kLicenceSpecBadges]), every viewer's, keyed by
  /// the question, in the catalogue's order, and none that repeats the extra licence's, [shown]. No type asks two
  /// licence questions, so no two of these repeat each other. A licence is held when the answer is a number (the owner's own copy, the
  /// moderators' row) OR when the public detail names the question in [Property.specLicences]: that door takes the number out of
  /// the specs for every reader, so the answer is gone and the name is all the page has (pwR5-PQ).
  List<MapEntry<String, String>> _specLicenceBadges({required String? shown}) {
    final PropertyTypeSpec? spec = property.typeSpec;
    if (spec == null) return const <MapEntry<String, String>>[];
    return <MapEntry<String, String>>[
      for (final SpecField field in askedFields(spec, property.offerType, property.specs))
        if (kLicenceSpecBadges[field.key] case final String badge
            when badge != shown &&
                (property.specLicences.contains(field.key) || licenceNumberGiven(property.specs[field.key])))
          MapEntry<String, String>(field.key, badge),
    ];
  }

  /// The licences' numbers, for a moderator, who checks them: the ad's with its expiry, a broker's FAL, an extra one.
  List<Widget> _licenceNumbers({required bool wanted, required String expiryLabel}) => <Widget>[
        if (!wanted && property.adLicenseNumber.trim().isNotEmpty) ...<Widget>[
          SizedBox(height: 8.h),
          // REGA's mark beside a live licence's number, as every viewer's row has it.
          _disclosureRow(Icons.confirmation_number_outlined, 'رقم ترخيص الإعلان', property.adLicenseNumber,
              lead: _adLicenceLive
                  ? OfficialBadge(OfficialMark.rega, key: const ValueKey<String>('propertyAdLicenceRega'), size: 18.r, labelled: false)
                  : null),
          if (expiryLabel.isNotEmpty) ...<Widget>[
            SizedBox(height: 8.h),
            _disclosureRow(Icons.event_outlined, 'ينتهي في', expiryLabel),
          ],
        ],
        if (property.falLicenseNumber.trim().isNotEmpty) ...<Widget>[
          SizedBox(height: 8.h),
          _disclosureRow(Icons.badge_outlined, kFalNumberLabel, property.falLicenseNumber),
        ],
        if (property.extraLicenseNumber.trim().isNotEmpty) ...<Widget>[
          SizedBox(height: 8.h),
          _disclosureRow(Icons.workspace_premium_outlined, property.offerType.extraLicenceLabel ?? 'ترخيص إضافي',
              property.extraLicenseNumber),
        ],
      ];

  /// [awaited], when given, stands in for [value] while it is read.
  Widget _disclosureRow(IconData icon, String label, String value,
      {Widget? lead, Widget? awaited, List<Widget> after = const <Widget>[]}) {
    // The label may take at most half the line, so at a large text size it wraps instead of pushing the row past the edge.
    return LayoutBuilder(builder: (BuildContext context, BoxConstraints box) => Row(
      crossAxisAlignment: lead == null && awaited == null ? CrossAxisAlignment.start : CrossAxisAlignment.center,
      children: <Widget>[
        lead ?? Icon(icon, size: 15.r, color: AppTheme.accent),
        SizedBox(width: 6.w),
        ConstrainedBox(
          constraints: BoxConstraints(maxWidth: box.maxWidth / 2),
          child: Text(
            '$label: ',
            style: TextStyle(
              fontSize: 11.5.r,
              fontWeight: FontWeight.bold,
              color: AppTheme.textSecondary,
            ),
          ),
        ),
        Expanded(
          child: awaited != null
              ? Align(alignment: AlignmentDirectional.centerStart, child: awaited)
              : after.isEmpty
                  ? Text(
                      value,
                      textAlign: TextAlign.start,
                      style: TextStyle(fontSize: 11.5.r, color: AppTheme.textPrimary),
                    )
                  : Wrap(
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 8.w,
                      runSpacing: 4.h,
                      children: <Widget>[
                        Text(value, style: TextStyle(fontSize: 11.5.r, color: AppTheme.textPrimary)),
                        ...after,
                      ],
                    ),
        ),
      ],
    ));
  }

  Widget _disputesNote() {
    return Container(
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: const Color(0xFFFDEDED),
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: const Color(0xFFF5C6C4)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Icon(Icons.gavel_outlined,
              size: 16.r, color: const Color(0xFFB3261E)),
          SizedBox(width: 8.w),
          Expanded(
            child: Text(
              property.rightsNotes.trim().isEmpty
                  ? 'أفصح المعلن عن وجود نزاع أو حقوق مرتبطة بهذا العقار.'
                  : 'نزاع أو حقوق على العقار: ${property.rightsNotes}',
              style: TextStyle(
                fontSize: 11.5.r,
                height: 1.6,
                color: const Color(0xFF7A1F1A),
              ),
            ),
          ),
        ],
      ),
    );
  }

  // ------------------------------------------------------------------- specs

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

  /// The rows of the card: the area the publisher typed, then each answered question, in the catalogue's own order
  /// ([propertyFacts], which says each in words). A licence's number is a moderator's alone ([_moderating]); a viewer reads its
  /// badge in the licence strip instead ([_specLicenceBadges]).
  List<PropertyFact> _facts() => propertyFacts(property, licenceNumbers: _moderating);

  Widget _specsGrid() {
    final List<PropertyFact> rows = _facts();
    return Container(
      key: const ValueKey<String>('propertySpecs'),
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
                key: ValueKey<String>('propertySpec-${rows[i].key}'),
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Expanded(
                    child: Text(
                      rows[i].label,
                      textAlign: TextAlign.start,
                      style: TextStyle(
                        fontSize: 12.r,
                        color: AppTheme.textSecondary,
                      ),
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

  Widget _footerLine() {
    final DateTime? published = DateTime.tryParse(property.date);
    return Row(
      children: <Widget>[
        Icon(Icons.schedule, size: 13.r, color: AppTheme.textFaint),
        SizedBox(width: 4.w),
        // Takes the free space the Spacer took, so at a large text size it ends in «…» instead of past the screen's edge.
        // Each minute while the page is shown (F-sweep F38).
        Expanded(
          child: MinuteClock(
            builder: (BuildContext _, DateTime now) => Text(
              advertAgeLine(
                approved: property.status == PropertyStatus.approved,
                pending: property.isAwaitingReview,
                ago: published == null ? null : arabicRelativeTime(published, now: now),
                fallback: 'إعلان عقاري',
              ),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
            ),
          ),
        ),
        SizedBox(width: 8.w),
        Icon(Icons.visibility_outlined,
            size: 13.r, color: AppTheme.textFaint),
        SizedBox(width: 4.w),
        Text(
          viewsWords(property.views),
          style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
        ),
      ],
    );
  }

  // ----------------------------------------------------------------- actions

  Future<void> _share() async {
    final List<String> lines = <String>['إعلان عقاري من تطبيق مقاولون:', ''];
    lines.add(property.title);
    if (property.city.trim().isNotEmpty) {
      lines.add('الموقع: ${property.city}'
          '${property.district.trim().isEmpty ? '' : ' — ${property.district}'}');
    }
    lines.add('السعر: ${propertyPriceLabel(property)}');
    // The site URL, so the person receiving this lands on the listing rather
    // than on a paragraph — a share with no link is a dead end.
    lines.add('');
    lines.add('https://mokawlon.com/properties/${property.id}');
    await openExternalUri(
      context,
      whatsAppShareUri(message: lines.join('\n')),
      failureMessage: 'تعذر فتح واتساب، تأكد من تثبيته',
    );
  }

  /// «مراسلة», the one door to the publisher (owner, 10 Nov 2026: contact is through the app only — no
  /// call and no WhatsApp between users), drawn where the chat can open a conversation with them
  /// ([_publisher]). The advert's number is never shown or dialled; it only names the party where
  /// the row carries no account.
  Widget _contactBar() {
    if (_gone) return _goneBar();
    final String phone = property.callablePhone;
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

  /// The bar's place once the advert is gone for this viewer: the line, no button (a tap could only be refused).
  Widget _goneBar() => Container(
        key: const ValueKey<String>('propertyGoneBar'),
        padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 14.h),
        decoration: BoxDecoration(
          color: AppTheme.card,
          border: Border(top: BorderSide(color: AppTheme.border)),
        ),
        child: SafeArea(
          top: false,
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
      );

  /// Opens the in-app conversation with whoever published this property.
  ///
  /// See the note on `_contactBar` in `each_worker_page.dart`: a listing whose
  /// only two actions leave for the phone app or WhatsApp is what App Review
  /// called "only offer services via phone and WhatsApp", and on the iPad they
  /// reviewed on neither of them did anything at all.
  Future<void> _message(String phone) async {
    if (isGuestUser) {
      showAlertToast('الرجاء تسجيل الدخول لمراسلة المعلن', context);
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
        projectSummary: property.title,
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
              otherName: property.ownerName,
            ),
          ),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      // The advert by which the room is opened is no longer there for this viewer (closed with someone else, withdrawn, taken
      // down): the server's 404. Said as what it is, and the bar stops offering the tap.
      if (error is ApiException && error.status == 404 && property.isLive) {
        setState(() => _gone = true);
        showAlertToast(kPropertyGoneLine, context);
        return;
      }
      showAlertToast(ChatCubit.openFailure(error), context);
    } finally {
      if (mounted) setState(() => _openingChat = false);
    }
  }

  /// Who «مراسلة» opens a conversation with: the publisher, by this property,
  /// whose publisher the server finds (J2 by advert, owner 27 Oct 2026). The
  /// API names neither the publisher's account nor their login phone on the
  /// page (D1: no handle to group one advertiser's adverts by). The phone the
  /// party still carries — the account phone, else the contact number — is
  /// how Firestore addressed them.
  ///
  /// By this property only while it is live: J2 by advert answers an advert
  /// nobody else can see with 404, so one awaiting review, opened from the
  /// moderators' queue, names none and draws no «مراسلة» there, where it said
  /// «العنصر غير موجود» (rev22, Q-N3).
  ChatParty _publisher(String phone) => ChatParty(
        name: property.ownerName,
        phone: property.ownerPhone.trim().isEmpty ? phone : property.ownerPhone.trim(),
        // A CLOSED advert's «مراسلة» is the taker's alone (the server's word, `takenByYou`): it opens THEIR chat with the publisher, never a
        // new one (the owner, 25 Nov 2026: «it should just open the chat»). Nobody else is offered it on a closed advert.
        propertyId: property.isLive || property.takenByYou ? property.id : '',
      );
}
