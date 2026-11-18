// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PROJECT'S MILESTONES («المراحل»; migrations 0481 and 0482, GET /api/v1/chats/:id/milestones; the owner, 17 and 18 Nov 2026,
// first-hand: design D, «sorted latest first», «edit should be accepted by both sides», «yes both sides should agree»). The page of
// a project chat's hire as the server answers it, after a read and after every step. Read as sent, every name exactly: a state, a
// kind or a role this build does not know is no milestone, no ask and no page, never a neighbour (LESSONS, «a parser's fallback is a
// member of every set»). The ORDER is the server's (latest first: the start day, then the newest made); this file keeps it.

/// The door's bounds (0481 `milestone_fields_refusal`, `project_ask_answer`), counted as the door counts them: in CODE POINTS, a
/// title once trimmed and its spaces folded.
const int kMilestoneTitleMax = 120;
const int kMilestoneDetailsMax = 500;
const int kMilestoneReasonMax = 280;
const num kMilestoneAmountMax = 100000000;

/// Either day at most this many days from today (the door's: ten years, in Riyadh). The sheets offer a little less, so a day
/// picked near midnight in another time zone is not refused.
const int kMilestoneDaysAway = 3660;

/// A calendar day as the wire writes it, `YYYY-MM-DD`, as a local date; null for anything else, a day not on the calendar too.
DateTime? milestoneDay(Object? wire) {
  if (wire is! String) return null;
  final RegExpMatch? m = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(wire);
  if (m == null) return null;
  final int y = int.parse(m[1]!), mo = int.parse(m[2]!), d = int.parse(m[3]!);
  final DateTime day = DateTime(y, mo, d);
  return day.year == y && day.month == mo && day.day == d ? day : null;
}

/// [day] as the wire writes it.
String milestoneDayWire(DateTime day) =>
    '${day.year.toString().padLeft(4, '0')}-${day.month.toString().padLeft(2, '0')}-${day.day.toString().padLeft(2, '0')}';

/// What a milestone says: its title, its details ('' for none), its days and its amount in riyals. A change's asked-for values
/// and its old ones are the same five.
class MilestoneValues {
  const MilestoneValues({
    required this.title,
    this.details = '',
    required this.startsOn,
    required this.endsOn,
    required this.amount,
  });

  final String title;
  final String details;
  final DateTime startsOn;
  final DateTime endsOn;
  final num amount;

  /// The five as the wire sends them, or null for anything that is not all five: no title, a day that is no day, no number.
  static MilestoneValues? tryParse(Object? json) {
    if (json is! Map) return null;
    final Object? title = json['title'], details = json['details'], amount = json['amount'];
    final DateTime? starts = milestoneDay(json['startsOn']), ends = milestoneDay(json['endsOn']);
    if (title is! String || title.trim().isEmpty || starts == null || ends == null || amount is! num || !amount.isFinite) {
      return null;
    }
    return MilestoneValues(
      title: title.trim(),
      details: details is String ? details.trim() : '',
      startsOn: starts,
      endsOn: ends,
      amount: amount,
    );
  }

  /// The body the add and edit routes take.
  Map<String, dynamic> toJson() => <String, dynamic>{
        'title': title,
        'details': details,
        'startsOn': milestoneDayWire(startsOn),
        'endsOn': milestoneDayWire(endsOn),
        'amount': amount,
      };

  bool sameDays(MilestoneValues other) => startsOn == other.startsOn && endsOn == other.endsOn;
}

/// Where a milestone stands: the server's `state`. A dropped one (refused, withdrawn, removed) is never sent.
enum MilestoneState { proposed, active, done }

MilestoneState? milestoneStateFrom(Object? wire) => switch (wire) {
      'proposed' => MilestoneState.proposed,
      'active' => MilestoneState.active,
      'done' => MilestoneState.done,
      _ => null,
    };

/// What an ask asks: a new milestone, a change, a removal, «تم الإنجاز», or the project's close.
enum ProjectAskKind { add, change, remove, done, close }

ProjectAskKind? projectAskKindFrom(Object? wire) => switch (wire) {
      'add' => ProjectAskKind.add,
      'change' => ProjectAskKind.change,
      'remove' => ProjectAskKind.remove,
      'done' => ProjectAskKind.done,
      'close' => ProjectAskKind.close,
      _ => null,
    };

DateTime _moment(Object? wire) =>
    (wire is String ? DateTime.tryParse(wire)?.toLocal() : null) ?? DateTime.fromMillisecondsSinceEpoch(0, isUtc: true).toLocal();

/// An ask waiting for its answer: a milestone's, or the close.
class OpenAsk {
  const OpenAsk({required this.id, required this.kind, required this.mine, required this.askedAt, this.change});

  final String id;
  final ProjectAskKind kind;

  /// The caller asked it: they may take it back, and the other side answers it.
  final bool mine;
  final DateTime askedAt;

  /// A change's asked-for values; null on every other kind.
  final MilestoneValues? change;

  /// The server's open ask, or null: no id, a kind this build does not know, or a change that does not say what it changes to.
  static OpenAsk? tryParse(Object? json) {
    if (json is! Map) return null;
    final Object? id = json['id'];
    final ProjectAskKind? kind = projectAskKindFrom(json['kind']);
    if (id is! String || id.isEmpty || kind == null) return null;
    final MilestoneValues? change = kind == ProjectAskKind.change ? MilestoneValues.tryParse(json['change']) : null;
    if (kind == ProjectAskKind.change && change == null) return null;
    return OpenAsk(id: id, kind: kind, mine: json['mine'] == true, askedAt: _moment(json['askedAt']), change: change);
  }
}

/// One milestone of the hire, as the page draws it.
class ProjectMilestone {
  const ProjectMilestone({
    required this.id,
    required this.values,
    required this.state,
    required this.mine,
    this.fromOffer = false,
    required this.createdAt,
    this.ask,
  });

  final String id;
  final MilestoneValues values;
  final MilestoneState state;

  /// The caller proposed it (the offer's own are the contractor's).
  final bool mine;

  /// One of the accepted offer's own milestones («من العرض»).
  final bool fromOffer;
  final DateTime createdAt;

  /// The ask waiting on it, if any: its proposal (`add`), a change, a removal or «تم الإنجاز». At most one at a time.
  final OpenAsk? ask;

  String get title => values.title;

  /// The server's milestone, or null for anything that is not one this build can draw.
  static ProjectMilestone? tryParse(Object? json) {
    if (json is! Map) return null;
    final Object? id = json['id'];
    final MilestoneState? state = milestoneStateFrom(json['state']);
    final MilestoneValues? values = MilestoneValues.tryParse(json);
    if (id is! String || id.isEmpty || state == null || values == null) return null;
    final OpenAsk? ask = OpenAsk.tryParse(json['ask']);
    return ProjectMilestone(
      id: id,
      values: values,
      state: state,
      mine: json['mine'] == true,
      fromOffer: json['fromOffer'] == true,
      createdAt: _moment(json['createdAt']),
      // The close is the project's, never a milestone's.
      ask: ask?.kind == ProjectAskKind.close ? null : ask,
    );
  }
}

/// Which side of the hire the caller is.
enum ProjectRole { customer, contractor }

/// The hire, as the server names it: under way, finished (closed), or cancelled by the customer.
enum ProjectHire { hired, done, cancelled }

/// The page of a project chat's hire.
class ProjectMilestones {
  const ProjectMilestones({
    required this.requestId,
    required this.role,
    required this.hire,
    this.otherGone = false,
    this.closing,
    this.canReview = false,
    this.milestones = const <ProjectMilestone>[],
  });

  /// The most the server sends (core's milestones.ts, LIMIT 50; the doors keep 40 live).
  static const int maxMilestones = 50;

  final String requestId;
  final ProjectRole role;

  /// Null: a word this build does not know, read as a hire that is not under way.
  final ProjectHire? hire;

  /// The other person's account is gone: what they agreed stays, and nothing more is asked of them.
  final bool otherGone;

  /// The close, asked and not yet answered.
  final OpenAsk? closing;

  /// The caller may rate the other one now (the server's `can_review`).
  final bool canReview;

  /// Latest first, as the server sends them.
  final List<ProjectMilestone> milestones;

  /// The steps can be taken: the hire is under way and the other person is still here (every door answers `not_live` or
  /// `other_gone` otherwise). A page that is not live is the project's history, read only.
  bool get live => hire == ProjectHire.hired && !otherGone;

  /// A new milestone, a change, «تم الإنجاز» or a removal can be asked: live, and no close waiting (the doors' `closing`). Answers
  /// and withdrawals are not held by a close.
  bool get canAsk => live && closing == null;

  /// The server's page, or null for anything that is not one: no project, or a role this build does not know. A milestone this
  /// build cannot draw is left out, never the whole page.
  static ProjectMilestones? tryParse(Object? json) {
    if (json is! Map) return null;
    final Object? request = json['requestId'];
    final ProjectRole? role = switch (json['role']) {
      'customer' => ProjectRole.customer,
      'contractor' => ProjectRole.contractor,
      _ => null,
    };
    if (request is! String || request.isEmpty || role == null) return null;
    final ProjectHire? hire = switch (json['hire']) {
      'hired' => ProjectHire.hired,
      'done' => ProjectHire.done,
      'cancelled' => ProjectHire.cancelled,
      _ => null,
    };
    final OpenAsk? closing = OpenAsk.tryParse(json['closing']);
    final List<ProjectMilestone> milestones = <ProjectMilestone>[];
    final Object? rows = json['milestones'];
    if (rows is List) {
      for (final Object? row in rows) {
        final ProjectMilestone? m = ProjectMilestone.tryParse(row);
        if (m == null) continue;
        milestones.add(m);
        if (milestones.length == maxMilestones) break;
      }
    }
    return ProjectMilestones(
      requestId: request,
      role: role,
      hire: hire,
      otherGone: json['otherGone'] == true,
      closing: closing?.kind == ProjectAskKind.close ? closing : null,
      canReview: json['canReview'] == true,
      milestones: List<ProjectMilestone>.unmodifiable(milestones),
    );
  }
}
