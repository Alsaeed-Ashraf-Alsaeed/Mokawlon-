import 'json_parsing.dart';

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
      name: asString(e['name']),
      date: asString(e['date']),
      phone: asString(e['phone']),
      comment: asString(e['comment']),
      // Stored as a String but semantically numeric: some documents hold a
      // number here, which used to throw and kill the whole goods page.
      price: asString(e['price']),
      imagesUrl: asString(e['imagesUrl']),
      user: asString(e['user']),
      wasLargeEquipment: asBool(e['wasLargeEquipment']),
      // Nullable by design — the UI treats a missing location as "unfiltered".
      location: e['location'] == null ? null : asString(e['location']),
    );
  }
}
