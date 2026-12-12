// Every code the API can answer has an Arabic sentence, chosen by CODE and
// never by status; a conflict by its reason; a cooldown says how long; a
// code this table does not know is the generic line — and adding a code to the
// API means adding a sentence here, which this test is the reminder of.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/quote_failure.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/verification.dart';
import 'package:real_state/ui/widgets/quotes/hire_sheet.dart' show kHireUncheckedLine;

/// The codes the API's routes answer today (auth-routes, me-routes, the listing
/// door, the shared handler). A new one on the wire joins this list AND the table.
///
/// It had fallen behind by the time of H4j: a scan of the literal codes and conflict
/// reasons in the route files the app calls (listing, property, ad, request, me, auth)
/// found 24 the app already had sentences for and this list did not name — every board
/// and project refusal added since H4d. The 21 whose sentence is in this table are the
/// second block below, with the flip budget's `toggle_limit`; the other three are conflict
/// reasons, read from kApiConflictMessages. The same scan found 18 codes with NO sentence, each from a
/// route the app does not call yet (quotes and rounds, the decision, moderator
/// elevation, the profile photo, the portfolio, the website's cross-site check): they get
/// their sentence with the batch that first calls their route.
const List<String> _wireCodes = <String>[
  'invalid_phone', 'cooldown', 'daily_limit', 'rate_limited', 'send_failed', 'channel_unavailable',
  'wrong_code', 'expired', 'no_pending_code', 'invalid_code', 'too_many_attempts', 'signup_token_invalid', 'account_unavailable',
  'unauthenticated', 'token_expired', 'token_invalid', 'session_revoked',
  'invalid', 'unknown_category', 'unknown_offer', 'offer_not_for_category', 'unknown_unit', 'unknown_city', 'unknown_photo',
  'needs_a_photo', 'too_many_photos', 'licence_expired', 'nafath_required', 'not_hired', 'already_reviewed', 'blocked',
  'validation_failed', 'bad_cursor', 'not_found', 'forbidden', 'unavailable', 'not_configured', 'internal', 'network',
  // The boards' and the projects' refusals (H4d–H4j) and the uploads' (U1/U2).
  'too_many_pending', 'unknown_trade', 'too_many_trades', 'duplicate_trade',
  // 0388 (main2's 5e146d2b): properties' own cap, five, read by the property form through writeFailureText.
  'too_many_pending_properties',
  'licence_required', 'fal_licence_required', 'needs_photos', 'unknown_type', 'offer_not_for_type',
  // PL4: a licence number and no expiry date.
  'licence_expiry_required',
  'unknown_project_type', 'unknown_scope', 'budget_backwards', 'duplicate_request', 'duplicate_photo',
  // 0575 (legal issue 19): a project type, or a trade, the app no longer offers.
  'project_type_retired', 'trade_retired',
  // 0577 (legal issue 28-a): «نسخة من بياناتي» asked again inside ten minutes.
  'too_soon',
  'not_toggleable', 'not_in_progress', 'toggle_limit',
  // 0491 (A-a, owner 19 Nov): D6's refusal while the contractor can still answer a close request.
  'close_by_both',
  // E-a (owner 19 Nov): D4's refusal of an edit once the project is hired.
  'edit_hired',
  // 0511 (owner 23 Nov): D4's refusal of an edit nobody may make (a conflict reason, in both tables), and the replacement's 429.
  'edit_locked', 'replace_limit',
  'unsupported_type', 'upload_too_large', 'store_unavailable',
  // H4i (0302): an edit keeping a migrated photograph. Conflict reasons, and in BOTH tables.
  'photo_gone', 'photo_has_upload',
  // H5-1a (0303): a staged bid's milestones — a repeated one, and past the ceiling (the in-process contract).
  'duplicate_stage', 'too_many_stages',
  // H5-1b (0307): the withdrawal budget, D14's 429.
  'withdraw_limit',
  // SWITCH-RUN (37bd12f3, 35054dcd): a switch over an ended run, the boards' 422 and the sponsored adverts' own.
  'run_ended', 'ad_run_ended',
  // B4 (the portfolio on the API, owner 3 Nov): two hundred projects at most.
  'too_many_projects',
  // 0389 (owner, 9 Nov): a review of a hire not yet done or cancelled, the reviews route's 409.
  'job_not_ended',
  // 0489 (owner, 18 Nov): a price talk's 422s — a new price with no message, no price, a message past 280 code points.
  'note_required', 'price_required', 'note_too_long',
  // 0513 (offrw B4a): «حدد السعر»'s and «تحديث التفاصيل»'s own 422s and 429 (their 409 reasons are CONFLICT reasons, below).
  'set_price_required', 'message_short', 'message_long', 'stage_unnamed', 'details_limit',
  // 0514 (offrw B4b): «موعد جديد»'s own 422s and 429 (its 409 reasons are CONFLICT reasons, below).
  'period_too_short', 'end_in_past', 'schedule_note_required', 'schedule_limit',
  // 0501 (the offer sheet, owner 20-21 Nov): D13's terms by name. Its 409 `round_open` is a CONFLICT reason (below).
  'line_unnamed', 'line_amount', 'too_many_lines', 'lines_required', 'lines_mismatch', 'total_required',
  'period_incomplete', 'period_backwards', 'period_too_long', 'start_in_past', 'start_too_far', 'warranty_too_long',
  'stages_undated', 'period_required', 'stage_unpriced', 'stage_outside_period', 'stage_same_end',
  // pathwalk F42 (owner, 25 Nov 2026): «لكل ساعة / يوم / أسبوع / شهر» on an offer that is not a hire — a conflict reason, in both tables.
  'price_unit_not_for_offer',
  // Goods plan B1b (owner GO 25 Nov 2026): the write door's mode rules. Conflict reasons, in BOTH tables
  // (`price_unit_not_for_offer`, above, is pathwalk's and also answers a six-months or yearly price on an offer that is not a hire).
  'rent_period_required', 'rent_has_no_quantity', 'min_order_above_quantity',
  // Goods E6S (owner R61, 3 Dec 2026): a fraction in a whole-number question, 400 with the question's `field`. A CODE, not a conflict reason.
  'spec_not_whole',
  // Goods E1 (goods DECISIONS R72 (lead), plan §10b, 4 Dec 2026): the old words of a price that disagree with the price sent, 409 with the reason and `field: 'price'`. A conflict reason: in BOTH tables.
  'price_text_disagrees',
  // B10 PT1c-d (goods/partial plan §2.6, §2.7): a good a deal emptied waits for a new quantity, and an edit a deal overtook is refused. Conflict
  // reasons: in BOTH tables (goods_sold_in_parts_owner_test.dart holds the words).
  'restate_quantity',
  'taken_since',
  // NOT HERE, by design: `not_a_contractor`, `nothing_uploaded`, `not_what_was_signed` and BG's `no_number` are CONFLICT
  // reasons, and their sentences live in kApiConflictMessages, which apiMessage() reads for a 409.
];

void main() {
  test('every wire code has a non-empty Arabic sentence of its own', () {
    for (final String code in _wireCodes) {
      expect(kApiMessages[code], isNotNull, reason: 'no sentence for $code');
      expect(kApiMessages[code]!.trim(), isNotEmpty);
      expect(RegExp(r'[؀-ۿ]').hasMatch(kApiMessages[code]!), isTrue, reason: '$code is not Arabic');
    }
  });

  test('L3: a moderator queue says a rate limit, a refused field and no connection in their own words; the page\'s «sign in» sentence keeps the rest', () {
    const String page = 'تعذر حفظ القرار — تأكد أنك مسجل الدخول بحساب مشرف.';
    String say(Object e) => moderatorFailureText(e, page: page);
    // Something to act on that is not a sign-in: each its own sentence, never the page's.
    expect(say(const ApiException(429, 'rate_limited')), kApiMessages['rate_limited']);
    expect(say(const ApiException(429, 'daily_limit')), apiMessage(const ApiException(429, 'daily_limit')));
    expect(say(const ApiException(400, 'validation_failed')), kApiMessages['validation_failed']);
    expect(say(const ApiException(0, 'network')), kApiMessages['network']);
    for (final ApiException e in const <ApiException>[
      ApiException(429, 'rate_limited'), ApiException(400, 'validation_failed'), ApiException(0, 'network')]) {
      expect(say(e), isNot(page), reason: '${e.status} ${e.code} said «sign in as a moderator»');
    }
    // CONTROL: what has no words of its own keeps the page's (the owner's sentence, whole).
    expect(say(const ApiException(500, 'internal')), page);
    expect(say(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'no_sentence_for_this'})), page);
    expect(say(const ApiException(503, 'not_configured')), page);
    expect(say(StateError('not a refusal')), page);
  });

  test('L3, the set: every page that carries a «… بحساب مشرف» sentence says it only through moderatorFailureText', () {
    // The pages are found by the sentence, not listed from memory: a new queue that copies it joins this test by itself.
    final List<File> pages = Directory('lib').listSync(recursive: true).whereType<File>()
        .where((File f) => f.path.endsWith('.dart') && f.readAsStringSync().contains('بحساب مشرف'))
        // The helper's own file quotes the sentence in its documentation.
        .where((File f) => !f.path.endsWith('lib/data/api/api_messages.dart')).toList()
      ..sort((File a, File b) => a.path.compareTo(b.path));
    expect(pages.map((File f) => f.path.split('/').last).toList(), <String>[
      'ad_queue_api_page.dart', 'complaint_queue_api_page.dart', 'report_queue_api_page.dart', 'verification_queue_api_page.dart',
    ]);
    /// Whether the sentence at [at] is said through the helper: its call opens within the statement before it, or it is the one
    /// constant's own declaration (whose every use is checked the same way below).
    bool through(String src, int at) {
      final String before = src.substring(at < 200 ? 0 : at - 200, at);
      final int call = before.lastIndexOf('moderatorFailureText(');
      if (src.startsWith('kQueueVerifiedLoadFailed =', at) || before.contains('const String kQueueVerifiedLoadFailed =')) return true;
      return call >= 0 && !before.substring(call).contains(';');
    }
    // CONTROL: the old fallback, on one line and across three, is not through it; the new call is.
    const String oldOne = "_error = e is ApiException && e.isNetwork ? apiMessage(e) : 'تعذر — تأكد أنك مسجل بحساب مشرف';";
    const String oldTwo = "_error = moderatorFailureText(e, page: 'x');\n_error = e is ApiException && e.isNetwork\n  ? apiMessage(e)\n  : 'تعذر — بحساب مشرف';";
    const String now = "_error = moderatorFailureText(e,\n    page: tab ? kX : 'تعذر — تأكد أنك مسجل بحساب مشرف');";
    expect(<bool>[through(oldOne, oldOne.indexOf('بحساب مشرف')), through(oldTwo, oldTwo.indexOf('بحساب مشرف')), through(now, now.indexOf('بحساب مشرف'))],
        <bool>[false, false, true]);
    const Map<String, int> calls = <String, int>{
      'ad_queue_api_page.dart': 1, 'complaint_queue_api_page.dart': 2, 'report_queue_api_page.dart': 1, 'verification_queue_api_page.dart': 1,
    };
    int sentences = 0;
    for (final File f in pages) {
      final String name = f.path.split('/').last;
      final String src = f.readAsStringSync();
      for (final Match m in RegExp('بحساب مشرف|\\bkQueueVerifiedLoadFailed\\b').allMatches(src)) {
        sentences++;
        expect(through(src, m.start), isTrue, reason: '$name says «${m[0]}» outside moderatorFailureText, at ${m.start}');
      }
      expect('moderatorFailureText('.allMatches(src).length, calls[name], reason: '$name: a failure is said another way');
    }
    // FLOOR: the six sentences, the constant's declaration and its one use.
    expect(sentences, 8);
  });

  test('the sixth waiting property advert, refused by the server, reads as the form\'s own sentence: five, not the market\'s ten', () {
    // The form says it before sending (property_form_page.dart); a second device, or a count the page
    // had not loaded yet, gets the server's 0388 refusal instead, and it must say the same.
    expect(writeFailureText('too_many_pending_properties', otherwise: 'x'),
        'لديك 5 إعلانات قيد المراجعة — انتظر اعتمادها قبل إضافة المزيد');
    expect(kApiMessages['too_many_pending_properties'], isNot(kApiMessages['too_many_pending']));
  });

  test('an edit of a CLOSED property advert, refused by the server (409 property_closed), reads in the owner\'s own words', () {
    expect(writeFailureText('property_closed', otherwise: 'x'), 'هذا الإعلان مغلق بعد الصفقة، لا يمكن تعديله');
    expect(kApiMessages['property_closed'], isNot(kApiMessages['advert_closed']), reason: 'not the chat\'s «أُغلقت هذه المحادثة»');
  });

  test('an edit of a PUBLISHED property advert, refused by the server (409 property_published), says why and what to do', () {
    // Legal issue 6 (the owner, 7 Dec 2026): a form opened on an advert approved meanwhile meets this, not the dialog.
    expect(writeFailureText('property_published', otherwise: 'x'),
        'لا يمكن تعديل الإعلان العقاري بعد نشره وفق أنظمة الهيئة العامة للعقار — احذفه وأضف إعلانًا جديدًا');
    expect(kApiMessages['property_published'], isNot(kApiMessages['property_closed']));
  });

  // D13's conflict reasons (H5-1b-3), written out — not read from the table under test: the quote
  // door answers these five (0485's not_picked the fifth), and each is a sentence of its own on the contractor's sheet.
  test('every refusal D13 names reads as its own sentence — a closed project, one\'s own, a customer\'s, a quote already hired on', () {
    final Map<String, String> said = <String, String>{
      for (final String reason in <String>['not_open', 'own_project', 'not_a_contractor', 'already_approved', 'not_picked'])
        reason: apiMessage(ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason})),
    };
    for (final MapEntry<String, String> e in said.entries) {
      expect(e.value, isNot(kApiGenericMessage), reason: '${e.key} reads as the generic line');
      expect(RegExp(r'[؀-ۿ]').hasMatch(e.value), isTrue, reason: '${e.key} is not Arabic');
    }
    expect(said.values.toSet().length, said.length, reason: 'two refusals read the same');
    expect(said['not_open'], 'لم يعد هذا الطلب يستقبل عروضًا', reason: 'the sentence the Firestore path has always said for a closed project');
  });

  // Goods plan B1b (owner GO 25 Nov 2026) and the contract of B12a (0574; the owner, 9 Dec 2026: «2-reword and you pick the best»), written
  // out — not read from the table under test: the refusals the write door gives a mode, each a conflict REASON with its own sentence, said
  // by `apiMessage` for a 409 and by `writeFailureText`, the door the goods form's cubit takes them through. A time unit the offer does not
  // take is pathwalk's `price_unit_not_for_offer`, whose sentence B12a rewords (the last lines below): it offered «الإجمالي», which no mode has.
  test('THE GOODS DOOR\'S MODE RULES each read as their own sentence, by their conflict reason, in both tables', () {
    const Map<String, String> said = <String, String>{
      'rent_period_required': 'اختر مدة الإيجار',
      'rent_has_no_quantity': 'الإيجار لا يحتاج كمية ولا وحدة',
      'min_order_above_quantity': 'أقل كمية للطلب أكبر من الكمية المتوفرة',
      'unit_required': 'اختر وحدة القياس من القائمة، فبها تُحسب الكمية والسعر',
      'quantity_required': 'اكتب الكمية المتوفرة أو المطلوبة رقمًا أكبر من صفر',
      'wish_has_no_lowest_order': 'إعلان «مطلوب للشراء» لا يحمل «أقل كمية للطلب»، فاتركها فارغة واكتب الكمية المطلوبة فقط',
      'unit_price_required': 'اكتب سعر الوحدة الواحدة بالريال، لا سعر الكمية كلها',
      // Goods E18: a unit of the list AND words beside it, where the table's CHECK answered 500.
      'unit_words_beside_unit': 'اختر وحدة القياس من القائمة فقط، ولا تكتب وحدة أخرى بجانبها',
    };
    for (final MapEntry<String, String> e in said.entries) {
      expect(apiMessage(ApiException(409, 'conflict', extra: <String, dynamic>{'reason': e.key, 'field': 'priceUnit'})), e.value, reason: e.key);
      expect(writeFailureText(e.key, otherwise: 'x'), e.value, reason: '${e.key} through the cubit\'s door');
      expect(kApiConflictMessages[e.key], e.value, reason: '${e.key} in the conflict table');
      expect(kApiMessages[e.key], e.value, reason: '${e.key} in the code table');
    }
    expect(said.values.toSet().length, said.length, reason: 'two refusals read the same');
    // The offer sheet's own 422 keeps its own sentence: the rent's period is a DIFFERENT code, so the goods form never reads that one.
    expect(kApiMessages['period_required'], 'حدد السعر والمدة لتبقى المراحل، أو احذفها');
    // pathwalk's refusal of a time unit on an offer that is not a hire, in B12a's words, in either table: all six periods, and «سعر الوحدة
    // الواحدة» where it offered «الإجمالي». Its old words are said by neither table.
    const String pathwalks = 'السعر بالساعة أو باليوم أو بالأسبوع أو بالشهر أو لستة أشهر أو بالسنة للإيجار فقط. للبيع أو الشراء اكتب سعر الوحدة الواحدة';
    expect(kApiMessages['price_unit_not_for_offer'], pathwalks);
    expect(kApiConflictMessages['price_unit_not_for_offer'], pathwalks);
    expect(writeFailureText('price_unit_not_for_offer', otherwise: 'x'), pathwalks);
    // (Not «no sentence says الإجمالي»: a quote's `total_required` says «السعر الإجمالي», rightly. The old words themselves are gone.)
    const String old = 'السعر لكل ساعة أو يوم أو أسبوع أو شهر للإيجار فقط، اختر السعر لكل وحدة أو الإجمالي';
    expect(<String>[...kApiMessages.values, ...kApiConflictMessages.values], isNot(contains(old)), reason: 'the old words are still said');
  });

  // Goods E1 (goods DECISIONS R72 (lead), plan §10b, 4 Dec 2026), written out — not read from the table under test: the server refuses a write whose old price words
  // (`priceText`, parsed by the database) describe a number other than the price sent: `409 conflict`, reason `price_text_disagrees`, `field: 'price'`
  // (it was a 500). A conflict REASON, so the sentence is in BOTH tables, said by `apiMessage` for the 409 and by `writeFailureText` for the token the
  // cubit hands the page.
  test('OLD PRICE WORDS THAT DISAGREE WITH THE PRICE (409 price_text_disagrees) read as one sentence, in both tables', () {
    const String sentence = 'نص السعر القديم لا يطابق السعر المكتوب، أعد كتابة السعر ثم حاول مرة أخرى';
    expect(apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'price_text_disagrees', 'field': 'price'})), sentence);
    expect(apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'price_text_disagrees'})), sentence, reason: 'with or without the field');
    expect(writeFailureText('price_text_disagrees', otherwise: 'x'), sentence, reason: 'the door the pages take');
    expect(kApiMessages['price_text_disagrees'], sentence);
    expect(kApiConflictMessages['price_text_disagrees'], sentence);
    expect(sentence, isNot(kApiGenericMessage));
    expect(sentence.endsWith('.'), isFalse, reason: 'the house form has no final stop');
    expect(RegExp(r'[0-9٠-٩۰-۹]').hasMatch(sentence), isFalse, reason: 'no digit of either script: it names no number');
    // Its neighbours are not overwritten: the price's other refusals keep their own words.
    expect(kApiMessages['min_order_above_quantity'], 'أقل كمية للطلب أكبر من الكمية المتوفرة');
    expect(kApiConflictMessages['min_order_above_quantity'], 'أقل كمية للطلب أكبر من الكمية المتوفرة');
  });

  // Goods E6S (owner R61, 3 Dec 2026), written out — not read from the table under test: the server refuses a fraction in a whole-number
  // question (`400 spec_not_whole` with the question's key as `field`, from a good's or a project's create and edit). The sentence is a CODE's, said
  // by `apiMessage` and by `writeFailureText` (the door every write page takes), and it is in the code table ALONE: a conflict reason would be read
  // from the other one for a 409, and this one is a 400.
  test('A FRACTION IN A WHOLE-NUMBER QUESTION, refused by the server (400 spec_not_whole), reads as one fixed sentence of the code table', () {
    const String sentence = 'أحد الحقول الرقمية يقبل رقمًا صحيحًا بلا كسور، راجع الأرقام ثم حاول مرة أخرى';
    expect(apiMessage(const ApiException(400, 'spec_not_whole', extra: <String, dynamic>{'field': 'operatingHours'})), sentence);
    expect(apiMessage(const ApiException(400, 'spec_not_whole')), sentence, reason: 'with or without the field');
    expect(writeFailureText('spec_not_whole', otherwise: 'x'), sentence, reason: 'the door the pages take');
    expect(kApiMessages['spec_not_whole'], sentence);
    expect(kApiConflictMessages.containsKey('spec_not_whole'), isFalse, reason: 'a code, not a conflict reason');
    expect(sentence, isNot(kApiGenericMessage));
    expect(sentence.endsWith('.'), isFalse, reason: 'the house form has no final stop');
    expect(RegExp(r'[0-9٠-٩۰-۹]').hasMatch(sentence), isFalse, reason: 'no digit of either script: it names no number');
    // The box's own phrase, so a visitor meets the same words in the box and in the refusal.
    expect(sentence.contains('رقمًا صحيحًا بلا كسور'), isTrue);
  });

  // 0489 (the owner, 18 Nov 2026: a new price comes with a message, «… and so on till one agrees»), written out — not read
  // from the table under test: D15's new refusals, and D13's already_agreed and stages_mismatch, each a sentence of its own.
  test('A PRICE TALK\'S REFUSALS each read as their own sentence: no message, no price, a message too long, the price already '
      'on the table, an agreed price, milestones that do not add up', () {
    String conflict(String reason) => apiMessage(ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason}));
    String code(String c) => apiMessage(ApiException(422, c, extra: const <String, dynamic>{'field': 'note'}));
    final Map<String, String> said = <String, String>{
      'note_required': code('note_required'),
      'price_required': code('price_required'),
      'note_too_long': code('note_too_long'),
      'same_price': conflict('same_price'),
      'already_agreed': conflict('already_agreed'),
      'stages_mismatch': conflict('stages_mismatch'),
    };
    expect(said, <String, String>{
      'note_required': 'اكتب رسالة مع السعر',
      'price_required': 'اكتب السعر الذي تقترحه',
      'note_too_long': 'الرسالة أطول من 280 حرفًا',
      // 0515 (offrw B3): the price compared is the latest PROPOSED one, so it is «آخر سعر مقترح», never «السعر الحالي» (the offer's own price).
      'same_price': 'هذا هو آخر سعر مقترح، اكتب سعرًا مختلفًا',
      'already_agreed': 'تم الاتفاق على السعر، ولا يمكن تغييره',
      'stages_mismatch': 'مبالغ المراحل لا تساوي السعر، عدّلها أولًا',
    });
    expect(said.values.toSet().length, said.length, reason: 'two refusals read the same');
    // The round door's other refusals keep the sentences they had: a closed project, a block.
    expect(<String>[conflict('not_open'), conflict('blocked')], <String>['لم يعد هذا الطلب يستقبل عروضًا', 'لا يمكن التواصل مع هذا الحساب']);
  });

  // 0501, written out — not read from the table under test: each term the server checks by name reads as its own sentence,
  // the same the sheet says before it sends, and the open round as a 409.
  test('THE OFFER SHEET\'S TERMS each read as their own sentence, and the open round\'s 409 says why the price is held', () {
    String code(String c, String field) => apiMessage(ApiException(422, c, extra: <String, dynamic>{'field': field}));
    final Map<String, String> said = <String, String>{
      'line_unnamed': code('line_unnamed', 'priceLines'),
      'lines_required': code('lines_required', 'priceLines'),
      'total_required': code('total_required', 'price'),
      'period_incomplete': code('period_incomplete', 'startsOn'),
      'start_in_past': code('start_in_past', 'startsOn'),
      'stage_same_end': code('stage_same_end', 'proposedStages'),
      'warranty_too_long': code('warranty_too_long', 'warranty'),
      'round_open': apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'round_open', 'field': 'price'})),
    };
    expect(said, <String, String>{
      'line_unnamed': 'اكتب اسمًا لكل بند',
      'lines_required': 'أضف بندًا واحدًا على الأقل بسعره',
      'total_required': 'اكتب السعر الإجمالي، أو اختر سعر بالبنود',
      'period_incomplete': 'اختر تاريخ البدء وتاريخ الانتهاء معًا',
      'start_in_past': 'تاريخ البدء مضى، اختر تاريخًا جديدًا',
      'stage_same_end': 'لكل مرحلة تاريخ انتهاء مختلف',
      'warranty_too_long': 'الضمان أطول من 120 حرفًا',
      'round_open': 'بانتظار الرد على السعر المقترح: لا يمكن تغيير السعر أو المبالغ الآن',
    });
  });

  // 0515 (offrw B3), written out — not read from the table under test. Three new 409 reasons (the offer is sent once; no counter on an offer with
  // no price; no hire while what the contractor proposed waits), each its own sentence in the table apiMessage reads for a 409, none in the main
  // table; and the two sentences the lead reworded (same_price names the latest PROPOSED price; already_priced promises no «سعر جديد»).
  test('0515: quote_sent_once, price_not_set and answer_first read as their own sentences; same_price and already_priced are reworded', () {
    String conflict(String reason) => apiMessage(ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason}));
    final Map<String, String> said = <String, String>{
      'quote_sent_once': 'أرسلت عرضك على هذا المشروع من قبل. افتح «تفاصيل عرضك» لمتابعة التفاوض وتحديث التفاصيل',
      'price_not_set': 'لم يُحدَّد سعر هذا العرض بعد، فلا يمكن اقتراح سعر مقابل الآن',
      'answer_first': 'أجب عمّا اقترحه المقاول أولًا: اقبله أو ارفضه، ثم اقبل العرض',
      'same_price': 'هذا هو آخر سعر مقترح، اكتب سعرًا مختلفًا',
      'already_priced': 'تم تحديد السعر والمدة من قبل',
    };
    for (final MapEntry<String, String> e in said.entries) {
      expect(conflict(e.key), e.value, reason: e.key);
      expect(kApiConflictMessages[e.key], e.value, reason: '${e.key} is a conflict reason: apiMessage reads kApiConflictMessages for a 409');
      expect(kApiMessages.containsKey(e.key), isFalse, reason: '${e.key} is a 409 reason only: no code of that name in the main table');
    }
    expect(said.values.toSet().length, said.length, reason: 'two refusals read the same');
    expect(conflict('same_price'), isNot(contains('السعر الحالي')), reason: 'the price compared is the latest PROPOSED one, never «السعر الحالي»');
    expect(conflict('already_priced'), isNot(contains('سعر جديد')), reason: 'no promise of a «سعر جديد» that may not exist');
    // Every one of the three is a 409 the page reads again on, in the offer's own words (the stuck memory keeps it: a fact of the offer).
    for (final String reason in <String>['quote_sent_once', 'price_not_set', 'answer_first']) {
      final QuoteFailure f = QuoteFailure.of(ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason}));
      expect(<Object?>[f.readsAgain, f.isMeter, f.explainedByTheOffer, f.sentence], <Object?>[true, false, true, said[reason]], reason: reason);
    }
  });

  // The lines the hire says itself, not the API, written out for the same reason: a test that names the constant passes for any words.
  // «تعذر التحقق من العرض» is said when the read before the hire failed, so nothing was hired; a line that said «تم قبول العرض» would be the opposite of the truth.
  // And, since the owner's decision of 26 Nov 2026, a hire over an offer that is not open or that moved says the app's generic sentence (the moved line, the dates
  // line and the per-state lines are gone), which is pinned here too, so a reworded generic sentence is a decision and not a drift.
  test('0515, 26 Nov: the hire\'s own «could not check» line and the generic sentence it says over an offer that changed are written out (B-L-6)', () {
    expect(kHireUncheckedLine, 'تعذر التحقق من العرض، حاول مرة أخرى');
    expect(kHireUncheckedLine, isNot(contains('تم قبول')), reason: 'nothing was accepted');
    expect(kApiGenericMessage, 'حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى');
  });

  test('D14\'s refusals read as their own sentences — a quote already decided on, and one withdrawn too often inside the hour', () {
    final String decided = apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_undecided'}));
    final String often = apiMessage(const ApiException(429, 'withdraw_limit'));
    for (final String said in <String>[decided, often]) {
      expect(said, isNot(kApiGenericMessage));
      expect(RegExp(r'[؀-ۿ]').hasMatch(said), isTrue);
    }
    expect(decided, isNot(often));
    expect(often, isNot(kApiMessages['toggle_limit']), reason: 'a quote\'s budget read as a project\'s');
  });

  test('a reason in both tables reads the same in both — a page reading one and apiMessage() the other never disagree', () {
    final Set<String> both = kApiConflictMessages.keys.toSet().intersection(kApiMessages.keys.toSet());
    // A floor, so the check cannot pass by the two tables sharing nothing (H4i added two of these).
    expect(both.length, greaterThanOrEqualTo(8));
    expect(both, containsAll(<String>['photo_gone', 'photo_has_upload', 'unknown_photo']));
    for (final String reason in both) {
      expect(kApiConflictMessages[reason], kApiMessages[reason], reason: '$reason reads differently in the two tables');
    }
    expect(apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'photo_gone'})), kApiMessages['photo_gone']);
    expect(kApiMessages['photo_gone'], isNot(kApiMessages['photo_has_upload']), reason: 'two refusals, two sentences');
  });

  test('D16\'s refusals each read as their own sentence — a hire already made, a block, a quote no longer undecided, a project no longer open — and none as the generic one', () {
    String conflict(String reason) => apiMessage(ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason}));
    final List<String> said = <String>['already_hired', 'blocked', 'not_pending', 'not_open'].map(conflict).toList();
    expect(said, <String>['سبق أن قبلت عرضًا على هذا الطلب', 'لا يمكن التواصل مع هذا الحساب', 'لم يعد هذا العرض قيد المراجعة', 'لم يعد هذا الطلب يستقبل عروضًا']);
    expect(said.toSet().length, 4);
    expect(said, isNot(contains(kApiGenericMessage)));
  });

  test("A3's refusal of a text that is no longer the published one reads as its own sentence: update, then try again (T-1)", () {
    final String said = apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'legal_changed'}));
    expect(said, isNot(kApiGenericMessage));
    expect(said, isNot(apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_registered'}))));
    expect(said, contains('الشروط والأحكام'));
    expect(said, contains('سياسة الخصوصية'));
  });

  test('BG\'s refusal of an account with no login number reads as its own sentence, agreed with the site (P-8)', () {
    final String said = apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'no_number'}));
    expect(said, 'لا يوجد رقم جوال مسجّل لحسابك لنرسل إليه رمز التأكيد. تواصل مع الدعم.');
  });

  test("a contractor's project request is refused in the site's words (D3, 0369, NOT-A-CUSTOMER)", () {
    final String said = apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_a_customer'}));
    expect(said, 'طلب المشاريع متاح لحساب صاحب المشروع فقط');
  });

  test("the renewal door's refusal of an ad sent for review, or one whose run has not ended, reads as its own sentence, agreed with the site (R22-W13-2)", () {
    final String said = apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_renewable'}));
    expect(said, 'هذا الإعلان أُرسل للمراجعة أو لم تنتهِ مدته بعد');
  });

  test("the cancel's three refusals each read as their own sentence, agreed with the site (owner, 9 Nov, items 14 and 16; 0390)", () {
    String said(String reason) => apiMessage(ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason}));
    expect(said('not_cancellable'), 'لا يمكن إلغاء المشروع: ليس قيد التنفيذ الآن');
    expect(said('request_hired'), 'لا يمكن حذف مشروع قيد التنفيذ. ألغِ المشروع أولًا، ثم احذفه.');
    expect(said('request_cancelled'), 'أُلغي هذا المشروع، ولا يمكن إعادة فتحه. يمكنك نشر مشروع جديد.');
  });

  test("a refusal of the customer's own project action by one of the cancel's conflict reasons is said in the conflict "
      "table's words, as the site's request engine says it: a delete of a hired project says to cancel it first (0390)", () {
    expect(writeFailureText('request_hired', otherwise: 'تعذر حذف الطلب، حاول مرة أخرى'),
        'لا يمكن حذف مشروع قيد التنفيذ. ألغِ المشروع أولًا، ثم احذفه.');
    expect(writeFailureText('not_cancellable', otherwise: 'تعذر إلغاء المشروع، حاول مرة أخرى'),
        'لا يمكن إلغاء المشروع: ليس قيد التنفيذ الآن');
    expect(writeFailureText('request_cancelled', otherwise: 'x'), 'أُلغي هذا المشروع، ولا يمكن إعادة فتحه. يمكنك نشر مشروع جديد.');
    // The main table still comes first, and a token neither table names is the page's own words.
    expect(writeFailureText('not_in_progress', otherwise: 'x'), kApiMessages['not_in_progress']);
    expect(writeFailureText('blocked', otherwise: 'x'), kApiMessages['blocked']);
    expect(writeFailureText('no_such_reason', otherwise: 'تعذر إلغاء المشروع، حاول مرة أخرى'), 'تعذر إلغاء المشروع، حاول مرة أخرى');
    expect(writeFailureText(null, otherwise: 'y'), 'y');
    // The three are in both tables, word for word (as photo_gone and photo_has_upload are).
    for (final String reason in <String>['not_cancellable', 'request_hired', 'request_cancelled']) {
      expect(kApiMessages[reason], kApiConflictMessages[reason], reason: reason);
    }
  });

  test("0511: D4's two new refusals say what the owner decided, in both tables for the 409 and in the main table for the 429 "
      "(the draft sentences, word for word with the site's)", () {
    const String locked = 'لا يمكن تعديل المشروع. يمكنك تعديله بعد أن يرفضه المشرف أو يوقف نشره';
    expect(kApiMessages['edit_locked'], locked);
    expect(kApiConflictMessages['edit_locked'], locked, reason: 'a conflict reason: apiMessage reads kApiConflictMessages for a 409');
    expect(apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'edit_locked'})), locked);
    expect(writeFailureText('edit_locked', otherwise: 'تعذر تعديل الطلب، حاول مرة أخرى'), locked);
    expect(kApiMessages['replace_limit'], 'أعدت إرسال المشروع مرات كثيرة. حاول مرة أخرى بعد قليل');
    expect(apiMessage(const ApiException(429, 'replace_limit')), 'أعدت إرسال المشروع مرات كثيرة. حاول مرة أخرى بعد قليل');
    expect(kApiMessages['edit_locked'], isNot(kApiMessages['edit_hired']), reason: 'two refusals, two sentences: a hired project keeps its own');
    // The moderator's restore of a takedown whose project was replaced (a 409 reason; no client has the door yet, so no main-table twin).
    const String restored = 'لا يمكن إعادة هذا المشروع: أعاد صاحبه إرساله كمشروع جديد';
    expect(kApiConflictMessages['restore_replaced'], restored);
    expect(apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'restore_replaced'})), restored);
  });

  // 0512 (offrw B1), written out — not read from the table under test: D15's new 409 reasons, each a sentence of its own, the plan's
  // §6.10 words for the two lists and the draft for the stale talk and the suspended contractor (the owner sees them on the phones).
  test('0512: D15\'s new 409 reasons say what they mean: the milestones or the lines changed, the talk moved, the contractor is away', () {
    String conflict(String reason) => apiMessage(ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason}));
    final Map<String, String> said = <String, String>{
      'stages_changed': conflict('stages_changed'),
      'lines_changed': conflict('lines_changed'),
      'talk_moved': conflict('talk_moved'),
      'contractor_away': conflict('contractor_away'),
    };
    expect(said, <String, String>{
      'stages_changed': 'تغيّرت مراحل العرض، أعد فتح الصفحة ثم حاول مرة أخرى',
      'lines_changed': 'تغيّرت بنود السعر، أعد فتح الصفحة ثم حاول مرة أخرى',
      'talk_moved': 'تغيّر التفاوض على هذا العرض قبل أن ترسل. راجع آخر ما وصل ثم حاول مرة أخرى',
      'contractor_away': 'المقاول غير متاح حاليًا',
    });
    expect(said.values.toSet().length, said.length, reason: 'two refusals read the same');
    for (final String reason in said.keys) {
      expect(kApiConflictMessages[reason], said[reason], reason: '$reason is a conflict reason: apiMessage reads kApiConflictMessages for a 409');
      expect(kApiMessages.containsKey(reason), isFalse, reason: '$reason is a 409 reason only: no code of that name in the main table');
    }
    // The four closed-state reasons D15 now answers by the quote's status are sentences already (D13's), not the generic «not_pending».
    for (final String reason in <String>['quote_refused', 'quote_withdrawn', 'not_picked', 'already_approved']) {
      expect(conflict(reason), isNot(kApiGenericMessage), reason: reason);
      expect(conflict(reason), isNot(conflict('not_pending')), reason: reason);
    }
  });

  // 0513 (offrw B4a), written out — not read from the table under test: the offer card's three doors. The plan's §6.10 words where it wrote
  // them, the drafts where it did not (the owner sees every one on the phones). A 409 reason is read from kApiConflictMessages; the 422s and the
  // 429 from kApiMessages by their code.
  test('0513: «حدد السعر», «تحديث التفاصيل» and the re-split say what they mean, each its own sentence, in the table apiMessage reads for its status', () {
    String conflict(String reason) => apiMessage(ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason}));
    final Map<String, String> reasons = <String, String>{
      // 0515: it no longer promises a «سعر جديد» that an agreed or finished talk does not have.
      'already_priced': 'تم تحديد السعر والمدة من قبل',
      'nothing_changed': 'لم تغيّر شيئًا في تفاصيل العرض',
      'details_full': 'بلغ عرضك الحد الأقصى من تحديثات التفاصيل',
      'already_resplit': 'أعدتَ توزيع المبالغ على السعر المتفق عليه من قبل',
      'not_agreed': 'لم يُتفق على سعر هذا العرض بعد',
      'nothing_to_resplit': 'مبالغ العرض تساوي السعر المتفق عليه، فلا حاجة لإعادة توزيعها',
    };
    for (final MapEntry<String, String> e in reasons.entries) {
      expect(conflict(e.key), e.value, reason: e.key);
      expect(kApiConflictMessages[e.key], e.value, reason: '${e.key} is a conflict reason: apiMessage reads kApiConflictMessages for a 409');
      expect(kApiMessages.containsKey(e.key), isFalse, reason: '${e.key} is a 409 reason only: no code of that name in the main table');
    }
    final Map<String, String> codes = <String, String>{
      'set_price_required': 'اكتب السعر الذي تحدده لهذا العرض',
      'message_short': 'اكتب رسالة أوضح للعميل',
      'message_long': 'الرسالة أطول من 500 حرف',
      'stage_unnamed': 'اكتب اسمًا لكل مرحلة',
      'details_limit': 'حدّثت تفاصيل عرضك مرات كثيرة. حاول مرة أخرى بعد قليل',
    };
    for (final MapEntry<String, String> e in codes.entries) {
      expect(kApiMessages[e.key], e.value, reason: e.key);
      expect(kApiConflictMessages.containsKey(e.key), isFalse, reason: '${e.key} is a code of its own, not a 409 reason');
    }
    expect(apiMessage(const ApiException(429, 'details_limit')), codes['details_limit']);
    expect(apiMessage(const ApiException(422, 'set_price_required', extra: <String, dynamic>{'field': 'price'})), codes['set_price_required']);
    // Two refusals, two sentences: «حدد السعر»'s price is not the talk's, and the details' own bound is not the withdrawal's.
    expect(kApiMessages['set_price_required'], isNot(kApiMessages['price_required']));
    expect(kApiMessages['details_limit'], isNot(kApiMessages['withdraw_limit']));
    expect(<String>{...reasons.values, ...codes.values}.length, reasons.length + codes.length, reason: 'two refusals read the same');
    // The words the door was handed before this batch still read as they did: the parts' name is the existing `line_unnamed`.
    expect(kApiMessages['line_unnamed'], 'اكتب اسمًا لكل بند');
  });

  // 0514 (offrw B4b), written out — not read from the table under test: «موعد جديد», the schedule talk. The plan's §14.3.5 words (drafts: the owner sees every one on
  // the phones). A 409 reason is read from kApiConflictMessages; the 422s and the 429 from kApiMessages by their code.
  test('0514: «موعد جديد» says what it means, each refusal its own sentence, in the table apiMessage reads for its status', () {
    String conflict(String reason) => apiMessage(ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason}));
    final Map<String, String> reasons = <String, String>{
      'schedule_not_your_turn': 'لا يمكنك اقتراح موعد جديد قبل رد الطرف الآخر على موعدك الأخير',
      'schedule_nothing_waiting': 'لا يوجد موعد مقترح بانتظار ردك',
      'schedule_agreed': 'تم الاتفاق على موعد العرض، ولا يمكن تغييره',
      'schedule_rounds_full': 'بلغ التفاوض على موعد هذا العرض حدّه من الجولات',
      'schedule_moved': 'تغيّر التفاوض على الموعد قبل أن ترسل. راجع آخر ما وصل ثم حاول مرة أخرى',
      'schedule_unchanged': 'هذا هو الموعد الحالي، اختر مواعيد مختلفة',
      'schedule_needs_terms': 'لم يُحدَّد سعر هذا العرض أو مدته بعد. يحددهما المقاول من «حدد السعر»',
      'schedule_ended': 'انتهى هذا العرض، فلا يمكن تغيير موعده',
    };
    for (final MapEntry<String, String> e in reasons.entries) {
      expect(conflict(e.key), e.value, reason: e.key);
      expect(kApiConflictMessages[e.key], e.value, reason: '${e.key} is a conflict reason: apiMessage reads kApiConflictMessages for a 409');
      expect(kApiMessages.containsKey(e.key), isFalse, reason: '${e.key} is a 409 reason only: no code of that name in the main table');
    }
    final Map<String, String> codes = <String, String>{
      'period_too_short': 'المدة أقصر من عدد مراحل العرض',
      'end_in_past': 'تاريخ الانتهاء مضى، اختر تاريخًا جديدًا',
      'schedule_note_required': 'اكتب رسالة مع الموعد الجديد',
      'schedule_limit': 'اقترحت مواعيد كثيرة. حاول مرة أخرى بعد قليل',
    };
    for (final MapEntry<String, String> e in codes.entries) {
      expect(kApiMessages[e.key], e.value, reason: e.key);
      expect(kApiConflictMessages.containsKey(e.key), isFalse, reason: '${e.key} is a code of its own, not a 409 reason');
    }
    expect(apiMessage(const ApiException(429, 'schedule_limit')), codes['schedule_limit']);
    expect(apiMessage(const ApiException(422, 'schedule_note_required', extra: <String, dynamic>{'field': 'note'})), codes['schedule_note_required']);
    expect(apiMessage(const ApiException(422, 'period_too_short', extra: <String, dynamic>{'field': 'endsOn'})), codes['period_too_short']);
    expect(apiMessage(const ApiException(422, 'end_in_past', extra: <String, dynamic>{'field': 'endsOn'})), codes['end_in_past']);
    expect(kApiMessages['end_in_past'], isNot(kApiMessages['start_in_past']), reason: 'the end\'s own sentence, not the start\'s');
    // Two refusals, two sentences: a schedule's message is not the price talk's («مع السعر»), and its meter is not the details' or the withdrawal's.
    expect(kApiMessages['schedule_note_required'], isNot(kApiMessages['note_required']));
    expect(kApiMessages['schedule_limit'], isNot(kApiMessages['details_limit']));
    expect(kApiMessages['schedule_limit'], isNot(kApiMessages['withdraw_limit']));
    expect(<String>{...reasons.values, ...codes.values}.length, reasons.length + codes.length, reason: 'two refusals read the same');
    // The words this door reuses read as they did: the milestones' own conflict, the suspended contractor, the closed project and the block.
    expect(conflict('stages_changed'), 'تغيّرت مراحل العرض، أعد فتح الصفحة ثم حاول مرة أخرى');
    expect(conflict('contractor_away'), 'المقاول غير متاح حاليًا');
    expect(conflict('not_open'), 'لم يعد هذا الطلب يستقبل عروضًا');
  });

  test('the sentence is by code, never by status: two 409s and two 401s read differently', () {
    final String a = apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_registered'}));
    final String b = apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_a_contractor'}));
    final String c = apiMessage(const ApiException(409, 'already_reviewed'));
    expect(<String>{a, b, c}.length, 3);
    expect(a, 'هذا الرقم مستخدم مسبقًا');
    expect(apiMessage(const ApiException(401, 'unauthenticated')), isNot(apiMessage(const ApiException(401, 'session_revoked'))));
    expect(apiMessage(const ApiException(429, 'cooldown', extra: <String, dynamic>{'retryAfterSeconds': 42})), contains('42'));
    expect(apiMessage(const ApiException(418, 'teapot')), kApiGenericMessage);
    expect(apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'never_heard'})), kApiGenericMessage);
  });

  test('a wrong code says how many tries are left, in the count\'s own Arabic form (58c)', () {
    String left(int n) => apiMessage(ApiException(400, 'wrong_code', extra: <String, dynamic>{'attemptsRemaining': n}));
    final String base = kApiMessages['wrong_code']!;
    expect(left(4), '$base، تبقّت لك 4 محاولات');
    expect(left(3), '$base، تبقّت لك 3 محاولات');
    expect(left(2), '$base، تبقّت لك محاولتان');
    expect(left(1), '$base، تبقّت لك محاولة واحدة');
    expect(left(0), '$base، ولم تتبقَّ لك محاولات، اطلب كودًا جديدًا');
    expect(left(11), '$base، تبقّت لك 11 محاولة');
    expect(apiMessage(const ApiException(400, 'wrong_code')), base, reason: 'no count, no clause');
  });

  test('a cooldown says the seconds LEFT in the count\'s own form, down to one (58c follow-up)', () {
    String wait(int n) => apiMessage(ApiException(429, 'cooldown', extra: <String, dynamic>{'retryAfterSeconds': n}));
    expect(wait(60), 'برجاء الانتظار 60 ثانية قبل طلب كود جديد');
    expect(wait(11), 'برجاء الانتظار 11 ثانية قبل طلب كود جديد');
    expect(wait(10), 'برجاء الانتظار 10 ثوانٍ قبل طلب كود جديد');
    expect(wait(5), 'برجاء الانتظار 5 ثوانٍ قبل طلب كود جديد');
    expect(wait(3), 'برجاء الانتظار 3 ثوانٍ قبل طلب كود جديد');
    expect(wait(2), 'برجاء الانتظار ثانيتين قبل طلب كود جديد');
    expect(wait(1), 'برجاء الانتظار ثانية واحدة قبل طلب كود جديد');
  });

  test('a refused field is named when it is one this app sends, and the plain sentence otherwise (58c)', () {
    String refused(Object? field) => apiMessage(ApiException(400, 'invalid', extra: <String, dynamic>{if (field != null) 'field': field}));
    expect(refused('cityId'), 'المدينة غير معروفة، اختر مدينة من القائمة');
    expect(refused('tradeIds'), 'إحدى الخدمات غير معروفة، اختر من القائمة');
    expect(refused('name'), kApiFieldMessages['name']);
    expect(refused('aboutMe'), kApiFieldMessages['aboutMe']);
    for (final Object? other in <Object?>['teamSize', 'maxProjectValue', 42, null]) {
      expect(refused(other), kApiMessages['invalid'], reason: 'field $other must read as the plain sentence, never a guess');
    }
    for (final String sentence in kApiFieldMessages.values) {
      expect(RegExp(r'[؀-ۿ]').hasMatch(sentence), isTrue);
    }
  });

  test('/me becomes the app\'s own model: phone, role, city name, trades as labels, availability, verification', () {
    final UserModel u = userModelFromMe(<String, dynamic>{
      'id': '01a0-me', 'slug': 'مؤسسة', 'phone': '+966552180150', 'name': 'مؤسسة', 'role': 'contractor',
      'city': <String, dynamic>{'id': 11, 'name': 'الخرج'}, 'imageUrl': 'https://files.mokawlon.com/public/images/m.webp', 'aboutMe': 'نبذة',
      'verificationStatus': 'pending', 'nafathVerified': true, 'createdAt': '2026-09-23T10:00:00.000Z',
      'contractor': <String, dynamic>{'isAvailable': false, 'hourlyRateText': '150', 'ratingCount': 2, 'ratingAvg': 4.5,
        'trades': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة', 'primary': true}, <String, dynamic>{'id': 7, 'label': 'كهرباء', 'primary': false}]},
    });
    expect(u.apiId, '01a0-me');
    expect(u.phone, '+966552180150');
    expect(u.wasCustomer, isFalse);
    expect(u.location, 'الخرج');
    expect(u.services, <String>['سباكة', 'كهرباء']);
    expect(u.isAvailable, isFalse);
    expect(u.hourlyRate, '150');
    expect(u.commulativeRating, 4.5);
    expect(u.verificationStatus, VerificationStatus.pending);
    expect(u.nafathVerified, isTrue);
    final UserModel customer = userModelFromMe(<String, dynamic>{'id': 'c', 'phone': null, 'name': 'عميل', 'role': 'customer', 'city': null, 'contractor': null});
    expect(customer.wasCustomer, isTrue);
    expect(customer.phone, '', reason: 'a null phone on the wire is the model\'s empty string');
    expect(customer.isAvailable, isTrue);
    expect(customer.services, isEmpty);
  });

  test('A REFUSED COMPLETION says the project is not in progress either way — not yet started, or already recorded done — '
      'where it said «لم يبدأ تنفيذه بعد» of a project the server had completed itself (rev22, API-ONLY O-5)', () {
    expect(apiMessage(const ApiException(409, 'not_in_progress')),
        'لا يمكن تأكيد الإنجاز: المشروع ليس قيد التنفيذ الآن — لم يبدأ بعد، أو سُجّل منجزًا');
  });
}
