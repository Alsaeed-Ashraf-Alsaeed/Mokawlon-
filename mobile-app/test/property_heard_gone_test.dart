// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// WHAT THE PROPERTY READ HEARD (pathwalk, 9 Dec 2026; goods' note): [PropertiesCubit.heardGone] tells the server's «no such advert»
// (fetchById's null, its 404) from a read that FAILED, which [PropertiesCubit.loadById] answers with the same null. The page drawn live
// takes «مراسلة» away on the first and keeps it on the second. Per advert: a 404 of one says nothing of another.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _a = '01a1cfd3-2f24-73e0-aa5c-e3ba08f3ca01';
const String _b = '01a1cfd3-2f24-73e0-aa5c-e3ba08f3ca02';

Property _ad(String id) => Property(
      id: id, title: 'شقة', ownerPhone: '', ownerName: 'السعيد', date: '2999-01-01', propertyType: 'apartment',
      dealStatus: PropertyDealStatus.available, status: PropertyStatus.approved, expiresAt: '2999-01-01',
    );

/// The public read: per advert, the advert, nothing (the 404), or a failure.
class _Reads implements PropertiesReads {
  final Map<String, Object?> answer = <String, Object?>{};

  @override
  Future<Property?> fetchById(String id) async {
    final Object? a = answer[id];
    if (a is Exception) throw a;
    return a as Property?;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  test('a 404 is heard as gone; a failure, an answer, and an advert never read are not; and each advert has its own word', () async {
    final _Reads reads = _Reads();
    final PropertiesCubit cubit = PropertiesCubit(propertiesReads: reads);
    addTearDown(cubit.close);

    expect(cubit.heardGone(_a), isFalse, reason: 'never read');

    reads.answer[_a] = _ad(_a);
    expect(await cubit.loadById(_a), isNotNull, reason: 'CONTROL: the read answered');
    expect(cubit.heardGone(_a), isFalse);

    reads.answer[_a] = null;
    expect(await cubit.loadById(_a), isNull);
    expect(cubit.heardGone(_a), isTrue, reason: 'the server said no such advert');
    expect(cubit.heardGone(_b), isFalse, reason: 'of THAT advert only');

    reads.answer[_b] = const ApiException(503, 'unavailable');
    expect(await cubit.loadById(_b), isNull, reason: 'CONTROL: a failure reads as null too');
    expect(cubit.heardGone(_b), isFalse, reason: 'a failed read is not a closed advert');

    reads.answer[_a] = _ad(_a);
    expect(await cubit.loadById(_a), isNotNull);
    expect(cubit.heardGone(_a), isFalse, reason: 'found again (reopened): no longer gone');
  });
}
