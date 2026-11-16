// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/asked_service_model.dart';
import '../../../data/properties/maps_config.dart';
import '../../../shared.dart' show openExternalUri;
import '../../../styles/app_theme.dart';
import '../home/remote_image.dart';
import '../properties/location_picker.dart' show propertyMapsUrl;

/// «موقع المشروع», to the contractor whose offer was accepted (the owner, 16 Nov 2026, first-hand: «the location should be
/// available only after the offer accepted and the location should be displayed by a mapbox card with the details and
/// location address below it»).
///
/// The server decides who: D2 carries the pin and the maps link to the contractor with a live hire on the project and to
/// nobody else, so a project that has neither draws nothing. The map is a Mapbox static picture with the pin (as a
/// property's page draws its own: cached, falls back, no map SDK), opening the real map on a tap; under it the city, the
/// district, the customer's notes on getting there, and «افتح في الخرائط».
class ProjectSiteMapCard extends StatelessWidget {
  const ProjectSiteMapCard({super.key, required this.askedService, this.margin});

  final AskedService askedService;
  final EdgeInsetsGeometry? margin;

  @override
  Widget build(BuildContext context) {
    final AskedService s = askedService;
    if (!s.hasSiteLocation) return const SizedBox.shrink();
    final String mapsUrl = propertyMapsUrl(locationUrl: s.locationUrl, lat: s.lat, lng: s.lng);
    final bool drawsMap = MapsConfig.configured && MapsConfig.insideKingdom(s.lat, s.lng);
    final Object? notes = s.specs['accessNotes'];
    final String access = notes is String ? notes.trim() : '';
    void open() => openExternalUri(context, Uri.parse(mapsUrl), failureMessage: 'تعذر فتح الخرائط على هذا الجهاز');

    return Container(
      key: const ValueKey<String>('projectSiteMapCard'),
      margin: margin ?? EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: AppTheme.cardDecoration,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(children: <Widget>[
            Icon(Icons.location_on_outlined, size: 18.r, color: AppTheme.accent),
            SizedBox(width: 6.w),
            Expanded(
              child: Text('موقع المشروع',
                  style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.w800, color: AppTheme.textPrimary)),
            ),
          ]),
          SizedBox(height: 2.h),
          Text('يظهر لك لأن العميل قبل عرضك',
              style: TextStyle(fontSize: 11.5.r, color: AppTheme.textSecondary)),
          if (drawsMap) ...<Widget>[
            SizedBox(height: 10.h),
            ClipRRect(
              key: const ValueKey<String>('projectSiteMap'),
              borderRadius: BorderRadius.circular(12.r),
              child: Stack(children: <Widget>[
                LayoutBuilder(
                  builder: (BuildContext ctx, BoxConstraints box) => RemoteImage(
                    url: MapsConfig.staticMapUrl(lat: s.lat!, lng: s.lng!),
                    width: box.maxWidth,
                    height: 160.h,
                    fit: BoxFit.cover,
                    fallbackIcon: Icons.map_outlined,
                  ),
                ),
                Positioned.fill(
                  child: Material(
                    color: Colors.transparent,
                    child: InkWell(onTap: mapsUrl.isEmpty ? null : open),
                  ),
                ),
              ]),
            ),
          ],
          SizedBox(height: 10.h),
          _line(Icons.location_city_outlined, 'المدينة', s.locationLabel),
          if (s.districtName.trim().isNotEmpty) _line(Icons.signpost_outlined, 'الحي', s.districtName.trim()),
          if (access.isNotEmpty) _line(Icons.directions_outlined, 'ملاحظات الوصول', access),
          if (mapsUrl.isNotEmpty) ...<Widget>[
            SizedBox(height: 8.h),
            SizedBox(
              height: 42.h,
              child: OutlinedButton.icon(
                key: const ValueKey<String>('projectSiteOpenMaps'),
                onPressed: open,
                icon: Icon(Icons.map_outlined, size: 18.r, color: AppTheme.accent),
                label: Text('افتح في الخرائط',
                    style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: AppTheme.accent)),
                style: OutlinedButton.styleFrom(
                  side: BorderSide(color: AppTheme.accent.withValues(alpha: 0.5)),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _line(IconData icon, String label, String value) => Padding(
        padding: EdgeInsets.symmetric(vertical: 3.h),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Icon(icon, size: 15.r, color: AppTheme.textFaint),
            SizedBox(width: 6.w),
            SizedBox(
              width: 92.w,
              child: Text(label, style: TextStyle(fontSize: 12.5.r, color: AppTheme.textSecondary)),
            ),
            Expanded(
              child: Text(value,
                  style: TextStyle(fontSize: 12.5.r, height: 1.5, fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
            ),
          ],
        ),
      );
}
