// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/project_offers_page.dart';
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/moderation/project_page_routes.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';

/// The project page's door once somebody is hired, where [kAllOffersButton] was, and this page's title (the owner, 17 Nov
/// 2026, first-hand: «show all the offers buttons should move to show the accepted offer»).
const String kAcceptedOfferButton = 'العرض المقبول';

/// Whether the customer's [project] has somebody hired on it, as its state says: the work going on, finished, or cancelled
/// after the hire (0390). The project page's door is then [kAcceptedOfferButton].
///
/// MOD-CANCEL (MC-APP-PROJECT): a cancel no longer says a hire stood. A project a MODERATOR cancelled ([AskedService.cancelledByModerator])
/// may have had only pending offers, so its cancel time is no sign of one, and the row is hidden besides (no offers door is drawn on it).
bool projectHasHire(AskedService project) =>
    project.isInProgress || project.isCompleted || (project.isCancelled && !project.cancelledByModerator);

/// «العرض المقبول»: the offer the customer accepted on one of their projects, alone, on a page of its own.
///
/// The owner, 17 Nov 2026, first-hand: «show all the offers buttons should move to show the accepted offer , that when pressed
/// the button opens the accepted offer card with the status accepted and going with a hint start messaging the contractor».
/// So: a band with how the offer stands («مقبول - جارٍ», later «مقبول - مكتمل» or «ملغي»), the hint «ابدأ مراسلة المقاول
/// لترتيب بدء العمل» and «مراسلة المقاول» (the project's conversation, the one the hire opened); the hired offer's card as the
/// offers page draws it (design C, «الملف» at its end); and a small link to every offer on the project
/// ([ProjectOffersPage]).
///
/// [ApplicationsSection.hiredOnly]: the same read as the offers page (D11's first page, which names the hired quote wherever
/// it sits), no read of its own. Read again when the page is shown again and when a push is heard.
class AcceptedOfferPage extends StatefulWidget {
  const AcceptedOfferPage({super.key, required this.askedService});

  final AskedService askedService;

  @override
  State<AcceptedOfferPage> createState() => _AcceptedOfferPageState();
}

class _AcceptedOfferPageState extends State<AcceptedOfferPage> with ReadsAgainWhenShown<AcceptedOfferPage> {
  final ValueNotifier<int> _reads = ValueNotifier<int>(0);

  /// The project's state first (finished or cancelled since, in the chat or on another phone: the band and the rating
  /// answer it), then the hired offer ([UsersCubit.refreshProjectState]).
  @override
  Future<void> readAgain() async {
    final bool moved = await BlocProvider.of<UsersCubit>(context).refreshProjectState(widget.askedService);
    if (!mounted) return;
    if (moved) setState(() {});
    _reads.value++;
  }

  @override
  void dispose() {
    _reads.dispose();
    super.dispose();
  }

  Future<void> _openAllOffers() async {
    final UsersCubit users = BlocProvider.of<UsersCubit>(context);
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<UsersCubit>.value(
          value: users,
          child: OpenedFromProjectPage(projectId: OpenedFromProjectPage.of(context), child: ProjectOffersPage(askedService: widget.askedService)),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: kProjectPageGround,
      appBar: AppTheme.appBar(context, kAcceptedOfferButton),
      body: ListView(
        key: const ValueKey<String>('acceptedOfferList'),
        padding: EdgeInsets.only(bottom: 20.h),
        children: <Widget>[
          ApplicationsSection(
            askedService: widget.askedService,
            readsAgain: _reads,
            drawsHire: false,
            hiredOnly: true,
          ),
          Padding(
            padding: EdgeInsets.fromLTRB(16.w, 4.h, 16.w, 0),
            child: Center(
              child: TextButton.icon(
                key: const ValueKey<String>('acceptedOfferAllOffers'),
                onPressed: _openAllOffers,
                icon: Icon(Icons.local_offer_outlined, size: 16.r, color: AppTheme.accent),
                label: Text(
                  kAllOffersButton,
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.w600, color: AppTheme.accent),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
