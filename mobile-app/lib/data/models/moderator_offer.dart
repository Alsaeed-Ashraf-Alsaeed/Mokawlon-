// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A moderator's read of ONE offer's whole path (offrw B2, push 4a; plan §13.1 B4 item 10, case 4.1; the API's
// `GET /admin/applications/:appId`, 0513), opened from the report card of an offer. Offers have no takedown, so this READS: what
// the parties did, in order, and what the contractor wrote, with the steps the parties never see.
import 'schedule_round_model.dart';
import 'service_application_model.dart';

/// One step of the offer outside the price talk, as the moderator reads it: the wire's own words kept as strings (a day stays
/// `YYYY-MM-DD`), a step a change and a change back left empty kept with [hidden] and what each field was before ([before]).
class ModeratorStep {
  const ModeratorStep({
    required this.ordinal,
    required this.kind,
    required this.changed,
    required this.at,
    this.price,
    this.startsOn,
    this.endsOn,
    this.message,
    this.warranty,
    this.hidden = false,
    this.before = const <String, dynamic>{},
  });

  final int ordinal;

  /// `priced`, `details` or `resplit`; a kind this build does not know is kept and drawn plainly.
  final String kind;
  final List<String> changed;
  final String at;
  final num? price;
  final String? startsOn;
  final String? endsOn;
  final String? message;
  final String? warranty;

  /// The wire's `void`: neither party is ever shown the step.
  final bool hidden;

  /// What a `details` step's fields were before its first save (message, warranty, stage_titles, line_labels), as sent.
  final Map<String, dynamic> before;

  DateTime? get when => DateTime.tryParse(at);

  static ModeratorStep? tryParse(Object? raw) {
    if (raw is! Map) return null;
    final Object? ordinal = raw['ordinal'];
    if (ordinal is! num || !ordinal.isFinite) return null;
    String? text(Object? v) => v is String ? v : null;
    return ModeratorStep(
      ordinal: ordinal.toInt(),
      kind: text(raw['kind']) ?? '',
      changed: <String>[for (final Object? c in (raw['changed'] is List ? raw['changed'] as List : const <dynamic>[])) if (c is String) c],
      at: text(raw['at']) ?? '',
      price: raw['price'] is num ? raw['price'] as num : null,
      startsOn: text(raw['startsOn']),
      endsOn: text(raw['endsOn']),
      message: text(raw['message']),
      warranty: text(raw['warranty']),
      hidden: raw['void'] == true,
      before: raw['before'] is Map ? Map<String, dynamic>.from(raw['before'] as Map) : const <String, dynamic>{},
    );
  }
}

/// One message the contractor wrote through «تحديث التفاصيل», in the order written.
class ModeratorMessage {
  const ModeratorMessage({required this.ordinal, required this.message, required this.at});
  final int ordinal;
  final String message;
  final String at;

  static ModeratorMessage? tryParse(Object? raw) {
    if (raw is! Map || raw['ordinal'] is! num || raw['message'] is! String) return null;
    return ModeratorMessage(ordinal: (raw['ordinal'] as num).toInt(), message: raw['message'] as String, at: raw['at'] is String ? raw['at'] as String : '');
  }
}

/// The whole answer.
class ModeratorOffer {
  const ModeratorOffer({
    required this.offerId,
    required this.contractorName,
    required this.customerName,
    required this.projectStatus,
    required this.projectDeleted,
    required this.status,
    this.closedByBlock = false,
    this.cancelledByModerator = false,
    required this.price,
    required this.filedAt,
    required this.rounds,
    required this.steps,
    required this.messages,
    this.schedule = const <ScheduleRound>[],
  });

  final String offerId;
  final String contractorName;
  final String customerName;
  final String projectStatus;
  final bool projectDeleted;

  /// The offer's own status on the wire (`pending`, `approved`, `rejected`, `withdrawn`).
  final String status;

  /// Whether the customer's block ended the offer (BL1's `closedByBlock`, on the quote the moderator reads as every reader carries it): a moderator
  /// reads that a block closed it, where the parties read it in their own words. False from a server before BL1.
  final bool closedByBlock;

  /// Whether a moderator's takedown of the project ended the offer (`cancelledByModerator`, on the quote the moderator reads as every reader carries
  /// it): a moderator reads that a moderator's cancel closed it, where the parties read it in their own words. False from a server before the mark.
  final bool cancelledByModerator;
  final num price;
  final String filedAt;
  final List<QuoteRound> rounds;
  final List<ModeratorStep> steps;
  final List<ModeratorMessage> messages;

  /// The offer's schedule talk (0514), both sides' moves in order, as every reader of an offer carries it. Empty on an offer with none, and
  /// from a server before 0514.
  final List<ScheduleRound> schedule;

  factory ModeratorOffer.fromJson(Map<String, dynamic> j) {
    final Map<dynamic, dynamic> quote = j['quote'] is Map ? j['quote'] as Map : const <dynamic, dynamic>{};
    final Map<dynamic, dynamic> contractor = quote['contractor'] is Map ? quote['contractor'] as Map : const <dynamic, dynamic>{};
    final Map<dynamic, dynamic> request = j['request'] is Map ? j['request'] as Map : const <dynamic, dynamic>{};
    String text(Object? v) => v is String ? v : '';
    return ModeratorOffer(
      offerId: text(quote['id']),
      contractorName: text(contractor['name']),
      customerName: text(request['customerName']),
      projectStatus: text(request['status']),
      projectDeleted: request['deleted'] == true,
      status: text(quote['status']),
      closedByBlock: quote['closedByBlock'] == true,
      cancelledByModerator: quote['cancelledByModerator'] == true,
      price: quote['price'] is num ? quote['price'] as num : 0,
      filedAt: text(quote['filedAt']),
      rounds: <QuoteRound>[
        for (final Object? r in (j['rounds'] is List ? j['rounds'] as List : const <dynamic>[]))
          if (r is Map)
            QuoteRound.fromJson(<String, dynamic>{
              'by': r['byRole'] ?? '', 'kind': r['kind'] ?? '', 'price': r['price'] ?? 0,
              'durationDays': r['durationDays'] ?? 0, 'note': r['note'] ?? '', 'at': r['at'] ?? '',
            }),
      ],
      steps: <ModeratorStep>[
        for (final Object? c in (j['changes'] is List ? j['changes'] as List : const <dynamic>[]))
          if (ModeratorStep.tryParse(c) case final ModeratorStep s) s,
      ],
      messages: <ModeratorMessage>[
        for (final Object? m in (j['messages'] is List ? j['messages'] as List : const <dynamic>[]))
          if (ModeratorMessage.tryParse(m) case final ModeratorMessage s) s,
      ],
      schedule: scheduleRoundsFrom(j['schedule']),
    );
  }
}
