// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'json_parsing.dart';

class CommentModel {
  String body, date, commenterName, commenterImageUrl;

  CommentModel({
    required this.body,
    required this.date,
    required this.commenterName,
    required this.commenterImageUrl,
  });

  Map<String, dynamic> toJson() {
    return {
      'body': body,
      'date': date,
      'commenterName': commenterName,
      'commenterImageUrl': commenterImageUrl,
    };
  }

  factory CommentModel.fromJson(Map e) {
    return CommentModel(
      body: asString(e['body']),
      date: asString(e['date']),
      commenterName: asString(e['commenterName']),
      commenterImageUrl: asString(e['commenterImageUrl']),
    );
  }
}
