// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
// `hide`, not a bare import: the package exports its own `Settings` and
// `Size`, which collide with Firestore's `Settings` and dart:ui's `Size`.
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart'
    hide Settings, Size;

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
/// Drawn by the Mapbox Maps SDK on the same Standard style the website uses,
/// so the map the author places a pin on and the map a buyer finds it on are
/// the same map. See [MapsConfig] for why the raster-tile design this replaced
/// could not stay.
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
  /// The camera this map opens on — see the note at its use.
  late final CameraViewportState _opening = CameraViewportState(
    center: _center,
    zoom: _hasPin ? 15 : 4.6,
    pitch: 0,
  );

  MapboxMap? _map;
  PointAnnotationManager? _pins;
  PointAnnotation? _pin;
  Uint8List? _icon;

  bool get _hasPin => MapsConfig.insideKingdom(widget.lat, widget.lng);

  Point get _center => _hasPin
      ? Point(coordinates: Position(widget.lng!, widget.lat!))
      : Point(
          coordinates: Position(MapsConfig.defaultLng, MapsConfig.defaultLat),
        );

  @override
  void didUpdateWidget(PinMap old) {
    super.didUpdateWidget(old);
    // A suggestion picked above moves the pin from outside; follow it. A tap
    // on the map itself also lands here, harmlessly re-centring on the pin.
    if (old.lat != widget.lat || old.lng != widget.lng) {
      _syncPin(recentre: true);
    }
  }

  Future<void> _onMapCreated(MapboxMap map) async {
    _map = map;
    // The scale bar is noise on a 220dp map, and the compass has nothing to
    // report while rotation is off.
    await map.scaleBar.updateSettings(ScaleBarSettings(enabled: false));
    await map.compass.updateSettings(CompassSettings(enabled: false));
    await map.attribution.updateSettings(
      AttributionSettings(marginBottom: 4, marginLeft: 4),
    );
    await map.gestures.updateSettings(
      GesturesSettings(
        // Read-only when the form is submitting: a map that pans while the
        // write is in flight invites a second tap on a pin already sent.
        scrollEnabled: widget.enabled,
        pinchToZoomEnabled: widget.enabled,
        doubleTapToZoomInEnabled: widget.enabled,
        quickZoomEnabled: widget.enabled,
        // Flat and north-up. This map is for placing one point accurately;
        // tilt and rotation only make that harder, and the 3D view belongs on
        // the browse map where the reader is looking around rather than aiming.
        rotateEnabled: false,
        pitchEnabled: false,
      ),
    );
    map.addInteraction(
      TapInteraction.onMap((MapContentGestureContext ctx) {
        if (!widget.enabled) return;
        final double lat = ctx.point.coordinates.lat.toDouble();
        final double lng = ctx.point.coordinates.lng.toDouble();
        // Outside the Kingdom `firestore.rules` refuses the write, so refusing
        // the pin here is the same rule said early enough to be useful.
        if (!MapsConfig.insideKingdom(lat, lng)) return;
        widget.onPinned(lat, lng);
      }),
    );
  }

  Future<void> _onStyleLoaded(StyleLoadedEventData _) async {
    final MapboxMap? map = _map;
    if (map == null) return;
    _pins ??= await map.annotations.createPointAnnotationManager();
    await _syncPin(recentre: false);
  }

  /// Draws, moves or removes the single marker, and optionally follows it.
  Future<void> _syncPin({required bool recentre}) async {
    final PointAnnotationManager? pins = _pins;
    final MapboxMap? map = _map;
    if (pins == null || map == null) return;

    if (!_hasPin) {
      if (_pin != null) {
        await pins.deleteAll();
        _pin = null;
      }
      return;
    }

    final Point at = Point(coordinates: Position(widget.lng!, widget.lat!));
    final Uint8List icon = _icon ??= await _pinIcon();
    // The SDK has no "move annotation" that is cheaper than replacing it, and
    // a stale marker left beside a new one is worse than a redraw.
    await pins.deleteAll();
    _pin = await pins.create(
      PointAnnotationOptions(
        geometry: at,
        image: icon,
        iconSize: 1,
        // The glyph's point is at its bottom edge, so the anchor has to be the
        // bottom too — anchored centre, the pin marks a spot half its own
        // height north of the one the author tapped.
        iconAnchor: IconAnchor.BOTTOM,
      ),
    );
    if (recentre) {
      final CameraState cam = await map.getCameraState();
      await map.flyTo(
        CameraOptions(center: at, zoom: cam.zoom < 14 ? 15 : cam.zoom),
        MapAnimationOptions(duration: 450),
      );
    }
  }

  /// The marker, drawn at runtime rather than shipped as an asset.
  ///
  /// `Icons.location_on` is referenced as a const [IconData] so the icon-font
  /// tree-shaker keeps its glyph in the release build — the release font is
  /// cut to 2% of its size, and an icon reached only through a variable is
  /// exactly what gets cut.
  Future<Uint8List> _pinIcon() async {
    const IconData glyph = Icons.location_on;
    final double dpr = MediaQuery.maybeDevicePixelRatioOf(context) ?? 3;
    final double size = 44 * dpr;

    final ui.PictureRecorder recorder = ui.PictureRecorder();
    final Canvas canvas = Canvas(recorder);
    final TextPainter painter = TextPainter(textDirection: TextDirection.ltr)
      ..text = TextSpan(
        text: String.fromCharCode(glyph.codePoint),
        style: TextStyle(
          fontSize: size,
          fontFamily: glyph.fontFamily,
          package: glyph.fontPackage,
          color: AppTheme.accent,
          shadows: <Shadow>[
            Shadow(color: Colors.black.withValues(alpha: .35), blurRadius: 6 * dpr),
          ],
        ),
      )
      ..layout();
    painter.paint(canvas, Offset.zero);

    final ui.Image image = await recorder.endRecording().toImage(
          painter.width.ceil(),
          painter.height.ceil(),
        );
    final ByteData? bytes =
        await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    return bytes!.buffer.asUint8List();
  }

  @override
  Widget build(BuildContext context) {
    // Two reasons there may be no map: no token, or a GPU too old for the
    // Maps SDK's renderer. Either way the step still works — the city picker,
    // the district field, the address search and the paste-a-link flow carry
    // it — so this is an absence, not an error state.
    //
    // On the GPU case this is not cosmetic: the manifest deliberately relaxes
    // the SDK's required `uses-feature` so Play keeps listing the app for
    // those devices, which makes this check the thing that stops one of them
    // constructing a MapWidget and crashing.
    if (!MapsConfig.canRenderMaps) return const SizedBox.shrink();

    return ClipRRect(
      borderRadius: BorderRadius.circular(14.r),
      child: SizedBox(
        height: widget.height ?? 220.h,
        child: Stack(
          children: <Widget>[
            MapWidget(
              key: const ValueKey<String>('property-pin-map'),
              styleUri: MapsConfig.styleUri,
              onMapCreated: _onMapCreated,
              onStyleLoadedListener: _onStyleLoaded,
              // Built once in [initState], never in `build`.
              //
              // `MapWidget` re-applies `viewport` whenever it is not `==` the
              // previous build's, and `CameraViewportState` does not override
              // `==`. A literal here would therefore be a new object on every
              // rebuild, snapping the camera back to the opening view each
              // time the author typed in the field above — and undoing the
              // `flyTo` in [_syncPin] the moment it landed.
              viewport: _opening,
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
                    style:
                        TextStyle(fontSize: 11.5.r, color: AppTheme.textPrimary),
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
