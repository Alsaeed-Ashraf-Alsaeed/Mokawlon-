import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/ideabooks_remote.dart';
import 'package:real_state/data/api/saved_remote.dart';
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

/// A mirror the test drives: what a pull answers (or holds), which ids were sent, and which ids
/// the server says are another account's.
class _Mirror implements IdeabooksRemote {
  IdeabooksPull next = const IdeabooksPull();
  Completer<IdeabooksPull>? held;
  final List<Completer<String?>> saves = <Completer<String?>>[];
  bool holdSaves = false;
  bool offline = false;
  String? stamp;
  final Set<String> taken = <String>{};
  final List<String> sent = <String>[];
  final List<String> deleted = <String>[];
  final List<Map<String, String>> asked = <Map<String, String>>[];


  @override
  Future<IdeabooksPull> pull(String ownerPhone, Map<String, String> mine) {
    asked.add(Map<String, String>.of(mine));
    return held?.future ?? Future<IdeabooksPull>.value(next);
  }

  @override
  Future<String?> save({required String ownerPhone, required Ideabook book}) async {
    if (taken.contains(book.id)) {
      sent.add('taken ${book.id}');
      throw IdeabookIdTaken(book.id);
    }
    if (offline) throw Exception('offline');
    sent.add(book.id);
    if (!holdSaves) return stamp;
    final Completer<String?> c = Completer<String?>();
    saves.add(c);
    return c.future;
  }

  @override
  Future<void> delete({required String ownerPhone, required String bookId}) async {
    deleted.add(bookId);
  }
}

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _owner = '+966552160052';
const String _b1 = '01a0c1d2-0000-7000-8000-0000000000b1';

Ideabook _book(String id, String updatedAt, {String title = 'كتاب', String createdAt = '', List<IdeaItem>? items}) =>
    Ideabook(id: id, title: title, createdAt: createdAt, updatedAt: updatedAt, items: items);

Future<IdeabooksStore> _shelf(_Mirror mirror, List<Ideabook> books) async {
  SharedPreferences.setMockInitialValues(<String, Object>{
    'ideabooks|$_owner': books.map((Ideabook b) => b.encode()).toList(),
  });
  final IdeabooksStore store = IdeabooksStore(remote: mirror);
  await store.load(owner: _owner);
  return store;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late _Mirror shelfMirror;
  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    // An account's shelf: a guest saves nothing (the owner, 24 Nov 2026), so the tests of the shelf are signed in, and its
    // mirror is one the test owns — no network is reached.
    shelfMirror = _Mirror();
    Ideabooks.instance.remoteForTesting = shelfMirror;
    Ideabooks.instance.clearInMemory();
    await Ideabooks.instance.load(owner: _owner);
  });
  tearDown(() => Ideabooks.instance.remoteForTesting = null);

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
          await Ideabooks.instance.createBook('مطبخي', ownerPhone: _owner);
      await Ideabooks.instance.save(photo('a'), book!.id, ownerPhone: _owner);
      await Ideabooks.instance.save(photo('b'), book.id, ownerPhone: _owner);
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
          await Ideabooks.instance.createBook('كثير', ownerPhone: _owner);
      for (int i = 0; i < 9; i++) {
        await Ideabooks.instance.save(photo('$i'), book!.id, ownerPhone: _owner);
      }
      expect(book!.count, 9);
      expect(book.referenceImages.length, kMaxIdeaReferenceImages);
    });

    test('contractorPhones has no repeats', () async {
      final Ideabook? book =
          await Ideabooks.instance.createBook('x', ownerPhone: _owner);
      await Ideabooks.instance.save(photo('a'), book!.id, ownerPhone: _owner);
      await Ideabooks.instance.save(photo('b'), book.id, ownerPhone: _owner);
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

    test('saves under the account it is signed in as', () async {
      final Ideabook? book =
          await Ideabooks.instance.createBook('أفكاري', ownerPhone: _owner);
      expect(book, isNotNull);
      expect(
        await Ideabooks.instance.save(photo('a'), book!.id, ownerPhone: _owner),
        isTrue,
      );
      expect(Ideabooks.instance.isSaved(photo('a').id), isTrue);
    });

    // A GUEST SAVES NOTHING (the owner, 24 Nov 2026, first-hand: «the user can't save anything unless they are signed in»).
    group('a guest\'s shelf', () {
      test('every write with no account changes nothing, tells nobody and persists nothing', () async {
        final Ideabook? mine = await Ideabooks.instance.createBook('أفكاري', ownerPhone: _owner);
        Ideabooks.instance.clearInMemory();
        await Ideabooks.instance.load();
        expect(Ideabooks.instance.isEmpty, isTrue, reason: 'a guest sees no shelf, not the account\'s');
        SharedPreferences.setMockInitialValues(<String, Object>{});
        int told = 0;
        void listener() => told++;
        Ideabooks.instance.addListener(listener);

        expect(await Ideabooks.instance.createBook('ضيف', ownerPhone: '', photo: photo('a')), isNull);
        expect(await Ideabooks.instance.save(photo('a'), mine!.id, ownerPhone: ''), isFalse);
        await Ideabooks.instance.renameBook(mine.id, 'اسم', ownerPhone: '');
        await Ideabooks.instance.setNote(photo('a').id, mine.id, 'ملاحظة', ownerPhone: '');
        await Ideabooks.instance.remove(photo('a').id, mine.id, ownerPhone: '');
        await Ideabooks.instance.removeEverywhere(photo('a').id, ownerPhone: '');
        await Ideabooks.instance.deleteBook(mine.id, ownerPhone: '');
        Ideabooks.instance.removeListener(listener);

        expect(Ideabooks.instance.isEmpty, isTrue);
        expect(Ideabooks.instance.isSaved(photo('a').id), isFalse);
        expect(told, 0, reason: 'nothing changed, so no bookmark is told');
        expect((await SharedPreferences.getInstance()).getKeys(), isEmpty, reason: 'nothing written, under the device\'s key or any other');
      });

      test('a shelf this device kept for a guest before the rule is not loaded, and not handed to the account at sign-in', () async {
        SharedPreferences.setMockInitialValues(<String, Object>{
          'ideabooks': <String>[_book('old', '2026-10-25T01:00:00.000Z', title: 'قديم').encode()],
        });
        Ideabooks.instance.clearInMemory();
        await Ideabooks.instance.load();
        expect(Ideabooks.instance.isEmpty, isTrue, reason: 'a guest sees nothing, not the old local shelf');
        await Ideabooks.instance.load(owner: _owner);
        expect(Ideabooks.instance.isEmpty, isTrue, reason: 'the account did not inherit the device\'s unscoped shelf');
        expect((await SharedPreferences.getInstance()).getStringList('ideabooks'), isNotEmpty, reason: 'left where it is, unread');
      });

      test('a write naming no account leaves the account\'s shelf where it is: nothing renamed, noted, removed, saved into or deleted', () async {
        final Ideabook book = (await Ideabooks.instance.createBook('أفكاري', ownerPhone: _owner, photo: photo('a')))!;
        await Ideabooks.instance.setNote(photo('a').id, book.id, 'ملاحظة', ownerPhone: _owner);
        final String before = book.encode();

        await Ideabooks.instance.renameBook(book.id, 'اسم آخر', ownerPhone: '');
        await Ideabooks.instance.setNote(photo('a').id, book.id, 'ملاحظة أخرى', ownerPhone: '');
        expect(await Ideabooks.instance.save(photo('b'), book.id, ownerPhone: ''), isFalse);
        await Ideabooks.instance.remove(photo('a').id, book.id, ownerPhone: '');
        await Ideabooks.instance.removeEverywhere(photo('a').id, ownerPhone: '');
        expect(Ideabooks.instance.bookById(book.id), isNotNull);
        expect(Ideabooks.instance.books.single.encode(), before);
        expect(Ideabooks.instance.isSaved(photo('a').id), isTrue);

        await Ideabooks.instance.deleteBook(book.id, ownerPhone: '');
        expect(Ideabooks.instance.bookCount, 1, reason: 'a delete naming no account deletes nothing');
      });

      // A SHELF IS BOUND TO THE ACCOUNT IT WAS LOADED FOR (the review of 24 Nov 2026): a door naming another account — or one naming an
      // account where nobody's shelf is held — is refused whole: nothing in memory, nothing sent to the server, nothing written.
      test('a shelf loaded for nobody refuses every write that names an account: nothing in memory, nothing sent, nothing written', () async {
        Ideabooks.instance.clearInMemory();
        await Ideabooks.instance.load();
        SharedPreferences.setMockInitialValues(<String, Object>{});
        shelfMirror.sent.clear();
        int told = 0;
        void listener() => told++;
        Ideabooks.instance.addListener(listener);
        expect(await Ideabooks.instance.createBook('أفكاري', ownerPhone: _owner, photo: photo('a')), isNull);
        await pumpEventQueue();
        Ideabooks.instance.removeListener(listener);
        expect(Ideabooks.instance.isEmpty, isTrue, reason: 'memory');
        expect(Ideabooks.instance.isSaved(photo('a').id), isFalse);
        expect(shelfMirror.sent, isEmpty, reason: 'the server');
        expect((await SharedPreferences.getInstance()).getKeys(), isEmpty, reason: 'the device');
        expect(told, 0);
      });

      test('a pull naming an account into a shelf loaded for nobody writes nothing to the device: a shelf under the device\'s own key would be read by no one', () async {
        shelfMirror.next = IdeabooksPull(books: <Ideabook>[_book(_b1, '2026-10-25T01:00:00.000Z', title: 'من الخادم')]);
        Ideabooks.instance.clearInMemory();
        await Ideabooks.instance.load();
        SharedPreferences.setMockInitialValues(<String, Object>{});
        await Ideabooks.instance.syncFromServer(_owner, force: true);
        expect((await SharedPreferences.getInstance()).getKeys().where((String k) => !k.endsWith('|syncedAt')), isEmpty,
            reason: 'the unscoped shelf key stays unwritten');
      });

      test('a shelf loaded for one account refuses every write that names another: its shelf, the server and the device are as they were', () async {
        const String other = '+966552160054';
        final Ideabook book = (await Ideabooks.instance.createBook('أفكاري', ownerPhone: _owner, photo: photo('a')))!;
        await Ideabooks.instance.setNote(photo('a').id, book.id, 'ملاحظة', ownerPhone: _owner);
        await pumpEventQueue();
        shelfMirror.sent.clear();
        final SharedPreferences prefs = await SharedPreferences.getInstance();
        final Map<String, Object?> before = <String, Object?>{for (final String k in prefs.getKeys()) k: prefs.get(k)};
        final String shelf = book.encode();

        expect(await Ideabooks.instance.createBook('كتاب الآخر', ownerPhone: other, photo: photo('b')), isNull);
        expect(await Ideabooks.instance.save(photo('b'), book.id, ownerPhone: other), isFalse);
        await Ideabooks.instance.renameBook(book.id, 'اسم الآخر', ownerPhone: other);
        await Ideabooks.instance.setNote(photo('a').id, book.id, 'ملاحظة الآخر', ownerPhone: other);
        await Ideabooks.instance.remove(photo('a').id, book.id, ownerPhone: other);
        await Ideabooks.instance.removeEverywhere(photo('a').id, ownerPhone: other);
        await Ideabooks.instance.deleteBook(book.id, ownerPhone: other);
        await pumpEventQueue();

        expect(Ideabooks.instance.bookCount, 1, reason: 'memory: the account\'s one book, no book of the other\'s');
        expect(Ideabooks.instance.books.single.encode(), shelf, reason: 'untouched: no rename, note, removal or save');
        expect(shelfMirror.sent, isEmpty, reason: 'the server was sent nothing');
        expect(shelfMirror.deleted, isEmpty, reason: 'and told to delete nothing');
        expect(<String, Object?>{for (final String k in prefs.getKeys()) k: prefs.get(k)}, before,
            reason: 'the device: the same keys with the same shelves, and no key for the other account');
      });

      test('CONTROL: the same writes, signed in, change the shelf and write it', () async {
        final Ideabook? book = await Ideabooks.instance.createBook('أفكاري', ownerPhone: _owner, photo: photo('a'));
        expect(book, isNotNull);
        expect(Ideabooks.instance.isSaved(photo('a').id), isTrue);
        expect((await SharedPreferences.getInstance()).getStringList('ideabooks|$_owner'), isNotEmpty);
      });
    });

    test('saving the same photo twice is idempotent', () async {
      final Ideabook? book =
          await Ideabooks.instance.createBook('x', ownerPhone: _owner);
      await Ideabooks.instance.save(photo('a'), book!.id, ownerPhone: _owner);
      await Ideabooks.instance.save(photo('a'), book.id, ownerPhone: _owner);
      expect(book.count, 1);
    });

    test('a full book refuses the next save rather than dropping it', () async {
      final Ideabook? book =
          await Ideabooks.instance.createBook('x', ownerPhone: _owner);
      for (int i = 0; i < kMaxIdeabookItems; i++) {
        await Ideabooks.instance.save(photo('p$i'), book!.id, ownerPhone: _owner);
      }
      expect(book!.isFull, isTrue);
      // Reported, so the sheet can say so instead of silently doing nothing.
      expect(
        await Ideabooks.instance.save(photo('extra'), book.id, ownerPhone: _owner),
        isFalse,
      );
      expect(book.count, kMaxIdeabookItems);
    });

    test('the shelf is capped', () async {
      for (int i = 0; i < kMaxIdeabooks; i++) {
        expect(
          await Ideabooks.instance.createBook('book $i', ownerPhone: _owner),
          isNotNull,
        );
      }
      expect(Ideabooks.instance.isFull, isTrue);
      expect(await Ideabooks.instance.createBook('extra', ownerPhone: _owner),
          isNull);
    });

    test('one photo in two books is saved once by isSaved', () async {
      final Ideabook? a =
          await Ideabooks.instance.createBook('a', ownerPhone: _owner);
      final Ideabook? b =
          await Ideabooks.instance.createBook('b', ownerPhone: _owner);
      await Ideabooks.instance.save(photo('x'), a!.id, ownerPhone: _owner);
      await Ideabooks.instance.save(photo('x'), b!.id, ownerPhone: _owner);

      expect(Ideabooks.instance.photoCount, 1);
      expect(Ideabooks.instance.booksContaining(photo('x').id).length, 2);
    });

    test('removeEverywhere clears it from both', () async {
      final Ideabook? a =
          await Ideabooks.instance.createBook('a', ownerPhone: _owner);
      final Ideabook? b =
          await Ideabooks.instance.createBook('b', ownerPhone: _owner);
      await Ideabooks.instance.save(photo('x'), a!.id, ownerPhone: _owner);
      await Ideabooks.instance.save(photo('x'), b!.id, ownerPhone: _owner);

      await Ideabooks.instance.removeEverywhere(photo('x').id, ownerPhone: _owner);
      expect(Ideabooks.instance.isSaved(photo('x').id), isFalse);
      expect(a.isEmpty, isTrue);
      expect(b.isEmpty, isTrue);
    });

    test('A BOOK TOUCHED is first, though another was made under a millisecond before — the clock stepped as a fast run steps it', () async {
      // a made at T, b at T+1.2 ms, a saved into at T+1.5 ms: each stamp read twice (the edit, then
      // its floor). The edit's floor was a's own last stamp plus a millisecond — T+2 ms — under b's
      // T+2.2 ms, so b stayed on top (the site lane's push gate, red once).
      final DateTime t = DateTime.utc(2026, 10, 27, 12);
      final Iterator<DateTime> steps = <DateTime>[
        t, t, //
        t.add(const Duration(microseconds: 1200)), t.add(const Duration(microseconds: 1200)),
        t.add(const Duration(microseconds: 1500)), t.add(const Duration(microseconds: 1500)),
      ].iterator;
      IdeabooksStore.clock = () => steps.moveNext() ? steps.current.toLocal() : t.add(const Duration(seconds: 1)).toLocal();
      addTearDown(() => IdeabooksStore.clock = DateTime.now);

      final Ideabook? a = await Ideabooks.instance.createBook('a', ownerPhone: _owner);
      await Ideabooks.instance.createBook('b', ownerPhone: _owner);
      await Ideabooks.instance.save(photo('x'), a!.id, ownerPhone: _owner);
      expect(Ideabooks.instance.books.first.id, a.id);
    });

    test('books are ordered most recently touched first', () async {
      final Ideabook? a =
          await Ideabooks.instance.createBook('a', ownerPhone: _owner);
      await Ideabooks.instance.createBook('b', ownerPhone: _owner);
      // A book you just saved into should be at the top of the save sheet next
      // time.
      await Ideabooks.instance.save(photo('x'), a!.id, ownerPhone: _owner);
      expect(Ideabooks.instance.books.first.id, a.id);
    });

    test('survives a restart through preferences', () async {
      final Ideabook? book =
          await Ideabooks.instance.createBook('مطبخي', ownerPhone: _owner);
      await Ideabooks.instance
          .save(photo('a'), book!.id, ownerPhone: _owner);
      await Ideabooks.instance.setNote(
          photo('a').id, book.id, 'رخام أفتح', ownerPhone: _owner);

      // Same store, reloaded from disk — what a cold launch does.
      Ideabooks.instance.clearInMemory();
      await Ideabooks.instance.load(owner: _owner);

      expect(Ideabooks.instance.bookCount, 1);
      final Ideabook reloaded = Ideabooks.instance.books.single;
      expect(reloaded.title, 'مطبخي');
      expect(reloaded.items.single.note, 'رخام أفتح');
      expect(Ideabooks.instance.isSaved(photo('a').id), isTrue);
    });

    test('deleting a book un-saves its photos', () async {
      final Ideabook? book =
          await Ideabooks.instance.createBook('x', ownerPhone: _owner);
      await Ideabooks.instance.save(photo('a'), book!.id, ownerPhone: _owner);
      await Ideabooks.instance.deleteBook(book.id, ownerPhone: _owner);
      expect(Ideabooks.instance.isEmpty, isTrue);
      expect(Ideabooks.instance.isSaved(photo('a').id), isFalse);
    });

    test('renaming keeps the contents', () async {
      final Ideabook? book =
          await Ideabooks.instance.createBook('x', ownerPhone: _owner);
      await Ideabooks.instance.save(photo('a'), book!.id, ownerPhone: _owner);
      await Ideabooks.instance
          .renameBook(book.id, '  الدور   الأرضي ', ownerPhone: _owner);
      expect(Ideabooks.instance.books.single.title, 'الدور الأرضي');
      expect(Ideabooks.instance.books.single.count, 1);
    });

    test('a note is trimmed and capped', () async {
      final Ideabook? book =
          await Ideabooks.instance.createBook('x', ownerPhone: _owner);
      await Ideabooks.instance.save(photo('a'), book!.id, ownerPhone: _owner);
      await Ideabooks.instance.setNote(
          photo('a').id, book.id, 'ا' * 500, ownerPhone: _owner);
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
        'ideabooks|$_owner': <String>[
          Ideabook(id: 'served', title: 'من الخادم', createdAt: '', updatedAt: apis).encode(),
          Ideabook(id: 'local', title: 'من هنا', createdAt: '', updatedAt: mine).encode(),
        ],
      });
      Ideabooks.instance.clearInMemory();
      await Ideabooks.instance.load(owner: _owner);
      await Ideabooks.instance.createBook('جديد', ownerPhone: _owner);
      expect(Ideabooks.instance.books.map((Ideabook b) => b.title).toList(),
          <String>['جديد', 'من هنا', 'من الخادم']);
    });

    test('a saved photo keeps its own copy of the contractor', () async {
      // The whole difference between a shortlist and a mood board: a contractor
      // deleting a project must not silently empty the customer's book.
      final Ideabook? book =
          await Ideabooks.instance.createBook('x', ownerPhone: _owner);
      await Ideabooks.instance.save(photo('a'), book!.id, ownerPhone: _owner);
      expect(book.items.single.photo.contractorName, 'مقاول');
      expect(book.items.single.photo.imageUrl, storageUrl('t2_a.webp'));
    });
  });

  group('IdeabooksStore against its mirror', () {
    test('THE NEWER COPY WINS by its time, not its spelling, and keeps the creation time only this device knows', () async {
      final _Mirror mirror = _Mirror();
      final IdeabooksStore store = await _shelf(mirror, <Ideabook>[
        _book('b', '2026-10-25 23:00:00.000', title: 'من هنا', createdAt: '2026-10-01 09:00:00.000'),
      ]);
      mirror.next = IdeabooksPull(books: <Ideabook>[_book('b', '2026-10-25T01:00:00.000Z', title: 'من الخادم')]);
      await store.syncFromServer(_owner, force: true);
      expect(store.bookById('b')!.title, 'من هنا', reason: "the server's copy is the older, though it sorts later as a string");
      mirror.next = IdeabooksPull(books: <Ideabook>[_book('b', '2026-10-27T12:00:00.000Z', title: 'من الخادم')]);
      await store.syncFromServer(_owner, force: true);
      expect(store.bookById('b')!.title, 'من الخادم');
      expect(store.bookById('b')!.createdAt, '2026-10-01 09:00:00.000');
    });

    test('A MIGRATED BOOK takes its server id, once, and the shelf never holds it twice', () async {
      final _Mirror mirror = _Mirror();
      final IdeabooksStore store = await _shelf(mirror, <Ideabook>[
        _book('lx3k9a1', '2026-10-20 09:00:00.000', title: 'مطبخي', items: <IdeaItem>[IdeaItem(photo: photo('a'))]),
      ]);
      mirror.next = IdeabooksPull(migrated: <String, String>{'lx3k9a1': _b1}, mayMint: true,
          books: <Ideabook>[_book(_b1, '2026-10-25T08:00:00.000Z', title: 'مطبخي الجديد', items: <IdeaItem>[IdeaItem(photo: photo('a'))])]);
      await store.syncFromServer(_owner, force: true);
      expect(mirror.asked.single.keys, <String>['lx3k9a1']);
      expect(store.books.map((Ideabook b) => b.id), <String>[_b1]);
      expect(store.bookById(_b1)!.title, 'مطبخي الجديد');
      expect(store.isSaved(photo('a').id), isTrue);

      // The same answer again (a second sync, a race): still one book.
      await store.syncFromServer(_owner, force: true);
      expect(store.bookCount, 1);
      // And on disk.
      final IdeabooksStore reloaded = IdeabooksStore(remote: mirror);
      await reloaded.load(owner: _owner);
      expect(reloaded.books.map((Ideabook b) => b.id), <String>[_b1]);
    });

    test('ITS COPY ALREADY HERE: the old-id book and the copy are one book, the newer of the two', () async {
      final _Mirror mirror = _Mirror();
      final IdeabooksStore store = await _shelf(mirror, <Ideabook>[
        _book('lx3k9a1', '2026-10-25 23:00:00.000', title: 'عدّلته هنا'),
        _book(_b1, '2026-10-25T01:00:00.000Z', title: 'نسخة الخادم'),
      ]);
      mirror.next = const IdeabooksPull(migrated: <String, String>{'lx3k9a1': _b1});
      await store.syncFromServer(_owner, force: true);
      expect(store.books.map((Ideabook b) => '${b.id} ${b.title}'), <String>['$_b1 عدّلته هنا']);
    });

    test('A BOOK THE SERVER NEVER HAD is minted an id only once the server has said, and keeps it from then on', () async {
      final _Mirror mirror = _Mirror()..stamp = '2026-10-26T09:00:00.000Z';
      final IdeabooksStore store = await _shelf(mirror, <Ideabook>[_book('lx3k9a1', '2026-10-20 09:00:00.000')]);
      mirror.next = const IdeabooksPull(mayMint: false);
      await store.syncFromServer(_owner, force: true);
      expect(store.books.single.id, 'lx3k9a1', reason: 'a server that does not say might hold its migrated copy');

      mirror.next = const IdeabooksPull(mayMint: true);
      await store.syncFromServer(_owner, force: true);
      final String minted = store.books.single.id;
      expect(isApiId(minted), isTrue);

      // Kept on disk before anything is sent, and the same id for every send after.
      final IdeabooksStore reloaded = IdeabooksStore(remote: mirror);
      await reloaded.load(owner: _owner);
      expect(reloaded.books.single.id, minted);
      expect(mirror.sent, <String>[minted], reason: 'the server never had it: the sync that minted its id sends it');
      await reloaded.renameBook(minted, 'أول', ownerPhone: _owner);
      await reloaded.renameBook(minted, 'ثان', ownerPhone: _owner);
      await reloaded.syncFromServer(_owner, force: true);
      expect(mirror.sent, <String>[minted, minted, minted], reason: 'nothing pending is sent again');
      expect(reloaded.books.single.id, minted);
    });

    test('A SYNC THAT ANSWERS AFTER THE SHELF CHANGED HANDS is dropped — even when the same phone signed back in', () async {
      final _Mirror mirror = _Mirror();
      final IdeabooksStore store = await _shelf(mirror, <Ideabook>[]);
      // Signed out, and the answer lands before anyone signs in: the shelf in memory is nobody's.
      mirror.held = Completer<IdeabooksPull>();
      final Future<void> afterSignOut = store.syncFromServer(_owner, force: true);
      store.clearInMemory();
      mirror.held!.complete(IdeabooksPull(books: <Ideabook>[_book('x', '2026-10-25T08:00:00.000Z')]));
      await afterSignOut;
      expect(store.isEmpty, isTrue, reason: "the last account's books drawn for whoever holds the phone next");

      await store.load(owner: _owner);
      mirror.held = Completer<IdeabooksPull>();
      final Future<void> late = store.syncFromServer(_owner, force: true);
      // Signed out, then the same account back in: the same phone, a shelf loaded since.
      store.clearInMemory();
      await store.load(owner: _owner);
      mirror.held!.complete(IdeabooksPull(books: <Ideabook>[_book('x', '2026-10-25T08:00:00.000Z')]));
      await late;
      expect(store.isEmpty, isTrue);
      // The control: the same answer to a sync begun on this shelf is merged.
      mirror.held = null;
      mirror.next = IdeabooksPull(books: <Ideabook>[_book('x', '2026-10-25T08:00:00.000Z')]);
      await store.syncFromServer(_owner, force: true);
      expect(store.bookCount, 1);
    });

    test("A SYNC WHOSE SHELF CHANGED HANDS during its pull sends nothing of the next shelf's", () async {
      // Declared in backend/etl/fixtures/known-numbers.txt.
      const String other = '+966552160053';
      const String theirs = '01a0c1d2-0000-7000-8000-0000000000b2';
      final _Mirror mirror = _Mirror()..stamp = '2026-10-26T09:00:00.000Z';
      SharedPreferences.setMockInitialValues(<String, Object>{
        'ideabooks|$_owner': <String>[_book(_b1, '2026-10-20 09:00:00.000').encode()],
        'ideabooks|$other': <String>[(_book(theirs, '2026-10-21 09:00:00.000')..pending = true).encode()],
      });
      final IdeabooksStore store = IdeabooksStore(remote: mirror);
      await store.load(owner: _owner);
      mirror.held = Completer<IdeabooksPull>();
      final Future<void> late = store.syncFromServer(_owner, force: true);
      // Signed out, and another account in, while the first account's pull is out.
      store.clearInMemory();
      await store.load(owner: other);
      mirror.held!.complete(const IdeabooksPull());
      await late;
      expect(mirror.sent, isEmpty, reason: "the next account's edit, sent by the last one's sync");
      expect(store.books.single.pending, isTrue);
      // The control: its own sync sends it.
      mirror.held = null;
      await store.syncFromServer(other, force: true);
      expect(mirror.sent, <String>[theirs]);
    });

    test("ANOTHER ACCOUNT'S ID: this copy is minted one of its own, once, and sent again", () async {
      final _Mirror mirror = _Mirror();
      final IdeabooksStore store = await _shelf(mirror, <Ideabook>[_book(_b1, '2026-10-20 09:00:00.000')]);
      mirror.taken.add(_b1);
      await store.renameBook(_b1, 'دفتري', ownerPhone: _owner);
      final String moved = store.books.single.id;
      expect(moved, isNot(_b1));
      expect(isApiId(moved), isTrue);
      expect(mirror.sent, <String>['taken $_b1', moved]);
    });

    test("THE SERVER'S STAMP is this copy's after a send — not when the book was edited again meanwhile", () async {
      final _Mirror mirror = _Mirror()..stamp = '2026-10-26T09:00:00.000Z';
      final IdeabooksStore store = await _shelf(mirror, <Ideabook>[_book(_b1, '2026-10-20 09:00:00.000')]);
      await store.renameBook(_b1, 'أول', ownerPhone: _owner);
      expect(store.books.single.updatedAt, '2026-10-26T09:00:00.000Z');

      mirror.holdSaves = true;
      final Future<void> first = store.renameBook(_b1, 'ثان', ownerPhone: _owner);
      await Future<void>.delayed(Duration.zero);
      final Future<void> second = store.renameBook(_b1, 'ثالث', ownerPhone: _owner);
      await Future<void>.delayed(Duration.zero);
      final String edited = store.books.single.updatedAt;
      mirror.saves.first.complete('2026-10-26T09:01:00.000Z');
      await first;
      expect(store.books.single.updatedAt, edited, reason: "the first send's stamp is older than the edit after it");
      mirror.saves.last.complete('2026-10-26T09:02:00.000Z');
      await second;
      expect(store.books.single.updatedAt, '2026-10-26T09:02:00.000Z');
    });

    test("AN OFFLINE EDIT after the server's stamp is newer than it, whatever the two clocks say, and the next sync sends it", () async {
      // rev2's P18-3: the copy took the server's stamp; a phone whose clock is behind then stamped
      // the next edit EARLIER, and the sync put the server's copy of the edit before it back.
      for (final Duration skew in <Duration>[const Duration(minutes: 10), const Duration(minutes: -1)]) {
        final _Mirror mirror = _Mirror()..stamp = DateTime.now().toUtc().add(skew).toIso8601String();
        final IdeabooksStore store = await _shelf(mirror, <Ideabook>[_book(_b1, '2026-10-20 09:00:00.000')]);
        await store.renameBook(_b1, 'الأول', ownerPhone: _owner);
        final String serverStamp = store.books.single.updatedAt;
        expect(store.books.single.pending, isFalse, reason: 'skew $skew');

        mirror.offline = true;
        await store.renameBook(_b1, 'الثاني', ownerPhone: _owner);
        expect(store.books.single.pending, isTrue, reason: 'skew $skew');
        expect(Ideabook.timeOf(store.books.single.updatedAt).isAfter(Ideabook.timeOf(serverStamp)), isTrue, reason: 'skew $skew');

        mirror.offline = false;
        // The server's copy is still the first edit; served because, to a sync, it may be the newer.
        mirror.next = IdeabooksPull(books: <Ideabook>[_book(_b1, serverStamp, title: 'الأول')], stamps: <String, String>{_b1: serverStamp});
        await store.syncFromServer(_owner, force: true);
        expect(store.books.single.title, 'الثاني', reason: 'skew $skew: the last edit made here was undone');
        expect(mirror.sent.last, _b1, reason: 'skew $skew');
        expect(store.books.single.pending, isFalse, reason: 'skew $skew');
      }
    });

    test('A PENDING EDIT survives a restart and is sent inside the sync window, where nothing is pulled', () async {
      final _Mirror mirror = _Mirror()..stamp = '2026-10-26T09:00:00.000Z';
      final IdeabooksStore store = await _shelf(mirror, <Ideabook>[_book(_b1, '2026-10-20 09:00:00.000')]);
      await store.syncFromServer(_owner, force: true);
      mirror.offline = true;
      await store.renameBook(_b1, 'بلا شبكة', ownerPhone: _owner);
      mirror.offline = false;

      final IdeabooksStore restarted = IdeabooksStore(remote: mirror);
      await restarted.load(owner: _owner);
      expect(restarted.books.single.pending, isTrue, reason: "kept in this device's copy");
      final int pulls = mirror.asked.length;
      await restarted.syncFromServer(_owner);
      expect(mirror.asked.length, pulls, reason: 'inside the window: no pull');
      expect(mirror.sent.last, _b1);
      expect(restarted.books.single.pending, isFalse);
      // Firestore's mirror writes toJson, which never carries the mark.
      expect((restarted.books.single..pending = true).toJson().containsKey('pending'), isFalse);
    });

    test('A RE-KEYED BOOK edited here after its migrated copy is sent; one that is not, is not', () async {
      final _Mirror mirror = _Mirror()..stamp = '2026-10-26T09:00:00.000Z';
      final IdeabooksStore store = await _shelf(mirror, <Ideabook>[
        _book('lx3k9a1', '2026-10-25 23:00:00.000', title: 'عدّلته بعد الترحيل'),
        _book('lx3k9a2', '2026-10-01 09:00:00.000', title: 'كما رُحّل'),
      ]);
      const String b2 = '01a0c1d2-0000-7000-8000-0000000000b2';
      mirror.next = const IdeabooksPull(
        migrated: <String, String>{'lx3k9a1': _b1, 'lx3k9a2': b2},
        stamps: <String, String>{_b1: '2026-10-25T01:00:00.000Z', b2: '2026-10-02T09:00:00.000Z'},
        mayMint: true,
      );
      await store.syncFromServer(_owner, force: true);
      expect(mirror.sent, <String>[_b1]);
      expect(store.books.every((Ideabook b) => !b.pending), isTrue);
    });

    test("ANOTHER ACCOUNT'S ID: the mark stays with the book under its new id until a send is taken", () async {
      final _Mirror mirror = _Mirror()..stamp = '2026-10-26T09:00:00.000Z';
      final IdeabooksStore store = await _shelf(mirror, <Ideabook>[_book(_b1, '2026-10-20 09:00:00.000')]);
      mirror.taken.add(_b1);
      await store.renameBook(_b1, 'دفتري', ownerPhone: _owner);
      final String moved = store.books.single.id;
      expect(mirror.sent, <String>['taken $_b1', moved]);
      expect(store.books.single.pending, isFalse, reason: 'the send under the new id was taken');

      // Taken, and the send under the new id fails: the mark stays, under that id, across a restart.
      final _Mirror both = _Mirror()..stamp = '2026-10-26T09:00:00.000Z';
      final IdeabooksStore other = await _shelf(both, <Ideabook>[_book(_b1, '2026-10-20 09:00:00.000')]);
      both
        ..taken.add(_b1)
        ..offline = true;
      await other.renameBook(_b1, 'دفتري', ownerPhone: _owner);
      final String movedAgain = other.books.single.id;
      expect(movedAgain, isNot(_b1));
      expect(both.sent, <String>['taken $_b1']);
      final IdeabooksStore restarted = IdeabooksStore(remote: both);
      await restarted.load(owner: _owner);
      expect(restarted.books.single.id, movedAgain);
      expect(restarted.books.single.pending, isTrue);
      both.offline = false;
      await restarted.syncFromServer(_owner, force: true);
      expect(both.sent, <String>['taken $_b1', movedAgain]);
      expect(restarted.books.single.pending, isFalse);
    });

    test('«أنشئ واحفظ» IS ONE WRITE: a book made holding a photo is sent once, holding it', () async {
      final _Mirror mirror = _Mirror()..stamp = '2026-10-26T09:00:00.000Z';
      final IdeabooksStore store = await _shelf(mirror, <Ideabook>[]);
      final Ideabook? book = await store.createBook('مطبخي', ownerPhone: _owner, photo: photo('a'));
      expect(mirror.sent, <String>[book!.id]);
      expect(book.items.single.photo.id, photo('a').id);
      expect(store.isSaved(photo('a').id), isTrue);
      expect(book.items.single.savedAt, book.createdAt, reason: 'saved as the book was made');
      expect(book.pending, isFalse, reason: 'the one send was taken');
      // The control: made, then saved into, is two.
      final Ideabook? other = await store.createBook('حمامي', ownerPhone: _owner);
      await store.save(photo('b'), other!.id, ownerPhone: _owner);
      expect(mirror.sent, <String>[book.id, other.id, other.id]);
    });

    test("A NEW BOOK's id is the API's: N3 creates the book under the id it is sent", () async {
      final IdeabooksStore api = await _shelf(_Mirror(), <Ideabook>[]);
      expect(isApiId((await api.createBook('أ', ownerPhone: _owner))!.id), isTrue);
    });
  });
}
