// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/data/web_services/users_firestore/chat_firestore.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';

import '../../main.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../../styles/my_style.dart';
import '../widgets/home/animations.dart';
import '../widgets/moderation/moderation_menu.dart';

/// One product, in full.
///
/// Rewritten. The previous version pinned itself to a `800.h` box holding a
/// `450.h` image above a `400.h` details column — 850 of 800 — so on a real
/// device the details were pushed off the bottom and the page rendered as an
/// almost empty green screen. It also carried three separate blocks of
/// commented-out contact rows left over from earlier attempts.
///
/// Now: a scrollable page that sizes to its content, with the contact actions
/// pinned to the bottom where they can always be reached.
class FullGoodPage extends StatelessWidget {
  const FullGoodPage({Key? key, required this.good}) : super(key: key);

  final GoodModel good;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            Expanded(
              child: SingleChildScrollView(
                padding: EdgeInsets.only(bottom: 16.h),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _header(context),
                    FadeSlideIn(child: _titleAndPrice()),
                    FadeSlideIn(
                      delay: const Duration(milliseconds: 80),
                      child: _detailsCard(),
                    ),
                  ],
                ),
              ),
            ),
            if (!isGuestUser) _GoodContactBar(good: good),
          ],
        ),
      ),
    );
  }

  Widget _header(BuildContext context) {
    return Stack(
      children: [
        SizedBox(
          height: 300.h,
          width: double.infinity,
          // A finite width: RemoteImage turns this into a cache size with
          // `toInt()`, and `double.infinity.toInt()` throws "Unsupported
          // operation: Infinity or NaN", which took the whole header down.
          child: RemoteImage(
            url: good.imagesUrl,
            width: 400.w,
            height: 300.h,
            fit: BoxFit.cover,
            backgroundColor: Colors.grey.shade300,
          ),
        ),
        // The back and report controls float directly on the photo. Their
        // translucent black discs disappear against a bright or white-topped
        // image, so a short scrim goes under them.
        Positioned(
          top: 0,
          left: 0,
          right: 0,
          height: 96.h,
          child: IgnorePointer(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: <Color>[
                    Colors.black.withValues(alpha: 0.32),
                    Colors.transparent,
                  ],
                ),
              ),
            ),
          ),
        ),
        PositionedDirectional(
          top: 10.h,
          start: 12.w,
          child: InkWell(
            onTap: () => Navigator.of(context).pop(),
            customBorder: const CircleBorder(),
            child: CircleAvatar(
              radius: 20.r,
              backgroundColor: Colors.black.withValues(alpha: 0.45),
              child: Icon(Icons.arrow_back, size: 22.r, color: Colors.white),
            ),
          ),
        ),
        // Share, floating beside the moderation menu. Same WhatsApp forward
        // the contractor profile and the sponsored ads carry: a listing gets
        // sold by being sent to whoever was asking around for one.
        PositionedDirectional(
          top: 14.h,
          end: 60.w,
          child: InkWell(
            onTap: () => _share(context),
            customBorder: const CircleBorder(),
            child: CircleAvatar(
              radius: 20.r,
              backgroundColor: Colors.black.withValues(alpha: 0.45),
              child:
                  Icon(Icons.share_outlined, size: 18.r, color: Colors.white),
            ),
          ),
        ),
        // Report/block, mirroring the back button on the other side. This page
        // has no AppBar, so the Guideline 1.2 actions get the same floating
        // treatment rather than a bar added just to hold them.
        PositionedDirectional(
          top: 10.h,
          end: 8.w,
          // radius 24 (48pt across), not the back button's 20: a
          // PopupMenuButton carries a 48pt minimum tap target and overflows a
          // smaller parent.
          child: CircleAvatar(
            radius: 24.r,
            backgroundColor: Colors.black.withValues(alpha: 0.45),
            child: ModerationMenu(
              authorPhone: good.phone,
              authorName: good.user,
              kind: ReportedContentKind.good,
              contentId: good.date,
              contentSummary: '${good.name} — ${good.comment}',
              onBlocked: () => Navigator.of(context).maybePop(),
              // On the dark disc, as the share button is.
              iconColor: Colors.white,
            ),
          ),
        ),
        if (good.wasLargeEquipment)
          PositionedDirectional(
            // Cleared below the moderation button, which now occupies the
            // top-end corner.
            top: 58.h,
            end: 14.w,
            child: Container(
              padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 5.h),
              decoration: BoxDecoration(
                color: MyStyles.c2,
                borderRadius: BorderRadius.circular(20.r),
              ),
              child: Text(
                'متاح للتأجير',
                style: TextStyle(
                  fontSize: 12.r,
                  color: Colors.white,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
          ),
      ],
    );
  }

  /// Forwards the listing as a WhatsApp message. Composed from the document
  /// alone — no read, no write, nothing the page does not already show.
  Future<void> _share(BuildContext context) async {
    final List<String> lines = <String>['معروض من تطبيق مقاولون:', ''];
    lines.add(good.name);
    if (good.price.trim().isNotEmpty) {
      lines.add('السعر: ${good.price.trim()} ريال');
    }
    final String? city = good.location;
    if (city != null && city.trim().isNotEmpty && city.trim() != 'الكل') {
      lines.add('المنطقة: ${city.trim()}');
    }
    if (good.phone.trim().isNotEmpty) {
      lines.add('للتواصل: ${good.phone.trim()}');
    }

    await openExternalUri(
      context,
      whatsAppShareUri(message: lines.join('\n')),
      failureMessage: 'تعذر فتح واتساب، تأكد من تثبيته',
    );
  }

  /// The name and the price, on a sheet that rides up over the bottom of the
  /// photo.
  ///
  /// Was a flat white card with no border and no shadow, sitting on a white
  /// page: nothing separated it from the page or from the details card below,
  /// so the whole screen read as loose text under a picture. Lifting it over
  /// the image is also what gives the photo an end — it previously ran to a
  /// hard horizontal edge with the content starting a gap below it.
  Widget _titleAndPrice() {
    return Container(
      transform: Matrix4.translationValues(0, -22.h, 0),
      margin: EdgeInsets.fromLTRB(14.w, 0, 14.w, 0),
      padding: EdgeInsets.all(16.r),
      decoration: AppTheme.cardDecoration,
      // `start` is the right edge here. It said `end` from when the app had no
      // locale and resolved LTR — see the `locale:` note in `main.dart`.
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            good.name,
            textAlign: TextAlign.right,
            textDirection: TextDirection.rtl,
            style: TextStyle(
              fontSize: 18.r,
              fontWeight: FontWeight.bold,
              color: Colors.black87,
            ),
          ),
          SizedBox(height: 10.h),
          _price(),
        ],
      ),
    );
  }

  /// Price is stored as free text — some rows hold '00', some hold words — so
  /// an unusable value is labelled rather than printed as if it were a number.
  Widget _price() {
    final String raw = good.price.trim();
    final double? value = double.tryParse(raw);
    if (value == null || value <= 0) {
      return Text(
        'السعر عند الطلب',
        style: TextStyle(fontSize: 14.r, color: Colors.black45),
      );
    }
    // Amount first, currency after — logical order, so RTL reads "١٢٠ ريال
    // سعودي" from the right.
    return Row(
      mainAxisAlignment: MainAxisAlignment.start,
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        Text(
          raw,
          style: TextStyle(
            fontSize: 26.r,
            fontWeight: FontWeight.bold,
            color: MyStyles.c2,
          ),
        ),
        SizedBox(width: 4.w),
        Text(
          ' ريال سعودي',
          style: TextStyle(fontSize: 13.r, color: MyStyles.c2),
        ),
      ],
    );
  }

  Widget _detailsCard() {
    // Lifted, to close the gap the title sheet's upward shift opens under it:
    // that sheet is moved by `transform`, which relocates the paint and not
    // the layout, so the space it used to occupy is still reserved below it.
    //
    // This was `margin: EdgeInsets.fromLTRB(14.w, -10.h, 14.w, 0)`, and a
    // negative margin is one of the few things `Container` refuses outright —
    // `'margin == null || margin.isNonNegative': is not true`. It threw while
    // *building*, so it was not a cosmetic slip: every product in the
    // marketplace opened onto the red error screen instead of its own page.
    return Transform.translate(
      offset: Offset(0, -10.h),
      child: Container(
        margin: EdgeInsets.symmetric(horizontal: 14.w),
        padding: EdgeInsets.all(16.r),
        decoration: AppTheme.cardDecoration,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Container(
                  padding: EdgeInsets.all(6.r),
                  decoration: BoxDecoration(
                    color: AppTheme.tint.withValues(alpha: 0.55),
                    borderRadius: BorderRadius.circular(9.r),
                  ),
                  child: Icon(Icons.info_outline,
                      size: 15.r, color: AppTheme.accent),
                ),
                SizedBox(width: 8.w),
                Expanded(
                  child: Text(
                    'التفاصيل',
                    style: TextStyle(
                      fontSize: 14.r,
                      fontWeight: FontWeight.bold,
                      color: AppTheme.textPrimary,
                    ),
                  ),
                ),
              ],
            ),
            SizedBox(height: 14.h),
            _detailRow(Icons.person_outline, 'البائع', good.user),
            if ((good.location ?? '').isNotEmpty)
              _detailRow(Icons.place_outlined, 'المكان', good.location!),
            _detailRow(
              Icons.event_outlined,
              'التاريخ',
              good.date.length >= 16 ? good.date.substring(0, 16) : good.date,
            ),
            if (good.comment.trim().isNotEmpty) ...[
              Divider(height: 22.h, color: AppTheme.divider),
              // Named. Unlabelled, the seller's own paragraph read as a stray
              // line of text hanging off the bottom of the fact rows.
              Text(
                'وصف البائع',
                textAlign: TextAlign.right,
                textDirection: TextDirection.rtl,
                style: TextStyle(
                  fontSize: 12.r,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.textSecondary,
                ),
              ),
              SizedBox(height: 6.h),
              Text(
                good.comment,
                textAlign: TextAlign.right,
                textDirection: TextDirection.rtl,
                style: TextStyle(
                  fontSize: 14.r,
                  color: Colors.black87,
                  height: 1.6,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _detailRow(IconData icon, String label, String value) {
    return Padding(
      padding: EdgeInsets.only(bottom: 10.h),
      // Icon and label lead, the value fills what is left — so RTL reads
      // icon, label, value from the right.
      child: Row(
        mainAxisAlignment: MainAxisAlignment.start,
        children: [
          Icon(icon, size: 17.r, color: Colors.black38),
          SizedBox(width: 6.w),
          Text(
            label,
            style: TextStyle(fontSize: 13.r, color: Colors.black45),
          ),
          SizedBox(width: 10.w),
          Expanded(
            child: Text(
              value,
              textAlign: TextAlign.right,
              textDirection: TextDirection.rtl,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 14.r, color: Colors.black87),
            ),
          ),
        ],
      ),
    );
  }
}

/// The pinned contact actions, and the notification they raise.
///
/// Split out of [FullGoodPage] — which is stateless — because "has this visit
/// already told the seller?" is state, and without it a buyer who taps call and
/// then WhatsApp would ping the seller twice for one approach.
class _GoodContactBar extends StatefulWidget {
  const _GoodContactBar({required this.good});

  final GoodModel good;

  @override
  State<_GoodContactBar> createState() => _GoodContactBarState();
}

class _GoodContactBarState extends State<_GoodContactBar> {
  bool _announced = false;

  /// True while [_message] is opening the thread.
  bool _opening = false;

  GoodModel get good => widget.good;

  /// Tells the seller that somebody opened a contact channel about this good.
  ///
  /// This is the event `NotificationType.goodInterest` was defined for and
  /// which nothing ever raised — a seller had no way at all to learn that a
  /// buyer had reached out through the app.
  ///
  /// Fire-and-forget: opening the dialler must not wait on a Firestore write.
  void _announceInterest() {
    if (_announced || isGuestUser) return;

    final UsersCubit usersCubit = context.read<UsersCubit>();
    final UserModel? me = usersCubit.currentUserModel;
    if (me == null) return;

    // A seller browsing their own listing is not a lead.
    if (good.phone.isEmpty || good.phone == me.phone) return;

    _announced = true;
    context.read<NotificationsCubit>().sendEvent(
          recipientPhone: good.phone,
          event: NotificationEvents.goodInterest(
            interestedName: me.name,
            interestedPhone: me.phone,
            goodName: good.name,
            ownerPhone: good.phone,
            goodDate: good.date,
          ),
        );
  }

  /// Announces the lead, then opens the external app.
  void _contact(Uri uri, String failureMessage) {
    _announceInterest();
    openExternalUri(context, uri, failureMessage: failureMessage);
  }

  /// Opens the in-app conversation with the seller.
  ///
  /// The listing used to offer `tel:` and WhatsApp and nothing else, so buying
  /// anything meant leaving for another app — see the note on `_contactBar` in
  /// `each_worker_page.dart` for what App Review made of that. The same
  /// deterministic thread id as everywhere else, so a question about a good and
  /// a later conversation about a project are one thread.
  Future<void> _message() async {
    if (isGuestUser) {
      showAlertToast('الرجاء تسجيل الدخول لمراسلة البائع', context);
      return;
    }
    final NavigatorState navigator = Navigator.of(context);
    final ChatCubit chatCubit = BlocProvider.of<ChatCubit>(context);
    final UserModel? me = context.read<UsersCubit>().currentUserModel;
    final String myPhone = me?.phone ?? userPhone ?? '';
    if (myPhone.isEmpty || myPhone == good.phone) return;

    _announceInterest();
    setState(() => _opening = true);
    try {
      final String chatId = await ChatFirestore().openThread(
        myPhone: myPhone,
        myName: me?.name ?? 'مشتري',
        otherPhone: good.phone,
        otherName: good.user,
        projectSummary: good.name,
      );
      if (!mounted) return;
      await navigator.push(
        MaterialPageRoute<void>(
          builder: (_) => BlocProvider<ChatCubit>.value(
            value: chatCubit,
            child: ChatRoomPage(
              chatId: chatId,
              myPhone: myPhone,
              otherPhone: good.phone,
              otherName: good.user,
            ),
          ),
        ),
      );
    } catch (_) {
      if (!mounted) return;
      showAlertToast('تعذر فتح المحادثة، حاول مرة أخرى', context);
    } finally {
      if (mounted) setState(() => _opening = false);
    }
  }

  /// Replaces the call / WhatsApp pair once the seller marks the listing sold.
  ///
  /// States it plainly rather than greying the buttons out: a disabled button
  /// invites a tap and explains nothing, and the buyer's next question — "is
  /// there another one?" — is better answered by sending them back to the feed
  /// than by a control that does nothing.
  Widget _soldNotice(BuildContext context) {
    const Color amber = Color(0xFFB07A05);
    return Row(
      children: [
        Icon(Icons.remove_shopping_cart_outlined, size: 20.r, color: amber),
        SizedBox(width: 10.w),
        Expanded(
          child: Text(
            'تم بيع هذا المنتج ولم يعد متاحًا',
            textAlign: TextAlign.right,
            style: TextStyle(
              fontSize: 13.r,
              color: amber,
              fontWeight: FontWeight.bold,
            ),
          ),
        ),
        TextButton(
          onPressed: () => Navigator.of(context).maybePop(),
          child: Text('تصفح غيره',
              style: TextStyle(fontSize: 13.r, color: MyStyles.c2)),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.fromLTRB(
        14.w,
        10.h,
        14.w,
        10.h + MediaQuery.of(context).padding.bottom,
      ),
      decoration: BoxDecoration(
        color: Colors.white,
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.08),
            blurRadius: 8,
            offset: const Offset(0, -2),
          ),
        ],
      ),
      // A sold listing offers no way to contact the seller. Leaving the buttons
      // live is the actual cost of not having this flag: the buyer places the
      // call, and the seller takes it, to discover the thing went weeks ago.
      // The page still renders in full — what it sold for is useful — it simply
      // stops inviting a call about it.
      child: !good.isAvailable
          ? _soldNotice(context)
          : Row(
              children: [
                Expanded(
                  child: SizedBox(
                    height: 48.h,
                    child: ElevatedButton.icon(
                      onPressed: _opening ? null : _message,
                      icon: _opening
                          ? SizedBox(
                              width: 18.r,
                              height: 18.r,
                              child: const CircularProgressIndicator(
                                strokeWidth: 2,
                                valueColor:
                                    AlwaysStoppedAnimation<Color>(Colors.white),
                              ),
                            )
                          : Icon(Icons.forum_outlined,
                              size: 18.r, color: Colors.white),
                      label: Text(
                        'مراسلة البائع',
                        style: TextStyle(
                          fontSize: 14.r,
                          color: Colors.white,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      style: ElevatedButton.styleFrom(
                        elevation: 0,
                        backgroundColor: MyStyles.c2,
                        disabledBackgroundColor:
                            MyStyles.c2.withValues(alpha: 0.6),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12.r),
                        ),
                      ),
                    ),
                  ),
                ),
                SizedBox(width: 10.w),
                _externalButton(
                  icon: Icons.phone,
                  tooltip: 'اتصال',
                  onPressed: () => _contact(
                    Uri.parse('tel:${good.phone}'),
                    'تعذر فتح تطبيق الهاتف على هذا الجهاز',
                  ),
                ),
                SizedBox(width: 8.w),
                _externalButton(
                  icon: Icons.chat,
                  tooltip: 'واتساب',
                  onPressed: () => _contact(
                    whatsAppUri(
                      phone: good.phone,
                      message:
                          'مرحبا، أتواصل معك بخصوص ${good.name} عبر منصة مقاولون',
                    ),
                    'تعذر فتح الواتساب على هذا الجهاز',
                  ),
                ),
              ],
            ),
    );
  }

  /// One of the two square, secondary buttons that leave the app.
  Widget _externalButton({
    required IconData icon,
    required String tooltip,
    required VoidCallback onPressed,
  }) {
    return SizedBox(
      width: 48.w,
      height: 48.h,
      child: Tooltip(
        message: tooltip,
        child: OutlinedButton(
          onPressed: onPressed,
          style: OutlinedButton.styleFrom(
            padding: EdgeInsets.zero,
            side: BorderSide(color: MyStyles.c2),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12.r),
            ),
          ),
          child: Icon(icon, size: 20.r, color: MyStyles.c2),
        ),
      ),
    );
  }
}
