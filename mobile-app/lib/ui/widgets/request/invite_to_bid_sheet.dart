// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/asked_service_model.dart';
import '../../../logic/users_cubit/user_cubit.dart';
import '../../../shared.dart';
import '../../../styles/app_theme.dart';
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
    required this.contractorPhone,
    required this.contractorName,
  }) : super(key: key);

  final UsersCubit cubit;
  final String contractorPhone;
  final String contractorName;

  @override
  State<InviteToBidSheet> createState() => _InviteToBidSheetState();
}

class _InviteToBidSheetState extends State<InviteToBidSheet> {
  bool _loading = true;
  String? _busyDate;

  List<AskedService> _open = <AskedService>[];

  /// Project dates this contractor has already been invited to, so the sheet
  /// can say so instead of letting the customer send a second push.
  final Set<String> _alreadyInvited = <String>{};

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
        .where((AskedService s) => s.isOpen)
        .toList();

    for (final AskedService project in open) {
      if (await widget.cubit.hasInvited(
        serviceDate: project.date,
        contractorPhone: widget.contractorPhone,
      )) {
        _alreadyInvited.add(project.date);
      }
    }

    if (!mounted) return;
    setState(() {
      _open = open;
      _loading = false;
    });
  }

  Future<void> _invite(AskedService project) async {
    setState(() => _busyDate = project.date);
    bool sent = false;
    try {
      sent = await widget.cubit.inviteContractorToBid(
        askedService: project,
        contractorPhone: widget.contractorPhone,
      );
    } catch (_) {
      sent = false;
      if (mounted) {
        setState(() => _busyDate = null);
        showAlertToast('تعذر إرسال الدعوة، حاول مرة أخرى', context);
      }
      return;
    }

    if (!mounted) return;
    setState(() {
      _busyDate = null;
      if (sent) _alreadyInvited.add(project.date);
    });
    Navigator.of(context).maybePop();
    showDoneToast(
      sent ? 'تم إرسال الدعوة' : 'سبق أن دعوت هذا المقاول لهذا المشروع',
      context,
    );
  }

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
    final bool invited = _alreadyInvited.contains(project.date);
    final bool busy = _busyDate == project.date;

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
