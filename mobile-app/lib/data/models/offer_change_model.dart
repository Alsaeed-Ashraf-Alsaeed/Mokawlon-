// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'json_parsing.dart';

/// What a step on an offer's card is: the contractor's «حدد السعر» (the price, the period, the milestones or the parts the
/// offer was sent without), a «تحديث التفاصيل» (message, warranty, milestone names, part names), or the one amounts-only
/// re-split of an agreed offer. Not a round of the price talk (0513): the 20 rounds are never spent by these.
enum OfferChangeKind { priced, details, resplit }

/// One step of an offer that is not a price round (B4a, 0513's `offer_changes`), as every reader of an offer publishes it
/// (`changes`: D11, D12, D18, D19, the approved quote): no id, no name, no image, the NEW values only. The old values are in
/// the step before it or on the offer itself.
///
/// The ordinals SKIP: a step a change and a change back left empty is void, hidden from both parties and still spends its
/// ordinal, so nothing here assumes 1..n, and a page keys on [ordinal].
class OfferChange {
  const OfferChange({
    required this.ordinal,
    required this.kind,
    required this.at,
    this.changed = const <String>[],
    this.price,
    this.startsOn,
    this.endsOn,
    this.message,
    this.warranty,
  });

  /// The step's place in the offer's own list, starting at 1, with gaps.
  final int ordinal;

  final OfferChangeKind kind;

  /// What the step changed. `priced`: price, period, stages, lines. `details`: message, warranty, stage_titles, line_labels.
  /// `resplit`: stages, lines. A name this build does not know is kept: the step is still drawn, with the words it has.
  final List<String> changed;

  /// The price a `priced` step set, or the AGREED price a `resplit` step re-split the amounts to. Null on a `details` step.
  final num? price;

  /// The period a `priced` step set. DAYS (Riyadh calendar days), never instants: built at midnight UTC from the wire's
  /// `YYYY-MM-DD`, so the year, month and day are the server's on a phone in any zone (case 10.2, APP-CHANGE-DATE). Read them
  /// as `.year`, `.month`, `.day` — never `.toLocal()`.
  final DateTime? startsOn;
  final DateTime? endsOn;

  /// The NEW message a `details` step wrote, or null when it did not change it.
  final String? message;

  /// The NEW warranty a `details` step wrote: '' when it CLEARED the warranty, null when it did not touch it.
  final String? warranty;

  /// The moment, as the API wrote it (an ISO instant), the way a round's is kept.
  final String at;

  /// [at] as an instant, or null where it does not parse.
  DateTime? get when => DateTime.tryParse(at);

  bool changes(String field) => changed.contains(field);

  Map<String, dynamic> toJson() => <String, dynamic>{
        'ordinal': ordinal,
        'kind': kind.name,
        'changed': changed,
        'price': price,
        'startsOn': startsOn == null ? null : offerChangeDayOf(startsOn!),
        'endsOn': endsOn == null ? null : offerChangeDayOf(endsOn!),
        'message': message,
        'warranty': warranty,
        'at': at,
      };

  /// One step as the wire (or [toJson]) carries it, or null for a row this build cannot draw: not a map, no known kind, no
  /// ordinal, or a VOID step (the parties' readers never send one; a moderator's does, and a party never reads that).
  /// Unknown keys (`schedule`'s neighbours, `before`, `void`) are ignored, never an error.
  static OfferChange? tryParse(Object? raw) {
    if (raw is! Map) return null;
    if (raw['void'] == true) return null;
    final OfferChangeKind? kind = _kindFrom(raw['kind']);
    final num ordinal = asNum(raw['ordinal']);
    if (kind == null || ordinal < 1) return null;
    final num price = asNum(raw['price']);
    return OfferChange(
      ordinal: ordinal.toInt(),
      kind: kind,
      changed: <String>[
        for (final Object? f in asList(raw['changed']))
          if (f is String && f.isNotEmpty) f,
      ],
      price: price > 0 ? price : null,
      startsOn: offerChangeDay(raw['startsOn']),
      endsOn: offerChangeDay(raw['endsOn']),
      message: raw['message'] is String ? raw['message'] as String : null,
      warranty: raw['warranty'] is String ? raw['warranty'] as String : null,
      at: asString(raw['at']),
    );
  }
}

OfferChangeKind? _kindFrom(Object? value) {
  final String raw = asString(value).trim();
  for (final OfferChangeKind k in OfferChangeKind.values) {
    if (k.name == raw) return k;
  }
  return null;
}

/// The steps in [raw] (a `changes` list), in the order the server sent them; whatever cannot be drawn is dropped.
List<OfferChange> offerChangesFrom(Object? raw) => <OfferChange>[
      for (final Object? r in asList(raw))
        if (OfferChange.tryParse(r) case final OfferChange c) c,
    ];

/// A day as the wire writes it, `YYYY-MM-DD`, as a date at midnight UTC: no zone is ever applied, so the day is the server's
/// whatever the phone's clock says. Null for anything else (a moment, a typo, an impossible day).
DateTime? offerChangeDay(Object? v) {
  if (v is! String) return null;
  final RegExpMatch? m = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(v);
  if (m == null) return null;
  final int y = int.parse(m.group(1)!), mo = int.parse(m.group(2)!), d = int.parse(m.group(3)!);
  final DateTime day = DateTime.utc(y, mo, d);
  // DateTime.utc rolls 2026-02-30 into March: an impossible day is none.
  return day.year == y && day.month == mo && day.day == d ? day : null;
}

/// [day] (from [offerChangeDay]) as `YYYY-MM-DD` again.
String offerChangeDayOf(DateTime day) =>
    '${day.year.toString().padLeft(4, '0')}-${day.month.toString().padLeft(2, '0')}-${day.day.toString().padLeft(2, '0')}';
