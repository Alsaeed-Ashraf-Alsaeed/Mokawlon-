// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/idea_model.dart';
import '../../../logic/ideas/ideabooks_store.dart';
import '../../../shared.dart';
import '../../../styles/app_theme.dart';
import '../home/remote_image.dart';
import '../require_sign_in.dart';
import 'package:real_state/data/arabic_count.dart';

/// "احفظ في دفتر" — the sheet that puts one photo into one or more books.
///
/// Modelled on the interaction the whole feature is borrowed from: the photo
/// does not go into a flat favourites list, it goes into a *named* collection,
/// because the collection is the thing that later gets handed to a contractor.
/// A customer doing up a villa is collecting three different rooms at once, and
/// a single list would mix them into something they cannot send to anybody.
///
/// The first save is the awkward one — there is no book yet — so a person with
/// an empty shelf is not shown an empty list and a "create" button. They are
/// shown a name field with a sensible default already in it and one green
/// button, and the book is created and filled by the same tap.
///
/// THE ONE DOOR INTO A BOOK, for the gallery's tiles, the photo's page, a contractor's portfolio and the home carousel: a guest
/// is not shown the sheet. The bookmark stays, drawn as not saved, and the tap says «سجل الدخول لاستخدام حسابك» and saves
/// nothing — a دفتر belongs to an account (the owner, 24 Nov 2026, first-hand: «the user can't save anything unless they are
/// signed in»). [ownerPhone] is what the door resolved through [ideabookOwner] (the cubit's phone, else the session's account);
/// the sheet resolves it once more, which changes nothing for a phone and gives a bare empty one the session's, one way for every door.
Future<void> showSaveToIdeabookSheet(
  BuildContext context, {
  required IdeaPhoto photo,
  required String ownerPhone,
}) async {
  if (signedInOrToast(context) == null) return;
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (_) => _SaveSheet(photo: photo, ownerPhone: ideabookOwner(ownerPhone)),
  );
}

class _SaveSheet extends StatefulWidget {
  const _SaveSheet({required this.photo, required this.ownerPhone});

  final IdeaPhoto photo;

  /// The signed-in account the book is filed under, and mirrored to. Never `''`: a guest is not shown this sheet
  /// ([showSaveToIdeabookSheet]), and the store refuses an empty owner — see [IdeabooksStore].
  final String ownerPhone;

  @override
  State<_SaveSheet> createState() => _SaveSheetState();
}

class _SaveSheetState extends State<_SaveSheet> {
  final TextEditingController _title = TextEditingController();

  /// Whether the "دفتر جديد" field is open. Forced open, and kept open, while
  /// the shelf is empty.
  bool _creating = false;

  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _creating = Ideabooks.instance.isEmpty;
    _title.text = Ideabook.defaultTitle;
  }

  @override
  void dispose() {
    _title.dispose();
    super.dispose();
  }

  Future<void> _toggle(Ideabook book) async {
    if (_busy) return;
    setState(() => _busy = true);

    final bool wasIn = book.contains(widget.photo.id);
    if (wasIn) {
      await Ideabooks.instance
          .remove(widget.photo.id, book.id, ownerPhone: widget.ownerPhone);
    } else {
      final bool saved = await Ideabooks.instance
          .save(widget.photo, book.id, ownerPhone: widget.ownerPhone);
      // «Full» only when the book is full: a save is also refused where the shelf is not this account's (it answers `false` for
      // that too, since 24 Nov 2026), and a toast that says the book is full over a book that is not is a false one (the second
      // review of fixI). A refusal that is not a full book says nothing: the door already told a guest to sign in.
      if (!saved && mounted && book.isFull) {
        showAlertToast('الدفتر ممتلئ — الحد $kMaxIdeabookItems صورة', context);
      }
    }

    if (!mounted) return;
    setState(() => _busy = false);
  }

  Future<void> _createAndSave() async {
    if (_busy) return;
    if (Ideabooks.instance.isFull) {
      showAlertToast('وصلت إلى الحد الأقصى ${ideabooksCount(kMaxIdeabooks)}', context);
      return;
    }

    setState(() => _busy = true);

    final Ideabook? book = await Ideabooks.instance
        .createBook(_title.text, ownerPhone: widget.ownerPhone, photo: widget.photo);

    if (!mounted) return;
    setState(() {
      _busy = false;
      // Only collapses when there is now something to collapse *into*.
      _creating = false;
      _title.text = Ideabook.defaultTitle;
    });

    if (book != null) {
      showDoneToast('حُفظت في «${book.title}»', context);
      Navigator.of(context).maybePop();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: AnimatedBuilder(
        animation: Ideabooks.instance,
        builder: (BuildContext context, Widget? child) {
          final List<Ideabook> books = Ideabooks.instance.books;

          return Padding(
            // Lifts the sheet clear of the keyboard while the name field has
            // focus; without it the field sits underneath it.
            padding: EdgeInsets.only(
              bottom: MediaQuery.of(context).viewInsets.bottom,
            ),
            child: Container(
              decoration: BoxDecoration(
                color: AppTheme.surface,
                borderRadius: BorderRadius.vertical(top: Radius.circular(22.r)),
              ),
              padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 18.h),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  _grabber(),
                  SizedBox(height: 12.h),
                  _header(),
                  SizedBox(height: 14.h),
                  if (books.isNotEmpty)
                    Flexible(
                      child: ListView.separated(
                        shrinkWrap: true,
                        padding: EdgeInsets.zero,
                        itemCount: books.length,
                        separatorBuilder: (_, __) => SizedBox(height: 8.h),
                        itemBuilder: (BuildContext ctx, int index) =>
                            _bookRow(books[index]),
                      ),
                    ),
                  SizedBox(height: 10.h),
                  if (_creating) _newBookField() else _newBookButton(),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _grabber() => Center(
        child: Container(
          width: 42.w,
          height: 4.h,
          decoration: BoxDecoration(
            color: Colors.black12,
            borderRadius: BorderRadius.circular(4.r),
          ),
        ),
      );

  Widget _header() {
    return Row(
      children: <Widget>[
        ClipRRect(
          borderRadius: BorderRadius.circular(10.r),
          child: RemoteImage(
            url: widget.photo.imageUrl,
            width: 46.r,
            height: 46.r,
            fallbackIcon: Icons.image_outlined,
          ),
        ),
        SizedBox(width: 12.w),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Text('احفظ في دفتر أفكار', style: AppTheme.title),
              SizedBox(height: 2.h),
              Text(
                'اجمع الصور التي تعجبك، ثم أرسل الدفتر كله في طلب واحد',
                style: AppTheme.caption,
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _bookRow(Ideabook book) {
    final bool checked = book.contains(widget.photo.id);

    return InkWell(
      onTap: _busy ? null : () => _toggle(book),
      borderRadius: BorderRadius.circular(14.r),
      child: Container(
        padding: EdgeInsets.all(8.r),
        decoration: BoxDecoration(
          color: checked ? AppTheme.tint.withValues(alpha: 0.5) : null,
          borderRadius: BorderRadius.circular(14.r),
          border: Border.all(
            color: checked ? AppTheme.accent : AppTheme.border,
            width: checked ? 1.4 : 1,
          ),
        ),
        child: Row(
          children: <Widget>[
            ClipRRect(
              borderRadius: BorderRadius.circular(9.r),
              child: book.coverUrl.isEmpty
                  ? Container(
                      width: 38.r,
                      height: 38.r,
                      color: AppTheme.tint,
                      child: Icon(Icons.collections_bookmark_outlined,
                          size: 18.r, color: AppTheme.accent),
                    )
                  : RemoteImage(
                      url: book.coverUrl,
                      width: 38.r,
                      height: 38.r,
                      fallbackIcon: Icons.collections_bookmark_outlined,
                    ),
            ),
            SizedBox(width: 10.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  Text(
                    book.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 14.r,
                      fontWeight: FontWeight.bold,
                      color: AppTheme.textPrimary,
                    ),
                  ),
                  Text(photosCount(book.count), style: AppTheme.caption),
                ],
              ),
            ),
            Icon(
              checked ? Icons.check_circle : Icons.circle_outlined,
              size: 22.r,
              color: checked ? AppTheme.accent : AppTheme.textFaint,
            ),
          ],
        ),
      ),
    );
  }

  Widget _newBookButton() {
    return TextButton.icon(
      onPressed: _busy ? null : () => setState(() => _creating = true),
      icon: Icon(Icons.add, size: 18.r, color: AppTheme.accent),
      label: Text(
        'دفتر جديد',
        style: TextStyle(
          fontSize: 14.r,
          fontWeight: FontWeight.bold,
          color: AppTheme.accent,
        ),
      ),
    );
  }

  Widget _newBookField() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        TextField(
          controller: _title,
          maxLength: kMaxIdeabookTitleLength,
          textAlign: TextAlign.right,
          enabled: !_busy,
          style: TextStyle(fontSize: 14.r, color: AppTheme.textPrimary),
          decoration: InputDecoration(
            counterText: '',
            hintText: 'اسم الدفتر — مثلا: تشطيب الدور الأرضي',
            hintStyle: TextStyle(fontSize: 12.5.r, color: AppTheme.textFaint),
            contentPadding:
                EdgeInsets.symmetric(horizontal: 12.w, vertical: 12.h),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14.r),
              borderSide: BorderSide(color: AppTheme.border),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14.r),
              borderSide: BorderSide(color: AppTheme.border),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14.r),
              borderSide: BorderSide(color: AppTheme.accent, width: 1.4),
            ),
          ),
        ),
        SizedBox(height: 10.h),
        SizedBox(
          height: 46.h,
          child: ElevatedButton.icon(
            onPressed: _busy ? null : _createAndSave,
            style: ElevatedButton.styleFrom(
              backgroundColor: AppTheme.accent,
              foregroundColor: Colors.white,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14.r),
              ),
            ),
            icon: _busy
                ? SizedBox(
                    width: 16.r,
                    height: 16.r,
                    child: const CircularProgressIndicator(
                        strokeWidth: 2, color: Colors.white),
                  )
                : Icon(Icons.bookmark_add_outlined, size: 18.r),
            label: Text(
              'أنشئ واحفظ',
              style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold),
            ),
          ),
        ),
      ],
    );
  }
}
