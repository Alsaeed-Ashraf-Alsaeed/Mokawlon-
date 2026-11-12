// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'api_client.dart';

/// One row of a paginated list, with no SDK type in it.
///
/// The first file of `lib/data/api/`, the package that replaced
/// `lib/data/web_services/` in the Postgres migration. The rows were first
/// built from Firestore documents and are now built from the API's answers,
/// and nothing outside the builder can tell: a cubit, a model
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
/// project's are `[owner]`. The API sends none: an offer it answers carries
/// its project's address as a field (`projectApiId`, read by
/// `UsersCubit.offerFrom`).
/// Where a list continues from, held by the caller and never looked into.
///
/// The token was once the last document of the previous page (the Firestore
/// SDK's own `startAfterDocument` position); it is now the API's (its
/// `nextCursor` string, for most lists), carried opaquely and never re-formatted — the two cursor defects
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

  /// The row's own id: the API's.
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
  const QueryPage(this.rows, {required this.exhausted});

  /// Nothing left to read — and no query was issued to find that out.
  static const QueryPage end = QueryPage(<PageRow>[], exhausted: true);

  final List<PageRow> rows;

  /// No further page exists behind this one.
  final bool exhausted;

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
      QueryPage(filtered, exhausted: exhausted);
}

/// One page of an owner's own list at [path], as [ownerPageQuery] asks for it. A cursor the list
/// refuses (400 `bad_cursor`: one minted before its shape changed) is dropped and the list read
/// from its first page, as the site does; its readers keep each row once. They keep the SET, not
/// the order: the first page is appended after the rows already drawn, so a row newer than those,
/// posted while the list was open, is drawn below them until the next refresh. That is kept on
/// purpose (rev22's F-2 on MINE-CURSOR-APP): a cursor is refused only when its shape changes under
/// an open list, a deploy, and a row arriving in that moment is rarer still; replacing the list
/// instead would cost the reader the place they scrolled to. Nothing is lost or drawn twice.
Future<Map<String, dynamic>> readOwnerPage(ApiClient client, String path, int limit, PageCursor? after,
    {Map<String, String> filter = const <String, String>{}}) async {
  try {
    return await client.getJson(path, query: <String, String>{...ownerPageQuery(limit, after), ...filter}, auth: true);
  } on ApiException catch (e) {
    if (after == null || e.code != 'bad_cursor') rethrow;
    return client.getJson(path, query: <String, String>{...ownerPageQuery(limit, null), ...filter}, auth: true);
  }
}

/// An owner's own list (G12 «عقاراتي», H9 «عروضي», I8 «إعلاناتي», D9 «طلباتي»): the query for one
/// page, with [after]'s cursor when there is one. Each list mints its own cursor and refuses another
/// list's (400 `bad_cursor`, MINE-CURSOR-b), so a cursor goes back only to the list that gave it,
/// verbatim — never built, never shared.
Map<String, String> ownerPageQuery(int limit, PageCursor? after) => <String, String>{
      'limit': '$limit',
      if (after != null && after.token is String) 'cursor': after.token as String,
    };

/// The cursor an owner list's answer names for its next page, or null at the list's end.
PageCursor? ownerNextCursor(Map<String, dynamic> json) {
  final Object? next = json['nextCursor'];
  return next is String && next.isNotEmpty ? PageCursor(next) : null;
}
