import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/logic/ideas/ideabooks_store.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// A Firebase Storage download URL of the shape `Storage.uploadImage` produces.
String storageUrl(String objectId) =>
    'https://firebasestorage.googleapis.com/v0/b/mokawlon.appspot.com/o/'
    'images%2F$objectId?alt=media&token=abc-123';

UserModel contractor({
  String phone = '+966500000001',
  String name = 'مقاول',
  String location = 'الرياض',
  bool wasCustomer = false,
  List<dynamic> services = const <dynamic>['نجار', 'مبلط'],
  List<dynamic> projects = const <dynamic>[],
}) {
  return UserModel(
    name: name,
    location: location,
    date: '2026-08-20 10:00:00.000',
    serial: '',
    services: List<dynamic>.from(services),
    comments: <dynamic>[],
    phone: phone,
    stars: '5',
    wasCustomer: wasCustomer,
    jobsDone: <dynamic>[],
    assessments: <dynamic>[],
    imageUrl: '',
    hourlyRate: '',
    goods: <dynamic>[],
    projects: List<dynamic>.from(projects),
  );
}

Map<String, dynamic> project(String objectId, {String name = 'مطبخ'}) =>
    <String, dynamic>{
      'name': name,
      'date': '2026-08-2$objectId 10:00:00.000',
      'comment': 'تشطيب كامل',
      'imageUrl': storageUrl('t2_$objectId.webp'),
    };

IdeaPhoto photo(String objectId) => IdeaPhoto(
      imageUrl: storageUrl('t2_$objectId.webp'),
      title: 'مطبخ',
      note: '',
      contractorPhone: '+966500000001',
      contractorName: 'مقاول',
      contractorImageUrl: '',
      contractorLocation: 'الرياض',
      trades: const <String>['نجار'],
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    Ideabooks.instance.clearInMemory();
    await Ideabooks.instance.load();
  });

  group('IdeaPhoto identity', () {
    test('is the stored object name, not the contractor and a timestamp', () {
      // Two projects published in the same millisecond — which a double-tap
      // produces — must not collide, and the same photo must be recognised
      // across sessions and devices.
      expect(IdeaPhoto.idFor(storageUrl('t2_abc.webp')), 't2_abc.webp');
      expect(
        IdeaPhoto.idFor(storageUrl('t2_abc.webp')),
        IdeaPhoto.idFor(storageUrl('t2_abc.webp')),
      );
      expect(
        IdeaPhoto.idFor(storageUrl('t2_abc.webp')),
        isNot(IdeaPhoto.idFor(storageUrl('t2_def.webp'))),
      );
    });

    test('falls back to a stable hash for a non-Firebase URL', () {
      const String url = 'https://example.com/photo.jpg';
      expect(IdeaPhoto.idFor(url), isNotEmpty);
      expect(IdeaPhoto.idFor(url), IdeaPhoto.idFor(url));
      // A leading '-' would read as a typo in an id.
      expect(IdeaPhoto.idFor(url).startsWith('-'), isFalse);
    });
  });

  group('IdeaPhoto.fromContractor', () {
    test('projects a portfolio into photos carrying their contractor', () {
      final List<IdeaPhoto> photos = IdeaPhoto.fromContractor(contractor(
        projects: <dynamic>[project('1'), project('2')],
      ));

      expect(photos.length, 2);
      expect(photos.first.contractorName, 'مقاول');
      expect(photos.first.contractorLocation, 'الرياض');
      expect(photos.first.trades, <String>['نجار', 'مبلط']);
    });

    test('orders newest work first', () {
      final List<IdeaPhoto> photos = IdeaPhoto.fromContractor(contractor(
        projects: <dynamic>[project('1'), project('3'), project('2')],
      ));
      expect(
        photos.map((IdeaPhoto p) => p.date).toList(),
        <String>[
          '2026-08-23 10:00:00.000',
          '2026-08-22 10:00:00.000',
          '2026-08-21 10:00:00.000',
        ],
      );
    });

    test('skips portfolio rows with no photo', () {
      // The add-project sheet allows a project with only a name, and a tile
      // with nothing in it is worse than one fewer tile.
      final List<IdeaPhoto> photos = IdeaPhoto.fromContractor(contractor(
        projects: <dynamic>[
          project('1'),
          <String, dynamic>{'name': 'بلا صورة', 'imageUrl': '', 'date': ''},
        ],
      ));
      expect(photos.length, 1);
    });

    test('drops a photo published twice in one portfolio', () {
      final List<IdeaPhoto> photos = IdeaPhoto.fromContractor(contractor(
        projects: <dynamic>[project('1'), project('1')],
      ));
      expect(photos.length, 1);
    });

    test('a customer account contributes nothing', () {
      final List<IdeaPhoto> photos = IdeaPhoto.fromContractor(contractor(
        wasCustomer: true,
        projects: <dynamic>[project('1')],
      ));
      expect(photos, isEmpty);
    });

    test('survives a malformed projects array', () {
      // Firestore documents are not schema-checked, and one bad row must not
      // take down the whole gallery.
      final List<IdeaPhoto> photos = IdeaPhoto.fromContractor(contractor(
        projects: <dynamic>['نص', 42, null, project('1')],
      ));
      expect(photos.length, 1);
    });
  });

  group('IdeaPhoto filters', () {
    test('an absent trade matches everything', () {
      // Contractors who never filled in "الخدمات التي أقدمها" must not vanish
      // out of the unfiltered gallery.
      expect(photo('a').matchesTrade(null), isTrue);
      expect(photo('a').matchesTrade(''), isTrue);
    });

    test('a trade matches through Arabic folding and stray whitespace', () {
      final IdeaPhoto p = IdeaPhoto(
        imageUrl: storageUrl('t2_a.webp'),
        title: '',
        note: '',
        contractorPhone: '+966500000001',
        contractorName: '',
        contractorImageUrl: '',
        contractorLocation: '',
        trades: const <String>[' نقل عفش'],
      );
      // `jobs` has an entry with a leading space; a raw comparison never
      // matches it.
      expect(p.matchesTrade('نقل عفش'), isTrue);
      expect(p.matchesTrade('سباك'), isFalse);
    });

    test("'الكل' clears the city filter", () {
      expect(photo('a').matchesCity('الكل'), isTrue);
      expect(photo('a').matchesCity('الرياض'), isTrue);
      expect(photo('a').matchesCity('جازان'), isFalse);
    });

    test('search folds Arabic on both sides', () {
      expect(photo('a').matchesQuery('مطبخ'), isTrue);
      expect(photo('a').matchesQuery('مقاول'), isTrue);
      expect(photo('a').matchesQuery(''), isTrue);
      expect(photo('a').matchesQuery('سباكة'), isFalse);
    });
  });

  group('Ideabook', () {
    test('the cover is the most recent save', () async {
      final Ideabook? book =
          await Ideabooks.instance.createBook('مطبخي', ownerPhone: '');
      await Ideabooks.instance.save(photo('a'), book!.id, ownerPhone: '');
      await Ideabooks.instance.save(photo('b'), book.id, ownerPhone: '');
      expect(book.coverUrl, storageUrl('t2_b.webp'));
    });

    test('trades are ordered by how often they appear', () {
      final Ideabook book = Ideabook(
        id: 'x',
        title: 'y',
        createdAt: '',
        updatedAt: '',
        items: <IdeaItem>[
          IdeaItem(
              photo: IdeaPhoto(
            imageUrl: storageUrl('t2_a.webp'),
            title: '',
            note: '',
            contractorPhone: '+9665',
            contractorName: '',
            contractorImageUrl: '',
            contractorLocation: '',
            trades: const <String>['مبلط', 'نجار'],
          )),
          IdeaItem(
              photo: IdeaPhoto(
            imageUrl: storageUrl('t2_b.webp'),
            title: '',
            note: '',
            contractorPhone: '+9665',
            contractorName: '',
            contractorImageUrl: '',
            contractorLocation: '',
            trades: const <String>['مبلط'],
          )),
        ],
      );
      // Somebody who saved two photos of tiling is asking for a مبلط.
      expect(book.trades.first, 'مبلط');
    });

    test('references are capped at what a request document accepts', () async {
      final Ideabook? book =
          await Ideabooks.instance.createBook('كثير', ownerPhone: '');
      for (int i = 0; i < 9; i++) {
        await Ideabooks.instance.save(photo('$i'), book!.id, ownerPhone: '');
      }
      expect(book!.count, 9);
      expect(book.referenceImages.length, kMaxIdeaReferenceImages);
    });

    test('contractorPhones has no repeats', () async {
      final Ideabook? book =
          await Ideabooks.instance.createBook('x', ownerPhone: '');
      await Ideabooks.instance.save(photo('a'), book!.id, ownerPhone: '');
      await Ideabooks.instance.save(photo('b'), book.id, ownerPhone: '');
      expect(book.contractorPhones, <String>['+966500000001']);
    });

    test('a title is trimmed, collapsed and capped', () {
      expect(Ideabook.cleanTitle('  تشطيب   الدور  '), 'تشطيب الدور');
      expect(Ideabook.cleanTitle(''), Ideabook.defaultTitle);
      expect(
        Ideabook.cleanTitle('ا' * 200).length,
        kMaxIdeabookTitleLength,
      );
    });

    test('round-trips through JSON', () {
      final Ideabook book = Ideabook(
        id: 'x',
        title: 'مطبخي',
        createdAt: 'a',
        updatedAt: 'b',
        items: <IdeaItem>[IdeaItem(photo: photo('a'), note: 'رخام أفتح')],
      );
      final Ideabook? back = Ideabook.decode(book.encode());
      expect(back, isNotNull);
      expect(back!.title, 'مطبخي');
      expect(back.items.single.note, 'رخام أفتح');
      expect(back.items.single.photo.contractorName, 'مقاول');
    });

    test('an unreadable preferences entry decodes to null, not a throw', () {
      // Written by an older build, or truncated by a crash mid-write. One
      // unreadable book must not cost the others.
      expect(Ideabook.decode('not json'), isNull);
      expect(Ideabook.decode('{"title":"no id"}'), isNull);
    });

    test('an item with no photo is dropped on read', () {
      final Ideabook? book = Ideabook.decode(
        '{"id":"x","title":"y","createdAt":"","updatedAt":"",'
        '"items":[{"note":"","savedAt":""}]}',
      );
      expect(book, isNotNull);
      expect(book!.items, isEmpty);
    });
  });

  group('reporting an idea photo', () {
    test('it is its own report kind, with its own label', () {
      // Folded into `profile` it would be the wrong report: a photo can be
      // objectionable on an account that is otherwise fine, and a moderator
      // acting on "حساب" would be looking at the wrong thing.
      expect(ReportedContentKind.ideaPhoto.label, 'صورة عمل');
      expect(
        ReportedContentKind.ideaPhoto,
        isNot(ReportedContentKind.profile),
      );
    });

    test('every kind still has a label', () {
      for (final ReportedContentKind kind in ReportedContentKind.values) {
        expect(kind.label, isNotEmpty);
      }
    });

    test("the photo's id fits the rules' contentId ceiling", () {
      // `firestore.rules` caps `contentId` at 200 characters, and the id here
      // is a Storage object name rather than a URL for exactly this sort of
      // reason.
      expect(photo('a').id.length, lessThan(200));
    });
  });

  group('IdeabooksStore', () {
    test('starts empty and answers isSaved() synchronously', () {
      // Synchronous is the whole design constraint: every tile decides whether
      // to draw a filled bookmark while the grid scrolls past.
      expect(Ideabooks.instance.isEmpty, isTrue);
      expect(Ideabooks.instance.isSaved('t2_a.webp'), isFalse);
      expect(Ideabooks.instance.isSaved(null), isFalse);
    });

    test('works with no owner phone, which is what a guest is', () async {
      final Ideabook? book =
          await Ideabooks.instance.createBook('أفكاري', ownerPhone: '');
      expect(book, isNotNull);
      expect(
        await Ideabooks.instance.save(photo('a'), book!.id, ownerPhone: ''),
        isTrue,
      );
      expect(Ideabooks.instance.isSaved(photo('a').id), isTrue);
    });

    test('saving the same photo twice is idempotent', () async {
      final Ideabook? book =
          await Ideabooks.instance.createBook('x', ownerPhone: '');
      await Ideabooks.instance.save(photo('a'), book!.id, ownerPhone: '');
      await Ideabooks.instance.save(photo('a'), book.id, ownerPhone: '');
      expect(book.count, 1);
    });

    test('a full book refuses the next save rather than dropping it', () async {
      final Ideabook? book =
          await Ideabooks.instance.createBook('x', ownerPhone: '');
      for (int i = 0; i < kMaxIdeabookItems; i++) {
        await Ideabooks.instance.save(photo('p$i'), book!.id, ownerPhone: '');
      }
      expect(book!.isFull, isTrue);
      // Reported, so the sheet can say so instead of silently doing nothing.
      expect(
        await Ideabooks.instance.save(photo('extra'), book.id, ownerPhone: ''),
        isFalse,
      );
      expect(book.count, kMaxIdeabookItems);
    });

    test('the shelf is capped', () async {
      for (int i = 0; i < kMaxIdeabooks; i++) {
        expect(
          await Ideabooks.instance.createBook('book $i', ownerPhone: ''),
          isNotNull,
        );
      }
      expect(Ideabooks.instance.isFull, isTrue);
      expect(await Ideabooks.instance.createBook('extra', ownerPhone: ''),
          isNull);
    });

    test('one photo in two books is saved once by isSaved', () async {
      final Ideabook? a =
          await Ideabooks.instance.createBook('a', ownerPhone: '');
      final Ideabook? b =
          await Ideabooks.instance.createBook('b', ownerPhone: '');
      await Ideabooks.instance.save(photo('x'), a!.id, ownerPhone: '');
      await Ideabooks.instance.save(photo('x'), b!.id, ownerPhone: '');

      expect(Ideabooks.instance.photoCount, 1);
      expect(Ideabooks.instance.booksContaining(photo('x').id).length, 2);
    });

    test('removeEverywhere clears it from both', () async {
      final Ideabook? a =
          await Ideabooks.instance.createBook('a', ownerPhone: '');
      final Ideabook? b =
          await Ideabooks.instance.createBook('b', ownerPhone: '');
      await Ideabooks.instance.save(photo('x'), a!.id, ownerPhone: '');
      await Ideabooks.instance.save(photo('x'), b!.id, ownerPhone: '');

      await Ideabooks.instance.removeEverywhere(photo('x').id, ownerPhone: '');
      expect(Ideabooks.instance.isSaved(photo('x').id), isFalse);
      expect(a.isEmpty, isTrue);
      expect(b.isEmpty, isTrue);
    });

    test('books are ordered most recently touched first', () async {
      final Ideabook? a =
          await Ideabooks.instance.createBook('a', ownerPhone: '');
      await Ideabooks.instance.createBook('b', ownerPhone: '');
      // A book you just saved into should be at the top of the save sheet next
      // time.
      await Ideabooks.instance.save(photo('x'), a!.id, ownerPhone: '');
      expect(Ideabooks.instance.books.first.id, a.id);
    });

    test('survives a restart through preferences', () async {
      final Ideabook? book =
          await Ideabooks.instance.createBook('مطبخي', ownerPhone: '');
      await Ideabooks.instance
          .save(photo('a'), book!.id, ownerPhone: '');
      await Ideabooks.instance.setNote(
          photo('a').id, book.id, 'رخام أفتح', ownerPhone: '');

      // Same store, reloaded from disk — what a cold launch does.
      Ideabooks.instance.clearInMemory();
      await Ideabooks.instance.load();

      expect(Ideabooks.instance.bookCount, 1);
      final Ideabook reloaded = Ideabooks.instance.books.single;
      expect(reloaded.title, 'مطبخي');
      expect(reloaded.items.single.note, 'رخام أفتح');
      expect(Ideabooks.instance.isSaved(photo('a').id), isTrue);
    });

    test('deleting a book un-saves its photos', () async {
      final Ideabook? book =
          await Ideabooks.instance.createBook('x', ownerPhone: '');
      await Ideabooks.instance.save(photo('a'), book!.id, ownerPhone: '');
      await Ideabooks.instance.deleteBook(book.id, ownerPhone: '');
      expect(Ideabooks.instance.isEmpty, isTrue);
      expect(Ideabooks.instance.isSaved(photo('a').id), isFalse);
    });

    test('renaming keeps the contents', () async {
      final Ideabook? book =
          await Ideabooks.instance.createBook('x', ownerPhone: '');
      await Ideabooks.instance.save(photo('a'), book!.id, ownerPhone: '');
      await Ideabooks.instance
          .renameBook(book.id, '  الدور   الأرضي ', ownerPhone: '');
      expect(Ideabooks.instance.books.single.title, 'الدور الأرضي');
      expect(Ideabooks.instance.books.single.count, 1);
    });

    test('a note is trimmed and capped', () async {
      final Ideabook? book =
          await Ideabooks.instance.createBook('x', ownerPhone: '');
      await Ideabooks.instance.save(photo('a'), book!.id, ownerPhone: '');
      await Ideabooks.instance.setNote(
          photo('a').id, book.id, 'ا' * 500, ownerPhone: '');
      expect(book.items.single.note.length, kMaxIdeaNoteLength);
    });

    test("a book's time is read as a time, whichever way it was written", () async {
      // This device writes `DateTime.toString()` (a space, no zone); the API
      // writes ISO 8601 in UTC (a `T`, a `Z`). The API's copy here is the
      // OLDER one in every zone the app runs in, and the newer as a string.
      const String apis = '2026-10-25T01:00:00.000Z';
      const String mine = '2026-10-25 23:00:00.000';
      expect(apis.compareTo(mine) > 0, isTrue, reason: 'the control: as strings the API copy sorts later');
      expect(Ideabook.timeOf(apis).isBefore(Ideabook.timeOf(mine)), isTrue);
      expect(Ideabook.timeOf('').isBefore(Ideabook.timeOf(apis)), isTrue,
          reason: 'one that does not parse is the oldest');

      // The shelf's order, after a restart, is the times' order.
      SharedPreferences.setMockInitialValues(<String, Object>{
        'ideabooks': <String>[
          Ideabook(id: 'served', title: 'من الخادم', createdAt: '', updatedAt: apis).encode(),
          Ideabook(id: 'local', title: 'من هنا', createdAt: '', updatedAt: mine).encode(),
        ],
      });
      Ideabooks.instance.clearInMemory();
      await Ideabooks.instance.load();
      await Ideabooks.instance.createBook('جديد', ownerPhone: '');
      expect(Ideabooks.instance.books.map((Ideabook b) => b.title).toList(),
          <String>['جديد', 'من هنا', 'من الخادم']);
    });

    test('a saved photo keeps its own copy of the contractor', () async {
      // The whole difference between a shortlist and a mood board: a contractor
      // deleting a project must not silently empty the customer's book.
      final Ideabook? book =
          await Ideabooks.instance.createBook('x', ownerPhone: '');
      await Ideabooks.instance.save(photo('a'), book!.id, ownerPhone: '');
      expect(book.items.single.photo.contractorName, 'مقاول');
      expect(book.items.single.photo.imageUrl, storageUrl('t2_a.webp'));
    });
  });
}
