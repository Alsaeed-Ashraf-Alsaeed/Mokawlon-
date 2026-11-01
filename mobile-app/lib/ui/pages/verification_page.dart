// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:image_picker/image_picker.dart';

import '../../data/models/verification.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';

/// "توثيق الحساب" — where a contractor submits their documents.
///
/// The form can do one thing: file a claim. It cannot grant a badge, and the
/// copy says so plainly rather than implying an instant result — a screen that
/// looks like it awards verification on submit would teach contractors the
/// badge is automatic, which is exactly the impression the old one gave.
class VerificationPage extends StatefulWidget {
  const VerificationPage({Key? key, this.photoRequired = false}) : super(key: key);

  /// Whether the ask needs the document's photograph — the build's answer,
  /// [UsersCubit.verificationNeedsPhoto], which the page that opens this one
  /// passes: nothing here asks the cubit until the ask is sent.
  final bool photoRequired;

  @override
  State<VerificationPage> createState() => _VerificationPageState();
}

class _VerificationPageState extends State<VerificationPage> {
  final TextEditingController _number = TextEditingController();
  VerificationDocument _document = VerificationDocument.commercialRegistration;

  bool _sending = false;
  String? _error;

  /// The certificate photo, when the contractor attached one. Optional on the
  /// Firebase build and required on the API's — see [_photoSection].
  File? _photo;

  @override
  void dispose() {
    _number.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() {
      _sending = true;
      _error = null;
    });

    final String? problem =
        await context.read<UsersCubit>().submitVerificationFromCubit(
              document: _document,
              documentNumber: _number.text,
              documentPhoto: _photo,
            );

    if (!mounted) return;
    setState(() {
      _sending = false;
      _error = problem;
    });
    if (problem != null) return;

    Navigator.of(context).maybePop();
    showDoneToast('تم إرسال طلب التوثيق', context);
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        appBar: AppTheme.appBar(context, 'توثيق الحساب'),
        body: SafeArea(
          top: false,
          child: ListView(
            padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 24.h),
            children: <Widget>[
              Text(
                'التوثيق يعني أننا تحققنا من وثائق نشاطك. يظهر للعملاء كعلامة '
                'بجوار اسمك، ويزيد فرص اختيارك.',
                textAlign: TextAlign.right,
                style: AppTheme.caption.copyWith(height: 1.7),
              ),
              SizedBox(height: 18.h),
              _label('نوع الوثيقة'),
              SizedBox(height: 8.h),
              Row(
                children: <Widget>[
                  for (final VerificationDocument option
                      in VerificationDocument.values)
                    Expanded(
                      child: Padding(
                        padding: EdgeInsets.only(left: 6.w),
                        child: GestureDetector(
                          onTap: () => setState(() {
                            _document = option;
                            _error = null;
                          }),
                          child: Container(
                            height: 44.h,
                            alignment: Alignment.center,
                            padding: EdgeInsets.symmetric(horizontal: 6.w),
                            decoration: BoxDecoration(
                              color: option == _document
                                  ? AppTheme.accent
                                  : AppTheme.tint,
                              borderRadius: BorderRadius.circular(10.r),
                            ),
                            child: Text(
                              option.label,
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                fontSize: 11.r,
                                fontWeight: FontWeight.bold,
                                color: option == _document
                                    ? Colors.white
                                    : AppTheme.textSecondary,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
              SizedBox(height: 16.h),
              _label('رقم الوثيقة'),
              SizedBox(height: 8.h),
              TextField(
                controller: _number,
                keyboardType: TextInputType.number,
                // The number is digits; accepting Arabic-Indic numerals or
                // punctuation here would only produce a rejection later.
                inputFormatters: <TextInputFormatter>[
                  FilteringTextInputFormatter.digitsOnly,
                ],
                textDirection: TextDirection.ltr,
                textAlign: TextAlign.right,
                maxLength: 20,
                style: AppTheme.body,
                onChanged: (_) {
                  if (_error != null) setState(() => _error = null);
                },
                decoration: InputDecoration(
                  counterText: '',
                  hintText: _document.hint,
                  hintStyle: AppTheme.caption,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(10.r),
                  ),
                ),
              ),
              if (_error != null) ...<Widget>[
                SizedBox(height: 8.h),
                Text(
                  _error!,
                  textAlign: TextAlign.right,
                  style: TextStyle(fontSize: 12.r, color: Colors.red.shade700),
                ),
              ],
              SizedBox(height: 16.h),
              _label('صورة الوثيقة'),
              SizedBox(height: 8.h),
              _photoSection(),
              SizedBox(height: 20.h),
              SizedBox(
                height: 46.h,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.accent,
                    elevation: 0,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12.r),
                    ),
                  ),
                  onPressed: _sending ? null : _submit,
                  child: _sending
                      ? SizedBox(
                          width: 18.r,
                          height: 18.r,
                          child: const CircularProgressIndicator(
                              strokeWidth: 2, color: Colors.white),
                        )
                      : Text('إرسال الطلب',
                          style:
                              TextStyle(fontSize: 14.r, color: Colors.white)),
                ),
              ),
              SizedBox(height: 16.h),
              _honestyNote(),
            ],
          ),
        ),
      ),
    );
  }

  /// Attaching the certificate.
  ///
  /// On the Firebase build, encouraged, not required. The photo lets the scan
  /// corroborate the number the contractor typed — and a mismatch is grounds
  /// for an immediate, certain rejection. It can never approve anyone on its
  /// own, so demanding it would block honest submissions for no gain in what
  /// the badge means. The API's ask takes no request without a document
  /// (P1, 0283), so there it is required, as the site's form requires it
  /// ([VerificationPage.photoRequired]).
  Widget _photoSection() {
    final bool required = widget.photoRequired;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        if (_photo != null)
          ClipRRect(
            borderRadius: BorderRadius.circular(10.r),
            child: Image.file(
              _photo!,
              height: 160.h,
              width: double.infinity,
              fit: BoxFit.cover,
            ),
          ),
        if (_photo != null) SizedBox(height: 8.h),
        SizedBox(
          height: 42.h,
          child: OutlinedButton.icon(
            style: OutlinedButton.styleFrom(
              side: BorderSide(color: AppTheme.accent),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(10.r),
              ),
            ),
            onPressed: _sending ? null : _pickPhoto,
            icon: Icon(Icons.photo_camera_outlined,
                size: 17.r, color: AppTheme.accent),
            label: Text(
              _photo != null
                  ? 'تغيير الصورة'
                  : required
                      ? 'إرفاق صورة الوثيقة'
                      : 'إرفاق صورة الوثيقة (مستحسن)',
              style: TextStyle(fontSize: 13.r, color: AppTheme.accent),
            ),
          ),
        ),
        SizedBox(height: 6.h),
        Text(
          'الصورة لا تظهر لأي مستخدم آخر، وتُستخدم للتحقق من مطابقة الرقم فقط.',
          textAlign: TextAlign.right,
          style: AppTheme.caption.copyWith(fontSize: 10.r),
        ),
      ],
    );
  }

  Future<void> _pickPhoto() async {
    try {
      final XFile? picked = await ImagePicker().pickImage(
        source: ImageSource.gallery,
        // Bounded at the source: a certificate stays legible far below a modern
        // phone's full resolution, and the upload is compressed again anyway.
        maxWidth: 2000,
      );
      if (picked == null || !mounted) return;
      setState(() {
        _photo = File(picked.path);
        _error = null;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'تعذر اختيار الصورة');
    }
  }

  Widget _label(String text) => Text(
        text,
        textAlign: TextAlign.right,
        style: AppTheme.body.copyWith(fontWeight: FontWeight.bold),
      );

  /// Says what happens next, and what does not.
  ///
  /// Submitting is not being verified. Leaving that ambiguous is how the old
  /// badge came to mean nothing: contractors assumed filling a field was the
  /// whole process, and so did the app.
  Widget _honestyNote() {
    return Container(
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Icon(Icons.info_outline, size: 16.r, color: AppTheme.accent),
          SizedBox(width: 8.w),
          Expanded(
            child: Text(
              'إرسال الطلب لا يعني التوثيق. تتم مراجعة الوثائق أولًا، '
              'وسيصلك إشعار بالنتيجة. بياناتك لا تظهر لأي مستخدم آخر.',
              textAlign: TextAlign.right,
              style: AppTheme.caption.copyWith(height: 1.6),
            ),
          ),
        ],
      ),
    );
  }
}
