// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:real_state/data/mod_cancel_words.dart' show kModCancelOwnerLine;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/asked_service_status.dart';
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
/// Drawn as design C (the owner, 17 Nov 2026, first-hand: «do C», after «for the orffers page 1-remove the card on top
/// that shows the project details becuase the user already knows , and on the top the sorkting and add the best rated ,
/// and remove the lines to the right and the buttons belwo should be way better than that»): no project card on top; the
/// count and one «ترتيب» button (with «الأفضل تقييماً») at the very top; the offers one after another, with no line
/// down their side; each with its contractor's stars, «قبول» beside the price and a row of icons at its end.
///
/// The offers are [ApplicationsSection]'s customer side: the same read (D11, fifty a page, «عروض أقدم» for the rest),
/// the same marks, the same writes (accept, reject, a counter-price, a site visit, a message) and the same refusals. The
/// hire's own cards (its completion, its cancel, the review and the payment plan) stay on the project page
/// ([ApplicationsSection.drawsHire]). Read again when the page is shown again and when a push is heard.
class ProjectOffersPage extends StatefulWidget {
  const ProjectOffersPage({super.key, required this.askedService, this.focusContractorId = '', this.focusApplicationId = ''});

  final AskedService askedService;

  /// Opened from a conversation's «عرض المقاول» (the chat's offer row, 17 Nov 2026): that contractor's offer, scrolled into
  /// view and marked ([ApplicationsSection.focusContractorId]). '' from anywhere else.
  final String focusContractorId;

  /// Opened from a notice about one offer (its `applicationId`): that offer, scrolled into view and marked
  /// ([ApplicationsSection.focusApplicationId]). '' from anywhere else, and for a notice that names none.
  final String focusApplicationId;

  @override
  State<ProjectOffersPage> createState() => _ProjectOffersPageState();
}

class _ProjectOffersPageState extends State<ProjectOffersPage> with ReadsAgainWhenShown<ProjectOffersPage> {
  final ValueNotifier<int> _reads = ValueNotifier<int>(0);

  /// Shown again, or a push heard while it is on screen: the project's own state first (a moderator's takedown or cancel, a hire, a
  /// cancel on another phone: [UsersCubit.refreshProjectState]), so the page swaps the offers for the takedown line the moment the
  /// project is hidden and not on the next visit; then the offers, read again.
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

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: kProjectPageGround,
      appBar: AppTheme.appBar(context, kProjectOffersTitle),
      body: ListView(
        key: const ValueKey<String>('projectOffersList'),
        padding: EdgeInsets.only(bottom: 16.h),
        children: <Widget>[
          // A project a report's takedown hid (0511: D10 reads it to its owner) has offers nobody can act on: no list, no buttons, only
          // why. Nothing here opens it (a notice opens its page, the chat's offer row draws nothing); this is the floor under a stale route.
          if (widget.askedService.takenDown)
            Padding(
              key: const ValueKey<String>('projectOffersTakenDown'),
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Align(alignment: AlignmentDirectional.centerStart, child: takenDownProjectPill(widget.askedService)),
                  // A moderator's cancel says what happened, in the words of the customer's notice (N3); a report's takedown has its pill only.
                  if (widget.askedService.cancelledByModerator)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Text(
                        kModCancelOwnerLine,
                        key: const ValueKey<String>('projectOffersModCancelLine'),
                        style: TextStyle(fontSize: 13.r, height: 1.5, color: AppTheme.textSecondary),
                      ),
                    ),
                ],
              ),
            )
          else
            // An acceptance here moves the project on (open → قيد التنفيذ); the project page draws that when shown again.
            ApplicationsSection(
              askedService: widget.askedService,
              readsAgain: _reads,
              drawsHire: false,
              focusContractorId: widget.focusContractorId,
              focusApplicationId: widget.focusApplicationId,
            ),
        ],
      ),
    );
  }
}
