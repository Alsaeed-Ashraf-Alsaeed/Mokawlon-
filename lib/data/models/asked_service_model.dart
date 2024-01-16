class AskedService {
  String customerName, customerImageUrl, customerPhone, serviceDetails, date,location;

  AskedService({
    required this.customerName,
    required this.customerImageUrl,
    required this.customerPhone,
    required this.serviceDetails,
    required this.date,
    required this.location,
  });

  Map<String,dynamic> toJson() {
    return {
      'customerName': customerName,
      'customerImageUrl': customerImageUrl,
      'customerPhone': customerPhone,
      'serviceDetails': serviceDetails,
      'date': date,
      'location': location,
    };
  }

  factory AskedService.fromJson(Map e) {
    return AskedService(
      customerName: e['customerName'],
      customerImageUrl: e['customerImageUrl'],
      customerPhone: e['customerPhone'],
      serviceDetails: e['serviceDetails'],
      date: e['date'],
      location: e['location']??'الرياض',
    );
  }
}
