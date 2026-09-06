import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_map_marker_cluster/flutter_map_marker_cluster.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:latlong2/latlong.dart';

import '../../data/models/property_model.dart';
import '../../data/properties/maps_config.dart';
import '../../data/properties/property_schema.dart';
import '../../logic/properties_cubit/properties_cubit.dart';
import '../../styles/app_theme.dart';
import '../widgets/home/remote_image.dart';
import '../widgets/properties/property_card.dart';
import '../widgets/properties/property_strip.dart';

/// Every live listing on one map, clustered.
///
/// A cluster here is not a dead end. Tapping one opens a sheet listing the
/// listings it holds — the same tile the board uses, so a district with twelve
/// villas can be read without zooming twelve times — and the sheet's "تكبير"
/// fits the camera to that cluster. A lone pin opens the same sheet with one
/// row. Both go to the listing page through [openPropertyPage], exactly as a
/// board row does.
///
/// Cost: one bounded read through `PropertiesCubit.loadPins()`, held for the
/// cubit's cache window, then everything is on-device — `flutter_map` clusters
/// the markers itself and no gesture touches Firestore. Same tiles, same
/// public token and no native SDK, as [MapsConfig] explains.
class PropertiesMapPage extends StatefulWidget {
  const PropertiesMapPage({super.key, this.offerGroup});

  /// When set, only that offer's listings are drawn; the board passes the tab
  /// it was on so the map answers the question the reader was already asking.
  final PropertyOfferGroup? offerGroup;

  @override
  State<PropertiesMapPage> createState() => _PropertiesMapPageState();
}

class _PropertiesMapPageState extends State<PropertiesMapPage> {
  final MapController _controller = MapController();
  List<Property> _pins = <Property>[];
  bool _loading = true;
  bool _failed = false;
  PropertyOfferGroup? _offer;
  /// The bounds of the last camera position, so the sheet can say what is on
  /// screen rather than what exists. Null until the map reports one.
  LatLngBounds? _viewport;
  String _query = '';
  final TextEditingController _search = TextEditingController();

  @override
  void initState() {
    super.initState();
    _offer = widget.offerGroup;
    _load();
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
      _fitAll();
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
    final LatLngBounds? b = _viewport;
    final String q = _query.trim();
    return _shown.where((Property p) {
      if (b != null && !b.contains(LatLng(p.lat!, p.lng!))) return false;
      if (q.isNotEmpty && !p.matchesQuery(q)) return false;
      return true;
    }).toList();
  }

  void _fitAll() {
    final List<Property> shown = _shown;
    if (shown.isEmpty) return;
    if (shown.length == 1) {
      _controller.move(LatLng(shown.first.lat!, shown.first.lng!), 14);
      return;
    }
    final LatLngBounds bounds = LatLngBounds.fromPoints(
      shown.map((Property p) => LatLng(p.lat!, p.lng!)).toList(),
    );
    _controller.fitBounds(
      bounds,
      options: FitBoundsOptions(padding: EdgeInsets.all(48.r), maxZoom: 13),
    );
  }

  /// One listing as a card on the map.
  ///
  /// A dot says a listing exists and nothing else, so every dot costs a tap to
  /// find out whether it was worth tapping. Photo, title and price answer that
  /// before the tap — which is what makes a property map worth opening instead
  /// of the list. Clustering keeps the count bounded: only listings far enough
  /// apart to stand alone are ever drawn as cards.
  Marker _marker(Property p) {
    return Marker(
      key: ValueKey<String>(p.id),
      point: LatLng(p.lat!, p.lng!),
      width: 186,
      height: 58,
      anchorPos: AnchorPos.align(AnchorAlign.top),
      builder: (_) => GestureDetector(
        onTap: () => _showSheet(<Property>[p]),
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
                  BoxShadow(color: Colors.black26, blurRadius: 8, offset: Offset(0, 3)),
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
                          style: TextStyle(fontSize: 10.5.r, fontWeight: FontWeight.bold),
                        ),
                        Text(
                          '${p.offerType.label} · ${propertyPriceLabel(p)}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 9.5.r, color: AppTheme.accent),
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

  /// The listings under a tap, as a sheet. [fit] fits the camera to them —
  /// offered for a cluster, pointless for a single pin.
  Future<void> _showSheet(List<Property> items, {LatLngBounds? fit}) {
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
                            _controller.fitBounds(
                              fit,
                              options: FitBoundsOptions(
                                  padding: EdgeInsets.all(40.r), maxZoom: 16),
                            );
                          },
                          icon: Icon(Icons.zoom_in_map_rounded, size: 18.r),
                          label: Text('تكبير', style: TextStyle(fontSize: 12.5.r)),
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

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final List<Property> shown = _shown;
    final List<Property> inView = _inView;
    final Map<String, Property> byId = <String, Property>{
      for (final Property p in shown) p.id: p,
    };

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
      body: Stack(
        children: <Widget>[
          FlutterMap(
            mapController: _controller,
            options: MapOptions(
              center: LatLng(MapsConfig.defaultLat, MapsConfig.defaultLng),
              zoom: 5.2,
              minZoom: 4,
              maxZoom: 18,
              onMapReady: _fitAll,
              onPositionChanged: (MapPosition pos, bool _) {
                // setState on every frame of a pan would rebuild the marker
                // list sixty times a second; the bounds only matter once the
                // camera settles, and flutter_map reports the final position
                // too, so comparing is enough to skip the intermediate ones.
                if (pos.bounds != null && pos.bounds != _viewport) {
                  setState(() => _viewport = pos.bounds);
                }
              },
            ),
            children: <Widget>[
              TileLayer(
                urlTemplate: MapsConfig.tileUrlTemplate,
                userAgentPackageName: 'com.mokawlon78.real_state',
                tileSize: 512,
                zoomOffset: -1,
                maxNativeZoom: 18,
              ),
              MarkerClusterLayerWidget(
                options: MarkerClusterLayerOptions(
                  markers: shown.map(_marker).toList(),
                  maxClusterRadius: 56,
                  size: const Size(44, 44),
                  anchor: AnchorPos.align(AnchorAlign.center),
                  // A tap opens the sheet; the sheet's own button zooms. The
                  // default zoom-on-tap would fight the sheet for the gesture.
                  zoomToBoundsOnClick: false,
                  spiderfyCluster: false,
                  showPolygon: false,
                  onClusterTap: (MarkerClusterNode node) {
                    final List<Property> items = node.mapMarkers
                        .map((Marker m) => byId[(m.key as ValueKey<String>).value])
                        .whereType<Property>()
                        .toList();
                    _showSheet(items, fit: node.bounds);
                  },
                  builder: (BuildContext _, List<Marker> markers) => Container(
                    decoration: BoxDecoration(
                      color: AppTheme.accent,
                      shape: BoxShape.circle,
                      border: Border.all(color: Colors.white, width: 3),
                      boxShadow: const <BoxShadow>[
                        BoxShadow(color: Colors.black26, blurRadius: 8, offset: Offset(0, 2)),
                      ],
                    ),
                    alignment: Alignment.center,
                    child: Text(
                      '${markers.length}',
                      style: const TextStyle(
                          color: Colors.white, fontWeight: FontWeight.bold, fontSize: 14),
                    ),
                  ),
                ),
              ),
            ],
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
                      // The board owns the filters; this is the way back to
                      // them rather than a second copy that could disagree.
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
                    _iconButton(Icons.center_focus_strong_rounded, 'إظهار كل الإعلانات', _locateMe),
                  ],
                ),
              ],
            ),
          ),
          if (_loading) const Center(child: CircularProgressIndicator()),
          if (_failed)
            Center(
              child: Container(
                padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 12.h),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(14.r),
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Text('تعذر تحميل الإعلانات', style: TextStyle(fontSize: 13.r)),
                    TextButton(onPressed: _load, child: const Text('إعادة المحاولة')),
                  ],
                ),
              ),
            ),
          // The in-view sheet. Draggable rather than fixed: on a phone the map
          // and the list compete for the same screen, and letting the reader
          // decide the split is the only arrangement that serves both.
          if (!_loading && !_failed)
            DraggableScrollableSheet(
              initialChildSize: 0.28,
              minChildSize: 0.12,
              maxChildSize: 0.8,
              builder: (BuildContext _, ScrollController controller) {
                return Container(
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
                    boxShadow: const <BoxShadow>[
                      BoxShadow(color: Colors.black26, blurRadius: 16, offset: Offset(0, -4)),
                    ],
                  ),
                  child: ListView.builder(
                    controller: controller,
                    padding: EdgeInsets.only(bottom: 16.h),
                    itemCount: inView.length + 1,
                    itemBuilder: (BuildContext ctx, int i) {
                      if (i == 0) {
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
                                    style: TextStyle(
                                        fontSize: 14.r, fontWeight: FontWeight.bold),
                                  ),
                                  SizedBox(width: 8.w),
                                  Container(
                                    padding: EdgeInsets.symmetric(
                                        horizontal: 8.w, vertical: 2.h),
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
                                      style: TextStyle(
                                          fontSize: 11.r, color: AppTheme.textFaint),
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
                                  style: TextStyle(
                                      fontSize: 12.5.r, color: AppTheme.textFaint),
                                ),
                              ),
                          ],
                        );
                      }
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
          contentPadding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 11.h),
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
              BoxShadow(color: Colors.black12, blurRadius: 8, offset: Offset(0, 2)),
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

  /// Recentres on the listings. The app ships no location permission and
  /// asking for one to centre a browse map would be a new consent prompt for
  /// a convenience — so this fits the pins, which is what the reader wants
  /// from the button nine times in ten.
  void _locateMe() => _fitAll();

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
        WidgetsBinding.instance.addPostFrameCallback((_) => _fitAll());
      },
    );
  }
}
