// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/api_config.dart';
import '../../logic/properties_cubit/properties_cubit.dart';
import '../../logic/sponsored_cubit/sponsored_cubit.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../styles/app_theme.dart';
import '../widgets/moderator_elevation.dart';
import 'ad_queue_api_page.dart';
import 'complaint_queue_api_page.dart';
import 'listing_queue_api_page.dart';
import 'property_queue_api_page.dart';
import 'request_queue_api_page.dart';
import 'complaints_admin_page.dart';
import 'reports_admin_page.dart';
import 'listings_admin_page.dart';
import 'projects_admin_page.dart';
import 'properties_admin_page.dart';
import 'sponsored_admin_page.dart';
import 'verification_admin_page.dart';
import 'report_queue_api_page.dart';
import 'verification_queue_api_page.dart';

/// The الإدارة tab: one place holding every moderation queue.
///
/// The tab used to *be* the sponsored-ads queue, because that was the only
/// queue with a screen. Reports and verification escalations existed as
/// collections a moderator could reach only through the Firebase console —
/// which in practice meant the App-Store-facing commitment ("reported content
/// handled within 24 hours") and the "final approval is a human act" half of
/// verification both depended on somebody remembering to open a website.
///
/// A hub of three doors rather than three tabs inside the tab: each queue is a
/// full screen with its own filters and refresh, and nesting them would bury
/// the two new ones behind the one that already worked.
///
/// ON THE API BUILD every queue reaches the API: the sponsored adverts (I10,
/// I11), the properties (G13, G14), the projects (D20, D21), the marketplace
/// (H10, H11), the complaints (Q7–Q9), the reports (O2, O3) and verification
/// (P4–P6, V3) — the seven `/admin/*` serves.
class AdminHubPage extends StatelessWidget {
  const AdminHubPage({super.key, this.onApi});

  /// Which build's doors to draw; the build's own when not given.
  final bool? onApi;

  void _push(BuildContext context, Widget page) {
    // The queues live under the hub's providers: the sponsored queue needs its
    // cubit, and the reports and complaints queues resolve accounts through
    // the users cubit.
    final SponsoredCubit sponsored = context.read<SponsoredCubit>();
    final PropertiesCubit properties = context.read<PropertiesCubit>();
    final UsersCubit users = context.read<UsersCubit>();
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<SponsoredCubit>.value(value: sponsored),
            BlocProvider<PropertiesCubit>.value(value: properties),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: page,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    // The second factor, in front of every door at once rather than on each of
    // them. Nothing behind this renders — or reads — until a TOTP code has been
    // accepted; see `ModeratorGate`.
    return ModeratorGate(child: _hub(context));
  }

  Widget _hub(BuildContext context) {
    if (onApi ?? ApiConfig.enabled) {
      return Scaffold(
        backgroundColor: AppTheme.surface,
        appBar: AppTheme.appBar(context, 'الإدارة', showBack: false),
        body: SafeArea(
          child: ListView(
            padding: EdgeInsets.all(16.r),
            children: <Widget>[
              _door(
                context,
                icon: Icons.campaign_outlined,
                title: 'الإعلانات الممولة',
                subtitle: 'مراجعة واعتماد الإعلانات قبل ظهورها',
                page: const AdQueueApiPage(),
              ),
              _door(
                context,
                icon: Icons.home_work_outlined,
                title: 'العقارات',
                subtitle: 'مراجعة واعتماد إعلانات العقارات قبل نشرها',
                page: const PropertyQueueApiPage(),
              ),
              _door(
                context,
                icon: Icons.work_outline,
                title: 'المشاريع',
                subtitle: 'مراجعة واعتماد طلبات العملاء قبل نشرها',
                page: const RequestQueueApiPage(),
              ),
              _door(
                context,
                icon: Icons.storefront_outlined,
                title: 'سوق المواد والمعدات',
                subtitle: 'مراجعة واعتماد العروض قبل نشرها',
                page: const ListingQueueApiPage(),
              ),
              // Above البلاغات, as on the Firebase build: this one carries a
              // published deadline.
              _door(
                context,
                icon: Icons.gavel_outlined,
                title: 'الشكاوى',
                subtitle: 'سجل الشكاوى الرسمي — رد خلال يوم عمل، إغلاق خلال ٥ أيام',
                page: const ComplaintQueueApiPage(),
              ),
              _door(
                context,
                icon: Icons.flag_outlined,
                title: 'البلاغات',
                subtitle: 'بلاغات المستخدمين عن المحتوى المخالف',
                page: const ReportQueueApiPage(),
              ),
              _door(
                context,
                icon: Icons.verified_user_outlined,
                title: 'طلبات التوثيق',
                subtitle: 'الطلبات التي تحتاج مراجعة بشرية',
                page: const VerificationQueueApiPage(),
              ),
            ],
          ),
        ),
      );
    }
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'الإدارة', showBack: false),
      body: SafeArea(
        child: ListView(
          padding: EdgeInsets.all(16.r),
          children: <Widget>[
            _door(
              context,
              icon: Icons.campaign_outlined,
              title: 'الإعلانات الممولة',
              subtitle: 'مراجعة واعتماد الإعلانات قبل ظهورها',
              page: const SponsoredAdminPage(),
            ),
            _door(
              context,
              icon: Icons.home_work_outlined,
              title: 'العقارات',
              subtitle: 'مراجعة واعتماد إعلانات العقارات قبل نشرها',
              page: const PropertiesAdminPage(),
            ),
            // Projects sit beside properties because they are the same job:
            // both are user-written content published to strangers, and both
            // now wait for an admin before they are.
            _door(
              context,
              icon: Icons.work_outline,
              title: 'المشاريع',
              subtitle: 'مراجعة واعتماد طلبات العملاء قبل نشرها',
              page: const ProjectsAdminPage(),
            ),
            _door(
              context,
              icon: Icons.storefront_outlined,
              title: 'سوق المواد والمعدات',
              subtitle: 'مراجعة واعتماد العروض قبل نشرها',
              page: const ListingsAdminPage(),
            ),
            // First, and above البلاغات, because this one carries a published
            // deadline: the procedure on the complaints page commits the
            // platform to a first response within one business day, and
            // المادة الثامنة obliges the register to record the action taken
            // and how long processing took.
            _door(
              context,
              icon: Icons.gavel_outlined,
              title: 'الشكاوى',
              subtitle: 'سجل الشكاوى الرسمي — رد خلال يوم عمل، إغلاق خلال ٥ أيام',
              page: const ComplaintsAdminPage(),
            ),
            _door(
              context,
              icon: Icons.flag_outlined,
              title: 'البلاغات',
              subtitle: 'بلاغات المستخدمين عن المحتوى المخالف',
              page: const ReportsAdminPage(),
            ),
            _door(
              context,
              icon: Icons.verified_user_outlined,
              title: 'طلبات التوثيق',
              subtitle: 'الطلبات التي تحتاج مراجعة بشرية',
              page: const VerificationAdminPage(),
            ),
          ],
        ),
      ),
    );
  }

  Widget _door(
    BuildContext context, {
    required IconData icon,
    required String title,
    required String subtitle,
    required Widget page,
  }) {
    return Container(
      margin: EdgeInsets.only(bottom: 12.h),
      decoration: AppTheme.cardDecoration,
      clipBehavior: Clip.antiAlias,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: () => _push(context, page),
          child: Padding(
            padding: EdgeInsets.all(16.r),
            child: Row(
              children: <Widget>[
                Container(
                  width: 44.r,
                  height: 44.r,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: AppTheme.tint,
                    borderRadius: BorderRadius.circular(12.r),
                  ),
                  child: Icon(icon, size: 22.r, color: AppTheme.accent),
                ),
                SizedBox(width: 12.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(title,
                          style: AppTheme.title.copyWith(fontSize: 14.r)),
                      SizedBox(height: 3.h),
                      Text(subtitle,
                          style: AppTheme.caption, textAlign: TextAlign.right),
                    ],
                  ),
                ),
                Icon(Icons.chevron_left, size: 22.r, color: AppTheme.accent),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
