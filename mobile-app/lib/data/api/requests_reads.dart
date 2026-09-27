// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import 'page.dart';

/// The PUBLIC reads of the projects board as the cubit consumes them (H5-0b) — the board and one
/// project — whichever store answers. `UsersFirestore` implements it today; `RequestsApi` against
/// the API (D1, D2); a build chooses by `ApiConfig.enabled`. The customer's own projects are
/// `RequestsOwnerReads`, and the writes `RequestsWrites`; neither is here.
///
/// WHERE THE TWO DIFFER, ON PURPOSE — one list, so the next divergence arrives as the sixth and not
/// as a first, and so the day the Firestore half is deleted this is the list of behaviours that stop
/// being divergences and become the behaviour:
///   1. THE BOARD IS OPEN PROJECTS on the API (YOUR-STEPS, 27 Sep: its view holds open rows alone).
///      [AskedServiceFilter.all] answers the open board there, and `closed` answers nothing; the
///      board hides both chips on an API build.
///   2. [trades] narrows ON THE SERVER there — any of them, or a project with none (D1 `trades`) —
///      where Firestore returns the page and the cubit narrows it by label. The rule is the same
///      (`AskedService.matchesServices`); a label the catalogue does not hold cannot be sent, and
///      when none can, the API board comes back unnarrowed and the cubit narrows it as on Firestore.
///   3. BLOCKED CUSTOMERS are left out on the server there (the viewer's own blocks, D1); a Firestore
///      row carries the customer's phone and the cubit drops it by `BlockedUsers`.
///   4. THE DESCRIPTION reaches a contractor and the project's own customer only there (0305):
///      anyone else's rows arrive with `detailsWithheld` and no text.
///   5. THE CUSTOMER is not sent at all there — no name, no photo, no phone (YOUR-STEPS, 27 Sep).
abstract class RequestsReads {
  /// The board, newest first, a page at a time: [reset] starts from the top, and otherwise the page
  /// after the last one this reader answered for the same question. [postedAfter] is a `YYYY-MM-DD`
  /// Riyadh date (`PostedSince.cutoff`).
  Future<QueryPage> fetchBoard({
    bool reset = false,
    AskedServiceFilter filter = AskedServiceFilter.open,
    String? postedAfter,
    List<String> trades = const <String>[],
  });

  /// One project whole, by the API's id or slug — null when it is not on the board (no longer
  /// open, withdrawn, or never there). Firestore answers null: its rows arrive whole from the
  /// board, and a public read by address does not exist there.
  Future<AskedService?> fetchOne(String idOrSlug);
}
