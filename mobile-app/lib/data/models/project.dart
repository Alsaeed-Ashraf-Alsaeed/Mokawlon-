// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'json_parsing.dart';

class ProjectModel {
  String name, date, comment, imageUrl;

  /// The project's row on the API (C2's portfolio `id`); '' on a Firestore project.
  String id;

  /// Every picture of the project in order, the cover first (PORTFOLIO-GALLERY, 0365): C2's
  /// `photos`. Empty on a Firestore project, which held one picture.
  List<String> photos;

  ProjectModel({
    required this.name,
    required this.date,
    required this.imageUrl,
    required this.comment,
    this.id = '',
    this.photos = const <String>[],
  });

  Map<String, dynamic> toJson() {
    return {
      'name': name,
      'date': date,
      'comment': comment,
      'imageUrl': imageUrl,
      if (id.isNotEmpty) 'id': id,
      if (photos.isNotEmpty) 'photos': photos,
    };
  }

  factory ProjectModel.fromJson(Map e) {
    return ProjectModel(
      name: asString(e['name']),
      date: asString(e['date']),
      comment: asString(e['comment']),
      imageUrl: asString(e['imageUrl']),
      id: asString(e['id']),
      photos: albumFrom(e['photos']),
    );
  }
}

/// A project's pictures as the API lists them: the addresses in order, a blank or a repeat left
/// out, at most [kMaxProjectPhotos] (B4's cap).
List<String> albumFrom(Object? raw) {
  if (raw is! List) return const <String>[];
  final List<String> out = <String>[];
  for (final Object? u in raw) {
    if (u is String && u.trim().isNotEmpty && !out.contains(u.trim())) out.add(u.trim());
    if (out.length == kMaxProjectPhotos) break;
  }
  return out;
}

/// B4's ceiling on one project's pictures (0365).
const int kMaxProjectPhotos = 10;

/// How many pictures a past project holds, in the site's words (`projectPhotosLabel`,
/// webapp/src/lib/projectPhotos.ts): «صورتان» for two, «N صور» for three to ten, and nothing for
/// one or none, which show no count.
String projectPhotosLabel(int n) {
  if (n < 2) return '';
  if (n == 2) return 'صورتان';
  return '$n صور';
}
