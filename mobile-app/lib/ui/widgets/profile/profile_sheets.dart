// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/photo_uploads.dart' show PickedPhoto;
import 'package:real_state/data/api/portfolio_api.dart' show kMaxPortfolioPhotos;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/verification.dart';
import 'package:real_state/logic/moderation/content_filter.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:real_state/ui/widgets/custom_textformfield.dart';
import 'package:real_state/ui/widgets/auth/auth_widgets.dart' show LatinDigitsFormatter;
import 'package:real_state/ui/widgets/home/profile_section.dart';
import 'package:real_state/ui/widgets/profile/profile_shell.dart';
import 'package:real_state/ui/widgets/request/site_photos.dart';

// Every substantial editing flow of "حسابي", each in its own bottom sheet so
// the profile itself stays a profile instead of a stack of accordions.
//
// Shared contract of the sheets below:
//  * controllers are disposed,
//  * the write is awaited before anything is called a success,
//  * a failure keeps the sheet open and shows [ProfileErrorBanner],
//  * every `setState` / `context` use after an `await` is `mounted`-guarded.

const String _genericFailure = 'تعذر إتمام العملية, برجاء المحاولة مرة أخرى';

/// A profile edit's failure: the server's refusal in the app's sentence for its
/// code (B2 names the field it refused), anything else in [_genericFailure].
String _failureText(Object e) => e is ApiException ? apiMessage(e) : _genericFailure;

/// Length caps for everything these sheets write.
///
/// None of these existed. Each field went to Firestore at whatever length was
/// pasted into it, which was a problem in three separate ways: a document over
/// 1 MiB was refused by Firestore with an error the sheet reported as a generic
/// failure; a 40 000-character name is rendered by every card that lists the
/// user; and the values are echoed to other people's screens, so an unbounded
/// field is the app's cheapest way to disrupt every listing at once.
///
/// The numbers are generous — they exist to bound the damage, not to police
/// what people write.
class _Limits {
  const _Limits._();

  static const int name = 60;
  static const int aboutMe = 600;
  static const int goodName = 100;
  static const int price = 9;
  static const int projectComment = 600;

  /// Words, counted the way a reader would.
  ///
  /// The about-me check used `split(' ')`, which treats a newline as part of a
  /// word — so 200 lines separated only by line breaks counted as one word and
  /// sailed past the limit.
  static int wordCount(String text) => text
      .trim()
      .split(RegExp(r'\s+'))
      .where((String word) => word.isNotEmpty)
      .length;
}

/// A price or hourly rate the app can actually use.
///
/// Both fields were validated as "not empty" only, while asking for
/// [TextInputType.phone] — a keyboard that offers `+ * # ,` and, on most
/// Android keyboards, letters as well. Anything typed was stored as a string
/// and later handed to `double.tryParse`, so "غالي" was saved happily and then
/// displayed as "السعر عند الطلب" — the seller sets a price and the listing
/// shows none, with nothing anywhere telling them why.
String? _priceError(String raw) {
  final String text = raw.trim();
  if (text.isEmpty) return 'الحقل مطلوب';
  final double? value = double.tryParse(text);
  if (value == null) return 'أدخل رقماً صحيحاً';
  if (value <= 0) return 'يجب أن يكون الرقم أكبر من صفر';
  return null;
}

/// Digits and a single decimal point, applied as the user types. Arabic-Indic and Persian digits become 0-9 and the Arabic decimal mark «٫» becomes «.»
/// FIRST: the filter behind is ASCII-only and would delete them.
final List<TextInputFormatter> _priceFormatters = <TextInputFormatter>[
  const LatinDigitsFormatter(decimal: true),
  FilteringTextInputFormatter.allow(RegExp(r'[0-9.]')),
];

Future<bool> showEditNameSheet(
  BuildContext context, {
  required UsersCubit cubit,
  required String phone,
  required String currentName,
}) {
  return openProfileSheet(
    context,
    (_) => _EditNameSheet(
      cubit: cubit,
      phone: phone,
      currentName: currentName,
    ),
  );
}

Future<bool> showAboutMeSheet(
  BuildContext context, {
  required UsersCubit cubit,
  required String currentAboutMe,
}) {
  return openProfileSheet(
    context,
    (_) => _AboutMeSheet(cubit: cubit, currentAboutMe: currentAboutMe),
  );
}

Future<bool> showHourlyRateSheet(
  BuildContext context, {
  required UsersCubit cubit,
  required String currentRate,
}) {
  return openProfileSheet(
    context,
    (_) => _HourlyRateSheet(cubit: cubit, currentRate: currentRate),
  );
}

/// Opens the "publish a request" flow.
///
/// **No longer a sheet**, despite the name. It pushes [RequestFormPage], the
/// six-step form generated from `data/projects/project_schema.dart` — the sheet
/// it replaced asked a paragraph, two budget numbers and a switch, which is not
/// something a contractor can price. The name and the signature are kept
/// deliberately so the call sites — the profile tile, the home tab's
/// empty state and the two ideabook screens — keep working untouched.
///
/// [initialDetails] and the budget bounds are a starting text and range for a
/// caller that already knows them (the building-cost estimator that used to
/// hand one over was removed on 10 Nov 2026).
Future<bool> showAskServiceSheet(
  BuildContext context, {
  required UsersCubit cubit,
  required UserModel user,
  AskedService? existing,
  String? initialDetails,
  num initialBudgetMin = 0,
  num initialBudgetMax = 0,
  List<String> initialServices = const <String>[],
  List<String> initialInspiration = const <String>[],
  String? inspirationSource,
}) async {
  final bool? published = await Navigator.of(context).push<bool>(
    MaterialPageRoute<bool>(
      builder: (_) => RequestFormPage(
        cubit: cubit,
        user: user,
        existing: existing,
        initialDetails: initialDetails,
        initialBudgetMin: initialBudgetMin,
        initialBudgetMax: initialBudgetMax,
        initialServices: initialServices,
        initialInspiration: initialInspiration,
        inspirationSource: inspirationSource,
      ),
    ),
  );
  // A dismissed form is not a published request. `openProfileSheet` returned
  // `false` on dismissal and every caller reads the result that way.
  return published ?? false;
}

Future<bool> showAddProjectSheet(
  BuildContext context, {
  required UsersCubit cubit,
}) {
  return openProfileSheet(context, (_) => _AddProjectSheet(cubit: cubit));
}

// --------------------------------------------------------------------- name

/// What a verified contractor is told before renaming.
const String kRenameUnverifies =
    'حسابك موثق، وتغيير الاسم يلغي التوثيق. تحتاج بعده إلى طلب توثيق جديد بالاسم الجديد.';

class _EditNameSheet extends StatefulWidget {
  const _EditNameSheet({
    required this.cubit,
    required this.phone,
    required this.currentName,
  });

  final UsersCubit cubit;
  final String phone;
  final String currentName;

  @override
  State<_EditNameSheet> createState() => _EditNameSheetState();
}

class _EditNameSheetState extends State<_EditNameSheet> {
  late final TextEditingController nameController =
      TextEditingController(text: widget.currentName);
  bool busy = false;
  String? error;

  @override
  void dispose() {
    nameController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final String name = nameController.text.trim();
    if (name.length < 3) {
      setState(() => error = 'يجب ان لا يقل الأسم عن 3 أحرف');
      return;
    }

    // A display name is the most visible UGC in the app — it rides along on
    // every listing, offer and chat — so it is filtered like any other post.
    final String? blocked = ContentFilter.rejectionReason(name);
    if (blocked != null) {
      setState(() => error = blocked);
      return;
    }

    setState(() {
      busy = true;
      error = null;
    });
    try {
      await widget.cubit.updateNameFromCubit(
        context: context,
        name: name,
        phone: widget.phone,
      );
    } catch (e) {
      if (!mounted) return;
      setState(() {
        busy = false;
        error = _failureText(e);
      });
      return;
    }
    if (!mounted) return;
    Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    return ProfileSheet(
      title: 'تعديل الأسم',
      icon: Icons.drive_file_rename_outline,
      children: [
        if (error != null) ProfileErrorBanner(message: error!),
        CustomField(
          width: double.infinity,
          height: 46.h,
          controller: nameController,
          maxLength: _Limits.name,
          hint: 'الأسم الجديد هنا',
          onTap: () => adjustCursor(nameController, setState),
        ),
        // Said before the save, not discovered after it: the badge is given for
        // a name and a registration number checked together, so a rename takes
        // it away (0110, Decision Y) and nothing sends it back to review (rev22,
        // API-ONLY W-2).
        if (widget.cubit.currentUserModel?.verificationStatus == VerificationStatus.verified) ...<Widget>[
          SizedBox(height: 8.h),
          Text(
            kRenameUnverifies,
            textAlign: TextAlign.right,
            style: AppTheme.caption.copyWith(height: 1.6),
          ),
        ],
        SizedBox(height: 14.h),
        ProfileActionButton(
          text: 'حفظ',
          icon: Icons.check,
          busy: busy,
          onTap: _save,
        ),
      ],
    );
  }
}

// ----------------------------------------------------------------- about me

class _AboutMeSheet extends StatefulWidget {
  const _AboutMeSheet({required this.cubit, required this.currentAboutMe});

  final UsersCubit cubit;
  final String currentAboutMe;

  @override
  State<_AboutMeSheet> createState() => _AboutMeSheetState();
}

class _AboutMeSheetState extends State<_AboutMeSheet> {
  late final TextEditingController aboutMeController =
      TextEditingController(text: widget.currentAboutMe);
  bool busy = false;
  String? error;

  @override
  void dispose() {
    aboutMeController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final String aboutMe = aboutMeController.text.trim();
    if (aboutMe.isEmpty) {
      setState(() => error = 'برجاء ملئ الحقل الخاص بالنبذه الشخصيه');
      return;
    }
    if (_Limits.wordCount(aboutMe) > 40) {
      setState(() => error = 'يجب أن لا يتعدي عدد الكلمات 40 كلمه');
      return;
    }

    final String? blocked = ContentFilter.rejectionReason(aboutMe);
    if (blocked != null) {
      setState(() => error = blocked);
      return;
    }

    setState(() {
      busy = true;
      error = null;
    });
    try {
      await widget.cubit.updateUserAboutMe(aboutMe, context);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        busy = false;
        error = _failureText(e);
      });
      return;
    }
    if (!mounted) return;
    Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    return ProfileSheet(
      title: 'نبذة عن نفسك',
      // The limit enforced above is 40; the subtitle said 30, so a user who
      // trusted it and wrote 35 words was rejected for no reason they could see.
      subtitle: 'حتى 40 كلمة...',
      icon: Icons.my_library_books,
      children: [
        if (error != null) ProfileErrorBanner(message: error!),
        CustomField(
          width: double.infinity,
          height: 120.h,
          maxLines: 6,
          maxLength: _Limits.aboutMe,
          controller: aboutMeController,
          hint: 'حتى 40 كلمة...',
          onTap: () => adjustCursor(aboutMeController, setState),
        ),
        SizedBox(height: 14.h),
        ProfileActionButton(
          text: 'حفظ النبذه',
          icon: Icons.check,
          busy: busy,
          onTap: _save,
        ),
      ],
    );
  }
}

// --------------------------------------------------------------- hour rate

class _HourlyRateSheet extends StatefulWidget {
  const _HourlyRateSheet({required this.cubit, required this.currentRate});

  final UsersCubit cubit;
  final String currentRate;

  @override
  State<_HourlyRateSheet> createState() => _HourlyRateSheetState();
}

class _HourlyRateSheetState extends State<_HourlyRateSheet> {
  late final TextEditingController rateController =
      TextEditingController(text: widget.currentRate.trim());
  bool busy = false;
  String? error;

  @override
  void dispose() {
    rateController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final String? rateError = _priceError(rateController.text);
    if (rateError != null) {
      setState(() => error = 'سعر الساعة: $rateError');
      return;
    }

    setState(() {
      busy = true;
      error = null;
    });
    try {
      // The stored value keeps its historical padding so the worker cards that
      // print it verbatim keep rendering the same way.
      await widget.cubit.updateHourRateFormCubit(
        context: context,
        rate: ' ${rateController.text.trim()}   ',
      );
    } catch (e) {
      if (!mounted) return;
      setState(() {
        busy = false;
        error = _failureText(e);
      });
      return;
    }
    if (!mounted) return;
    Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    return ProfileSheet(
      title: 'سعر ساعة العمل',
      subtitle: 'بالريال السعودي',
      icon: Icons.attach_money_rounded,
      children: [
        if (error != null) ProfileErrorBanner(message: error!),
        CustomField(
          width: double.infinity,
          height: 46.h,
          keyType: const TextInputType.numberWithOptions(decimal: true),
          inputFormatters: _priceFormatters,
          maxLength: _Limits.price,
          controller: rateController,
          hint: ' سعر ساعة العمل هنا ....',
          onTap: () => adjustCursor(rateController, setState),
        ),
        SizedBox(height: 14.h),
        ProfileActionButton(
          text: 'حفظ',
          icon: Icons.check,
          busy: busy,
          onTap: _save,
        ),
      ],
    );
  }
}

// ------------------------------------------------------------- add project

/// What the sheet says when «تاكيد» is tapped while a picture is still uploading ([SitePhotoPicker.onUploadingChanged]).
const String kAddProjectWaitText = 'انتظر حتى يكتمل رفع الصور ثم أضف المشروع';

class _AddProjectSheet extends StatefulWidget {
  const _AddProjectSheet({required this.cubit});

  final UsersCubit cubit;

  @override
  State<_AddProjectSheet> createState() => _AddProjectSheetState();
}

class _AddProjectSheetState extends State<_AddProjectSheet> {
  final TextEditingController nameController = TextEditingController();
  final TextEditingController commentController = TextEditingController();

  bool busy = false;
  /// The pictures, each uploaded as it is picked (U1/U2), in the order picked: B4 takes their
  /// upload ids, never an address. Up to [kMaxPortfolioPhotos] (the owner, 6 Nov 2026: "allow
  /// multiple images and display them when select them").
  List<PickedPhoto> photos = const <PickedPhoto>[];
  String? error;

  /// Pictures still uploading ([SitePhotoPicker.onUploadingChanged]): «تاكيد» waits for them, as the project form's
  /// publish does — a picture joins [photos] only once its upload is done.
  int uploading = 0;

  void _uploadingNow(int n) {
    if (!mounted) return;
    setState(() {
      uploading = n;
      if (uploading == 0 && error == kAddProjectWaitText) error = null;
    });
  }

  @override
  void dispose() {
    nameController.dispose();
    commentController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    // A picture joins the list only once its upload is done, so a save now would go without it — or, with none
    // landed yet, be told to attach one.
    if (uploading > 0) {
      setState(() => error = kAddProjectWaitText);
      return;
    }
    if (nameController.text.trim().isEmpty ||
        commentController.text.trim().isEmpty ||
        photos.isEmpty) {
      setState(
        () => error = 'يجب وضع أسم و وصف للمشروع مع إرفاق صوره له',
      );
      return;
    }

    // Title and description are one post; the first problem in either stops it.
    final String? blocked = ContentFilter.rejectionReasonForAll(<String>[
      nameController.text.trim(),
      commentController.text.trim(),
    ]);
    if (blocked != null) {
      setState(() => error = blocked);
      return;
    }

    setState(() {
      busy = true;
      error = null;
    });
    try {
      await widget.cubit.addProject(
        photos: photos,
        title: nameController.text.trim(),
        note: commentController.text.trim(),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() {
        busy = false;
        // B4 refuses by name — the two hundredth project, a picture already in the portfolio.
        error = _failureText(e);
      });
      return;
    }
    if (!mounted) return;
    showDoneToast('تم إضافة المشروع', context);
    Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    return ProfileSheet(
      title: ' أضافة مشروع سابق',
      subtitle: 'أعمالك السابقة هي أفضل دعاية لك',
      icon: Icons.construction,
      children: [
        if (error != null) ProfileErrorBanner(message: error!),
        CustomField(
          width: double.infinity,
          height: 46.h,
          controller: nameController,
          maxLength: _Limits.goodName,
          hint: 'أسم المشروع......',
          onTap: () => adjustCursor(nameController, setState),
        ),
        SizedBox(height: 10.h),
        CustomField(
          width: double.infinity,
          height: 130.h,
          maxLines: 8,
          maxLength: _Limits.projectComment,
          controller: commentController,
          hint: 'أضف تفاصيل أكثر عن المشروع......',
          onTap: () => adjustCursor(commentController, setState),
        ),
        SizedBox(height: 12.h),
        // The request form's picker: several at once from the gallery, each uploaded as it is
        // picked and drawn as a thumbnail that can be taken out again before «تاكيد».
        SitePhotoPicker(
          upload: widget.cubit.uploadPublicPhoto,
          photos: photos,
          onChanged: (List<PickedPhoto> next) => setState(() => photos = next),
          onUploadingChanged: _uploadingNow,
          enabled: !busy,
          maxImages: kMaxPortfolioPhotos,
        ),
        SizedBox(height: 14.h),
        ProfileActionButton(
          // While a picture uploads «تاكيد» says «جارٍ رفع الصور…», and a tap says to wait ([_save]).
          text: uploading > 0 ? 'جارٍ رفع الصور…' : 'تاكيد',
          icon: Icons.check,
          busy: busy,
          onTap: _save,
        ),
      ],
    );
  }
}
