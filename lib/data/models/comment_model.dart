class CommentModel {
  String body, date, commenterName, commenterImageUrl;

  CommentModel({
    required this.body,
    required this.date,
    required this.commenterName,
    required this.commenterImageUrl,
  });

  Map toJson() {
    return {
      'body': body,
      'date': date,
      'commenterName': commenterName,
      'commenterImageUrl': commenterImageUrl,
    };
  }

  factory CommentModel.fromJson(Map e) {
    return CommentModel(
      body: e['body'],
      date: e['date'],
      commenterName: e['commenterName'],
      commenterImageUrl: e['commenterImageUrl'],
    );
  }
}
