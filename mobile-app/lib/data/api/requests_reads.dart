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
///   1. THE BOARD HAS TWO TABS on the API and three chips on Firestore. The API's are the open
///      board and «المغلقة», every published project that is no longer open — closed, under way,
///      finished (0317; the owner, 29 September 2026: "add cloded tab"); it has no «الكل», which
///      the owner did not ask back. So a page asks the store twice before drawing a chip:
///      [holdsClosed] for «المغلقة» (both stores now) and [holdsAll] for «الكل» (Firestore only) —
///      the home feed's «see more» (`AskedServicesPage`) and the contractor's own «الطلبات» tab
///      (`MyRequestsPage`, not `onlyMine`), which reads the same board (rev, H5-0b-2c). On the API
///      [AskedServiceFilter.all] still answers the open board. The customer's «طلباتي» keeps all
///      three: its rows are `RequestsOwnerReads`, which hold every state.
///   2. [trades] narrows ON THE SERVER there — any of them, or a project that named no services
///      (D1 `trades`) — where Firestore returns the page and the cubit narrows it by label. The rule
///      is `AskedService.matchesServices`' but for one set: a loaded project whose every label was
///      unknown to the catalogue matches no list there (0310), where Firebase matched it for a
///      contractor offering that label. A label the catalogue does not hold cannot be sent, and
///      when none can, the API board comes back unnarrowed and the cubit narrows it as on Firestore.
///   3. BLOCKED CUSTOMERS are left out on the server there (the viewer's own blocks, D1); a Firestore
///      row carries the customer's phone and the cubit drops it by `BlockedUsers`.
///   4. (Closed by 0316: the description reaches every reader on both, as the owner decided on
///      29 September 2026. The number is kept so the ones after it still point right.)
///   5. THE CUSTOMER'S FIRST NAME is all of them sent there — no surname, no photo, no phone (0318;
///      the owner, 29 Sep) — carried as `posterFirstName`, never as `customerName`, which a Firestore
///      row fills with the whole name.
///   6. "IS THIS MINE" is decided by comparing the row's customer phone with the signed-in one, in
///      five places (the board, «طلباتي», the page twice, the quote section) — and an API row has no
///      customer, so it is never "mine" there: a customer who opens their own project from the board
///      gets the public page (rev, H5-0b-2b). Their own projects are managed from «طلباتي», whose
///      rows carry the phone the API stamps on them; keying "mine" on the owner's own ids comes with
///      the owner's actions on board rows.
///   7. A CONTRACTOR WITH NO KNOWN TRADE — every service label the catalogue did not hold, kept as
///      free text by the load — has no trade ids there, so «تناسب خدماتي» has nothing to send and
///      the board comes back whole; on Firebase their own labels narrowed it (rev, H5-0b-2b). The
///      load report's `unknown_trade` count says how many, at cutover.
abstract class RequestsReads {
  /// Whether this board holds closed projects at all — asked by the pages, never by `ApiConfig`,
  /// so a page cannot offer a chip its store answers nothing for (divergence 1), and a test can
  /// hand the page a store rather than a build define. Firestore: yes; the API: yes, since 0317.
  bool get holdsClosed;

  /// Whether this board answers «الكل» — open and closed together — as a list of its own.
  /// Firestore: yes; the API: no — its two tabs are two questions, and the owner asked for the
  /// closed one only (divergence 1). A page draws «الكل» only over a store that says yes.
  bool get holdsAll;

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
  /// withdrawn, or never there. A closed, hired or finished project is shown (0317). Firestore
  /// answers null: its rows arrive whole from the board, and a public read by address does not
  /// exist there.
  Future<AskedService?> fetchOne(String idOrSlug);

  /// The one write the public page makes: a view, counted once per viewer per day. Firestore
  /// bumps the document by its customer's phone and date; the API counts it by the project's
  /// address (D8) — so a row the API's board answered, which carries no phone, is never written
  /// to Firestore by the wrong key. True when this view was counted.
  Future<bool> recordView(AskedService project);
}
