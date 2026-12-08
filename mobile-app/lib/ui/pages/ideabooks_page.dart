// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/idea_model.dart';
import '../../logic/ideas/ideabooks_store.dart';
import '../../logic/session/signed_in.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/empty_state.dart';
import '../widgets/home/animations.dart';
import '../widgets/home/home_style.dart';
import '../widgets/home/remote_image.dart';
import '../widgets/reads_again_when_shown.dart';
import '../widgets/require_sign_in.dart';
import 'idea_gallery_page.dart';
import 'ideabook_page.dart';
import 'package:real_state/data/arabic_count.dart';

/// "دفاتر أفكاري" — the shelf.
///
/// A guest can open it from معرض الأفكار's app bar, and finds no shelf: the books belong to an account (the owner, 24 Nov
/// 2026, first-hand: «the user can't save anything unless they are signed in»), so it asks him to sign in, and «+» saves nothing
/// and says the same.
///
/// Signed in, the shelf is this device's copy drawn at once and the server's read behind it when the page opens and
/// each time it is shown again ([ReadsAgainWhenShown]), so a book made,
/// renamed or filled on the site or on another phone is here (the owner, 12
/// Nov 2026: «update any page you navigate to it»). Each read is one N1, and
/// an N2 only for a book newer there; a guest's shelf reads nothing.
class IdeabooksPage extends StatefulWidget {
  const IdeabooksPage({super.key});

  @override
  State<IdeabooksPage> createState() => _IdeabooksPageState();
}

class _IdeabooksPageState extends State<IdeabooksPage> with ReadsAgainWhenShown<IdeabooksPage> {
  late final UsersCubit _cubit;

  @override
  void initState() {
    super.initState();
    _cubit = BlocProvider.of<UsersCubit>(context);
    readAgain();
  }

  /// The server's shelf, merged in: inside the store's day-long window too, as on a sign-in.
  @override
  Future<void> readAgain() => Ideabooks.instance.syncFromServer(ideabookOwner(_cubit.phone), force: true);

  Future<void> _create() async {
    // A guest saves nothing: «سجل الدخول لاستخدام حسابك», and no dialog.
    if (signedInOrToast(context) == null) return;
    if (Ideabooks.instance.isFull) {
      showAlertToast('وصلت إلى الحد الأقصى ${ideabooksCount(kMaxIdeabooks)}', context);
      return;
    }
    final String? title = await showIdeabookTitleDialog(context);
    if (title == null || !mounted) return;
    await Ideabooks.instance.createBook(title, ownerPhone: ideabookOwner(_cubit.phone));
  }

  void _open(Ideabook book) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => BlocProvider<UsersCubit>.value(
          value: _cubit,
          child: IdeabookPage(bookId: book.id),
        ),
      ),
    );
  }

  void _browse() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => BlocProvider<UsersCubit>.value(
          value: _cubit,
          child: const IdeaGalleryPage(),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        appBar: AppTheme.appBar(
          context,
          'دفاتر أفكاري',
          actions: <Widget>[
            IconButton(
              tooltip: 'دفتر جديد',
              onPressed: _create,
              icon: Icon(Icons.add, size: 22.r, color: AppTheme.accent),
            ),
          ],
        ),
        body: SafeArea(
          top: false,
          child: AnimatedBuilder(
            animation: Ideabooks.instance,
            builder: (BuildContext context, Widget? child) {
              final List<Ideabook> books = Ideabooks.instance.books;
              if (books.isEmpty) {
                // A guest has no shelf to be empty, and nothing here he can do but sign in: the one sentence and the one button, the
                // home header's «تسجيل الدخول» ([signInFromGuest]). No «احفظ صور…» to invite a save the door refuses, and no
                // «تصفح معرض الأفكار» to send him back to the gallery he came from (the review of fixI, 24 Nov 2026).
                if (!SignedIn.isIn) {
                  return AppEmptyState(
                    icon: Icons.lock_outline,
                    title: kSignInToUseAccount,
                    actionLabel: kSignInLabel,
                    onAction: () => signInFromGuest(context),
                  );
                }
                return AppEmptyState(
                  icon: Icons.collections_bookmark_outlined,
                  title: 'لا توجد دفاتر بعد',
                  message: 'احفظ صور الأعمال التي تعجبك من معرض الأفكار، '
                      'ثم أرسل الدفتر كله في طلب واحد.',
                  actionLabel: 'تصفح معرض الأفكار',
                  onAction: _browse,
                );
              }

              return GridView.builder(
                padding: EdgeInsets.fromLTRB(
                  HomeStyle.pagePaddingH,
                  12.h,
                  HomeStyle.pagePaddingH,
                  24.h,
                ),
                gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 2,
                  mainAxisSpacing: 12.h,
                  crossAxisSpacing: 12.w,
                  // Taller than square: the cover is square and the two lines
                  // of label sit under it rather than over it, because a book
                  // is identified by its name and a scrim would bury it.
                  childAspectRatio: 0.82,
                ),
                itemCount: books.length,
                itemBuilder: (BuildContext ctx, int index) =>
                    EntranceAnimation(
                  index: index,
                  horizontal: false,
                  child: _BookCard(
                    book: books[index],
                    onTap: () => _open(books[index]),
                  ),
                ),
              );
            },
          ),
        ),
      ),
    );
  }
}

class _BookCard extends StatelessWidget {
  const _BookCard({required this.book, required this.onTap});

  final Ideabook book;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return PressableCard(
      onTap: onTap,
      scale: 0.97,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Expanded(
            child: ClipRRect(
              borderRadius: BorderRadius.circular(14.r),
              child: book.coverUrl.isEmpty
                  ? Container(
                      color: AppTheme.tint.withValues(alpha: 0.5),
                      alignment: Alignment.center,
                      child: Icon(
                        Icons.collections_bookmark_outlined,
                        size: 30.r,
                        color: AppTheme.accent,
                      ),
                    )
                  : LayoutBuilder(
                      builder:
                          (BuildContext ctx, BoxConstraints constraints) =>
                              RemoteImage(
                        url: book.coverUrl,
                        width: constraints.maxWidth,
                        height: constraints.maxHeight,
                        fallbackIcon: Icons.collections_bookmark_outlined,
                      ),
                    ),
            ),
          ),
          SizedBox(height: 6.h),
          Text(
            book.title,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 13.r,
              fontWeight: FontWeight.bold,
              color: AppTheme.textPrimary,
            ),
          ),
          Text(
            book.isEmpty ? 'فارغ' : photosCount(book.count),
            style: AppTheme.caption,
          ),
        ],
      ),
    );
  }
}

/// Asks for a book name. Returns `null` when dismissed.
///
/// Shared with the rename flow — the two differ only in what is already in the
/// field, and one dialog means they cannot drift apart.
Future<String?> showIdeabookTitleDialog(
  BuildContext context, {
  String? initial,
}) {
  return showIdeaTextPrompt(
    context,
    title: initial == null ? 'دفتر جديد' : 'إعادة تسمية الدفتر',
    hint: 'مثلا: تشطيب الدور الأرضي',
    initial: initial ?? Ideabook.defaultTitle,
    maxLength: kMaxIdeabookTitleLength,
  );
}

/// One short piece of text, asked for in a dialog. `null` when dismissed.
///
/// Both places this feature asks for text go through here — the book's name and
/// the note on a saved photo — for a reason that is not just tidiness.
///
/// The controller is owned by the dialog's own [State] and disposed in its
/// `dispose`. The obvious alternative, creating one at the call site and
/// hanging `.whenComplete(controller.dispose)` off `showDialog`, **crashes**:
/// that future completes the instant `Navigator.pop` runs, while the route is
/// still playing its exit transition and the `TextField` is still mounted and
/// still listening — so the disposal trips
/// `'_dependents.isEmpty': is not true` and takes the screen down. Verified on
/// device, not reasoned about. Tying the controller to the element's lifetime
/// is what makes the ordering correct rather than lucky.
Future<String?> showIdeaTextPrompt(
  BuildContext context, {
  required String title,
  required String hint,
  String initial = '',
  required int maxLength,
  int maxLines = 1,
}) {
  return showDialog<String>(
    context: context,
    builder: (BuildContext ctx) => _IdeaTextPrompt(
      title: title,
      hint: hint,
      initial: initial,
      maxLength: maxLength,
      maxLines: maxLines,
    ),
  );
}

class _IdeaTextPrompt extends StatefulWidget {
  const _IdeaTextPrompt({
    required this.title,
    required this.hint,
    required this.initial,
    required this.maxLength,
    required this.maxLines,
  });

  final String title;
  final String hint;
  final String initial;
  final int maxLength;
  final int maxLines;

  @override
  State<_IdeaTextPrompt> createState() => _IdeaTextPromptState();
}

class _IdeaTextPromptState extends State<_IdeaTextPrompt> {
  late final TextEditingController _controller =
      TextEditingController(text: widget.initial);

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _submit() => Navigator.of(context).pop(_controller.text);

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: AlertDialog(
        title: Text(
          widget.title,
          style: TextStyle(
            fontSize: 16.r,
            fontWeight: FontWeight.bold,
            color: AppTheme.accent,
          ),
        ),
        content: TextField(
          controller: _controller,
          autofocus: true,
          maxLines: widget.maxLines,
          maxLength: widget.maxLength,
          textAlign: TextAlign.right,
          style: TextStyle(fontSize: 14.r, color: AppTheme.textPrimary),
          decoration: InputDecoration(hintText: widget.hint),
          // Only a single-line field gets a submit action; on a multi-line one
          // the return key is a newline.
          onSubmitted: widget.maxLines == 1 ? (_) => _submit() : null,
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('إلغاء'),
          ),
          TextButton(onPressed: _submit, child: const Text('حفظ')),
        ],
      ),
    );
  }
}
