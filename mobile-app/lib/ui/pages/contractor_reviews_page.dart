// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Shown again (owner, 12 Nov 2026: «update any page you navigate to it», and every push refreshes the page it is heard
// on): a push heard while the list is on screen reads it again from the top, as far as it was walked, quietly.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/contractor_reviews.dart' show ContractorReviews;
import 'package:real_state/data/api/contractors_reads.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

/// How many reviews the profile draws before «عرض كل تقييمات المشاريع».
const int kReviewsOnProfile = 6;

/// The words this page and the profile's link to it say.
///
/// A contractor's PROJECT reviews (the owner, 12 Nov 2026, through mokawlon-25's crop of a contractor's page): the card above
/// this list, «التقييم العام», counts every kind of rating an account has (projects, properties and goods), so a list headed
/// «التقييمات (0)», «لا توجد تقييمات بعد» under «التقييم العام 1.0 — من 1 تقييم» said there were none where there was one. The
/// list holds project reviews only, so it says so, and its link no longer repeats the card's «عرض كل التقييمات», which opens
/// every kind.
const String kProjectReviewsTitle = 'تقييمات المشاريع';
const String kProjectReviewsNone = 'لا توجد تقييمات مشاريع بعد';
const String kAllReviewsLink = 'عرض كل تقييمات المشاريع';
const String kLoadMore = 'عرض المزيد';
const String kLoadMoreFailed = 'تعذر تحميل المزيد، حاول مرة أخرى';

/// Past this many reviews in hand, the list is not read again: a walk back down would be seven requests and more.
const int kReviewsAgainMaxRows = 90;

/// Every review of one contractor, newest first (C3, fifteen a page): «عرض كل تقييمات المشاريع» on the
/// profile, which draws six. Before it, a profile with 39 reviews showed six of them and had no way
/// to the rest (the full walk's bulk pass, 9 Nov).
///
/// Starts from the page the profile already holds and that page's cursor, so opening it reads
/// nothing; «عرض المزيد» asks for the next page only when tapped, as the site's lists do. The tiles
/// are the profile's own objects, so a reply written here shows there too.
class ContractorReviewsPage extends StatefulWidget {
  const ContractorReviewsPage({
    super.key,
    required this.total,
    required this.first,
    required this.cursor,
    required this.loadMore,
    this.readFirst,
    this.onReply,
  });

  /// The served count (C2's `ratingCount`), for the title.
  final int total;

  /// The reviews the profile already holds: C3's first page.
  final List<RateModel> first;

  /// Where C3 continues after [first]; null when [first] is all of them.
  final PageCursor? cursor;

  /// The next page after a cursor (`UsersCubit.loadReviewsPage`).
  final Future<ReviewsPage> Function(PageCursor cursor) loadMore;

  /// C3's first page, asked again when the list is shown again; null and the list keeps what it was handed.
  final Future<ReviewsPage> Function()? readFirst;

  /// The contractor's one answer to a review, on his own profile only; null for everybody else.
  final Future<void> Function(RateModel review)? onReply;

  @override
  State<ContractorReviewsPage> createState() => _ContractorReviewsPageState();
}

class _ContractorReviewsPageState extends State<ContractorReviewsPage> with ReadsAgainWhenShown<ContractorReviewsPage> {
  // A copy of the list, the same tiles: the profile's own page is not grown by this one.
  late final List<RateModel> _reviews = List<RateModel>.of(widget.first);
  late PageCursor? _cursor = widget.cursor;
  bool _loading = false;

  /// True while [readAgain] walks the list from the top; «عرض المزيد» waits for it.
  bool _again = false;

  /// Numbers each walk; a reply written while one is out makes it stale (its tiles would not carry the reply).
  int _walks = 0;

  /// The list again from the top, as far as it was walked (fifteen a page), and «عرض المزيد» goes on from the new last
  /// review. The tiles stay while it runs; a failure keeps them and says nothing. Not while «عرض المزيد» is out.
  @override
  Future<void> readAgain() async {
    final Future<ReviewsPage> Function()? first = widget.readFirst;
    if (first == null || _loading || _again || _reviews.length > kReviewsAgainMaxRows) return;
    final int walk = ++_walks;
    final int want = _reviews.length;
    final List<RateModel> fresh = <RateModel>[];
    PageCursor? next;
    bool exhausted = false;
    _again = true;
    try {
      final int rounds = want ~/ ContractorReviews.pageSize + 2;
      for (int round = 0; round < rounds; round++) {
        final ReviewsPage page = round == 0 ? await first() : await widget.loadMore(next!);
        // One walk is one keyset read from the top: its pages cannot overlap.
        fresh.addAll(page.reviews);
        exhausted = page.exhausted;
        next = page.cursor;
        if (exhausted || next == null || fresh.length >= want) break;
      }
    } finally {
      _again = false;
    }
    if (!mounted || walk != _walks) return;
    setState(() {
      _reviews
        ..clear()
        ..addAll(fresh);
      _cursor = exhausted ? null : next;
    });
  }

  Future<void> _more() async {
    final PageCursor? at = _cursor;
    if (at == null || _loading || _again) return;
    setState(() => _loading = true);
    try {
      final ReviewsPage page = await widget.loadMore(at);
      if (!mounted) return;
      setState(() {
        // By id: a page boundary that moved under a new review must not draw one twice.
        final Set<String> held = <String>{for (final RateModel r in _reviews) r.id};
        _reviews.addAll(page.reviews.where((RateModel r) => r.id.isEmpty || !held.contains(r.id)));
        _cursor = page.exhausted ? null : page.cursor;
      });
    } catch (e) {
      if (!mounted) return;
      showAlertToast(e is ApiException ? apiMessage(e) : kLoadMoreFailed, context);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _reply(RateModel review) async {
    await widget.onReply!(review);
    _walks++;
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final int total = widget.total > _reviews.length ? widget.total : _reviews.length;
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, '$kProjectReviewsTitle ($total)'),
      body: ListView(
        padding: EdgeInsets.fromLTRB(14.w, 12.h, 14.w, 24.h),
        children: <Widget>[
          for (final RateModel review in _reviews)
            ReviewTile(
              review: review,
              onReply: widget.onReply != null && !review.hasReply ? () => _reply(review) : null,
            ),
          if (_cursor != null)
            Padding(
              padding: EdgeInsets.only(top: 4.h),
              child: Center(
                child: _loading
                    ? SizedBox(width: 24.r, height: 24.r, child: const CircularProgressIndicator(strokeWidth: 2))
                    : OutlinedButton(onPressed: _more, child: const Text(kLoadMore)),
              ),
            ),
        ],
      ),
    );
  }
}
