// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/// One row of a paginated list, with no SDK type in it.
///
/// The first file of `lib/data/api/`, the package that replaces
/// `lib/data/web_services/` in the Postgres migration. Until the HTTP client
/// exists the rows are still built from Firestore documents (see
/// `UsersFirestore`), but nothing outside that file can tell: a cubit, a model
/// and a test see an id, a payload and the ids of the row's ancestors — the
/// three things a document ever contributed — and a fake in a test is a
/// constructor call rather than an `implements DocumentSnapshot` with an
/// `ignore: subtype_of_sealed_class` above it.
///
/// [ancestors] is the one thing a JSON row would not naturally carry: for two
/// feeds the identity of the parent lives ONLY in the document path (an offer
/// is `users/{customerPhone}/askedServices/{serviceDate}/applications/{id}`;
/// a project under review is `users/{owner}/askedServices/{date}`). Outermost
/// first, so an offer's ancestors are `[customerPhone, serviceDate]` and a
/// project's are `[owner]`. The HTTP endpoints that replace those feeds return
/// the same ids as fields, and the adapter fills [ancestors] from them — the
/// callers do not change again.
/// Where a list continues from, held by the caller and never looked into.
///
/// Today the token is the last document of the previous page (the SDK's own
/// `startAfterDocument` position); tomorrow it is the API's `nextCursor`
/// string, carried opaquely and never re-formatted — the two cursor defects
/// this migration already paid for were a position minted from a display
/// value and a timestamp re-formatted on the way back. `Object`, not
/// `dynamic`, so nothing outside the service that minted it can call into it.
/// `null` means "from the top".
class PageCursor {
  const PageCursor(this.token);

  final Object token;
}

class PageRow {
  const PageRow({
    required this.id,
    required this.data,
    this.ancestors = const <String>[],
  });

  /// The row's own id: a document id today, a uuid tomorrow.
  final String id;

  /// The payload, as the model's `fromJson` takes it.
  final Map<String, dynamic> data;

  /// Ids of the row's parent rows, outermost first; empty for a top-level row.
  final List<String> ancestors;
}

/// One page of rows, together with whether anything is left behind it.
///
/// The pagination methods used to return `List<DocumentSnapshot>?`, where
/// `null` meant end-of-data and an empty-but-non-null list meant "a page did
/// arrive, but a client-side filter rejected every row, so keep paging". Two
/// states that read almost identically at the call site, and every caller had
/// to remember the difference or silently stop a list early.
///
/// Reporting [exhausted] alongside the rows also fixes an off-by-one the old
/// shape could not express: when the final page comes back short, the cursor
/// knows it is spent, but the caller only found out on the *next* call. Until
/// then every list advertised one more page than existed.
///
/// [exhausted] is the SERVER's verdict, never derived by a caller from the
/// page's length: a page a post-filter emptied says nothing about whether more
/// pages exist (see [withRows]).
class QueryPage {
  const QueryPage(this.rows, {required this.exhausted, this.truncated = false});

  /// Nothing left to read — and no query was issued to find that out.
  static const QueryPage end = QueryPage(<PageRow>[], exhausted: true);

  final List<PageRow> rows;

  /// No further page exists behind this one.
  final bool exhausted;

  /// The read took a limit and no cursor, and came back FULL: rows may exist past it that no read
  /// reaches yet (G12, H9, I8 and D9 take a limit of fifty and no cursor), so the list is not
  /// known to be whole. [exhausted] says no further page can be read; this says the end is not the
  /// end of the owner's rows (rev22, N-c on RUN-ENDED).
  final bool truncated;

  bool get isEmpty => rows.isEmpty;
  bool get isNotEmpty => rows.isNotEmpty;
  int get length => rows.length;

  /// The rows a model can be built from: a deleted or malformed document
  /// arrives as a row with an EMPTY payload (see `rowFromDocument`), and a
  /// feed must skip it rather than render a blank card — every model's
  /// `fromJson` is hardened to build from `{}` without throwing, so "skip"
  /// has to be said here; nothing downstream will refuse. (51 fix, c8: the
  /// skip was promised by a comment and performed at one site of nine.)
  Iterable<PageRow> get wellFormed =>
      rows.where((PageRow row) => row.data.isNotEmpty);

  /// The same page with [rows] narrowed, for the wrappers that post-filter.
  ///
  /// Keeps the cursor's verdict intact: filtering every row out of a page says
  /// nothing about whether more pages exist.
  QueryPage withRows(List<PageRow> filtered) =>
      QueryPage(filtered, exhausted: exhausted, truncated: truncated);
}
