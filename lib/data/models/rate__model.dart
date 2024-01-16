class RateModel {
  String rateAdderPhone, date;
  double rate;

  RateModel({
    required this.rateAdderPhone,
    required this.date,
    required this.rate,
  });

  Map toJson() {
    return {
      'rateAdderPhone': rateAdderPhone,
      'date': date,
      'rate': rate,
    };
  }

  factory RateModel.fromJson(Map e) {
    return RateModel(
      rateAdderPhone: e['rateAdderPhone'],
      date: e['date'],
      rate: e['rate'],
    );
  }
}
