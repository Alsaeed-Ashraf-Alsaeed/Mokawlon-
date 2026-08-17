import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:image_picker/image_picker.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/widgets/custom_textformfield.dart';
import 'package:real_state/ui/widgets/home/profile_section.dart';
import 'package:real_state/ui/widgets/profile/profile_shell.dart';

/// Every substantial editing flow of "حسابي", each in its own bottom sheet so
/// the profile itself stays a profile instead of a stack of accordions.
///
/// Shared contract of the sheets below:
///  * controllers are disposed,
///  * the write is awaited before anything is called a success,
///  * a failure keeps the sheet open and shows [ProfileErrorBanner],
///  * every `setState` / `context` use after an `await` is `mounted`-guarded.

const String _genericFailure = 'تعذر إتمام العملية, برجاء المحاولة مرة أخرى';
const String _imageFailure = 'تعذر رفع الصورة, برجاء المحاولة مرة أخرى';

/// Length caps for everything these sheets write.
///
/// None of these existed. Each field went to Firestore at whatever length was
/// pasted into it, which is a problem in three separate ways: a document over
/// 1 MiB is refused by Firestore with an error the sheet reports as a generic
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
  static const int serviceDetails = 1000;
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

/// Digits and a single decimal point, applied as the user types.
final List<TextInputFormatter> _priceFormatters = <TextInputFormatter>[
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

Future<bool> showAskServiceSheet(
  BuildContext context, {
  required UsersCubit cubit,
  required UserModel user,
}) {
  return openProfileSheet(
    context,
    (_) => _AskServiceSheet(cubit: cubit, user: user),
  );
}

Future<bool> showAddGoodSheet(
  BuildContext context, {
  required UsersCubit cubit,
  required UserModel user,
}) {
  return openProfileSheet(
    context,
    (_) => _AddGoodSheet(cubit: cubit, user: user),
  );
}

Future<bool> showAddProjectSheet(
  BuildContext context, {
  required UsersCubit cubit,
}) {
  return openProfileSheet(context, (_) => _AddProjectSheet(cubit: cubit));
}

// --------------------------------------------------------------------- name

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
        error = _genericFailure;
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
        error = _genericFailure;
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
        error = _genericFailure;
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

// ------------------------------------------------------------- ask service

class _AskServiceSheet extends StatefulWidget {
  const _AskServiceSheet({required this.cubit, required this.user});

  final UsersCubit cubit;
  final UserModel user;

  @override
  State<_AskServiceSheet> createState() => _AskServiceSheetState();
}

class _AskServiceSheetState extends State<_AskServiceSheet> {
  final TextEditingController detailsController = TextEditingController();
  bool busy = false;
  String? error;

  @override
  void dispose() {
    detailsController.dispose();
    super.dispose();
  }

  Future<void> _publish() async {
    final String details = detailsController.text.trim();
    if (_Limits.wordCount(details) < 3) {
      setState(() => error = 'لا يمكن أن تكون تفاصيل الخدمة أقل من ثلاث كلمات');
      return;
    }

    setState(() {
      busy = true;
      error = null;
    });

    final AskedService askedService = AskedService(
      customerName: widget.user.name,
      customerImageUrl: widget.user.imageUrl,
      customerPhone: widget.user.phone,
      serviceDetails: details,
      location: widget.user.location,
      date: DateTime.now().toString(),
    );

    try {
      await widget.cubit.uploadAskedService(askedService, context);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        busy = false;
        error = _genericFailure;
      });
      return;
    }
    if (!mounted) return;
    Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    return ProfileSheet(
      title: 'ماذا تريد ؟ (أطلب تنفيذ خدمة أو مشروع) ',
      subtitle: 'سيظهر طلبك للمقاولين',
      icon: Icons.home_repair_service,
      children: [
        if (error != null) ProfileErrorBanner(message: error!),
        CustomField(
          width: double.infinity,
          height: 130.h,
          maxLines: 6,
          maxLength: _Limits.serviceDetails,
          controller: detailsController,
          hint: 'تفاصيل الخدمة ....',
          onTap: () => adjustCursor(detailsController, setState),
        ),
        SizedBox(height: 14.h),
        ProfileActionButton(
          text: 'أنشر طلبك',
          icon: Icons.share,
          busy: busy,
          onTap: _publish,
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------- add good

class _AddGoodSheet extends StatefulWidget {
  const _AddGoodSheet({required this.cubit, required this.user});

  final UsersCubit cubit;
  final UserModel user;

  @override
  State<_AddGoodSheet> createState() => _AddGoodSheetState();
}

class _AddGoodSheetState extends State<_AddGoodSheet> {
  final TextEditingController nameController = TextEditingController();
  final TextEditingController priceController = TextEditingController();

  bool busy = false;
  bool uploadingImage = false;
  bool wasLargeEquipment = false;
  String imageUrl = '';
  String? error;

  @override
  void dispose() {
    nameController.dispose();
    priceController.dispose();
    super.dispose();
  }

  Future<void> _pickImage() async {
    setState(() {
      uploadingImage = true;
      error = null;
    });
    try {
      final ImagePicker picker = ImagePicker();
      final XFile? xFile = await picker.pickImage(source: ImageSource.gallery);
      if (xFile != null) {
        final String url = await widget.cubit.uploadImage(
          File(xFile.path),
          xFile.path.split('/').last,
        );
        if (!mounted) return;
        imageUrl = url;
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        uploadingImage = false;
        error = _imageFailure;
      });
      return;
    }
    if (!mounted) return;
    setState(() => uploadingImage = false);
  }

  Future<void> _save() async {
    if (imageUrl.isEmpty || nameController.text.trim().isEmpty) {
      setState(
        () => error = 'يجب إضافه صوره للسلعه وعدم ترك أي الحقول فارغه',
      );
      return;
    }
    final String? goodPriceError = _priceError(priceController.text);
    if (goodPriceError != null) {
      setState(() => error = 'سعر السلعة: $goodPriceError');
      return;
    }

    setState(() {
      busy = true;
      error = null;
    });

    final GoodModel goodModel = GoodModel(
      wasLargeEquipment: wasLargeEquipment,
      location: widget.user.location,
      name: nameController.text.trim(),
      date: DateTime.now().toString(),
      phone: widget.user.phone,
      comment: 'comment',
      user: widget.user.name,
      price: priceController.text.trim(),
      imagesUrl: imageUrl,
    );

    try {
      await widget.cubit.addNewGoodFromCubit2(goodModel, context);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        busy = false;
        error = _genericFailure;
      });
      return;
    }
    if (!mounted) return;
    Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    return ProfileSheet(
      title: 'إضافه سلعة للبيع',
      icon: Icons.sell,
      children: [
        if (error != null) ProfileErrorBanner(message: error!),
        CustomField(
          width: double.infinity,
          height: 46.h,
          controller: nameController,
          maxLength: _Limits.goodName,
          hint: 'إسم السلعة هنا بأختصار...',
          onTap: () => adjustCursor(nameController, setState),
        ),
        SizedBox(height: 10.h),
        CustomField(
          width: double.infinity,
          height: 46.h,
          controller: priceController,
          keyType: const TextInputType.numberWithOptions(decimal: true),
          inputFormatters: _priceFormatters,
          maxLength: _Limits.price,
          hint: 'سعر السلعه',
          onTap: () => adjustCursor(priceController, setState),
        ),
        SizedBox(height: 12.h),
        ProfileImagePicker(
          imageUrl: imageUrl,
          busy: uploadingImage,
          onPick: _pickImage,
          label: 'أرفق صوره للسلعه',
          fallbackIcon: Icons.sell_outlined,
        ),
        SizedBox(height: 8.h),
        Row(
          mainAxisAlignment: MainAxisAlignment.end,
          children: [
            Switch(
              materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
              activeThumbColor: MyStyles.c2,
              value: wasLargeEquipment,
              onChanged: busy
                  ? null
                  : (val) => setState(() => wasLargeEquipment = val),
            ),
            SizedBox(width: 8.w),
            Flexible(
              child: Text(
                'هل السلعة هي معدات ثقيلة للتأجير ؟',
                textAlign: TextAlign.right,
                textDirection: TextDirection.rtl,
                style: MyStyles.textsmall
                    .copyWith(color: Colors.black87, fontSize: 12.r),
              ),
            ),
          ],
        ),
        SizedBox(height: 14.h),
        ProfileActionButton(
          text: 'إضافه ...',
          icon: Icons.add_business_outlined,
          busy: busy,
          onTap: _save,
        ),
      ],
    );
  }
}

// ------------------------------------------------------------- add project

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
  bool uploadingImage = false;
  String imageUrl = '';
  String? error;

  @override
  void dispose() {
    nameController.dispose();
    commentController.dispose();
    super.dispose();
  }

  Future<void> _pickImage() async {
    setState(() {
      uploadingImage = true;
      error = null;
    });
    try {
      final ImagePicker picker = ImagePicker();
      final XFile? xFile = await picker.pickImage(source: ImageSource.gallery);
      if (xFile != null) {
        final File file = File(xFile.path);
        final String url = await widget.cubit.uploadImage(
          file,
          file.path.split('/').last,
        );
        if (!mounted) return;
        imageUrl = url;
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        uploadingImage = false;
        error = _imageFailure;
      });
      return;
    }
    if (!mounted) return;
    setState(() => uploadingImage = false);
  }

  Future<void> _save() async {
    if (nameController.text.trim().isEmpty ||
        commentController.text.trim().isEmpty ||
        imageUrl.isEmpty) {
      setState(
        () => error = 'يجب وضع أسم و وصف للمشروع مع إرفاق صوره له',
      );
      return;
    }

    setState(() {
      busy = true;
      error = null;
    });
    try {
      await widget.cubit.addNewProject(
        name: nameController.text.trim(),
        comment: commentController.text.trim(),
        date: DateTime.now().toString(),
        imageUrl: imageUrl,
      );
    } catch (e) {
      if (!mounted) return;
      setState(() {
        busy = false;
        error = _genericFailure;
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
        ProfileImagePicker(
          imageUrl: imageUrl,
          busy: uploadingImage,
          onPick: _pickImage,
          label: 'قم بأضافه صوره مشروعك',
          fallbackIcon: Icons.construction,
        ),
        SizedBox(height: 14.h),
        ProfileActionButton(
          text: 'تاكيد',
          icon: Icons.check,
          busy: busy,
          onTap: _save,
        ),
      ],
    );
  }
}
