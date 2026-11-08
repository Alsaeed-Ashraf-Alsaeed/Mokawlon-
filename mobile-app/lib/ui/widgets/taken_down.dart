// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// TAKEDOWN READ-ONLY (owner, 8 Nov, first-hand to main2: "Show it read-only"): an item hidden
// after a report's review stays in its owner's own list (/me/properties, /me/listings, /me/ads,
// /me/requests, `takenDown` true), drawn as usual but read-only. Its status pill says why, and
// the row offers no action and opens nothing, because its detail answers 404 and every write on
// it is refused. Nobody else is sent the row.
import 'package:flutter/material.dart';

import '../../styles/app_theme.dart';

const String kTakenDownLabel = 'أُخفي بعد مراجعة بلاغ';

/// The status pill of a row hidden after a report.
class TakenDownPill extends StatelessWidget {
  const TakenDownPill({Key? key}) : super(key: key);

  static const Color _tone = Color(0xFFB4442F);

  @override
  Widget build(BuildContext context) => AppChip(
        label: kTakenDownLabel,
        icon: Icons.visibility_off_outlined,
        color: _tone,
        background: _tone.withValues(alpha: 0.10),
      );
}

/// A list tile's footer for such a row: the pill where the status, the views and the actions were.
class TakenDownFooter extends StatelessWidget {
  const TakenDownFooter({Key? key}) : super(key: key);

  @override
  Widget build(BuildContext context) => const Row(children: <Widget>[TakenDownPill()]);
}

/// The row as drawn, made read-only: it takes no tap and holds no control. Scrolling the list
/// over it still works, because the list's own scroll detector sits above it.
class ReadOnlyRow extends StatelessWidget {
  const ReadOnlyRow({Key? key, required this.child}) : super(key: key);

  final Widget child;

  @override
  Widget build(BuildContext context) => IgnorePointer(child: child);
}
