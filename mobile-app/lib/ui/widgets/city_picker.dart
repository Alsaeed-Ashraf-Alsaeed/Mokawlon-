// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data.dart';
import '../../data/arabic_text.dart';
import '../../styles/my_style.dart';

/// Picks a city from [AllCities.cities].
///
/// The registration forms used to take the city as free text with a suggestion
/// list the user could ignore. Anything typed by hand — a spelling variant, a
/// trailing space, a city not on the list — stored a value that the search and
/// filter screens compare against [AllCities.cities] by equality, so those
/// accounts silently never matched any city filter. Picking from the list is
/// the only way the two sides stay in sync.
///
/// 'الكل' is a filter-only value and is never offered as a place of residence,
/// so it appears only when [includeAll] is set. Filter screens must set it:
/// without it the sheet has no entry that clears the filter, and a user who
/// picks a city is stuck with some city forever — there is no way back to the
/// unfiltered list short of leaving the page.
Future<String?> showCityPicker(
  BuildContext context, {
  String? selected,
  bool includeAll = false,
}) {
  return showModalBottomSheet<String>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (_) => _CitySheet(selected: selected, includeAll: includeAll),
  );
}

class _CitySheet extends StatefulWidget {
  const _CitySheet({this.selected, this.includeAll = false});

  final String? selected;
  final bool includeAll;

  @override
  State<_CitySheet> createState() => _CitySheetState();
}

class _CitySheetState extends State<_CitySheet> {
  final TextEditingController _search = TextEditingController();

  static const String _allSentinel = AllCities.allSentinel;

  List<String> get _all {
    // Pinned to the top rather than left in place: it is the reset, not a
    // region, and the user reaches for it after having already scrolled.
    return widget.includeAll
        ? <String>[_allSentinel, ...AllCities.places]
        : AllCities.places;
  }

  late List<String> _results = _all;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  void _onQueryChanged(String query) {
    // Folded through [normalizeArabic] on both sides, like every other search
    // in the app. A raw `contains` once hid two cities that were impossible to
    // type: 'مكة المكرمة' and 'الجوف' were spelled with a tatweel (U+0640) until
    // F-sweep F03, so searching 'مكة' returned "لا توجد نتائج" for a city that
    // was right there in the list. Folding also makes ة/ه and أ/ا interchangeable,
    // so 'مكه' and 'ابها' find their entries too.
    final String needle = normalizeArabic(query);
    setState(() {
      _results = needle.isEmpty
          ? _all
          : _all
              .where((String c) => normalizeArabic(c).contains(needle))
              .toList();
    });
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding:
          EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: Container(
        // Grown by the home-indicator inset and padded by the same amount, so
        // the list is as tall as before and its last row is still tappable.
        height: 560.h + MediaQuery.paddingOf(context).bottom,
        padding: EdgeInsets.only(bottom: MediaQuery.paddingOf(context).bottom),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.vertical(top: Radius.circular(22.r)),
        ),
        child: Column(
          children: [
            SizedBox(height: 10.h),
            Container(
              width: 40.w,
              height: 4.h,
              decoration: BoxDecoration(
                color: Colors.grey.shade300,
                borderRadius: BorderRadius.circular(4.r),
              ),
            ),
            SizedBox(height: 14.h),
            Text(
              'اختر المدينة',
              style: TextStyle(
                fontSize: 17.r,
                fontWeight: FontWeight.bold,
                color: Colors.black87,
              ),
            ),
            SizedBox(height: 12.h),
            Padding(
              padding: EdgeInsets.symmetric(horizontal: 16.w),
              child: Container(
                height: 46.h,
                decoration: BoxDecoration(
                  color: Colors.grey.shade100,
                  borderRadius: BorderRadius.circular(12.r),
                ),
                child: Directionality(
                  textDirection: TextDirection.rtl,
                  child: Row(
                    children: [
                      SizedBox(width: 12.w),
                      Icon(Icons.search, size: 20.r, color: Colors.black38),
                      Expanded(
                        child: TextField(
                          controller: _search,
                          onChanged: _onQueryChanged,
                          textDirection: TextDirection.rtl,
                          textAlign: TextAlign.right,
                          style:
                              TextStyle(fontSize: 15.r, color: Colors.black87),
                          decoration: InputDecoration(
                            border: InputBorder.none,
                            contentPadding:
                                EdgeInsets.symmetric(horizontal: 10.w),
                            hintText: 'ابحث عن مدينة',
                            hintTextDirection: TextDirection.rtl,
                            hintStyle: TextStyle(
                                fontSize: 14.r, color: Colors.grey.shade400),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            SizedBox(height: 8.h),
            Expanded(
              child: _results.isEmpty
                  ? Center(
                      child: Text(
                        'لا توجد نتائج',
                        style: TextStyle(fontSize: 14.r, color: Colors.black45),
                      ),
                    )
                  : ListView.separated(
                      itemCount: _results.length,
                      separatorBuilder: (_, __) =>
                          Divider(height: 1.h, color: Colors.black12),
                      itemBuilder: (ctx, index) {
                        final String city = _results[index];
                        final bool isSelected = city == widget.selected;
                        final bool isAll = city == _allSentinel;
                        return InkWell(
                          onTap: () => Navigator.of(ctx).pop(city),
                          child: Padding(
                            padding: EdgeInsets.symmetric(
                                horizontal: 18.w, vertical: 14.h),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.end,
                              children: [
                                if (isSelected)
                                  Icon(Icons.check,
                                      size: 18.r, color: MyStyles.c2),
                                if (isSelected) SizedBox(width: 8.w),
                                Text(
                                  isAll ? 'كل المناطق' : city,
                                  textDirection: TextDirection.rtl,
                                  style: TextStyle(
                                    fontSize: 15.r,
                                    color: isSelected || isAll
                                        ? MyStyles.c2
                                        : Colors.black87,
                                    fontWeight: isSelected || isAll
                                        ? FontWeight.bold
                                        : FontWeight.normal,
                                  ),
                                ),
                                if (isAll) SizedBox(width: 8.w),
                                if (isAll)
                                  Icon(Icons.public,
                                      size: 17.r, color: MyStyles.c2),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Read-only field that opens [showCityPicker] when tapped.
class CityField extends StatelessWidget {
  const CityField({
    Key? key,
    required this.value,
    required this.onChanged,
    this.label = 'المدينة',
    this.hint = 'اختر المدينة',
    this.error,
    this.enabled = true,
  }) : super(key: key);

  final String value;
  final ValueChanged<String> onChanged;
  final String label;
  final String hint;
  final String? error;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    final bool empty = value.trim().isEmpty;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          label,
          textAlign: TextAlign.right,
          style: TextStyle(
            fontSize: 13.r,
            color: Colors.black54,
            fontWeight: FontWeight.w600,
          ),
        ),
        SizedBox(height: 8.h),
        InkWell(
          borderRadius: BorderRadius.circular(14.r),
          onTap: enabled
              ? () async {
                  FocusScope.of(context).unfocus();
                  final String? picked = await showCityPicker(
                    context,
                    selected: empty ? null : value,
                  );
                  if (picked != null) onChanged(picked);
                }
              : null,
          child: Container(
            height: 54.h,
            padding: EdgeInsets.symmetric(horizontal: 12.w),
            decoration: BoxDecoration(
              color: Colors.grey.shade50,
              borderRadius: BorderRadius.circular(14.r),
              border: Border.all(
                color:
                    error != null ? Colors.red.shade300 : Colors.grey.shade300,
              ),
            ),
            child: Directionality(
              textDirection: TextDirection.rtl,
              child: Row(
                children: [
                  Icon(Icons.place_outlined, size: 20.r, color: Colors.black38),
                  SizedBox(width: 10.w),
                  Expanded(
                    child: Text(
                      empty ? hint : value,
                      textDirection: TextDirection.rtl,
                      textAlign: TextAlign.right,
                      style: TextStyle(
                        fontSize: 15.r,
                        color: empty ? Colors.grey.shade400 : Colors.black87,
                      ),
                    ),
                  ),
                  Icon(Icons.keyboard_arrow_down,
                      size: 22.r, color: Colors.black38),
                ],
              ),
            ),
          ),
        ),
        if (error != null)
          Padding(
            padding: EdgeInsets.only(top: 6.h),
            child: Text(
              error!,
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 12.r, color: Colors.red.shade700),
            ),
          ),
      ],
    );
  }
}
