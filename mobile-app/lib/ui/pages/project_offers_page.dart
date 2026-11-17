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

/// The project page's door to this page, where «تم العثور على مقاول» was (the owner, 17 Nov 2026, first-hand: «make a
/// button call it see all the offers to this project»).
const String kAllOffersButton = 'عرض كل العروض على هذا المشروع';

/// This page's title.
const String kProjectOffersTitle = 'العروض على هذا المشروع';

/// «العروض على هذا المشروع»: every offer on one of the customer's own projects, on a page of its own.
///
/// The owner, 17 Nov 2026, first-hand: «make a new page for the offers and when the user press show all the offers make
/// a new page for the offers and show the user all the offers instead of them being in the bottom of the project details
/// page». So the project page draws no offers: its [kAllOffersButton] opens this page, and so does a notice about an
/// offer (`opensProjectOffers`). No «مقارنة العروض» here either («remove the offers comparison card», the same ask).
///
/// The offers are [ApplicationsSection]'s customer side, unchanged: the same read (D11, fifty a page, «عروض أقدم» for
/// the rest), the same order and marks, the same writes (accept, reject, a counter-price, a site visit, a message) and
/// the same refusals. The hire's own cards (its completion, its cancel, the review and the payment plan) stay on the
/// project page ([ApplicationsSection.drawsHire]). Read again when the page is shown again and when a push is heard.
class ProjectOffersPage extends StatefulWidget {
  const ProjectOffersPage({super.key, required this.askedService, this.fromProject = false});

  final AskedService askedService;

  /// Opened from the project's own page: its strip goes back to it rather than opening it a second time.
  final bool fromProject;

  @override
  State<ProjectOffersPage> createState() => _ProjectOffersPageState();
}

class _ProjectOffersPageState extends State<ProjectOffersPage> with ReadsAgainWhenShown<ProjectOffersPage> {
  final ValueNotifier<int> _reads = ValueNotifier<int>(0);

  @override
  Future<void> readAgain() async => _reads.value++;

  @override
  void dispose() {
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
      appBar: AppTheme.appBar(context, kProjectOffersTitle),
      body: ListView(
        key: const ValueKey<String>('projectOffersList'),
        padding: EdgeInsets.only(bottom: 16.h),
        children: <Widget>[
          ProjectStrip(
            askedService: widget.askedService,
            budgetLabel: 'ميزانيتك',
            onTap: _openProject,
            tapKey: const ValueKey<String>('projectOffersProject'),
          ),
          // An acceptance here moves the project on (open → قيد التنفيذ); the project page draws that when shown again.
          ApplicationsSection(
            askedService: widget.askedService,
            readsAgain: _reads,
            drawsHire: false,
          ),
        ],
      ),
    );
  }
}
