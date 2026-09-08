// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
abstract class AuthStates {}
class AuthInitialStates extends AuthStates{}
class AuthValidationStates extends AuthStates{
  String validator;
  AuthValidationStates({required this.validator});
}