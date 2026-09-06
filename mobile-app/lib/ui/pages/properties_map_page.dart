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

  List<Property> get _shown => _offer == null
      ? _pins
      : _pins.where((Property p) => p.offerGroup == _offer).toList();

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

  Marker _marker(Property p) {
    return Marker(
      key: ValueKey<String>(p.id),
      point: LatLng(p.lat!, p.lng!),
      width: 36,
      height: 36,
      anchorPos: AnchorPos.align(AnchorAlign.center),
      builder: (_) => GestureDetector(
        onTap: () => _showSheet(<Property>[p]),
        child: Container(
          decoration: BoxDecoration(
            color: AppTheme.accent,
            shape: BoxShape.circle,
            border: Border.all(color: Colors.white, width: 3),
            boxShadow: const <BoxShadow>[
              BoxShadow(color: Colors.black26, blurRadius: 6, offset: Offset(0, 2)),
            ],
          ),
          child: const Icon(Icons.home_rounded, size: 16, color: Colors.white),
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
  Widget build(BuildContext context) {
    final List<Property> shown = _shown;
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
          Positioned(
            top: 12.h,
            left: 12.w,
            right: 12.w,
            child: Row(
              children: <Widget>[
                _offerChip(null, 'الكل'),
                SizedBox(width: 6.w),
                _offerChip(PropertyOfferGroup.sale, 'للبيع'),
                SizedBox(width: 6.w),
                _offerChip(PropertyOfferGroup.rent, 'للإيجار'),
                const Spacer(),
                if (!_loading && !_failed)
                  Container(
                    padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 7.h),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: .95),
                      borderRadius: BorderRadius.circular(999),
                      boxShadow: const <BoxShadow>[
                        BoxShadow(color: Colors.black12, blurRadius: 6),
                      ],
                    ),
                    child: Text(
                      shown.isEmpty ? 'لا توجد إعلانات بعد' : '${shown.length} إعلان',
                      style: TextStyle(
                          fontSize: 12.r,
                          fontWeight: FontWeight.bold,
                          color: AppTheme.accent),
                    ),
                  ),
              ],
            ),
          ),
          if (_loading)
            const Center(child: CircularProgressIndicator()),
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
        ],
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
        WidgetsBinding.instance.addPostFrameCallback((_) => _fitAll());
      },
    );
  }
}
