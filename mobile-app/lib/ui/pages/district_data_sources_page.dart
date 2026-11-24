// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/properties/district_geo.dart';
import '../../shared.dart' show openExternalUri;
import '../../styles/app_theme.dart';

/// Where the district outlines and centres come from, and under which licence: one row per source, as the asset names
/// them (`assets/places/district_geo.json`, `sources`), so the page cannot say what the data does not rest on.
///
/// The licences ask for it: OpenStreetMap's (ODbL) for the credit and for saying the data is available under the
/// licence, Who's On First's for a link to its licence page. Reachable from the legal rows of «حسابي», guests included.
class DistrictDataSourcesPage extends StatelessWidget {
  const DistrictDataSourcesPage({super.key});

  /// The licence the district data as a whole is offered under (share-alike on the OpenStreetMap part).
  static const String odblUrl = 'https://opendatacommons.org/licenses/odbl/1-0/';

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'مصادر بيانات الأحياء'),
      body: SafeArea(
        top: false,
        // Read when the page opens, not at start-up (a local asset, read once per run).
        child: FutureBuilder<DistrictGeoData>(
          future: DistrictGeo.ensureLoaded(),
          builder: (BuildContext context, AsyncSnapshot<DistrictGeoData> snap) {
            final List<DistrictSource> sources = snap.data?.sources ?? const <DistrictSource>[];
            return ListView(
              padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 32.h),
              children: <Widget>[
                Text(
                  'حدود الأحياء ومواقعها في التطبيق مأخوذة من بيانات مفتوحة. هذه مصادرها وتراخيصها.',
                  style: TextStyle(fontSize: 14.r, height: 1.7, color: AppTheme.textPrimary),
                ),
                SizedBox(height: 8.h),
                Text(
                  'بيانات الأحياء متاحة بموجب رخصة قاعدة البيانات المفتوحة (ODbL).',
                  key: const ValueKey<String>('districtDataOdbl'),
                  style: TextStyle(fontSize: 13.r, height: 1.7, color: AppTheme.textSecondary),
                ),
                SizedBox(height: 4.h),
                _link(context, 'نص الرخصة', odblUrl),
                SizedBox(height: 12.h),
                if (sources.isEmpty && snap.connectionState != ConnectionState.waiting)
                  Text('تعذّر عرض قائمة المصادر', style: TextStyle(fontSize: 13.r, color: AppTheme.textFaint)),
                for (final DistrictSource s in sources) _sourceCard(context, s),
              ],
            );
          },
        ),
      ),
    );
  }

  Widget _sourceCard(BuildContext context, DistrictSource s) {
    return Container(
      key: ValueKey<String>('districtSource-${s.id}'),
      margin: EdgeInsets.only(bottom: 10.h),
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: AppTheme.card,
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(s.name, style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
          SizedBox(height: 4.h),
          Text('الترخيص: ${s.licence}', style: TextStyle(fontSize: 12.5.r, color: AppTheme.textSecondary)),
          SizedBox(height: 2.h),
          Text(s.credit, style: TextStyle(fontSize: 12.5.r, color: AppTheme.textSecondary)),
          _link(context, s.url, s.url),
        ],
      ),
    );
  }

  Widget _link(BuildContext context, String label, String url) {
    return Directionality(
      textDirection: TextDirection.ltr,
      child: Align(
        alignment: AlignmentDirectional.centerStart,
        child: TextButton(
          style: TextButton.styleFrom(padding: EdgeInsets.zero, minimumSize: Size(0, 32.h), alignment: Alignment.centerLeft),
          onPressed: () => openExternalUri(context, Uri.parse(url), failureMessage: 'تعذر فتح الرابط على هذا الجهاز'),
          child: Text(label, style: TextStyle(fontSize: 12.r, color: AppTheme.accent)),
        ),
      ),
    );
  }
}
