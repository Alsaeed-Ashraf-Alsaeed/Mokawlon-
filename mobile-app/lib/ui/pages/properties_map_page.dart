import 'dart:async';
import 'dart:convert';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
// `hide`, not a bare import: the package exports its own `Settings` and
// `Size`, which collide with Firestore's `Settings` and dart:ui's `Size`.
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart'
    hide Settings, Size;

import '../../data/models/property_model.dart';
import '../../data/properties/maps_config.dart';
import '../../data/properties/property_schema.dart';
import '../../logic/properties_cubit/properties_cubit.dart';
import '../../styles/app_theme.dart';
import '../widgets/home/remote_image.dart';
import '../widgets/properties/property_card.dart';
import '../widgets/properties/property_strip.dart';

/// Every live listing on one map, clustered, and tilted.
///
/// ## What changed, and why
///
/// This drew Mapbox raster tiles through `flutter_map`, with `flutter_map`'s
/// own Dart clustering on top. Raster tiles are flat by definition — no pitch,
/// no extruded buildings — so the app's map and the website's tilted vector one
/// were the same listings in two different worlds. It is the native Mapbox SDK
/// now, on the same Standard style, so the two match.
///
/// ## The division of labour
///
/// Clustering is the SDK's, from a GeoJSON source configured exactly as the
/// site configures its own: same radius, same max zoom. Nothing loops over
/// pins in Dart to group them, which is what kept the old version honest only
/// up to a few hundred markers.
///
/// The **cards** are Flutter widgets floating over the map rather than native
/// symbols, because a dot says a listing exists and nothing else — every dot
/// then costs a tap to find out whether it was worth tapping. Photo, title and
/// price answer that before the tap, which is what makes a property map worth
/// opening instead of the list. They are positioned from one batched
/// `pixelsForCoordinates` call per camera idle, not per frame, and only for
/// the points the SDK actually left unclustered.
///
/// ## Cost
///
/// One bounded read through `PropertiesCubit.loadPins()`, held for the cubit's
/// cache window. Everything after that is on-device: no gesture touches
/// Firestore.
class PropertiesMapPage extends StatefulWidget {
  const PropertiesMapPage({super.key, this.offerGroup, this.embedded = false});

  /// When set, only that offer's listings are drawn; the board passes the tab
  /// it was on so the map answers the question the reader was already asking.
  final PropertyOfferGroup? offerGroup;

  /// Rendered inside the properties tab's own Scaffold rather than pushed as
  /// a page of its own. The map is one of two views of one board, so on that
  /// route it must not bring a second app bar and a back arrow to a screen the
  /// reader never navigated away from.
  final bool embedded;

  @override
  State<PropertiesMapPage> createState() => _PropertiesMapPageState();
}

/// One unclustered listing, with the screen position its card is drawn at.
class _Placed {
  const _Placed(this.property, this.dx, this.dy);
  final Property property;
  final double dx;
  final double dy;
}

/// One cluster, with the screen position its count badge is drawn at.
class _Badge {
  const _Badge(this.count, this.dx, this.dy);
  final int count;
  final double dx;
  final double dy;
}

class _PropertiesMapPageState extends State<PropertiesMapPage> {
  static const String _sourceId = 'properties';
  static const String _clusterLayer = 'property-clusters';
  static const String _pointLayer = 'property-points';

  /// More cards than this on screen is unreadable overlap, not information.
  /// The SDK's clustering keeps the real number far below it at every zoom
  /// the reader is likely to sit at; the cap is for the pathological case of
  /// many listings at one address.
  static const int _maxCards = 14;

  MapboxMap? _map;
  List<Property> _pins = <Property>[];
  bool _loading = true;
  bool _failed = false;
  bool _styleReady = false;
  PropertyOfferGroup? _offer;

  /// The camera's bounds, so the sheet can say what is on screen rather than
  /// what exists. Null until the map reports one.
  CoordinateBounds? _viewport;

  /// The cards to draw this frame, recomputed when the camera settles.
  List<_Placed> _cards = <_Placed>[];

  /// The cluster counts to draw this frame, on the same schedule.
  List<_Badge> _badges = <_Badge>[];

  /// The zoom at which the whole Kingdom is in frame — the widest the camera
  /// is allowed to go. Measured once the map can measure it.
  double? _kingdomZoom;

  String _query = '';
  final TextEditingController _search = TextEditingController();

  @override
  void initState() {
    super.initState();
    _offer = widget.offerGroup;
    _load();
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _load({bool reset = false}) async {
    setState(() {
      _loading = true;
      _failed = false;
    });
    try {
      final List<Property> pins =
          await context.read<PropertiesCubit>().loadPins(reset: reset);
      if (!mounted) return;
      setState(() {
        _pins = pins;
        _loading = false;
      });
      await _pushSource();
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _failed = true;
      });
    }
  }

  /// Everything the offer tabs allow — what the map draws.
  List<Property> get _shown => _offer == null
      ? _pins
      : _pins.where((Property p) => p.offerGroup == _offer).toList();

  /// What the sheet lists: the drawn listings inside the current camera,
  /// narrowed by the search box. The map answers "what is here"; the sheet
  /// answers "what exactly", and both have to mean the same viewport.
  List<Property> get _inView {
    final CoordinateBounds? b = _viewport;
    final String q = _query.trim();
    return _shown.where((Property p) {
      if (b != null && !_within(b, p.lat!, p.lng!)) return false;
      if (q.isNotEmpty && !p.matchesQuery(q)) return false;
      return true;
    }).toList();
  }

  static bool _within(CoordinateBounds b, double lat, double lng) {
    final double south = b.southwest.coordinates.lat.toDouble();
    final double north = b.northeast.coordinates.lat.toDouble();
    final double west = b.southwest.coordinates.lng.toDouble();
    final double east = b.northeast.coordinates.lng.toDouble();
    if (lat < south || lat > north) return false;
    // A camera straddling the antimeridian reports west > east. The Kingdom is
    // nowhere near it, but the wrapped case costs one line and a map that
    // silently empties itself is a bad way to find out otherwise.
    return west <= east ? (lng >= west && lng <= east) : (lng >= west || lng <= east);
  }

  // ------------------------------------------------------------------ source

  /// The drawn listings as GeoJSON, in the shape the site's `/api/properties/
  /// pins` returns — id only in the properties bag, because everything else
  /// the card needs is already in memory and duplicating it into the style
  /// would just be a second copy to keep in step.
  String get _geojson => jsonEncode(<String, Object?>{
        'type': 'FeatureCollection',
        'features': <Object?>[
          for (final Property p in _shown)
            <String, Object?>{
              'type': 'Feature',
              'properties': <String, Object?>{'id': p.id},
              'geometry': <String, Object?>{
                'type': 'Point',
                'coordinates': <double>[p.lng!, p.lat!],
              },
            },
        ],
      });

  Future<void> _pushSource() async {
    final MapboxMap? map = _map;
    if (map == null || !_styleReady) return;
    await map.style.setStyleSourceProperty(_sourceId, 'data', _geojson);
    await _placeCards();
  }

  Future<void> _onStyleLoaded(StyleLoadedEventData _) async {
    final MapboxMap? map = _map;
    if (map == null) return;

    await map.style.addSource(
      GeoJsonSource(
        id: _sourceId,
        data: _geojson,
        cluster: true,
        // Both numbers match `PropertiesMap.tsx` on the site. Clustering that
        // disagrees between the two is the same data telling two stories.
        clusterRadius: 56,
        clusterMaxZoom: 15,
      ),
    );

    // `slot: 'top'` puts these above the Standard style's own labels and
    // buildings instead of underneath them, which is where an unslotted layer
    // lands on Standard.
    await map.style.addLayer(
      CircleLayer(
        id: _clusterLayer,
        sourceId: _sourceId,
        slot: 'top',
        filter: <Object>['has', 'point_count'],
        circleColor: AppTheme.accent.toARGB32(),
        circleStrokeColor: Colors.white.toARGB32(),
        circleStrokeWidth: 3,
        // Grows with the count, so a big cluster reads as big before the
        // number is legible.
        circleRadiusExpression: <Object>[
          'step',
          <Object>['get', 'point_count'],
          18.0,
          10,
          22.0,
          25,
          27.0,
        ],
      ),
    );

    // No SymbolLayer for the count.
    //
    // One was tried and drew nothing: a symbol layer needs glyphs, and on
    // Mapbox Standard neither the classic 'DIN Offc Pro Medium' stack nor the
    // style's inherited default produced a visible number over the circle.
    // The count is a Flutter badge instead — the same mechanism the cards
    // already use, with no dependency on which fonts a style ships. The native
    // circle below stays: it is the tap target, and it keeps the badge
    // anchored to the ground when the camera is tilted.

    // The unclustered dot. The Flutter card is drawn on top of it; the dot is
    // what anchors the card to the ground when the map is tilted, and what
    // remains visible past [_maxCards].
    await map.style.addLayer(
      CircleLayer(
        id: _pointLayer,
        sourceId: _sourceId,
        slot: 'top',
        filter: <Object>[
          '!',
          <Object>['has', 'point_count'],
        ],
        circleColor: AppTheme.accent.toARGB32(),
        circleStrokeColor: Colors.white.toARGB32(),
        circleStrokeWidth: 2,
        circleRadius: 6,
      ),
    );

    _styleReady = true;
    await _openOnKingdom();
    await _placeCards();
  }

  Future<void> _onMapCreated(MapboxMap map) async {
    _map = map;
    await map.scaleBar.updateSettings(ScaleBarSettings(enabled: false));
    await map.logo.updateSettings(LogoSettings(marginBottom: 8, marginLeft: 8));
    await map.attribution.updateSettings(
      AttributionSettings(marginBottom: 8, marginLeft: 92),
    );

    map.addInteraction(
      TapInteraction.onMap((MapContentGestureContext ctx) => _onTap(ctx)),
    );
  }

  /// A tap anywhere: a cluster opens its listings, a bare pin opens its own.
  ///
  /// Queried against the rendered layers rather than against `_shown` by
  /// distance, because the SDK is the only thing that knows which points it
  /// merged into which cluster at this zoom.
  Future<void> _onTap(MapContentGestureContext ctx) async {
    final MapboxMap? map = _map;
    if (map == null || !_styleReady) return;

    // A generous box, not the exact pixel: a fingertip is about 44dp and the
    // circles are smaller than that.
    final ScreenCoordinate at = ctx.touchPosition;
    final RenderedQueryGeometry box = RenderedQueryGeometry.fromScreenBox(
      ScreenBox(
        min: ScreenCoordinate(x: at.x - 22, y: at.y - 22),
        max: ScreenCoordinate(x: at.x + 22, y: at.y + 22),
      ),
    );

    final List<QueriedRenderedFeature?> clusters = await map
        .queryRenderedFeatures(
      box,
      RenderedQueryOptions(layerIds: <String>[_clusterLayer], filter: null),
    );
    if (clusters.isNotEmpty) {
      await _openCluster(map, clusters.first!.queriedFeature.feature);
      return;
    }

    final List<QueriedRenderedFeature?> points = await map.queryRenderedFeatures(
      box,
      RenderedQueryOptions(layerIds: <String>[_pointLayer], filter: null),
    );
    if (points.isEmpty) return;
    final Property? p = _propertyOf(points.first!.queriedFeature.feature);
    if (p != null && mounted) _showSheet(<Property>[p]);
  }

  Future<void> _openCluster(MapboxMap map, Map<Object?, Object?> feature) async {
    // `getGeoJsonClusterLeaves` wants the feature exactly as the query gave it
    // back, and it is the only way to learn which listings a cluster holds
    // without re-implementing supercluster in Dart.
    final Map<String?, Object?> cluster = feature.map(
      (Object? k, Object? v) => MapEntry<String?, Object?>(k as String?, v),
    );
    final FeatureExtensionValue leaves = await map.getGeoJsonClusterLeaves(
      _sourceId,
      cluster,
      // Bounded: a sheet is a readable list, not a data dump, and the whole
      // point of the cluster is that the reader wanted the area, not 400 rows.
      200,
      0,
    );
    final List<Property> items = <Property>[
      for (final Map<String?, Object?>? f in leaves.featureCollection ?? const <Map<String?, Object?>?>[])
        if (f != null && _propertyOf(f) != null) _propertyOf(f)!,
    ];
    if (items.isEmpty || !mounted) return;
    _showSheet(items, fit: items);
  }

  /// Grows with the count, so a big cluster reads as big before the number is
  /// legible. Mirrors the native circle's `step` expression underneath it.
  static double _badgeSize(int count) {
    if (count >= 25) return 54;
    if (count >= 10) return 44;
    return 36;
  }

  /// A GeoJSON feature's point, or null if it is not one.
  static Point? _pointOf(Map<Object?, Object?> feature) {
    final Object? geom = feature['geometry'];
    if (geom is! Map) return null;
    final Object? coords = geom['coordinates'];
    if (coords is! List || coords.length < 2) return null;
    final Object? lng = coords[0];
    final Object? lat = coords[1];
    if (lng is! num || lat is! num) return null;
    return Point(
      coordinates: Position(lng.toDouble(), lat.toDouble()),
    );
  }

  /// The listing a GeoJSON feature stands for, by the id in its properties.
  Property? _propertyOf(Map<Object?, Object?> feature) {
    final Object? props = feature['properties'];
    if (props is! Map) return null;
    final Object? id = props['id'];
    if (id is! String) return null;
    for (final Property p in _pins) {
      if (p.id == id) return p;
    }
    return null;
  }

  // ------------------------------------------------------------------ camera

  /// The tilt for a given zoom.
  ///
  /// A fixed 55° looked right over a city and absurd over a country: at the
  /// Kingdom's zoom the top of a tilted screen sees past the horizon, so the
  /// opening shot of a Saudi property map was Georgia, Iran and outer space.
  /// Tilt is information about *buildings*, so it arrives with them — flat
  /// until the camera is close enough for height to mean anything, full 3D by
  /// the time a street is legible.
  static double _pitchFor(double zoom) {
    const double flatBelow = 9, fullAt = 14;
    if (zoom <= flatBelow) return 0;
    if (zoom >= fullAt) return MapsConfig.pitch3d;
    return MapsConfig.pitch3d * (zoom - flatBelow) / (fullAt - flatBelow);
  }

  /// The Kingdom, corner to corner. Every pin is inside it — `firestore.rules`
  /// refuses one that is not — so it is both the opening view and the widest
  /// the camera ever goes.
  Future<CameraOptions> _kingdomCamera(MapboxMap map) {
    return map.cameraForCoordinatesPadding(
      <Point>[
        Point(coordinates: Position(MapsConfig.minLng, MapsConfig.minLat)),
        Point(coordinates: Position(MapsConfig.maxLng, MapsConfig.maxLat)),
      ],
      CameraOptions(pitch: 0),
      MbxEdgeInsets(top: 120, left: 24, bottom: 260, right: 24),
      null,
      null,
    );
  }

  /// Opens on the Kingdom rather than on wherever the pins happen to be.
  ///
  /// Fitting the pins alone put the camera over a single district when they
  /// clustered, and out past the horizon when they did not — neither of which
  /// tells a reader opening the map what country they are looking at.
  Future<void> _openOnKingdom() async {
    final MapboxMap? map = _map;
    if (map == null) return;
    final CameraOptions k = await _kingdomCamera(map);
    _kingdomZoom = k.zoom;
    await map.flyTo(
      CameraOptions(
        center: k.center,
        zoom: k.zoom,
        pitch: _pitchFor(k.zoom ?? 0),
      ),
      MapAnimationOptions(duration: 700),
    );
  }

  Future<void> _fitAll() async {
    final MapboxMap? map = _map;
    final List<Property> shown = _shown;
    if (map == null || shown.isEmpty) return;
    await _fitTo(map, shown, maxZoom: 13);
  }

  Future<void> _fitTo(
    MapboxMap map,
    List<Property> items, {
    required double maxZoom,
  }) async {
    if (items.isEmpty) return;
    if (items.length == 1) {
      await map.flyTo(
        CameraOptions(
          center: Point(
            coordinates: Position(items.first.lng!, items.first.lat!),
          ),
          zoom: maxZoom,
          pitch: _pitchFor(maxZoom),
        ),
        MapAnimationOptions(duration: 600),
      );
      return;
    }
    // Fit flat, then tilt.
    //
    // A tilted camera has to pull much further back to keep the same points in
    // frame — the far edge of the screen is further away in world units — so
    // fitting *at* pitch 55 zoomed out past the Kingdom to somewhere over
    // Georgia, with the globe's horizon in shot. The framing is computed at
    // pitch 0 and the tilt applied to the result, which is off by the depth of
    // the tilt and right by the width of a continent.
    final CameraOptions fitted = await map.cameraForCoordinatesPadding(
      <Point>[
        for (final Property p in items)
          Point(coordinates: Position(p.lng!, p.lat!)),
      ],
      CameraOptions(pitch: 0),
      MbxEdgeInsets(top: 120, left: 40, bottom: 260, right: 40),
      null,
      null,
    );
    // Capped at both ends. [maxZoom] keeps a single district from filling the
    // screen with one building; the Kingdom floor keeps two pins a thousand
    // kilometres apart from pulling the camera out into space, which is what
    // an uncapped fit did with the seed data spread across three cities.
    double z = fitted.zoom ?? maxZoom;
    if (z > maxZoom) z = maxZoom;
    final double? floor = _kingdomZoom;
    if (floor != null && z < floor) z = floor;
    await map.flyTo(
      CameraOptions(
        center: fitted.center,
        zoom: z,
        pitch: _pitchFor(z),
      ),
      MapAnimationOptions(duration: 700),
    );
  }

  /// Recomputes the card positions. Called when the camera settles, never per
  /// frame: this is a platform round trip, and sixty of them a second while a
  /// finger is down is how a map stops being a map.
  Future<void> _placeCards() async {
    final MapboxMap? map = _map;
    if (map == null || !_styleReady) return;

    // Read the screen size before the first await: `context` must not be
    // touched after one, and this is the only thing here that needs it.
    final ui.Size screen = MediaQuery.of(context).size;

    final CameraState cam = await map.getCameraState();
    final CoordinateBounds bounds = await map.coordinateBoundsForCamera(
      CameraOptions(
        center: cam.center,
        zoom: cam.zoom,
        bearing: cam.bearing,
        pitch: cam.pitch,
      ),
    );

    // Only the points the SDK left unclustered get a card — asking the render
    // is the only way to know which those are.
    final List<QueriedRenderedFeature?> loose = await map.queryRenderedFeatures(
      RenderedQueryGeometry.fromScreenBox(
        ScreenBox(
          min: ScreenCoordinate(x: 0, y: 0),
          max: ScreenCoordinate(x: screen.width, y: screen.height),
        ),
      ),
      RenderedQueryOptions(layerIds: <String>[_pointLayer], filter: null),
    );

    final List<QueriedRenderedFeature?> grouped =
        await map.queryRenderedFeatures(
      RenderedQueryGeometry.fromScreenBox(
        ScreenBox(
          min: ScreenCoordinate(x: 0, y: 0),
          max: ScreenCoordinate(x: screen.width, y: screen.height),
        ),
      ),
      RenderedQueryOptions(layerIds: <String>[_clusterLayer], filter: null),
    );

    final List<Property> visible = <Property>[];
    final Set<String> seen = <String>{};
    for (final QueriedRenderedFeature? f in loose) {
      if (f == null) continue;
      final Property? p = _propertyOf(f.queriedFeature.feature);
      if (p == null || !seen.add(p.id)) continue;
      visible.add(p);
      if (visible.length >= _maxCards) break;
    }

    final List<int> counts = <int>[];
    final List<Point> clusterAt = <Point>[];
    final Set<Object> seenClusters = <Object>{};
    for (final QueriedRenderedFeature? f in grouped) {
      if (f == null) continue;
      final Map<Object?, Object?> feature = f.queriedFeature.feature;
      final Object? props = feature['properties'];
      if (props is! Map) continue;
      final Object? id = props['cluster_id'];
      // The same cluster comes back once per rendered tile it touches.
      if (id == null || !seenClusters.add(id)) continue;
      final Object? n = props['point_count'];
      final Point? at = _pointOf(feature);
      if (n is! num || at == null) continue;
      counts.add(n.toInt());
      clusterAt.add(at);
    }

    // One platform round trip for both sets: cards first, then clusters.
    final List<Point> all = <Point>[
      for (final Property p in visible)
        Point(coordinates: Position(p.lng!, p.lat!)),
      ...clusterAt,
    ];
    final List<ScreenCoordinate?> at = all.isEmpty
        ? const <ScreenCoordinate?>[]
        : await map.pixelsForCoordinates(all);

    if (!mounted) return;
    setState(() {
      _viewport = bounds;
      _cards = <_Placed>[
        for (int i = 0; i < visible.length && i < at.length; i++)
          if (at[i] != null)
            _Placed(visible[i], at[i]!.x.toDouble(), at[i]!.y.toDouble()),
      ];
      _badges = <_Badge>[
        for (int i = 0; i < counts.length; i++)
          if (visible.length + i < at.length && at[visible.length + i] != null)
            _Badge(
              counts[i],
              at[visible.length + i]!.x.toDouble(),
              at[visible.length + i]!.y.toDouble(),
            ),
      ];
    });
  }

  // ------------------------------------------------------------------- sheet

  /// The listings under a tap, as a sheet. [fit] fits the camera to them —
  /// offered for a cluster, pointless for a single pin.
  Future<void> _showSheet(List<Property> items, {List<Property>? fit}) {
    return showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.white,
      isScrollControlled: true,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
      ),
      builder: (BuildContext ctx) {
        return SafeArea(
          child: ConstrainedBox(
            constraints: BoxConstraints(maxHeight: 0.7.sh),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Padding(
                  padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 6.h),
                  child: Row(
                    children: <Widget>[
                      Expanded(
                        child: Text(
                          items.length == 1
                              ? 'إعلان في هذا الموقع'
                              : '${items.length} إعلانات في هذه المنطقة',
                          style: TextStyle(
                              fontSize: 15.r, fontWeight: FontWeight.bold),
                        ),
                      ),
                      if (fit != null)
                        TextButton.icon(
                          onPressed: () {
                            Navigator.of(ctx).pop();
                            final MapboxMap? map = _map;
                            if (map != null) {
                              unawaited(_fitTo(map, fit, maxZoom: 16));
                            }
                          },
                          icon: Icon(Icons.zoom_in_map_rounded, size: 18.r),
                          label:
                              Text('تكبير', style: TextStyle(fontSize: 12.5.r)),
                        ),
                    ],
                  ),
                ),
                Flexible(
                  child: ListView.builder(
                    shrinkWrap: true,
                    padding: EdgeInsets.only(bottom: 12.h),
                    itemCount: items.length,
                    itemBuilder: (BuildContext _, int i) => PropertyListTile(
                      property: items[i],
                      onTap: () {
                        Navigator.of(ctx).pop();
                        openPropertyPage(context, items[i]);
                      },
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  // ------------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    final List<Property> shown = _shown;
    final List<Property> inView = _inView;

    final Widget body = !MapsConfig.configured
          ? Center(
              child: Padding(
                padding: EdgeInsets.symmetric(horizontal: 32.w),
                child: Text(
                  'الخريطة غير متاحة في هذه النسخة',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 13.r, color: AppTheme.textFaint),
                ),
              ),
            )
          : Stack(
              children: <Widget>[
                MapWidget(
                  key: const ValueKey<String>('properties-map'),
                  styleUri: MapsConfig.styleUri,
                  onMapCreated: _onMapCreated,
                  onStyleLoadedListener: _onStyleLoaded,
                  // Idle, not "camera changed": the cards only matter once the
                  // camera settles, and recomputing mid-gesture would put a
                  // platform round trip in the middle of every pan.
                  onMapIdleListener: (MapIdleEventData _) => _placeCards(),
                  viewport: CameraViewportState(
                    center: Point(
                      coordinates: Position(
                        MapsConfig.defaultLng,
                        MapsConfig.defaultLat,
                      ),
                    ),
                    zoom: 4.6,
                    pitch: 0,
                  ),
                ),

                // The cards. `IgnorePointer` is deliberately absent — each is
                // its own tap target, which is what lets a reader open the
                // listing they can already see rather than aiming at the dot.
                // The clusters, drawn whole rather than as a number over the
                // native circle. A bare count sat on top of whatever the
                // Standard style had already put there — over Riyadh that is
                // the city label, and the two were illegible together. An
                // opaque disc covers the ground it stands on. The native
                // circle underneath is still the tap target, and still what
                // keeps this anchored when the camera is tilted.
                for (final _Badge b in _badges)
                  Positioned(
                    left: b.dx - _badgeSize(b.count) / 2,
                    top: b.dy - _badgeSize(b.count) / 2,
                    child: IgnorePointer(
                      child: Container(
                        width: _badgeSize(b.count),
                        height: _badgeSize(b.count),
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: AppTheme.accent,
                          shape: BoxShape.circle,
                          border: Border.all(color: Colors.white, width: 3),
                          boxShadow: const <BoxShadow>[
                            BoxShadow(
                                color: Colors.black26,
                                blurRadius: 8,
                                offset: Offset(0, 2)),
                          ],
                        ),
                        child: Text(
                          '${b.count}',
                          style: TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.bold,
                            fontSize: b.count > 99 ? 12 : 14,
                          ),
                        ),
                      ),
                    ),
                  ),

                for (final _Placed c in _cards)
                  Positioned(
                    left: c.dx - 93,
                    // Above the dot, not on it, so the dot still shows where
                    // the listing actually is.
                    top: c.dy - 62,
                    child: _card(c.property),
                  ),

                // Top bar: the offer tabs, the search box, and the two map
                // controls — the same furniture the website's map carries.
                Positioned(
                  top: 10.h,
                  left: 10.w,
                  right: 10.w,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: <Widget>[
                      SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Row(
                          children: <Widget>[
                            _offerChip(null, 'الكل'),
                            SizedBox(width: 6.w),
                            _offerChip(PropertyOfferGroup.sale, 'للبيع'),
                            SizedBox(width: 6.w),
                            _offerChip(PropertyOfferGroup.rent, 'للإيجار'),
                            SizedBox(width: 6.w),
                            // The board owns the filters; this is the way back
                            // to them rather than a second copy that could
                            // disagree.
                            _pillButton(
                              icon: Icons.tune_rounded,
                              label: 'الفلاتر والقائمة',
                              onTap: () => Navigator.of(context).maybePop(),
                            ),
                          ],
                        ),
                      ),
                      SizedBox(height: 8.h),
                      Row(
                        children: <Widget>[
                          Expanded(child: _searchField()),
                          SizedBox(width: 6.w),
                          _iconButton(
                            Icons.center_focus_strong_rounded,
                            'إظهار كل الإعلانات',
                            () => unawaited(_fitAll()),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),

                if (_loading) const Center(child: CircularProgressIndicator()),
                if (_failed)
                  Center(
                    child: Container(
                      padding: EdgeInsets.symmetric(
                          horizontal: 16.w, vertical: 12.h),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(14.r),
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: <Widget>[
                          Text('تعذر تحميل الإعلانات',
                              style: TextStyle(fontSize: 13.r)),
                          TextButton(
                            onPressed: _load,
                            child: const Text('إعادة المحاولة'),
                          ),
                        ],
                      ),
                    ),
                  ),

                // The in-view sheet. Draggable rather than fixed: on a phone
                // the map and the list compete for the same screen, and letting
                // the reader decide the split is the only arrangement that
                // serves both.
                if (!_loading && !_failed)
                  DraggableScrollableSheet(
                    initialChildSize: 0.28,
                    minChildSize: 0.12,
                    maxChildSize: 0.8,
                    builder: (BuildContext _, ScrollController controller) {
                      return Container(
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius:
                              BorderRadius.vertical(top: Radius.circular(20.r)),
                          boxShadow: const <BoxShadow>[
                            BoxShadow(
                                color: Colors.black26,
                                blurRadius: 16,
                                offset: Offset(0, -4)),
                          ],
                        ),
                        child: ListView.builder(
                          controller: controller,
                          padding: EdgeInsets.only(bottom: 16.h),
                          itemCount: inView.length + 1,
                          itemBuilder: (BuildContext ctx, int i) {
                            if (i == 0) return _sheetHeader(inView, shown);
                            final Property p = inView[i - 1];
                            return PropertyListTile(
                              property: p,
                              onTap: () => openPropertyPage(context, p),
                            );
                          },
                        ),
                      );
                    },
                  ),
              ],
            );

    // Embedded, the properties tab already supplies the Scaffold, the title
    // and the view switch that got the reader here.
    if (widget.embedded) return body;

    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(
        context,
        'خريطة العقارات',
        actions: <Widget>[
          IconButton(
            tooltip: 'تحديث',
            onPressed: _loading ? null : () => _load(reset: true),
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: body,
    );
  }

  Widget _sheetHeader(List<Property> inView, List<Property> shown) {
    return Column(
      children: <Widget>[
        SizedBox(height: 8.h),
        Container(
          width: 40.w,
          height: 4.h,
          decoration: BoxDecoration(
            color: AppTheme.border,
            borderRadius: BorderRadius.circular(999),
          ),
        ),
        Padding(
          padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 6.h),
          child: Row(
            children: <Widget>[
              Text(
                'عقارات في نطاق الخريطة',
                style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold),
              ),
              SizedBox(width: 8.w),
              Container(
                padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 2.h),
                decoration: BoxDecoration(
                  color: AppTheme.tint,
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Text(
                  '${inView.length}',
                  style: TextStyle(
                    fontSize: 11.r,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.accent,
                  ),
                ),
              ),
              const Spacer(),
              if (shown.isNotEmpty)
                Text(
                  'من ${shown.length} إعلاناً',
                  style:
                      TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
                ),
            ],
          ),
        ),
        if (inView.isEmpty)
          Padding(
            padding: EdgeInsets.symmetric(vertical: 28.h),
            child: Text(
              shown.isEmpty
                  ? 'لا توجد إعلانات منشورة بعد'
                  : 'لا توجد إعلانات في هذا النطاق — حرّك الخريطة',
              style: TextStyle(fontSize: 12.5.r, color: AppTheme.textFaint),
            ),
          ),
      ],
    );
  }

  /// One listing as a card over its pin.
  Widget _card(Property p) {
    return GestureDetector(
      onTap: () => _showSheet(<Property>[p]),
      child: SizedBox(
        width: 186,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Container(
              padding: EdgeInsets.fromLTRB(10.w, 5.h, 5.w, 5.h),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(999),
                border: Border.all(color: AppTheme.border),
                boxShadow: const <BoxShadow>[
                  BoxShadow(
                      color: Colors.black26,
                      blurRadius: 8,
                      offset: Offset(0, 3)),
                ],
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  Flexible(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        Text(
                          p.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                              fontSize: 10.5.r, fontWeight: FontWeight.bold),
                        ),
                        Text(
                          '${p.offerType.label} · ${propertyPriceLabel(p)}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                              fontSize: 9.5.r, color: AppTheme.accent),
                        ),
                      ],
                    ),
                  ),
                  SizedBox(width: 6.w),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(999),
                    child: RemoteImage(
                      url: p.coverImage ?? '',
                      width: 30.r,
                      height: 30.r,
                      fallbackIcon: Icons.home_rounded,
                      backgroundColor: AppTheme.tint,
                    ),
                  ),
                ],
              ),
            ),
            // The tail, so the card reads as belonging to the point under it.
            Transform.translate(
              offset: Offset(0, -1.h),
              child: Transform.rotate(
                angle: 0.785398,
                child: Container(
                  width: 9.r,
                  height: 9.r,
                  decoration: BoxDecoration(
                    color: Colors.white,
                    border: Border(
                      right: BorderSide(color: AppTheme.border),
                      bottom: BorderSide(color: AppTheme.border),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _searchField() {
    return Container(
      height: 42.h,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: AppTheme.border),
        boxShadow: const <BoxShadow>[
          BoxShadow(color: Colors.black12, blurRadius: 8, offset: Offset(0, 2)),
        ],
      ),
      child: TextField(
        controller: _search,
        onChanged: (String v) => setState(() => _query = v),
        style: TextStyle(fontSize: 12.5.r),
        decoration: InputDecoration(
          isDense: true,
          border: InputBorder.none,
          hintText: 'ابحث في المعروض على الخريطة…',
          hintStyle: TextStyle(fontSize: 12.5.r, color: AppTheme.textFaint),
          prefixIcon: Icon(Icons.search, size: 18.r, color: AppTheme.textFaint),
          contentPadding:
              EdgeInsets.symmetric(horizontal: 12.w, vertical: 11.h),
        ),
      ),
    );
  }

  Widget _iconButton(IconData icon, String tooltip, VoidCallback onTap) {
    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(999),
        child: Container(
          width: 42.h,
          height: 42.h,
          decoration: BoxDecoration(
            color: Colors.white,
            shape: BoxShape.circle,
            border: Border.all(color: AppTheme.border),
            boxShadow: const <BoxShadow>[
              BoxShadow(
                  color: Colors.black12, blurRadius: 8, offset: Offset(0, 2)),
            ],
          ),
          child: Icon(icon, size: 19.r, color: AppTheme.accent),
        ),
      ),
    );
  }

  Widget _pillButton({
    required IconData icon,
    required String label,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(999),
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: AppTheme.border),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(icon, size: 15.r, color: AppTheme.accent),
            SizedBox(width: 5.w),
            Text(label,
                style: TextStyle(
                    fontSize: 12.r,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.textPrimary)),
          ],
        ),
      ),
    );
  }

  Widget _offerChip(PropertyOfferGroup? group, String label) {
    final bool selected = _offer == group;
    return ChoiceChip(
      label: Text(label),
      selected: selected,
      selectedColor: AppTheme.accent,
      backgroundColor: Colors.white,
      labelStyle: TextStyle(
        fontSize: 12.r,
        fontWeight: FontWeight.bold,
        color: selected ? Colors.white : AppTheme.textPrimary,
      ),
      side: BorderSide(color: selected ? AppTheme.accent : AppTheme.border),
      onSelected: (_) {
        setState(() => _offer = group);
        // The source carries the filter, so it has to be rewritten before the
        // camera is refitted — otherwise the fit is computed for listings the
        // map is about to stop drawing.
        unawaited(_pushSource().then((_) => _fitAll()));
      },
    );
  }
}
