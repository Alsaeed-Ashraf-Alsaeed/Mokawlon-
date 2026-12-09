// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
// `hide`, not a bare import: the package exports its own `Settings` and
// `Size`, which collided with Firestore's `Settings` and collide with dart:ui's `Size`.
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart'
    hide Settings, Size;

import '../../data/api/properties_reads.dart';
import '../../data/arabic_count.dart';
import '../../data/properties/board_filters.dart';
import '../../data/models/property_model.dart';
import '../../data/properties/maps_config.dart';
import '../../data/properties/property_schema.dart';
import '../../logic/properties_cubit/properties_cubit.dart';
import '../../logic/properties_cubit/properties_states.dart';
import '../../styles/app_theme.dart';
import '../widgets/properties/add_property_button.dart';
import '../widgets/properties/board_filter_bar.dart';
import '../widgets/properties/board_filters_sheet.dart';
import '../widgets/properties/map_card_image.dart';
import '../widgets/properties/map_labels.dart';
import '../widgets/properties/map_ornaments.dart';
import '../widgets/properties/property_card.dart';
import '../widgets/properties/property_strip.dart';
import '../widgets/reads_again_when_shown.dart';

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
/// The **cards** say what a dot cannot — photo, price, title, how it is offered — before the tap, which is what makes
/// a property map worth opening instead of the list. They are drawn BY THE MAP (owner, 17 Nov 2026: the card «moves a
/// little bit when I move the map … it has to be stuck to the point it points at»): each is rendered once in Dart into
/// a style image ([MapCardImages]) and a native symbol layer places it on its point, in the same frame as the streets,
/// so it cannot trail the pin at pan, zoom, tilt or rotate. They were Flutter widgets placed from an async
/// `pixelsForCoordinates` after every camera move, always a frame late, with a whole-page `setState` per frame.
/// Overlap is the renderer's too: a card that would cover a newer one is not drawn, and its dot still is.
///
/// ## The whole screen, and the board's own filters
///
/// The owner, 17 Nov 2026: «remove the properties title on top, the map should cover the whole page; the search
/// bar and the 3D are good, keep them; below them a small filter button that does the exact same as the listings
/// properties». So the map runs edge to edge under the status bar, its controls float inside the top safe area —
/// «القائمة», the search, fit-all and 3D on one row; the small «الفلاتر» and the applied pills under them — and the
/// filters are the board's: the same drawer ([showBoardFiltersSheet]), the same [BoardFilters] on the cubit, the
/// same pills. Applying on the map re-reads the list too, so the two views never disagree; the offer is the
/// drawer's «نوع العرض», as on the list (the map's own «الكل / للبيع / للإيجار» is gone, and «الكل» across offers
/// with it: the list has no «all offers» either). Its old «الفلاتر والقائمة» popped the board's whole route and
/// landed on home.
///
/// ## Cost
///
/// One bounded read through `PropertiesCubit.loadPins()`, the board's filters
/// narrowing it on the server, held for the cubit's cache window under those
/// filters. Everything after that is on-device: no gesture touches the server.
/// Applying filters here is one board read and one pins read.
class PropertiesMapPage extends StatefulWidget {
  const PropertiesMapPage({super.key, this.onShowList, this.onAdd});

  /// «القائمة»: back to the board's list. The properties page hands its own switch here; opened alone (a test), the
  /// button pops this route instead.
  final VoidCallback? onShowList;

  /// «أضف عقارك»: the board's one door to a new listing, drawn over the map on the sheet's top edge ([_addButton]). The Scaffold's own
  /// floating button floats at the screen's foot, where the sheet's first card stands at rest, so the properties page draws none in map
  /// view and hands its door here instead (pathwalk item 51, the owner on 27 Nov 2026: «51-fix it»). Null: no button (the map opened alone).
  final VoidCallback? onAdd;

  /// Test hook: the bottom margin the wordmark and the «i» were given, as the in-view sheet's own extent puts it.
  @visibleForTesting
  static void Function(double marginBottom)? debugOrnamentLift;

  @override
  State<PropertiesMapPage> createState() => _PropertiesMapPageState();
}

class _PropertiesMapPageState extends State<PropertiesMapPage>
    with ReadsAgainWhenShown<PropertiesMapPage>, MapLabelsWokenWhenIdle<PropertiesMapPage> {
  static const String _sourceId = 'properties';
  static const String _clusterLayer = 'property-clusters';
  static const String _clusterCountLayer = 'property-cluster-count';
  static const String _pointLayer = 'property-points';
  static const String _cardLayer = 'property-cards';

  /// The zoom below which a tilt shows distortion rather than shape.
  static const double _minTilt = 12;

  /// The sheet along the map's foot covers the wordmark and the «i» unless they stand above it (Mapbox's terms: both
  /// visible and tappable): their margin follows the sheet's extent as it is dragged ([_syncOrnaments]).
  final GlobalKey _stackKey = GlobalKey(debugLabel: 'propertiesMapStack');

  /// The sheet's own size, read from it (a rebuilt sheet starts at its initial size and dispatches no notification for
  /// it, so an extent remembered from the notifications of the sheet before it covered the ornaments: review of fad822036).
  final DraggableScrollableController _sheet = DraggableScrollableController();
  static const double _sheetInitial = 0.28;

  /// «أضف عقارك» stands on the sheet's top edge while the sheet is at most this share of the map: above it the reader is reading the
  /// list, the sheet's top reaches the search row and the filters under it, and the button leaves ([_addButton]).
  static const double _addButtonHidesAbove = 0.5;

  /// Where the search row and «الفلاتر» under it end, in the map's own frame, and how tall «أضف عقارك» is: both measured after
  /// layout ([_measureClearance]), null before the first. On a 640-high phone with the keyboard up the map is about 340 high, and the
  /// button riding a sheet under half reached «الفلاتر» (the C1b re-check's N-5, L16): it leaves before its top passes their bottom
  /// and [_addButtonGapUnderControls].
  final GlobalKey _topControlsKey = GlobalKey(debugLabel: 'mapTopControls');
  final GlobalKey _addButtonBoxKey = GlobalKey(debugLabel: 'mapAddButtonBox');
  final ValueNotifier<({double controlsBottom, double buttonHeight})?> _clearance =
      ValueNotifier<({double controlsBottom, double buttonHeight})?>(null);
  static const double _addButtonGapUnderControls = 8;
  late final Listenable _addButtonFollows = Listenable.merge(<Listenable>[_sheet, _clearance]);
  double _lift = MapOrnaments.resting;

  MapboxMap? _map;
  List<Property> _pins = <Property>[];

  /// The store's cap was reached: the map shows the first pins, not all.
  bool _truncated = false;
  bool _loading = true;
  bool _failed = false;
  bool _styleReady = false;

  /// Reads of the pins started: an answer overtaken by a later read is dropped.
  int _reads = 0;

  /// The camera's bounds, so the sheet can say what is on screen rather than
  /// what exists. Null until the map reports one.
  CoordinateBounds? _viewport;

  /// The card images the map has asked for (the renderer's missing/unused events drive it).
  late final MapCardImages _cards = MapCardImages(
    add: (String id, MapCardBitmap b) async {
      final MapboxMap? map = _map;
      if (map == null) return;
      try {
        await map.style.addStyleImage(
            id, _cards.pixelRatio, MbxImage(width: b.width, height: b.height, data: b.png), false,
            const <ImageStretches?>[], const <ImageStretches?>[], null);
        _trace('add ok');
      } catch (_) {
        _trace('add fail');
      }
    },
    remove: (String id) async {
      final MapboxMap? map = _map;
      if (map == null) return;
      await map.style.removeStyleImage(id);
    },
    // New card images landed after the layout that asked for them: the same pins again, so the next layout places
    // them (see [MapCardImages]).
    layoutAgain: () async {
      final MapboxMap? map = _map;
      if (map == null || !_styleReady || !mounted) return;
      _trace('layout');
      await map.style.setStyleSourceProperty(_sourceId, 'data', _geojson);
    },
  );

  /// The card path's steps, as FIXED words in the device log (owner, 17 Nov 2026: «still no cards» after two builds).
  /// The map is a platform view — no test can watch it place a card — and the owner's phones are read only as COUNTS
  /// of a fixed string, never a raw line; so each step writes one, with no id, price or title in it: «MAPCARD layer
  /// ok|fail», «MAPCARD missing», «MAPCARD idle», «MAPCARD add ok|fail», «MAPCARD layout».
  static void _trace(String step) => debugPrint('MAPCARD $step');

  /// The camera the map opens on, built once — see the note at its use.
  static final CameraViewportState _openingViewport = CameraViewportState(
    center: Point(
      coordinates: Position(MapsConfig.defaultLng, MapsConfig.defaultLat),
    ),
    zoom: 4.6,
    pitch: 0,
  );

  /// Whether the reader has asked for the tilted view.
  ///
  /// Off, the pitch follows the zoom — see [_pitchFor] — because a tilt at
  /// country scale shows nothing but a smeared horizon. On, it is held at
  /// [MapsConfig.pitch3d] at every zoom, because a reader who pressed "3D"
  /// has said what they want more clearly than the heuristic can guess.
  bool _tilted = false;

  /// The zoom at which the whole Kingdom is in frame — the widest the camera
  /// is allowed to go. Measured once the map can measure it.
  double? _kingdomZoom;

  String _query = '';
  final TextEditingController _search = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // The cards are drawn at the screen's own density, so they are as sharp as the streets under them.
    _cards.pixelRatio = MediaQuery.devicePixelRatioOf(context);
    _cards.fontFamily = Theme.of(context).textTheme.bodyMedium?.fontFamily;
  }

  @override
  void dispose() {
    _search.dispose();
    _sheet.dispose();
    _clearance.dispose();
    super.dispose();
  }

  /// [_clearance] read from the laid-out page: the top controls' bottom edge in the stack's frame, and the button's height (laid out
  /// while it is hidden too, so a button that left can come back). Written only when it changed, after the frame, never during layout.
  void _measureClearance() {
    if (!mounted) return;
    final RenderObject? stack = _stackKey.currentContext?.findRenderObject();
    final RenderObject? controls = _topControlsKey.currentContext?.findRenderObject();
    final RenderObject? button = _addButtonBoxKey.currentContext?.findRenderObject();
    if (stack is! RenderBox || controls is! RenderBox || button is! RenderBox) return;
    if (!stack.hasSize || !controls.hasSize || !button.hasSize) return;
    final double bottom = controls.localToGlobal(Offset(0, controls.size.height), ancestor: stack).dy;
    final ({double controlsBottom, double buttonHeight}) next = (controlsBottom: bottom, buttonHeight: button.size.height);
    if (_clearance.value != next) _clearance.value = next;
  }

  void _measureClearanceAfterLayout() => WidgetsBinding.instance.addPostFrameCallback((Duration _) => _measureClearance());

  @override
  MapboxMap? get labelsMap => _map;

  /// A pin is a popup's worth of a property, not the property: the page
  /// needs its photos, description and phone, so it is fetched by id (G5)
  /// before it opens. Gone since the
  /// pins were read → a word, not an empty page.
  Future<void> _open(Property pin) async {
    _select(pin);
    final PropertiesCubit cubit = context.read<PropertiesCubit>();
    final Property? full = await cubit.loadById(pin.id);
    if (!mounted) return;
    if (full == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('لم يعد هذا الإعلان متاحًا')),
      );
      return;
    }
    openPropertyPage(context, full);
  }

  /// Shown again (an advertisement opened from the map closed, or a push heard while the map is on screen; owner, 12 Nov 2026:
  /// «update any page you navigate to it»): the pins read again from the server, quietly.
  @override
  Future<void> readAgain() => _load(reset: true, quiet: true);

  /// [quiet]: shown again. The pins, the cards and the sheet stay drawn while the read runs (no spinner), and a failure keeps
  /// them and says nothing; one that lands after the map's own failure clears it. The opening read, or a refresh, still under
  /// way is let finish.
  Future<void> _load({bool reset = false, bool quiet = false}) async {
    if (quiet && _loading) return;
    final int read = ++_reads;
    if (!quiet) {
      setState(() {
        _loading = true;
        _failed = false;
      });
    }
    try {
      final PinsResult result =
          await context.read<PropertiesCubit>().loadPins(reset: reset);
      if (!mounted || read != _reads) return;
      setState(() {
        _pins = result.pins;
        _truncated = result.truncated;
        _loading = false;
        _failed = false;
      });
      await _pushSource();
    } catch (_) {
      if (!mounted || read != _reads) return;
      if (quiet) return;
      setState(() {
        _loading = false;
        _failed = true;
      });
    }
  }

  /// The card of the listing last opened wears the accent border and is placed first where cards collide, so a
  /// reader coming back from it finds where they were.
  void _select(Property pin) {
    _cards.select(pin.id);
    final MapboxMap? map = _map;
    if (map == null || !_styleReady) return;
    unawaited(map.style.setStyleLayerProperty(_cardLayer, 'symbol-sort-key', _sortKey(pin.id)));
  }

  static List<Object> _sortKey(String? selected) => mapCardSortKey(selected);

  /// What the map draws: the pins the board's filters kept, as the server sent them.
  List<Property> get _shown => _pins;

  /// What the sheet lists: the drawn listings inside the current camera,
  /// narrowed by the search box. The map answers "what is here"; the sheet
  /// answers "what exactly", and both have to mean the same viewport.
  List<Property> get _inView {
    final CoordinateBounds? b = _viewport;
    final String q = _query.trim();
    final List<Property> rows = _shown.where((Property p) {
      if (b != null && !_within(b, p.lat!, p.lng!)) return false;
      if (q.isNotEmpty && !p.matchesQuery(q)) return false;
      return true;
    }).toList();
    return inBoardOrder(rows, context.read<PropertiesCubit>().boardSort);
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

  // ----------------------------------------------------------------- filters

  /// «الفلاتر» on the map: the board's own drawer, opened on the board's filters. Dismissed, nothing is read.
  Future<void> _openFilters() async {
    final PropertiesCubit cubit = context.read<PropertiesCubit>();
    final BoardFilters? picked = await showBoardFiltersSheet(context, initial: cubit.boardFilters);
    if (picked != null && mounted) await _applyFilters(picked);
  }

  /// The drawer's answer, a pill's «×» or «مسح الكل»: to the cubit whole — the list is read again with them, so it
  /// says the same when the reader goes back — then the pins for them, and the camera onto what is left. The same
  /// filters again (only the order moved, say) read no pins: the cache is held under the filters.
  Future<void> _applyFilters(BoardFilters next) async {
    final PropertiesCubit cubit = context.read<PropertiesCubit>();
    final BoardFilters before = cubit.boardFilters;
    unawaited(cubit.applyBoardFilters(next));
    setState(() {});
    if (before.copyWith(sort: PropertySort.newest) == next.copyWith(sort: PropertySort.newest)) return;
    await _load();
    if (mounted) await _fitAll();
  }

  // ------------------------------------------------------------------ source

  String get _geojson => mapPinsGeoJson(_shown);

  Future<void> _pushSource() async {
    final MapboxMap? map = _map;
    _cards.pins(_shown);
    if (map == null || !_styleReady) return;
    await map.style.setStyleSourceProperty(_sourceId, 'data', _geojson);
  }

  Future<void> _onStyleLoaded(StyleLoadedEventData _) async {
    final MapboxMap? map = _map;
    if (map == null) return;
    // A style loaded again took every image with it.
    _cards.clear();
    // Street and place names in Arabic (pathwalk F06).
    await localizeMapLabels(map);

    await map.style.addSource(
      GeoJsonSource(
        id: _sourceId,
        data: _geojson,
        cluster: true,
        // NOT the site's numbers, whatever this said before: `PropertiesMap.tsx` clusters at radius 60 to zoom 14.
        // The app's are its own (the card is wider than the site's marker); the site is phase 2.
        clusterRadius: 56,
        clusterMaxZoom: 15,
      ),
    );

    // The cluster's circle, its count, and the loose dot: all three with NO SLOT, like the cards
    // ([propertyClusterLayer] says why).
    await map.style.addLayer(propertyClusterLayer(id: _clusterLayer, sourceId: _sourceId));
    await map.style.addLayer(propertyClusterCountLayer(id: _clusterCountLayer, sourceId: _sourceId));
    await map.style.addLayer(propertyPointLayer(id: _pointLayer, sourceId: _sourceId));

    // The card over each loose dot, drawn by the map from the point: its image is `card-<id>`, asked for by the
    // renderer when it wants to place one ([MapCardImages.missing]). Anchored at the tail's tip, lifted onto the
    // dot; upright to the screen whatever the tilt; a card that would overlap a better-ranked one is left out.
    // Never in the way of the pins: a card layer the style refuses is written down, and the map still opens.
    try {
      await map.style.addLayer(propertyCardLayer(id: _cardLayer, sourceId: _sourceId, sortKey: _sortKey(_cards.selected)));
      _trace('layer ok');
    } catch (_) {
      _trace('layer fail');
    }

    _styleReady = true;

    // Push the data again now that the gate is open.
    //
    // The source above was created with whatever `_geojson` held at that
    // instant, and `_load` runs concurrently: if it finished *during* this
    // method — after `addSource`, before `_styleReady` — then its own
    // `_pushSource` was turned away by the flag and the source kept the empty
    // collection it was born with. The map then drew nothing at all while the
    // sheet cheerfully listed nine listings, which is exactly the shape of
    // that bug. Re-pushing is idempotent and costs one style call.
    await _pushSource();
    await _openOnKingdom();
  }

  /// Where the wordmark and the «i» stand: above the in-view sheet at its current size, or at rest while it is not
  /// there (the pins loading, or failed). [minMove]: while the sheet is being dragged only a jump of that many pixels
  /// is worth the two platform calls it costs; the end of the drag settles the exact margin.
  void _syncOrnaments({double minMove = 1}) {
    if (!mounted) return;
    final RenderObject? stack = _stackKey.currentContext?.findRenderObject();
    final double height = stack is RenderBox && stack.hasSize ? stack.size.height : 0;
    final bool sheet = !_loading && !_failed;
    final double extent = sheet ? (_sheet.isAttached ? _sheet.size : _sheetInitial) : 0;
    final double lift = MapOrnaments.above(extent * height);
    if ((lift - _lift).abs() < minMove) return;
    _lift = lift;
    PropertiesMapPage.debugOrnamentLift?.call(lift);
    final MapboxMap? map = _map;
    if (map != null) unawaited(MapOrnaments.place(map, marginBottom: lift));
  }

  Future<void> _onMapCreated(MapboxMap map) async {
    _map = map;
    await map.scaleBar.updateSettings(ScaleBarSettings(enabled: false));
    await MapOrnaments.place(map, marginBottom: _lift);

    map.addInteraction(
      TapInteraction.onMap((MapContentGestureContext ctx) => _onTap(ctx)),
    );
  }

  /// A tap anywhere: a card opens its listing, a cluster opens its listings, a bare pin opens its own.
  ///
  /// Queried against the rendered layers rather than against `_shown` by
  /// distance, because the SDK is the only thing that knows which points it
  /// merged into which cluster at this zoom — and which cards it placed.
  Future<void> _onTap(MapContentGestureContext ctx) async {
    final MapboxMap? map = _map;
    if (map == null || !_styleReady) return;

    // The card first, at the exact point: it is large, drawn above the rest, and what the reader can already read.
    final List<QueriedRenderedFeature?> cards = await map.queryRenderedFeatures(
      RenderedQueryGeometry.fromScreenCoordinate(ctx.touchPosition),
      RenderedQueryOptions(layerIds: <String>[_cardLayer], filter: null),
    );
    for (final QueriedRenderedFeature? f in cards) {
      final Property? p = f == null ? null : _propertyOf(f.queriedFeature.feature);
      if (p != null && mounted) {
        await _open(p);
        return;
      }
    }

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
  double _pitchFor(double zoom) {
    if (_tilted) return MapsConfig.pitch3d;
    const double flatBelow = 9, fullAt = 14;
    if (zoom <= flatBelow) return 0;
    if (zoom >= fullAt) return MapsConfig.pitch3d;
    return MapsConfig.pitch3d * (zoom - flatBelow) / (fullAt - flatBelow);
  }

  /// The largest knot of listings that sit within about a city of each other.
  ///
  /// Used by [_toggleTilt] to answer "where should 3D take me". Fitting *all*
  /// listings instead is what produced the view from orbit: the seed data
  /// spans Riyadh, Jeddah and Dammam, so the only camera containing every pin
  /// is one that contains the Kingdom, and tilting that is a picture of the
  /// horizon. One city, filled, is what the reader wanted from the button.
  ///
  /// A quarter-degree bucket is roughly 25 km — close enough that two listings
  /// in it are in the same city, coarse enough that a city is not split across
  /// four cells. Cheap: one pass over at most `PIN_LIMIT` items, no queries.
  List<Property> _densestGroup() {
    final Map<String, List<Property>> cells = <String, List<Property>>{};
    for (final Property p in _shown) {
      final String key =
          '${(p.lat! * 4).floor()}:${(p.lng! * 4).floor()}';
      (cells[key] ??= <Property>[]).add(p);
    }
    List<Property> best = const <Property>[];
    for (final List<Property> group in cells.values) {
      if (group.length > best.length) best = group;
    }
    return best;
  }

  /// Flips between the flat and the tilted view.
  ///
  /// Turning it on from a country-wide zoom also moves in: pitch alone at that
  /// scale produces a horizon and no readable ground, so the button would
  /// appear to do nothing. [_minTilt] is the zoom at which a tilt starts to
  /// show building shape rather than just distortion.
  Future<void> _toggleTilt() async {
    final MapboxMap? map = _map;
    if (map == null) return;
    setState(() => _tilted = !_tilted);
    final CameraState cam = await map.getCameraState();

    // Turning 3D on from a country-wide view has to move as well as tilt, and
    // *where* it moves matters: the centre of a Kingdom-wide camera is empty
    // desert, so tilting in place landed the reader at zoom 12 over Dwarah
    // looking at nothing, with the sheet reading «0». Going to the listings
    // instead is the only destination that makes the button worth pressing.
    if (_tilted && cam.zoom < _minTilt) {
      final List<Property> here = _densestGroup();
      if (here.isNotEmpty) {
        await _fitTo(map, here, maxZoom: 16, minZoom: _minTilt);
        return;
      }
    }

    await map.flyTo(
      // `center` is passed explicitly even though it does not change. A
      // `CameraOptions` with a null center animates nothing at all — the
      // button flipped its label and the camera sat exactly where it was.
      CameraOptions(
        center: cam.center,
        zoom: cam.zoom,
        pitch: _pitchFor(cam.zoom),
      ),
      MapAnimationOptions(duration: 700),
    );
  }

  /// The Kingdom, corner to corner. Every pin is inside it — the API refuses
  /// one that is not (property-routes.ts) — so it is both the opening view and the widest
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
    double? minZoom,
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
    final double? floor = minZoom ?? _kingdomZoom;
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

  /// The camera settled: the viewport the sheet counts, and the cards of the loose dots on screen.
  ///
  /// The cards are ASKED FOR here, not only when the renderer reports a missing image: that report reaches Dart
  /// after the layout that sent it, and two builds showed no card at all on the owner's phones. The dots the map
  /// drew without clustering are read off the render (as the old floating cards found theirs, which did show), their
  /// images registered, and the queue's [MapCardImages.layoutAgain] then hands the map its pins once more.
  Future<void> _settled() async {
    final MapboxMap? map = _map;
    if (map == null || !_styleReady) return;
    final Size screen = MediaQuery.sizeOf(context);
    try {
      final List<QueriedRenderedFeature?> loose = await map.queryRenderedFeatures(
        RenderedQueryGeometry.fromScreenBox(
          ScreenBox(min: ScreenCoordinate(x: 0, y: 0), max: ScreenCoordinate(x: screen.width, y: screen.height)),
        ),
        RenderedQueryOptions(layerIds: <String>[_pointLayer], filter: null),
      );
      _trace('idle');
      final List<String> ids = <String>[
        for (final QueriedRenderedFeature? f in loose)
          if (f != null && _propertyOf(f.queriedFeature.feature) != null) _propertyOf(f.queriedFeature.feature)!.id,
      ];
      _cards.want(ids.take(40));
    } catch (_) {
      // The sheet's viewport below still matters more than a card.
    }
    final CameraState cam = await map.getCameraState();
    final CoordinateBounds bounds = await map.coordinateBoundsForCamera(
      CameraOptions(
        center: cam.center,
        zoom: cam.zoom,
        bearing: cam.bearing,
        pitch: cam.pitch,
      ),
    );
    if (!mounted) return;
    setState(() => _viewport = bounds);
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
                          clusterSheetTitle(items.length),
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
                        _open(items[i]);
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

    final Widget body = !MapsConfig.canRenderMaps
          ? Center(
              child: Padding(
                padding: EdgeInsets.symmetric(horizontal: 32.w),
                child: Text(
                  // Two different absences, and the reader can act on only
                  // one of them. A missing token is our problem; an old GPU
                  // is theirs to know about, and telling them the app is at
                  // fault would send them to support over a device limit.
                  MapsConfig.configured
                      ? 'جهازك لا يدعم عرض الخريطة، ويمكنك تصفح الإعلانات '
                          'من القائمة'
                      : 'الخريطة غير متاحة في هذه النسخة',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 13.r, color: AppTheme.textFaint),
                ),
              ),
            )
          : Stack(
              key: _stackKey,
              children: <Widget>[
                MapWidget(
                  key: const ValueKey<String>('properties-map'),
                  styleUri: MapsConfig.styleUri,
                  onMapCreated: _onMapCreated,
                  onStyleLoadedListener: _onStyleLoaded,
                  // Idle only, never "camera changed": nothing in Dart moves with the camera any more, so a pan is
                  // the map's own work, with no platform round trip and no rebuild in it. The sheet's viewport is
                  // read once the camera settles.
                  // Street names are drawn late unless the map is asked to repaint once it has settled (see [MapLabelsWake]).
                  // `_settled()` still runs on EVERY idle, a burst's own repaints included: skipping those would leave the sheet's
                  // count and the cards stale for the length of a burst if the reader moved the camera meanwhile. The burst rule
                  // itself relies on the idle that its 6th repaint raises (it is how a camera that moved during the burst gets
                  // its own), so this handler must keep hearing every idle (review of 0be51054c, SF1).
                  onMapIdleListener: (MapIdleEventData _) {
                    unawaited(labelsIdle());
                    unawaited(_settled());
                  },
                  // The cards: the renderer asks for the image of each card it wants to place, and says when it
                  // no longer draws one.
                  onStyleImageMissingListener: (StyleImageMissingEventData e) {
                    _trace('missing');
                    _cards.missing(e.id);
                  },
                  onStyleImageUnusedListener: (StyleImageUnusedEventData e) => _cards.unused(e.id),
                  // [_openingViewport], not a fresh instance.
                  //
                  // `MapWidget` re-applies `viewport` whenever it is not
                  // `==` the previous build's, and `CameraViewportState` does
                  // not override `==` — so a literal constructed here is a new
                  // object every build and the camera is snapped back to it on
                  // every `setState`. When the old cards called `setState` on
                  // each camera change, that was every frame of every gesture:
                  // the 3D button, the fit button and the cluster sheet's
                  // «تكبير» all appeared dead, because the camera was pulled
                  // home before the animation could show. One instance held in
                  // a field is `==` itself, so the opening camera is applied
                  // once and imperative moves survive.
                  viewport: _openingViewport,
                ),

                // Top: «القائمة», the search box and the two map controls on one row, the small «الفلاتر» and
                // the applied pills under them — inside the status bar's safe area, the map running under it.
                Positioned(
                  top: MediaQuery.paddingOf(context).top + 8.h,
                  left: 10.w,
                  right: 10.w,
                  // Its bottom edge is where «أضف عقارك» must stay under ([_clearance]).
                  child: Column(
                    key: _topControlsKey,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: <Widget>[
                      Row(
                        children: <Widget>[
                          _listButton(),
                          SizedBox(width: 6.w),
                          Expanded(child: _searchField()),
                          SizedBox(width: 6.w),
                          _iconButton(
                            Icons.center_focus_strong_rounded,
                            'إظهار كل الإعلانات',
                            () => unawaited(_fitAll()),
                          ),
                          SizedBox(width: 6.w),
                          _tiltButton(),
                        ],
                      ),
                      SizedBox(height: 8.h),
                      // Rebuilt from the cubit's board state: a filter lifted anywhere shows here at once.
                      BlocBuilder<PropertiesCubit, PropertiesStates>(
                        buildWhen: (PropertiesStates _, PropertiesStates next) => next is PropertiesBoardState,
                        builder: (BuildContext context, PropertiesStates _) {
                          // The applied pills come and go, and the row's height with them: the button's clearance is read again.
                          _measureClearanceAfterLayout();
                          final BoardFilters filters = context.read<PropertiesCubit>().boardFilters;
                          return Row(
                            children: <Widget>[
                              BoardFiltersButton(
                                key: const ValueKey<String>('mapFiltersButton'),
                                active: filters.activeCount,
                                onTap: () => unawaited(_openFilters()),
                                onMap: true,
                                compact: true,
                              ),
                              SizedBox(width: 6.w),
                              Expanded(
                                child: BoardAppliedTags(
                                  key: const ValueKey<String>('mapAppliedTags'),
                                  filters: filters,
                                  onOpen: () => unawaited(_openFilters()),
                                  onApply: (BoardFilters next) => unawaited(_applyFilters(next)),
                                  onMap: true,
                                  // Room for the pills' shadows inside the scroll's clip.
                                  padding: EdgeInsets.symmetric(vertical: 2.h),
                                ),
                              ),
                            ],
                          );
                        },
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
                  NotificationListener<Notification>(
                    onNotification: (Notification n) {
                      // Dragged: a jump of 8 px or more; let go (or settled): the exact margin.
                      if (n is DraggableScrollableNotification) {
                        _syncOrnaments(minMove: 8);
                      } else if (n is ScrollEndNotification) {
                        _syncOrnaments(minMove: 0.5);
                      }
                      return false;
                    },
                    child: DraggableScrollableSheet(
                    controller: _sheet,
                    initialChildSize: _sheetInitial,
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
                              onTap: () => _open(p),
                            );
                          },
                        ),
                      );
                    },
                    ),
                  ),

                // «أضف عقارك», last so it is on top of everything (it never overlaps the sheet: it stands on its edge).
                if (widget.onAdd != null) _addButton(widget.onAdd!),
              ],
            );

    // After this frame's layout (the pins have loaded, the sheet is there): the ornaments follow it.
    WidgetsBinding.instance.addPostFrameCallback((_) => _syncOrnaments());

    // Inside the properties page, its Scaffold holds the map and draws no floating button in map view: «أضف عقارك» is this page's own
    // ([_addButton]), over the sheet. Opened alone, a bare Scaffold: no title row on the map, ever.
    if (widget.onShowList != null) return body;
    return Scaffold(backgroundColor: AppTheme.surface, body: body);
  }

  /// «أضف عقارك» over the map, at the START (the right), standing above the sheet AND above Mapbox's two marks, whichever side of the
  /// map either is on (pathwalk item 51: the Scaffold's own button floated at the screen's foot, over the sheet's first card at rest; the
  /// owner on 27 Nov 2026: «51-fix it»; the review's H-1, and the owner's pick «lift it above both marks on every platform»).
  ///
  /// The marks are lifted onto the sheet's top edge ([_syncOrnaments]) and their sides are the platform's: Android has both at the left;
  /// iOS has the wordmark at the leading edge and the 44 x 44 «i» at the trailing one, and leading is the RIGHT on an iPhone in Arabic
  /// ([MapOrnaments]'s note). So the button stands at [MapOrnaments.clearOfMarks]: above the tallest mark's top and a gap, wherever it is.
  /// It follows the sheet as it is dragged and leaves while the sheet is above [_addButtonHidesAbove] of the map, parked where it stood
  /// at that half (it never rides up to the search row after it has gone). It also leaves while its top would stand over the search
  /// row and «الفلاتر» under it ([_clearance], L16): on a short map, the keyboard up, that happens under half. With no sheet (the pins
  /// loading or failed) it stands above the marks at the foot. Hidden, it takes no tap and has no label for a screen reader.
  Widget _addButton(VoidCallback onAdd) {
    return Positioned.fill(
      child: LayoutBuilder(
        builder: (BuildContext context, BoxConstraints box) {
          // The map's height changed (the keyboard, a rotation): the button's height and the controls' edge are read again after it.
          _measureClearanceAfterLayout();
          return ListenableBuilder(
            listenable: _addButtonFollows,
            builder: (BuildContext context, Widget? _) {
              final bool sheet = !_loading && !_failed;
              final double fraction = sheet ? (_sheet.isAttached ? _sheet.size : _sheetInitial) : 0;
              final double standing = math.min(fraction, _addButtonHidesAbove) * box.maxHeight;
              final double bottom = MapOrnaments.clearOfMarks(standing, safeBottom: MediaQuery.paddingOf(context).bottom);
              final ({double controlsBottom, double buttonHeight})? clear = _clearance.value;
              final bool underControls =
                  clear == null || box.maxHeight - bottom - clear.buttonHeight >= clear.controlsBottom + _addButtonGapUnderControls;
              final bool shown = fraction <= _addButtonHidesAbove && underControls;
              return Align(
                alignment: AlignmentDirectional.bottomStart,
                child: Padding(
                  padding: EdgeInsetsDirectional.only(start: kFloatingActionButtonMargin, bottom: bottom),
                  child: IgnorePointer(
                    ignoring: !shown,
                    child: ExcludeSemantics(
                      excluding: !shown,
                      child: AnimatedOpacity(
                        opacity: shown ? 1 : 0,
                        duration: const Duration(milliseconds: 150),
                        curve: Curves.easeOut,
                        child: KeyedSubtree(
                          key: _addButtonBoxKey,
                          child: AddPropertyButton(
                            key: const ValueKey<String>('mapAddButton'),
                            heroTag: 'addPropertyOnMap',
                            onPressed: onAdd,
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              );
            },
          );
        },
      ),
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
                  mapSheetFromCount(shown.length, truncated: _truncated),
                  style:
                      TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
                ),
            ],
          ),
        ),
        if (inView.isEmpty) _emptySheet(shown),
      ],
    );
  }

  /// Why the sheet is empty, and the way out when the filters are why: no pin the filters keep → «مسح الفلاتر» (the
  /// order kept, as the list's own way out keeps it); none at all → nothing is published yet; pins elsewhere → move
  /// the map.
  Widget _emptySheet(List<Property> shown) {
    final BoardFilters filters = context.read<PropertiesCubit>().boardFilters;
    final bool filtered = shown.isEmpty && filters.narrows;
    // At the start (the right), never centred. (Kept from 17 Nov 2026, when the Scaffold's «أضف عقارك» floated over this sheet's bottom
    // left and a centred «مسح الفلاتر» sat under its corner on a 360-wide phone; the button now stands above the sheet, and the layout
    // was left as it was.)
    return Container(
      width: double.infinity,
      padding: EdgeInsets.fromLTRB(16.w, filtered ? 18.h : 28.h, 16.w, filtered ? 18.h : 28.h),
      child: Column(
        // The row's whole width, or the sheet's centred column shrinks it to the line and centres that.
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: filtered ? CrossAxisAlignment.start : CrossAxisAlignment.center,
        children: <Widget>[
          Text(
            filtered
                ? 'لا توجد نتائج مطابقة — جرّب تعديل الفلاتر'
                : shown.isEmpty
                    ? 'لا توجد إعلانات منشورة بعد'
                    : 'لا توجد إعلانات في هذا النطاق — حرّك الخريطة',
            style: TextStyle(fontSize: 12.5.r, color: AppTheme.textFaint),
          ),
          if (filtered) ...<Widget>[
            SizedBox(height: 10.h),
            OutlinedButton.icon(
              key: const ValueKey<String>('mapEmptyClear'),
              onPressed: () => unawaited(_applyFilters(filters.cleared().copyWith(sort: filters.sort))),
              icon: Icon(Icons.filter_alt_off_outlined, size: 18.r),
              label: Text('مسح الفلاتر', style: TextStyle(fontSize: 13.r)),
              style: OutlinedButton.styleFrom(
                foregroundColor: AppTheme.accent,
                side: BorderSide(color: AppTheme.accent),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
              ),
            ),
          ],
        ],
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

  /// The tilt switch.
  ///
  /// Labelled rather than iconographic: there is no glyph that reads as
  /// "tilt the camera", and «3D»/«2D» are understood in Arabic unchanged. It
  /// shows the state you would move *to*, the way a play/pause button does.
  Widget _tiltButton() {
    return Tooltip(
      message: _tilted ? 'العرض المسطح' : 'العرض ثلاثي الأبعاد',
      child: InkWell(
        onTap: () => unawaited(_toggleTilt()),
        borderRadius: BorderRadius.circular(999),
        child: Container(
          width: 42.h,
          height: 42.h,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: _tilted ? AppTheme.accent : Colors.white,
            shape: BoxShape.circle,
            border: Border.all(
              color: _tilted ? AppTheme.accent : AppTheme.border,
            ),
            boxShadow: const <BoxShadow>[
              BoxShadow(
                  color: Colors.black12, blurRadius: 8, offset: Offset(0, 2)),
            ],
          ),
          child: Text(
            _tilted ? '2D' : '3D',
            style: TextStyle(
              fontSize: 12.r,
              fontWeight: FontWeight.bold,
              color: _tilted ? Colors.white : AppTheme.accent,
            ),
          ),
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

  /// «القائمة»: back to the board's list (the properties page's own view), or, opened alone, back.
  Widget _listButton() {
    return Tooltip(
      message: 'عرض القائمة',
      child: InkWell(
        key: const ValueKey<String>('mapListButton'),
        onTap: widget.onShowList ?? () => Navigator.of(context).maybePop(),
        borderRadius: BorderRadius.circular(999),
        child: Container(
          height: 42.h,
          padding: EdgeInsets.symmetric(horizontal: 12.w),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(999),
            border: Border.all(color: AppTheme.border),
            boxShadow: const <BoxShadow>[
              BoxShadow(color: Colors.black12, blurRadius: 8, offset: Offset(0, 2)),
            ],
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Icon(Icons.view_list_rounded, size: 18.r, color: AppTheme.accent),
              SizedBox(width: 4.w),
              Text(
                'القائمة',
                style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: AppTheme.accent),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The drawn listings as GeoJSON — the id (which names the card image) and the rank the cards collide by
/// ([mapCardSortKey]), because everything else the card says is already in memory and drawn into its image.
String mapPinsGeoJson(List<Property> pins) => jsonEncode(<String, Object?>{
      'type': 'FeatureCollection',
      'features': <Object?>[
        for (final (int i, Property p) in pins.indexed)
          <String, Object?>{
            'type': 'Feature',
            'properties': <String, Object?>{'id': p.id, 'rank': i},
            'geometry': <String, Object?>{
              'type': 'Point',
              'coordinates': <double>[p.lng!, p.lat!],
            },
          },
      ],
    });

/// Where cards collide, lower is placed first: the card last opened, then the newest (the pins come newest first, and
/// `rank` is that order in the source).
List<Object> mapCardSortKey(String? selected) => <Object>[
      'case',
      <Object>['==', <Object>['get', 'id'], selected ?? ''],
      -1,
      <Object>['get', 'rank'],
    ];

/// The radius of a cluster's circle, growing with its count so a big cluster reads as big before the number is
/// legible: 18, 22 from 10, 27 from 25.
const List<Object> kClusterRadius = <Object>[
  'step',
  <Object>['get', 'point_count'],
  18.0,
  10,
  22.0,
  25,
  27.0,
];

/// The room the count keeps clear around itself, in pixels on each side of its text: wider than the gap between the
/// count's text and its circle's edge (the largest circle is 27 + a 3 stroke from the centre, the count's text is at
/// least ~7 high each way), so the box the count reserves covers its whole circle. `text-padding` is zoom-only in
/// the style spec, so it cannot follow [kClusterRadius] per count: one number sized for the largest circle.
const double kClusterCountPadding = 24;

/// The circle of a cluster.
///
/// NO SLOT, on purpose (pathwalk W8-2, the WALK-8 device walk of 9 Dec 2026: at the Kingdom zoom «الرياض» and
/// «بريدة» sat on their cluster circles and hid the counts). These three were in the `top` slot, which on Standard is
/// above the POI labels and BEHIND the place labels, so a city name was drawn over its city's cluster. An unslotted
/// layer is above every slot, as the cards' layer has been since 17 Nov ([propertyCardLayer]); the comment that put
/// these in `top` said an unslotted layer lands underneath, which the cards on Small_Phone showed is not so.
CircleLayer propertyClusterLayer({required String id, required String sourceId}) {
  return CircleLayer(
    id: id,
    sourceId: sourceId,
    filter: <Object>['has', 'point_count'],
    circleColor: AppTheme.accent.toARGB32(),
    circleStrokeColor: Colors.white.toARGB32(),
    circleStrokeWidth: 3,
    circleRadiusExpression: kClusterRadius,
  );
}

/// The count, drawn natively over its cluster's circle.
///
/// This was a Flutter badge for one revision, because a first attempt at a symbol layer drew nothing. That attempt
/// named 'DIN Offc Pro Medium' — the *classic* styles' font, absent from Standard's glyph set — and a symbol layer
/// whose font does not resolve renders no text at all. The stack below is the style spec's own default, which
/// Mapbox's glyph endpoint serves for every style. Native matters beyond tidiness: a Flutter badge is placed in
/// screen pixels, so during a pan it slid away from its circle; text in the style is drawn from the geometry, in the
/// same frame as the circle, and cannot drift.
///
/// No slot, like the circle ([propertyClusterLayer]). It always draws (`textAllowOverlap`), and it TAKES PART in
/// placement (`textIgnorePlacement` false, which it was not): symbols are placed from the top layer down, so the
/// count is placed before the basemap's names, and a city or street name whose box meets the room it keeps
/// ([kClusterCountPadding], its whole circle) is left out instead of being drawn across it.
SymbolLayer propertyClusterCountLayer({required String id, required String sourceId}) {
  return SymbolLayer(
    id: id,
    sourceId: sourceId,
    filter: <Object>['has', 'point_count'],
    textFieldExpression: <Object>['get', 'point_count_abbreviated'],
    textFont: <String>['Open Sans Regular', 'Arial Unicode MS Regular'],
    textSize: 13,
    textColor: Colors.white.toARGB32(),
    textAllowOverlap: true,
    textIgnorePlacement: false,
    textPadding: kClusterCountPadding,
  );
}

/// The unclustered dot: where the listing is, always drawn — a card that collides with a newer one is not, and its
/// dot still says something is there. No slot, like the clusters ([propertyClusterLayer]): in `top` a place name
/// was drawn over it.
CircleLayer propertyPointLayer({required String id, required String sourceId}) {
  return CircleLayer(
    id: id,
    sourceId: sourceId,
    filter: <Object>[
      '!',
      <Object>['has', 'point_count'],
    ],
    circleColor: AppTheme.accent.toARGB32(),
    circleStrokeColor: Colors.white.toARGB32(),
    circleStrokeWidth: 2,
    circleRadius: 6,
  );
}

/// The layer that draws the cards, from the pins' source. Its image name for a pin is the one [MapCardImages]
/// registers (`card-<id>`, the same [MapCardImages.prefix]); anchored at the tail's tip and lifted onto the dot; upright
/// to the screen whatever the tilt; a card that would overlap a better-ranked one ([sortKey], lower first) is not drawn.
SymbolLayer propertyCardLayer({required String id, required String sourceId, required List<Object> sortKey}) {
  return SymbolLayer(
    id: id,
    sourceId: sourceId,
    // NO SLOT, on purpose: on Standard an unslotted layer sits above every slot, the basemap's own labels included,
    // and symbol placement runs from the top layer down — so a card is placed before any city or street name and the
    // name yields to it. In the `top` slot the names were placed first and every card collided with one and was left
    // out: on Small_Phone, 6 of 6 cards registered and none drawn (owner, 17 Nov 2026: «still no cards»).
    filter: <Object>[
      '!',
      <Object>['has', 'point_count'],
    ],
    iconImageExpression: <Object>[
      'concat',
      MapCardImages.prefix,
      <Object>['get', 'id'],
    ],
    iconAnchor: IconAnchor.BOTTOM,
    iconOffset: <double>[0, -4],
    iconAllowOverlap: false,
    iconIgnorePlacement: false,
    iconPitchAlignment: IconPitchAlignment.VIEWPORT,
    iconRotationAlignment: IconRotationAlignment.VIEWPORT,
    symbolSortKeyExpression: sortKey,
  );
}

/// The map's list in the board's order (the drawer's «الترتيب»). The pins come newest first from the server, so
/// newest is their order and oldest its reverse; by price, an advert with no price (0) is the tail both ways, as
/// on the list. Ties keep the server's order.
List<Property> inBoardOrder(List<Property> rows, PropertySort sort) {
  switch (sort) {
    case PropertySort.newest:
      return rows;
    case PropertySort.oldest:
      return rows.reversed.toList();
    case PropertySort.priceAsc:
    case PropertySort.priceDesc:
      final List<(int, Property)> indexed = <(int, Property)>[
        for (int i = 0; i < rows.length; i++) (i, rows[i]),
      ];
      indexed.sort(((int, Property) a, (int, Property) b) {
        final bool aNone = a.$2.price <= 0, bNone = b.$2.price <= 0;
        if (aNone != bNone) return aNone ? 1 : -1;
        if (!aNone) {
          final int by = sort == PropertySort.priceAsc
              ? a.$2.price.compareTo(b.$2.price)
              : b.$2.price.compareTo(a.$2.price);
          if (by != 0) return by;
        }
        return a.$1.compareTo(b.$1);
      });
      return <Property>[for (final (int, Property) e in indexed) e.$2];
  }
}
