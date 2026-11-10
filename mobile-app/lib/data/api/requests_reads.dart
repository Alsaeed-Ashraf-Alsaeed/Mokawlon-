// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import 'page.dart';

/// The PUBLIC reads of the projects board as the cubit consumes them (H5-0b) — the board and one
/// project. `RequestsApi` implements it against the API (D1, D2); a seam, so a test hands the
/// cubit a store of its own. The customer's own projects are `RequestsOwnerReads`, and the writes
/// `RequestsWrites`; neither is here.
///
/// WHAT THE BOARD DOES, ON PURPOSE — numbered, because pages cite them by number:
///   1. THE BOARD HAS TWO TABS: the open board and «المغلقة», every published project that is no
///      longer open — closed, under way, finished (0317; the owner, 29 September 2026: "add cloded
///      tab"); it has no «الكل», which the owner did not ask back — not on the home feed's «see
///      more» (`AskedServicesPage`), nor on the contractor's own «المشاريع» tab (`MyRequestsPage`,
///      not `onlyMine`), which reads the same board (rev, H5-0b-2c). [AskedServiceFilter.all] still
///      answers the open board. The customer's «طلباتي» keeps all three: its rows are
///      `RequestsOwnerReads`, which hold every state.
///   2. [trades] narrows ON THE SERVER — any of them, or a project that named no services (D1
///      `trades`). The rule is `AskedService.matchesServices`' but for one set: a loaded project
///      whose every label was unknown to the catalogue matches no list (0310). A label the
///      catalogue does not hold cannot be sent, and when none can, the board comes back unnarrowed
///      and the cubit narrows it by label.
///   3. BLOCKED CUSTOMERS are left out on the server (the viewer's own blocks, D1).
///   4. (Closed by 0316: the description reaches every reader, as the owner decided on 29
///      September 2026. The number is kept so the ones after it still point right.)
///   5. THE CUSTOMER'S FIRST NAME is all that is sent of them — no surname, no photo, no phone
///      (0318; the owner, 29 Sep) — carried as `posterFirstName`, never as `customerName`.
///   6. "IS THIS MINE" is decided by comparing the row's customer phone with the signed-in one, in
///      five places (the board, «طلباتي», the page twice, the quote section) — and a board row has
///      no customer, so it is never "mine": a customer who opens their own project from the board
///      gets the public page (rev, H5-0b-2b). Their own projects are managed from «طلباتي», whose
///      rows carry the phone the API stamps on them; keying "mine" on the owner's own ids comes with
///      the owner's actions on board rows.
///   7. A CONTRACTOR WITH NO KNOWN TRADE — every service label the catalogue did not hold, kept as
///      free text by the load — has no trade ids, so «تناسب خدماتي» has nothing to send and the
///      board comes back whole (rev, H5-0b-2b). The load report's `unknown_trade` count says how
///      many, at cutover.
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

  /// One project whole, by the API's id or slug — null when it is not shown: pending, rejected,
  /// withdrawn, or never there. A closed, hired or finished project is shown (0317).
  Future<AskedService?> fetchOne(String idOrSlug);

  /// The one write the public page makes: a view, counted once per viewer per day, by the
  /// project's address (D8). True when this view was counted.
  Future<bool> recordView(AskedService project);
}
