// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// A SponsoredCubit with no advert to show, for the tests of a board (the «عقارات» tab, the market, the two projects
// boards): each reads the group of adverts when it opens, to draw one after every fifth listing (adsfeed), so it needs the
// app-wide cubit above it as the app gives it. With no live advert the board is exactly its listings.
import 'package:flutter/widgets.dart' show BuildContext;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';

class _NoAds implements SponsoredAdsReads {
  @override
  Future<SponsoredAdsPage> fetchStrip() async => SponsoredAdsPage.end;

  @override
  Future<SponsoredAd?> fetchById(String id) async => null;
}

/// The app-wide cubit as a board finds it when no advert is live. Closed by the test that made it, if it is the one to close it.
SponsoredCubit noAdverts() => SponsoredCubit()..adsReads = _NoAds();

/// The same, as a provider for a test's list: made when the tree mounts it and closed with it, so a builder that runs again
/// does not make another.
BlocProvider<SponsoredCubit> noAdvertsProvider() => BlocProvider<SponsoredCubit>(create: (BuildContext _) => noAdverts());
