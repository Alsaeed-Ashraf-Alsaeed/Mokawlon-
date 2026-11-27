// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../data/models/sponsored_ad_model.dart';
import '../../../logic/sponsored_cubit/sponsored_cubit.dart';
import '../../../logic/users_cubit/user_cubit.dart';
import '../../../shared.dart';
import '../../pages/sponsored_ad_page.dart';
import 'sponsored_card.dart';

/// Where الإعلانات الممولة stand in a board: one after every fifth listing, and the next advert
/// each time (the owner, 27 Nov 2026: «with every 5 listings you have to show an ad … displaying
/// one ad of them after another»).
///
/// One of these belongs to each board's State. It does three jobs, and only these:
///
/// * **Counting** ([rows], [listingAt], [slotOf]): the list holds `listings + listings ~/ every`
///   rows, in blocks of six, five listings and then one advert. An advert follows the fifth listing
///   even when it is the last one loaded, and never stands alone: under five listings, or on an empty
///   list, there is none. With no adverts to show the list is exactly the listings.
/// * **Remembering** ([adFor], [follow], [reset]): a slot keeps the advert it was first given, so
///   the list does not shuffle its adverts when the next page of listings loads or the reader scrolls
///   back up. A new list (a refresh, another tab or filter) forgets them and takes the next ones.
/// * **Taking turns** ([adFor] again): the advert comes from [SponsoredCubit.nextBoardAd], one
///   turn for the whole session, so a second board carries on where the first one stopped.
class BoardAdSlots {
  /// An advert follows every fifth listing.
  static const int every = 5;

  /// How many rows a board of [listings] draws (before its footer): the listings, and, when
  /// [ads] says there is something to show, one advert after the 5th, the 10th ... listing.
  static int rows(int listings, {required bool ads}) =>
      ads ? listings + listings ~/ every : listings;

  /// The listing a row shows, or null when the row is an advert slot.
  static int? listingAt(int row, {required bool ads}) {
    if (!ads) return row;
    final int inBlock = row % (every + 1);
    if (inBlock == every) return null;
    return (row ~/ (every + 1)) * every + inBlock;
  }

  /// Which advert slot an advert row is: 0 for the one after the 5th listing, 1 for the 10th ...
  static int slotOf(int row) => row ~/ (every + 1);

  final Map<int, String> _given = <int, String>{};
  String? _firstId;
  int _count = 0;

  /// The board's rows as they stand now: [firstId] is the id of the first listing (null for none)
  /// and [count] how many there are. A list that is another one — its first listing changed, or it
  /// got shorter — forgets its slots and starts again; the same list longer, which is what loading
  /// the next page makes of it, keeps them.
  void follow(String? firstId, int count) {
    if (firstId != _firstId || count < _count) _given.clear();
    _firstId = firstId;
    _count = count;
  }

  /// Pull-to-refresh: forget every slot.
  void reset() {
    _given.clear();
    _firstId = null;
    _count = 0;
  }

  /// The advert of [slot], from [group] (the board's [SponsoredCubit.visibleStrip], never empty
  /// here). A slot keeps its advert while that advert is still in [group]; otherwise — it is a
  /// slot's first time, or its advert left the group (a blocked publisher, an ended advert) — it
  /// takes the session's next one, [SponsoredCubit.nextBoardAd], not the same as either neighbour's when the group
  /// allows it (with two adverts left and both held by the neighbours, one repeats).
  SponsoredAd adFor(int slot, List<SponsoredAd> group, SponsoredCubit cubit) {
    final String? kept = _given[slot];
    if (kept != null) {
      for (final SponsoredAd ad in group) {
        if (ad.id == kept) return ad;
      }
    }
    final Set<String> beside = <String>{
      if (_given[slot - 1] != null) _given[slot - 1]!,
      if (_given[slot + 1] != null) _given[slot + 1]!,
    };
    final SponsoredAd taken = cubit.nextBoardAd(group, avoid: beside)!;
    _given[slot] = taken.id;
    return taken;
  }
}

/// One advert in a board, as a card among the listings: the padding of the board's own tiles,
/// «إعلان ممول» and the title for a screen reader, and a tap that opens the advert's page.
class BoardAdTile extends StatefulWidget {
  const BoardAdTile({super.key, required this.ad, required this.padding});

  final SponsoredAd ad;
  final EdgeInsetsGeometry padding;

  @override
  State<BoardAdTile> createState() => _BoardAdTileState();
}

class _BoardAdTileState extends State<BoardAdTile> {
  /// An advert's page is being read (I2): a second tap is ignored until it answers, or it would
  /// start a second read and push a second page (the phone lane's reviewer, P27-2).
  bool _opening = false;

  Future<void> _open(BuildContext context, SponsoredAd card) async {
    if (_opening) return;
    // The pushed page reads both cubits — the sponsored one for the view counter and the moderation
    // actions, the users one to resolve the author's live account when the avatar is tapped — and a
    // `MaterialPageRoute` builds outside this subtree, so both are carried across explicitly.
    final SponsoredCubit sponsored = context.read<SponsoredCubit>();
    final UsersCubit users = context.read<UsersCubit>();
    final NavigatorState navigator = Navigator.of(context);
    // A card is not the whole advert (no contact number, one photograph), so the page is read first
    // (I2).
    _opening = true;
    final SponsoredAd? whole;
    try {
      whole = await sponsored.openFromBoard(card.id);
    } finally {
      _opening = false;
    }
    if (!context.mounted) return;
    if (whole == null) {
      // Gone since the group was read (ended, withdrawn, its publisher suspended): the cubit has taken it out
      // of the group, so the slot takes the next advert. A read that failed leaves the group alone, and the
      // same words say try again ([SponsoredCubit.openFromBoard]).
      showAlertToast('تعذر فتح الإعلان الآن، برجاء المحاولة لاحقا', context);
      return;
    }
    final SponsoredAd ad = whole;
    navigator.push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => MultiBlocProvider(
          providers: [
            BlocProvider<SponsoredCubit>.value(value: sponsored),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: SponsoredAdPage(ad: ad),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: widget.padding,
      child: Semantics(
        label: 'إعلان ممول: ${widget.ad.title}',
        child: SponsoredAdCard(
          ad: widget.ad,
          onTap: () => _open(context, widget.ad),
        ),
      ),
    );
  }
}
