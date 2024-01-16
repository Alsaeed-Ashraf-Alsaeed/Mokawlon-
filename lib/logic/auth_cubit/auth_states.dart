abstract class AuthStates {}
class AuthInitialStates extends AuthStates{}
class AuthValidationStates extends AuthStates{
  String validator;
  AuthValidationStates({required this.validator});
}