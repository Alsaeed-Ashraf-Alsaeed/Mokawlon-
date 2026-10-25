// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/idea_model.dart';

/// The ideas GALLERY as the cubit consumes it — a page of photographs, whichever
/// store answers. `UsersFirestore` implements it by walking contractor documents
/// and flattening each one's portfolio; `IdeasApi` against C7, a photograph a
/// row; a build chooses by `ApiConfig.enabled`. The cursor lives in the store,
/// per filter shape, as the directory's does: the cubit says `reset` and
/// nothing else.
///
/// WHERE THE TWO IMPLEMENTATIONS DIFFER, ON PURPOSE:
///   1. a photograph from the API carries NO contractor phone (C7 withholds it,
///      as C1 does) and carries the contractor's SLUG instead, which is the
///      address the photo page opens the profile by (C2). The blocked-users
///      skip and the photo's report menu are keyed by phone, so they are inert
///      on API photographs — the menu draws nothing for an empty phone — until
///      blocks move to the API and re-key by id (`contractors_reads.dart`,
///      item 1).
///   2. `trade` and `city` are the pickers' Arabic words on both; the API twin
///      turns them into ids through the catalogues, and an unknown word matches
///      NOTHING, as it does in the directory — never the whole gallery.
///   3. the city: Firestore matches the contractor's location word; C7 the
///      photograph's own city, else its contractor's (0203, 0335). A region's
///      own entry («الرياض») is that one entry on both: C7 has no region
///      filter, where the directory (C1) widens an entry to its region.
///   4. the trades: Firestore's are the contractor's whole list; C7's are the
///      photograph's own where it names them, else its contractor's.
///   5. a page: Firestore's is a page of CONTRACTORS, which can hold any number
///      of photographs and often none; C7's is a page of photographs. The
///      cubit's bounded rounds serve both.
abstract class IdeasReads {
  Future<IdeasPage> paginateIdeas({bool? reset, String? trade, String? city});
}

class IdeasPage {
  const IdeasPage(this.photos, {required this.exhausted});

  static const IdeasPage end = IdeasPage(<IdeaPhoto>[], exhausted: true);

  final List<IdeaPhoto> photos;
  final bool exhausted;
}
