import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/project.dart';
import 'package:real_state/main.dart';

import '../../models/comment_model.dart';
import '../../models/company_model.dart';
import '../../models/good_model.dart';
import '../../models/rate__model.dart';

class UsersFirestore {
  FirebaseFirestore dB = FirebaseFirestore.instance;
  late String phone;
  late UserModel userModel;

  String? currentUserDocId;
  List<DocumentSnapshot> goodsDocsSnap = [];
  int? allGoodsNumber = 0;
  int allGoodsDocsSnapNumber = 0;
  DocumentSnapshot? lastGoodDocSnap;
  int? askedServicesFirestoreNumber;
  int askedServicesDocsSnapsNumber = 0;
  DocumentSnapshot? lastAskedServiceDocSnap;

  List<DocumentSnapshot> askedServicesDocsSnaps = [];
  int allWorkersNumber = 0;
  List<DocumentSnapshot> allWorkersDocsSnapsPerPage = [];
  int allWorkersDocsSnapsNumber = 0;
  DocumentSnapshot? lastWorkerDocSnap;

  Future<bool> checkUserExistance(String phone) async {
    QuerySnapshot querySnapshot = await FirebaseFirestore.instance
        .collection('users')
        .where('phone', isEqualTo: phone)
        .get();

    List<DocumentSnapshot> result = querySnapshot.docs;

    if (result.isEmpty) {
      return false;
    } else {
      return true;
    }
  }

  Future storeUserData(UserModel userModel) async {
    await FirebaseFirestore.instance
        .collection('users')
        .doc(userModel.phone)
        .set(
          userModel.toJson(),
        );
  }

  Future<UserModel> gettUserDataByPhone(String phone) async {
    this.phone = phone;
    DocumentSnapshot documentSnapshot =
        await FirebaseFirestore.instance.collection('users').doc(phone).get();

    return userModel =
        UserModel.fromJson(documentSnapshot.data() as Map<String, dynamic>);
  }

  Future updateName(
      {required String name,
      required String phone,
      required bool wasCustomer}) async {
    await dB.collection('users').doc(phone).update({
      'name': name.trim(),
    });
  }

  Future<void> updateImageUrl(
      {required String url,
      required String phone,
      required bool wasCustomer}) async {
    await dB.collection('users').doc(phone).update({
      'imageUrl': url,
    });
  }

  Future addNewService({required String service, required String phone}) async {
    await dB.collection('users').doc(phone).update({
      'services': FieldValue.arrayUnion([service]),
    });
  }

  Future<List<DocumentSnapshot>?> paginateAllWorkers(
      {bool? reset, String? service, String? location, bool? byRating}) async {
    if (reset != null && reset) {
      allWorkersNumber = 0;
      allWorkersDocsSnapsNumber = 0;
      allWorkersDocsSnapsPerPage = [];
    }

// this logic to get all workersnumber in all cases ;
    if (allWorkersNumber == 0) {
      if (service != null && location != null && byRating == null) {
        allWorkersNumber = (await dB
                .collection('users')
                .where('wasCustomer', isEqualTo: false)
                .where('services', arrayContains: service)
                .where('location', isEqualTo: location)
                .count()
                .get())
            .count!;
      } else if (service != null && location == null && byRating == null) {
        allWorkersNumber = (await dB
                .collection('users')
                .where('wasCustomer', isEqualTo: false)
                .where('services', arrayContains: service)
                .count()
                .get())
            .count!;
      } else if (location != null && service == null && byRating == null) {
        allWorkersNumber = (await dB
                .collection('users')
                .where('wasCustomer', isEqualTo: false)
                .where('location', isEqualTo: location)
                .count()
                .get())
            .count!;
      } else if (location == null && service == null && byRating == null) {
        allWorkersNumber = (await dB
                .collection('users')
                .where('wasCustomer', isEqualTo: false)
                .count()
                .get())
            .count!;
      } else if (byRating == true) {
        allWorkersNumber = (await dB
                .collection('users')
                .where('commulativeRating', isNull: false)
                .count()
                .get())
            .count!;
      }
    }

    Query query = dB
        .collection('users')
        .where('wasCustomer', isEqualTo: false)
        .where('services', arrayContains: service)
        .where('location', isEqualTo: location)
        .orderBy('date', descending: true)
        .limit(4);

// this logic to get the quesy in all cases
    if (service != null && location != null && byRating == null) {
      query = dB
          .collection('users')
          .where('wasCustomer', isEqualTo: false)
          .where('services', arrayContains: service)
          .where('location', isEqualTo: location)
          .orderBy('date', descending: true)
          .limit(4);
    } else if (service != null && location == null && byRating == null) {
      query = dB
          .collection('users')
          .where('wasCustomer', isEqualTo: false)
          .where('services', arrayContains: service)
          .orderBy('date', descending: true)
          .limit(4);
    } else if (location != null && service == null && byRating == null) {
      query = dB
          .collection('users')
          .where('wasCustomer', isEqualTo: false)
          .where('location', isEqualTo: location)
          .orderBy('date', descending: true)
          .limit(4);
    } else if (location == null && service == null && byRating == null) {
      query = dB
          .collection('users')
          .where('wasCustomer', isEqualTo: false)
          .orderBy('date', descending: true)
          .limit(4);
    } else if (byRating != null && byRating) {
      query = dB
          .collection('users')
          .where('commulativeRating', isNull: false)
          .orderBy('commulativeRating', descending: true)
          .limit(4);
    }

    if (allWorkersDocsSnapsNumber < allWorkersNumber) {
      if (allWorkersDocsSnapsNumber == 0) {
        allWorkersDocsSnapsPerPage = (await query.get()).docs;
        lastWorkerDocSnap = allWorkersDocsSnapsPerPage.last;
        allWorkersDocsSnapsNumber += allWorkersDocsSnapsPerPage.length;
        return allWorkersDocsSnapsPerPage;
      } else {
        allWorkersDocsSnapsPerPage =
            (await query.startAfterDocument(lastWorkerDocSnap!).get()).docs;
        allWorkersDocsSnapsNumber += allWorkersDocsSnapsPerPage.length;
        lastWorkerDocSnap = allWorkersDocsSnapsPerPage.last;
        return allWorkersDocsSnapsPerPage;
      }
    } else {
      return null;
    }
  }

  Future<List<DocumentSnapshot>?> paginateAllGoods(
      {bool? wasLargeEquipment, String? location, bool? reset}) async {
    if (reset != null && reset) {
      allGoodsDocsSnapNumber = 0;
      goodsDocsSnap = [];
      allGoodsNumber = 0;
    }

    if (allGoodsNumber == 0) {
      if (wasLargeEquipment != null && location != null) {
        allGoodsNumber = (await dB
                .collectionGroup('goods')
                .where('wasLargeEquipment', isEqualTo: true)
                .where('location', isEqualTo: location)
                .count()
                .get())
            .count;
      } else if (wasLargeEquipment != null && location == null) {
        allGoodsNumber = (await dB
                .collectionGroup('goods')
                .where('wasLargeEquipment', isEqualTo: true)
                .count()
                .get())
            .count;
      } else if (location != null && wasLargeEquipment == null) {
        allGoodsNumber = (await dB
                .collectionGroup('goods')
                .where('location', isEqualTo: location)
                .count()
                .get())
            .count;
      } else if (location == null && wasLargeEquipment == null) {
        allGoodsNumber =
            (await dB.collectionGroup('goods').count().get()).count;
      }
    }
    late Query query;

    if (wasLargeEquipment != null && location != null) {
      query = dB
          .collectionGroup('goods')
          .where('wasLargeEquipment', isEqualTo: true)
          .where('location', isEqualTo: location)
          .orderBy('date', descending: true)
          .limit(4);
    } else if (wasLargeEquipment != null && location == null) {
      query = dB
          .collectionGroup('goods')
          .where('wasLargeEquipment', isEqualTo: true)
          .orderBy('date', descending: true)
          .limit(4);
    } else if (location != null && wasLargeEquipment == null) {
      query = dB
          .collectionGroup('goods')
          .where('location', isEqualTo: location)
          .orderBy('date', descending: true)
          .limit(4);
    } else if (location == null && wasLargeEquipment == null) {
      query = dB
          .collectionGroup('goods')
          .orderBy('date', descending: true)
          .limit(4);
    }

    if (allGoodsDocsSnapNumber < allGoodsNumber!) {
      if (allGoodsDocsSnapNumber == 0) {
        goodsDocsSnap = (await query.get()).docs;
        lastGoodDocSnap = goodsDocsSnap.last;
        allGoodsDocsSnapNumber += goodsDocsSnap.length;
        return goodsDocsSnap;
      } else {
        goodsDocsSnap =
            (await query.startAfterDocument(lastGoodDocSnap!).get()).docs;
        allGoodsDocsSnapNumber += goodsDocsSnap.length;
        lastGoodDocSnap = goodsDocsSnap.last;
        return goodsDocsSnap;
      }
    }
    return null;
  }

  Future<UserModel> getEachWorkerData(String phone) async {
    return UserModel.fromJson(
        (await dB.collection('users').doc(phone).get()).data()!);
  }

  Future addNewGood2(
      {required GoodModel goodModel, required String phone}) async {
    await dB
        .collection('users')
        .doc(phone)
        .collection('goods')
        .doc(goodModel.date)
        .set(
          goodModel.toJson(),
        );
  }

  Future updateUserHourRate(
      {required String rate, required String phone}) async {
    dB.collection('users').doc(phone).update({
      'hourlyRate': rate,
    });
  }

  Future updateAboutMe(String aboutMe) async {
    dB.collection('users').doc(phone).update({
      'aboutMe': aboutMe,
    });
  }

  Future addCommentToWorker(CommentModel commentModel, workerPhone) async {
    await dB.collection('users').doc(workerPhone).update({
      'comments': FieldValue.arrayUnion([commentModel.toJson()]),
    });
  }

  Future addRating(
      {required UserModel workerToBeRated,
      required RateModel rateModel}) async {
    dB.collection('users').doc(workerToBeRated.phone).update({
      'assessments': FieldValue.arrayUnion([rateModel.toJson()]),
    });

    List allRatings = [];
    if (workerToBeRated.assessments.isNotEmpty) {
      allRatings = workerToBeRated.assessments.map((e) => e['rate']).toList();
    }
    double newRate = 0;
    double sumOfAllRatings = 0;

    for (var rate in allRatings) {
      sumOfAllRatings += rate;
    }
    newRate = sumOfAllRatings / allRatings.length;

    dB.collection('users').doc(workerToBeRated.phone).update({
      'commulativeRating': newRate,
    });
  }

  Future addProject(ProjectModel projectModel) async {
    dB.collection('users').doc(phone).update({
      'projects': FieldValue.arrayUnion([projectModel.toJson()]),
    });
  }

  Future removeService(String userPhone, String service) async {
    dB.collection('users').doc(userPhone).update({
      'services': FieldValue.arrayRemove([service]),
    });
  }

  Future addAskedService(AskedService askedService) async {
    dB
        .collection('users')
        .doc(askedService.customerPhone)
        .collection('askedServices')
        .doc(askedService.date)
        .set(askedService.toJson());
  }

  Future<List<DocumentSnapshot>?> paginateAskedServices() async {
    askedServicesFirestoreNumber ??=
        (await dB.collectionGroup('askedServices').count().get()).count;

    Query query = dB
        .collectionGroup('askedServices')
        .orderBy('date', descending: true)
        .limit(3);

    if (askedServicesFirestoreNumber! > askedServicesDocsSnapsNumber) {
      if (askedServicesDocsSnapsNumber == 0) {
        await query.get().catchError((e) {});
        askedServicesDocsSnaps = (await query.get()).docs;
        lastAskedServiceDocSnap = askedServicesDocsSnaps.last;
        askedServicesDocsSnapsNumber += askedServicesDocsSnaps.length;

        return askedServicesDocsSnaps;
      } else {
        askedServicesDocsSnaps =
            (await query.startAfterDocument(lastAskedServiceDocSnap!).get())
                .docs;
        lastAskedServiceDocSnap = askedServicesDocsSnaps.last;
        askedServicesDocsSnapsNumber += askedServicesDocsSnaps.length;

        return askedServicesDocsSnaps;
      }
    }
    return null;
  }

  Future editAskedServiceDetails(String currentUserPhone,
      String askedServiceDate, String newDeatils) async {
    dB
        .collection('users')
        .doc(currentUserPhone)
        .collection('askedServices')
        .doc(askedServiceDate)
        .update({
      'serviceDetails': newDeatils,
    });
  }

  Future removeGood(GoodModel goodModel) async {
    dB
        .collection('users')
        .doc(goodModel.phone)
        .collection('goods')
        .doc(goodModel.date)
        .delete();
  }

  Future removeAskedService(AskedService askedService) async {
    dB
        .collection('users')
        .doc(askedService.customerPhone)
        .collection('askedServices')
        .doc(askedService.date)
        .delete();
  }

  Stream<DocumentSnapshot<Map<String, dynamic>>> getStatus() {
    (FirebaseFirestore.instance.collection("info").doc("1").snapshots())
        .listen((event) {});
    return (FirebaseFirestore.instance.collection("info").doc("1").snapshots());
  }

  Future<void> deleteUser(String phoneNumber) async {
    try {
      await FirebaseFirestore.instance
          .collection('users')
          .doc(phoneNumber)
          .delete();
      print("User deleted successfully.");
    } catch (e) {
      print("Error deleting user: $e");
    }
  }




  void deleteUserByPhone(String phoneNumber) async {
    try {
      await FirebaseFirestore.instance
          .collection('users')
          .doc(phoneNumber)
          .delete();

    } catch (e) {

    }
  }

}
