// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The home carousel's minimum length, over C7's pages (IdeasReads). A page can yield fewer new
// photographs than it holds — one seen already is not drawn twice — and the loader used to stop at
// the first round that produced anything at all, which put exactly one tile at the top of the home
// screen. These pin the floor that replaced it, and the bound that still stops it from walking the
// gallery.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/ideas_reads.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';

class _Ideas implements IdeasReads {
  _Ideas(this._pages);
  final List<IdeasPage> _pages;
  int calls = 0;

  @override
  Future<IdeasPage> paginateIdeas({bool? reset, String? trade, String? city, int? limit}) async {
    calls++;
    if (_pages.isEmpty) return IdeasPage.end;
    return _pages.removeAt(0);
  }
}

int _serial = 0;

/// A page of C7's that yields [photos] new photographs.
IdeasPage _page(int photos, {bool exhausted = false}) => IdeasPage(<IdeaPhoto>[
      for (int i = 0; i < photos; i++) _photo('p${_serial++}'),
    ], exhausted: exhausted);

IdeaPhoto _photo(String id) => IdeaPhoto(
    imageUrl: 'https://files.example.invalid/ideas/$id.webp', title: id, note: '', contractorPhone: '',
    contractorName: 'مقاول', contractorImageUrl: '', contractorLocation: 'الخرج', portfolioId: id);

Future<UsersCubit> _cubit(_Ideas ideas) async {
  final UsersCubit cubit = UsersCubit()..ideasReads = ideas;
  addTearDown(cubit.close);
  return cubit;
}

void main() {
  group('paginateIdeas honours a minimum', () {
    test('keeps paging until the home floor is met', () async {
      final _Ideas ideas = _Ideas(<IdeasPage>[_page(1), _page(2)]);
      final UsersCubit cubit = await _cubit(ideas);

      await cubit.paginateIdeas(minPhotos: UsersCubit.homeIdeasMinPhotos);

      expect(<int>[cubit.ideas.length, ideas.calls], <int>[3, 2]);
    });

    test('the first round still ends a default load', () async {
      final _Ideas ideas = _Ideas(<IdeasPage>[_page(1), _page(2)]);
      final UsersCubit cubit = await _cubit(ideas);

      // What the gallery's "load more" asks for: one page, not a floor. A
      // scroll that fetched three photos' worth of pages per tick would undo
      // the budget the round loop exists to protect.
      await cubit.paginateIdeas();

      expect(<int>[cubit.ideas.length, ideas.calls], <int>[1, 1]);
    });

    test('the floor is a floor on the list, not a quota per call', () async {
      final _Ideas ideas = _Ideas(<IdeasPage>[_page(2), _page(1), _page(3)]);
      final UsersCubit cubit = await _cubit(ideas);

      await cubit.paginateIdeas(minPhotos: UsersCubit.homeIdeasMinPhotos);
      expect(<int>[cubit.ideas.length, ideas.calls], <int>[3, 2]);

      // Three already in hand, so the next home-shaped call asks for one more
      // page rather than another three photos.
      await cubit.paginateIdeas(minPhotos: UsersCubit.homeIdeasMinPhotos);
      expect(<int>[cubit.ideas.length, ideas.calls], <int>[6, 3]);
    });

    test('an exhausted gallery ends the load below the floor', () async {
      final _Ideas ideas = _Ideas(<IdeasPage>[_page(1, exhausted: true), _page(5)]);
      final UsersCubit cubit = await _cubit(ideas);

      await cubit.paginateIdeas(minPhotos: UsersCubit.homeIdeasMinPhotos);

      // One photo is all there is. Asking for three must not turn that into
      // more pages looking for pictures that do not exist.
      expect(<int>[cubit.ideas.length, ideas.calls], <int>[1, 1]);
    });

    test('a sparse gallery still stops at the round bound', () async {
      // Ten pages that yield nothing. The floor must not become a licence to
      // walk the whole gallery.
      final _Ideas ideas = _Ideas(List<IdeasPage>.generate(10, (_) => _page(0)));
      final UsersCubit cubit = await _cubit(ideas);

      await cubit.paginateIdeas(minPhotos: UsersCubit.homeIdeasMinPhotos);

      expect(cubit.ideas, isEmpty);
      expect(ideas.calls, 5);
    });
  });
}
