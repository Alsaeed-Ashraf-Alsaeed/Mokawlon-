// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/api_client.dart' show ApiException;
import '../../../data/api/api_messages.dart' show kApiConflictMessages;
import '../../../data/models/asked_service_model.dart';
import '../../../data/models/company_model.dart';
import '../../../logic/users_cubit/user_cubit.dart';
import '../../../shared.dart';
import '../../../styles/app_theme.dart';
import '../../pages/profile_page.dart' show kBlockedListPath;
import '../quotes/step_comment.dart' show isolatedPersonName;
import 'budget_chip.dart';
import 'trade_picker.dart';

/// "ادعُ هذا المقاول للتقديم" — picks which of the customer's own open projects
/// to invite a contractor to.
///
/// The missing link between the app's two halves. A customer could browse 44
/// trades and find exactly the right contractor, and could post a project, but
/// had no way to connect the two — they had to hope the contractor happened to
/// scroll past. Pairs directly with المفضلة: shortlist three contractors, then
/// invite all three to the same project.
///
/// Only **open** projects are offered. Inviting somebody to quote on a project
/// you have already closed wastes their evening.
class InviteToBidSheet extends StatefulWidget {
  const InviteToBidSheet({
    Key? key,
    required this.cubit,
    required this.contractor,
  }) : super(key: key);

  final UsersCubit cubit;

  /// The contractor invited — by the account on the API
  /// ([UsersCubit.inviteContractorToBid]).
  final UserModel contractor;

  /// The name the title says, as ONE isolate (offrw N2): trimmed, and nothing for an empty one, so a Latin name that ends in a full stop reads
  /// in its own order. It is isolated HERE, at the binding, so the title's own line stays as the website's sheet reads it from this file:
  /// `'دعوة ${widget.contractorName} للتقديم'`. Nothing else says it, so nothing can isolate it twice.
  String get contractorName => isolatedPersonName(contractor.name);

  @override
  State<InviteToBidSheet> createState() => _InviteToBidSheetState();
}

class _InviteToBidSheetState extends State<InviteToBidSheet> {
  bool _loading = true;
  String? _busy;

  List<AskedService> _open = <AskedService>[];

  /// Projects this contractor has already been invited to, so the sheet can
  /// say so instead of letting the customer send a second push.
  final Set<String> _alreadyInvited = <String>{};

  /// A project's row, by the API's address where it has one, else its date.
  static String _row(AskedService project) => project.apiId.isNotEmpty ? project.apiId : project.date;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    // "طلباتي" is usually already paged in; this only fetches when it is not.
    if (widget.cubit.myAskedServices.isEmpty) {
      await widget.cubit.paginateMyAskedServices(
          filter: AskedServiceFilter.open, reset: true);
    }
    final List<AskedService> open = widget.cubit.myAskedServices
        // A project hidden after a report takes no invitation (TAKEDOWN READ-ONLY).
        .where((AskedService s) => s.isOpen && !s.takenDown)
        .toList();

    for (final AskedService project in open) {
      if (await widget.cubit.hasInvited(project: project, contractor: widget.contractor)) {
        _alreadyInvited.add(_row(project));
      }
    }

    if (!mounted) return;
    setState(() {
      _open = open;
      _loading = false;
    });
  }

  Future<void> _invite(AskedService project) async {
    setState(() => _busy = _row(project));
    bool sent = false;
    try {
      sent = await widget.cubit.inviteContractorToBid(
        askedService: project,
        contractor: widget.contractor,
      );
    } catch (e) {
      if (mounted) {
        final InviteRefusal refusal = InviteRefusal.of(e);
        setState(() {
          _busy = null;
          if (refusal.dropsRow) _open = _open.where((AskedService p) => _row(p) != _row(project)).toList();
        });
        if (refusal.alert) {
          await _closedQuoteAlert(refusal.sentence);
        } else {
          showAlertToast(refusal.sentence, context);
        }
      }
      return;
    }

    if (!mounted) return;
    setState(() {
      _busy = null;
      _alreadyInvited.add(_row(project));
    });
    Navigator.of(context).maybePop();
    showDoneToast(
      sent ? InviteRefusal.sentences[0] : InviteRefusal.sentences[1],
      context,
    );
  }

  /// 0510: an invitation of a contractor whose offer on this project is closed is a rule, not a hiccup, so the customer
  /// reads it in an alert they close (the owner, 23 Nov 2026: «the user cna't reinvite»), not in a passing toast.
  Future<void> _closedQuoteAlert(String sentence) => showDialog<void>(
        context: context,
        builder: (BuildContext ctx) => Directionality(
          textDirection: TextDirection.rtl,
          child: AlertDialog(
            title: Text('لا يمكن دعوة هذا المقاول',
                style: AppTheme.body.copyWith(fontWeight: FontWeight.bold)),
            content: Text(sentence, key: const ValueKey<String>('inviteClosedQuote'), style: AppTheme.body),
            actions: <Widget>[
              TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('حسنًا')),
            ],
          ),
        ),
      );

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Container(
        padding: EdgeInsets.all(16.r),
        decoration: BoxDecoration(
          color: AppTheme.card,
          borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
        ),
        child: SafeArea(
          top: false,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text('دعوة ${widget.contractorName} للتقديم',
                  textAlign: TextAlign.center, style: AppTheme.title),
              SizedBox(height: 4.h),
              Text(
                'اختر المشروع الذي تريد دعوته لتقديم عرض عليه',
                textAlign: TextAlign.center,
                style: AppTheme.caption,
              ),
              SizedBox(height: 16.h),
              if (_loading)
                Padding(
                  padding: EdgeInsets.symmetric(vertical: 26.h),
                  child: Center(
                    child:
                        CircularProgressIndicator(color: AppTheme.accent),
                  ),
                )
              else if (_open.isEmpty)
                Padding(
                  padding: EdgeInsets.symmetric(vertical: 22.h),
                  child: Text(
                    'ليس لديك مشاريع مفتوحة حاليًا. انشر مشروعًا أولًا ثم ادعُ '
                    'المقاولين للتقديم عليه.',
                    textAlign: TextAlign.center,
                    style: AppTheme.caption.copyWith(height: 1.7),
                  ),
                )
              else
                ConstrainedBox(
                  constraints: BoxConstraints(maxHeight: 340.h),
                  child: ListView.separated(
                    shrinkWrap: true,
                    itemCount: _open.length,
                    separatorBuilder: (_, __) => SizedBox(height: 10.h),
                    itemBuilder: (BuildContext ctx, int index) =>
                        _projectRow(_open[index]),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _projectRow(AskedService project) {
    final bool invited = _alreadyInvited.contains(_row(project));
    final bool busy = _busy == _row(project);

    return Container(
      padding: EdgeInsets.all(12.r),
      decoration: AppTheme.outlinedCard,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Text(
            project.serviceDetails,
            textAlign: TextAlign.right,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: AppTheme.body,
          ),
          if (project.services.isNotEmpty || project.hasBudget) ...<Widget>[
            SizedBox(height: 8.h),
            Wrap(
              spacing: 5.w,
              runSpacing: 5.h,
              alignment: WrapAlignment.end,
              children: <Widget>[
                BudgetChip(askedService: project, compact: true),
                TradeChips(
                    services: project.services, compact: true, max: 2),
              ],
            ),
          ],
          SizedBox(height: 10.h),
          SizedBox(
            height: 38.h,
            child: ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor:
                    invited ? AppTheme.tint : AppTheme.accent,
                elevation: 0,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10.r),
                ),
              ),
              // Already invited: shown, disabled, and labelled. A second tap
              // would be a second push for the same thing.
              onPressed: (invited || busy) ? null : () => _invite(project),
              child: busy
                  ? SizedBox(
                      width: 16.r,
                      height: 16.r,
                      child: const CircularProgressIndicator(
                          strokeWidth: 2, color: Colors.white),
                    )
                  : Text(
                      invited ? 'تمت الدعوة' : 'ادعُ للتقديم',
                      style: TextStyle(
                        fontSize: 13.r,
                        color: invited ? AppTheme.accent : Colors.white,
                      ),
                    ),
            ),
          ),
        ],
      ),
    );
  }
}

/// S8's second sentence (offrw's block batch, BL3; the owner approved the words on 27 and 28 Nov 2026), after the first («لا يمكنك دعوة حساب حظرته.»,
/// the conflict table's `invitation_blocked`), a space between: where a customer lifts the block that stops his invitation. It ends with the path and no full
/// stop, as the owner wrote it. The path is the one constant ([kBlockedListPath], item 44), and the sentence is the app's, not a table entry: the site's path is its own.
const String kInviteBlockedListLine = 'ألغِ الحظر أولًا من: $kBlockedListPath';

/// What the sheet says to an invitation that did not go — one set with the
/// website's sheet (W-8l), word for word — and whether the project's row
/// leaves the sheet: a project that is gone, not the customer's, or no longer
/// open (W-8i2's 404 with no field, and its 409 `not_open`) is nothing to
/// invite anyone to. A contractor whose offer on the project is closed (0510's 409 `quote_refused` and `quote_withdrawn`)
/// is said in an alert ([alert]), and keeps the row: the project still takes everyone else. So are the three of offrw's block plan (BL2; the owner
/// approved the words on 27 Nov 2026), whose sentences are the conflict table's: a contractor the customer blocked is not invited (S8: the table's first
/// sentence, then [kInviteBlockedListLine], built from the blocked list's path), an offer his block ended is closed for good after an unblock (S9), and a
/// customer the contractor blocked says the house's «blocked» (K8: the sheet said «حاول مرة أخرى» for ever), which is a toast, as before.
@immutable
class InviteRefusal {
  const InviteRefusal._(this.sentence, {this.dropsRow = false, this.alert = false});

  final String sentence;
  final bool dropsRow;
  final bool alert;

  /// The seven sentences of the invite sheet, in order: sent, sent before, and
  /// the five refusals. The website says the same.
  @visibleForTesting
  static const List<String> sentences = <String>[
    'تم إرسال الدعوة',
    'سبق أن دعوت هذا المقاول لهذا المشروع',
    'هذا المشروع لم يعد مفتوحًا للعروض',
    'هذا المقاول غير متاح حاليًا',
    'لا يمكنك دعوة نفسك',
    'وصلت إلى الحد المسموح من الدعوات، حاول لاحقًا',
    'تعذر إرسال الدعوة، حاول مرة أخرى',
  ];

  /// 0510 (the owner, 23 Nov 2026, first-hand: «the user cna't reinvite»): the customer refused this contractor's offer on
  /// the project, or the contractor withdrew it, so the contractor is not invited to it again.
  @visibleForTesting
  static const List<String> closedQuote = <String>[
    'رفضت عرض هذا المقاول على هذا المشروع، فلا يمكنك دعوته إليه مرة أخرى',
    'سحب هذا المقاول عرضه على هذا المشروع، فلا يمكن دعوته إليه مرة أخرى',
  ];

  static InviteRefusal of(Object error) {
    if (error is ApiException) {
      final Object? field = error.extra['field'];
      if ((error.status == 404 && error.code == 'not_found' && field == null) ||
          (error.status == 409 && error.reason == 'not_open')) {
        return InviteRefusal._(sentences[2], dropsRow: true);
      }
      if (error.status == 404 && field == 'contractorId') return InviteRefusal._(sentences[3]);
      if (error.status == 409 && error.reason == 'self') return InviteRefusal._(sentences[4]);
      if (error.status == 409 && error.reason == 'quote_refused') return InviteRefusal._(closedQuote[0], alert: true);
      if (error.status == 409 && error.reason == 'quote_withdrawn') return InviteRefusal._(closedQuote[1], alert: true);
      // The block's (BL2). The server names them `invitation_blocked` and `invitation_quote_blocked` (the plan's §3.2), or, as the other closed-offer
      // refusals say them on this door, `quote_blocked` (its §3.3), and `blocked` for the contractor's own block (also `invitation_blocked_them`):
      // the sheet reads each both ways, so it is the sentence that stands whichever name the server settles on.
      if (error.status == 409 && error.reason == 'invitation_blocked') {
        return InviteRefusal._('${kApiConflictMessages['invitation_blocked']!} $kInviteBlockedListLine', alert: true);
      }
      if (error.status == 409 && (error.reason == 'invitation_quote_blocked' || error.reason == 'quote_blocked')) {
        return InviteRefusal._(kApiConflictMessages['invitation_quote_blocked']!, alert: true);
      }
      if (error.status == 409 && (error.reason == 'blocked' || error.reason == 'invitation_blocked_them')) {
        return InviteRefusal._(kApiConflictMessages['blocked']!);
      }
      if (error.status == 429 && error.code == 'invitation_limit') return InviteRefusal._(sentences[5]);
    }
    return InviteRefusal._(sentences[6]);
  }
}
