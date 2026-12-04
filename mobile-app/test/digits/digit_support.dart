// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The digits an Arabic-numeral keyboard types, made from the ASCII ones so a test never carries a number as Arabic text.

/// «٠١٢٣٤٥٦٧٨٩»: Arabic-Indic digits (U+0660-0669).
String arabicIndic(String ascii) =>
    ascii.replaceAllMapped(RegExp('[0-9]'), (Match m) => String.fromCharCode(0x0660 + int.parse(m[0]!)));

/// «۰۱۲۳۴۵۶۷۸۹»: Persian (Eastern Arabic-Indic) digits (U+06F0-06F9), which the Persian and Urdu keyboards type.
String persian(String ascii) =>
    ascii.replaceAllMapped(RegExp('[0-9]'), (Match m) => String.fromCharCode(0x06F0 + int.parse(m[0]!)));

/// «٫»: the Arabic decimal mark (U+066B).
const String arabicDecimalMark = '٫';

/// Every digit, once, in each script: what the behaviour tests run through a converter.
const String allArabicIndic = '٠١٢٣٤٥٦٧٨٩';
const String allPersian = '۰۱۲۳۴۵۶۷۸۹';
