// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:real_state/data/api/api_messages.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/widgets/nafath/nafath_guard.dart';
import 'package:real_state/ui/widgets/taken_down.dart';

/// The colour and icon a lifecycle state renders as, defined once so the pill
/// here and the chip on `ProjectCard` cannot drift apart.
///
/// * قيد المراجعة — amber: written, waiting on an admin, on nobody's feed.
/// * مرفوض — red: turned down, with the reason on the owner's own card.
/// * مفتوح — green: live, come and bid.
/// * قيد التنفيذ — blue: taken, somebody is building it.
/// * مكتمل — teal with a check: finished, this is the state reviews hang off.
/// * مغلق — grey: off the market without a hire. «ملغي», a project its customer cancelled after
///   hiring (0390), is closed too and takes its colour; only its word differs.
Color askedServiceStatusColor(AskedServiceStatus status) {
  switch (status) {
    case AskedServiceStatus.pending:
      return const Color(0xFFB26A00);
    case AskedServiceStatus.rejected:
      return const Color(0xFFB3261E);
    case AskedServiceStatus.open:
      return const Color(0xFF2E7D32);
    case AskedServiceStatus.inProgress:
      return const Color(0xFF1565C0);
    case AskedServiceStatus.completed:
      return const Color(0xFF00695C);
    case AskedServiceStatus.closed:
      return Colors.grey.shade700;
  }
}

IconData askedServiceStatusIcon(AskedServiceStatus status) {
  switch (status) {
    case AskedServiceStatus.pending:
      return Icons.hourglass_top_outlined;
    case AskedServiceStatus.rejected:
      return Icons.block_outlined;
    case AskedServiceStatus.open:
      return Icons.lock_open;
    case AskedServiceStatus.inProgress:
      return Icons.engineering_outlined;
    case AskedServiceStatus.completed:
      return Icons.check_circle_outline;
    case AskedServiceStatus.closed:
      return Icons.lock_outline;
  }
}

/// The lifecycle pill shown on every request card.
///
/// Requests written before the lifecycle existed have no `status` field and
/// deserialize from their `isOpen` boolean (absent ⇒ open), so this reads
/// مفتوح for the whole production backlog rather than marking it all closed.
class AskedServiceStatusBadge extends StatelessWidget {
  const AskedServiceStatusBadge({super.key, required this.status, this.label});

  final AskedServiceStatus status;

  /// The word drawn, when it is not [status]'s own: `AskedService.statusLabel`'s «ملغي».
  final String? label;

  @override
  Widget build(BuildContext context) {
    final Color background = askedServiceStatusColor(status);
    final bool open = status == AskedServiceStatus.open;

    return Container(
      padding: EdgeInsetsDirectional.symmetric(horizontal: 10.w, vertical: 3.h),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(20.r),
        border: Border.all(
          color: Colors.white.withValues(alpha: open ? 0.45 : 0.2),
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            askedServiceStatusIcon(status),
            size: 12.r,
            color: Colors.white,
          ),
          SizedBox(width: 4.w),
          Text(
            label ?? status.label,
            style: MyStyles.textsmall.copyWith(
              fontSize: 11.r,
              color: Colors.white,
            ),
          ),
        ],
      ),
    );
  }
}

/// Whether the owner may open or close [s] by hand, from «مشاريعي»'s «إجراءات» menu. Once the lifecycle has taken over
/// (an offer accepted, the work confirmed done) closing is meaningless and «reopening» would quietly un-hire or
/// un-finish it; a cancelled project stays closed (0390: D5 refuses the reopen as `request_cancelled`); and nothing
/// opens or closes while an admin still has it.
///
/// The project page has no such button any more (the owner, 17 Nov 2026, first-hand: «remove done found a contractor,
/// because if the user accepted an offer now they found a contractor and close the project»): accepting an offer is
/// what closes a project, and the page's place for it opens the offers («عرض كل العروض على هذا المشروع»).
bool ownerMayToggleOpen(AskedService s) =>
    !(s.isInProgress || s.isCompleted || s.isCancelled || s.status.awaitingReview);

/// The edit's one name (0511): on the project page's top bar, on «مشاريعي»'s card and under a taken-down one.
const String kEditAndResendLabel = 'عدّل وأعد الإرسال';

/// Whether the owner may edit [s]: only a project a moderator REFUSED or TOOK DOWN, and never one that is hired (0511; the owner,
/// 23 Nov 2026, first-hand: «a user can't edit a project unless a moderator took it down»). The edit makes a NEW project and deletes
/// the old one (`request_replace`), so the project page's top bar, «مشاريعي»'s card and the board's own card draw «تعديل» as
/// «عدّل وأعد الإرسال» here and nowhere else: not when it is open, closed by hand, or waiting for its first review (nothing is edited
/// after it is sent), and not once an offer is accepted (E-a, the owner, 19 Nov 2026: in progress, completed, cancelled; D4 answers
/// `edit_hired` first). A refusal's `rejected` covers a first-review refusal and the takedown of an open project; [takenDown] is a
/// report's takedown that still stands (0384), read-only before and replaceable now (M14).
///
/// MOD-CANCEL (MC-APP-PROJECT): a moderator's takedown of an open project now CANCELS it (`closed` with a cancel time), so a taken-down row
/// may be [AskedService.isCancelled] and still replaceable, where no hire stood. Only the SERVER knows that ([AskedService.replaceable]),
/// so it is asked for a cancelled row ALONE: every other row is answered by today's rule, whatever the server sends or leaves out, and a
/// cancelled row's old answer was «no», which is what an absent `replaceable` (a server before MC-S1) reads as.
bool ownerMayEdit(AskedService s) =>
    (s.status == AskedServiceStatus.rejected || s.takenDown) &&
    (s.isCancelled ? s.replaceable : !(s.isInProgress || s.isCompleted));

/// Whether [s], a project hidden from the board, reads as a REPORT's takedown: «أُخفي بعد مراجعة بلاغ» ([kTakenDownLabel]). A project a
/// moderator CANCELLED ([AskedService.cancelledByModerator]) is not one: a review-door cancel has no report, and a report's own cancel says
/// the project is cancelled, as the notice tells why. A server before MC-S1 never sends the mark, so every row it hides reads as before.
bool takenDownByReport(AskedService s) => s.takenDown && !s.cancelledByModerator;

/// The ONE pill a project hidden from its owner's list draws where its status was, for every site that draws it («مشاريعي»'s two cards,
/// the offers page, and the board card a stale list may still hold): [kTakenDownLabel] for a report's takedown ([takenDownByReport]), and
/// the plain [kCancelledProjectLabel] chip a project its customer cancelled draws for one a moderator cancelled. Nothing else says «ملغي»
/// here, so the four sites cannot disagree (MC-39).
Widget takenDownProjectPill(AskedService s, {Key? key}) {
  if (takenDownByReport(s)) return TakenDownPill(key: key);
  // A cancelled project is `closed`: the word, the colour and the lock are a customer's cancelled project's own.
  final Color colour = askedServiceStatusColor(AskedServiceStatus.closed);
  return AppChip(
    key: key,
    label: kCancelledProjectLabel,
    icon: askedServiceStatusIcon(AskedServiceStatus.closed),
    color: colour,
    background: colour.withValues(alpha: 0.10),
  );
}

/// Closes [s] (after «إغلاق المشروع؟») or reopens it, and says how it went in a toast. True when the write
/// landed; false when the owner said «لا» or the write failed. [onWriting] runs once the owner has said «نعم», just
/// before the write: a spinner belongs to the write, not to the question. Closing asks first because it takes the
/// request out of every contractor's feed; nothing is reported as done until [UsersCubit.setAskedServiceOpenFromCubit]
/// confirms the write landed, and a failed write leaves everything where it was and shows the red toast.
Future<bool> toggleProjectOpen(BuildContext context, AskedService s, {VoidCallback? onWriting}) async {
  final bool closing = s.isOpen;
  if (closing) {
    final bool confirmed = await _askToClose(context) ?? false;
    if (!confirmed || !context.mounted) return false;
  } else if (!await requireNafath(context) || !context.mounted) {
    // A reopen publishes the project again: Nafath first (0498). A close is never asked.
    return false;
  }
  final UsersCubit usersCubit = context.read<UsersCubit>();
  onWriting?.call();
  final bool succeeded = await usersCubit.setAskedServiceOpenFromCubit(askedService: s, isOpen: !closing);
  // The sheet or the whole page can be gone by the time the write returns.
  if (!context.mounted) return succeeded;
  if (succeeded) {
    showDoneToast(closing ? 'تم إغلاق الطلب' : 'تم إعادة فتح الطلب', context);
  } else {
    showAlertToast(writeFailureText(usersCubit.lastRequestFailure, otherwise: 'تعذر تحديث حالة الطلب، حاول مرة أخرى'), context);
  }
  return succeeded;
}

/// The question before a close (the owner, 17 Nov 2026, of the options put to them: «إغلاق المشروع» stays in «مشاريعي»'s
/// menu, asked as «إغلاق المشروع؟»; it was «هل تم العثور على مقاول ؟», which accepting an offer now answers).
const String kCloseProjectQuestion = 'إغلاق المشروع؟';

/// What a close does, said under [kCloseProjectQuestion].
const String kCloseProjectExplained = 'سيتم إخفاؤه عن المقاولين وإيقاف العروض الجديدة، ويمكنك إعادة فتحه في أي وقت';

Future<bool?> _askToClose(BuildContext context) {
  return showModalBottomSheet<bool>(
    backgroundColor: Colors.transparent,
    context: context,
    builder: (ctx) => Container(
      clipBehavior: Clip.antiAliasWithSaveLayer,
      decoration: BoxDecoration(
        color: Colors.black54,
        borderRadius: BorderRadius.only(
          topRight: Radius.circular(20.r),
          topLeft: Radius.circular(20.r),
        ),
      ),
      // At least as tall as it always was, and taller, scrolling at the last, for larger text: a fixed 200.h is about
      // 140 points on a small phone, which the two lines and the buttons outgrow there.
      constraints: BoxConstraints(minHeight: 200.h + MediaQuery.paddingOf(ctx).bottom),
      padding: EdgeInsets.only(bottom: MediaQuery.paddingOf(ctx).bottom + 20.h),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            SizedBox(height: 30.h),
            Padding(
              padding: EdgeInsetsDirectional.symmetric(horizontal: 20.w),
              child: Text(
                kCloseProjectQuestion,
                textAlign: TextAlign.center,
                style: MyStyles.textsmall.copyWith(color: Colors.white),
              ),
            ),
            SizedBox(height: 10.h),
            Padding(
              padding: EdgeInsetsDirectional.symmetric(horizontal: 20.w),
              child: Text(
                kCloseProjectExplained,
                textAlign: TextAlign.center,
                style: MyStyles.textsmall.copyWith(fontSize: 12.r, color: Colors.white70),
              ),
            ),
            SizedBox(height: 20.h),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                ElevatedButton(
                  style: ElevatedButton.styleFrom(backgroundColor: MyStyles.c2),
                  onPressed: () => Navigator.of(ctx).pop(true),
                  child: Text('نعم', style: MyStyles.textsmall.copyWith(color: Colors.white)),
                ),
                SizedBox(width: 50.w),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(backgroundColor: MyStyles.c2),
                  onPressed: () => Navigator.of(ctx).pop(false),
                  child: Text('لا', style: MyStyles.textsmall),
                ),
              ],
            ),
          ],
        ),
      ),
    ),
  );
}
