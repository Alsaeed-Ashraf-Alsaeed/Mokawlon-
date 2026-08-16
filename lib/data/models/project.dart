import 'json_parsing.dart';

class ProjectModel {
  String name, date, comment, imageUrl;

  ProjectModel({
    required this.name,
    required this.date,
    required this.imageUrl,
    required this.comment,
  });

  Map<String, dynamic> toJson() {
    return {
      'name': name,
      'date': date,
      'comment': comment,
      'imageUrl': imageUrl,
    };
  }

  factory ProjectModel.fromJson(Map e) {
    return ProjectModel(
      name: asString(e['name']),
      date: asString(e['date']),
      comment: asString(e['comment']),
      imageUrl: asString(e['imageUrl']),
    );
  }
}
