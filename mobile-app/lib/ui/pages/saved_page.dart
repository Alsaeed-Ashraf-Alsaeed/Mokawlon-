// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/saved_remote.dart';
import '../../data/models/listing_model.dart';
import '../../data/models/property_model.dart';
import '../../logic/favourites/saved_contractors.dart';
import '../../logic/listings_cubit/listings_cubit.dart';
import '../../logic/properties_cubit/properties_cubit.dart';
import '../../styles/app_theme.dart';
import '../widgets/marketplace/listing_card.dart';
import '../widgets/properties/property_card.dart';
import '../widgets/properties/property_strip.dart';
import 'listing_page.dart';
import 'saved_contractors_page.dart';

/// The tab names, as the site's «المحفوظات» heads its lists (webapp/src/app/me/saved/page.tsx).
const String kSavedContractorsTab = 'المقاولون';
const String kSavedPropertiesTab = 'العقارات';
const String kSavedListingsTab = 'إعلانات السوق';

/// The profile row that opens this page.
const String kSavedTileValue = 'المقاولون والعقارات وإعلانات السوق التي حفظتها';

const String kNoSavedProperties = 'لا توجد عقارات في المفضلة';
const String kNoSavedPropertiesHint = 'اضغط على القلب في أي عقار لحفظه هنا والرجوع إليه لاحقًا.';
const String kNoSavedListings = 'لا توجد إعلانات سوق في المفضلة';
const String kNoSavedListingsHint = 'اضغط على القلب في أي إعلان في السوق لحفظه هنا والرجوع إليه لاحقًا.';

/// «المفضلة»: what this device has saved, in three tabs: contractors, property adverts and market
/// listings.
///
/// The heart on a property or a listing has saved it since the API build (L2), and the owner is
/// told «أُضيف عرضك إلى المفضلة». But the page listed contractors only, so a saved advert could not
/// be found again (walk, 8 Nov). The site's «المحفوظات» lists all of them.
///
/// Each tab is costed as [SavedContractorsPage] is: the saved ids are held on the device and
/// synced with L1, and opening a tab reads each saved advert by its address, five at a time (G3
/// for a property, H3 for a listing), and nothing else. A tab is read the first time it is shown.
///
/// The «الطلبات المحفوظة» row stays its own page, as before.
class SavedPage extends StatelessWidget {
  const SavedPage({super.key});

  @override
  Widget build(BuildContext context) {
    final TextStyle tabStyle = TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold);
    return Directionality(
      textDirection: TextDirection.rtl,
      child: DefaultTabController(
        length: 3,
        child: Scaffold(
          backgroundColor: AppTheme.surface,
          appBar: AppBar(
            backgroundColor: AppTheme.surface,
            surfaceTintColor: AppTheme.surface,
            elevation: 0,
            centerTitle: true,
            automaticallyImplyLeading: false,
            leading: Navigator.of(context).canPop()
                ? IconButton(
                    onPressed: () => Navigator.of(context).maybePop(),
                    icon: Icon(Icons.arrow_back, size: 22.r, color: AppTheme.textPrimary),
                  )
                : null,
            title: Text(
              'المفضلة',
              style: TextStyle(fontSize: 17.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
            ),
            bottom: TabBar(
              labelColor: AppTheme.accent,
              unselectedLabelColor: AppTheme.textFaint,
              indicatorColor: AppTheme.accent,
              labelStyle: tabStyle,
              unselectedLabelStyle: tabStyle.copyWith(fontWeight: FontWeight.normal),
              tabs: const <Widget>[
                Tab(text: kSavedContractorsTab),
                Tab(text: kSavedPropertiesTab),
                Tab(text: kSavedListingsTab),
              ],
            ),
          ),
          body: SafeArea(
            top: false,
            child: TabBarView(
              children: <Widget>[
                const SavedContractorsPage(embedded: true),
                SavedAdvertsTab<Property>(
                  store: SavedProperties.instance,
                  read: context.read<PropertiesCubit>().loadById,
                  idOf: (Property p) => p.id,
                  emptyTitle: kNoSavedProperties,
                  emptyHint: kNoSavedPropertiesHint,
                  row: (BuildContext ctx, Property p) =>
                      PropertyListTile(property: p, onTap: () => openPropertyPage(ctx, p)),
                ),
                SavedAdvertsTab<Listing>(
                  store: SavedListings.instance,
                  read: context.read<ListingsCubit>().loadById,
                  idOf: (Listing l) => l.id,
                  emptyTitle: kNoSavedListings,
                  emptyHint: kNoSavedListingsHint,
                  row: (BuildContext ctx, Listing l) =>
                      ListingListTile(listing: l, onTap: () => openListingPage(ctx, l)),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// One tab of saved adverts: the ids in [store], each read by [read], in the order the device
/// holds them.
///
/// Nothing back is NOT taken for gone, as on the contractors' tab: the advert's address answers the
/// same 404 for one deleted, one taken down, one whose run ended and one whose advertiser is
/// suspended for a week. So such an advert is left out of the list and its heart is KEPT, on the
/// device and on the server; a read that fails on the way is kept the same way. The site draws a
/// saved thing exactly when its page would show it, and leaves the rest saved
/// (webapp/src/lib/data/mySavedPostgres.ts).
///
/// A heart taken off on the advert's page, opened from here, drops its row on the way back, with
/// nothing read again.
class SavedAdvertsTab<T> extends StatefulWidget {
  const SavedAdvertsTab({
    super.key,
    required this.store,
    required this.read,
    required this.idOf,
    required this.row,
    required this.emptyTitle,
    required this.emptyHint,
  });

  final SavedIdStore store;
  final Future<T?> Function(String id) read;
  final String Function(T item) idOf;
  final Widget Function(BuildContext context, T item) row;
  final String emptyTitle;
  final String emptyHint;

  @override
  State<SavedAdvertsTab<T>> createState() => _SavedAdvertsTabState<T>();
}

class _SavedAdvertsTabState<T> extends State<SavedAdvertsTab<T>> with AutomaticKeepAliveClientMixin {
  List<T> _items = <T>[];
  bool _loading = true;
  String? _error;

  // Kept while the other tabs are shown, so swiping back reads nothing again.
  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    widget.store.addListener(_onSavedChanged);
    _load();
  }

  @override
  void dispose() {
    widget.store.removeListener(_onSavedChanged);
    super.dispose();
  }

  void _onSavedChanged() {
    if (!mounted) return;
    setState(() {
      _items = _items.where((T item) => widget.store.contains(widget.idOf(item))).toList();
    });
  }

  Future<void> _load() async {
    final List<String> ids = widget.store.all.where(isApiId).toList();
    if (ids.isEmpty) {
      setState(() {
        _items = <T>[];
        _loading = false;
        _error = null;
      });
      return;
    }
    try {
      final List<T?> read = await readInChunks<T>(ids, widget.read);
      if (!mounted) return;
      setState(() {
        // Left out, heart kept: see the class's note. A heart taken off while the reads were
        // under way is honoured too.
        _items = read.whereType<T>().where((T item) => widget.store.contains(widget.idOf(item))).toList();
        _loading = false;
        _error = null;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'تعذر تحميل المفضلة، حاول مرة أخرى';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    if (_loading) {
      return Center(child: CircularProgressIndicator(color: AppTheme.accent));
    }
    if (_error != null) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(_error!, style: AppTheme.body),
            TextButton(
              onPressed: () {
                setState(() => _loading = true);
                _load();
              },
              child: Text('إعادة المحاولة', style: TextStyle(color: AppTheme.accent)),
            ),
          ],
        ),
      );
    }
    if (_items.isEmpty) {
      return Center(
        child: Padding(
          padding: EdgeInsets.all(24.r),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Icon(Icons.favorite_border, size: 46.r, color: AppTheme.textFaint),
              SizedBox(height: 12.h),
              Text(widget.emptyTitle, textAlign: TextAlign.center, style: AppTheme.title),
              SizedBox(height: 8.h),
              Text(widget.emptyHint, textAlign: TextAlign.center, style: AppTheme.caption.copyWith(height: 1.7)),
            ],
          ),
        ),
      );
    }
    return ListView.builder(
      padding: EdgeInsets.only(top: 16.h, bottom: 24.h),
      itemCount: _items.length,
      itemBuilder: (BuildContext ctx, int index) => widget.row(ctx, _items[index]),
    );
  }
}
