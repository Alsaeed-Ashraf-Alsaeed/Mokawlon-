// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../models/schedule_round_model.dart';
import '../models/service_application_model.dart';

/// One move in an offer's schedule talk, as the door takes it (B4b, `POST /requests/:id/applications/:appId/schedule`, 0514): «موعد جديد»
/// (a start AND an end and a message, a contractor's with every milestone's end date), or the answer to the other side's waiting proposal:
/// «قبول» (a contractor's carries the fit of his milestones) or «رفض», each with an optional note.
class ScheduleDraft {
  const ScheduleDraft({
    required this.kind,
    required this.seenRounds,
    this.startsOn,
    this.endsOn,
    this.stageDates,
    this.note = '',
  });

  final ScheduleKind kind;

  /// A proposal's days (`YYYY-MM-DD`, Riyadh), both. An answer sends none: an acceptance applies the proposal's.
  final String? startsOn;
  final String? endsOn;

  /// A contractor's proposal: every milestone's end date. A contractor's acceptance of a customer's proposal: the fit, RELATIVE TO THE
  /// PROPOSAL's dates (the door adds a lapsed start's shift to each itself). A customer sends none (the door ignores it).
  final List<StageDate>? stageDates;

  /// A proposal's message (required, at most 280 code points); an answer's note (optional).
  final String note;

  /// How many rows of the talk the sending page had read (`ServiceApplication.scheduleRead`): the door answers `schedule_moved` when the talk
  /// holds another number under its lock.
  final int seenRounds;
}

/// The offer's schedule talk's one door. `QuotesApi` implements it; a seam, so a test hands the cubit a store of its own. A refusal is the API's,
/// by name; the answer is the offer's whole talk after the write (at most ten rows).
abstract class ScheduleMoves {
  Future<List<ScheduleRound>> moveSchedule(AskedService project, ServiceApplication quote, ScheduleDraft draft);
}
