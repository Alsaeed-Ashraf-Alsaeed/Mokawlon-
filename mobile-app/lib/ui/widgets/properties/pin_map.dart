// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart' show ValueListenable;
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
// `hide`, not a bare import: the package exports its own `Settings` and
// `Size`, which collided with Firestore's `Settings` and collide with dart:ui's `Size`.
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart'
    hide Settings, Size;

import '../../../data/places.dart';
import '../../../data/properties/district_geo.dart';
import '../../../data/properties/maps_config.dart';
import '../../../data/properties/place_geo.dart';
import '../../../styles/app_theme.dart';
import 'map_labels.dart';
import 'map_ornaments.dart';

/// How much room the map gets inside the form.
///
/// A 220dp map is a porthole: at the zoom that shows a whole city you can see
/// about eight blocks, so placing a pin meant panning blind, and most authors
/// gave up and published without one — the single field whose absence is
/// invisible on the finished listing. [regular] is now taller than that map
/// ever was, [large] gives it most of the screen, and past those two the
/// «ملء الشاشة» button leaves the form entirely: a map bigger than the page it
/// sits in is worse than a small one, because its controls and the field under
/// it are never on screen together.
enum PinMapSize { regular, large }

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
    this.city = '',
    this.district = '',
    this.height,
    this.fullScreen = false,
    this.mapKey = 'property-pin-map',
    this.subject = 'العقار',
    this.readOnly = false,
    this.pinZoom = 15,
    this.districtFollowsPin = false,
    this.warning,
  });

  final double? lat;
  final double? lng;
  final bool enabled;

  /// Asked when the author taps the map; true when the pin was taken. A form may refuse a pin (one far from the place
  /// picked above it, which it asks the author about first), and then the map must not draw it either.
  final FutureOr<bool> Function(double lat, double lng) onPinned;

  /// What the pin marks, in the words of the form that owns the map: «العقار» on the property form, «المشروع» on the
  /// project's (pathwalk F06: the project form's map said «لتحديد موقع العقار»).
  final String subject;

  /// A map that only shows its pin: it pans and zooms, a tap places nothing and no hint asks for one. The viewer's
  /// page and the project page open it from their picture of the pin.
  final bool readOnly;

  /// How close the camera is on the pin: a street (15) for a property that stands somewhere, a district (13) for a
  /// «مطلوب» advert, whose pin says where the author is LOOKING, not a plot.
  final double pinZoom;

  /// The form this map belongs to lets the district follow the pin (the property form's), so the full-screen map, which
  /// takes the pin itself, redraws the outline of the district the pin is in. False on the project form (no district).
  final bool districtFollowsPin;

  /// What the pin standing says of itself when it is far from, or outside, the place picked (the picker's warning). The
  /// full-screen map shows it in a banner on the map, because the field it is written under is out of sight there.
  final ValueListenable<String?>? warning;

  /// Test hook: the bottom margin the wordmark and the «i» were given, as the hint's own measured position puts it.
  @visibleForTesting
  static void Function(double marginBottom)? debugOrnamentLift;

  /// Test hook: the place the camera was told to follow, seen where the map itself cannot be (a platform view has no
  /// camera to read in a widget test). Called with the place it flies to, before the flight.
  @visibleForTesting
  static void Function(PlaceCentre centre)? debugFollowed;

  /// Test hook: the outline the map was told to draw, as GeoJSON (an empty collection when it draws none), seen where
  /// the map itself cannot be. Called before the draw, every time the place or the style changes.
  @visibleForTesting
  static void Function(String geoJson)? debugOutline;

  /// The line a map that draws the district data carries (open data: its licence asks for the credit on the map): the
  /// outline's own source, as the entry says it (`DistrictShape.source`). OpenStreetMap's.
  static const String districtCredit = 'حدود الأحياء © مساهمو OpenStreetMap';

  /// Kontur's boundaries are OpenStreetMap's own, cut and enriched by Kontur (ODbL): both are named, as the asset's own
  /// credit for Kontur names them.
  static const String districtCreditKontur = 'حدود الأحياء © Kontur ومساهمو OpenStreetMap';

  /// Who's On First asks to be credited by name, with a link to its licence (the sources page has the link).
  static const String districtCreditWof = 'حدود الأحياء © Who\'s On First';

  /// The credit for an outline whose source code is [source] (`o` OpenStreetMap, `k` Kontur, `w` Who's On First).
  static String creditFor(String source) => source == 'w'
      ? districtCreditWof
      : source == 'k'
          ? districtCreditKontur
          : districtCredit;

  /// The place picked above. The camera follows it whenever the author has not
  /// already placed a pin — see [_followPlace].
  final String city;
  final String district;

  final double? height;

  /// Drawn as the whole page rather than as a field inside a form: it fills
  /// its parent, drops the size controls, and never rounds its corners.
  final bool fullScreen;

  /// Distinguishes this map's `MapWidget` from any other alive at the same
  /// time. The full-screen route builds a second one while the form's is still
  /// mounted behind it, and two `MapWidget`s under one key is a platform view
  /// collision, not a Flutter one — it fails as a blank surface.
  final String mapKey;

  @override
  State<PinMap> createState() => _PinMapState();
}

class _PinMapState extends State<PinMap> with MapLabelsWokenWhenIdle<PinMap> {
  /// The camera this map opens on — see the note at its use.
  ///
  /// The pin wins when there is one; otherwise the city picked above, and only
  /// then the Kingdom. Opening on the Kingdom for an author who has already
  /// said they are in جازان is a thousand kilometres of panning asked of them
  /// for nothing.
  late final CameraViewportState _opening = CameraViewportState(
    center: _center,
    zoom: _openingZoom,
    pitch: 0,
  );

  /// The zoom a map opens at: the pin's, else the place's frame, else the Kingdom's. [_opening] and [_onStyleLoaded] both.
  double get _openingZoom => _hasPin ? widget.pinZoom : (_placeCentre?.zoom ?? 4.6);

  /// How much room the map has been given. Inline only — «ملء الشاشة» is a
  /// route, not a third size, for the reason on [PinMapSize].
  PinMapSize _size = PinMapSize.regular;

  /// The frame of the picked place as far as is known without waiting: the district's box once the open data has been
  /// read ([PlaceGeo.frameNow]), else the city's. A first map opens on the city and flies over the district as soon as
  /// the data is read; a later one opens on the district.
  PlaceCentre? get _placeCentre => PlaceGeo.frameNow(widget.city, widget.district);

  /// The foot hint, measured: the wordmark and the «i» stand above it (see [MapOrnaments]). Until it has been measured,
  /// a margin that clears a one-line hint.
  final GlobalKey _hintKey = GlobalKey(debugLabel: 'pinMapHint');
  final GlobalKey _stackKey = GlobalKey(debugLabel: 'pinMapStack');
  double _lift = MapOrnaments.above(8 + 40);

  MapboxMap? _map;
  PointAnnotationManager? _pins;
  PointAnnotation? _pin;
  Uint8List? _icon;

  /// The style is loaded (a style loaded again takes the outline's source and layers with it: [_drawNow] puts back what is
  /// missing), and what the map says
  /// about the outline drawn now («حدود الأحياء ©», its source's name); null when none is drawn.
  bool _styleReady = false;
  String? _creditText;

  /// The first style has loaded and the map has been put where it opens (see [_onStyleLoaded]).
  bool _opened = false;

  static const String _outlineSource = 'district-outline';
  static const String _outlineFill = 'district-outline-fill';
  static const String _outlineLine = 'district-outline-line';

  bool get _hasPin => MapsConfig.insideKingdom(widget.lat, widget.lng);

  Point get _center {
    if (_hasPin) {
      return Point(coordinates: Position(widget.lng!, widget.lat!));
    }
    final PlaceCentre? centre = _placeCentre;
    if (centre != null) {
      return Point(coordinates: Position(centre.lng, centre.lat));
    }
    return Point(
      coordinates: Position(MapsConfig.defaultLng, MapsConfig.defaultLat),
    );
  }

  @override
  void initState() {
    super.initState();
    // The outline of a district already picked: read the data now (the first time a map needs it), not at start-up.
    if (widget.district.trim().isNotEmpty) unawaited(_syncOutline());
  }

  @override
  void didUpdateWidget(PinMap old) {
    super.didUpdateWidget(old);
    // A suggestion picked above moves the pin from outside; follow it. A tap
    // on the map itself also lands here, harmlessly re-centring on the pin.
    bool follow = false;
    if (old.lat != widget.lat || old.lng != widget.lng) {
      _syncPin(recentre: true);
      // The pin was taken away (the author answered «إزالة الدبوس» after changing the place, or removed it): the camera
      // is still over where it stood, and `_followPlace` was refused while the pin was there. It follows the CURRENT
      // place now (pathwalk, 23 Nov 2026: with الملقا chosen after العليا the camera stayed over العليا مول).
      if (MapsConfig.insideKingdom(old.lat, old.lng) && !_hasPin && !widget.readOnly) follow = true;
    }
    if (old.city != widget.city || old.district != widget.district) {
      follow = true;
      unawaited(_syncOutline());
    }
    // Once per update, however many reasons there are: a rebuild that removes the pin AND changes the place flew twice.
    if (follow) unawaited(_followPlace());
  }

  @override
  MapboxMap? get labelsMap => _map;

  /// Flies to the place picked above ([PlaceGeo.centreFor]): the DISTRICT's own frame — its box, fitted — when the
  /// open data holds it (read once, here, the first time a map needs it), else the spot the geocoder names for it (one
  /// request per district, cached), else the city's frame (pathwalk F25: it used to be the city's centre at a
  /// district's zoom, which is the middle of the city, not the district).
  ///
  /// The pin wins: it is the more precise of the two answers, and flying away
  /// from one the author has already placed because a picker above changed
  /// would throw their work away. So this only ever moves a camera that has
  /// nothing better to show.
  Future<void> _followPlace({bool animate = true}) async {
    if (_hasPin) return;
    final String city = widget.city, district = widget.district;
    final PlaceCentre? centre = await PlaceGeo.centreFor(city, district);
    // The author may have picked another place, placed a pin or left while the lookup ran.
    if (!mounted || _hasPin || widget.city != city || widget.district != district) return;
    if (centre == null) return;
    PinMap.debugFollowed?.call(centre);
    // A map still being made has nobody to fly; its style-loaded handler follows the place when it is ready.
    final MapboxMap? map = _map;
    if (map == null) return;
    final CameraOptions camera = CameraOptions(
      center: Point(coordinates: Position(centre.lng, centre.lat)),
      zoom: centre.zoom,
    );
    // The map's first frame over the district is a jump, not a flight: it is OPENING on it, and a map that sets off from
    // the city has not opened where the author said.
    if (!animate) {
      await map.setCamera(camera);
      return;
    }
    await map.flyTo(camera, MapAnimationOptions(duration: 1100));
  }

  /// Draws the picked district's outline lightly (or none): read from the open data the first time a map needs it.
  Future<void> _syncOutline() async {
    final String city = widget.city, district = widget.district;
    DistrictShape? shape;
    if (city.trim().isNotEmpty && district.trim().isNotEmpty) {
      shape = (await DistrictGeo.ensureLoaded()).of(city, district);
    }
    // The author may have picked another place, or left, while the data was read.
    if (!mounted || widget.city != city || widget.district != district) return;
    final bool draws = shape != null && shape.hasOutline;
    final String? credit = draws ? PinMap.creditFor(shape.source) : null;
    if (credit != _creditText) setState(() => _creditText = credit);
    final String json = DistrictShape.outlineGeoJson(draws ? shape : null);
    PinMap.debugOutline?.call(json);
    await _drawOutline(json);
  }

  /// One draw after another, in the order asked: two overlapping draws (the map opening and the place changing) would
  /// each add the source, and the older answer could land last.
  Future<void> _drawing = Future<void>.value();

  Future<void> _drawOutline(String json) => _drawing = _drawing.then((_) => _drawNow(json));

  /// Puts [json] on the map, whatever state the style is in.
  ///
  /// It asks the style, every time, whether the source and the two layers are there, and adds only what is missing: there
  /// is no «added» flag to go stale. A flag set after the last `await` of a draw was wrong when the style was loaded again
  /// DURING that draw (the reload empties the style, resets the flag, and the draw then sets it true over nothing: every
  /// later draw «updated» a source that does not exist, and the outline was gone for good); a draw that failed halfway
  /// (the source added, a layer not) could never be repeated either. Now the next draw completes whatever the last left.
  Future<void> _drawNow(String json) async {
    final MapboxMap? map = _map;
    if (map == null || !_styleReady) return;
    try {
      if (await map.style.styleSourceExists(_outlineSource)) {
        await map.style.setStyleSourceProperty(_outlineSource, 'data', json);
      } else {
        await map.style.addSource(GeoJsonSource(id: _outlineSource, data: json));
      }
      // Light, and above the style's own labels and buildings (`slot: 'top'`, as the board's pins are): the author
      // aims at the map, so the outline must not hide it.
      if (!await map.style.styleLayerExists(_outlineFill)) {
        await map.style.addLayer(FillLayer(
          id: _outlineFill,
          sourceId: _outlineSource,
          slot: 'top',
          fillColor: AppTheme.accent.toARGB32(),
          fillOpacity: .10,
        ));
      }
      if (!await map.style.styleLayerExists(_outlineLine)) {
        await map.style.addLayer(LineLayer(
          id: _outlineLine,
          sourceId: _outlineSource,
          slot: 'top',
          lineColor: AppTheme.accent.toARGB32(),
          lineWidth: 2.0,
          lineOpacity: .75,
        ));
      }
    } catch (_) {
      // No outline is the map as it was: the district is still framed and the pin still placed. The next draw tries again.
    }
  }

  /// Where the wordmark and the «i» stand: above the hint as it is laid out NOW (its text wraps on a narrow phone, and
  /// it says something else once there is a pin), or at rest when there is no hint (a read-only map).
  void _measureHint() {
    if (!mounted) return;
    // Against the Stack the MapWidget fills, not this widget's own render object: inline that is the ClipRRect round an
    // AnimatedSize, whose height is the animation's, mid-way, and only once (review of fad822036: after «تكبير» the
    // ornaments stood under the hint, after «تصغير» 86 px too high). The Stack has its final size at once.
    final RenderObject? mine = _stackKey.currentContext?.findRenderObject();
    final RenderObject? hint = _hintKey.currentContext?.findRenderObject();
    double lift = MapOrnaments.above(0);
    if (mine is RenderBox && hint is RenderBox && mine.hasSize && hint.hasSize) {
      final double hintTop = hint.localToGlobal(Offset.zero, ancestor: mine).dy;
      lift = MapOrnaments.above(mine.size.height - hintTop);
    }
    PinMap.debugOrnamentLift?.call(lift);
    if ((lift - _lift).abs() < 0.5) return;
    _lift = lift;
    final MapboxMap? map = _map;
    if (map != null) unawaited(MapOrnaments.place(map, marginBottom: lift));
  }

  Future<void> _onMapCreated(MapboxMap map) async {
    _map = map;
    // The scale bar is noise on a 220dp map, and the compass has nothing to
    // report while rotation is off.
    await map.scaleBar.updateSettings(ScaleBarSettings(enabled: false));
    await map.compass.updateSettings(CompassSettings(enabled: false));
    // Wordmark and «i» above the foot hint, visible and tappable (Mapbox's terms).
    await MapOrnaments.place(map, marginBottom: _lift);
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
    if (!widget.readOnly) {
      map.addInteraction(
        TapInteraction.onMap((MapContentGestureContext ctx) async {
          if (!widget.enabled) return;
          final double lat = ctx.point.coordinates.lat.toDouble();
          final double lng = ctx.point.coordinates.lng.toDouble();
          // Outside the Kingdom the API refuses the write (property-routes.ts), so
          // refusing the pin here is the same rule said early enough to be useful.
          if (!MapsConfig.insideKingdom(lat, lng)) return;
          await widget.onPinned(lat, lng);
        }),
      );
    }
  }

  Future<void> _onStyleLoaded(StyleLoadedEventData _) async {
    final MapboxMap? map = _map;
    if (map == null) return;
    // The map OPENS where [_opening] says (the pin, else the place, else the Kingdom), said here and not left to
    // `viewport` alone. mapbox_maps_flutter 2.30 drops the opening viewport when the MapWidget is rebuilt before its
    // platform view exists: `didUpdateWidget` clears the pending update although `_updateViewportState` returned early
    // with no map, so the view comes up on the style's default camera (the whole world). Rebuilds that early are normal
    // here: the credit chip's setState after the district data is read (at once, on a second map in the same run), the
    // picker's warning (pathwalk, 24 Nov 2026, Android: a draft, an edit, or the form's step came back opened on Europe
    // and Africa with the pin at the edge). First, before the labels and the pin, so the world is never seen; once per
    // map, so a style loaded again keeps the camera the author has moved. Without a pin `_followPlace` below refines it
    // to the district's own frame when that is known only later.
    if (!_opened) {
      _opened = true;
      await map.setCamera(CameraOptions(
        center: _center,
        zoom: _openingZoom,
        pitch: 0,
      ));
    }
    // Place names in Arabic (pathwalk F06).
    await localizeMapLabels(map);
    _pins ??= await map.annotations.createPointAnnotationManager();
    await _syncPin(recentre: false);
    // A style loaded again took the outline's source and layers with it.
    _styleReady = true;
    unawaited(_syncOutline());
    // A place picked while the map was still being made had nobody to fly it there; the map OPENS on it.
    if (!_hasPin && !widget.readOnly) unawaited(_followPlace(animate: false));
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
        CameraOptions(center: at, zoom: cam.zoom < widget.pinZoom - 1 ? widget.pinZoom : cam.zoom),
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

  /// The height this map gets, before the size controls have been touched.
  ///
  /// `220.h` — what the map was — is a porthole. `320.h` is the smallest box
  /// in which a city at street zoom shows enough context to aim at, and it
  /// still leaves the fields above and below it on screen together.
  double get _inlineHeight {
    if (widget.height != null) return widget.height!;
    return _size == PinMapSize.large ? 460.h : 320.h;
  }

  void _step(int by) {
    final int next = _size.index + by;
    if (next < 0 || next >= PinMapSize.values.length) return;
    setState(() => _size = PinMapSize.values[next]);
  }

  /// The map as the whole page.
  ///
  /// A route rather than a taller box, because a map bigger than the form it
  /// is inside cannot show its own controls and the field under it at the same
  /// time. The pin travels out through the same [PinMap.onPinned] the inline
  /// map uses, so nothing has to be handed back on pop.
  Future<void> _openFullScreen() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        fullscreenDialog: true,
        builder: (BuildContext ctx) => _FullScreenPinMap(source: widget),
      ),
    );
    // The pin may have moved out there. Re-centre on it so the small map is
    // not still showing where the author used to think the plot was.
    if (mounted) await _syncPin(recentre: true);
  }

  @override
  Widget build(BuildContext context) {
    // Two reasons there may be no map: no token, or a GPU too old for the
    // Maps SDK's renderer. Either way the step still works — the place picker,
    // the address search and the paste-a-link flow carry it — so this is an
    // absence, not an error state.
    //
    // On the GPU case this is not cosmetic: the manifest deliberately relaxes
    // the SDK's required `uses-feature` so Play keeps listing the app for
    // those devices, which makes this check the thing that stops one of them
    // constructing a MapWidget and crashing.
    if (!MapsConfig.canRenderMaps) return const SizedBox.shrink();

    // After this frame's layout: the ornaments follow where the hint actually is.
    WidgetsBinding.instance.addPostFrameCallback((_) => _measureHint());

    final Widget map = Stack(
      key: _stackKey,
      children: <Widget>[
        MapWidget(
          key: ValueKey<String>(widget.mapKey),
          styleUri: MapsConfig.styleUri,
          onMapCreated: _onMapCreated,
          onStyleLoadedListener: _onStyleLoaded,
          // Street names are drawn late unless the map is asked to repaint once it has settled (see [MapLabelsWake]).
          onMapIdleListener: (MapIdleEventData _) => labelsIdle(),
          // Built once in the initialiser, never in `build`.
          //
          // `MapWidget` re-applies `viewport` whenever it is not `==` the
          // previous build's, and `CameraViewportState` does not override
          // `==`. A literal here would therefore be a new object on every
          // rebuild, snapping the camera back to the opening view each
          // time the author typed in the field above — and undoing the
          // `flyTo` in [_syncPin] the moment it landed.
          viewport: _opening,
        ),
        if (!widget.fullScreen) _sizeControls(),
        if (_creditText != null) _creditChip(_creditText!),
        if (widget.fullScreen && widget.warning != null) _warningBanner(widget.warning!),
        if (!widget.readOnly)
        Positioned(
          bottom: 8.h,
          right: 8.w,
          left: 8.w,
          child: IgnorePointer(
            child: KeyedSubtree(
              // The measured one (a GlobalKey) around the findable one (a ValueKey: a widget has only one key).
              key: _hintKey,
              child: Container(
              key: const ValueKey<String>('pinMapHint'),
              padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: .92),
                borderRadius: BorderRadius.circular(10.r),
              ),
              child: Text(
                _hasPin
                    ? 'اضغط في مكان آخر لنقل الدبوس'
                    : 'اضغط على الخريطة لتحديد موقع ${widget.subject}',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 11.5.r, color: AppTheme.textPrimary),
              ),
              ),
            ),
          ),
        ),
      ],
    );

    if (widget.fullScreen) return map;

    return ClipRRect(
      borderRadius: BorderRadius.circular(14.r),
      // Animated, so growing the map reads as the map growing rather than as
      // the form jumping — the fields below it move either way.
      child: AnimatedSize(
        duration: const Duration(milliseconds: 260),
        curve: Curves.easeOutCubic,
        child: SizedBox(height: _inlineHeight, child: map),
      ),
    );
  }

  /// The pin's warning, on the full-screen map (below the credit): the same words as under the place field.
  Widget _warningBanner(ValueListenable<String?> warning) {
    return Positioned(
      top: 38.h,
      left: 8.w,
      right: 8.w,
      child: IgnorePointer(
        child: ValueListenableBuilder<String?>(
          valueListenable: warning,
          builder: (BuildContext context, String? text, Widget? _) {
            if (text == null) return const SizedBox.shrink();
            return Container(
              key: const ValueKey<String>('pinWarningBanner'),
              padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
              decoration: BoxDecoration(
                color: const Color(0xFFFFF4E0).withValues(alpha: .95),
                borderRadius: BorderRadius.circular(10.r),
              ),
              child: Text(text, style: TextStyle(fontSize: 11.5.r, height: 1.5, color: const Color(0xFF7A4A00))),
            );
          },
        ),
      ),
    );
  }

  /// The credit the district outline's licence asks for (ODbL: «© OpenStreetMap contributors»), on the map that draws it.
  Widget _creditChip(String text) {
    return Positioned(
      top: 8.h,
      right: 8.w,
      child: IgnorePointer(
        child: Container(
          key: const ValueKey<String>('districtCredit'),
          padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
          decoration: BoxDecoration(
            color: Colors.white.withValues(alpha: .85),
            borderRadius: BorderRadius.circular(8.r),
          ),
          child: Text(
            text,
            style: TextStyle(fontSize: 10.r, color: AppTheme.textSecondary),
          ),
        ),
      ),
    );
  }

  /// Shrink, grow, and out to the whole screen.
  ///
  /// A pair rather than one toggle: with two inline sizes «تصغير» has somewhere
  /// to go from the larger one, and a single button would have to guess which
  /// way the author wanted.
  Widget _sizeControls() {
    return Positioned(
      top: 8.h,
      left: 8.w,
      child: Container(
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: .94),
          borderRadius: BorderRadius.circular(24.r),
          boxShadow: <BoxShadow>[
            BoxShadow(
              color: Colors.black.withValues(alpha: .12),
              blurRadius: 6,
              offset: const Offset(0, 2),
            ),
          ],
        ),
        padding: EdgeInsets.symmetric(horizontal: 2.w, vertical: 2.h),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            _sizeButton(
              icon: Icons.close_fullscreen,
              tooltip: 'تصغير الخريطة',
              enabled: _size != PinMapSize.regular,
              onTap: () => _step(-1),
            ),
            _sizeButton(
              icon: Icons.open_in_full,
              tooltip: 'تكبير الخريطة',
              enabled: _size != PinMapSize.large,
              onTap: () => _step(1),
            ),
            Container(
              width: 1,
              height: 18.h,
              color: Colors.black12,
            ),
            _sizeButton(
              icon: Icons.fullscreen,
              tooltip: 'ملء الشاشة',
              enabled: true,
              onTap: _openFullScreen,
            ),
          ],
        ),
      ),
    );
  }

  Widget _sizeButton({
    required IconData icon,
    required String tooltip,
    required bool enabled,
    required VoidCallback onTap,
  }) {
    return IconButton(
      icon: Icon(icon, size: 18.r),
      color: AppTheme.accent,
      disabledColor: Colors.black26,
      tooltip: tooltip,
      visualDensity: VisualDensity.compact,
      constraints: BoxConstraints(minWidth: 36.w, minHeight: 34.h),
      padding: EdgeInsets.zero,
      onPressed: enabled ? onTap : null,
    );
  }
}

/// The map as its own page.
///
/// It builds a second [PinMap] rather than reparenting the first: a
/// `MapWidget` is a platform view, and moving one between routes tears its
/// surface down and back up anyway. A distinct [PinMap.mapKey] is what keeps
/// the two from colliding while both are alive.
class _FullScreenPinMap extends StatefulWidget {
  const _FullScreenPinMap({required this.source});

  final PinMap source;

  @override
  State<_FullScreenPinMap> createState() => _FullScreenPinMapState();
}

class _FullScreenPinMapState extends State<_FullScreenPinMap> {
  late double? _lat = widget.source.lat;
  late double? _lng = widget.source.lng;

  /// The district as the pin has made it out here (the form's own follows the same pin, through [PinMap.onPinned]).
  late String _district = widget.source.district;

  @override
  Widget build(BuildContext context) {
    final String where = _district.trim().isNotEmpty ? '$_district — ${widget.source.city}' : widget.source.city;

    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppBar(
        backgroundColor: AppTheme.surface,
        elevation: 0.5,
        foregroundColor: AppTheme.textPrimary,
        title: Text(
          where.trim().isEmpty
              ? 'موقع ${widget.source.subject}'
              : 'موقع ${widget.source.subject} في $where',
          style: TextStyle(fontSize: 16.r, fontWeight: FontWeight.bold),
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: Text(
              'تم',
              style: TextStyle(
                fontSize: 15.r,
                fontWeight: FontWeight.bold,
                color: AppTheme.accent,
              ),
            ),
          ),
        ],
      ),
      body: PinMap(
        lat: _lat,
        lng: _lng,
        city: widget.source.city,
        district: _district,
        districtFollowsPin: widget.source.districtFollowsPin,
        warning: widget.source.warning,
        enabled: widget.source.enabled,
        fullScreen: true,
        mapKey: '${widget.source.mapKey}-full',
        subject: widget.source.subject,
        onPinned: (double lat, double lng) async {
          // The form decides first (it may ask the author about a pin far from the place picked). Kept here too once it
          // took it, so this map redraws its own marker; one the form refused is not drawn.
          final bool taken = await widget.source.onPinned(lat, lng);
          if (taken && mounted) {
            // The form follows the pin to the district whose outline holds it; so does this map's outline and title.
            final String? under = widget.source.districtFollowsPin
                ? DistrictGeo.loaded?.districtAt(widget.source.city, lat, lng, keep: _district)
                : null;
            setState(() {
              _lat = lat;
              _lng = lng;
              if (under != null) _district = under;
            });
          }
          return taken;
        },
      ),
    );
  }
}
