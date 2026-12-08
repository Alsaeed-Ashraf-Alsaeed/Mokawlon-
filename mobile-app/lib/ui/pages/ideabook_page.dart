// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/company_model.dart';
import '../../data/models/idea_model.dart';
import '../../logic/ideas/ideabooks_store.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../main.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/badges/official_badge.dart';
import '../widgets/empty_state.dart';
import '../widgets/home/animations.dart';
import '../widgets/home/home_style.dart';
import '../widgets/ideas/idea_tile.dart';
import '../widgets/profile/profile_sheets.dart';
import '../widgets/reads_again_when_shown.dart';
import '../widgets/require_sign_in.dart' show ideabookOwner;
import 'idea_gallery_page.dart';
import 'idea_photo_page.dart';
import 'ideabooks_page.dart';
import 'package:real_state/data/arabic_count.dart';

/// One دفتر أفكار, and the button that turns it into a project request.
///
/// That button is the reason this feature exists rather than being a favourites
/// list with a nicer name. A customer who has collected eight photos of the
/// bathroom they want has already done the hardest part of briefing a
/// contractor — they have said what "good" looks like — and until now there was
/// no way to hand any of it over. The request they publish from here carries
/// the photos, the trades those photos imply, and a note per photo if they
/// wrote one.
///
/// Read like the shelf ([IdeabooksPage]): the server's copy behind this
/// device's, when the page opens and each time it is shown again.
class IdeabookPage extends StatefulWidget {
  const IdeabookPage({super.key, required this.bookId});

  final String bookId;

  @override
  State<IdeabookPage> createState() => _IdeabookPageState();
}

class _IdeabookPageState extends State<IdeabookPage> with ReadsAgainWhenShown<IdeabookPage> {
  late final UsersCubit _cubit;

  bool _requesting = false;

  @override
  void initState() {
    super.initState();
    _cubit = BlocProvider.of<UsersCubit>(context);
    readAgain();
  }

  @override
  Future<void> readAgain() => Ideabooks.instance.syncFromServer(ideabookOwner(_cubit.phone), force: true);

  Ideabook? get _book => Ideabooks.instance.bookById(widget.bookId);

  Future<void> _rename(Ideabook book) async {
    final String? title =
        await showIdeabookTitleDialog(context, initial: book.title);
    if (title == null || !mounted) return;
    await Ideabooks.instance
        .renameBook(book.id, title, ownerPhone: ideabookOwner(_cubit.phone));
  }

  Future<void> _delete(Ideabook book) async {
    final bool? confirmed = await showDialog<bool>(
      context: context,
      builder: (BuildContext ctx) => Directionality(
        textDirection: TextDirection.rtl,
        child: AlertDialog(
          title: Text(
            'حذف «${book.title}»؟',
            style: TextStyle(
              fontSize: 16.r,
              fontWeight: FontWeight.bold,
              color: AppTheme.accent,
            ),
          ),
          content: Text(
            book.count == 0 ? 'سيُحذف الدفتر. لا يمكن التراجع.' : 'سيُحذف الدفتر و${savedPhotosCount(book.count)} فيه. لا يمكن التراجع.',
            textAlign: TextAlign.right,
            style: TextStyle(fontSize: 14.r, color: AppTheme.textPrimary),
          ),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('إلغاء'),
            ),
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              child: const Text('حذف',
                  style: TextStyle(color: Color(0xFFC62828))),
            ),
          ],
        ),
      ),
    );

    if (confirmed != true || !mounted) return;
    final NavigatorState navigator = Navigator.of(context);
    await Ideabooks.instance.deleteBook(book.id, ownerPhone: ideabookOwner(_cubit.phone));
    navigator.maybePop();
  }

  Future<void> _editNote(Ideabook book, IdeaItem item) async {
    final String? note = await showIdeaTextPrompt(
      context,
      title: 'ملاحظتك على الصورة',
      hint: 'مثلا: مثل هذا لكن رخام أفتح',
      initial: item.note,
      maxLength: kMaxIdeaNoteLength,
      maxLines: 3,
    );

    if (note == null || !mounted) return;
    await Ideabooks.instance
        .setNote(item.id, book.id, note, ownerPhone: ideabookOwner(_cubit.phone));
  }

  Future<void> _remove(Ideabook book, IdeaItem item) async {
    await Ideabooks.instance
        .remove(item.id, book.id, ownerPhone: ideabookOwner(_cubit.phone));
  }

  void _openPhoto(IdeaPhoto photo) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => BlocProvider<UsersCubit>.value(
          value: _cubit,
          child: IdeaPhotoPage(photo: photo),
        ),
      ),
    );
  }

  /// Publishes a request built from the whole book.
  ///
  /// The three things it carries over are exactly the three the customer has
  /// already expressed by assembling it:
  ///
  ///  * the photos, as [AskedService.inspirationImages] — capped at
  ///    [kMaxIdeaReferenceImages], which is what the request document accepts;
  ///  * the trades those photos' contractors work in, most common first, as the
  ///    request's [AskedService.services] — which is what routes it to the
  ///    right contractors' feeds;
  ///  * their own notes, joined into the description, because a note written
  ///    against a picture is the most specific thing in the whole book and
  ///    dropping it would be throwing away the best part.
  ///
  /// Everything is pre-filled, nothing is committed: the sheet opens with the
  /// fields populated and the customer publishes it themselves.
  Future<void> _requestFromBook(Ideabook book) async {
    if (_requesting) return;

    if (book.isEmpty) {
      showAlertToast('أضف صورًا إلى الدفتر أولًا', context);
      return;
    }
    if (isGuestUser) {
      showAlertToast('الرجاء تسجيل الدخول لنشر طلب', context);
      return;
    }

    setState(() => _requesting = true);
    try {
      UserModel? me = _cubit.currentUserModel;
      me ??= await _cubit.getCurrentUserData(_cubit.phone);
      if (!mounted) return;

      if (me == null) {
        showAlertToast('تعذر تحميل حسابك، حاول مرة أخرى', context);
        return;
      }
      if (!me.wasCustomer) {
        showAlertToast('نشر الطلبات متاح لحسابات العملاء فقط', context);
        return;
      }

      await showAskServiceSheet(
        context,
        cubit: _cubit,
        user: me,
        initialDetails: _draftDetails(book),
        // The picker caps at five; taking the five most represented trades is
        // what makes that cap a summary rather than an arbitrary truncation.
        initialServices: book.trades.take(5).toList(),
        initialInspiration: book.referenceImages,
        inspirationSource: book.title,
      );
    } finally {
      if (mounted) setState(() => _requesting = false);
    }
  }

  /// The description the sheet opens with.
  ///
  /// Only ever built from the customer's *own* notes — never from the
  /// contractors' project titles. A description assembled out of other people's
  /// copy would read like something the customer did not write, and they would
  /// have to delete it before they could say what they actually want.
  ///
  /// Returns `null` when there are no notes, which leaves the field empty and
  /// the "three words" check to do its job.
  String? _draftDetails(Ideabook book) {
    final List<String> notes = book.items
        .map((IdeaItem item) => item.note.trim())
        .where((String note) => note.isNotEmpty)
        .toList();
    if (notes.isEmpty) return null;
    return notes.join('\n');
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: AnimatedBuilder(
        animation: Ideabooks.instance,
        builder: (BuildContext context, Widget? child) {
          final Ideabook? book = _book;

          // The book can be deleted from under this page — by the delete
          // action here, or by a sync that removed it — and rendering a title
          // for something that no longer exists is how a page crashes on its
          // way out.
          if (book == null) {
            return Scaffold(
              backgroundColor: AppTheme.surface,
              appBar: AppTheme.appBar(context, 'دفتر أفكار'),
              body: const AppEmptyState(
                icon: Icons.auto_delete_outlined,
                title: 'لم يعد هذا الدفتر موجودا',
              ),
            );
          }

          return Scaffold(
            backgroundColor: AppTheme.surface,
            appBar: AppTheme.appBar(
              context,
              book.title,
              actions: <Widget>[_menu(book)],
            ),
            body: SafeArea(top: false, child: _body(book)),
            bottomNavigationBar: book.isEmpty ? null : _requestBar(book),
          );
        },
      ),
    );
  }

  Widget _menu(Ideabook book) {
    return PopupMenuButton<String>(
      icon: Icon(Icons.more_vert, size: 22.r, color: AppTheme.textPrimary),
      onSelected: (String value) {
        if (value == 'rename') _rename(book);
        if (value == 'delete') _delete(book);
      },
      itemBuilder: (BuildContext ctx) => <PopupMenuEntry<String>>[
        const PopupMenuItem<String>(
          value: 'rename',
          child: Text('إعادة تسمية'),
        ),
        const PopupMenuItem<String>(
          value: 'delete',
          child: Text('حذف الدفتر', style: TextStyle(color: Color(0xFFC62828))),
        ),
      ],
    );
  }

  Widget _body(Ideabook book) {
    if (book.isEmpty) {
      return AppEmptyState(
        icon: Icons.photo_library_outlined,
        title: 'الدفتر فارغ',
        message: 'احفظ فيه صور الأعمال التي تعجبك من معرض الأفكار.',
        actionLabel: 'تصفح معرض الأفكار',
        onAction: () => Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (BuildContext ctx) => BlocProvider<UsersCubit>.value(
              value: _cubit,
              child: const IdeaGalleryPage(),
            ),
          ),
        ),
      );
    }

    return ListView.separated(
      padding: EdgeInsets.fromLTRB(
        HomeStyle.pagePaddingH,
        12.h,
        HomeStyle.pagePaddingH,
        24.h,
      ),
      itemCount: book.items.length,
      separatorBuilder: (_, __) => SizedBox(height: 12.h),
      itemBuilder: (BuildContext ctx, int index) {
        final IdeaItem item = book.items[index];
        return EntranceAnimation(
          index: index,
          horizontal: false,
          child: _ItemCard(
            item: item,
            onTap: () => _openPhoto(item.photo),
            onNote: () => _editNote(book, item),
            onRemove: () => _remove(book, item),
          ),
        );
      },
    );
  }

  Widget _requestBar(Ideabook book) {
    final int photos =
        book.referenceImages.length.clamp(0, kMaxIdeaReferenceImages);

    return SafeArea(
      top: false,
      child: Container(
        padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 10.h),
        decoration: BoxDecoration(
          color: AppTheme.surface,
          border: Border(top: BorderSide(color: AppTheme.divider)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            SizedBox(
              height: 46.h,
              child: ElevatedButton.icon(
                onPressed: _requesting ? null : () => _requestFromBook(book),
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.accent,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14.r),
                  ),
                ),
                icon: _requesting
                    ? SizedBox(
                        width: 16.r,
                        height: 16.r,
                        child: const CircularProgressIndicator(
                            strokeWidth: 2, color: Colors.white),
                      )
                    : Icon(Icons.send_outlined, size: 18.r),
                label: Text(
                  'اطلب عروض أسعار من هذا الدفتر',
                  style:
                      TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold),
                ),
              ),
            ),
            SizedBox(height: 5.h),
            Text(
              book.count > photos
                  ? 'سيُرفق أحدث $photos صور من ${book.count} مع طلبك'
                  : 'ستُرفق ${photosCount(photos)} مع طلبك ليراها المقاولون',
              textAlign: TextAlign.center,
              style: AppTheme.caption,
            ),
          ],
        ),
      ),
    );
  }
}

class _ItemCard extends StatelessWidget {
  const _ItemCard({
    required this.item,
    required this.onTap,
    required this.onNote,
    required this.onRemove,
  });

  final IdeaItem item;
  final VoidCallback onTap;
  final VoidCallback onNote;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: AppTheme.outlinedCard,
      padding: EdgeInsets.all(8.r),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          SizedBox(
            width: 92.r,
            height: 92.r,
            child: IdeaTile(
              photo: item.photo,
              onTap: onTap,
              showAttribution: false,
            ),
          ),
          SizedBox(width: 10.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Text(
                  item.photo.title.trim().isEmpty
                      ? 'عمل سابق'
                      : item.photo.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 13.5.r,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.textPrimary,
                  ),
                ),
                SizedBox(height: 2.h),
                Row(
                  children: <Widget>[
                    if (item.photo.contractorVerified) ...<Widget>[
                      OfficialBadge(OfficialMark.mokawlon, key: const ValueKey<String>('ideabookMokawlon'), size: 14.r, labelled: false),
                      SizedBox(width: 3.w),
                    ],
                    Expanded(
                      child: Text(
                        item.photo.contractorName,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: AppTheme.caption,
                      ),
                    ),
                  ],
                ),
                SizedBox(height: 6.h),
                // The note is the customer's own words about this picture, and
                // the most specific thing in the book — so it gets the room,
                // and an obvious way in when it is still empty.
                InkWell(
                  onTap: onNote,
                  borderRadius: BorderRadius.circular(10.r),
                  child: Container(
                    width: double.infinity,
                    padding:
                        EdgeInsets.symmetric(horizontal: 8.w, vertical: 6.h),
                    decoration: BoxDecoration(
                      color: AppTheme.tint.withValues(alpha: 0.35),
                      borderRadius: BorderRadius.circular(10.r),
                    ),
                    child: Row(
                      children: <Widget>[
                        Icon(
                          item.note.isEmpty
                              ? Icons.edit_note_outlined
                              : Icons.sticky_note_2_outlined,
                          size: 14.r,
                          color: AppTheme.accent,
                        ),
                        SizedBox(width: 5.w),
                        Expanded(
                          child: Text(
                            item.note.isEmpty
                                ? 'أضف ملاحظة — ما الذي أعجبك هنا؟'
                                : item.note,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 11.5.r,
                              color: item.note.isEmpty
                                  ? AppTheme.textFaint
                                  : AppTheme.textPrimary,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
          IconButton(
            tooltip: 'إزالة من الدفتر',
            onPressed: onRemove,
            icon: Icon(Icons.close, size: 18.r, color: AppTheme.textFaint),
          ),
        ],
      ),
    );
  }
}
