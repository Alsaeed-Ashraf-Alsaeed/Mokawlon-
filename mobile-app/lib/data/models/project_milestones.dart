// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PROJECT'S MILESTONES («المراحل»; migrations 0481 and 0482, GET /api/v1/chats/:id/milestones; the owner, 17 and 18 Nov 2026,
// first-hand: design D, «sorted latest first», «edit should be accepted by both sides», «yes both sides should agree»). The page of
// a project chat's hire as the server answers it, after a read and after every step. Read as sent, every name exactly: a state, a
// kind or a role this build does not know is no milestone, no ask and no page, never a neighbour (LESSONS, «a parser's fallback is a
// member of every set»). THE ORDER is the work's: by the start day, the earliest first, then the first made (the owner, 22 Nov
// 2026, «9-fix it», of the path walk's «مراحل المشروع» listing «الأسقف والجدران» of January above «الأساسات والقواعد» of November:
// the timeline read backwards). The server still sends the page latest first (core's threadMilestones), so this file sorts it, and
// the chat's card of the offer's milestones the same way, whatever order either arrives in.
//
// 0503 (the owner, 20 Nov 2026: «these milstoones should be added to the chat», and an offer accepted after its start: «keep it
// but add a hint beside it shifted to this date because the offer is accepted at this time»): a milestone from the offer whose
// dates the hire moved says the end the offer had ([ProjectMilestone.offeredEndsOn]), the page says the hire's day
// ([ProjectMilestones.hiredOn], the day the hint names), and the chat's card of the accepted offer's milestones
// ([OfferMilestones]) is read live from them.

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

/// [items] by [startsOn], the earliest first, a tie by [then] (and, past that, as they came): the order the work runs in, for
/// every list of a hire's milestones. A copy; [items] is left as it is.
List<T> earliestFirst<T>(Iterable<T> items, DateTime Function(T) startsOn, [int Function(T a, T b)? then]) {
  final List<(int, T)> indexed = <(int, T)>[for (final (int i, T item) in items.indexed) (i, item)];
  indexed.sort(((int, T) a, (int, T) b) {
    final int byDay = startsOn(a.$2).compareTo(startsOn(b.$2));
    if (byDay != 0) return byDay;
    final int byThen = then == null ? 0 : then(a.$2, b.$2);
    return byThen != 0 ? byThen : a.$1.compareTo(b.$1);
  });
  return <T>[for (final (int, T) e in indexed) e.$2];
}

/// [day] as the wire writes it.
String milestoneDayWire(DateTime day) =>
    '${day.year.toString().padLeft(4, '0')}-${day.month.toString().padLeft(2, '0')}-${day.day.toString().padLeft(2, '0')}';

/// A calendar day kept as the wire writes it, `YYYY-MM-DD`; '' for anything that is not one.
String _wireDay(Object? wire) => milestoneDay(wire) == null ? '' : wire! as String;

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

/// An ask's revision as the server sent it (0487): a whole number from 1, or null for anything else. A server before 0487 sends
/// none, and an answer then names none.
int? _revision(Object? wire) => wire is int && wire >= 1 ? wire : null;

/// An ask waiting for its answer: a milestone's, or the close.
class OpenAsk {
  const OpenAsk({required this.id, required this.kind, required this.mine, required this.askedAt, this.change, this.revision});

  final String id;
  final ProjectAskKind kind;

  /// The caller asked it: they may take it back, and the other side answers it.
  final bool mine;
  final DateTime askedAt;

  /// A change's asked-for values; null on every other kind.
  final MilestoneValues? change;

  /// The version of the ask that was read (0487): a proposal revised in place counts up, and the answer names the version it
  /// saw, so a «قبول» given to what the page showed is refused (`stale`) once the other side has changed it. Null: none sent.
  final int? revision;

  /// The server's open ask, or null: no id, a kind this build does not know, or a change that does not say what it changes to.
  static OpenAsk? tryParse(Object? json) {
    if (json is! Map) return null;
    final Object? id = json['id'];
    final ProjectAskKind? kind = projectAskKindFrom(json['kind']);
    if (id is! String || id.isEmpty || kind == null) return null;
    final MilestoneValues? change = kind == ProjectAskKind.change ? MilestoneValues.tryParse(json['change']) : null;
    if (kind == ProjectAskKind.change && change == null) return null;
    return OpenAsk(
      id: id,
      kind: kind,
      mine: json['mine'] == true,
      askedAt: _moment(json['askedAt']),
      change: change,
      revision: _revision(json['revision']),
    );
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
    this.offeredEndsOn,
  });

  final String id;
  final MilestoneValues values;
  final MilestoneState state;

  /// The end date the offer had, when the hire moved its dates (accepted after the offer's start, 0503); null when they did
  /// not move, and once a change of its dates was agreed. Drawn beside its dates: «نُقل إلى هذا التاريخ لأن العرض قُبل في …».
  final DateTime? offeredEndsOn;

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
      offeredEndsOn: milestoneDay(json['offeredEndsOn']),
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
    this.hiredOn = '',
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

  /// Earliest first: by the start day, then the first made (the owner, 22 Nov 2026). The server sends them latest first; the
  /// parse sorts them.
  final List<ProjectMilestone> milestones;

  /// The hire's day in Riyadh, `YYYY-MM-DD` (0503): the day a moved date's hint names. '' when none was sent.
  final String hiredOn;

  /// The steps can be taken: the hire is under way and the other person is still here (every door answers `not_live` or
  /// `other_gone` otherwise). A page that is not live is the project's history, read only.
  bool get live => hire == ProjectHire.hired && !otherGone;

  /// A new milestone, a change, «تم الإنجاز» or a removal can be asked: live, and no close waiting (the doors' `closing`). Answers
  /// and withdrawals are not held by a close.
  bool get canAsk => live && closing == null;

  /// The milestone the close's warning names (the owner, 18 Nov 2026: ONE, never a count): the earliest agreed one not done,
  /// else the earliest still proposed, as the chat's top card picks it (core's hireCardSql); null when every one is done, or
  /// there is none.
  ProjectMilestone? get atHand {
    ProjectMilestone? proposed;
    // Earliest first ([milestones]' order).
    for (final ProjectMilestone m in milestones) {
      if (m.state == MilestoneState.active) return m;
      if (m.state == MilestoneState.proposed) proposed ??= m;
    }
    return proposed;
  }

  /// More than one is not done yet: the warning says «مراحل … منها» rather than «مرحلة», and never how many.
  bool get severalUnfinished => milestones.where((ProjectMilestone m) => m.state != MilestoneState.done).length > 1;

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
      // The work's order, whatever order the server sent: the start day, then the first made, then the id — the chat card's
      // order on the server (core's offerCardSql).
      milestones: List<ProjectMilestone>.unmodifiable(earliestFirst<ProjectMilestone>(
        milestones,
        (ProjectMilestone m) => m.values.startsOn,
        (ProjectMilestone a, ProjectMilestone b) {
          final int byMade = a.createdAt.compareTo(b.createdAt);
          return byMade != 0 ? byMade : a.id.compareTo(b.id);
        },
      )),
      hiredOn: _wireDay(json['hiredOn']),
    );
  }
}

/// One of the accepted offer's milestones as its card in the chat lists it, as the milestone stands now (0503, core's
/// offerCard): a change agreed later shows here too.
class OfferCardMilestone {
  const OfferCardMilestone({
    required this.id,
    required this.title,
    required this.amount,
    required this.startsOn,
    required this.endsOn,
    required this.state,
    this.offeredEndsOn,
  });

  final String id;
  final String title;
  final num amount;
  final DateTime startsOn;
  final DateTime endsOn;
  final MilestoneState state;

  /// The end date the offer had, when the hire moved its dates; null otherwise ([ProjectMilestone.offeredEndsOn]).
  final DateTime? offeredEndsOn;

  /// The server's milestone of the card, or null for anything that is not one this build can draw.
  static OfferCardMilestone? tryParse(Object? json) {
    if (json is! Map) return null;
    final Object? id = json['id'], title = json['title'], amount = json['amount'];
    final DateTime? starts = milestoneDay(json['startsOn']), ends = milestoneDay(json['endsOn']);
    final MilestoneState? state = milestoneStateFrom(json['state']);
    if (id is! String || id.isEmpty || title is! String || title.trim().isEmpty || amount is! num || !amount.isFinite ||
        starts == null || ends == null || state == null) {
      return null;
    }
    return OfferCardMilestone(
      id: id,
      title: title.trim(),
      amount: amount,
      startsOn: starts,
      endsOn: ends,
      state: state,
      offeredEndsOn: milestoneDay(json['offeredEndsOn']),
    );
  }
}

/// The card «مراحل المشروع من العرض المقبول» the hire writes into the chat it opens (0503; a message's `offerMilestones`): the
/// hire's milestones from the offer, live, earliest first (the order the work runs in), a dropped one left out; and the hire's
/// day, which a moved date's hint names. The message's text is still its one sentence, which a build without the card draws.
class OfferMilestones {
  const OfferMilestones({this.hiredOn = '', this.milestones = const <OfferCardMilestone>[]});

  /// The hire's day in Riyadh, `YYYY-MM-DD`; '' when none was sent.
  final String hiredOn;

  /// Earliest first, by the start day: as the server sends them, and sorted so on the parse all the same.
  final List<OfferCardMilestone> milestones;

  /// The server's card, or null: none sent. A milestone this build cannot draw is left out, never the card.
  static OfferMilestones? tryParse(Object? json) {
    if (json is! Map) return null;
    final List<OfferCardMilestone> milestones = <OfferCardMilestone>[];
    final Object? rows = json['milestones'];
    if (rows is List) {
      for (final Object? row in rows) {
        final OfferCardMilestone? m = OfferCardMilestone.tryParse(row);
        if (m == null) continue;
        milestones.add(m);
        if (milestones.length == ProjectMilestones.maxMilestones) break;
      }
    }
    return OfferMilestones(
      hiredOn: _wireDay(json['hiredOn']),
      // A tie keeps the server's order (its created_at, then its id: core's offerCardSql).
      milestones: List<OfferCardMilestone>.unmodifiable(
          earliestFirst<OfferCardMilestone>(milestones, (OfferCardMilestone m) => m.startsOn)),
    );
  }
}

/// The moment one card of an ask stands for (0481's `messages.ask_step`): asked, a proposal its proposer revised before it was
/// answered, and the three ends.
enum AskStep { asked, revised, accepted, rejected, withdrawn }

AskStep? askStepFrom(Object? wire) => switch (wire) {
      'asked' => AskStep.asked,
      'revised' => AskStep.revised,
      'accepted' => AskStep.accepted,
      'rejected' => AskStep.rejected,
      'withdrawn' => AskStep.withdrawn,
      _ => null,
    };

/// Where an ask stands (0481's `project_asks.state`), and [ended]: still open when the hire ended — the project closed,
/// finished or cancelled before anyone answered it. Nobody can answer it or take it back any more (every door answers
/// `not_live`), so it is drawn as over, never as waiting on someone.
enum AskState { open, accepted, rejected, withdrawn, ended }

AskState? askStateFrom(Object? wire) => switch (wire) {
      'open' => AskState.open,
      'accepted' => AskState.accepted,
      'rejected' => AskState.rejected,
      'withdrawn' => AskState.withdrawn,
      'ended' => AskState.ended,
      _ => null,
    };

/// A milestones card in the project's chat (0481: every step of an ask is a message, sent by whoever took it; the messages'
/// `ask`, core's messageAsk). Read as sent, every name exactly: anything this build cannot draw is no card, and the message is
/// drawn as the plain sentence the server wrote for it, as a build before the cards draws it.
class MessageAsk {
  const MessageAsk({
    required this.id,
    required this.step,
    required this.kind,
    required this.state,
    required this.mine,
    required this.latest,
    this.milestoneId = '',
    this.values,
    this.was,
    this.reason = '',
    this.revision,
  });

  final String id;

  /// This card's moment.
  final AskStep step;
  final ProjectAskKind kind;

  /// The ask as it stood when the message was read: a card read before its answer still says open.
  final AskState state;

  /// The reader asked it. The asker sends «asked», «revised» and «withdrawn»; the other one sends the answer.
  final bool mine;

  /// The ask's newest card when the message was read: the one that carries its buttons while it is open.
  final bool latest;

  /// The milestone it is about; '' for the close.
  final String milestoneId;

  /// What it is about as it stands: a change's asked-for values, otherwise the milestone's own; null for the close.
  final MilestoneValues? values;

  /// A change's old values; null for every other kind.
  final MilestoneValues? was;

  /// The reason given with a «لا»; '' for none.
  final String reason;

  /// The version of the ask the card was read at (0487), which the answer names: what the card shows is what is agreed to,
  /// or the answer is refused (`stale`) once the other side has changed it. Null: none sent.
  final int? revision;

  /// An answer or a withdrawal: drawn as a line across the chat, not as a card on its sender's side.
  bool get isEnd => step == AskStep.accepted || step == AskStep.rejected || step == AskStep.withdrawn;

  /// The milestone's name as the two know it: a change's old title, the milestone's own otherwise; '' for the close.
  String get title => (was ?? values)?.title ?? '';

  /// The server's card, or null: no id, a step, kind or state this build does not know, a milestone's card that does not say
  /// which milestone, or a change that does not say what it changes from.
  static MessageAsk? tryParse(Object? json) {
    if (json is! Map) return null;
    final Object? id = json['id'];
    final AskStep? step = askStepFrom(json['step']);
    final ProjectAskKind? kind = projectAskKindFrom(json['kind']);
    final AskState? state = askStateFrom(json['state']);
    if (id is! String || id.isEmpty || step == null || kind == null || state == null) return null;
    final bool close = kind == ProjectAskKind.close;
    final MilestoneValues? values = close ? null : MilestoneValues.tryParse(json['values']);
    final MilestoneValues? was = kind == ProjectAskKind.change ? MilestoneValues.tryParse(json['was']) : null;
    if (!close && values == null) return null;
    if (kind == ProjectAskKind.change && was == null) return null;
    final Object? milestone = json['milestoneId'], reason = json['reason'];
    return MessageAsk(
      id: id,
      step: step,
      kind: kind,
      state: state,
      mine: json['mine'] == true,
      latest: json['latest'] == true,
      milestoneId: !close && milestone is String ? milestone : '',
      values: values,
      was: was,
      reason: reason is String ? reason.trim() : '',
      revision: _revision(json['revision']),
    );
  }
}
