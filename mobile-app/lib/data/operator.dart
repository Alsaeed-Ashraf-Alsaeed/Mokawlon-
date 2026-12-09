// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/// Who runs the platform, as the «عن المنصة» page shows it (legal audit issue 14; the e-commerce law's
/// Article 6 wants the operator's name, registration and a way to reach them shown in the app).
///
/// The owner, 9 December 2026: «build it an no need for the street and the email the number is
/// +966559020008». So the page carries the name, the unified number, the city and this one number, and no
/// street and no email. The name and the number are the commercial registration certificate's
/// (`docs/company/README.md`); the terms and the privacy policy name the same establishment with the same
/// number, held equal to these by `test/about_platform_page_test.dart`.
const String operatorName = 'مؤسسة فوز المدنية';

/// الرقم الوطني الموحد, as the certificate prints it.
const String operatorUnifiedNumber = '7055348895';

/// The seat the terms name («مقرها الرئيسي المدينة المنورة»): the city only, no street (the owner, above).
const String operatorCity = 'المدينة المنورة';

/// The number the owner gave for the page, in the international form a phone dials from abroad too. The
/// support sheet lists it as well (`Moderators.phones`), and the terms give it in its local form.
const String operatorPhone = '+966559020008';
