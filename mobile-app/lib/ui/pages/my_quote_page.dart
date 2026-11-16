// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/project_card.dart' show projectCardPlace, projectCardTitle, projectPriceSentence;
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:real_state/ui/widgets/request/project_site_map_card.dart';

/// «عرضي على هذا المشروع»: the contractor's own quote on one project, on a page of its own.
///
/// The owner, 16 Nov 2026, first-hand: «for the contrator when they open the project page they see the project details
/// … with a card that have the user request details at the end, you have to remove this cards and instead [of] the
/// button edit your offer you add display your offer that opened the contractor offer and the edit button is there».
/// So the project page shows the project only, its bar says how the quote stands and opens this page («تفاصيل عرضك»),
/// and everything about the quote lives here: its status, price and words, the customer's counter-price and the site
/// visit, the commission, the chat, the plan and the rating once hired, «سحب العرض» while it waits, and «تعديل عرضك»
/// in the bar fixed at the bottom.
///
/// The quote is [ApplicationsSection]'s contractor side, unchanged: the same read (the contractor's own quote, once),
/// the same writes, the same refusals. Read again when the page is shown again and when a push is heard.
class MyQuotePage extends StatefulWidget {
  const MyQuotePage({super.key, required this.askedService, this.fromProject = false});

  final AskedService askedService;

  /// Opened from the project's own page: its strip goes back to it rather than opening it a second time.
  final bool fromProject;

  @override
  State<MyQuotePage> createState() => _MyQuotePageState();
}

class _MyQuotePageState extends State<MyQuotePage> with ReadsAgainWhenShown<MyQuotePage> {
  final ValueNotifier<QuoteBarDoor?> _bar = ValueNotifier<QuoteBarDoor?>(null);
  final ValueNotifier<int> _reads = ValueNotifier<int>(0);

  @override
  Future<void> readAgain() async => _reads.value++;

  @override
  void dispose() {
    _bar.dispose();
    _reads.dispose();
    super.dispose();
  }

  void _openProject() {
    if (widget.fromProject) {
      Navigator.of(context).maybePop();
      return;
    }
    final UsersCubit users = context.read<UsersCubit>();
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<UsersCubit>.value(
          value: users,
          child: FullAskedServcePoge(askedService: widget.askedService),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: kProjectPageGround,
      appBar: AppTheme.appBar(context, 'عرضي على هذا المشروع'),
      bottomNavigationBar: ValueListenableBuilder<QuoteBarDoor?>(
        valueListenable: _bar,
        builder: (BuildContext context, QuoteBarDoor? door, Widget? _) {
          if (door == null || (door.apply == null && door.withdraw == null)) return const SizedBox.shrink();
          return _editBar(door.mine != null, door.apply, door.withdraw);
        },
      ),
      body: ListView(
        padding: EdgeInsets.only(bottom: 16.h),
        children: <Widget>[
          _projectStrip(),
          // «موقع المشروع», once the customer accepted this quote (16 Nov 2026): the server tells the hired contractor alone.
          ProjectSiteMapCard(askedService: widget.askedService),
          ApplicationsSection(
            askedService: widget.askedService,
            quoteBar: _bar,
            readsAgain: _reads,
            withdrawHere: true,
            onLifecycleChanged: () {
              if (mounted) setState(() {});
            },
          ),
        ],
      ),
    );
  }

  /// The project the quote is on: its first photo, its title and its place. A tap goes to the project.
  Widget _projectStrip() {
    final AskedService s = widget.askedService;
    final String photo = s.images.isNotEmpty ? s.images.first : s.coverPhoto;
    final String place = projectCardPlace(s);
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
      child: Material(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16.r),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          key: const ValueKey<String>('myQuoteProject'),
          onTap: _openProject,
          child: Padding(
            padding: EdgeInsets.all(10.r),
            child: Row(
              children: <Widget>[
                ClipRRect(
                  borderRadius: BorderRadius.circular(12.r),
                  child: photo.isEmpty
                      ? Container(
                          width: 56.r,
                          height: 56.r,
                          color: AppTheme.accent,
                          child: Icon(Icons.home_repair_service, color: Colors.white, size: 24.r),
                        )
                      : RemoteImage(url: photo, width: 56.r, height: 56.r),
                ),
                SizedBox(width: 12.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        projectCardTitle(s),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.w800, color: AppTheme.textPrimary),
                      ),
                      if (place.isNotEmpty)
                        Text(place,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
                      // The customer's budget beside the project, to read the quote against (design C).
                      Text('ميزانية العميل: ${projectPriceSentence(s) ?? 'بدون ميزانية'}',
                          key: const ValueKey<String>('myQuoteBudget'),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w700, color: AppTheme.accent)),
                      Text('عرض المشروع',
                          style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: AppTheme.accent)),
                    ],
                  ),
                ),
                Icon(Icons.chevron_right, size: 22.r, color: AppTheme.textFaint),
              ],
            ),
          ),
        ),
      ),
    );
  }

  /// «تعديل عرضك» (or «تقديم عرض سعر», for a quote not filed yet), fixed at the screen's bottom, and «سحب العرض»
  /// beside it while the quote can still be withdrawn (design C, 16 Nov 2026).
  Widget _editBar(bool applied, VoidCallback? apply, VoidCallback? withdraw) {
    return Container(
      key: const ValueKey<String>('myQuoteBar'),
      decoration: BoxDecoration(
        color: Colors.white,
        boxShadow: <BoxShadow>[
          BoxShadow(color: Colors.black.withValues(alpha: 0.08), blurRadius: 12, offset: const Offset(0, -2)),
        ],
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 10.h),
          child: SizedBox(
            height: 48.h,
            child: Row(
              children: <Widget>[
                if (apply != null)
                  Expanded(
                    flex: 3,
                    child: ElevatedButton.icon(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppTheme.accent,
                        foregroundColor: Colors.white,
                        elevation: 0,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14.r)),
                      ),
                      onPressed: apply,
                      icon: Icon(applied ? Icons.edit : Icons.send, size: 17.r),
                      label: Text(applied ? 'تعديل عرضك' : 'تقديم عرض سعر',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold, color: Colors.white)),
                    ),
                  ),
                if (apply != null && withdraw != null) SizedBox(width: 8.w),
                if (withdraw != null)
                  Expanded(
                    flex: 2,
                    child: OutlinedButton.icon(
                      key: const ValueKey<String>('myQuoteWithdraw'),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: Colors.red.shade700,
                        side: BorderSide(color: Colors.red.shade200),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14.r)),
                      ),
                      onPressed: withdraw,
                      icon: Icon(Icons.undo, size: 16.r),
                      label: Text('سحب العرض',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold)),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
