// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:app_links/app_links.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../data/api/app_version_gate.dart';
import '../../data/models/listing_model.dart';
import '../../data/models/company_model.dart';
import '../../data/models/property_model.dart';
import '../../ui/pages/each_worker_page.dart';
import '../../ui/pages/listing_page.dart';
import '../../ui/pages/property_page.dart';
import '../listings_cubit/listings_cubit.dart';
import '../properties_cubit/properties_cubit.dart';
import '../users_cubit/user_cubit.dart';
import 'push_service.dart';

/// One resolved link: which kind of page, and which document.
class DeepLinkTarget {
  const DeepLinkTarget(this.head, this.id);

  final String head;
  final String id;
}

/// Opens a `https://mokawlon.com/...` link inside the app.
///
/// Every link this product shares opened a browser, including the ones sent
/// from inside the app. Android and iOS now hand the three shareable kinds of
/// URL to the app instead — see the App Links intent-filter in
/// `AndroidManifest.xml` and `applinks:` in `Runner.entitlements` — and this is
/// what turns one into a screen.
///
/// ## Only what it can actually open
///
/// The claimed paths, the association files and the switch below are three
/// spellings of one list, and they must not drift: a path claimed here with no
/// screen behind it is WORSE than no deep link at all, because the link stops
/// opening the browser, opens the app, and lands on the home feed. So
/// `/requests/` and `/ideas/` are claimed by nobody — resolving those needs a
/// lookup this app does not have — and an unrecognised link is left alone
/// rather than being turned into a shrug.
///
/// ## Why the navigator comes from PushService
///
/// `MaterialApp.navigatorKey` is already owned by `PushService.instance`, and
/// its `currentContext` sits *inside* `MaterialApp`, which `main.dart` builds
/// below the `MultiBlocProvider`. So the app-wide cubits are reachable from a
/// tap that belongs to no screen of ours — the same trick the push handler
/// uses, and the reason there is one navigator key rather than two.
class DeepLinkService {
  DeepLinkService._();

  static final DeepLinkService instance = DeepLinkService._();

  /// The host the association files are served from. A link from anywhere else
  /// is not ours and is ignored.
  static const Set<String> _hosts = <String>{
    'mokawlon.com',
    'www.mokawlon.com',
  };

  /// The first path segment of every URL this app can actually open.
  ///
  /// This set, the `pathPrefix` entries in the App Links intent-filter, and the
  /// `paths` in the site's apple-app-site-association route are three spellings
  /// of one list. They must not drift: a path claimed by the platform but
  /// missing here stops opening the browser, opens the app, and lands on the
  /// home feed — worse than never having deep-linked it at all.
  static const Set<String> routableHeads = <String>{
    'properties',
    'marketplace',
    'contractor',
  };

  /// Whether this URL belongs to Mokawlon.
  ///
  /// An exact host match, never a suffix one: `mokawlon.com.evil.example` ends
  /// in our domain and is not ours, and treating it as ours would let somebody
  /// else's page drive navigation inside this app.
  static bool isOurs(Uri uri) => _hosts.contains(uri.host.toLowerCase());

  /// The target a URL names, or null when this app cannot open it.
  ///
  /// Pure, and separate from [handle] on purpose: this is the decision worth
  /// testing, and testing it should not need a platform channel or a navigator.
  static DeepLinkTarget? parse(Uri uri) {
    if (!isOurs(uri)) return null;
    final List<String> parts =
        uri.pathSegments.where((String s) => s.isNotEmpty).toList();
    if (parts.length < 2) return null;
    final String head = parts[0];
    if (!routableHeads.contains(head)) return null;
    // As `pathSegments` gives it: already decoded once. Decoding it again threw
    // «Illegal percent encoding in URI» on every Arabic slug — the site's
    // contractor and marketplace addresses — before anything opened (rev22,
    // API-ONLY A-3), and would have turned a `%25` in an address into a second
    // decode.
    final String id = parts[1].trim();
    if (id.isEmpty) return null;
    return DeepLinkTarget(head, id);
  }

  StreamSubscription<Uri>? _sub;
  bool _started = false;

  /// Begins listening. Safe to call more than once.
  ///
  /// Handles the cold start too: a link that launched the app arrives through
  /// `getInitialLink` rather than the stream, and missing it is the difference
  /// between "the app opened on my property" and "the app opened".
  Future<void> start() async {
    if (_started) return;
    _started = true;
    try {
      final AppLinks links = AppLinks();
      _sub = links.uriLinkStream.listen(
        handle,
        onError: (Object e) => debugPrint('deep link stream error: $e'),
      );
      final Uri? initial = await links.getInitialLink();
      if (initial != null) unawaited(handle(initial));
    } catch (e) {
      // A link that cannot be read is not a reason to fail startup: the app
      // opens on the home feed, which is exactly where it opened before.
      debugPrint('deep links unavailable: $e');
    }
  }

  Future<void> dispose() async {
    await _sub?.cancel();
    _sub = null;
    _started = false;
  }

  /// Routes one link. Public so a test can drive it without a platform channel.
  Future<void> handle(Uri uri) async {
    final DeepLinkTarget? target = parse(uri);
    if (target == null) return;
    // A build behind the wall goes nowhere, link or not: `start` runs from
    // `main`, so a link pushed a live screen over `UpdateRequiredPage` — the
    // gap `PushService` closed for taps (see `AppVersionGate.current`). A
    // build with no API address is behind it from the first frame.
    if (AppVersionGate.current.mustUpdate) return;

    // Read BEFORE the await. This context can be torn down while a document is
    // in flight, and reading an inherited widget off a dead one is the bug
    // `use_build_context_synchronously` points at.
    final BuildContext? context = PushService.instance.navigatorKey.currentContext;
    if (context == null) return;

    switch (target.head) {
      case 'properties':
        await _openProperty(context, target.id);
        return;
      case 'marketplace':
        await _openListing(context, target.id);
        return;
      case 'contractor':
        await _openWorker(context, target.id);
        return;
    }
  }

  Future<void> _openProperty(BuildContext context, String id) async {
    final PropertiesCubit properties = context.read<PropertiesCubit>();
    final UsersCubit users = context.read<UsersCubit>();
    final Property? property = await properties.loadById(id);
    if (property == null) return;
    _push(
      MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<PropertiesCubit>.value(value: properties),
          BlocProvider<UsersCubit>.value(value: users),
        ],
        child: PropertyPage(property: property),
      ),
    );
  }

  Future<void> _openListing(BuildContext context, String slug) async {
    final ListingsCubit listings = context.read<ListingsCubit>();
    // The old marketplace's links are `{phone}__{date}`, kept resolvable
    // through `legacySlug` — the same fallback the inbox uses.
    final Listing? listing = slug.contains('__')
        ? await listings.loadByLegacySlug(slug)
        : await listings.loadById(slug);
    if (listing == null) return;
    _push(
      BlocProvider<ListingsCubit>.value(
        value: listings,
        child: ListingPage(listing: listing),
      ),
    );
  }

  /// C2, by whatever address the link names: it resolves an account's id, its
  /// slug — the site's `/contractor/[address]` — or a legacy address, the same
  /// door the site's page asks. Taking the id alone, every link the site shares
  /// opened nothing (rev22, API-ONLY A-3).
  Future<void> _openWorker(BuildContext context, String address) async {
    final UsersCubit users = context.read<UsersCubit>();
    UserModel? worker;
    try {
      worker = await users.loadProfile(address);
    } catch (_) {
      return;
    }
    if (worker == null) return;
    _push(EachWorkerPage(worker: worker));
  }

  /// Pushes onto the navigator, re-read AFTER the document load.
  ///
  /// The screen underneath may have changed while the read was in flight, so
  /// the state captured before it is not the one to push onto.
  void _push(Widget page) {
    final NavigatorState? navigator =
        PushService.instance.navigatorKey.currentState;
    if (navigator == null) return;
    navigator.push(MaterialPageRoute<void>(builder: (_) => page));
  }
}
