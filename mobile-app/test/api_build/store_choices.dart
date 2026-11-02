// منصة مقاولون — which store each cubit reads and writes through, in the build that names an API.
//
// The API half of `test/firestore_build_choices_test.dart`, whose header says why there are two.
// It is only true of the API build, so it is not named `_test.dart` and the plain `flutter test`
// does not load it. It sits under `test/` all the same, because only there does the analyzer's
// `lib test` cover it and let it read what `@visibleForTesting` marks: a sibling directory of
// `test/` is not a test to the analyzer. It runs as:
//
//     flutter test --dart-define=API_URL=http://api.invalid test/api_build/store_choices.dart
//
// Run any other way, its first test is red. No request leaves this run: choosing a store sends
// nothing; the profile's B1 needs a session this run does not have, so the client refuses it before
// sending (the test asserts that refusal); the version gate's S1 is answered by a `MockClient`; and
// anything that were sent would get the test binding's own 400, from a host (`.invalid`) that never
// resolves.
//
// It also holds the list of every place `lib/` asks which build it is, so a new one is red here
// until both of its arms are tested.

import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:real_state/data.dart' show ModeratorSession, Moderators, jobs;
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_config.dart';
import 'package:real_state/data/api/auth_api.dart';
import 'package:real_state/data/api/blocked_api.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/contractors_api.dart';
import 'package:real_state/data/api/ideabooks_api.dart';
import 'package:real_state/data/api/ideas_api.dart';
import 'package:real_state/data/api/listings_api.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data/api/lead_notices.dart';
import 'package:real_state/data/api/notifications_inbox.dart';
import 'package:real_state/data/api/own_advert.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/properties_api.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/api/push_tokens_api.dart';
import 'package:real_state/data/api/quotes_api.dart';
import 'package:real_state/data/api/reports_api.dart';
import 'package:real_state/data/api/requests_api.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/requests_writes.dart';
import 'package:real_state/data/api/reviews_api.dart';
import 'package:real_state/data/api/saved_api.dart';
import 'package:real_state/data/api/secure_token_store.dart';
import 'package:real_state/data/api/sponsored_ads_owner.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart';
import 'package:real_state/data/api/sponsored_ads_writes.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/nafath/nafath_gate.dart';
import 'package:real_state/data/nafath/nafath_start.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/data/web_services/functions_api.dart' show NafathStartFailure;
import 'package:real_state/data/web_services/users_firestore/app_version_gate.dart';
import 'package:real_state/data/web_services/users_firestore/listings_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/properties_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/sponsored_ads_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';
import 'package:real_state/logic/auth_cubit/auth_cubit.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/logic/ideas/ideabooks_store.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/logic/session/account_deletion.dart';
import 'package:real_state/logic/session/signed_in.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/data/api/verification_api.dart';
import 'package:real_state/logic/moderation/moderator_elevator.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/constructor_login_page.dart';
import 'package:real_state/ui/pages/customer_login_page.dart';
import 'package:real_state/ui/pages/delete_account_code_page.dart';
import 'package:real_state/ui/pages/welcome_screen.dart';
import 'package:real_state/ui/widgets/auth/auth_widgets.dart';
import 'package:real_state/ui/widgets/moderation/report_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966552160050';

/// Every file in `lib/` that asks which build it is, and how many times — `ApiConfig.` or
/// `API_URL`, outside the lines that are comments — beside what holds each answer. A count that
/// moves is red: a new question needs its API arm tested here and its Firestore arm in `test/`,
/// then its line here; a question removed takes its line with it.
///
/// It matches the spelling, and a question asked another way — `bool.hasEnvironment`, a define of
/// its own — is not seen. Only whole-line comments are skipped, so anything else that names the
/// spelling (a trailing comment, a string) counts: this can over-count, which is red, and cannot
/// under-count a question written with it.
const Map<String, int> _asks = <String, int>{
  // Twelve stores (USERS — the verification's since V1) and B1 for the signed-in account (PROFILE),
  // both halves.
  'lib/logic/users_cubit/user_cubit.dart': 13,
  // Three stores each (LISTINGS, PROPERTIES AND ADS — the ads' public reads since P-27), and the
  // own-advert check (PRE-2: 'ownAdvert' in each one's pins), both halves.
  'lib/logic/listings_cubit/listings_cubit.dart': 4,
  'lib/logic/properties_cubit/properties_cubit.dart': 4,
  'lib/logic/sponsored_cubit/sponsored_cubit.dart': 4,
  // The inbox — its pages, its badge, its rows marked and deleted (P-30) — and a contact's notice
  // to the contractor (P-34), both halves.
  'lib/logic/notifications_cubit/notifications_cubit.dart': 2,
  // The conversations — the list, a room, what is sent and read there (P-37), both halves.
  'lib/logic/chat_cubit/chat_cubit.dart': 1,
  // The API clients, built on first use (SIGN-IN), both halves.
  'lib/logic/auth_cubit/auth_cubit.dart': 1,
  // The token's store (PUSH), both halves — and `bind`'s owed kill, which NO test of either arm
  // reaches: `bind` initialises Firebase Messaging before it asks.
  'lib/logic/push/push_service.dart': 2,
  // NOT held by a test of either arm: the profile page's sign-out. What the API arm does, in
  // order, is `apiSignOut`'s contract, held by its own test; which arm a build takes is held by
  // reading.
  'lib/ui/pages/profile_page.dart': 1,
  // NOT held by a test of either arm: `main()` — the owed kill at start-up, subscribing the
  // ended-session listener (what the listener does is held, in `sign_in_identity_test.dart`), and
  // the stored phone resolved through B1, and (V2) the Firebase token watcher left off this build,
  // whose first answer — nobody — would clear an elevation A7 or B1 set — which a unit test cannot run.
  'lib/main.dart': 4,
  // The gate's elevator (V2): A7 here (MODERATOR STEP-UP), the callable on the Firestore build.
  'lib/logic/moderation/moderator_elevator.dart': 1,
  // The tab and the controls (V4, MODERATORS): the database's list and no Firestore control here, the phone list on
  // the Firestore build.
  'lib/data.dart': 2,
  // The hub's doors (V3): the queues that reach the API alone here (MODERATION HUB), all seven on the
  // Firestore build.
  'lib/ui/pages/admin_hub_page.dart': 1,
  // The build's values, not a choice: `ApiClient.fromEnvironment` reads the base URL and the build.
  'lib/data/api/api_client.dart': 2,
  // The four shortlists' mirror and their preferences key (SAVED), both halves; and the API build's
  // one drop of an id the API cannot name, at load (SAVED, AT LOAD), both halves.
  'lib/logic/favourites/saved_contractors.dart': 3,
  // Who is signed in, for the forms' publish gate and draft key (SIGNED IN), both halves.
  'lib/logic/session/signed_in.dart': 1,
  // Where the launch check reads the minimum (VERSION GATE), both halves.
  'lib/data/web_services/users_firestore/app_version_gate.dart': 1,
  // Where the screens read the نفاذ gate (NAFATH GATE), both halves.
  'lib/data/nafath/nafath_gate.dart': 1,
  // Which build deletes the account (DELETE ACCOUNT), both halves.
  'lib/logic/session/account_deletion.dart': 1,
  // Which build starts a نفاذ verification (NAFATH START), both halves.
  'lib/data/nafath/nafath_start.dart': 1,
  // Where the دفاتر أفكار are mirrored (IDEABOOKS), both halves.
  'lib/logic/ideas/ideabooks_store.dart': 1,
  // The block list's server and its preferences key (BLOCKED), both halves; and the API build's
  // drop of an id the API cannot name, at load (BLOCKED, AT LOAD), both halves.
  'lib/logic/moderation/blocked_users.dart': 3,
  // Where a report is filed (REPORTS), both halves.
  'lib/ui/widgets/moderation/report_sheet.dart': 1,
};

void main() {
  // What would turn any HTTP request in this run into the binding's own 400 (see the header).
  TestWidgetsFlutterBinding.ensureInitialized();

  test('THIS RUN NAMES AN API, on a host that never resolves — or every expectation below would be about the other build', () {
    expect(ApiConfig.enabled, isTrue,
        reason: 'run as: flutter test --dart-define=API_URL=http://api.invalid test/api_build/store_choices.dart');
    expect(Uri.parse(ApiConfig.baseUrl).host, endsWith('.invalid'));
  });

  test('THE CATALOGUES are downloaded once per process, however many stores read them — one /places and one /trades for two stores', () async {
    PlacesApi.forgetShared();
    TradesApi.forgetShared();
    final List<String> asked = <String>[];
    await http.runWithClient(() async {
      await ContractorsApi.fromEnvironment().paginateAllWorkers(reset: true, service: 'سباكة', location: 'الخرج');
      await IdeasApi.fromEnvironment().paginateIdeas(reset: true, trade: 'سباكة', city: 'الخرج');
    }, () => MockClient((http.Request request) async {
      final String path = request.url.path;
      asked.add(path);
      // UTF-8 said out loud: `_jsonAnswer` names no charset, and a body is then encoded as Latin-1,
      // which the Arabic names below cannot be.
      http.Response utf8Answer(Map<String, Object?> body) =>
          http.Response.bytes(utf8.encode(jsonEncode(body)), 200, headers: <String, String>{'content-type': 'application/json; charset=utf-8'});
      if (path.endsWith('/places')) {
        return utf8Answer(<String, Object?>{
          'regions': <Object?>[<String, Object?>{'id': 1, 'name': 'منطقة الرياض'}],
          'cities': <Object?>[<String, Object?>{'id': 11, 'name': 'الخرج', 'regionId': 1, 'isRegion': false}],
          'districts': <Object?>[],
        });
      }
      if (path.endsWith('/trades')) {
        return utf8Answer(<String, Object?>{'items': <Object?>[<String, Object?>{'id': 3, 'label': 'سباكة'}]});
      }
      return utf8Answer(<String, Object?>{'items': <Object?>[], 'nextCursor': null});
    }));
    expect(asked.where((String p) => p.endsWith('/places')).length, 1, reason: '$asked');
    expect(asked.where((String p) => p.endsWith('/trades')).length, 1, reason: '$asked');
    // CONTROL: both stores read through it, as far as their own lists.
    expect(asked.where((String p) => p.endsWith('/contractors') || p.endsWith('/ideas')).length, 2, reason: '$asked');
    PlacesApi.forgetShared();
    TradesApi.forgetShared();
  });


  // P-22c: the property board, the home strip, the directory and the gallery leave out whoever the caller
  // blocked, and only a signed request says who that is. Each reader as the app builds it — its own
  // factory, its own token store — read at the request it sends: a reader built with no store has no
  // session to read and asks as a guest whatever the device holds (found on the device, P-22c).
  group('SIGNED READS: G1, G2, C1, C7 and I1, as the app builds them, ask as whoever is signed in, and as a guest when nobody is', () {
    final Map<String, (String, Future<void> Function())> reads = <String, (String, Future<void> Function())>{
      'I1, the sponsored strip': ('/ads/strip', () => SponsoredAdsApi.fromEnvironment().fetchStrip()),
      'G1, the property board': ('/properties', () => PropertiesApi.fromEnvironment().fetchBoard(offerGroup: PropertyOfferGroup.sale)),
      'G2, the home strip': ('/properties/strip', () => PropertiesApi.fromEnvironment().fetchStrip()),
      "C1, the contractors' directory": ('/contractors', () => ContractorsApi.fromEnvironment().paginateAllWorkers(reset: true)),
      'C7, the gallery': ('/ideas', () => IdeasApi.fromEnvironment().paginateIdeas(reset: true)),
    };
    tearDown(() => FlutterSecureStorage.setMockInitialValues(<String, String>{}));
    for (final MapEntry<String, (String, Future<void> Function())> read in reads.entries) {
      for (final bool signedIn in <bool>[true, false]) {
        test('${read.key}: ${signedIn ? 'SIGNED IN, the bearer goes' : 'A GUEST sends none'}', () async {
          PlacesApi.forgetShared();
          TradesApi.forgetShared();
          final Tokens? session = await _liveSession().read();
          FlutterSecureStorage.setMockInitialValues(
              signedIn ? <String, String>{SecureTokenStore.key: jsonEncode(session!.toJson())} : <String, String>{});
          final List<http.Request> asked = <http.Request>[];
          await http.runWithClient(read.value.$2, () => MockClient((http.Request request) async {
                asked.add(request);
                final String path = request.url.path;
                if (path.endsWith('/places')) {
                  return _jsonAnswer(200, <String, Object?>{'regions': <Object?>[], 'cities': <Object?>[], 'districts': <Object?>[]});
                }
                if (path.endsWith('/trades')) return _jsonAnswer(200, <String, Object?>{'items': <Object?>[]});
                return _jsonAnswer(200, <String, Object?>{'items': <Object?>[], 'nextCursor': null});
              }));
          final String wanted = '${Uri.parse(ApiConfig.baseUrl).path}${read.value.$1}';
          final http.Request at = asked.singleWhere((http.Request r) => r.url.path == wanted);
          expect(at.headers['authorization'], signedIn ? 'Bearer acc' : isNull);
        });
      }
    }
  });
  test('USERS: every store is the API\'s — one QuotesApi for all three quote seams, one ReviewsApi for both review seams', () {
    final UsersCubit cubit = UsersCubit(notificationsFirestore: _Bell());
    final Map<String, Object> chosen = cubit.chosenStores;
    _expectStores(chosen, <String, Matcher>{
      'contractorsReads': isA<ContractorsApi>(),
      'ideasReads': isA<IdeasApi>(),
      'photoUploads': isA<ApiPhotoUploads>(),
      'requestsWrites': isA<RequestsWritesApi>(),
      'requestsOwner': isA<RequestsOwnerApi>(),
      'requestsReads': isA<RequestsApi>(),
      'contractorQuotes': isA<QuotesApi>(),
      'customerQuotes': same(chosen['contractorQuotes']),
      'quoteNegotiation': same(chosen['contractorQuotes']),
      'projectReviews': isA<ReviewsApi>(),
      'contractorReviews': same(chosen['projectReviews']),
      'verification': isA<VerificationApi>(),
    });
    expect(cubit.verificationNeedsPhoto, isTrue, reason: 'P1 takes no ask without an upload');
  });

  test('LISTINGS, PROPERTIES AND ADS: every store is the API\'s, whatever Firestore instance the cubit was built with', () {
    _expectStores(ListingsCubit(listingsFirestore: _Listings(), notificationsFirestore: _Bell()).chosenStores, <String, Matcher>{
      'listingsReads': isA<ListingsApi>(),
      'listingsWrites': isA<ListingsWritesApi>(),
      'listingsOwner': isA<ListingsOwnerApi>(),
      'ownAdvert': isA<OwnAdvertCheck>(),
    });
    _expectStores(PropertiesCubit(propertiesFirestore: _Properties(), notificationsFirestore: _Bell()).chosenStores, <String, Matcher>{
      'propertiesReads': isA<PropertiesApi>(),
      'propertiesWrites': isA<PropertiesWritesApi>(),
      'propertiesOwner': isA<PropertiesOwnerApi>(),
      'ownAdvert': isA<OwnAdvertCheck>(),
    });
    _expectStores(SponsoredCubit(adsFirestore: _Ads(), notificationsFirestore: _Bell()).chosenStores, <String, Matcher>{
      'adsWrites': isA<SponsoredAdsWritesApi>(),
      'adsOwner': isA<SponsoredAdsOwnerApi>(),
      'adsReads': isA<SponsoredAdsApi>(),
      'ownAdvert': isA<OwnAdvertCheck>(),
    });
    _expectStores(NotificationsCubit(notificationsFirestore: _Bell()).chosenStores, <String, Matcher>{
      'inbox': isA<NotificationsApi>(),
      'leads': isA<LeadNoticesApi>(),
    });
    final ChatCubit chat = ChatCubit();
    _expectStores(chat.chosenStores, <String, Matcher>{'chat': isA<ChatApi>()});
    expect(chat.takesPhotos, isFalse, reason: 'J5 takes words only: pictures in a conversation (J-3) are not built');
    unawaited(chat.close());
  });

  test("AN EMPTY CONTACT NUMBER is no number on the new backend (BC): the forms, asking the cubits, promise no account's", () {
    expect(PropertiesCubit(propertiesFirestore: _Properties(), notificationsFirestore: _Bell()).showsAccountPhoneWithoutContact,
        isFalse);
    expect(SponsoredCubit(adsFirestore: _Ads(), notificationsFirestore: _Bell()).showsAccountPhoneWithoutContact, isFalse);
  });

  test("A RENEWAL is the new backend's own door (I12): «إعادة النشر» sends nothing of the advert, and the run starts at the approval", () {
    final SponsoredCubit cubit = SponsoredCubit(adsFirestore: _Ads(), notificationsFirestore: _Bell());
    expect((cubit.chosenStores['adsWrites']! as SponsoredAdsWrites).renewsByDoor, isTrue);
  });

  test('SAVED: every shortlist mirrors to L1–L3 under the bearer, by its kind, in preferences of its own', () {
    for (final (SavedIdStore store, String kind, String key) in <(SavedIdStore, String, String)>[
      (savedContractorsStore, 'contractor', 'savedContractors'), (savedGoodsStore, 'listing', 'savedGoods'),
      (savedRequestsStore, 'request', 'savedRequests'), (savedPropertiesStore, 'property', 'savedProperties'),
    ]) {
      final Map<String, Object> chosen = store.chosenStores;
      expect(chosen['remote'], isA<SavedApi>().having((SavedApi a) => a.kind, 'kind', kind), reason: key);
      expect(chosen['prefsKey'], '$key.api', reason: 'an API build\'s ids would mix with a Firebase-era list');
      expect((chosen['remote']! as SavedApi).keepsUnsentWrites, isFalse,
          reason: 'a failed L2/L3 is gone, so the store keeps what is still to send ($key)');
    }
  });

  test('IDEABOOKS: the shelf mirrors to N1–N4, which key a book by an id of the API\'s', () {
    final Object remote = ideabooksStore.chosenStores['remote']!;
    expect(remote, isA<IdeabooksApi>());
    expect((remote as IdeabooksApi).keysAreApiIds, isTrue);
  });

  test('SAVED, AT LOAD: an API build keeps only the API\'s ids, and writes the list back without the rest', () async {
    // A phone or a `phone|date` under the `.api` key, as a build before SV-2 could leave one: it names
    // nothing the API serves, never syncs, and a saved page would read it Firestore's way.
    const String apiId = '01a0c1d2-0000-7000-8000-00000000dd01';
    SharedPreferences.setMockInitialValues(<String, Object>{
      'savedContractors.api': <String>['+966500000001', apiId, '+966500000001|2026-01-01 10:00:00.000'],
    });
    savedContractorsStore.clearInMemory();
    await savedContractorsStore.load();
    expect(savedContractorsStore.all, <String>[apiId], reason: 'an id the API cannot name stayed on an API build');
    expect((await SharedPreferences.getInstance()).getStringList('savedContractors.api'), <String>[apiId],
        reason: 'the drop was not written back, so it repeats on every launch');
  });

  test('BLOCKED: the list is the API\'s M1–M3, under the bearer — the whole list, not a mirror — in preferences of its own', () {
    final Map<String, Object> chosen = BlockedUsers.instance.chosenStores;
    expect(chosen['remote'], isA<BlockedApi>());
    expect(BlockedUsers.instance.serverHoldsTheList, isTrue, reason: 'the boards hide a blocked person on the server, by its list');
    expect(chosen['prefsKey'], 'blockedPhones.api', reason: 'an API build\'s ids would mix with a Firebase-era list of phones');
  });

  test('BLOCKED, AT LOAD: an API build keeps only the API\'s ids, and writes the list back without the rest', () async {
    const String apiId = '01a0c1d2-0000-7000-8000-00000000dd02';
    SharedPreferences.setMockInitialValues(<String, Object>{
      'blockedPhones.api': <String>['+966500000001', apiId],
    });
    BlockedUsers.instance.clearInMemory();
    await BlockedUsers.instance.load();
    expect(BlockedUsers.instance.all, <String>[apiId], reason: 'a phone names nothing the API serves');
    expect((await SharedPreferences.getInstance()).getStringList('blockedPhones.api'), <String>[apiId],
        reason: 'the drop was not written back, so it repeats on every launch');
  });

  test('REPORTS: a report is filed through O1, against the account — not into Firestore, which no session of this build can write', () {
    expect(reportFilerForBuild(), isA<ReportsApi>());
  });

  test('PUSH: the device token is filed through V1/V2, under the bearer', () {
    _expectStores(PushService.instance.chosenStores, <String, Matcher>{'tokenSink': isA<PushTokensApi>()});
  });

  test('SIGN-IN: the API clients are built on first use, and whether a number has an account is refused at its source — Firestore is never asked', () async {
    final AuthCubit cubit = AuthCubit(notificationsFirestore: _Bell());
    final _Users users = _Users();
    cubit.usersFirestore = users;
    expect(cubit.authApi, isNull, reason: 'nothing is built before first use');
    await expectLater(cubit.checkUserExistanceFromCubit(_phone), throwsStateError);
    expect(<Object?>[cubit.authApi, cubit.meApi, cubit.placesApi, cubit.tradesApi],
        <Matcher>[isA<AuthApi>(), isA<MeApi>(), isA<PlacesApi>(), isA<TradesApi>()]);
    expect(users.asked, isEmpty);
    await cubit.close();
  });

  test('SIGN-IN: a fresh cubit assumes an account before the code and never calls a number taken — the first tap went to the refused existence check', () async {
    final _Users users = _Users();
    // On a cubit nothing has used yet — what a page's first tap meets.
    final AuthCubit welcome = AuthCubit(notificationsFirestore: _Bell())..usersFirestore = users;
    expect(await welcome.accountAssumedBeforeCode(_phone), isTrue, reason: 'the welcome screen: the code decides');
    final AuthCubit signUp = AuthCubit(notificationsFirestore: _Bell())..usersFirestore = users;
    expect(await signUp.numberTakenBeforeCode(_phone), isFalse, reason: 'the sign-up pages: never «already used» before the code');
    expect(users.asked, isEmpty);
    await welcome.close();
    await signUp.close();
  });

  // The pages' own taps (rev2's P2-1): a page that asked the existence check itself again, or asked the other
  // page's question, would throw or refuse here while every cubit test stayed green.
  testWidgets('SIGN-IN: one tap on the welcome screen asks for the code', (WidgetTester t) async {
    final _CodeRequests cubit = _CodeRequests();
    await _pumpPage(t, cubit, const WelcomePage());
    await t.enterText(find.byType(TextField), '552160050');
    await _tapVisible(t, find.widgetWithText(ElevatedButton, 'تسجيل الدخول'));
    expect(cubit.sent, <String>['true +966552160050']);
    await _closePage(t, cubit);
  });

  testWidgets('SIGN-UP: one tap on the customer sign-up asks for the code', (WidgetTester t) async {
    final _CodeRequests cubit = _CodeRequests();
    await _pumpPage(t, cubit, const CustomerLoginPage());
    final dynamic page = t.state(find.byType(CustomerLoginPage));
    page.nameController.text = 'عميل التجربة';
    page.locationController.text = 'الرياض';
    page.phoneController.text = '552160051';
    page.acceptConditions = true;
    await _tapVisible(t, find.byType(AuthPrimaryButton));
    expect(cubit.sent, <String>['false +966552160051']);
    await _closePage(t, cubit);
  });

  testWidgets('SIGN-UP: one tap on the contractor sign-up asks for the code', (WidgetTester t) async {
    final _CodeRequests cubit = _CodeRequests();
    await _pumpPage(t, cubit, const ConstructorLoginPage());
    final ConstructorLoginPageState page = t.state(find.byType(ConstructorLoginPage));
    page.nameController.text = 'مقاول التجربة';
    page.locationController.text = 'الرياض';
    page.phoneController.text = '552160052';
    page.userJobs = <String>[jobs.first];
    page.acceptConditions = true;
    await _tapVisible(t, find.byType(AuthPrimaryButton));
    expect(cubit.sent, <String>['false +966552160052']);
    await _closePage(t, cubit);
  });

  test('SIGN-IN: a resend asks A1 for a new code — it called the old backend\'s function on every build', () async {
    final List<http.Request> sent = <http.Request>[];
    AuthApi a1(int status, Map<String, Object?> body) => AuthApi(ApiClient(
          baseUrl: ApiConfig.baseUrl,
          client: MockClient((http.Request request) async {
            sent.add(request);
            return http.Response(jsonEncode(body), status, headers: <String, String>{'content-type': 'application/json'});
          }),
        ));
    // Whatever goes out through the top-level client — where the Firebase function's `OtpApi` posts — is caught here
    // and answered 599, so a resend that went back to the function is red on its host, by this test's own instrument,
    // and never reaches the network. Without it the only guard was the binding's mock HTTP, which main() installs on
    // its first line: it answered for the test, and nothing in the test said the request went to the function
    // (rev2's P6-1).
    final List<http.Request> stray = <http.Request>[];
    Future<T> caught<T>(Future<T> Function() body) => http.runWithClient(body, () => MockClient((http.Request request) async {
          stray.add(request);
          return http.Response('', 599);
        }));
    final AuthCubit cubit = AuthCubit(notificationsFirestore: _Bell())..authApi = a1(200, <String, Object?>{'expiresInSeconds': 300});
    final String? first = await caught(() => cubit.resendCodeTo(_phone));
    expect(stray.map((http.Request r) => r.url.host), isEmpty, reason: 'the resend went to the Firebase function');
    expect(first, isNull, reason: 'a code is on its way');
    expect(<Object?>[sent.single.method, '${sent.single.url}', jsonDecode(sent.single.body)],
        <Object?>['POST', '${ApiConfig.baseUrl}/auth/otp/request', <String, Object?>{'phone': _phone, 'channel': 'whatsapp'}]);
    expect(cubit.secondsUntilResend(), isPositive, reason: 'the countdown starts on a code that was sent');
    // A refusal is the API's own sentence for its code, and starts no countdown.
    sent.clear();
    final AuthCubit refused = AuthCubit(notificationsFirestore: _Bell())
      ..authApi = a1(429, <String, Object?>{'error': <String, Object?>{'code': 'cooldown', 'retryAfterSeconds': 42}});
    expect(await caught(() => refused.resendCodeTo(_phone)), 'برجاء الانتظار 42 ثانية قبل طلب كود جديد');
    expect(<Object?>[sent.length, refused.secondsUntilResend()], <Object?>[1, 0]);
    // The channel the screen chose goes with it — SMS, which A1 refuses by name until a Saudi vendor exists.
    sent.clear();
    final AuthCubit sms = AuthCubit(notificationsFirestore: _Bell())
      ..channel = 'sms'
      ..authApi = a1(503, <String, Object?>{'error': <String, Object?>{'code': 'channel_unavailable', 'reason': 'sms'}});
    expect(await caught(() => sms.resendCodeTo(_phone)), 'الرسائل النصية غير متاحة حالياً، اختر واتساب');
    expect(jsonDecode(sent.single.body), <String, Object?>{'phone': _phone, 'channel': 'sms'});
    expect(stray, isEmpty, reason: 'a refusal went on to the Firebase function');
    await cubit.close();
    await refused.close();
    await sms.close();
  });

  test('VERSION GATE: the launch check reads S1, unsigned — not Firestore\'s document, which this build cannot read', () async {
    expect(AppVersionGate.chooseSource(), isA<ApiAppVersionSource>());
    final List<http.Request> sent = <http.Request>[];
    MockClient s1(int status, Map<String, Object?> body) => MockClient((http.Request request) async {
          sent.add(request);
          return http.Response(jsonEncode(body), status, headers: <String, String>{'content-type': 'application/json'});
        });
    final PackageInfo build5 = PackageInfo(appName: 'مقاولون', packageName: 'com.mokawlon78.real_state', version: '1.0.0', buildNumber: '5');
    const String play = 'https://play.google.com/store/apps/details?id=com.mokawlon78.real_state';
    final Map<String, Object?> min6 = <String, Object?>{'minBuildAndroid': 6, 'minBuildIos': 6, 'updateUrlAndroid': play, 'updateUrlIos': ''};
    // The source the launch builds, answered by S1.
    final AppVersionStatus walled = await AppVersionGate.check(source: AppVersionGate.chooseSource(client: s1(200, min6)), packageInfo: build5);
    expect(<Object?>[walled.mustUpdate, walled.minimumBuild, walled.updateUrl], <Object?>[true, 6, play]);
    expect(<Object?>[sent.single.method, '${sent.single.url}'], <Object?>['GET', '${ApiConfig.baseUrl}/config/app-version']);
    expect(sent.single.headers.containsKey('authorization'), isFalse, reason: 'S1 names nobody');
    // Unsigned even on a client holding a live session, which every launch after a sign-in has.
    final MemoryTokenStore session = MemoryTokenStore(Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099),
        refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099)));
    sent.clear();
    expect(await ApiAppVersionSource(ApiClient(baseUrl: ApiConfig.baseUrl, client: s1(200, min6), tokens: session)).read(), min6);
    expect(sent.single.headers.containsKey('authorization'), isFalse, reason: 'a signed read refreshes a stale token first');
    // The control: the same session signs a read that asks to be signed, so the check above can see a bearer.
    sent.clear();
    await ApiClient(baseUrl: ApiConfig.baseUrl, client: s1(200, min6), tokens: session).getJson('/config/app-version', authIfSignedIn: true);
    expect(sent.single.headers['authorization'], 'Bearer acc');
    // S1's 503 is `not_configured`, never a fabricated zero; the gate lets the build through.
    sent.clear();
    final AppVersionStatus open = await AppVersionGate.check(
      source: AppVersionGate.chooseSource(client: s1(503, <String, Object?>{'error': <String, Object?>{'code': 'not_configured'}})),
      packageInfo: build5,
    );
    expect(<Object?>[open.mustUpdate, sent.length], <Object?>[false, 1]);
  });

  test('DELETE ACCOUNT: the API build asks BG for a code to the login number, then deletes with it (B6) — not the Firebase function', () async {
    expect(AccountDeletion.choose(), isA<ApiAccountDeletion>());
    final List<http.Request> sent = <http.Request>[];
    final ApiAccountDeletion deletion = ApiAccountDeletion(MeApi(ApiClient(
      baseUrl: ApiConfig.baseUrl,
      tokens: _liveSession(),
      client: MockClient((http.Request request) async {
        sent.add(request);
        final Map<String, Object?> body = request.method == 'POST' ? <String, Object?>{'expiresInSeconds': 600} : <String, Object?>{'done': true};
        return http.Response(jsonEncode(body), 200, headers: <String, String>{'content-type': 'application/json'});
      }),
    )));
    expect(await deletion.requestCode(), const Duration(seconds: 600));
    await deletion.confirm('123456');
    expect(sent.map((http.Request r) => '${r.method} ${r.url} ${r.headers['authorization']} ${r.body}').toList(), <String>[
      'POST ${ApiConfig.baseUrl}/me/delete-code Bearer acc {}',
      'DELETE ${ApiConfig.baseUrl}/me Bearer acc {"code":"123456"}',
    ]);
  });

  testWidgets('DELETE ACCOUNT: the code page deletes with the typed code; a refusal stays on the page, in its own sentence', (WidgetTester t) async {
    final List<String> sent = <String>[];
    final List<http.Response> answers = <http.Response>[
      _jsonAnswer(400, <String, Object?>{'error': <String, Object?>{'code': 'wrong_code', 'attemptsRemaining': 2}}),
      _jsonAnswer(200, <String, Object?>{'expiresInSeconds': 600}),
      _jsonAnswer(200, <String, Object?>{'done': true}),
    ];
    final ApiAccountDeletion deletion = ApiAccountDeletion(MeApi(ApiClient(
      baseUrl: ApiConfig.baseUrl,
      tokens: _liveSession(),
      client: MockClient((http.Request request) async {
        sent.add('${request.method} ${request.url} ${request.body}');
        return answers.removeAt(0);
      }),
    )));
    bool? deleted;
    t.view.physicalSize = const Size(2400, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    await t.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Builder(
          builder: (BuildContext context) => TextButton(
            onPressed: () async => deleted = await Navigator.of(context)
                .push<bool>(MaterialPageRoute<bool>(builder: (_) => DeleteAccountCodePage(deletion: deletion))),
            child: const Text('open'),
          ),
        ),
      ),
    ));
    await t.tap(find.text('open'));
    await t.pumpAndSettle();
    expect(find.text('أرسلنا رمز التأكيد عبر واتساب إلى رقمك المسجّل. أدخله لحذف حسابك نهائيا.'), findsOneWidget);

    await t.enterText(find.byType(TextField), '111111');
    await t.pump();
    await t.tap(find.text('حذف الحساب نهائيا'));
    await t.pump();
    await t.pump();
    expect(find.text('الكود الذي أدخلته خاطئ، تبقّت لك محاولتان'), findsOneWidget);
    expect(deleted, isNull, reason: 'a refused code left the page');

    await t.tap(find.text('إعادة إرسال الرمز'));
    await t.pump();
    await t.pump();
    await t.enterText(find.byType(TextField), '222222');
    await t.pump();
    await t.tap(find.text('حذف الحساب نهائيا'));
    await t.pump(const Duration(seconds: 6));
    await t.pumpAndSettle();
    expect(deleted, isTrue, reason: 'the deleted account stayed on the code page');
    expect(sent, <String>[
      'DELETE ${ApiConfig.baseUrl}/me {"code":"111111"}',
      'POST ${ApiConfig.baseUrl}/me/delete-code {}',
      'DELETE ${ApiConfig.baseUrl}/me {"code":"222222"}',
    ]);
  });

  testWidgets('DELETE ACCOUNT: with B6 in flight the code page cannot be left, by the arrow or by Back — the delete lands, and the opener hears it', (WidgetTester t) async {
    final Completer<http.Response> b6 = Completer<http.Response>();
    final ApiAccountDeletion deletion = ApiAccountDeletion(MeApi(ApiClient(
      baseUrl: ApiConfig.baseUrl,
      tokens: _liveSession(),
      client: MockClient((http.Request request) => b6.future),
    )));
    bool returned = false;
    bool? deleted;
    t.view.physicalSize = const Size(2400, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    await t.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Builder(
          builder: (BuildContext context) => TextButton(
            onPressed: () async {
              deleted = await Navigator.of(context)
                  .push<bool>(MaterialPageRoute<bool>(builder: (_) => DeleteAccountCodePage(deletion: deletion)));
              returned = true;
            },
            child: const Text('open'),
          ),
        ),
      ),
    ));
    await t.tap(find.text('open'));
    await t.pumpAndSettle();
    await t.enterText(find.byType(TextField), '123456');
    await t.pump();
    await t.tap(find.text('حذف الحساب نهائيا'));
    await t.pump();

    // The busy button spins for as long as B6 is held, so the frames are counted, not settled.
    await t.tap(find.byIcon(Icons.arrow_back));
    await t.pump();
    await t.pump(const Duration(seconds: 1));
    expect(returned, isFalse, reason: 'the arrow left the page with B6 in flight');
    await t.binding.handlePopRoute();
    await t.pump();
    await t.pump(const Duration(seconds: 1));
    expect(returned, isFalse, reason: 'Back left the page with B6 in flight');
    expect(find.byType(DeleteAccountCodePage), findsOneWidget);

    b6.complete(_jsonAnswer(200, <String, Object?>{'done': true}));
    await t.pumpAndSettle();
    expect(<Object?>[returned, deleted], <Object?>[true, true], reason: 'the delete landed and the opener was not told');
  });

  test('NAFATH GATE: the screens read GET /config/nafath, unsigned — not Firestore\'s document, which this build cannot read', () async {
    expect(NafathConfig.chooseSource(), isA<ApiNafathGateSource>());
    final List<http.Request> sent = <http.Request>[];
    MockClient route(int status, Map<String, Object?> body) => MockClient((http.Request request) async {
          sent.add(request);
          return http.Response(jsonEncode(body), status, headers: <String, String>{'content-type': 'application/json'});
        });
    // The source the screens build, answered by the route: its answer, either way.
    final NafathGate on = await NafathConfig.fetch(
        source: NafathConfig.chooseSource(client: route(200, <String, Object?>{'requiredForPublishers': true})));
    expect(on, const NafathGate(requiredForPublishers: true));
    expect(<Object?>[sent.single.method, '${sent.single.url}'], <Object?>['GET', '${ApiConfig.baseUrl}/config/nafath']);
    expect(sent.single.headers.containsKey('authorization'), isFalse, reason: 'the gate names nobody');
    expect(await NafathConfig.fetch(source: NafathConfig.chooseSource(client: route(200, <String, Object?>{'requiredForPublishers': false}))),
        NafathGate.off);
    // Unsigned even on a client holding a live session — and the control: that session signs a read that asks.
    final MemoryTokenStore session = MemoryTokenStore(Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099),
        refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099)));
    sent.clear();
    await ApiNafathGateSource(ApiClient(baseUrl: ApiConfig.baseUrl, client: route(200, <String, Object?>{'requiredForPublishers': true}), tokens: session)).read();
    await ApiClient(baseUrl: ApiConfig.baseUrl, client: route(200, <String, Object?>{}), tokens: session).getJson('/config/nafath', authIfSignedIn: true);
    expect(<Object?>[sent[0].headers['authorization'], sent[1].headers['authorization']], <Object?>[null, 'Bearer acc']);
    // The route's 503 is `not_configured`, never a fabricated false; the screens read the gate off.
    sent.clear();
    final NafathGate unconfigured = await NafathConfig.fetch(
        source: NafathConfig.chooseSource(client: route(503, <String, Object?>{'error': <String, Object?>{'code': 'not_configured'}})));
    expect(<Object?>[unconfigured, sent.length], <Object?>[NafathGate.off, 1]);
  });

  test('NAFATH START: the API build starts a verification with T1, signed — not the nafathStart function, which has no session to start for here', () async {
    expect(NafathStart.choose(), isA<ApiNafathStart>());
    final List<String> sent = <String>[];
    ApiNafathStart t1(int status, Map<String, Object?> body) => ApiNafathStart(ApiClient(
          baseUrl: ApiConfig.baseUrl,
          tokens: _liveSession(),
          client: MockClient((http.Request request) async {
            sent.add('${request.method} ${request.url} ${request.headers['authorization']} ${request.body}');
            return _jsonAnswer(status, body);
          }),
        ));
    Future<String?> refused(int status, Map<String, Object?> body) async {
      try {
        await t1(status, body).start();
        return null;
      } on NafathStartFailure catch (e) {
        return e.code;
      }
    }

    expect(await t1(200, <String, Object?>{'authorizeUrl': 'https://nafath.invalid/authorize?state=s'}).start(),
        'https://nafath.invalid/authorize?state=s');
    expect(sent, <String>['POST ${ApiConfig.baseUrl}/nafath/start Bearer acc {}']);
    // T1's two refusals keep their codes — the page words each by nafathMessage — and the rest is start_failed, as the site
    // words it: «تعذر بدء التوثيق. حاول مرة أخرى بعد قليل.»
    expect(<String?>[
      await refused(503, <String, Object?>{'error': <String, Object?>{'code': 'not_configured', 'reason': 'nafath'}}),
      await refused(429, <String, Object?>{'error': <String, Object?>{'code': 'too_many_attempts'}}),
      await refused(503, <String, Object?>{'error': <String, Object?>{'code': 'unavailable'}}),
      await refused(200, <String, Object?>{}),
    ], <String?>['not_configured', 'too_many_attempts', 'start_failed', 'start_failed']);
    expect(nafathMessage('not_configured'), 'خدمة التوثيق عبر النفاذ الوطني غير متاحة حالياً. نعمل على استكمال الربط.');
    expect(nafathMessage('start_failed'), 'تعذر بدء التوثيق. حاول مرة أخرى بعد قليل.');
    // A failure that is not the API's — the phone's own token store refusing before anything is sent — is still the
    // start's own failure: the page listens for that and nothing else, so anything else would leave it spinning.
    sent.clear();
    final ApiNafathStart broken = ApiNafathStart(ApiClient(
      baseUrl: ApiConfig.baseUrl,
      tokens: _UnreadableStore(),
      client: MockClient((http.Request request) async => _jsonAnswer(200, <String, Object?>{'authorizeUrl': 'https://nafath.invalid/a'})),
    ));
    await expectLater(broken.start(), throwsA(isA<NafathStartFailure>().having((NafathStartFailure e) => e.code, 'code', 'start_failed')));
  });

  test("NAFATH START, A SIGN-IN THAT HAS ENDED: T1's 401 is said in the sign-in's own words — not start_failed, whose "
      '«حاول مرة أخرى» cannot help it — and which words is the door the end came through', () async {
    final List<String> sent = <String>[];
    final List<String> ended = <String>[];
    Future<List<String>> refused(MemoryTokenStore tokens, http.Response Function(http.Request) answer) async {
      try {
        await ApiNafathStart(ApiClient(
          baseUrl: ApiConfig.baseUrl,
          tokens: tokens,
          onSessionEnded: ended.add,
          client: MockClient((http.Request request) async {
            sent.add('${request.url}');
            return answer(request);
          }),
        )).start();
        return <String>['started'];
      } on NafathStartFailure catch (e) {
        return <String>[e.code, e.message];
      }
    }

    void fresh() {
      sent.clear();
      ended.clear();
    }

    http.Response Function(http.Request) always(int status, Map<String, Object?> body) => (http.Request _) => _jsonAnswer(status, body);
    // The refresh refused for an ended session; T1 itself, a token it no longer takes.
    http.Response Function(http.Request) refreshRefusedWith(String code) => (http.Request request) => request.url.path.endsWith('/auth/refresh')
        ? _jsonAnswer(401, <String, Object?>{'error': <String, Object?>{'code': code}})
        : _jsonAnswer(401, <String, Object?>{'error': <String, Object?>{'code': 'token_expired'}});
    final http.Response Function(http.Request) refreshRefused = refreshRefusedWith('session_revoked');
    const List<String> revoked = <String>['session_revoked', 'تم تسجيل الخروج من هذا الجهاز، سجّل دخولك مرة أخرى'];
    const List<String> signIn = <String>['unauthenticated', 'سجّل دخولك للمتابعة'];

    // THE SERVER FIRST, as the site's panel words it since W-3d. A session the server has ended: the database's 401,
    // which ends it here too.
    expect(await refused(_liveSession(), always(401, <String, Object?>{'error': <String, Object?>{'code': 'session_revoked'}})),
        revoked);
    expect(ended, <String>['session_revoked']);
    // A token the API no longer takes, and its refresh refused: the session is over.
    fresh();
    expect(await refused(_liveSession(), refreshRefused), revoked);
    expect(sent, <String>['${ApiConfig.baseUrl}/nafath/start', '${ApiConfig.baseUrl}/auth/refresh']);
    expect(ended, <String>['session_revoked']);
    // THE CLOCK FIRST: a token stale by the clock is refreshed before anything is sent; that refused, the store is
    // cleared and nothing goes unsigned. The session has ended as it ends above, and it is said the same way — as the
    // site says it — where it was ApiClient's `unauthenticated` (R22-P47-1b). The end is reported, and the app's
    // teardown says the refusal's own sentence over the welcome screen.
    fresh();
    expect(
        await refused(
            MemoryTokenStore(Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2000), refreshToken: 'ref',
                refreshValidUntil: DateTime.utc(2099))),
            refreshRefused),
        revoked);
    expect(sent, <String>['${ApiConfig.baseUrl}/auth/refresh']);
    expect(ended, <String>['session_revoked']);
    // R22-F45-1: A4's other refusal, a refresh token the database never held, by either door — said in its own words,
    // the words the end is reported in (and the site's), where both doors said session_revoked's.
    const List<String> invalid = <String>['token_invalid', 'انتهت الجلسة، سجّل دخولك مرة أخرى'];
    fresh();
    expect(await refused(_liveSession(), refreshRefusedWith('token_invalid')), invalid);
    expect(ended, <String>['token_invalid']);
    fresh();
    expect(
        await refused(
            MemoryTokenStore(Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2000), refreshToken: 'ref',
                refreshValidUntil: DateTime.utc(2099))),
            refreshRefusedWith('token_invalid')),
        invalid);
    expect(<Object>[sent, ended], <Object>[<String>['${ApiConfig.baseUrl}/auth/refresh'], <String>['token_invalid']]);
    // No session held: refused before anything is sent, and nothing has ended.
    fresh();
    expect(await refused(MemoryTokenStore(), always(200, <String, Object?>{'authorizeUrl': 'https://nafath.invalid/a'})), signIn);
    expect(sent, isEmpty);
    expect(ended, isEmpty);
    // The control: a refusal that is not the sign-in's is still the start's own sentence.
    expect(await refused(_liveSession(), always(503, <String, Object?>{'error': <String, Object?>{'code': 'unavailable'}})),
        <String>['start_failed', 'تعذر بدء التوثيق. حاول مرة أخرى بعد قليل.']);
  });

  test("NAFATH START, A 401 THAT IS NOT THE SIGN-IN'S: only the sign-in's own codes are said in its words — a 401 that "
      'names none (a page from something in front of the API, or the envelope with no code) is a start that did not happen',
      () async {
    Future<List<String>> refused(http.Response answer) async {
      try {
        await ApiNafathStart(ApiClient(
          baseUrl: ApiConfig.baseUrl,
          tokens: _liveSession(),
          client: MockClient((http.Request _) async => answer),
        )).start();
        return <String>['started'];
      } on NafathStartFailure catch (e) {
        return <String>[e.code, e.message];
      }
    }

    const List<String> startFailed = <String>['start_failed', 'تعذر بدء التوثيق. حاول مرة أخرى بعد قليل.'];
    expect(await refused(http.Response('<html>401 Unauthorized</html>', 401, headers: <String, String>{'content-type': 'text/html'})),
        startFailed);
    expect(await refused(_jsonAnswer(401, <String, Object?>{'error': <String, Object?>{}})), startFailed);
  });

  test('NAFATH START: the screen starts through NafathStart — only its Firestore half names the function', () {
    // By the name, not a call's spelling: a tear-off (`.startNafath` passed on, no parenthesis) reaches it too.
    final RegExp call = RegExp(r'\bstartNafath\b');
    // The control: the scan's pattern finds the call where the Firestore half makes it.
    expect(call.hasMatch(File('lib/data/nafath/nafath_start.dart').readAsStringSync()), isTrue);
    final Map<String, int> named = <String, int>{};
    for (final FileSystemEntity entity in Directory('lib').listSync(recursive: true)) {
      if (entity is! File || !entity.path.endsWith('.dart')) continue;
      final int n = entity.readAsLinesSync().where((String line) => !line.trimLeft().startsWith('//') && call.hasMatch(line)).length;
      if (n > 0) named[entity.path] = n;
    }
    // Its declaration, once, where it is defined; and the one call, in the Firestore half.
    expect(named, <String, int>{'lib/data/nafath/nafath_start.dart': 1, 'lib/data/web_services/functions_api.dart': 1});
  });

  test('REVIEW REPLY: the API build answers a review with F3, signed — not the review\'s Firestore document — and F3 tells the reviewer itself', () async {
    const String review = '0190c0de-0000-7000-8000-000000000001';
    final List<String> sent = <String>[];
    final List<http.Response> answers = <http.Response>[
      _jsonAnswer(200, <String, Object?>{'repliedAt': '2026-10-25T12:00:00.000Z'}),
      _jsonAnswer(409, <String, Object?>{'error': <String, Object?>{'code': 'conflict', 'reason': 'already_replied'}}),
    ];
    final UsersCubit cubit = UsersCubit(notificationsFirestore: _Bell());
    // The store the build chooses is pinned above (USERS); here it is the one the reply goes through.
    cubit.contractorReviews = ReviewsApi(ApiClient(
      baseUrl: ApiConfig.baseUrl,
      tokens: _liveSession(),
      client: MockClient((http.Request request) async {
        sent.add('${request.method} ${request.url} ${request.headers['authorization']} ${request.body}');
        return answers.removeAt(0);
      }),
    ));
    await cubit.replyToRatingFromCubit(reviewId: review, reply: '  شكرًا على تقييمك  ');
    expect(sent, <String>['POST ${ApiConfig.baseUrl}/reviews/$review/reply Bearer acc {"reply":"شكرًا على تقييمك"}']);
    expect(cubit.replyTellsReviewer, isTrue, reason: 'F3 writes the reviewer\'s notice inside the reply; the page must not send a second');
    // A refusal is F3's, by name, for the page to report.
    await expectLater(
        cubit.replyToRatingFromCubit(reviewId: review, reply: 'مرة ثانية'),
        throwsA(isA<ApiException>().having((ApiException e) => e.reason, 'reason', 'already_replied')));
    await cubit.close();
  });

  test('PROFILE: the signed-in account is read by B1, through the client built for it — no users/{phone} document is asked for', () async {
    final UsersCubit cubit = UsersCubit(notificationsFirestore: _Bell());
    final _Users users = _Users();
    cubit.usersFirestore = users;
    isGuestUser = false;
    // B1 needs a session and this run has none, so the client refuses before it sends (see the header).
    await expectLater(
        cubit.getCurrentUserData(_phone),
        throwsA(isA<ApiException>()
            .having((ApiException e) => e.status, 'status', 401)
            .having((ApiException e) => e.code, 'code', 'unauthenticated')));
    expect(cubit.meApi, isA<MeApi>());
    expect(users.asked, isEmpty);
    await cubit.close();
  });

  test('MODERATOR STEP-UP: the gate sends the code to A7 — not the elevateModerator callable, which has no session to elevate here', () {
    expect(buildsElevator(), isA<ApiElevator>());
  });

  test("MODERATORS: the tab is the database's list, as B1 said it — not the phone list — and no Firestore control is drawn, stepped up or not", () {
    addTearDown(ModeratorSession.instance.forget);
    const String onThePhoneList = '+966559020008';
    expect(Moderators.contains(onThePhoneList), isTrue, reason: 'CONTROL: the number is on the phone list');
    expect(Moderators.drawsTab(onThePhoneList), isFalse, reason: 'a number written down is no moderator here');
    ModeratorSession.instance.standing(listed: true, elevated: true);
    expect(<bool>[Moderators.drawsTab(_phone), ModeratorSession.instance.isElevated], <bool>[true, true]);
    expect(<bool>[Moderators.canModerate(onThePhoneList), Moderators.canModerate(_phone)], <bool>[false, false],
        reason: 'every control canModerate gates writes Firestore');
  });

  test('SIGNED IN: the forms ask the phone the tokens name, never Firebase — which has no session on this build', () {
    // On this build no Firebase session ever exists, so asking it answered '' for every account:
    // the listing, property and ad forms refused to publish with «انتهت جلسة الدخول», and no form
    // kept a draft. Asking it here would answer '' too (no Firebase app in a unit test), so the
    // first expectation is red for a getter that asks Firebase.
    userPhone = _phone;
    final String? Function() session = SignedIn.firebasePhone;
    addTearDown(() {
      SignedIn.firebasePhone = session;
      userPhone = null;
    });
    expect(SignedIn.phone, _phone, reason: 'the in-memory phone /me named for the tokens');
    SignedIn.firebasePhone = () => '+966552160054';
    expect(SignedIn.phone, _phone, reason: 'a Firebase session that did answer is still not this build\'s identity');
    // The listing form prefills its contact field with it, and the write normalises that field:
    // the prefill has to pass unchanged rather than come back as a refusal.
    expect(contactPhoneE164(SignedIn.phone), _phone);
    userPhone = null;
    expect(SignedIn.phone, '', reason: 'nobody signed in: the forms refuse and keep no draft');
  });

  test('EVERY PLACE lib/ asks which build it is is listed above with what holds it — a new one is red until it is', () {
    final RegExp ask = RegExp(r'\bApiConfig\.|API_URL');
    // The control: the scan's pattern finds the question where it is defined.
    expect(ask.hasMatch(File('lib/data/api/api_config.dart').readAsStringSync()), isTrue);
    final Map<String, int> found = <String, int>{};
    for (final FileSystemEntity entity in Directory('lib').listSync(recursive: true)) {
      if (entity is! File || !entity.path.endsWith('.dart') || entity.path == 'lib/data/api/api_config.dart') continue;
      int n = 0;
      for (final String line in entity.readAsLinesSync()) {
        if (line.trimLeft().startsWith('//')) continue;
        n += ask.allMatches(line).length;
      }
      if (n > 0) found[entity.path] = n;
    }
    expect(found, _asks);
  });
}

/// As in the Firestore half: each seam's store against its matcher, by name, and the seams
/// themselves against the list written here.
void _expectStores(Map<String, Object> chosen, Map<String, Matcher> want) {
  expect(chosen.keys.toList()..sort(), want.keys.toList()..sort(), reason: 'the seams this store-holder chooses');
  for (final MapEntry<String, Matcher> seam in want.entries) {
    expect(chosen[seam.key], seam.value, reason: seam.key);
  }
}

class _Bell implements NotificationsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Listings implements ListingsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Properties implements PropertiesFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Ads implements SponsoredAdsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Records whether Firestore was asked the two questions the Firestore half's `_Users` answers —
/// on this build neither may be.
class _Users extends UsersFirestore {
  final List<String> asked = <String>[];

  @override
  Future<bool> checkUserExistance(String phone) async {
    asked.add('checkUserExistance $phone');
    return true;
  }

  @override
  Future<UserModel> gettUserDataByPhone(String phone) async {
    asked.add('gettUserDataByPhone $phone');
    return UserModel.fromJson(<String, dynamic>{'phone': phone, 'name': 'مقاول'});
  }
}

/// A cubit whose code request is recorded instead of sent: what a page's tap asked for.
class _CodeRequests extends AuthCubit {
  _CodeRequests() : super(notificationsFirestore: _Bell()) {
    usersFirestore = _Users();
  }

  final List<String> sent = <String>[];

  @override
  Future<void> verifyPhoneNumber2({
    required String phone,
    required BuildContext context,
    required wasExisted,
    required UserModel? userModel,
  }) async {
    sent.add('$wasExisted $phone');
  }
}

/// A session whose access token is good until 2099, so a signed call is sent as is.
/// A token store the phone cannot read — what a failing keystore does to the secure one.
class _UnreadableStore implements TokenStore {
  @override
  Future<Tokens?> read() => Future<Tokens?>.error(StateError('the keystore refused'));
  @override
  Future<void> write(Tokens tokens) async {}
  @override
  Future<void> clear() async {}
  @override
  Object get flightKey => this;
}

MemoryTokenStore _liveSession() => MemoryTokenStore(Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099),
    refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099)));

http.Response _jsonAnswer(int status, Map<String, Object?> body) =>
    http.Response(jsonEncode(body), status, headers: <String, String>{'content-type': 'application/json'});

Future<void> _pumpPage(WidgetTester t, AuthCubit cubit, Widget page) async {
  // Twice the design's width at its height: ScreenUtil sizes text by the smaller scale, so the test font's square
  // glyphs get the room a real font's narrower ones would have (the contractor page's trade chips overflow
  // otherwise); a button below the fold is scrolled to.
  t.view.physicalSize = const Size(2400, 2400);
  t.view.devicePixelRatio = 3;
  addTearDown(t.view.reset);
  await t.pumpWidget(BlocProvider<AuthCubit>.value(
    value: cubit,
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) =>
          MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: page)),
    ),
  ));
  await t.pump();
}

Future<void> _tapVisible(WidgetTester t, Finder button) async {
  await t.ensureVisible(button);
  await t.tap(button);
  // Past the pages' own three-second pause after the request.
  await t.pump(const Duration(seconds: 4));
}

Future<void> _closePage(WidgetTester t, AuthCubit cubit) async {
  await t.pumpWidget(const SizedBox());
  await t.pump(const Duration(seconds: 10));
  await cubit.close();
}
