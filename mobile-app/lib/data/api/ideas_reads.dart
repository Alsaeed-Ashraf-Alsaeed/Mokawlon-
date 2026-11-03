// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/idea_model.dart';

/// The ideas GALLERY as the cubit consumes it — a page of photographs.
/// `IdeasApi` implements it against C7, a photograph a row; a seam, so a test
/// hands the cubit a store of its own. The cursor lives in the store, per
/// filter shape, as the directory's does: the cubit says `reset` and nothing
/// else.
///
/// WHAT C7 ANSWERS, ON PURPOSE:
///   1. a photograph carries NO contractor phone (C7 withholds it, as C1
///      does) and carries the contractor's SLUG instead, which is the address
///      the photo page opens the profile by (C2). The blocked-users skip and
///      the photo's report menu are keyed by phone, so they are inert on these
///      photographs — the menu draws nothing for an empty phone — until they
///      re-key by account (`contractors_reads.dart`, item 1).
///   2. `trade` and `city` are the pickers' Arabic words; `IdeasApi` turns
///      them into ids through the catalogues, and an unknown word matches
///      NOTHING, as it does in the directory — never the whole gallery.
///   3. the city: the photograph's own, else its contractor's (0203, 0335). A
///      region's own entry («الرياض») is that one entry: C7 has no region
///      filter, where the directory (C1) widens an entry to its region.
///   4. the trades: the photograph's own where it names them, else its
///      contractor's.
///   5. a page is a page of photographs; the cubit's rounds are bounded.
abstract class IdeasReads {
  Future<IdeasPage> paginateIdeas({bool? reset, String? trade, String? city});
}

class IdeasPage {
  const IdeasPage(this.photos, {required this.exhausted});

  static const IdeasPage end = IdeasPage(<IdeaPhoto>[], exhausted: true);

  final List<IdeaPhoto> photos;
  final bool exhausted;
}
