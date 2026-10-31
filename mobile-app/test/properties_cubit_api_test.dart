// The properties cubit through the API's seams (H4e-2, H4e-3): the database rings the moderators
// there, so the cubit does not; the server's refusal lands by its code; «عقاراتي» and one of mine
// whole come through the owner seam, with the uploads paired for the form.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/properties_firestore.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_states.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _owner = '+966552170078';
const String _u1 = '01a0c1d2-0000-7000-8000-000000000001';

Property _one({String id = '', List<String?> uploadIds = const <String?>[]}) => Property.fromJson(<String, dynamic>{
      'ownerPhone': _owner, 'ownerName': 'معلن', 'title': 'فيلا واسعة في حي النرجس', 'description': 'أربع غرف ومجلس',
      'contactPhone': '0552170078', 'advertiserRole': 'owner', 'propertyType': 'villa', 'offerType': 'sale',
      'city': 'الرياض', 'district': 'النرجس', 'area': 400, 'price': 1800000,
      'images': <String>['https://x/a.webp', 'https://x/b.webp', 'https://x/c.webp'],
      'adLicenseNumber': '7000012345', 'adLicenseExpiry': '2027-09-24 00:00:00.000',
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'pending', 'isActive': true,
    }, id: id, uploadIds: uploadIds);

class _ApiWrites implements PropertiesWrites {
  _ApiWrites({this.refuse});
  final ApiException? refuse;
  final List<Property> published = <Property>[];
  final List<Property> updated = <Property>[];
  @override
  bool get moderatorsAreTold => true;
  @override
  bool get showsAccountPhoneWithoutContact => false;
  @override
  Future<String> publish(Property p) async { if (refuse != null) throw refuse!; published.add(p); return 'P${published.length}'; }
  /// The status G8 answers an edit with: pending, unless a test says the save changed nothing.
  PropertyStatus answer = PropertyStatus.pending;
  @override
  Future<PropertyStatus> updateContent(Property p) async { if (refuse != null) throw refuse!; updated.add(p); return answer; }
  final List<String> flags = <String>[];
  final List<String> deleted = <String>[];
  @override
  Future<void> setOwnerFlags({required String id, bool? isActive, PropertyDealStatus? dealStatus}) async {
    if (refuse != null) throw refuse!;
    flags.add('$id|$isActive|${dealStatus?.name}');
  }
  @override
  Future<void> delete(String id) async { if (refuse != null) throw refuse!; deleted.add(id); }
}

class _Owner implements PropertiesOwnerReads {
  _Owner({this.mine = const <Property>[], this.detail});
  final List<Property> mine;
  final Property? detail;
  @override
  Future<PropertiesPage> fetchByOwner(String phone, {startAfter, int? limit}) async =>
      PropertiesPage(properties: mine, cursor: null, exhausted: true);
  @override
  Future<Property?> fetchMineDetail(String id, {required String phone}) async => detail;
}

class _Firestore implements PropertiesFirestore {
  final List<Property> published = <Property>[];
  /// The moderator's takedown, which stays here on every build (H4h-1).
  final List<String> deleted = <String>[];
  @override
  Future<void> delete(String id) async { deleted.add(id); }
  @override
  bool get moderatorsAreTold => false;
  @override
  Future<String> publish(Property p) async { published.add(p); return 'F${published.length}'; }
  @override
  Future<PropertyStatus> updateContent(Property p) async => PropertyStatus.pending;
  @override
  Future<PropertiesPage> fetchByOwner(String phone, {startAfter, int? limit}) => throw StateError('Firestore was asked for «عقاراتي» on the API path');
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Bell implements NotificationsFirestore {
  int rang = 0;
  @override
  Future<int> createEventForMany({required Iterable<String> recipients, required dynamic event, String? excludePhone}) async { rang++; return recipients.length; }
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<void> _settle() => Future<void>.delayed(Duration.zero);

void main() {
  test('H4h-1: the advertiser\'s own actions go through the writes — pause, close the deal, delete — Firestore not asked; a lapsed licence lands by its name', () async {
    final _ApiWrites api = _ApiWrites();
    final _Firestore fs = _Firestore();
    final PropertiesCubit cubit = PropertiesCubit(propertiesFirestore: fs, propertiesWrites: api, propertiesOwner: _Owner(), notificationsFirestore: _Bell());
    cubit.bind(_owner);
    expect(await cubit.setOwnerFlags(property: _one(id: 'P1'), dealStatus: PropertyDealStatus.closed), isTrue);
    expect(await cubit.setOwnerFlags(property: _one(id: 'P1'), isActive: false), isTrue);
    expect(api.flags, <String>['P1|null|closed', 'P1|false|null']);
    expect(await cubit.deleteProperty(_one(id: 'P1')), isTrue);
    expect(<List<String>>[api.deleted, fs.deleted], <List<String>>[<String>['P1'], <String>[]]);
    // THE MODERATOR'S TAKEDOWN stays where the queue is read — Firestore — and never reaches G10.
    expect(await cubit.deleteProperty(_one(id: 'fsQueueId'), asModerator: true), isTrue);
    expect(<List<String>>[api.deleted, fs.deleted], <List<String>>[<String>['P1'], <String>['fsQueueId']]);
    final PropertiesCubit lapsed = PropertiesCubit(
        propertiesFirestore: _Firestore(), propertiesWrites: _ApiWrites(refuse: const ApiException(422, 'licence_expired', extra: <String, dynamic>{'field': 'adLicenseExpiry'})),
        propertiesOwner: _Owner(), notificationsFirestore: _Bell());
    lapsed.bind(_owner);
    expect(await lapsed.setOwnerFlags(property: _one(id: 'P1'), isActive: true), isFalse);
    expect((lapsed.state as PropertiesActionFailureState).error, 'licence_expired');
  });

  test('through the API the database tells the moderators, so the cubit does not; through Firestore it still does', () async {
    final _ApiWrites api = _ApiWrites();
    final _Bell apiBell = _Bell();
    final PropertiesCubit viaApi = PropertiesCubit(propertiesFirestore: _Firestore(), propertiesWrites: api, propertiesOwner: _Owner(), notificationsFirestore: apiBell);
    viaApi.bind(_owner);
    expect(await viaApi.publish(_one(uploadIds: const <String?>[_u1, _u1, _u1])), 'P1');
    await _settle();
    expect(viaApi.state, isA<PropertiesActionSuccessState>());
    expect(api.published.single.uploadIds.length, 3, reason: 'the uploads ride the property to the writes');
    expect(await viaApi.resubmit(_one(id: 'P1')), isTrue);
    await _settle();
    expect(<int>[api.updated.length, apiBell.rang], <int>[1, 0]);

    final _Firestore fs = _Firestore();
    final _Bell fsBell = _Bell();
    final PropertiesCubit viaFirestore = PropertiesCubit(propertiesFirestore: fs, notificationsFirestore: fsBell);
    viaFirestore.bind(_owner);
    expect(await viaFirestore.publish(_one()), 'F1');
    await _settle();
    expect(fsBell.rang, 1);
  });

  test('the server\'s refusals land as their code or reason, which the form turns into a sentence', () async {
    Future<String> refusedWith(ApiException e) async {
      final PropertiesCubit cubit = PropertiesCubit(propertiesFirestore: _Firestore(), propertiesWrites: _ApiWrites(refuse: e), propertiesOwner: _Owner(), notificationsFirestore: _Bell());
      cubit.bind(_owner);
      expect(await cubit.publish(_one()), isNull);
      return (cubit.state as PropertiesActionFailureState).error;
    }
    expect(await refusedWith(const ApiException(422, 'licence_expired', extra: <String, dynamic>{'field': 'adLicenseExpiry'})), 'licence_expired');
    expect(await refusedWith(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'offer_not_for_type'})), 'offer_not_for_type');
    expect(await refusedWith(const ApiException(403, 'forbidden', extra: <String, dynamic>{'reason': 'nafath_required'})), 'nafath_required');
  });

  test('«عقاراتي» comes through the owner seam, Firestore not asked; one of mine whole pairs the uploads for the form', () async {
    final PropertiesCubit cubit = PropertiesCubit(
        propertiesFirestore: _Firestore(), propertiesWrites: _ApiWrites(),
        propertiesOwner: _Owner(mine: <Property>[_one(id: 'p1'), _one(id: 'p2')], detail: _one(id: 'p1', uploadIds: const <String?>[_u1, null, null])),
        notificationsFirestore: _Bell());
    cubit.bind(_owner);
    await cubit.loadMine(reset: true);
    expect((cubit.state as PropertiesMineState).properties.map((Property p) => p.id), <String>['p1', 'p2']);
    final Property whole = (await cubit.mineDetail('p1'))!;
    expect(PickedPhoto.paired(whole.images, whole.uploadIds).map((PickedPhoto p) => p.uploadId), <String?>[_u1, null, null]);
  });

  // R22-W13-1: since 0347 an edit that changed nothing keeps the status it had, and G8 answers it. The cubit put
  // the draft — pending — in «عقاراتي» and said «تم إرسال التعديل للمراجعة» whatever the answer; now a kept status keeps
  // the row as it was and says so, and a changed edit is sent back as before (the control).
  test('AN EDIT THAT CHANGED NOTHING: the advertisement keeps its status, «عقاراتي» keeps its row, and the success says so', () async {
    for (final PropertyStatus kept in <PropertyStatus>[PropertyStatus.approved, PropertyStatus.rejected]) {
      final _ApiWrites api = _ApiWrites()..answer = kept;
      final PropertiesCubit cubit = PropertiesCubit(propertiesFirestore: _Firestore(), propertiesWrites: api, propertiesOwner: _Owner(), notificationsFirestore: _Bell());
      cubit.bind(_owner);
      final Property was = Property.fromJson(<String, dynamic>{..._one().toJson(), 'status': kept.name}, id: 'P1');
      cubit.mine.add(was);
      expect(await cubit.resubmit(_one(id: 'P1')), isTrue);
      expect(<Object?>[cubit.mine.length, identical(cubit.mine.single, was), cubit.mine.single.status], <Object?>[1, true, kept],
          reason: '$kept');
      expect((cubit.state as PropertiesActionSuccessState).message, 'لم يتغيّر شيء في الإعلان، فبقي كما كان', reason: '$kept');
    }

    final _ApiWrites api = _ApiWrites();
    final PropertiesCubit cubit = PropertiesCubit(propertiesFirestore: _Firestore(), propertiesWrites: api, propertiesOwner: _Owner(), notificationsFirestore: _Bell());
    cubit.bind(_owner);
    cubit.mine.add(Property.fromJson(<String, dynamic>{..._one().toJson(), 'status': 'approved'}, id: 'P1'));
    final Property edited = _one(id: 'P1');
    expect(await cubit.resubmit(edited), isTrue);
    expect(<Object?>[identical(cubit.mine.single, edited), cubit.mine.single.status], <Object?>[true, PropertyStatus.pending]);
    expect((cubit.state as PropertiesActionSuccessState).message, 'تم إرسال التعديل للمراجعة');
  });
}
