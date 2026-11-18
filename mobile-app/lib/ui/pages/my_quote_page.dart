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
import 'package:real_state/ui/widgets/project_strip.dart';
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
/// Top to bottom (the owner, 17 Nov 2026, first-hand: «the map card put it in the bottom of that page», «open the
/// conversation card in that page should be in the top», «second card»): the project's card, «فتح المحادثة» once the
/// customer accepted the quote, the quote, its plan and its rating, and «موقع المشروع» last.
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

  /// The quote AND its project: a hire of another quote lands while this page is open (a push, or coming back to it), and a
  /// project read before it still says «open». Without the project's own state the page drew «تعديل عرضك» on a quote the
  /// hire had turned out (the owner, 18 Nov 2026).
  @override
  Future<void> readAgain() async {
    _reads.value++;
    await _readProject();
  }

  @override
  void initState() {
    super.initState();
    // Opened from the project's own page, the row is as that page last read it; from «عروضي», a notice or a chat it was read
    // a moment ago.
    if (widget.fromProject) _readProject();
  }

  /// The project's state, folded into the row this page and its section draw from (as the project page's `_loadWhole` does).
  /// A board row only (an address and no customer); a failed read leaves the row as it is.
  Future<void> _readProject() async {
    final AskedService p = widget.askedService;
    if (p.apiId.isEmpty || p.customerPhone.isNotEmpty) return;
    try {
      final AskedService? whole = await context.read<UsersCubit>().loadBoardProject(p.apiId);
      if (!mounted || whole == null) return;
      if (whole.status == p.status && whole.cancelledAt == p.cancelledAt) return;
      setState(() {
        p
          ..status = whole.status
          ..cancelledAt = whole.cancelledAt;
      });
    } catch (_) {
      // The quote's own read still ran; the project keeps the state it had.
    }
  }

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
          ProjectStrip(
            askedService: widget.askedService,
            budgetLabel: 'ميزانية العميل',
            onTap: _openProject,
            tapKey: const ValueKey<String>('myQuoteProject'),
            budgetKey: const ValueKey<String>('myQuoteBudget'),
          ),
          // The quote, with «فتح المحادثة» first once it was accepted: the page's second card (17 Nov 2026).
          ApplicationsSection(
            askedService: widget.askedService,
            quoteBar: _bar,
            readsAgain: _reads,
            withdrawHere: true,
            onLifecycleChanged: () {
              if (mounted) setState(() {});
            },
          ),
          // «موقع المشروع», once the customer accepted this quote (16 Nov 2026): the server tells the hired contractor alone.
          // The page's last card (the owner, 17 Nov 2026, first-hand: «the map card put it in the bottom of that page»).
          ProjectSiteMapCard(askedService: widget.askedService),
        ],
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
