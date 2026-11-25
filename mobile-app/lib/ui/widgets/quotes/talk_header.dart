// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/offer_change_model.dart';
import '../../../data/models/service_application_model.dart';
import '../../../styles/app_theme.dart';
import '../project_plan/plan_widgets.dart' show formatRiyals;
import 'negotiation_thread.dart' show kLastRoundLine, kWaitsOnYouLine, talkStateLine;

const Color _amber = Color(0xFFB26A00);
const Color _green = Color(0xFF2E7D32);

/// The head of the offer's path on BOTH sides (offrw B6, plan §6.7): «السعر الحالي: X», the offer's first price struck under it once
/// it moved, and where the talk stands ([talkStateLine]: «بانتظار ردك», «تم الاتفاق على X», «هذه آخر جولة: اقبل السعر أو ارفضه»,
/// «انتهت جولات التفاوض»). The customer's card had it since 18 Nov 2026; the contractor's page draws the same widget, so the
/// contractor too is told why his price buttons are gone at the nineteenth round and that the talk is over (review B of push 4a, L-2).
///
/// Drawn once the price was talked over or a «حدد السعر» step set the PRICE ([isShownFor]); nothing before that, so an offer nobody has
/// moved shows no header, and neither does one whose only «priced» step set the dates (the price never moved there: the step under
/// it already says what the offer was sent at).
class TalkHeader extends StatelessWidget {
  const TalkHeader({
    super.key,
    required this.application,
    required this.viewerIsCustomer,
    this.waitsSaidBelow = false,
    this.answerable = true,
  });

  final ServiceApplication application;

  /// Decides the words: the customer's header says «(رفضته)» after the price he refused and still stands.
  final bool viewerIsCustomer;

  /// The step that waits on the viewer already says «بانتظار ردك», beside its answers: the header does not say it a second time
  /// (the contractor's page; the customer's card has no such tag).
  final bool waitsSaidBelow;

  /// The viewer has their doors open: nothing locks the offer for them (a project closed or taken down, a block). Where it is false the
  /// header does not ASK them for an answer — neither «بانتظار ردك» nor «هذه آخر جولة: اقبل السعر أو ارفضه» — since there is no button
  /// below it to give one; the lock line (the contractor's) or the decision step (the customer's) says why. The schedule talk's
  /// `scheduleStateLine(…, answerable:)` has the same rule (review A, F2; review B, L-3). What the talk IS — agreed, over — is still said.
  final bool answerable;

  /// Whether [q] has a header: a price round was filed, or the contractor set the PRICE afterwards («حدد السعر»: a `priced` step that
  /// changed it). A `priced` step that only set the dates moved no price, so «السعر الحالي» over it would be the number the offer was
  /// sent at, said twice (review B, N-1).
  static bool isShownFor(ServiceApplication q) =>
      q.hasNegotiation || q.changes.any((OfferChange c) => c.kind == OfferChangeKind.priced && c.changes('price'));

  @override
  Widget build(BuildContext context) {
    final ServiceApplication q = application;
    if (!isShownFor(q)) return const SizedBox.shrink();
    final ({num price, int days})? first = q.offeredTerms;
    final bool moved = first != null && first.price > 0 && q.hasPrice && first.price != q.price;
    final String? said = talkStateLine(q, viewerIsCustomer: viewerIsCustomer);
    final bool asks = said == kWaitsOnYouLine || said == kLastRoundLine;
    final String? state = asks && (!answerable || (waitsSaidBelow && said == kWaitsOnYouLine)) ? null : said;
    final Color stateTone = q.isAgreed
        ? _green
        : state == kWaitsOnYouLine || state == kLastRoundLine
            ? _amber
            : AppTheme.textSecondary;
    return Column(
      key: const ValueKey<String>('talkHeader'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        if (q.hasPrice)
          // A Wrap: at the largest text size on a small phone the price and the struck one break onto two lines rather
          // than run past the box.
          Wrap(
            spacing: 8.w,
            runSpacing: 2.h,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: <Widget>[
              Text(
                // After the customer refused this very price it still stands, and the card says so (LD-1).
                'السعر الحالي: ${formatRiyals(q.price)}${viewerIsCustomer && q.customerRefusedStandingPrice ? ' (رفضته)' : ''}',
                key: const ValueKey<String>('talkCurrent'),
                style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.w800, color: AppTheme.textPrimary),
              ),
              if (moved)
                Text(
                  formatRiyals(first.price),
                  key: const ValueKey<String>('talkFirstPrice'),
                  style: TextStyle(fontSize: 11.5.r, color: AppTheme.textFaint, decoration: TextDecoration.lineThrough),
                ),
            ],
          ),
        if (state != null) ...<Widget>[
          SizedBox(height: 4.h),
          Text(
            state,
            key: const ValueKey<String>('talkState'),
            style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w800, color: stateTone),
          ),
        ],
      ],
    );
  }
}
