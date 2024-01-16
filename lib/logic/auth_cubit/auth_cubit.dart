import 'dart:math';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/web_services/users_firestore/whats_app_messgae_api.dart';
import 'package:real_state/logic/auth_cubit/auth_states.dart';
import 'package:real_state/shared.dart';

import '../../data/web_services/users_firestore/Users_firestore.dart';

import '../../ui/pages/home_page.dart';
import '../../ui/pages/otp_page.dart';
import 'package:http/http.dart' as http;

class AuthCubit extends Cubit<AuthStates> {
  AuthCubit() : super(AuthInitialStates());
  FirebaseAuth auth = FirebaseAuth.instance;
  TextEditingController smsController = TextEditingController();
  UsersFirestore usersFirestore = UsersFirestore();
  String phone = '';

  Future<bool> checkUserExistanceFromCubit(String phone) async {
    return await usersFirestore.checkUserExistance(phone);
  }

  Future storeUserDataFromCubit(UserModel userModel) async {
    usersFirestore.storeUserData(userModel);
  }

  Future<void> verifyPhoneNumber2({
    required String phone,
    required context,
    required wasExisted,
    required UserModel? userModel,
  }) async {
    String smsCode = Random().nextInt(10000).toString();
    await WhatsAppMessages.sendWhatsAppMessage(
        '   مرحبا بك في مقاولون, رقم التأكيد هو $smsCode ', phone);

    showDoneToast(
        'جاري إرسالة كود التحقق علي رقم الهاتف برجاء إدخال الكود في الأسفل فور وصوله',
        context);
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (ctx) => BlocProvider<AuthCubit>(
          create: (ctx) => AuthCubit(),
          child: OtpPage(
            phone: phone,
            wasExisted: wasExisted,
            userModel: userModel,
            smsCode: smsCode,
          ),
        ),
      ),
    );
  }

// Future verifyPhoneNumber({
//   required String phone,
//   required context,
//   required wasExisted,
//   userModel,
// }) async {
//   String err = '';
//   auth.verifyPhoneNumber(
//     phoneNumber: phone.trim(),
//     verificationCompleted: (PhoneAuthCredential credential) async {},
//     verificationFailed: (FirebaseAuthException e) {
//       showAlertToast('رقم الهاتف الذي أدخلته غير صحيح', context);
//     },
//     codeSent: (String verificationId, int? resendToken) async {
//       showDoneToast(
//           'جاري إرسالة كود التحقق علي رقم الهاتف برجاء إدخال الكود في الأسفل فور وصوله',
//           context);
//       Navigator.of(context).push(
//         MaterialPageRoute(
//           builder: (ctx) => BlocProvider<AuthCubit>(
//             create: (ctx) => AuthCubit(),
//             child: OtpPage(
//               phone: phone,
//               wasExisted: wasExisted,
//               userModel: userModel,
//               verificationId: verificationId,
//             ),
//           ),
//         ),
//       );
//       Future<void> checkCode() async {
//         PhoneAuthCredential credential = PhoneAuthProvider.credential(
//           verificationId: verificationId,
//           smsCode: smsController.text,
//         );
//
//         await auth.signInWithCredential(credential);
//         if (auth.currentUser != null) {
//           Navigator.of(context).push(
//             MaterialPageRoute(
//                 builder: (ctx) => HomePage(
//                       phone: phone,
//                     )),
//           );
//         } else {
//           showToast('الكود الذي أدخلته غير صحيح',
//               context: context, backgroundColor: Colors.redAccent);
//         }
//       }
//     },
//     codeAutoRetrievalTimeout: (String verificationId) {},
//     timeout: const Duration(seconds: 5),
//   );
// }
}
