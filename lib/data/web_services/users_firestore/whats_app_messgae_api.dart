import 'dart:io';

import 'dart:convert';
import 'dart:io';
import 'package:flutter/cupertino.dart';
import 'package:http/http.dart' as http;

class WhatsAppMessages {
  static const String baseUrl = 'https://appsenders.com/api/create-message';
  static const String appkey = '93c768c2-8e1a-4e5a-9536-480021b2f7a6';
  static const String authKey = 'kNgmkPrS6Pl16omLIbxVIEw6xBHonHNs6VTZM0lv9WAGGvuOPX';

  static Future sendWhatsAppMessage(String message,String number) async {
    print('what app message called');

      await http.post(
        Uri.parse(baseUrl),

        body: {
            'appkey': appkey,
            'authkey': authKey,
            'to':number,
            'message':message,
        },

      ).then((value) => debugPrint(value.body));

   
  }
}
