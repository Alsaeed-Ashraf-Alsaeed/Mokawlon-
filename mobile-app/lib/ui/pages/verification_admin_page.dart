// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:typed_data';

import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/verification.dart';
import '../../data/web_services/users_firestore/admin_firestore.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/home/home_dialogs.dart';

/// The moderators' queue of verification requests that stalled on a human.
///
/// The trigger (`onVerificationRequestCreated`) already decides everything it
/// can decide: malformed numbers are rejected, an OCR mismatch is rejected, a
/// confirmed registry lookup is approved. What lands here is precisely the
/// remainder — well-formed submissions no machine could settle — and until
/// this screen existed the only way to settle them was raw documents in the
/// Firebase console, which is why "final approval is a human act" quietly
/// became "final approval never happens".
///
/// A decision here writes the *request* document only; the badge on the
/// contractor's profile stays server-owned, and `onVerificationRequestDecided`
/// carries the verdict across and tells the contractor.
class VerificationAdminPage extends StatefulWidget {
  const VerificationAdminPage({super.key});

  @override
  State<VerificationAdminPage> createState() => _VerificationAdminPageState();
}

class _VerificationAdminPageState extends State<VerificationAdminPage> {
  final AdminFirestore _admin = AdminFirestore();

  List<VerificationRequest> _queue = <VerificationRequest>[];
  bool _loading = true;
  String? _error;
  final Set<String> _busyPhones = <String>{};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final List<VerificationRequest> queue =
          await _admin.fetchVerificationRequests();
      if (!mounted) return;
      setState(() {
        _queue = queue;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'تعذر تحميل طلبات التوثيق — تأكد أنك مسجل بحساب مشرف';
      });
    }
  }

  Future<void> _decide(VerificationRequest request, bool approve) async {
    String note = '';
    if (!approve) {
      // A refusal without a reason strands the contractor: the note is the
      // only thing they are ever told about what to fix.
      final String? entered = await _askForReason();
      if (entered == null || !mounted) return;
      note = entered;
    } else {
      final bool confirmed = await showConfirmDialog(
        context,
        title: 'توثيق الحساب',
        message: 'سيظهر شعار «موثق» على حساب ${request.contractorName} '
            'لكل العملاء. هل راجعت الوثيقة؟',
        confirmText: 'نعم، وثّق الحساب',
      );
      if (!confirmed || !mounted) return;
    }

    setState(() => _busyPhones.add(request.contractorPhone));
    try {
      await _admin.decideVerification(
        request: request,
        approve: approve,
        note: note,
      );
    } catch (_) {
      if (!mounted) return;
      setState(() => _busyPhones.remove(request.contractorPhone));
      showAlertToast('تعذر حفظ القرار، حاول مرة أخرى', context);
      return;
    }

    if (!mounted) return;
    setState(() {
      _busyPhones.remove(request.contractorPhone);
      _queue = <VerificationRequest>[
        for (final VerificationRequest r in _queue)
          if (r.contractorPhone != request.contractorPhone) r,
      ];
    });
    showDoneToast(
      approve ? 'تم توثيق الحساب وإبلاغ صاحبه' : 'تم رفض الطلب وإبلاغ صاحبه',
      context,
    );
  }

  Future<String?> _askForReason() {
    final TextEditingController controller = TextEditingController();
    // Disposed when the dialog closes, whichever way. It used to leak one
    // controller per decision for the life of the process.
    return _showReasonDialog(controller).whenComplete(controller.dispose);
  }

  Future<String?> _showReasonDialog(TextEditingController controller) {
    return showDialog<String>(
      context: context,
      builder: (BuildContext ctx) => Directionality(
        textDirection: TextDirection.rtl,
        child: AlertDialog(
          backgroundColor: Colors.white,
          title: Text('سبب الرفض',
              style: TextStyle(
                  fontSize: 15.r,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.accent)),
          content: TextField(
            controller: controller,
            autofocus: true,
            maxLines: 3,
            maxLength: 300,
            textAlign: TextAlign.right,
            style: TextStyle(fontSize: 13.r),
            decoration: InputDecoration(
              hintText: 'يصل هذا النص لصاحب الطلب — اشرح ما يجب تصحيحه',
              hintStyle: TextStyle(fontSize: 12.r, color: AppTheme.textFaint),
              border: const OutlineInputBorder(),
            ),
          ),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: Text('إلغاء',
                  style: TextStyle(fontSize: 13.r, color: Colors.black54)),
            ),
            ElevatedButton(
              style: ElevatedButton.styleFrom(backgroundColor: Colors.redAccent),
              onPressed: () => Navigator.of(ctx).pop(controller.text.trim()),
              child: Text('رفض الطلب',
                  style: TextStyle(fontSize: 13.r, color: Colors.white)),
            ),
          ],
        ),
      ),
    );
  }

  // -------------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'طلبات التوثيق'),
      body: SafeArea(
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : _error != null
                ? _errorView()
                : RefreshIndicator(
                    color: AppTheme.accent,
                    onRefresh: _load,
                    child: _queue.isEmpty
                        ? ListView(
                            physics: const AlwaysScrollableScrollPhysics(),
                            children: <Widget>[
                              SizedBox(height: 120.h),
                              Icon(Icons.verified_user_outlined,
                                  size: 44.r, color: AppTheme.textFaint),
                              SizedBox(height: 10.h),
                              Text(
                                'لا توجد طلبات توثيق بانتظار المراجعة',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                    fontSize: 13.r,
                                    color: AppTheme.textSecondary),
                              ),
                            ],
                          )
                        : ListView.builder(
                            physics: const AlwaysScrollableScrollPhysics(),
                            padding:
                                EdgeInsets.fromLTRB(12.w, 12.h, 12.w, 24.h),
                            itemCount: _queue.length,
                            itemBuilder: (BuildContext ctx, int index) =>
                                _requestCard(_queue[index]),
                          ),
                  ),
      ),
    );
  }

  Widget _errorView() {
    return Center(
      child: Padding(
        padding: EdgeInsets.all(24.r),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(_error!,
                textAlign: TextAlign.center,
                style:
                    TextStyle(fontSize: 13.r, color: AppTheme.textSecondary)),
            SizedBox(height: 10.h),
            TextButton(onPressed: _load, child: const Text('إعادة المحاولة')),
          ],
        ),
      ),
    );
  }

  Widget _requestCard(VerificationRequest request) {
    final bool busy = _busyPhones.contains(request.contractorPhone);

    return Container(
      margin: EdgeInsets.only(bottom: 10.h),
      padding: EdgeInsets.all(14.r),
      decoration: AppTheme.cardDecoration,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              AppChip(
                label: request.document.label,
                icon: Icons.badge_outlined,
                color: AppTheme.accent,
                background: AppTheme.tint,
              ),
              const Spacer(),
              Flexible(
                child: Text(
                  request.contractorName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.right,
                  style: TextStyle(
                      fontSize: 14.r,
                      fontWeight: FontWeight.bold,
                      color: AppTheme.textPrimary),
                ),
              ),
            ],
          ),
          SizedBox(height: 6.h),
          Text(
            '${request.contractorPhone}\n'
            'رقم الوثيقة: ${request.documentNumber}',
            textAlign: TextAlign.right,
            style: TextStyle(
                fontSize: 12.r, height: 1.6, color: AppTheme.textSecondary),
          ),
          SizedBox(height: 8.h),
          // What the machines already found, so the human starts from the
          // evidence instead of from zero.
          _signalLine(
            request.documentScanned
                ? (request.documentMatches == true
                    ? 'الرقم يطابق الصورة المرفقة'
                    : request.documentMatches == false
                        ? 'الرقم لا يطابق الصورة'
                        : 'تعذرت قراءة الصورة')
                : 'لم تُفحص الصورة',
            good: request.documentMatches == true,
            bad: request.documentMatches == false,
          ),
          if (request.registryOutcome.isNotEmpty &&
              request.registryOutcome != 'notChecked')
            _signalLine(
              request.registryName.isNotEmpty
                  ? 'السجل: ${request.registryName} (${request.registryOutcome})'
                  : 'السجل: ${request.registryOutcome}',
              good: request.registryOutcome == 'confirmed',
              bad: request.registryOutcome == 'notFound' ||
                  request.registryOutcome == 'inactive',
            ),
          if (request.documentPath.isNotEmpty) ...<Widget>[
            SizedBox(height: 10.h),
            _DocumentImage(path: request.documentPath),
          ],
          SizedBox(height: 12.h),
          Row(
            children: <Widget>[
              OutlinedButton.icon(
                onPressed: busy ? null : () => _decide(request, false),
                icon: Icon(Icons.close, size: 15.r, color: Colors.redAccent),
                label: Text('رفض',
                    style: TextStyle(fontSize: 12.r, color: Colors.redAccent)),
                style: OutlinedButton.styleFrom(
                  side: const BorderSide(color: Colors.redAccent),
                ),
              ),
              const Spacer(),
              ElevatedButton.icon(
                style:
                    ElevatedButton.styleFrom(backgroundColor: AppTheme.accent),
                onPressed: busy ? null : () => _decide(request, true),
                icon: busy
                    ? SizedBox(
                        width: 14.r,
                        height: 14.r,
                        child: const CircularProgressIndicator(
                            strokeWidth: 2, color: Colors.white),
                      )
                    : Icon(Icons.verified_outlined,
                        size: 16.r, color: Colors.white),
                label: Text('توثيق الحساب',
                    style: TextStyle(
                        fontSize: 12.r,
                        fontWeight: FontWeight.bold,
                        color: Colors.white)),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _signalLine(String text, {bool good = false, bool bad = false}) {
    final Color colour = good
        ? const Color(0xFF2F8F5B)
        : bad
            ? Colors.redAccent
            : AppTheme.textFaint;
    return Padding(
      padding: EdgeInsets.only(top: 4.h),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.end,
        children: <Widget>[
          Flexible(
            child: Text(
              text,
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 11.5.r, color: colour),
            ),
          ),
          SizedBox(width: 5.w),
          Icon(
            good
                ? Icons.check_circle_outline
                : bad
                    ? Icons.error_outline
                    : Icons.remove_circle_outline,
            size: 14.r,
            color: colour,
          ),
        ],
      ),
    );
  }
}

/// The submitted document, fetched by storage *path* through the moderator's
/// own session.
///
/// `verificationDocs/**` is `allow read: if false` to everyone except the two
/// moderator uids in `storage.rules` — this widget is the reason that branch
/// exists. Bytes rather than a download URL on purpose: a download URL is a
/// bearer token that would outlive the rules, which is exactly what the
/// verification design refuses to mint.
class _DocumentImage extends StatefulWidget {
  const _DocumentImage({required this.path});

  final String path;

  @override
  State<_DocumentImage> createState() => _DocumentImageState();
}

class _DocumentImageState extends State<_DocumentImage> {
  late final Future<Uint8List?> _bytes =
      FirebaseStorage.instance.ref(widget.path).getData(8 * 1024 * 1024);

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<Uint8List?>(
      future: _bytes,
      builder: (BuildContext ctx, AsyncSnapshot<Uint8List?> snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return Container(
            height: 160.h,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: Colors.grey.shade100,
              borderRadius: BorderRadius.circular(12.r),
            ),
            child: const CircularProgressIndicator(strokeWidth: 2),
          );
        }
        final Uint8List? data = snapshot.data;
        if (data == null) {
          return Container(
            height: 60.h,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: Colors.grey.shade100,
              borderRadius: BorderRadius.circular(12.r),
            ),
            child: Text(
              'تعذر تحميل صورة الوثيقة',
              style: TextStyle(fontSize: 12.r, color: AppTheme.textFaint),
            ),
          );
        }
        return ClipRRect(
          borderRadius: BorderRadius.circular(12.r),
          child: Image.memory(
            data,
            height: 220.h,
            width: double.infinity,
            fit: BoxFit.cover,
          ),
        );
      },
    );
  }
}
