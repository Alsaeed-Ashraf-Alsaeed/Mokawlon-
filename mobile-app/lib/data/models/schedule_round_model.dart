// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'json_parsing.dart';
import 'offer_change_model.dart' show offerChangeDay, offerChangeDayOf;
import 'service_application_model.dart' show RoundBy;

/// What a move in an offer's schedule talk is (B4b, 0514's `schedule_rounds.kind`): a side PROPOSES a new start and end, the other
/// ACCEPTS it (the offer's dates change, final), REFUSES it, or proposes back (which answers it).
enum ScheduleKind { proposed, accepted, refused }

/// How many rows one offer's schedule talk takes: ten, the tenth only an answer (0514: `nth >= 10` refuses a PROPOSAL). So a proposal is
/// filed while fewer than [kMaxScheduleProposals] rows stand, and nothing at all at ten.
const int kMaxScheduleRows = 10;
const int kMaxScheduleProposals = 9;

/// A milestone's end date by its key, as a contractor's proposal and acceptance carry them and as an accepted row keeps what it adopted.
class StageDate {
  const StageDate(this.stageKey, this.endsOn);

  final String stageKey;

  /// A Riyadh calendar day, `YYYY-MM-DD`.
  final String endsOn;

  Map<String, dynamic> toJson() => <String, dynamic>{'stageKey': stageKey, 'endsOn': endsOn};

  @override
  bool operator ==(Object other) => other is StageDate && other.stageKey == stageKey && other.endsOn == endsOn;

  @override
  int get hashCode => Object.hash(stageKey, endsOn);

  @override
  String toString() => 'StageDate($stageKey, $endsOn)';
}

/// One move of an offer's schedule talk, as every reader of an offer publishes it (`schedule`: D11, D12, D18, D19, the approved quote, the
/// moderator's read): no id, no name, no image. Every date is a DAY (`YYYY-MM-DD`, Riyadh), kept as the wire writes it and never read through
/// the phone's zone; '' where the wire sends none (a refusal carries no dates, a proposal no `was` pair).
class ScheduleRound {
  const ScheduleRound({
    required this.ordinal,
    required this.kind,
    required this.by,
    required this.at,
    this.startsOn = '',
    this.endsOn = '',
    this.wasStartsOn = '',
    this.wasEndsOn = '',
    this.shiftDays = 0,
    this.stageDates = const <StageDate>[],
    this.note = '',
  });

  /// The row's place in the offer's talk, starting at 1.
  final int ordinal;
  final ScheduleKind kind;

  /// The side that moved.
  final RoundBy by;

  /// A proposal's dates, an acceptance's ADOPTED dates (after any shift); '' on a refusal.
  final String startsOn;
  final String endsOn;

  /// An acceptance only: the dates it replaced.
  final String wasStartsOn;
  final String wasEndsOn;

  /// An acceptance only: the days a lapsed start was moved forward by (H4, the owner's 20 Nov rule); 0 when none.
  final int shiftDays;

  /// A contractor's proposal (every milestone) and an acceptance's adopted dates; empty for a customer's proposal, a refusal, or an offer
  /// with no milestones.
  final List<StageDate> stageDates;

  /// The message (a proposal's) or the reason (an answer's); '' when none.
  final String note;

  /// The moment, as the API wrote it (an ISO instant).
  final String at;

  bool get hasDates => startsOn.isNotEmpty && endsOn.isNotEmpty;

  /// [at] as an instant, or null where it does not parse.
  DateTime? get when => DateTime.tryParse(at);

  Map<String, dynamic> toJson() => <String, dynamic>{
        'ordinal': ordinal,
        'kind': kind.name,
        'by': by.name,
        'startsOn': startsOn.isEmpty ? null : startsOn,
        'endsOn': endsOn.isEmpty ? null : endsOn,
        'wasStartsOn': wasStartsOn.isEmpty ? null : wasStartsOn,
        'wasEndsOn': wasEndsOn.isEmpty ? null : wasEndsOn,
        'shiftDays': kind == ScheduleKind.accepted ? shiftDays : null,
        'stageDates': stageDates.isEmpty ? null : <Map<String, dynamic>>[for (final StageDate s in stageDates) s.toJson()],
        'note': note,
        'at': at,
      };

  /// One row as the wire (or [toJson]) carries it, or null for a row this build cannot draw: not a map, no known kind or side, or no ordinal.
  /// Unknown keys are ignored, a day that is not a day reads as none, and a missing list reads as empty: a row from an older or a newer
  /// server never throws.
  static ScheduleRound? tryParse(Object? raw) {
    if (raw is! Map) return null;
    final ScheduleKind? kind = _kindFrom(raw['kind']);
    final RoundBy? by = _byFrom(raw['by']);
    final num ordinal = asNum(raw['ordinal']);
    if (kind == null || by == null || ordinal < 1) return null;
    final num shift = asNum(raw['shiftDays']);
    return ScheduleRound(
      ordinal: ordinal.toInt(),
      kind: kind,
      by: by,
      startsOn: _day(raw['startsOn']),
      endsOn: _day(raw['endsOn']),
      wasStartsOn: _day(raw['wasStartsOn']),
      wasEndsOn: _day(raw['wasEndsOn']),
      shiftDays: shift > 0 ? shift.toInt() : 0,
      stageDates: <StageDate>[
        for (final Object? s in asList(raw['stageDates']))
          if (s is Map && asString(s['stageKey']).isNotEmpty && _day(s['endsOn']).isNotEmpty) StageDate(asString(s['stageKey']), _day(s['endsOn'])),
      ],
      note: raw['note'] is String ? (raw['note'] as String).trim() : '',
      at: asString(raw['at']),
    );
  }
}

String _day(Object? v) {
  final DateTime? d = offerChangeDay(v);
  return d == null ? '' : offerChangeDayOf(d);
}

ScheduleKind? _kindFrom(Object? value) {
  final String raw = asString(value).trim();
  for (final ScheduleKind k in ScheduleKind.values) {
    if (k.name == raw) return k;
  }
  return null;
}

RoundBy? _byFrom(Object? value) {
  final String raw = asString(value).trim();
  for (final RoundBy b in RoundBy.values) {
    if (b.name == raw) return b;
  }
  return null;
}

/// The rows in [raw] (a `schedule` list), by their ordinal, at most [kMaxScheduleRows]; whatever cannot be drawn is dropped (and
/// counted by [scheduleRowsIn], which is what the page tells the door it read).
List<ScheduleRound> scheduleRoundsFrom(Object? raw) {
  final List<ScheduleRound> rows = <ScheduleRound>[
    for (final Object? r in asList(raw))
      if (ScheduleRound.tryParse(r) case final ScheduleRound row) row,
  ]..sort((ScheduleRound a, ScheduleRound b) => a.ordinal.compareTo(b.ordinal));
  return rows.take(kMaxScheduleRows).toList();
}

/// How many rows the wire carried in [raw], the ones this build cannot draw included: the number the door compares `seenRounds` with.
int scheduleRowsIn(Object? raw) => asList(raw).whereType<Map>().length;
