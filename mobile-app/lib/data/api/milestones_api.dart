// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PROJECT'S MILESTONES over the API (api/src/milestone-routes.ts; migrations 0481 and 0482). The server holds every rule; this file
// is the client of its seven routes, each of which answers the PAGE as it now stands, which the screens draw:
//   GET   /chats/:id/milestones          the page of the project chat's hire
//   POST  /chats/:id/milestones          «إضافة مرحلة» {title, details, startsOn, endsOn, amount}: a proposal the other side answers
//   PATCH /milestones/:id                the edit sheet, the same body: a proposal of mine revised in place, an agreed one asked
//   POST  /milestones/:id/asks           {kind: done | remove}: «تم الإنجاز» or «حذف المرحلة», which the other side confirms
//   POST  /chats/:id/close               «إغلاق المشروع»: the project closes when the other side accepts
//   POST  /project-asks/:id/answer       {accept, reason, revision}: yes, or no with a reason, to the version of the ask that was
//                                        shown (0487: a proposal revised since is refused `stale`, never agreed to unseen)
//   POST  /project-asks/:id/withdraw     whoever asked takes it back
// Every route is signed and party-only. Its refusals are read BY CODE and, for a conflict, by REASON, in this file's own table
// first: an ask already answered or taken back is `ask_settled`, never `not_open`, which is D13's word with a sentence of its own
// in api_messages.dart («لم يعد هذا الطلب يستقبل عروضًا»). A refused field names which one (`field`), so a sheet says it under
// that input.
import '../models/project_milestones.dart';
import 'api_client.dart';
import 'api_messages.dart';
import 'secure_token_store.dart';

/// The seven routes as a seam, so the page and the sheets are driven by a store of a test's own.
abstract class MilestoneStore {
  /// The page of [chatId]'s hire.
  Future<ProjectMilestones> page(String chatId);

  /// A new milestone, proposed to the other side.
  Future<ProjectMilestones> propose(String chatId, MilestoneValues values);

  /// [milestoneId] with [values]: a proposal of mine revised in place, an agreed milestone's change asked.
  Future<ProjectMilestones> change(String milestoneId, MilestoneValues values);

  /// «تم الإنجاز» on an agreed milestone, which the other side confirms.
  Future<ProjectMilestones> askDone(String milestoneId);

  /// «حذف المرحلة» on an agreed milestone, which the other side agrees to.
  Future<ProjectMilestones> askRemove(String milestoneId);

  /// «إغلاق المشروع», which the other side accepts.
  Future<ProjectMilestones> askClose(String chatId);

  /// The other side's answer to [askId]: yes, or no with [reason]. [revision] is the version of the ask that was shown (0487),
  /// so an answer to what the asker has changed since is refused (`stale`); null names none, as a server before 0487 sends none.
  Future<ProjectMilestones> answer(String askId, {required bool accept, String reason = '', int? revision});

  /// Whoever asked [askId] takes it back.
  Future<ProjectMilestones> withdraw(String askId);
}

class MilestonesApi implements MilestoneStore {
  MilestonesApi(this._client);

  factory MilestonesApi.fromEnvironment() => MilestonesApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  static String _id(String id) => Uri.encodeComponent(id);

  @override
  Future<ProjectMilestones> page(String chatId) async =>
      _page(await _client.getJson('/chats/${_id(chatId)}/milestones', auth: true));

  @override
  Future<ProjectMilestones> propose(String chatId, MilestoneValues values) async =>
      _page(await _client.postJson('/chats/${_id(chatId)}/milestones', values.toJson(), auth: true));

  @override
  Future<ProjectMilestones> change(String milestoneId, MilestoneValues values) async =>
      _page(await _client.sendJson('PATCH', '/milestones/${_id(milestoneId)}', values.toJson(), auth: true));

  @override
  Future<ProjectMilestones> askDone(String milestoneId) async => _page(
      await _client.postJson('/milestones/${_id(milestoneId)}/asks', <String, dynamic>{'kind': 'done'}, auth: true));

  @override
  Future<ProjectMilestones> askRemove(String milestoneId) async => _page(
      await _client.postJson('/milestones/${_id(milestoneId)}/asks', <String, dynamic>{'kind': 'remove'}, auth: true));

  @override
  Future<ProjectMilestones> askClose(String chatId) async =>
      _page(await _client.postJson('/chats/${_id(chatId)}/close', <String, dynamic>{}, auth: true));

  @override
  Future<ProjectMilestones> answer(String askId, {required bool accept, String reason = '', int? revision}) async {
    // A no carries its reason; a yes carries none (the door reads a reason only with a no). The revision goes only when the
    // server sent one: a server before 0487 refuses a field it does not know.
    final String why = reason.trim();
    return _page(await _client.postJson(
      '/project-asks/${_id(askId)}/answer',
      <String, dynamic>{'accept': accept, if (!accept) 'reason': why, if (revision != null) 'revision': revision},
      auth: true,
    ));
  }

  @override
  Future<ProjectMilestones> withdraw(String askId) async =>
      _page(await _client.postJson('/project-asks/${_id(askId)}/withdraw', <String, dynamic>{}, auth: true));

  /// A 200 that does not carry a page is not an answer the person can act on: read as a failed call, so the screen says so and
  /// reads the page again instead of drawing a state nobody sent.
  ProjectMilestones _page(Map<String, dynamic> json) {
    final ProjectMilestones? page = ProjectMilestones.tryParse(json);
    if (page == null) throw const ApiException(0, 'network');
    return page;
  }
}

/// The sentences of the conflicts the seven doors answer (409, by REASON). Each says what to do, in the words of a project's two
/// people.
const Map<String, String> kMilestoneReasonMessages = <String, String>{
  'not_live': 'انتهى العمل على هذا المشروع، فلا تُرسل عليه طلبات ولا ردود',
  'other_gone': 'حساب الطرف الآخر لم يعد متاحًا، فلا يمكن إرسال طلبات إليه',
  'closing': 'طُلب إغلاق المشروع، فلا تُضاف مراحل ولا تُعدّل حتى يُرد على الطلب',
  'too_many': 'بلغ المشروع الحد الأقصى من المراحل',
  'not_yours': 'هذه المرحلة اقترحها الطرف الآخر، فردّ على اقتراحه بدل تعديله',
  'open_ask': 'على هذه المرحلة طلب لم يُرد عليه بعد، ردّ عليه أو انتظر الرد أولًا',
  'not_active': 'لا يمكن ذلك: هذه المرحلة لم يُتفق عليها بعد، أو اكتملت',
  'unchanged': 'لم تغيّر شيئًا في المرحلة',
  'yours': 'لا يمكنك الرد على طلب أرسلته بنفسك',
  'ask_settled': 'سبق الرد على هذا الطلب، أو سُحب',
  'stale': 'تغيّر هذا الطلب بعد أن فتحته، راجعه ثم ردّ',
};

/// The sentences of a refused field (400 `validation_failed`, by the door's REASON), each said under its input.
const Map<String, String> kMilestoneFieldMessages = <String, String>{
  'bad_title': 'اكتب عنوانًا للمرحلة، 120 حرفًا على الأكثر',
  'bad_details': 'التفاصيل أطول من المسموح (500 حرف)',
  'bad_dates': 'اختر تاريخ البداية وتاريخ النهاية، في حدود عشر سنوات من اليوم',
  'dates_reversed': 'تاريخ النهاية قبل تاريخ البداية',
  'bad_amount': 'اكتب مبلغًا من 0 إلى 100,000,000 ريال',
  'reason_required': 'اكتب سبب الرفض',
  'reason_too_long': 'السبب أطول من المسموح (280 حرفًا)',
};

/// A milestone, an ask or a project chat that is not there for the caller (404): it was never theirs, or a block closed the chat.
const String kMilestoneNotFound = 'تعذّر إتمام هذا الإجراء، أعد فتح المحادثة وحاول مرة أخرى';

/// The asking meter (429): twenty an hour and sixty a day per person.
const String kMilestoneRateLimited = 'أرسلت طلبات كثيرة خلال وقت قصير، حاول لاحقًا';

/// Which input a refusal is about ('title', 'details', 'dates', 'endsOn', 'amount' or 'reason'), or null when it is about none.
String? milestoneFieldOf(Object error) {
  if (error is! ApiException || error.code != 'validation_failed') return null;
  final Object? field = error.extra['field'];
  return field is String && kMilestoneFieldMessages.containsKey(error.reason) ? field : null;
}

/// What a person reads when one of the calls fails: the doors' own reasons first, then the API's table by code (a block, the
/// network, a session that ended), and the general line for anything else.
String milestoneFailureText(Object error) {
  if (error is! ApiException) return kApiGenericMessage;
  final String? reason = error.reason;
  if (error.code == 'conflict' && reason != null && kMilestoneReasonMessages.containsKey(reason)) {
    return kMilestoneReasonMessages[reason]!;
  }
  if (error.code == 'validation_failed' && reason != null && kMilestoneFieldMessages.containsKey(reason)) {
    return kMilestoneFieldMessages[reason]!;
  }
  if (error.code == 'not_found') return kMilestoneNotFound;
  if (error.code == 'rate_limited') return kMilestoneRateLimited;
  return apiMessage(error);
}
