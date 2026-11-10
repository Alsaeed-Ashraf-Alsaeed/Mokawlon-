// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/api_client.dart';
import '../../../data/api/api_messages.dart';
import '../../../data/models/asked_service_model.dart';
import '../../../data/models/rate__model.dart';
import '../../../shared.dart';
import '../../pages/contractor_reviews_page.dart' show kLoadMore, kLoadMoreFailed;
import '../reviews/review_widgets.dart';

/// The list's words, the site's word for word (requestDetail.ts; agreed with the site's lane, 9 Nov).
const String kPosterReviewsTitle = 'تقييمات المقاولين لصاحب الطلب';

/// Each review's author line: the reviewer is never named, as the server never sends them.
const String kPosterReviewAuthor = 'مقاول';

/// The customer's answer under a review.
const String kPosterReplyLabel = 'رد صاحب الطلب';

/// «تقييمات المقاولين لصاحب الطلب» (0391; the owner, 9 Nov, items 15 and 17: "a rate and comment"):
/// the ratings a project's customer received as a customer, newest first, each its stars, comment
/// and the customer's own reply, under the average «تقييم صاحب الطلب» shows. D2's three come with
/// the page; «عرض المزيد» appends the next page (G2) only when tapped, and a failure says
/// «تعذر تحميل المزيد، حاول مرة أخرى» and keeps the button. The page draws no section for a
/// customer nobody has rated: its row already says «لا يوجد تقييم بعد».
class PosterReviewsList extends StatefulWidget {
  const PosterReviewsList({super.key, required this.first, required this.loadMore});

  /// D2's `posterReviews`: the newest ratings and the cursor to the rest.
  final PosterReviewsPage first;

  /// G2's page after a cursor (`UsersCubit.loadPosterReviews`): null when the project is no longer
  /// shown.
  final Future<PosterReviewsPage?> Function(String cursor) loadMore;

  @override
  State<PosterReviewsList> createState() => _PosterReviewsListState();
}

class _PosterReviewsListState extends State<PosterReviewsList> {
  late final List<PosterReview> _reviews = List<PosterReview>.of(widget.first.items);
  late String? _cursor = widget.first.nextCursor;
  bool _loading = false;

  Future<void> _more() async {
    final String? at = _cursor;
    if (at == null || _loading) return;
    setState(() => _loading = true);
    try {
      final PosterReviewsPage? page = await widget.loadMore(at);
      if (!mounted) return;
      if (page == null) {
        showAlertToast(kLoadMoreFailed, context);
        return;
      }
      setState(() {
        _reviews.addAll(page.items);
        _cursor = page.nextCursor;
      });
    } catch (e) {
      if (!mounted) return;
      // No network is said as such; any other refusal — a cursor the server did not mint — is the
      // list's own failure line.
      showAlertToast(e is ApiException && e.isNetwork ? apiMessage(e) : kLoadMoreFailed, context);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        for (final PosterReview r in _reviews)
          // No phone, so no report control and no reply button: the tile is the reading half only.
          ReviewTile(
            review: RateModel(
              rateAdderPhone: '',
              date: r.writtenAt,
              rate: r.rate,
              raterName: kPosterReviewAuthor,
              body: r.body,
              reply: r.reply,
              replyDate: r.repliedAt,
            ),
            reportable: false,
            replyLabel: kPosterReplyLabel,
            replyIcon: Icons.person_outline,
          ),
        if (_cursor != null)
          Padding(
            padding: EdgeInsets.only(top: 2.h),
            child: Center(
              child: _loading
                  ? SizedBox(width: 24.r, height: 24.r, child: const CircularProgressIndicator(strokeWidth: 2))
                  : OutlinedButton(onPressed: _more, child: const Text(kLoadMore)),
            ),
          ),
      ],
    );
  }
}
