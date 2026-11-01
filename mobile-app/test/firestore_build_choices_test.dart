// منصة مقاولون — which store each cubit reads and writes through, in the build that names no API.
//
// Every seam since H4 is chosen once per build: the API when the build names one
// (`--dart-define=API_URL=…`), else Firestore. A choice has two arms, and one run of the suite can
// only ever take one of them — so a choice wired to one store for good passes every test in the
// run whose arm it kept. This file is the Firestore half, in the ordinary `flutter test`, which
// names no API. `test/api_build/store_choices.dart` is the API half, in the API build's own run,
// and holds the list of every place `lib/` asks which build it is:
//
//     flutter test --dart-define=API_URL=http://api.invalid test/api_build/store_choices.dart
//
// Each half checks its own build first, so a run that got the wrong one is red rather than green
// about the other build's stores.

import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_config.dart';
import 'package:real_state/data.dart';
import 'package:real_state/logic/moderation/moderator_elevator.dart';
import 'package:real_state/data/api/lead_notices.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/sponsored_ads_writes.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/nafath/nafath_gate.dart';
import 'package:real_state/data/nafath/nafath_start.dart';
import 'package:real_state/data/web_services/users_firestore/app_version_gate.dart';
import 'package:real_state/data/web_services/users_firestore/chat_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/contractor_reviews_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/reviews_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/favourites_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/ideabooks_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/listings_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/moderation_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/properties_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/push_tokens_firestore.dart';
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
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/widgets/moderation/report_sheet.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966552160050';

/// The Firebase session's phone in the SIGNED IN test: not [_phone], so the two answers differ.
const String _uid = '+966552160054';

void main() {
  test('THIS RUN NAMES NO API — or every expectation below would be about the other build', () {
    expect(ApiConfig.enabled, isFalse,
        reason: 'this file is the build without API_URL; the API build\'s choices are test/api_build/store_choices.dart');
  });

  test('USERS: every store is the Firestore one the writes use — the one UsersFirestore, the one ReviewsFirestore', () {
    final UsersCubit cubit = UsersCubit(notificationsFirestore: _Bell());
    _expectStores(cubit.chosenStores, <String, Matcher>{
      'contractorsReads': same(cubit.usersFirestore),
      'ideasReads': same(cubit.usersFirestore),
      'photoUploads': isA<FirebasePhotoUploads>(),
      'requestsWrites': same(cubit.usersFirestore),
      'requestsOwner': same(cubit.usersFirestore),
      'requestsReads': same(cubit.usersFirestore),
      'contractorQuotes': same(cubit.usersFirestore),
      'customerQuotes': same(cubit.usersFirestore),
      'quoteNegotiation': same(cubit.usersFirestore),
      'projectReviews': same(cubit.reviewsFirestore),
      'contractorReviews': isA<FirestoreContractorReviews>(),
      'verification': same(cubit.usersFirestore),
    });
    expect(cubit.verificationNeedsPhoto, isFalse, reason: 'Firebase takes an ask with no photograph, and its form only encourages one');
  });

  test('MODERATOR STEP-UP: the gate sends the code to the elevateModerator callable, as it always has', () {
    expect(buildsElevator(), isA<FirebaseElevator>());
  });

  test('MODERATORS: the tab is the phone list\'s, and a control is drawn for a listed phone stepped up — the API\'s list is not this build\'s', () {
    addTearDown(ModeratorSession.instance.forget);
    const String listed = '+966559020008';
    expect(Moderators.contains(listed), isTrue, reason: 'CONTROL: the number is on the list');
    ModeratorSession.instance.standing(listed: true, elevated: false);
    expect(<bool>[Moderators.drawsTab(listed), Moderators.drawsTab(_uid)], <bool>[true, false]);
    expect(Moderators.canModerate(listed), isFalse, reason: 'not stepped up');
    ModeratorSession.instance.elevatedUntilForTest = DateTime.now().add(const Duration(hours: 1));
    expect(<bool>[Moderators.canModerate(listed), Moderators.canModerate(_uid)], <bool>[true, false]);
  });

  test('LISTINGS, PROPERTIES AND ADS: every store is the one Firestore instance the cubit was built with', () {
    final _Listings listings = _Listings();
    final _Properties properties = _Properties();
    final _Ads ads = _Ads();
    _expectStores(ListingsCubit(listingsFirestore: listings, notificationsFirestore: _Bell()).chosenStores, <String, Matcher>{
      'listingsReads': same(listings),
      'listingsWrites': same(listings),
      'listingsOwner': same(listings),
    });
    _expectStores(PropertiesCubit(propertiesFirestore: properties, notificationsFirestore: _Bell()).chosenStores, <String, Matcher>{
      'propertiesReads': same(properties),
      'propertiesWrites': same(properties),
      'propertiesOwner': same(properties),
    });
    _expectStores(SponsoredCubit(adsFirestore: ads, notificationsFirestore: _Bell()).chosenStores, <String, Matcher>{
      'adsWrites': same(ads),
      'adsOwner': same(ads),
      'adsReads': same(ads),
    });
    final _Bell bell = _Bell();
    _expectStores(NotificationsCubit(notificationsFirestore: bell).chosenStores,
        <String, Matcher>{'inbox': same(bell), 'leads': isA<LeadNoticesFirestore>()});
  });

  test("CHAT: the conversations are Firestore's, by phone, and take photos", () {
    final ChatCubit cubit = ChatCubit();
    addTearDown(cubit.close);
    _expectStores(cubit.chosenStores, <String, Matcher>{'chat': isA<ChatFirestore>()});
    expect(cubit.takesPhotos, isTrue);
  });

  test("AN EMPTY CONTACT NUMBER is the account's on Firestore's pages, which dial it: the forms, asking the cubits, say so", () {
    expect(PropertiesCubit(notificationsFirestore: _Bell()).showsAccountPhoneWithoutContact, isTrue);
    expect(SponsoredCubit(notificationsFirestore: _Bell()).showsAccountPhoneWithoutContact, isTrue);
  });

  test("A RENEWAL is an edit on Firestore, which has no door of its own: «إعادة النشر» sends the advert back with a fresh expiry", () {
    final SponsoredCubit cubit = SponsoredCubit(notificationsFirestore: _Bell());
    expect((cubit.chosenStores['adsWrites']! as SponsoredAdsWrites).renewsByDoor, isFalse);
  });

  test("A STRIP CARD is the whole advert on Firestore, and its views are counted there: the strip opens it as it is", () {
    final SponsoredCubit cubit = SponsoredCubit(notificationsFirestore: _Bell());
    expect(<bool>[cubit.cardsAreWhole, (cubit.chosenStores['adsReads']! as SponsoredAdsFirestore).countsViews], <bool>[true, true]);
  });

  test('SAVED: every shortlist mirrors to its Firestore collection, in the preferences it always used', () {
    for (final (SavedIdStore store, String collection, String key) in <(SavedIdStore, String, String)>[
      (savedContractorsStore, 'saved', 'savedContractors'), (savedGoodsStore, 'savedGoods', 'savedGoods'),
      (savedRequestsStore, 'savedRequests', 'savedRequests'), (savedPropertiesStore, 'savedProperties', 'savedProperties'),
    ]) {
      final Map<String, Object> chosen = store.chosenStores;
      expect(chosen['remote'], isA<FavouritesFirestore>().having((FavouritesFirestore f) => f.collection, 'collection', collection), reason: key);
      expect(chosen['prefsKey'], key, reason: 'a Firebase build lost the list it already holds');
      expect((chosen['remote']! as FavouritesFirestore).keepsUnsentWrites, isTrue,
          reason: "the SDK keeps a failed write and sends it later, so the store keeps no marks of its own ($key)");
    }
  });

  test('SAVED, AT LOAD: a Firebase build keeps every id it holds — a phone and a `phone|date` are its own', () async {
    const List<String> held = <String>['+966500000001', '+966500000001|2026-01-01 10:00:00.000'];
    SharedPreferences.setMockInitialValues(<String, Object>{'savedContractors': held});
    savedContractorsStore.clearInMemory();
    await savedContractorsStore.load();
    expect(savedContractorsStore.all, held, reason: 'a Firebase build dropped ids it wrote itself');
  });

  test('BLOCKED: the list is mirrored to Firestore under the phone, and filtered here — in the preferences it always used', () {
    final Map<String, Object> chosen = BlockedUsers.instance.chosenStores;
    expect(chosen['remote'], isA<ModerationFirestore>());
    expect(BlockedUsers.instance.serverHoldsTheList, isFalse, reason: 'a Firebase build filters by its own copy');
    expect(chosen['prefsKey'], 'blockedPhones', reason: 'a Firebase build lost the list it already holds');
  });

  test('BLOCKED, AT LOAD: a Firebase build keeps every phone it holds', () async {
    const List<String> held = <String>['+966500000001', '+966500000002'];
    SharedPreferences.setMockInitialValues(<String, Object>{'blockedPhones': held});
    BlockedUsers.instance.clearInMemory();
    await BlockedUsers.instance.load();
    expect(BlockedUsers.instance.all, held, reason: 'a Firebase build dropped phones it wrote itself');
  });

  test('REPORTS: a report is filed into Firestore\'s reports, by phone, as it always was', () {
    expect(reportFilerForBuild(), isA<ModerationFirestore>());
  });

  test('IDEABOOKS: the shelf mirrors to Firestore, under the ids the device mints as it always has', () {
    final Object remote = ideabooksStore.chosenStores['remote']!;
    expect(remote, isA<IdeabooksFirestore>());
    expect((remote as IdeabooksFirestore).keysAreApiIds, isFalse);
  });

  test('PUSH: the device token is filed in Firestore, under the phone', () {
    _expectStores(PushService.instance.chosenStores, <String, Matcher>{'tokenSink': isA<PushTokensFirestore>()});
  });

  test('SIGN-IN: no API client is built, and whether a number has an account is Firestore\'s answer', () async {
    final AuthCubit cubit = AuthCubit(notificationsFirestore: _Bell());
    final _Users users = _Users();
    cubit.usersFirestore = users;
    expect(await cubit.checkUserExistanceFromCubit(_phone), isTrue);
    expect(users.asked, <String>['checkUserExistance $_phone']);
    // The pages' two questions are that answer, each asked of Firestore: the number has an account, and it is taken.
    users.asked.clear();
    expect(<bool>[await cubit.accountAssumedBeforeCode(_phone), await cubit.numberTakenBeforeCode(_phone)], <bool>[true, true]);
    expect(users.asked, <String>['checkUserExistance $_phone', 'checkUserExistance $_phone']);
    expect(<Object?>[cubit.authApi, cubit.meApi, cubit.placesApi, cubit.tradesApi], <Object?>[null, null, null, null]);
    await cubit.close();
  });

  test('VERSION GATE: the launch check reads Firestore\'s config/appVersion, and builds no API client', () {
    expect(AppVersionGate.chooseSource(), isA<FirestoreAppVersionSource>());
  });

  test('DELETE ACCOUNT: the Firestore build deletes through the deleteAccount function, in one step, with no code', () {
    expect(AccountDeletion.choose(), isA<FunctionsAccountDeletion>());
  });

  test('NAFATH GATE: the screens read Firestore\'s config/nafath, and build no API client', () {
    expect(NafathConfig.chooseSource(), isA<FirestoreNafathGateSource>());
  });

  test('REVIEW REPLY: the Firestore build answers a review on its own document, and leaves the reviewer\'s notice to the page', () async {
    final _Reviews reviews = _Reviews();
    final UsersCubit cubit = UsersCubit(notificationsFirestore: _Bell());
    // The store the build chooses is pinned above (USERS); here it is the one the reply goes through.
    cubit.contractorReviews = FirestoreContractorReviews(users: cubit.usersFirestore, reviews: reviews, customerPhone: () => '');
    await cubit.replyToRatingFromCubit(reviewId: '+966552160050|2026-10-01', reply: 'شكرًا');
    expect(reviews.replied, <String>['+966552160050|2026-10-01 شكرًا']);
    expect(cubit.replyTellsReviewer, isFalse);
    await cubit.close();
  });

  test('NAFATH START: the Firestore build starts a verification through the nafathStart function, as it always has', () {
    expect(NafathStart.choose(), isA<FunctionsNafathStart>());
  });

  test('SIGN-IN: asking whether sign-in is the API\'s answers no, and builds nothing', () async {
    final AuthCubit cubit = AuthCubit(notificationsFirestore: _Bell());
    expect(cubit.apiSignIn, isFalse);
    expect(<Object?>[cubit.authApi, cubit.meApi, cubit.placesApi, cubit.tradesApi], <Object?>[null, null, null, null]);
    await cubit.close();
  });

  test('SIGN-IN: a number with no account is Firestore\'s "no" to both questions — sign-in not assumed, sign-up open', () async {
    // The other polarity of the test above: with only a "yes" from Firestore, a question that asked and then
    // answered "yes" anyway was green — and on this build it would refuse every new number at sign-up.
    final AuthCubit cubit = AuthCubit(notificationsFirestore: _Bell());
    final _Users users = _Users(exists: false);
    cubit.usersFirestore = users;
    expect(<bool>[await cubit.accountAssumedBeforeCode(_phone), await cubit.numberTakenBeforeCode(_phone)], <bool>[false, false]);
    expect(users.asked, <String>['checkUserExistance $_phone', 'checkUserExistance $_phone']);
    await cubit.close();
  });

  test('SIGN-IN: a resend asks the Firebase function for the code, and builds no API client', () async {
    // The function's answer is given here, so no request leaves the run.
    final List<http.Request> sent = <http.Request>[];
    final AuthCubit cubit = AuthCubit(notificationsFirestore: _Bell());
    final String? error = await http.runWithClient(
      () => cubit.resendCodeTo(_phone),
      () => MockClient((http.Request request) async {
        sent.add(request);
        return http.Response(jsonEncode(<String, Object?>{'success': true, 'mode': 'code'}), 200);
      }),
    );
    expect(error, isNull, reason: 'a code is on its way');
    expect(<Object?>[sent.single.url.host, sent.single.url.path, jsonDecode(sent.single.body)],
        <Object?>['us-central1-mokawlon-2c4da.cloudfunctions.net', '/requestOtp', <String, Object?>{'phone': _phone, 'channel': 'whatsapp'}]);
    expect(<Object?>[cubit.authApi, cubit.meApi, cubit.placesApi, cubit.tradesApi], <Object?>[null, null, null, null]);
    await cubit.close();
  });

  test('PROFILE: the signed-in account is its users/{phone} document, and no B1 client is built', () async {
    final UsersCubit cubit = UsersCubit(notificationsFirestore: _Bell());
    final _Users users = _Users();
    cubit.usersFirestore = users;
    isGuestUser = false;
    final UserModel? me = await cubit.getCurrentUserData(_phone);
    expect(me?.phone, _phone);
    expect(users.asked, <String>['gettUserDataByPhone $_phone']);
    expect(cubit.meApi, isNull);
    await cubit.close();
  });

  test('SIGNED IN: the forms ask the Firebase session, never the stored phone a rule cannot see', () {
    // Every write this build makes is checked against `request.auth.uid`, so the gate asks the
    // session the rules ask. A unit test has no Firebase app, so the session answers through the
    // seam, with a phone that is not the stored one: a getter that read the stored phone, or that
    // asked the session and ignored its answer, is red here.
    final String? Function() session = SignedIn.firebasePhone;
    addTearDown(() {
      SignedIn.firebasePhone = session;
      userPhone = null;
    });
    userPhone = _phone;
    SignedIn.firebasePhone = () => _uid;
    expect(SignedIn.phone, _uid);
    SignedIn.firebasePhone = () => null;
    expect(SignedIn.phone, '', reason: 'no Firebase session is nobody, whatever the stored phone says');
    SignedIn.firebasePhone = () => throw StateError('no Firebase app');
    expect(SignedIn.phone, '', reason: 'never throws: a form restores its draft in initState');
  });
}

/// Each seam's store against its matcher, by name, so a red names the seam — and the seams
/// themselves against the list written here, so a store the getter gains without a line here is
/// red. A store the cubit gains without the getter gaining it is the API half's list to catch: it
/// counts every place `lib/` asks which build it is.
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

/// Records the replies the Firestore build writes, without a Firestore.
class _Reviews extends ReviewsFirestore {
  final List<String> replied = <String>[];

  @override
  Future<void> replyToReview({required String reviewId, required String reply}) async => replied.add('$reviewId $reply');
}

/// Answers the two questions a signed-in account asks of Firestore on this build, and records
/// them — so each test can say Firestore WAS asked here, and the API half that it was not.
class _Users extends UsersFirestore {
  _Users({this.exists = true});

  /// Firestore's answer to whether the number has an account.
  final bool exists;
  final List<String> asked = <String>[];

  @override
  Future<bool> checkUserExistance(String phone) async {
    asked.add('checkUserExistance $phone');
    return exists;
  }

  @override
  Future<UserModel> gettUserDataByPhone(String phone) async {
    asked.add('gettUserDataByPhone $phone');
    return UserModel.fromJson(<String, dynamic>{'phone': phone, 'name': 'مقاول'});
  }
}
