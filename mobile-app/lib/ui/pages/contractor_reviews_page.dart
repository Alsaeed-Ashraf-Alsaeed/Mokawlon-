// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/contractors_reads.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/app_theme.dart';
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

  /// The contractor's one answer to a review, on his own profile only; null for everybody else.
  final Future<void> Function(RateModel review)? onReply;

  @override
  State<ContractorReviewsPage> createState() => _ContractorReviewsPageState();
}

class _ContractorReviewsPageState extends State<ContractorReviewsPage> {
  // A copy of the list, the same tiles: the profile's own page is not grown by this one.
  late final List<RateModel> _reviews = List<RateModel>.of(widget.first);
  late PageCursor? _cursor = widget.cursor;
  bool _loading = false;

  Future<void> _more() async {
    final PageCursor? at = _cursor;
    if (at == null || _loading) return;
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
