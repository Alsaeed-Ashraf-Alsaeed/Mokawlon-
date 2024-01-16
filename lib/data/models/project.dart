class ProjectModel {
  String name, date, comment, imageUrl;

  ProjectModel({
    required this.name,
    required this.date,
    required this.imageUrl,
    required this.comment,
  });

  Map toJson() {
    return {
      'name': name,
      'date': date,
      'comment': comment,
      'imageUrl': imageUrl,
    };
  }

  factory ProjectModel.fromJson(Map e) {
    return ProjectModel(
      name: e['name'],
      date: e['date'],
      comment: e['comment'],
      imageUrl: e['imageUrl'],
    );
  }
}