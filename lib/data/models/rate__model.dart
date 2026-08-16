import 'json_parsing.dart';

class RateModel {
  String rateAdderPhone, date;
  double rate;

  RateModel({
    required this.rateAdderPhone,
    required this.date,
    required this.rate,
  });

  Map<String, dynamic> toJson() {
    return {
      'rateAdderPhone': rateAdderPhone,
      'date': date,
      'rate': rate,
    };
  }

  factory RateModel.fromJson(Map e) {
    return RateModel(
      rateAdderPhone: asString(e['rateAdderPhone']),
      date: asString(e['date']),
      // Firestore collapses `4.0` to an int, so `e['rate'] as double` throws on
      // every whole-number rating that round-tripped through the server.
      rate: asDouble(e['rate']),
    );
  }
}
