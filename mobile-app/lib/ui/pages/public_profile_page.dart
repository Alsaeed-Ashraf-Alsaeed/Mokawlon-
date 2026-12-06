// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PERSON'S PUBLIC PROFILE (S-C1; owner, 12 Nov 2026: «I want that the same rating to appear to the users main profile so other
// users can see it»). Anybody, contractor or not, reached through a thing (a rating's rater, and later an ad's publisher or a chat's
// other party): the name, the picture, the kind, the city, since when, the two verifications, and THE SAME rating card as the
// account's own, which opens every rating of the three kinds, read only, with the person's own answers under them. No contact of any
// kind: the server sends none, and the page has nowhere to draw one.
//
// Under the card (S-C2; owner item 14, 10 Nov: a FULL profile when an avatar is pressed), what the person publishes, in three tabs:
// their live property ads, their goods listings and their projects, each drawn with the very card its board draws and opened the
// way the board opens it. A tab is read the first time it is shown (one page of 15, newest first) and kept while another is shown;
// «عرض المزيد» reads the next page. The tab shown first is the kind of thing the profile was reached through.
//
// Shown again (a page above it closed, or a push heard while it is on screen; owner, 12 Nov 2026: «update any page you navigate
// to it»), the page reads the person again, quietly: what it shows stays until the answer lands, and a failure keeps it. The
// tab shown reads its rows again as far as they were walked; the tabs already read but not shown read again when chosen next.
// The rating card reads again on its own only where it reads at all (the contractor page); here the page hands it the person.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show SliverConstraints;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/api/public_profile_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart' show UserModel;
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/ratings_summary_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/listing_page.dart';
import 'package:real_state/ui/pages/ratings_page.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/marketplace/listing_card.dart';
import 'package:real_state/ui/widgets/project_card.dart';
import 'package:real_state/ui/widgets/properties/property_card.dart';
import 'package:real_state/ui/widgets/properties/property_strip.dart';
import 'package:real_state/ui/widgets/quotes/step_comment.dart' show isolatedPersonName;
import 'package:real_state/ui/widgets/badges/official_badge.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';

const String kPublicProfileTitle = 'الملف الشخصي';
const String kPublicProfileGone = 'هذا الملف غير متاح';
const String kPublicProfileFailed = 'تعذر تحميل الملف';
const String kPublicProfileRetry = 'إعادة المحاولة';
const String kPublicContractor = 'مقاول';

/// The account kind as the signup and the account's own profile name it (signup_wall_page.dart, profile_shell.dart); this
/// page alone said «عميل» (phone's crop, 12 Nov 2026).
const String kPublicCustomer = 'صاحب مشروع أو عقار';
const String kPublicNafath = 'موثق عبر النفاذ الوطني';
const String kPublicRatingsOpen = 'عرض كل التقييمات';

/// The three tabs of what the person publishes, and what each says when there is nothing in it.
const Map<ProfileList, String> kPublicListTabs = <ProfileList, String>{
  ProfileList.properties: 'العقارات',
  ProfileList.listings: 'إعلانات السوق',
  ProfileList.projects: 'المشاريع',
};
const Map<ProfileList, String> kPublicListEmpty = <ProfileList, String>{
  ProfileList.properties: 'لا توجد عقارات معروضة',
  ProfileList.listings: 'لا توجد إعلانات في السوق',
  ProfileList.projects: 'لا توجد مشاريع منشورة',
};
const String kPublicListFailed = 'تعذر التحميل';
const String kPublicListMore = 'عرض المزيد';

/// The server's page of a person's list (PROFILE_ITEMS_PAGE_SIZE in backend/core/src/profiles.ts: 15 a page, newest first).
const int kPublicListPageSize = 15;

/// A tab walked further than this is left as it is when shown again: reading it from the top costs a read per page walked.
const int kPublicListAgainMaxRows = 90;

/// The tab shown first: the kind of thing the profile was reached through (a listing's seller opens on the listings, a project's
/// customer on the projects), and the property ads otherwise, the app's lead product.
ProfileList firstProfileList(ProfileDoor door) => switch (door) {
      ProfileDoor.listing => ProfileList.listings,
      ProfileDoor.request => ProfileList.projects,
      _ => ProfileList.properties,
    };

/// The person's ratings page: the account's own page, read only, under the person's name.
void openPublicRatings(BuildContext context, PublicProfileStore store, ProfileDoor door, String thing,
    {required String name, RatingsSummary? seed, String imageUrl = ''}) {
  Navigator.of(context).push(MaterialPageRoute<void>(
    builder: (_) => publicRatingsPage(store, door, thing, name: name, seed: seed, imageUrl: imageUrl),
  ));
}

/// The person's ratings page as [openPublicRatings] shows it; with [focusId], on that rating (the notice of a reply to a rating the
/// reader gave opens it so, 0460).
RatingsPage publicRatingsPage(PublicProfileStore store, ProfileDoor door, String thing,
        {required String name, RatingsSummary? seed, String imageUrl = '', String? focusId}) =>
    RatingsPage(
      store: store.ratings(door, thing),
      seed: seed,
      title: 'تقييمات ${isolatedPersonName(name)}',
      readOnly: true,
      replyLabel: 'رد ${isolatedPersonName(name)}',
      replierImageUrl: imageUrl,
      focusId: focusId,
    );

/// Opens [slug]'s contractor page in place of the route it is called from, and says whether it did.
///
/// The owner, 12 Nov 2026: a tap on whoever published something shows their profile, «for contractor the current profile
/// page is good but also add their listings». So a contractor reached through any door is shown THEIR CONTRACTOR PAGE
/// (portfolio, reviews, and now what they publish), not the general profile. False, and nothing pushed, when the page cannot
/// be built: no [UsersCubit] above the route (a test, a stand-alone screen) or the contractor could not be read. The caller
/// then shows the general profile, which is never wrong, only less.
typedef ContractorPageOpener = Future<bool> Function(BuildContext context, String slug);

Future<bool> openContractorPageInPlace(BuildContext context, String slug) async {
  final UsersCubit users;
  try {
    users = context.read<UsersCubit>();
  } catch (_) {
    return false;
  }
  final UserModel? worker;
  try {
    worker = await users.loadProfile(slug);
  } catch (_) {
    return false;
  }
  if (worker == null || !context.mounted) return false;
  Navigator.of(context).pushReplacement(MaterialPageRoute<void>(builder: (_) => EachWorkerPage(worker: worker!)));
  return true;
}

class PublicProfilePage extends StatefulWidget {
  const PublicProfilePage({
    super.key,
    required this.door,
    required this.thing,
    this.store,
    this.initial,
    this.openContractor = openContractorPageInPlace,
  });

  /// The profile the opener already read through the same door (the ad's publisher row reads it to draw the avatar), so the
  /// page does not ask for it twice.
  final PublicProfile? initial;

  /// Where a contractor goes instead (see [openContractorPageInPlace]); a test hands its own.
  final ContractorPageOpener openContractor;

  final ProfileDoor door;

  /// The key of the thing the profile is reached through: a rating's id, an ad's id, a thread's id, or a contractor's slug.
  final String thing;

  /// The API unless a test hands it another.
  final PublicProfileStore? store;

  @override
  State<PublicProfilePage> createState() => _PublicProfilePageState();
}

class _PublicProfilePageState extends State<PublicProfilePage> with ReadsAgainWhenShown<PublicProfilePage> {
  late final PublicProfileStore _store = widget.store ?? PublicProfileApi.fromEnvironment();
  late Future<PublicProfile?> _profile = _load(widget.initial);

  /// Whether the first read (or its retry) has answered: the person, or «not available». Before that, and after a failure
  /// (whose line has its own button), a return reads nothing.
  bool _answered = false;

  /// The answer of the last read again, drawn in place of the first read's; null until one lands.
  ({PublicProfile? profile})? _again;

  void _retry() => setState(() {
        _answered = false;
        _again = null;
        _profile = _load(null);
      });

  @override
  Future<void> readAgain() async {
    if (!_answered) return;
    final PublicProfile? fresh = await _store.load(widget.door, widget.thing);
    if (!mounted || !_answered) return;
    setState(() => _again = (profile: fresh));
  }

  /// The profile, or, for a contractor whose page can be opened, a wait that never ends: the contractor page is replacing
  /// this route, and the spinner is what shows under it while it slides in (never the general profile for a beat).
  Future<PublicProfile?> _load(PublicProfile? known) async {
    final PublicProfile? p = known ?? await _store.load(widget.door, widget.thing);
    final String slug = p?.contractorSlug?.trim() ?? '';
    if (p != null && p.isContractor && slug.isNotEmpty && mounted && await widget.openContractor(context, slug)) {
      return Completer<PublicProfile?>().future;
    }
    _answered = true;
    return p;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, kPublicProfileTitle),
      body: FutureBuilder<PublicProfile?>(
        future: _profile,
        builder: (BuildContext context, AsyncSnapshot<PublicProfile?> snap) {
          final ({PublicProfile? profile})? again = _again;
          if (again == null && snap.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator(strokeWidth: 2));
          }
          if (again == null && snap.hasError) {
            return _Line(text: kPublicProfileFailed, action: kPublicProfileRetry, onAction: _retry);
          }
          final PublicProfile? p = again == null ? snap.data : again.profile;
          if (p == null) return const _Line(text: kPublicProfileGone);
          return CustomScrollView(
            slivers: <Widget>[
              SliverPadding(
                padding: EdgeInsets.fromLTRB(16.w, 20.h, 16.w, 16.h),
                sliver: SliverList.list(children: <Widget>[
                  Center(
                    child: RemoteAvatar(
                      url: p.imageUrl ?? '',
                      radius: 44.r,
                      backgroundColor: AppTheme.tint,
                      // By role, as every other avatar of this person draws them (item 13, 22 Nov).
                      fallbackAsset: personPictureAsset(contractor: p.isContractor),
                    ),
                  ),
                  SizedBox(height: 12.h),
                  Text(
                    p.name,
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 20.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
                  ),
                  // Under the name, the marks (the owner, 19 Nov 2026): «نفاذ» for an account verified through النفاذ الوطني, «فال» for
                  // a broker whose FAL is current, and, first, the platform's own «موثّق» (the owner, 27 Nov 2026), which replaced the chip
                  // «حساب موثق» that stood below: one mark, one place.
                  if (p.verified || p.nafathVerified || p.falVerified) ...<Widget>[
                    SizedBox(height: 6.h),
                    Wrap(
                      key: const ValueKey<String>('publicProfileMarks'),
                      alignment: WrapAlignment.center,
                      spacing: 12.w,
                      runSpacing: 6.h,
                      children: <Widget>[
                        if (p.verified) const OfficialBadge(OfficialMark.mokawlon, key: ValueKey<String>('publicProfileMokawlon')),
                        if (p.nafathVerified) const OfficialBadge(OfficialMark.nafath),
                        if (p.falVerified) const OfficialBadge(OfficialMark.fal),
                      ],
                    ),
                  ],
                  SizedBox(height: 8.h),
                  Wrap(
                    alignment: WrapAlignment.center,
                    spacing: 6.w,
                    runSpacing: 6.h,
                    children: <Widget>[
                      AppChip(label: p.isContractor ? kPublicContractor : kPublicCustomer),
                    ],
                  ),
                  SizedBox(height: 10.h),
                  if (p.city != null) _Fact(icon: Icons.place_outlined, text: p.city!),
                  _Fact(icon: Icons.event_outlined, text: 'عضو منذ ${p.joinedAt}'),
                  SizedBox(height: 16.h),
                  PublicRatingsCard(door: widget.door, thing: widget.thing, name: p.name, profile: p, store: _store),
                ]),
              ),
              PublicListsSection(door: widget.door, thing: widget.thing, store: _store),
              SliverToBoxAdapter(child: SizedBox(height: 24.h)),
            ],
          );
        },
      ),
    );
  }
}

/// The person's combined rating, the same card as the account's own, and a tap opens every rating. Given the [profile] it draws at
/// once; otherwise it reads the profile through [door] itself (one small read: the contractor page has no counts of the three kinds)
/// and draws nothing for a miss, since the page around it already says who this is.
class PublicRatingsCard extends StatefulWidget {
  const PublicRatingsCard({super.key, required this.door, required this.thing, required this.name, this.profile, this.store, this.onOpen});

  final ProfileDoor door;
  final String thing;
  final String name;
  final PublicProfile? profile;
  final PublicProfileStore? store;

  /// Opens something else than the person's public ratings page, handed the card's numbers: the contractor on his own page
  /// opens his own, where he answers them. Null: the public page, read only.
  final void Function(RatingsSummary seed)? onOpen;

  @override
  State<PublicRatingsCard> createState() => _PublicRatingsCardState();
}

class _PublicRatingsCardState extends State<PublicRatingsCard> with ReadsAgainWhenShown<PublicRatingsCard> {
  late final PublicProfileStore _store = widget.store ?? PublicProfileApi.fromEnvironment();

  /// The card's own read, where no [PublicRatingsCard.profile] is handed in; null before it lands and for a miss.
  PublicProfile? _own;

  @override
  void initState() {
    super.initState();
    if (widget.profile == null) unawaited(_readOwn().catchError((Object _) {}));
  }

  /// Shown again: the card reads the person again where it reads at all, and keeps what it drew if the read fails. Handed the
  /// person, it reads nothing: the page that handed it reads them, and draws the card again with the answer.
  @override
  Future<void> readAgain() async {
    if (widget.profile == null) await _readOwn();
  }

  Future<void> _readOwn() async {
    final PublicProfile? p = await _store.load(widget.door, widget.thing);
    if (mounted) setState(() => _own = p);
  }

  @override
  Widget build(BuildContext context) {
    final PublicProfile? p = widget.profile ?? _own;
    if (p == null) return const SizedBox.shrink();
    return InkWell(
      borderRadius: BorderRadius.circular(14.r),
      onTap: () => widget.onOpen != null
          ? widget.onOpen!(p.ratings)
          : openPublicRatings(context, _store, widget.door, widget.thing, name: widget.name, seed: p.ratings, imageUrl: p.imageUrl ?? ''),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          RatingsOverallCard(rating: p.ratings.overall),
          Padding(
            padding: EdgeInsets.only(top: 6.h),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: <Widget>[
                Text(kPublicRatingsOpen, style: TextStyle(fontSize: 12.r, color: AppTheme.accent, fontWeight: FontWeight.w600)),
                Icon(Icons.chevron_left, size: 18.r, color: AppTheme.accent),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// What the person publishes, in three tabs (a sliver, under the rating card). See the file's header.
class PublicListsSection extends StatefulWidget {
  const PublicListsSection({super.key, required this.door, required this.thing, required this.store});

  final ProfileDoor door;
  final String thing;
  final PublicProfileStore store;

  @override
  State<PublicListsSection> createState() => _PublicListsSectionState();
}

/// One tab's pages so far: the items in the server's order, the cursor of the next page, and whether a read is under way or failed.
class _Tab {
  final List<Object> items = <Object>[];
  String? next;
  bool started = false;
  bool loading = false;
  bool failed = false;

  /// Read from the top again, quietly: the rows stay drawn until the answer lands.
  bool again = false;

  /// Read before, and the page was shown again while another tab was: read again when chosen next.
  bool stale = false;
}

class _PublicListsSectionState extends State<PublicListsSection> with ReadsAgainWhenShown<PublicListsSection> {
  final Map<ProfileList, _Tab> _tabs = <ProfileList, _Tab>{for (final ProfileList l in ProfileList.values) l: _Tab()};
  late ProfileList _shown = firstProfileList(widget.door);

  /// Where the page stood (its scroll offset) when a tab was last chosen; null until one is. The room under the rows keeps
  /// the page at least that long, so a tab with fewer rows, or none read yet, cannot pull it up from under the chips.
  double? _chosenAt;

  @override
  void initState() {
    super.initState();
    _load(_shown);
  }

  Future<ProfileItems<Object>> _read(ProfileList list, String? cursor) => switch (list) {
        ProfileList.properties => widget.store.properties(widget.door, widget.thing, cursor: cursor),
        ProfileList.listings => widget.store.listings(widget.door, widget.thing, cursor: cursor),
        ProfileList.projects => widget.store.projects(widget.door, widget.thing, cursor: cursor),
      };

  /// The tab's next page: its first when nothing was read, the one after [_Tab.next] otherwise. One read at a time per tab.
  Future<void> _load(ProfileList list) async {
    final _Tab tab = _tabs[list]!;
    if (tab.loading || tab.again) return;
    setState(() {
      tab.loading = true;
      tab.failed = false;
    });
    try {
      final ProfileItems<Object> page = await _read(list, tab.started ? tab.next : null);
      if (!mounted) return;
      setState(() {
        tab.items.addAll(page.items);
        tab.next = page.next;
        tab.started = true;
      });
    } catch (_) {
      if (mounted) setState(() => tab.failed = true);
    } finally {
      if (mounted) setState(() => tab.loading = false);
    }
  }

  void _show(ProfileList list) {
    if (list == _shown) return;
    final ScrollPosition? page = Scrollable.maybeOf(context)?.position;
    setState(() {
      _shown = list;
      _chosenAt = page != null && page.hasPixels ? page.pixels : null;
    });
    // Read the first time it is shown; kept afterwards, so going back reads nothing again, unless the page was shown again
    // since (a stale tab reads again, quietly).
    final _Tab tab = _tabs[list]!;
    if (!tab.started && !tab.loading) {
      _load(list);
    } else if (tab.stale) {
      unawaited(_readTabAgain(list).catchError((Object _) {}));
    }
  }

  /// Shown again: the tab in view reads again; the others already read are marked, and read again when chosen.
  @override
  Future<void> readAgain() async {
    for (final MapEntry<ProfileList, _Tab> e in _tabs.entries) {
      if (e.key != _shown && e.value.started) e.value.stale = true;
    }
    await _readTabAgain(_shown);
  }

  /// [list]'s rows read again from the top, as many as were walked (at least its first page), and swapped in when they land;
  /// «عرض المزيد» then goes on from the new last row. Nothing for a tab never read (its first read is its own), one reading
  /// now, or one walked past [kPublicListAgainMaxRows]. A failure throws, and the rows shown stay.
  Future<void> _readTabAgain(ProfileList list) async {
    final _Tab tab = _tabs[list]!;
    tab.stale = false;
    if (!tab.started || tab.loading || tab.again || tab.items.length > kPublicListAgainMaxRows) return;
    final int want = tab.items.length;
    final List<Object> fresh = <Object>[];
    String? next;
    tab.again = true;
    try {
      // At most the pages walked, and two more for rows that came in at the top since.
      final int rounds = want ~/ kPublicListPageSize + 2;
      for (int round = 0; round < rounds; round++) {
        final ProfileItems<Object> page = await _read(list, round == 0 ? null : next);
        fresh.addAll(page.items);
        next = page.next;
        if (next == null || fresh.length >= want) break;
      }
    } finally {
      tab.again = false;
    }
    if (!mounted) return;
    setState(() {
      tab.items
        ..clear()
        ..addAll(fresh);
      tab.next = next;
      tab.failed = false;
    });
  }

  void _openProject(BuildContext context, AskedService project) {
    final UsersCubit users = context.read<UsersCubit>();
    Navigator.of(context).push(MaterialPageRoute<void>(
      builder: (BuildContext ctx) => BlocProvider<UsersCubit>.value(value: users, child: FullAskedServcePoge(askedService: project)),
    ));
  }

  Widget _row(BuildContext context, Object item) => switch (item) {
        // Each with its status, «متاح» or «محجوز» (owner, 12 Nov 2026: «with the status of all the listings»; only live ones
        // are on this wire, as he chose: sold and closed stay the owner's own).
        Property p => PropertyListTile(property: p, onTap: () => openPropertyPage(context, p), showAvailable: true),
        Listing l => ListingListTile(listing: l, onTap: () => openListingPage(context, l), showAvailable: true),
        AskedService r => Padding(
            padding: EdgeInsets.fromLTRB(16.w, 0, 16.w, 12.h),
            child: ProjectCard(askedService: r, onTap: () => _openProject(context, r)),
          ),
        _ => const SizedBox.shrink(),
      };

  @override
  Widget build(BuildContext context) {
    final _Tab tab = _tabs[_shown]!;
    final Widget chips = Padding(
      padding: EdgeInsets.fromLTRB(16.w, 0, 16.w, 12.h),
      child: Wrap(
        spacing: 8.w,
        runSpacing: 6.h,
        children: <Widget>[
          for (final ProfileList l in ProfileList.values)
            ChoiceChip(
              label: Text(kPublicListTabs[l]!),
              selected: l == _shown,
              onSelected: (_) => _show(l),
              selectedColor: AppTheme.tint,
              labelStyle: TextStyle(
                fontSize: 13.r,
                fontWeight: l == _shown ? FontWeight.bold : FontWeight.normal,
                color: l == _shown ? AppTheme.accent : AppTheme.textSecondary,
              ),
            ),
        ],
      ),
    );
    final Widget? state = !tab.started
        ? (tab.failed
            ? _Line(text: kPublicListFailed, action: kPublicProfileRetry, onAction: () => _load(_shown))
            : const Center(child: CircularProgressIndicator(strokeWidth: 2)))
        : tab.items.isEmpty
            ? _Line(text: kPublicListEmpty[_shown]!)
            : null;
    return SliverMainAxisGroup(slivers: <Widget>[
      SliverToBoxAdapter(child: chips),
      if (state != null)
        SliverToBoxAdapter(child: Padding(padding: EdgeInsets.symmetric(vertical: 24.h), child: state))
      else ...<Widget>[
        // Built as they scroll in: a long list costs only the cards on screen.
        SliverList.builder(itemCount: tab.items.length, itemBuilder: (BuildContext ctx, int i) => _row(ctx, tab.items[i])),
        if (tab.next != null || tab.failed)
          SliverToBoxAdapter(
            child: Center(
              child: tab.loading
                  ? const CircularProgressIndicator(strokeWidth: 2)
                  : OutlinedButton(
                      onPressed: () => _load(_shown),
                      child: Text(tab.failed ? kPublicProfileRetry : kPublicListMore),
                    ),
            ),
          ),
      ],
      // Room under a tab shorter than the one it replaced, or still reading, as much as keeps the page where it stood when the
      // tab was chosen: the chips stay under the finger and the new rows, or their line, come in under them. Without it the
      // page got shorter, the scroll was pulled back, and the rows landed below the screen (taker, 13 Nov 2026, the contractor
      // page on Small_Phone). Nothing before a tab is chosen, and nothing once the rows reach that far.
      if (_chosenAt != null)
        SliverLayoutBuilder(builder: (BuildContext context, SliverConstraints c) {
          final double room = _chosenAt! + c.viewportMainAxisExtent - c.precedingScrollExtent;
          return SliverToBoxAdapter(child: SizedBox(height: room > 0 ? room : 0));
        }),
    ]);
  }
}

class _Fact extends StatelessWidget {
  const _Fact({required this.icon, required this.text});

  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: 4.h),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: <Widget>[
          Icon(icon, size: 14.r, color: AppTheme.textFaint),
          SizedBox(width: 4.w),
          Text(text, style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
        ],
      ),
    );
  }
}

class _Line extends StatelessWidget {
  const _Line({required this.text, this.action, this.onAction});

  final String text;
  final String? action;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text(text, style: TextStyle(fontSize: 14.r, color: AppTheme.textSecondary, fontWeight: FontWeight.w600)),
          if (action != null) ...<Widget>[
            SizedBox(height: 10.h),
            OutlinedButton(onPressed: onAction, child: Text(action!)),
          ],
        ],
      ),
    );
  }
}
