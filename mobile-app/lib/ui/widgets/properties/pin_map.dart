import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:latlong2/latlong.dart';

import '../../../data/properties/maps_config.dart';
import '../../../styles/app_theme.dart';

/// A map with one pin the author places by hand.
///
/// The address search above it is the fast path — type, pick, done — but in
/// this market most plots have no address yet and the author is standing on
/// one. Tapping the map drops the pin there; tapping again moves it. That is
/// the whole interaction: no drag handles, no confirm step, because a pin that
/// can always be moved by one more tap needs neither.
///
/// Pure Dart on top of Mapbox's raster tiles — `flutter_map` draws them, the
/// same public token the site uses fetches them, and no native SDK, key
/// file or manifest entry is involved. See [MapsConfig] for why that trade
/// was made and why it still holds.
class PinMap extends StatefulWidget {
  const PinMap({
    super.key,
    required this.lat,
    required this.lng,
    required this.enabled,
    required this.onPinned,
    this.height,
  });

  final double? lat;
  final double? lng;
  final bool enabled;
  final void Function(double lat, double lng) onPinned;
  final double? height;

  @override
  State<PinMap> createState() => _PinMapState();
}

class _PinMapState extends State<PinMap> {
  final MapController _controller = MapController();
  bool _ready = false;

  bool get _hasPin => MapsConfig.insideKingdom(widget.lat, widget.lng);

  LatLng get _center => _hasPin
      ? LatLng(widget.lat!, widget.lng!)
      : const LatLng(MapsConfig.defaultLat, MapsConfig.defaultLng);

  @override
  void didUpdateWidget(PinMap old) {
    super.didUpdateWidget(old);
    // A suggestion picked above moves the pin from outside; follow it. A tap
    // on the map itself also lands here, harmlessly re-centring on the pin.
    if (_ready && _hasPin && (old.lat != widget.lat || old.lng != widget.lng)) {
      final double zoom = _controller.zoom < 14 ? 15 : _controller.zoom;
      _controller.move(LatLng(widget.lat!, widget.lng!), zoom);
    }
  }

  void _onTap(TapPosition _, LatLng point) {
    if (!widget.enabled) return;
    if (!MapsConfig.insideKingdom(point.latitude, point.longitude)) return;
    widget.onPinned(point.latitude, point.longitude);
  }

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(14.r),
      child: SizedBox(
        height: widget.height ?? 220.h,
        child: Stack(
          children: <Widget>[
            FlutterMap(
              mapController: _controller,
              options: MapOptions(
                center: _center,
                zoom: _hasPin ? 15 : 5.2,
                minZoom: 4,
                maxZoom: 18,
                onTap: _onTap,
                onMapReady: () => _ready = true,
                interactiveFlags:
                    widget.enabled ? InteractiveFlag.all : InteractiveFlag.none,
              ),
              children: <Widget>[
                TileLayer(
                  urlTemplate: MapsConfig.tileUrlTemplate,
                  userAgentPackageName: 'com.mokawlon78.real_state',
                  tileSize: 512,
                  zoomOffset: -1,
                  maxNativeZoom: 18,
                ),
                if (_hasPin)
                  MarkerLayer(
                    markers: <Marker>[
                      Marker(
                        point: LatLng(widget.lat!, widget.lng!),
                        width: 40,
                        height: 40,
                        anchorPos: AnchorPos.align(AnchorAlign.top),
                        builder: (_) => Icon(
                          Icons.location_on,
                          size: 40,
                          color: AppTheme.accent,
                          shadows: const <Shadow>[
                            Shadow(color: Colors.black38, blurRadius: 6),
                          ],
                        ),
                      ),
                    ],
                  ),
              ],
            ),
            Positioned(
              bottom: 8.h,
              right: 8.w,
              left: 8.w,
              child: IgnorePointer(
                child: Container(
                  padding:
                      EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: .92),
                    borderRadius: BorderRadius.circular(10.r),
                  ),
                  child: Text(
                    _hasPin
                        ? 'اضغط في مكان آخر لنقل الدبوس'
                        : 'اضغط على الخريطة لتحديد موقع العقار',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 11.5.r, color: AppTheme.textPrimary),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
