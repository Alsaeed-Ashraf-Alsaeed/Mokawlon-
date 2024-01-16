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
    this.commulativeRating=null,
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
      projects:e['projects'] ,
      name: e['name'],
      location: e['location'],
      date: e['date'],
      serial: e['serial'],
      services:e['services'],
      comments: e['comments'],
      phone: e['phone'],
      stars: e['stars'],
      wasCustomer: e['wasCustomer'],
      assessments: e['assessments'],
      jobsDone: e['jobsDone'],
      imageUrl: e['imageUrl'],
        hourlyRate:e['hourlyRate'],
        goods:e['goods'],
        aboutMe :e['aboutMe'],
      commulativeRating :e['commulativeRating'],
    );
  }
}
