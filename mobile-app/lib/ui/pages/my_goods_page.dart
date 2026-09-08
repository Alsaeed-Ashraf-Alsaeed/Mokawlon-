// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/good_model.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../logic/users_cubit/users_states.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/list_footer.dart';

/// "منتجاتي" — the seller's own listings, with the one control they never had:
/// marking something sold.
///
/// Sellers could add a listing, and could delete one if they happened to scroll
/// past it in the public feed, but had no list of their own — exactly the gap
/// contractors had with their offers. So a sold item stayed live forever, and
/// the only way to stop the calls was to delete the listing and lose the record
/// of it.
///
/// A plain subcollection query on `users/{phone}/goods`: no collection group,
/// no new index, no recursive-wildcard rule.
class MyGoodsPage extends StatefulWidget {
  const MyGoodsPage({Key? key}) : super(key: key);

  @override
  State<MyGoodsPage> createState() => _MyGoodsPageState();
}

class _MyGoodsPageState extends State<MyGoodsPage> {
  final ScrollController _scrollController = ScrollController();
  late final UsersCubit _usersCubit;

  bool _paginating = false;
  bool _completed = false;
  String? _error;
  String? _busyDate;

  @override
  void initState() {
    super.initState();
    _usersCubit = BlocProvider.of<UsersCubit>(context);
    _scrollController.addListener(_onScroll);
    _loadMore(reset: true);
  }

  @override
  void dispose() {
    _scrollController.removeListener(_onScroll);
    _scrollController.dispose();
    super.dispose();
  }

  /// Stays synchronous: an `async` body can resume after the controller is
  /// disposed and then touch `.position`, which throws.
  void _onScroll() {
    if (_paginating || _completed || _error != null) return;
    if (!_scrollController.hasClients) return;
    final ScrollPosition position = _scrollController.position;
    if (position.pixels <
        position.maxScrollExtent - position.viewportDimension) {
      return;
    }
    _loadMore();
  }

  Future<void> _loadMore({bool reset = false}) async {
    if (_paginating) return;
    _paginating = true;
    if (mounted) setState(() {});
    try {
      await _usersCubit.paginateMyGoods(reset: reset);
    } finally {
      _paginating = false;
      if (mounted) setState(() {});
    }
  }

  Future<void> _toggle(GoodModel good) async {
    setState(() => _busyDate = good.date);
    final bool ok = await _usersCubit.setGoodAvailabilityFromCubit(
      good: good,
      isAvailable: !good.isAvailable,
    );
    if (!mounted) return;
    setState(() => _busyDate = null);
    if (!ok) {
      showAlertToast('تعذر تحديث حالة المنتج، حاول مرة أخرى', context);
      return;
    }
    showDoneToast(
      good.isAvailable ? 'تم عرض المنتج للبيع مرة أخرى' : 'تم وضع علامة مباع',
      context,
    );
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        appBar: AppTheme.appBar(context, 'منتجاتي'),
        body: SafeArea(
          top: false,
          child: BlocBuilder<UsersCubit, UserStates>(
            buildWhen: (previous, current) => current is MyGoods,
            builder: (BuildContext ctx, UserStates state) {
              List<GoodModel> goods = _usersCubit.myGoods;
              if (state is MyGoods) {
                goods = state.goods;
                _completed = state.completed;
                _error = state.error;
              }

              if (goods.isEmpty &&
                  !_paginating &&
                  _completed &&
                  _error == null) {
                return Center(
                  child: Padding(
                    padding: EdgeInsets.all(24.r),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        Icon(Icons.sell_outlined,
                            size: 46.r, color: AppTheme.textFaint),
                        SizedBox(height: 12.h),
                        Text('لم تضف أي منتج بعد',
                            textAlign: TextAlign.center, style: AppTheme.title),
                        SizedBox(height: 8.h),
                        Text(
                          'أضف سلعة أو معدات للتأجير من صفحة حسابي، وستظهر هنا '
                          'لإدارتها.',
                          textAlign: TextAlign.center,
                          style: AppTheme.caption.copyWith(height: 1.7),
                        ),
                      ],
                    ),
                  ),
                );
              }

              return ListView.separated(
                controller: _scrollController,
                padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 24.h),
                itemCount: goods.length + 1,
                separatorBuilder: (_, __) => SizedBox(height: 10.h),
                itemBuilder: (BuildContext ctx, int index) {
                  if (index == goods.length) {
                    return ListEndFooter(
                      loading: _paginating,
                      completed: _completed,
                      error: _error == null
                          ? null
                          : 'تعذر تحميل المزيد من المنتجات',
                      onRetry: () => _loadMore(),
                      onLoadMore: () => _loadMore(),
                      endLabel: 'لا توجد منتجات أخرى',
                    );
                  }
                  return _row(goods[index]);
                },
              );
            },
          ),
        ),
      ),
    );
  }

  Widget _row(GoodModel good) {
    final bool busy = _busyDate == good.date;

    return Container(
      padding: EdgeInsets.all(13.r),
      decoration: AppTheme.outlinedCard,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              // Only ever shown when it is news. An "available" badge on every
              // row would be decoration.
              if (!good.isAvailable)
                Container(
                  padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
                  decoration: BoxDecoration(
                    color: const Color(0x14B07A05),
                    borderRadius: BorderRadius.circular(20.r),
                  ),
                  child: Text('مباع',
                      style: TextStyle(
                        fontSize: 10.r,
                        color: const Color(0xFFB07A05),
                        fontWeight: FontWeight.bold,
                      )),
                ),
              const Spacer(),
              Flexible(
                child: Text(
                  good.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.end,
                  style: AppTheme.title.copyWith(fontSize: 14.r),
                ),
              ),
            ],
          ),
          SizedBox(height: 6.h),
          Text(
            good.price.trim().isEmpty ? 'السعر غير محدد' : good.price,
            textAlign: TextAlign.right,
            textDirection: TextDirection.rtl,
            style: TextStyle(
              fontSize: 13.r,
              fontWeight: FontWeight.bold,
              color: AppTheme.accent,
            ),
          ),
          SizedBox(height: 10.h),
          SizedBox(
            height: 38.h,
            child: OutlinedButton.icon(
              style: OutlinedButton.styleFrom(
                side: BorderSide(color: AppTheme.border),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10.r),
                ),
              ),
              onPressed: busy ? null : () => _toggle(good),
              icon: busy
                  ? SizedBox(
                      width: 14.r,
                      height: 14.r,
                      child: CircularProgressIndicator(
                          strokeWidth: 2, color: AppTheme.accent),
                    )
                  : Icon(
                      good.isAvailable
                          ? Icons.check_circle_outline
                          : Icons.refresh,
                      size: 16.r,
                      color: AppTheme.accent,
                    ),
              label: Text(
                good.isAvailable ? 'وضع علامة مباع' : 'إعادة العرض للبيع',
                style: TextStyle(fontSize: 12.r, color: AppTheme.accent),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
