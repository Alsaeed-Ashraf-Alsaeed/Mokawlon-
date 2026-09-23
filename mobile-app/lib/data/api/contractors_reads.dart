// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'page.dart';

/// The contractors DIRECTORY as the cubit consumes it — one paginator with a
/// cursor registry keyed by the filter shape, exactly `UsersFirestore`'s —
/// whichever store answers. `UsersFirestore` implements it today;
/// `ContractorsApi` against C1; a build chooses by `ApiConfig.enabled`.
/// Only the directory feed is behind this seam (54b): the profile, its
/// reviews and the ideas floor are their own batches, and every write stays
/// on `UsersFirestore` until the write flip.
///
/// WHERE THE TWO IMPLEMENTATIONS DIFFER, ON PURPOSE (the list a fourth joins):
///   1. a card from the API carries NO phone (the directory withholds it by
///      design — bulk harvest) and no `jobsDone` list; the blocked-users skip,
///      the save button and the report sheet are keyed by phone today and are
///      inert on API rows until the saved/blocked lists move to the API and
///      re-key by id (the plan's L/M batch). Stated, not papered.
///   2. `service` is an Arabic label on both; the API twin turns it into a
///      trade id through the catalogue — an unknown label matches NOTHING,
///      as an unknown place does, never the whole directory.
///   3. the rating order: Firestore ignores `service`/`location` under it
///      (no composite index); the API applies them. The API is the intended
///      behaviour; the Firestore one is the index's limit.
abstract class ContractorsReads {
  Future<QueryPage> paginateAllWorkers({
    bool? reset,
    String? service,
    String? location,
    bool? byRating,
  });
}
