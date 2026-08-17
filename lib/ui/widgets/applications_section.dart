import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/asked_service_model.dart';
import '../../data/models/company_model.dart';
import '../../data/models/service_application_model.dart';
import '../../data/web_services/users_firestore/chat_firestore.dart';
import '../../logic/chat_cubit/chat_cubit.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../main.dart';
import '../../styles/my_style.dart';
import '../pages/chat_room_page.dart';
import '../pages/each_worker_page.dart';
import 'home/remote_image.dart';
import 'project_plan/plan_entry_card.dart';

/// The apply / review / approve loop on a service request.
///
/// Contractor side: one application per request, with a message.
/// Customer side: the list of applicants, each linking to their profile, and an
/// approve action that opens a chat between the two.
///
/// The customer's phone is deliberately never surfaced here — contact happens
/// through the chat that approval creates, so posting a request does not mean
/// being cold-called by everyone who sees it.
class ApplicationsSection extends StatefulWidget {
  const ApplicationsSection({Key? key, required this.askedService})
      : super(key: key);

  final AskedService askedService;

  @override
  State<ApplicationsSection> createState() => _ApplicationsSectionState();
}

class _ApplicationsSectionState extends State<ApplicationsSection> {
  late final UsersCubit _usersCubit;

  /// Owned by this State, not by the sheet. Disposing it as soon as
  /// `showModalBottomSheet` returned killed it while the sheet was still
  /// animating out, and the TextField still depending on it asserted
  /// `_dependents.isEmpty`.
  final TextEditingController _messageController = TextEditingController();

  List<ServiceApplication> _applications = <ServiceApplication>[];
  ServiceApplication? _mine;
  bool _loading = true;
  String? _error;

  bool get _isOwner =>
      !isGuestUser && widget.askedService.customerPhone == userPhone;

  bool get _isContractor {
    final me = _usersCubit.currentUserModel;
    return !isGuestUser && me != null && !me.wasCustomer;
  }

  /// The application the customer has approved, or `null` while nobody is
  /// hired yet.
  ///
  /// Read off the list this widget has already fetched — deciding whether to
  /// offer the payment schedule costs no extra Firestore reads.
  ServiceApplication? get _approvedApplication {
    for (final ServiceApplication application in _applications) {
      if (application.isApproved) return application;
    }
    return null;
  }

  @override
  void initState() {
    super.initState();
    _usersCubit = BlocProvider.of<UsersCubit>(context);
    _load();
  }

  Future<void> _load() async {
    if (isGuestUser) {
      setState(() => _loading = false);
      return;
    }
    try {
      if (_isOwner) {
        final list =
            await _usersCubit.loadAskedServiceApplications(widget.askedService);
        if (!mounted) return;
        setState(() {
          _applications = list;
          _loading = false;
          _error = null;
        });
      } else if (_isContractor) {
        final mine = await _usersCubit.loadMyApplication(widget.askedService);
        if (!mounted) return;
        setState(() {
          _mine = mine;
          _loading = false;
          _error = null;
        });
      } else {
        setState(() => _loading = false);
      }
    } catch (_) {
      if (!mounted) return;
      // Surfaced, never silent — a failed load must not look like "no one applied".
      setState(() {
        _loading = false;
        _error = 'تعذر تحميل الطلبات، حاول مرة أخرى';
      });
    }
  }

  // ---------------------------------------------------------------- contractor

  @override
  void dispose() {
    _messageController.dispose();
    super.dispose();
  }

  Future<void> _openApplySheet() async {
    _messageController.text = _mine?.message ?? '';
    bool sending = false;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetContext) => StatefulBuilder(
        builder: (sheetContext, setSheetState) => Padding(
          padding: EdgeInsets.only(
              bottom: MediaQuery.of(sheetContext).viewInsets.bottom),
          child: Container(
            padding: EdgeInsets.all(16.r),
            decoration: BoxDecoration(
              color: MyStyles.c1,
              borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  _mine == null ? 'تقديم على المشروع' : 'تعديل عرضك',
                  textAlign: TextAlign.center,
                  style: MyStyles.textsmall
                      .copyWith(color: MyStyles.c2, fontWeight: FontWeight.bold),
                ),
                SizedBox(height: 12.h),
                TextField(
                  controller: _messageController,
                  maxLines: 4,
                  maxLength: 500,
                  decoration: InputDecoration(
                    hintText: 'اكتب رسالة للعميل: خبرتك، وكيف ستنفذ المشروع',
                    filled: true,
                    fillColor: Colors.white,
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10.r),
                      borderSide: BorderSide.none,
                    ),
                  ),
                ),
                SizedBox(height: 4.h),
                SizedBox(
                  height: 46.h,
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: MyStyles.c2,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12.r),
                      ),
                    ),
                    onPressed: sending
                        ? null
                        : () async {
                            final text = _messageController.text.trim();
                            if (text.length < 10) {
                              ScaffoldMessenger.of(sheetContext).showSnackBar(
                                const SnackBar(
                                    content: Text('اكتب رسالة أوضح للعميل')),
                              );
                              return;
                            }
                            setSheetState(() => sending = true);
                            try {
                              await _usersCubit.applyToAskedServiceFromCubit(
                                askedService: widget.askedService,
                                message: text,
                              );
                              if (!sheetContext.mounted) return;
                              Navigator.of(sheetContext).pop();
                            } catch (_) {
                              setSheetState(() => sending = false);
                              if (!sheetContext.mounted) return;
                              ScaffoldMessenger.of(sheetContext).showSnackBar(
                                const SnackBar(
                                    content: Text('تعذر إرسال طلبك، حاول مرة أخرى')),
                              );
                            }
                          },
                    child: sending
                        ? SizedBox(
                            height: 18.r,
                            width: 18.r,
                            child: const CircularProgressIndicator(
                                strokeWidth: 2, color: Colors.white),
                          )
                        : Text('إرسال', style: MyStyles.textsmall),
                  ),
                ),
                SizedBox(height: 8.h),
              ],
            ),
          ),
        ),
      ),
    );

    if (!mounted) return;
    // Success feedback only after the sheet closed on a completed write.
    await _load();
    if (!mounted) return;
    if (_mine != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تم إرسال طلبك للعميل')),
      );
    }
  }

  // ------------------------------------------------------------------ customer

  Future<void> _approve(ServiceApplication application) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('قبول المقاول', style: MyStyles.textsmall
            .copyWith(color: MyStyles.c2, fontWeight: FontWeight.bold)),
        content: Text(
          'سيتم فتح محادثة بينك وبين ${application.contractorName} للتواصل. هل تريد المتابعة؟',
          style: MyStyles.textsmall.copyWith(color: Colors.black87),
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('إلغاء')),
          TextButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              child: const Text('قبول')),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    final navigator = Navigator.of(context);
    final chatCubit = BlocProvider.of<ChatCubit>(context);
    final me = _usersCubit.currentUserModel;

    try {
      await _usersCubit.setApplicationStatusFromCubit(
        askedService: widget.askedService,
        application: application,
        status: ServiceApplicationStatus.approved,
      );

      // Approval is what unlocks contact. Deterministic id, so calling this
      // twice cannot create a duplicate thread.
      final chatId = await ChatFirestore().openThread(
        myPhone: userPhone ?? '',
        myName: me?.name ?? 'عميل',
        otherPhone: application.contractorPhone,
        otherName: application.contractorName,
      );

      if (!mounted) return;
      setState(() {});
      await navigator.push(
        MaterialPageRoute<void>(
          builder: (_) => BlocProvider<ChatCubit>.value(
            value: chatCubit,
            child: ChatRoomPage(
              chatId: chatId,
              myPhone: userPhone ?? '',
              otherPhone: application.contractorPhone,
              otherName: application.contractorName,
            ),
          ),
        ),
      );
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تعذر قبول الطلب، حاول مرة أخرى')),
      );
    }
  }

  Future<void> _openContractorProfile(ServiceApplication application) async {
    final UserModel worker = await _usersCubit
        .getEachWorkerDataFromCubit(application.contractorPhone);
    if (!mounted) return;
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<UsersCubit>.value(
          value: _usersCubit,
          child: EachWorkerPage(worker: worker),
        ),
      ),
    );
  }

  // --------------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return Padding(
        padding: EdgeInsets.all(16.r),
        child: Center(
            child: CircularProgressIndicator(color: MyStyles.c2)),
      );
    }

    if (_error != null) {
      return Padding(
        padding: EdgeInsets.all(16.r),
        child: Column(
          children: [
            Text(_error!,
                style: MyStyles.textsmall.copyWith(color: Colors.red[700])),
            TextButton(
              onPressed: () {
                setState(() => _loading = true);
                _load();
              },
              child: Text('إعادة المحاولة',
                  style: MyStyles.textsmall.copyWith(color: MyStyles.c2)),
            ),
          ],
        ),
      );
    }

    if (_isOwner) return _ownerView();
    if (_isContractor) return _contractorView();
    return const SizedBox.shrink();
  }

  Widget _contractorView() {
    final applied = _mine != null;
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 12.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (applied)
            Container(
              padding: EdgeInsets.all(12.r),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(12.r),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(
                        _mine!.isApproved
                            ? Icons.check_circle
                            : Icons.hourglass_top,
                        size: 16.r,
                        color: _mine!.isApproved ? MyStyles.c2 : Colors.orange,
                      ),
                      SizedBox(width: 6.w),
                      Text(
                        _mine!.isApproved
                            ? 'تم قبول طلبك'
                            : _mine!.isRejected
                                ? 'لم يتم قبول طلبك'
                                : 'طلبك قيد المراجعة',
                        style: MyStyles.textsmall
                            .copyWith(color: Colors.black87),
                      ),
                    ],
                  ),
                  SizedBox(height: 6.h),
                  Text(_mine!.message,
                      style: MyStyles.textsmall
                          .copyWith(color: Colors.black54, fontSize: 11.r)),
                ],
              ),
            ),
          SizedBox(height: 8.h),
          SizedBox(
            height: 46.h,
            child: ElevatedButton.icon(
              style: ElevatedButton.styleFrom(
                backgroundColor: MyStyles.c2,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12.r),
                ),
              ),
              onPressed: _openApplySheet,
              icon: Icon(applied ? Icons.edit : Icons.send, size: 16.r),
              label: Text(applied ? 'تعديل عرضك' : 'تقديم على المشروع',
                  style: MyStyles.textsmall),
            ),
          ),
          // Only once hired: before approval there is no agreement to track.
          if (_mine != null && _mine!.isApproved)
            PlanEntryCard(
              askedService: widget.askedService,
              contractorPhone: _mine!.contractorPhone,
              contractorName: _mine!.contractorName,
            ),
        ],
      ),
    );
  }

  Widget _ownerView() {
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 12.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(width: 3.w, height: 16.h, color: MyStyles.c2),
              SizedBox(width: 8.w),
              Text('طلبات التقديم (${_applications.length})',
                  style: MyStyles.textsmall.copyWith(
                      color: MyStyles.c2, fontWeight: FontWeight.bold)),
            ],
          ),
          SizedBox(height: 10.h),
          if (_applications.isEmpty)
            Padding(
              padding: EdgeInsets.symmetric(vertical: 20.h),
              child: Text('لا توجد طلبات تقديم بعد',
                  textAlign: TextAlign.center,
                  style: MyStyles.textsmall.copyWith(color: Colors.black54)),
            )
          else
            ..._applications.map(_applicationTile),
          // Appears the moment somebody is hired — the point at which there are
          // two parties with something to agree on.
          if (_approvedApplication != null)
            PlanEntryCard(
              askedService: widget.askedService,
              contractorPhone: _approvedApplication!.contractorPhone,
              contractorName: _approvedApplication!.contractorName,
            ),
        ],
      ),
    );
  }

  Widget _applicationTile(ServiceApplication application) {
    return Container(
      margin: EdgeInsets.only(bottom: 10.h),
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(
          color: application.isApproved ? MyStyles.c2 : Colors.black12,
          width: application.isApproved ? 1.4 : 1,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              RemoteAvatar(
                url: application.contractorImageUrl,
                radius: 20.r,
                backgroundColor: MyStyles.c1,
                fallbackAsset: 'assets/images/owner1.png',
              ),
              SizedBox(width: 10.w),
              Expanded(
                child: Text(application.contractorName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: MyStyles.textsmall.copyWith(
                        color: Colors.black87, fontWeight: FontWeight.bold)),
              ),
              if (application.isApproved)
                Container(
                  padding:
                      EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
                  decoration: BoxDecoration(
                    color: MyStyles.c1,
                    borderRadius: BorderRadius.circular(10.r),
                  ),
                  child: Text('مقبول',
                      style: TextStyle(fontSize: 10.r, color: MyStyles.c2)),
                ),
            ],
          ),
          SizedBox(height: 8.h),
          Text(application.message,
              style: MyStyles.textsmall
                  .copyWith(color: Colors.black87, fontSize: 12.r)),
          SizedBox(height: 8.h),
          Row(
            children: [
              Expanded(
                child: OutlinedButton(
                  onPressed: () => _openContractorProfile(application),
                  child: Text('عرض الملف',
                      style: MyStyles.textsmall
                          .copyWith(color: MyStyles.c2, fontSize: 12.r)),
                ),
              ),
              SizedBox(width: 8.w),
              Expanded(
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(backgroundColor: MyStyles.c2),
                  onPressed: () => _approve(application),
                  child: Text(
                      application.isApproved ? 'فتح المحادثة' : 'قبول',
                      style: MyStyles.textsmall.copyWith(fontSize: 12.r)),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
