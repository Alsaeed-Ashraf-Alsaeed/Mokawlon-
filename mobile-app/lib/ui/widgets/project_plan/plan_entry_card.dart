// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/asked_service_model.dart';
import '../../../logic/users_cubit/user_cubit.dart';
import '../../../main.dart';
import '../../../styles/app_theme.dart';
import '../../pages/project_plan_page.dart';
import '../../../data/models/service_application_model.dart';
import '../applications_section.dart' show projectLabelOf;

/// The door into the payment schedule, shown on a project once the customer has
/// approved a contractor.
///
/// Costs **zero** extra reads: it is drawn from the application list the
/// project page has already fetched, and the schedule itself — E1 — is not
/// read until somebody taps through.
///
/// Deliberately not shown before approval — until then there is no second party
/// to agree with, and offering the customer a payment schedule against nobody
/// would be an invitation to draft something they then have to redo.
class PlanEntryCard extends StatelessWidget {
  const PlanEntryCard({
    Key? key,
    required this.askedService,
    required this.contractorPhone,
    required this.contractorName,
    this.quotedTotal = 0,
    this.proposedStages = const <ProposedStage>[],
    this.trade = '',
    required this.viewerSide,
    this.onReturn,
  }) : super(key: key);

  final AskedService askedService;

  /// `customer` when drawn on the owner's view of their project, `contractor`
  /// on the hired contractor's. On a project the API answered this is how the
  /// schedule knows who is looking — no phone on the quote says (E-2).
  final String viewerSide;
  final String contractorPhone;
  final String contractorName;

  /// The price on the offer the customer accepted, or `0` when it was quoted
  /// "after a site visit".
  ///
  /// Read off the application list the project page already fetched, so
  /// carrying it here still costs nothing. It is used only to pre-fill the
  /// plan editor the first time the plan is drafted; it is never sent on its
  /// own, and it never overwrites a plan that exists.
  final num quotedTotal;

  /// Carried to the plan so a staged offer opens as its own schedule.
  final List<ProposedStage> proposedStages;

  /// Carried for the same reason: a lump-sum offer opens on its trade's
  /// customary schedule rather than a villa's.
  final String trade;

  /// Called once the plan page is closed: what was paid there can have moved
  /// the project (the last stage's payment completes it).
  final VoidCallback? onReturn;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: EdgeInsets.only(top: 14.h),
      decoration: AppTheme.cardDecoration,
      clipBehavior: Clip.antiAlias,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: () async {
            await Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => ProjectPlanPage(
                  customerPhone: askedService.customerPhone,
                  serviceDate: askedService.date,
                  contractorPhone: contractorPhone,
                  contractorName: contractorName,
                  // Guests have no identity to act with, so they arrive with an
                  // empty phone and the page renders read-only. Never
                  // force-unwrapped: `userPhone` is null until sign-in.
                  viewerPhone: isGuestUser ? '' : (userPhone ?? ''),
                  // Signs the completion rating. Null while the profile is
                  // still loading degrades to '' — a name must never gate a
                  // rating.
                  viewerName: isGuestUser
                      ? ''
                      : (context.read<UsersCubit>().currentUserModel?.name ??
                          ''),
                  quotedTotal: quotedTotal,
                  proposedStages: proposedStages,
                  trade: trade,
                  // The API's schedule for the project (E1–E4).
                  requestId: askedService.apiId,
                  viewerSide: viewerSide,
                  projectInProgress: askedService.isInProgress,
                  // G6: a handed-over project takes work after the handover.
                  projectCompleted: askedService.isCompleted,
                  // For the rating box the completion card opens: the poster's first name (the project names no customer) and the
                  // one-line label of the project, from the project this card was drawn from.
                  customerName: askedService.posterFirstName,
                  projectLabel: projectLabelOf(askedService.serviceDetails),
                ),
              ),
            );
            onReturn?.call();
          },
          child: Padding(
            padding: EdgeInsets.all(14.r),
            child: Row(
              children: <Widget>[
                Container(
                  width: 40.r,
                  height: 40.r,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: AppTheme.tint,
                    borderRadius: BorderRadius.circular(12.r),
                  ),
                  child: Icon(Icons.receipt_long_outlined,
                      size: 21.r, color: AppTheme.accent),
                ),
                SizedBox(width: 12.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      Text(
                        'مراحل المشروع والدفعات',
                        textAlign: TextAlign.right,
                        style: AppTheme.title.copyWith(fontSize: 14.r),
                      ),
                      SizedBox(height: 3.h),
                      Text(
                        quotedTotal > 0
                            ? 'ابدأ من المبلغ المتفق عليه، وقسّمه على مراحل التنفيذ والسداد'
                            : 'اتفقا على المراحل والمبالغ، وتابعا التنفيذ والسداد',
                        textAlign: TextAlign.right,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: AppTheme.caption,
                      ),
                    ],
                  ),
                ),
                Icon(Icons.chevron_left, size: 22.r, color: AppTheme.accent),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
