// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/properties/maps_config.dart';
import '../../../shared.dart' show openExternalUri;
import '../../../styles/app_theme.dart';
import '../home/remote_image.dart';
import 'pin_map.dart';

/// A saved location, shown (pathwalk F28, 23 Nov 2026: «no map on the page»; the owner: «the whole map thing has to work
/// perfectly»): a picture of the pin, and a tap that opens the map itself, read-only, in Arabic.
///
/// ## Why a picture first
///
/// A live map on a page that is mostly text is a GPU surface, a style download and a gesture fight with the scroll, on
/// the phones this ships to (mid-range Android, Saudi mobile networks). So nothing of the SDK is built until the reader
/// asks: the page paints a Mapbox Static Images picture of the pin (one cached image, through [RemoteImage], like every
/// photograph here; satellite, so it has no Latin place names to be wrong in an Arabic page, see
/// [MapsConfig.staticMapUrl]), and «عرض الخريطة» opens [SavedLocationMapPage]. A device that cannot draw the map (no
/// GPU support, [MapsConfig.canRenderMaps]) opens the pin in the maps app instead.
///
/// Draws nothing without a token or for a point outside the Kingdom, as the picture always did.
class SavedLocationMap extends StatelessWidget {
  const SavedLocationMap({
    super.key,
    required this.lat,
    required this.lng,
    this.mapsUrl = '',
    this.subject = 'العقار',
    this.title,
    this.zoom = 16,
    this.margin,
    this.height,
  });

  final double? lat;
  final double? lng;

  /// The link the maps app opens (`propertyMapsUrl`): the pasted one, else one built from the pin; '' for none.
  final String mapsUrl;

  /// What the pin marks: «العقار» or «المشروع».
  final String subject;

  /// Words laid on the picture and heading the map it opens, where the default «موقع <subject>» is not what the pin
  /// says: «الموقع المطلوب» for a «مطلوب» advert, whose pin is where the author is looking, not a plot. Null: no label
  /// on the picture (the card around it already has a heading) and «موقع <subject>» on the page.
  final String? title;

  /// How close the picture is. 16, a street, for something that stands somewhere; 13, a district, for a wanted advert.
  final double zoom;
  final EdgeInsetsGeometry? margin;
  final double? height;

  @override
  Widget build(BuildContext context) {
    if (!MapsConfig.configured || !MapsConfig.insideKingdom(lat, lng)) return const SizedBox.shrink();
    final double la = lat!, ln = lng!;
    final bool live = MapsConfig.canRenderMaps;

    void open() {
      if (live) {
        Navigator.of(context).push(MaterialPageRoute<void>(
          builder: (BuildContext ctx) => SavedLocationMapPage(
            lat: la,
            lng: ln,
            mapsUrl: mapsUrl,
            subject: subject,
            title: title,
            pinZoom: zoom < 15 ? zoom : 15,
          ),
        ));
      } else if (mapsUrl.isNotEmpty) {
        openExternalUri(context, Uri.parse(mapsUrl), failureMessage: 'تعذر فتح الخرائط على هذا الجهاز');
      }
    }

    return Padding(
      padding: margin ?? EdgeInsets.only(top: 10.h),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(12.r),
        child: Stack(children: <Widget>[
          LayoutBuilder(
            builder: (BuildContext ctx, BoxConstraints box) {
              final double h = height ?? 160.h;
              // An unbounded width (a horizontal scroller) has no box to ask the picture for: its widest.
              final double w = box.maxWidth.isFinite ? box.maxWidth : 640;
              return RemoteImage(
                // Asked at the box's own proportions, so `cover` crops nothing: the picture carries Mapbox's wordmark at
                // its bottom-left and its attribution at its bottom-right, and both must stay whole (Mapbox's terms).
                url: MapsConfig.staticMapUrl(
                  lat: la,
                  lng: ln,
                  zoom: zoom.round(),
                  width: w.round().clamp(200, 640),
                  height: h.round().clamp(100, 640),
                ),
                width: w,
                height: h,
                fit: BoxFit.cover,
                fallbackIcon: Icons.map_outlined,
              );
            },
          ),
          // The whole picture is the button: a picture of a map invites a tap, and answering it with nothing is worse
          // than not drawing it.
          Positioned.fill(
            child: Material(
              color: Colors.transparent,
              child: InkWell(
                key: const ValueKey<String>('savedLocationOpen'),
                onTap: live || mapsUrl.isNotEmpty ? open : null,
              ),
            ),
          ),
          if (title != null)
            PositionedDirectional(
              top: 8.h,
              start: 8.w,
              child: IgnorePointer(
                child: Container(
                  key: const ValueKey<String>('savedLocationTitle'),
                  padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 5.h),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: .94),
                    borderRadius: BorderRadius.circular(20.r),
                  ),
                  child: Text(title!,
                      style: TextStyle(fontSize: 11.5.r, fontWeight: FontWeight.w700, color: AppTheme.textPrimary)),
                ),
              ),
            ),
          // At the TOP: the picture's own wordmark and attribution are on its bottom edge and nothing of ours covers them.
          if (live)
            PositionedDirectional(
              top: 8.h,
              end: 8.w,
              child: IgnorePointer(
                child: Container(
                  padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 5.h),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: .94),
                    borderRadius: BorderRadius.circular(20.r),
                  ),
                  child: Row(mainAxisSize: MainAxisSize.min, children: <Widget>[
                    Icon(Icons.open_in_full, size: 14.r, color: AppTheme.accent),
                    SizedBox(width: 5.w),
                    Text('عرض الخريطة',
                        style: TextStyle(fontSize: 11.5.r, fontWeight: FontWeight.w700, color: AppTheme.accent)),
                  ]),
                ),
              ),
            ),
        ]),
      ),
    );
  }
}

/// The saved location as a page: the native map in Arabic, on its pin, that pans and zooms and places nothing.
class SavedLocationMapPage extends StatelessWidget {
  const SavedLocationMapPage({
    super.key,
    required this.lat,
    required this.lng,
    this.mapsUrl = '',
    this.subject = 'العقار',
    this.title,
    this.pinZoom = 15,
  });

  final double lat;
  final double lng;
  final String mapsUrl;
  final String subject;
  final String? title;
  final double pinZoom;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppBar(
        backgroundColor: AppTheme.surface,
        elevation: 0.5,
        foregroundColor: AppTheme.textPrimary,
        title: Text(title ?? 'موقع $subject', style: TextStyle(fontSize: 16.r, fontWeight: FontWeight.bold)),
        actions: <Widget>[
          if (mapsUrl.isNotEmpty)
            TextButton(
              key: const ValueKey<String>('savedLocationExternal'),
              onPressed: () => openExternalUri(context, Uri.parse(mapsUrl),
                  failureMessage: 'تعذر فتح الخرائط على هذا الجهاز'),
              child: Text('افتح في الخرائط',
                  style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: AppTheme.accent)),
            ),
        ],
      ),
      body: PinMap(
        lat: lat,
        lng: lng,
        enabled: true,
        readOnly: true,
        fullScreen: true,
        subject: subject,
        pinZoom: pinZoom,
        mapKey: 'saved-location-map',
        onPinned: (double a, double b) => false,
      ),
    );
  }
}
