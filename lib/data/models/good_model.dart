class GoodModel {
  String name, user, date, phone, comment, price, imagesUrl;
  bool wasLargeEquipment;
 String? location;
  GoodModel({
    required this.name,
    required this.date,
    required this.phone,
    required this.comment,
    required this.price,
    required this.user,
    required this.wasLargeEquipment,
    required this.location,
    required this.imagesUrl,
  });

  Map<String, dynamic> toJson() {
    return {
      'name': name,
      'date': date,
      'phone': phone,
      'comment': comment,
      'price': price,
      'imagesUrl': imagesUrl,
      'user': user,
      'wasLargeEquipment': wasLargeEquipment,
      'location': location,
    };
  }

  factory GoodModel.fromJson(Map e) {
    return GoodModel(
      name: e['name'],
      date: e['date'],
      phone: e['phone'],
      comment: e['comment'],
      price: e['price'],
      imagesUrl: e['imagesUrl'],
      user: e['user'],
      wasLargeEquipment: e['wasLargeEquipment'],
      location:e['location'],
    );
  }
}
