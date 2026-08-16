import 'json_parsing.dart';

class UserModel {
  String name, location, date, serial,imageUrl,hourlyRate,aboutMe;
  String phone, stars;
  List services=[];
  List jobsDone=[];
  List assessments=[];
  num? commulativeRating;
  bool wasCustomer;
  List projects,comments,goods ;
  UserModel({
    required this.name,
    required this.location,
    required this.date,
    required this.serial,
    required this.services,
    required this.comments,
    required this.phone,
    required this.stars,
    required this.wasCustomer,
    required this.jobsDone,
    required this.assessments,
    required this.imageUrl,
    required this.hourlyRate,
    required this.goods,
    required this.projects,
    this.commulativeRating,
    this.aboutMe = '',
  });

  Map<String, dynamic> toJson() {
    return {
      'name': name,
      'location': location,
      'date': date,
      'serial': serial,
      'services':services,
      'comments': comments,
      'phone': phone,
      'stars': stars,
      'wasCustomer': wasCustomer,
       'jobsDone':jobsDone,
      'assessments':assessments,
      'imageUrl':imageUrl,
      'hourlyRate':hourlyRate,
      'goods':goods,
      "aboutMe":aboutMe,
      'projects':projects,
      'commulativeRating':commulativeRating,

    };
  }

  factory UserModel.fromJson(Map e) {
    return UserModel(
      projects: asList(e['projects']),
      name: asString(e['name']),
      location: asString(e['location']),
      date: asString(e['date']),
      serial: asString(e['serial']),
      services: asList(e['services']),
      comments: asList(e['comments']),
      phone: asString(e['phone']),
      // Stored as a String but semantically numeric: tolerate documents that
      // hold a number here instead of text.
      stars: asString(e['stars']),
      wasCustomer: asBool(e['wasCustomer']),
      assessments: asList(e['assessments']),
      jobsDone: asList(e['jobsDone']),
      imageUrl: asString(e['imageUrl']),
      hourlyRate: asString(e['hourlyRate']),
      goods: asList(e['goods']),
      aboutMe: asString(e['aboutMe']),
      // Documents written before the divide-by-zero guard can hold NaN, which
      // crashes RatingBar. Keep it non-null (the UI force-unwraps it whenever
      // `assessments` is non-empty) but make it a finite number.
      commulativeRating: asNullableNum(e['commulativeRating']),
    );
  }
}
