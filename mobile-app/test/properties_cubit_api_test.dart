// The properties cubit through the API's seams (H4e-2, H4e-3): the database rings the moderators
// there, so the cubit does not; the server's refusal lands by its code; «عقاراتي» and one of mine
// whole come through the owner seam, with the uploads paired for the form.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_states.dart';
import 'package:real_state/data/api/page.dart';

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
  /// The cursor G12 names for its next page; null at its end.
  String? next;
  /// Each cursor the cubit sent, in order.
  final List<PageCursor?> cursors = <PageCursor?>[];
  @override
  Future<PropertiesPage> fetchByOwner(String phone, {startAfter, int? limit, String? deal}) async {
    cursors.add(startAfter);
    return PropertiesPage(properties: mine, cursor: next == null ? null : PageCursor(next!), exhausted: next == null);
  }
  @override
  Future<Property?> fetchMineDetail(String id, {required String phone}) async => detail;
}

Future<void> _settle() => Future<void>.delayed(Duration.zero);

void main() {
  test('H4h-1: the advertiser\'s own actions go through the writes — pause, close the deal, delete — Firestore not asked; a lapsed licence lands by its name (API)', () async {
    final _ApiWrites api = _ApiWrites();
    final PropertiesCubit cubit = PropertiesCubit(propertiesWrites: api, propertiesOwner: _Owner());
    cubit.bind(_owner);
    expect(await cubit.setOwnerFlags(property: _one(id: 'P1'), dealStatus: PropertyDealStatus.closed), isTrue);
    expect(await cubit.setOwnerFlags(property: _one(id: 'P1'), isActive: false), isTrue);
    expect(api.flags, <String>['P1|null|closed', 'P1|false|null']);
    expect(await cubit.deleteProperty(_one(id: 'P1')), isTrue);
    expect(api.deleted, <String>['P1']);
    final PropertiesCubit lapsed = PropertiesCubit(
        propertiesWrites: _ApiWrites(refuse: const ApiException(422, 'licence_expired', extra: <String, dynamic>{'field': 'adLicenseExpiry'})),
        propertiesOwner: _Owner());
    lapsed.bind(_owner);
    expect(await lapsed.setOwnerFlags(property: _one(id: 'P1'), isActive: true), isFalse);
    expect((lapsed.state as PropertiesActionFailureState).error, 'licence_expired');
  });

  test('through the API the database tells the moderators, so the cubit does not; through Firestore it still does (API)', () async {
    final _ApiWrites api = _ApiWrites();
    final PropertiesCubit viaApi = PropertiesCubit(propertiesWrites: api, propertiesOwner: _Owner());
    viaApi.bind(_owner);
    expect(await viaApi.publish(_one(uploadIds: const <String?>[_u1, _u1, _u1])), 'P1');
    await _settle();
    expect(viaApi.state, isA<PropertiesActionSuccessState>());
    expect(api.published.single.uploadIds.length, 3, reason: 'the uploads ride the property to the writes');
    expect(await viaApi.resubmit(_one(id: 'P1')), isTrue);
    await _settle();
    expect(api.updated.length, 1);
  });

  test('the server\'s refusals land as their code or reason, which the form turns into a sentence', () async {
    Future<String> refusedWith(ApiException e) async {
      final PropertiesCubit cubit = PropertiesCubit(propertiesWrites: _ApiWrites(refuse: e), propertiesOwner: _Owner());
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
        propertiesWrites: _ApiWrites(),
        propertiesOwner: _Owner(mine: <Property>[_one(id: 'p1'), _one(id: 'p2')], detail: _one(id: 'p1', uploadIds: const <String?>[_u1, null, null])));
    cubit.bind(_owner);
    await cubit.loadMine(reset: true);
    expect((cubit.state as PropertiesMineState).properties.map((Property p) => p.id), <String>['p1', 'p2']);
    final Property whole = (await cubit.mineDetail('p1'))!;
    expect(PickedPhoto.paired(whole.images, whole.uploadIds).map((PickedPhoto p) => p.uploadId), <String?>[_u1, null, null]);
  });

  test('MINE-CURSOR: «عقاراتي» reads its next page by the cursor G12 named, and a refresh after paging reads the first page, '
      'sending no cursor', () async {
    final _Owner owner = _Owner(mine: <Property>[_one(id: 'p1')])..next = 'k1';
    final PropertiesCubit cubit = PropertiesCubit(propertiesWrites: _ApiWrites(), propertiesOwner: owner);
    cubit.bind(_owner);
    await cubit.loadMine(reset: true);
    await cubit.loadMine(more: true);
    await cubit.loadMine(reset: true);
    expect(owner.cursors.map((PageCursor? c) => c?.token).toList(), <Object?>[null, 'k1', null],
        reason: 'a refresh that sent the last page\'s cursor would draw page two as the top of «عقاراتي»');
  });

  // R22-W13-1: since 0347 an edit that changed nothing keeps the status it had, and G8 answers it. The cubit put
  // the draft — pending — in «عقاراتي» and said «تم إرسال التعديل للمراجعة» whatever the answer; now a kept status keeps
  // the row as it was and says so, and a changed edit is sent back as before (the control).
  test('AN EDIT THAT CHANGED NOTHING: the advertisement keeps its status, «عقاراتي» keeps its row, and the success says so', () async {
    for (final PropertyStatus kept in <PropertyStatus>[PropertyStatus.approved, PropertyStatus.rejected]) {
      final _ApiWrites api = _ApiWrites()..answer = kept;
      final PropertiesCubit cubit = PropertiesCubit(propertiesWrites: api, propertiesOwner: _Owner());
      cubit.bind(_owner);
      final Property was = Property.fromJson(<String, dynamic>{..._one().toJson(), 'status': kept.name}, id: 'P1');
      cubit.mine.add(was);
      expect(await cubit.resubmit(_one(id: 'P1')), isTrue);
      expect(<Object?>[cubit.mine.length, identical(cubit.mine.single, was), cubit.mine.single.status], <Object?>[1, true, kept],
          reason: '$kept');
      expect((cubit.state as PropertiesActionSuccessState).message, 'لم يتغيّر شيء في الإعلان، فبقي كما كان', reason: '$kept');
    }

    final _ApiWrites api = _ApiWrites();
    final PropertiesCubit cubit = PropertiesCubit(propertiesWrites: api, propertiesOwner: _Owner());
    cubit.bind(_owner);
    cubit.mine.add(Property.fromJson(<String, dynamic>{..._one().toJson(), 'status': 'approved'}, id: 'P1'));
    final Property edited = _one(id: 'P1');
    expect(await cubit.resubmit(edited), isTrue);
    expect(<Object?>[identical(cubit.mine.single, edited), cubit.mine.single.status], <Object?>[true, PropertyStatus.pending]);
    expect((cubit.state as PropertiesActionSuccessState).message, 'تم إرسال التعديل للمراجعة');
  });
}
