// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GALLERY-EDIT, the app's half (owner, 6 Nov: "Yes, edit photos"; server and site half 236497d1 by
// main2): a published project's pictures edited in place — one dropped, more added up to ten, the
// order changed, the cover picked — where a wrong picture could only go with the whole project.
// Nothing is sent until «حفظ الصور», and then the whole ordered list in one B6 call, so a change
// abandoned half-way leaves the project as it was. The site's ProjectPhotosEditor
// (webapp/src/components/me/ProjectPhotosEditor.tsx) holds the same words and the same rules.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:image_picker/image_picker.dart';

import '../../../data/api/api_client.dart' show ApiException;
import '../../../data/api/api_messages.dart';
import '../../../data/api/photo_uploads.dart' show PickedPhoto;
import '../../../data/api/portfolio_api.dart';
import '../../../data/models/project.dart' show kMaxProjectPhotos;
import '../../../logic/users_cubit/user_cubit.dart';
import '../../../shared.dart';
import '../../../styles/app_theme.dart';
import '../home/remote_image.dart';

/// The editor's words, the site's EDIT_PHOTOS_COPY word for word.
const Map<String, String> kEditPhotosCopy = <String, String>{
  'open': 'تعديل الصور',
  'cover': 'الغلاف',
  'makeCover': 'اجعلها الغلاف',
  'earlier': 'تقديم',
  'later': 'تأخير',
  'remove': 'إزالة',
  'add': 'إضافة صور',
  'uploading': 'جارٍ الرفع…',
  'save': 'حفظ الصور',
  'saving': 'جارٍ الحفظ…',
  'cancel': 'إلغاء',
  'saved': 'تم حفظ صور المشروع',
  'lastOne': 'يبقى للمشروع صورة واحدة على الأقل، ولحذفه كله استخدم «حذف»',
  'tooMany': 'يمكنك إرفاق $kMaxProjectPhotos صور كحد أقصى للمشروع الواحد',
  'uploadFailure': 'تعذر رفع الصورة، برجاء المحاولة مرة أخرى',
};

/// The item at [i] first, the rest in their order: «اجعلها الغلاف».
List<T> asCover<T>(List<T> list, int i) => <T>[list[i], for (int k = 0; k < list.length; k++) if (k != i) list[k]];

/// The item at [i] moved by [by] (−1 «تقديم», +1 «تأخير»); a move past either end changes nothing.
List<T> moved<T>(List<T> list, int i, int by) {
  final int j = i + by;
  if (j < 0 || j >= list.length) return list;
  final List<T> out = <T>[...list];
  final T t = out[i];
  out[i] = out[j];
  out[j] = t;
  return out;
}

/// Opens the editor over [project]. Answers whether the pictures were saved.
Future<bool> showProjectPhotosEditor(
  BuildContext context, {
  required UsersCubit cubit,
  required PortfolioEntry project,
  Future<List<XFile>> Function()? pickFiles,
}) async {
  final bool? saved = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.white,
    shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20.r))),
    builder: (BuildContext ctx) => Directionality(
      textDirection: TextDirection.rtl,
      child: ProjectPhotosEditor(cubit: cubit, project: project, pickFiles: pickFiles),
    ),
  );
  return saved == true;
}

class ProjectPhotosEditor extends StatefulWidget {
  const ProjectPhotosEditor({super.key, required this.cubit, required this.project, this.pickFiles});

  final UsersCubit cubit;
  final PortfolioEntry project;

  /// The gallery, behind a seam, as SitePhotoPicker's: a widget test has no platform picker.
  final Future<List<XFile>> Function()? pickFiles;

  @override
  State<ProjectPhotosEditor> createState() => _ProjectPhotosEditorState();
}

class _ProjectPhotosEditorState extends State<ProjectPhotosEditor> {
  late List<PickedPhoto> _photos = <PickedPhoto>[...widget.project.gallery];
  int _uploading = 0;
  bool _saving = false;
  String? _note;

  bool get _busy => _saving || _uploading > 0;

  Future<void> _add() async {
    final int room = kMaxProjectPhotos - _photos.length;
    if (_busy || room <= 0) return;
    List<XFile> picked;
    try {
      picked = await (widget.pickFiles ?? () => ImagePicker().pickMultiImage())();
    } catch (_) {
      if (mounted) setState(() => _note = kEditPhotosCopy['uploadFailure']);
      return;
    }
    if (!mounted || picked.isEmpty) return;
    final List<XFile> taken = picked.take(room).toList();
    setState(() {
      _uploading = taken.length;
      _note = taken.length < picked.length ? kEditPhotosCopy['tooMany'] : null;
    });
    for (final XFile file in taken) {
      PickedPhoto? photo;
      try {
        photo = await widget.cubit.uploadPublicPhoto(File(file.path));
      } catch (_) {}
      if (!mounted) return;
      setState(() {
        _uploading--;
        if (photo != null && photo.url.isNotEmpty && photo.uploadId != null) {
          _photos = <PickedPhoto>[..._photos, photo];
        } else {
          _note = kEditPhotosCopy['uploadFailure'];
        }
      });
    }
  }

  void _remove(int i) {
    if (_photos.length == 1) {
      setState(() => _note = kEditPhotosCopy['lastOne']);
      return;
    }
    setState(() {
      _photos = <PickedPhoto>[..._photos]..removeAt(i);
      _note = null;
    });
  }

  Future<void> _save() async {
    if (_busy) return;
    if (_photos.isEmpty) {
      setState(() => _note = kEditPhotosCopy['lastOne']);
      return;
    }
    setState(() {
      _saving = true;
      _note = null;
    });
    try {
      await widget.cubit.setProjectPhotos(widget.project, _photos);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      showAlertToast(e is ApiException ? apiMessage(e) : 'تعذر حفظ الصور, برجاء المحاولة مرة أخرى', context);
      return;
    }
    if (!mounted) return;
    showDoneToast(kEditPhotosCopy['saved']!, context);
    Navigator.of(context).pop(true);
  }

  Widget _small(String label, VoidCallback? onTap, {Key? key, Color? color}) => TextButton(
        key: key,
        onPressed: _busy ? null : onTap,
        style: TextButton.styleFrom(
          padding: EdgeInsets.symmetric(horizontal: 4.w),
          minimumSize: Size(0, 26.h),
          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
        ),
        child: Text(label, style: TextStyle(fontSize: 10.5.r, color: color)),
      );

  Widget _tile(int i) {
    final PickedPhoto p = _photos[i];
    final String n = '${i + 1}';
    return SizedBox(
      key: ValueKey<String>('edit-photo-$i'),
      width: 104.r,
      child: Column(
        children: <Widget>[
          Stack(
            children: <Widget>[
              ClipRRect(
                borderRadius: BorderRadius.circular(12.r),
                child: RemoteImage(url: p.url, width: 104.r, height: 104.r, fallbackIcon: Icons.image_outlined, backgroundColor: Colors.grey.shade100),
              ),
              if (i == 0)
                PositionedDirectional(
                  top: 4.h,
                  start: 4.w,
                  child: Container(
                    padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 2.h),
                    decoration: BoxDecoration(color: AppTheme.accent, borderRadius: BorderRadius.circular(8.r)),
                    child: Text(kEditPhotosCopy['cover']!, style: TextStyle(fontSize: 10.r, color: Colors.white, fontWeight: FontWeight.w600)),
                  ),
                ),
            ],
          ),
          // The cover has no «اجعلها الغلاف»; the line is kept empty so every tile's buttons line up.
          if (i > 0)
            _small(kEditPhotosCopy['makeCover']!, () => setState(() => _photos = asCover(_photos, i)), key: ValueKey<String>('make-cover-$n'))
          else
            SizedBox(height: 26.h),
          Row(
            children: <Widget>[
              Expanded(child: FittedBox(fit: BoxFit.scaleDown, child: _small(kEditPhotosCopy['earlier']!, i == 0 ? null : () => setState(() => _photos = moved(_photos, i, -1)), key: ValueKey<String>('earlier-$n')))),
              Expanded(child: FittedBox(fit: BoxFit.scaleDown, child: _small(kEditPhotosCopy['later']!, i == _photos.length - 1 ? null : () => setState(() => _photos = moved(_photos, i, 1)), key: ValueKey<String>('later-$n')))),
            ],
          ),
          _small(kEditPhotosCopy['remove']!, () => _remove(i), key: ValueKey<String>('remove-$n'), color: Colors.redAccent),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 14.h + MediaQuery.of(context).viewInsets.bottom),
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Text(kEditPhotosCopy['open']!, style: AppTheme.title, textAlign: TextAlign.right),
              SizedBox(height: 4.h),
              Text(widget.project.title, style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary), textAlign: TextAlign.right),
              SizedBox(height: 12.h),
              Wrap(
                spacing: 10.w,
                runSpacing: 10.h,
                children: <Widget>[
                  for (int i = 0; i < _photos.length; i++) _tile(i),
                  for (int i = 0; i < _uploading; i++)
                    SizedBox(width: 104.r, height: 104.r, child: const Center(child: CircularProgressIndicator(strokeWidth: 2))),
                ],
              ),
              SizedBox(height: 10.h),
              if (_photos.length + _uploading < kMaxProjectPhotos)
                OutlinedButton.icon(
                  key: const ValueKey<String>('edit-photos-add'),
                  onPressed: _busy ? null : _add,
                  icon: Icon(Icons.add_a_photo_outlined, size: 18.r),
                  label: Text(_uploading > 0 ? kEditPhotosCopy['uploading']! : kEditPhotosCopy['add']!),
                ),
              if (_note != null) ...<Widget>[
                SizedBox(height: 8.h),
                Text(_note!, textAlign: TextAlign.right, style: TextStyle(fontSize: 11.5.r, color: Colors.red.shade700)),
              ],
              SizedBox(height: 14.h),
              Row(
                children: <Widget>[
                  Expanded(
                    child: ElevatedButton(
                      key: const ValueKey<String>('edit-photos-save'),
                      onPressed: _busy ? null : _save,
                      child: Text(_saving ? kEditPhotosCopy['saving']! : kEditPhotosCopy['save']!),
                    ),
                  ),
                  SizedBox(width: 10.w),
                  TextButton(
                    onPressed: _saving ? null : () => Navigator.of(context).pop(false),
                    child: Text(kEditPhotosCopy['cancel']!),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
