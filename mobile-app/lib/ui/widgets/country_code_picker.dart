// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/countries.dart';
import '../../styles/my_style.dart';

/// Compact trigger that shows the chosen country and opens a searchable sheet.
///
/// Sits inside the phone field's prefix so the dial code is visibly part of the
/// number being entered, rather than an invisible constant bolted on in code —
/// which is how the app ended up sending `+39` numbers to Saudi users.
class CountryCodePicker extends StatelessWidget {
  const CountryCodePicker({
    Key? key,
    required this.selected,
    required this.onChanged,
    this.enabled = true,
  }) : super(key: key);

  final Country selected;
  final ValueChanged<Country> onChanged;
  final bool enabled;

  Future<void> _open(BuildContext context) async {
    final Country? picked = await showModalBottomSheet<Country>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => _CountrySheet(selected: selected),
    );
    if (picked != null) onChanged(picked);
  }

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: enabled ? () => _open(context) : null,
      borderRadius: BorderRadius.circular(8.r),
      child: Padding(
        padding: EdgeInsetsDirectional.only(start: 8.w, end: 4.w),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(selected.flag, style: TextStyle(fontSize: 18.r)),
            SizedBox(width: 4.w),
            // Dial codes are digit runs: always left-to-right, even here.
            Directionality(
              textDirection: TextDirection.ltr,
              child: Text(
                selected.dialCode,
                style: MyStyles.textsmall.copyWith(
                  color: Colors.black87,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
            Icon(Icons.arrow_drop_down, size: 18.r, color: Colors.black54),
          ],
        ),
      ),
    );
  }
}

class _CountrySheet extends StatefulWidget {
  const _CountrySheet({required this.selected});

  final Country selected;

  @override
  State<_CountrySheet> createState() => _CountrySheetState();
}

class _CountrySheetState extends State<_CountrySheet> {
  final TextEditingController _search = TextEditingController();
  List<Country> _results = Countries.all;

  @override
  void initState() {
    super.initState();
    _search.addListener(_onSearch);
  }

  @override
  void dispose() {
    _search
      ..removeListener(_onSearch)
      ..dispose();
    super.dispose();
  }

  void _onSearch() => setState(() => _results = Countries.search(_search.text));

  @override
  Widget build(BuildContext context) {
    final bool searching = _search.text.trim().isNotEmpty;
    final List<Country> preferred = Countries.preferred;

    return Padding(
      // Keeps the search field above the keyboard.
      padding: EdgeInsets.only(top: 80.h),
      child: Container(
        padding: EdgeInsets.only(bottom: MediaQuery.paddingOf(context).bottom),
        decoration: BoxDecoration(
          color: MyStyles.c1,
          borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
        ),
        child: Column(
          children: [
            SizedBox(height: 10.h),
            Container(
              width: 40.w,
              height: 4.h,
              decoration: BoxDecoration(
                color: Colors.black26,
                borderRadius: BorderRadius.circular(4.r),
              ),
            ),
            Padding(
              padding: EdgeInsets.all(12.r),
              child: TextField(
                controller: _search,
                textDirection: TextDirection.rtl,
                decoration: InputDecoration(
                  hintText: 'ابحث عن الدولة',
                  prefixIcon: Icon(Icons.search, size: 20.r),
                  filled: true,
                  fillColor: Colors.white,
                  contentPadding: EdgeInsets.symmetric(vertical: 4.h),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(10.r),
                    borderSide: BorderSide.none,
                  ),
                ),
              ),
            ),
            Expanded(
              child: ListView.builder(
                padding: EdgeInsets.only(bottom: 16.h),
                itemCount: searching
                    ? _results.length
                    : preferred.length + Countries.all.length + 2,
                itemBuilder: (context, index) {
                  if (searching) return _tile(_results[index]);

                  // Unsearched: preferred block, then every country.
                  if (index == 0) return _header('الأكثر استخداماً');
                  if (index <= preferred.length) {
                    return _tile(preferred[index - 1]);
                  }
                  if (index == preferred.length + 1) return _header('كل الدول');
                  return _tile(Countries.all[index - preferred.length - 2]);
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _header(String label) => Padding(
        padding: EdgeInsetsDirectional.only(
            start: 16.w, end: 16.w, top: 12.h, bottom: 4.h),
        child: Align(
          alignment: AlignmentDirectional.centerStart,
          child: Text(
            label,
            style: MyStyles.textsmall.copyWith(
              color: MyStyles.c2,
              fontWeight: FontWeight.bold,
            ),
          ),
        ),
      );

  Widget _tile(Country country) {
    final bool isSelected = country.iso == widget.selected.iso;
    return ListTile(
      dense: true,
      leading: Text(country.flag, style: TextStyle(fontSize: 22.r)),
      title: Text(
        country.nameAr,
        style: MyStyles.textsmall.copyWith(color: Colors.black87),
      ),
      trailing: Directionality(
        textDirection: TextDirection.ltr,
        child: Text(
          country.dialCode,
          style: MyStyles.textsmall.copyWith(
            color: isSelected ? MyStyles.c2 : Colors.black54,
            fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
          ),
        ),
      ),
      selected: isSelected,
      onTap: () => Navigator.of(context).pop(country),
    );
  }
}
