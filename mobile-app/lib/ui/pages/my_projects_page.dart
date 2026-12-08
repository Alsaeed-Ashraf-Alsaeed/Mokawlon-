// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../styles/app_theme.dart';
import '../widgets/hides_while_scrolling_down.dart';
import 'my_requests_page.dart';

/// «مشاريعي»: the customer's own published projects, with a way back, and «أضف مشروع» floating over them. It was a Scaffold built inline in the
/// profile's `_openMyProjects`; a screen of its own so the button can know where the list stands (pathwalk item 51, the owner on 27 Nov 2026:
/// «51-fix it»).
///
/// «أضف مشروع», where the bar's centre button was (the owner, 16 Nov 2026, first-hand: «in my projects … add a button to add a project instead
/// of the one that we will delete it»): floating, as «عقاراتي»'s «إضافة عقار» is, and the page's one way to a new project, so its empty list
/// offers no second one. The same form as «اطلب تنفيذ خدمة أو مشروع» ([onAdd]); a project sent from it joins this list at once
/// (`UsersCubit.uploadAskedService`).
///
/// The button leaves while the list scrolls DOWN and is back when it scrolls up or ends, as «عقاراتي»'s does: mid-scroll it sat over a card's
/// bottom row. The list is [MyRequestsPage]'s, so the page lends its controller to the button's wrapper ([MyRequestsPage.scrollController]) and
/// tells it when the list changes with no scroll, a search narrowing it or a filter swapping it for the empty state, where a button that
/// stays hidden would leave the page with no way to a first project ([MyRequestsPage.listStand]).
class MyProjectsPage extends StatefulWidget {
  const MyProjectsPage({super.key, this.onAdd});

  /// «أضف مشروع»: the door to the request form, which the account's page and a push naming the reader's projects both hand over (the review
  /// of C1b, L-1: the push's route had no button). Null for an account that cannot publish a project (a contractor's): no button, and the
  /// list keeps its plain gap under the last card.
  final VoidCallback? onAdd;

  @override
  State<MyProjectsPage> createState() => _MyProjectsPageState();
}

class _MyProjectsPageState extends State<MyProjectsPage> {
  final ScrollController _scroll = ScrollController();
  final ValueNotifier<Object?> _stand = ValueNotifier<Object?>(null);

  @override
  void dispose() {
    _stand.dispose();
    _scroll.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      // Untitled: the page's own «مشاريعي» header says it.
      appBar: AppTheme.appBar(context, ''),
      floatingActionButton: widget.onAdd == null
          ? null
          : HidesWhileScrollingDown(
              key: const ValueKey<String>('myProjectsAddButton'),
              controller: _scroll,
              listChanged: _stand,
              child: FloatingActionButton.extended(
                key: const ValueKey<String>('myProjectsAdd'),
                heroTag: 'addMyProject',
                backgroundColor: AppTheme.accent,
                onPressed: widget.onAdd,
                icon: Icon(Icons.add, size: 20.r, color: Colors.white),
                label: Text(
                  'أضف مشروع',
                  style: TextStyle(fontSize: 13.r, color: Colors.white, fontWeight: FontWeight.bold),
                ),
              ),
            ),
      body: MyRequestsPage(onlyMine: true, scrollController: _scroll, listStand: _stand),
    );
  }
}
