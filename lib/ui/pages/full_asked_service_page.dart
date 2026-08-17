import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';

import '../../shared.dart';
import '../../styles/my_style.dart';
import '../widgets/applications_section.dart';
import '../widgets/asked_service_status.dart';
import '../../data/models/content_report_model.dart';
import '../widgets/custom_textformfield.dart';
import '../widgets/moderation/moderation_menu.dart';

/// One published service request.
///
/// Rebuilt: the previous version was a single fixed `520.h` textured panel that
/// stayed the same height whether the description was two lines or twenty, so
/// almost every request rendered as a mostly empty green box. The page now
/// grows with its content and separates the poster, the description, and the
/// application flow into their own blocks.
///
/// The customer's phone number is no longer surfaced here. Contact happens
/// through the chat that approval opens, so publishing a request no longer
/// means being called by everyone who scrolls past it.
class FullAskedServcePoge extends StatefulWidget {
  FullAskedServcePoge({Key? key, required this.askedService}) : super(key: key);

  AskedService askedService;

  @override
  State<FullAskedServcePoge> createState() => _FullAskedServcePogeState();
}

class _FullAskedServcePogeState extends State<FullAskedServcePoge> {
  late UsersCubit usersCubit;
  TextEditingController editServiveController = TextEditingController();

  @override
  void initState() {
    usersCubit = BlocProvider.of<UsersCubit>(context);
    super.initState();
    // Counted once per user per request, and never for the owner or a guest.
    usersCubit.registerAskedServiceView(widget.askedService).then((_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    editServiveController.dispose();
    super.dispose();
  }

  /// `currentUserModel` is null for guests and while the user doc is still
  /// loading; the old force-unwrap crashed the page instead of just hiding the
  /// owner-only controls.
  bool get _isOwner =>
      !isGuestUser &&
      usersCubit.currentUserModel != null &&
      widget.askedService.customerPhone == usersCubit.currentUserModel!.phone;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        backgroundColor: MyStyles.c2,
        elevation: 0,
        surfaceTintColor: MyStyles.c2,
        iconTheme: const IconThemeData(color: Colors.white),
        title: Text(
          'تفاصيل المشروع',
          style: TextStyle(
            fontSize: 17.r,
            color: Colors.white,
            fontWeight: FontWeight.bold,
          ),
        ),
        centerTitle: true,
        actions: [
          if (_isOwner)
            IconButton(
              tooltip: 'تعديل',
              onPressed: _openEditSheet,
              icon: Icon(Icons.edit, size: 20.r, color: Colors.white),
            ),
          if (_isOwner)
            IconButton(
              tooltip: 'حذف',
              onPressed: _confirmDelete,
              icon: Icon(Icons.delete_outline, size: 22.r, color: Colors.white),
            ),
          // Hides itself on your own request, so it never sits beside the
          // owner's edit/delete pair.
          ModerationMenu(
            authorPhone: widget.askedService.customerPhone,
            authorName: widget.askedService.customerName,
            kind: ReportedContentKind.askedService,
            contentId: widget.askedService.date,
            contentSummary: widget.askedService.serviceDetails,
            onBlocked: () => Navigator.of(context).maybePop(),
          ),
        ],
      ),
      body: SingleChildScrollView(
        padding: EdgeInsets.only(bottom: 28.h),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _posterCard(),
            // Marking a request closed is how the customer stops new
            // applications once they have chosen someone.
            if (_isOwner)
              Padding(
                padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
                child: AskedServiceStatusToggle(
                    askedService: widget.askedService),
              ),
            _descriptionCard(),
            ApplicationsSection(askedService: widget.askedService),
          ],
        ),
      ),
    );
  }

  Widget _posterCard() {
    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: MyStyles.c2,
        borderRadius: BorderRadius.circular(16.r),
      ),
      child: Row(
        children: [
          RemoteAvatar(
            url: widget.askedService.customerImageUrl,
            radius: 26.r,
            backgroundColor: Colors.black26,
            fallbackAsset: 'assets/images/owner1.png',
          ),
          SizedBox(width: 12.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                AskedServiceStatusBadge(isOpen: widget.askedService.isOpen),
                SizedBox(height: 6.h),
                Text(
                  widget.askedService.customerName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 15.r,
                    color: Colors.white,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                SizedBox(height: 3.h),
                Row(
                  children: [
                    Icon(Icons.place_outlined, size: 13.r, color: Colors.white60),
                    SizedBox(width: 3.w),
                    Text(
                      widget.askedService.location,
                      style:
                          TextStyle(fontSize: 12.r, color: Colors.white70),
                    ),
                    SizedBox(width: 10.w),
                    Icon(Icons.schedule, size: 13.r, color: Colors.white60),
                    SizedBox(width: 3.w),
                    Text(
                      widget.askedService.date.length >= 16
                          ? widget.askedService.date.substring(0, 16)
                          : widget.askedService.date,
                      style:
                          TextStyle(fontSize: 12.r, color: Colors.white70),
                    ),
                    // Legacy requests predate the counter and read as 0; showing
                    // "0 views" on them would misreport rather than inform.
                    if (widget.askedService.views > 0) ...[
                      SizedBox(width: 10.w),
                      Icon(Icons.visibility_outlined,
                          size: 13.r, color: Colors.white60),
                      SizedBox(width: 3.w),
                      Text(
                        '${widget.askedService.views}',
                        style:
                            TextStyle(fontSize: 12.r, color: Colors.white70),
                      ),
                    ],
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _descriptionCard() {
    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.end,
            children: [
              Text(
                'تفاصيل المشروع',
                style: TextStyle(
                  fontSize: 14.r,
                  color: MyStyles.c2,
                  fontWeight: FontWeight.bold,
                ),
              ),
              SizedBox(width: 6.w),
              Icon(Icons.description_outlined, size: 16.r, color: MyStyles.c2),
            ],
          ),
          SizedBox(height: 10.h),
          Text(
            widget.askedService.serviceDetails,
            textDirection: TextDirection.rtl,
            textAlign: TextAlign.right,
            style: TextStyle(
              fontSize: 14.r,
              color: Colors.black87,
              height: 1.6,
            ),
          ),
        ],
      ),
    );
  }

  // ------------------------------------------------------------------- owner

  void _openEditSheet() {
    editServiveController.text = widget.askedService.serviceDetails;
    showAlertDialog(
      context: context,
      content: Column(
        children: [
          CustomField(
            height: 200.h,
            minLines: 5,
            maxLines: 9,
            controller: editServiveController,
            hint: '',
            onTap: () {
              adjustCursor(editServiveController, setState);
            },
          ),
          SizedBox(height: 20.h),
          SizedBox(
            width: 170.w,
            height: 34.h,
            child: ElevatedButton(
              style: ElevatedButton.styleFrom(backgroundColor: Colors.white),
              onPressed: () async {
                final bool ok = await usersCubit.editAskedSeriveDetails(
                    widget.askedService.date, editServiveController.text);
                if (!mounted) return;
                Navigator.of(context).pop();
                if (ok) {
                  setState(() {
                    widget.askedService.serviceDetails =
                        editServiveController.text;
                  });
                  showDoneToast('تم تعديل الطلب', context);
                } else {
                  showAlertToast('تعذر تعديل الطلب، حاول مرة أخرى', context);
                }
              },
              child: Text(
                'نشر',
                style: MyStyles.textsmall.copyWith(color: Colors.black),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _confirmDelete() async {
    final bool? confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(
          'حذف المشروع',
          style: TextStyle(
            fontSize: 16.r,
            color: MyStyles.c2,
            fontWeight: FontWeight.bold,
          ),
        ),
        content: Text(
          'هل تريد حذف هذا المشروع؟ لا يمكن التراجع عن ذلك.',
          style: TextStyle(fontSize: 14.r, color: Colors.black87),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('إلغاء'),
          ),
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text('حذف', style: TextStyle(color: Colors.red.shade700)),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    // The cubit removes the row locally, so the paginate call that used to
    // follow this was 15 wasted reads.
    final bool ok = await usersCubit.deleteAskedService(widget.askedService);
    if (!mounted) return;
    if (ok) {
      Navigator.of(context).pop();
    } else {
      showAlertToast('تعذر حذف الطلب، حاول مرة أخرى', context);
    }
  }
}
