import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/logic/users_cubit/goods_dedupe.dart';

/// Covers [GoodsDedupe], which collapses reposts out of the goods feed.
///
/// The feed is ordered newest-first, so the copy that survives is the newest —
/// these tests admit listings in that order and assert on which ones get in.
GoodModel _good({
  String name = 'مقاولات عامه جده مكه',
  String phone = '+966500000001',
  String date = '2026-08-20 10:00:00.000',
}) {
  return GoodModel(
    name: name,
    date: date,
    phone: phone,
    comment: '',
    price: '120',
    user: 'بائع',
    wasLargeEquipment: false,
    location: 'جدة',
    imagesUrl: '',
  );
}

void main() {
  late GoodsDedupe dedupe;

  setUp(() => dedupe = GoodsDedupe());

  test('the first listing is admitted', () {
    expect(dedupe.admit(_good()), isTrue);
  });

  test('the same seller reposting the same title is collapsed', () {
    // The real case this exists for: one Jeddah contractor held five of the
    // newest twenty-five slots with this exact title.
    expect(dedupe.admit(_good(date: '2026-03-22 17:09:37.000')), isTrue);
    expect(dedupe.admit(_good(date: '2026-02-18 09:00:00.000')), isFalse);
    expect(dedupe.admit(_good(date: '2026-01-21 09:00:00.000')), isFalse);
    expect(dedupe.seenCount, 1);
  });

  test('two sellers with the same title both stay', () {
    // Collapsing on title alone would hide a competitor's stock rather than a
    // repost, which is the opposite of what this is for.
    expect(dedupe.admit(_good(name: 'حديد تسليح')), isTrue);
    expect(
      dedupe.admit(_good(name: 'حديد تسليح', phone: '+966500000002')),
      isTrue,
    );
  });

  test('one seller with two different titles keeps both', () {
    expect(dedupe.admit(_good(name: 'حديد تسليح')), isTrue);
    expect(dedupe.admit(_good(name: 'أسمنت')), isTrue);
  });

  test('a retyped repost with different spacing is still a repost', () {
    // Reposts are retyped, not copied, so an exact-string match would catch
    // almost none of them.
    expect(dedupe.admit(_good(name: 'مقاولات عامه')), isTrue);
    expect(dedupe.admit(_good(name: '  مقاولات   عامه ')), isFalse);
  });

  test('case is folded, for the listings written in Latin script', () {
    expect(dedupe.admit(_good(name: 'Steel Rebar')), isTrue);
    expect(dedupe.admit(_good(name: 'steel rebar')), isFalse);
  });

  test('untitled listings are never collapsed into each other', () {
    // An empty key would make every untitled listing by one seller a duplicate
    // of the first. That is a data-quality problem, not a repost.
    expect(dedupe.admit(_good(name: '')), isTrue);
    expect(dedupe.admit(_good(name: '   ')), isTrue);
    expect(dedupe.seenCount, 0);
  });

  test('clear starts a fresh list', () {
    // What a pull-to-refresh and a filter change both do: the list is emptied,
    // so what it has already shown must be forgotten with it, or the refreshed
    // page comes back missing everything the previous one held.
    expect(dedupe.admit(_good()), isTrue);
    dedupe.clear();
    expect(dedupe.admit(_good()), isTrue);
  });
}
