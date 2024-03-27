import 'dart:io';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';
import 'package:image_picker/image_picker.dart';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:real_state/data/models/comment_model.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/data/models/project.dart';

import 'package:real_state/data/web_services/users_firestore/Users_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/firebase_storage.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:path/path.dart';
import 'package:real_state/shared.dart';

import '../../data/models/asked_service_model.dart';
import '../../data/models/company_model.dart';
import '../../data/models/rate__model.dart';

class UsersCubit extends Cubit<UserStates> {
  UsersCubit() : super(UserInitialStates());
  UsersFirestore usersFirestore = UsersFirestore();
  UserModel? currentUserModel;
  Storage storage = Storage();

  late String phone;
  List<UserModel> workers = [];
  List<UserModel> workersByRating = [];
  List<AskedService> askedServices = [];
  List<GoodModel> goods = [];

  Future<UserModel> getCurrentUserData(phone) async {
    this.phone = phone;
    currentUserModel = await usersFirestore.gettUserDataByPhone(phone);

    emit(UserDataStates(
      userModel: currentUserModel!,
    ));
    return currentUserModel!;
  }

  Future paginateAllGoods(
      {bool? wasLargeEquipment, bool? reset, String? location}) async {
    if (reset != null && reset) {
      goods = [];
    }
    try {
      goods.addAll((await usersFirestore.paginateAllGoods(
// this as the swich can return a false while the conditions in the pagintae methode is
// based on the if the variable is null or not ;
        wasLargeEquipment:
            wasLargeEquipment == false ? null : wasLargeEquipment,
        location: location,
        reset: reset,
      ))!
          .map((e) => GoodModel.fromJson(e.data() as Map))
          .toList());
      emit(UserGoodsStates(goods: goods, completed: false));
    } catch (e) {
      emit(UserGoodsStates(goods: goods, completed: true));
    }
  }

  void emitWorkerGoodsStates() {
    emit(UserGoodsStates(goods: goods, completed: false));
  }

  void emitWorkersByRatingStates() {
    emit(WorkersByRatingStates(
        workersByRating: workersByRating, completed: false));
  }

  void resetWorkersWhenDisposeWorkersPage() {
    workers = [];
  }

  Future paginateAllWorkersByServiceAndLocation(
      {String? location, String? service, bool? reset}) async {
    emit(WorkersLoadingStates());
    if (reset != null && reset == true) {
      workers = [];
    }
    try {

      List<UserModel> comingWorkers = ((await usersFirestore.paginateAllWorkers(
        location: location,
        reset: reset,
        service: service,
      ))!
          .map((e) => UserModel.fromJson(e.data() as Map))
          .toList());

      workers.addAll(comingWorkers);
      emit(WorkersStates(workers, false));
    } catch (e) {
      print('============$e');
      emit(WorkersStates(workers, true));
    }
  }

  Future paginateAllWorkersByRatings(bool? reset) async {
    if (reset != null && reset) {
      workersByRating = [];
    }
    try {
      workersByRating.addAll((await usersFirestore.paginateAllWorkers(
              byRating: true, reset: reset))!
          .map((e) => UserModel.fromJson(e.data() as Map))
          .toList());
      emit(WorkersByRatingStates(
          workersByRating: workersByRating, completed: false));
    } catch (e) {
      print('erorrrrrrrrrrrr');
      print(e);
      emit(WorkersByRatingStates(
          workersByRating: workersByRating, completed: true));
    }
  }

  Future updateNameFromCubit(
      {required String name,
      required String phone,
      required BuildContext context}) async {
    usersFirestore.updateName(
        name: name, phone: phone, wasCustomer: currentUserModel!.wasCustomer);
    currentUserModel!.name = name;
    showDoneToast('تم تعديل الأسم', context);
    emit(UserDataStates(
      userModel: currentUserModel!,
    ));
  }

  Future updateProfileImageUrl() async {
    String? url;
    File? file;
    ImagePicker picker = ImagePicker();
    XFile? xFile = await picker.pickImage(source: ImageSource.gallery);
    if (xFile != null) {
      String imageName = basename(xFile.path);
      file = File(xFile.path);
      url = await storage.uploadImage(file, imageName);
      await usersFirestore.updateImageUrl(
          url: url, phone: phone, wasCustomer: currentUserModel!.wasCustomer);
      currentUserModel!.imageUrl = url;
    }

    emit(UserDataStates(
      userModel: currentUserModel!,
    ));
  }

  Future addNewService({required String service, required context}) async {
    await usersFirestore.addNewService(service: service, phone: phone);
    currentUserModel!.services.add(service);

    emit(UserDataStates(
      userModel: currentUserModel!,
    ));
    showToast('تم إضافه خدمه جديده',
        position: StyledToastPosition.top,
        duration: const Duration(seconds: 2),
        backgroundColor: Colors.green,
        textAlign: TextAlign.end,
        context: context);
  }

  Future<UserModel> getEachWorkerDataFromCubit(String phone) async {
    return await usersFirestore.getEachWorkerData(phone);
  }

  Future addNewGoodFromCubit2(GoodModel goodModel, context) async {
    await usersFirestore.addNewGood2(goodModel: goodModel, phone: phone);
    goods.add(goodModel);
    goods.sort(
      (a, b) => b.date.compareTo(a.date),
    );
    showDoneToast('تم إضافة منتج جديد', context);
    emit(UserGoodsStates(goods: goods, completed: false));
  }

  Future removeUserService(String service) async {
    usersFirestore.removeService(phone, service);
  }

  Future<String> uploadImage(File file, String name) async {
    return await storage.uploadImage(file, name);
  }

  Future updateHourRateFormCubit(
      {required String rate, required BuildContext context}) async {
    currentUserModel!.hourlyRate = rate;
    await usersFirestore.updateUserHourRate(rate: rate, phone: phone);
    showDoneToast('تم تعديل سعر ساعه العمل', context);
    emit(UserDataStates(
      userModel: currentUserModel!,
    ));
  }

  Future updateUserAboutMe(String aboutMe, context) async {
    currentUserModel!.aboutMe = aboutMe;
    await usersFirestore.updateAboutMe(aboutMe);
    showDoneToast('تم إضافه نبذه', context);
    emit(UserDataStates(
      userModel: currentUserModel!,
    ));
  }

  Future addCommentToWorkerFromCubit(
      {required CommentModel commentModel, required String workerPhone}) async {
    await usersFirestore.addCommentToWorker(commentModel, workerPhone);
  }

  Future addRatingsFromCubit({
    required UserModel workerToBeRated,
    required RateModel rateModel,
  }) async {
    usersFirestore.addRating(
        workerToBeRated: workerToBeRated, rateModel: rateModel);
  }

  Future addNewProject({
    required String name,
    required String comment,
    required String date,
    required String imageUrl,
  }) async {
    ProjectModel projectModel = ProjectModel(
        name: name, date: date, imageUrl: imageUrl, comment: comment);
    await usersFirestore.addProject(projectModel);
    currentUserModel!.projects.add(projectModel.toJson());
    emit(UserDataStates(
      userModel: currentUserModel!,
    ));
  }

  Future uploadAskedService(
      AskedService askedService, BuildContext context) async {
    askedServices.add(askedService);
    askedServices.sort(
      (b, a) => a.date.compareTo(b.date),
    );
    usersFirestore.addAskedService(askedService);
    showDoneToast('تم نشر الطلب', context);

    emit(CustomersAskedServices(askedServices, false));
  }

  Future paginateAllAskedServices() async {
    try {
      List<AskedService> comingAskedServices =
          (await usersFirestore.paginateAskedServices())!
              .map((e) => AskedService.fromJson(e.data() as Map))
              .toList();
      askedServices.addAll(comingAskedServices);
      emit(CustomersAskedServices(askedServices, false));
    } catch (e) {
      print(e);
      emit(CustomersAskedServices(askedServices, true));
    }
  }

  Future editAskedSeriveDetails(askedServiceDate, newDeatils) async {
    askedServices.firstWhere((s) => s.date == askedServiceDate).serviceDetails =
        newDeatils;
    usersFirestore.editAskedServiceDetails(
      currentUserModel!.phone,
      askedServiceDate,
      newDeatils,
    );
    emit(CustomersAskedServices(askedServices, false));
  }

  Future deleteGood(GoodModel goodModel) async {
    usersFirestore.removeGood(goodModel);
    goods.removeWhere(
        (g) => g.phone == goodModel.phone && g.date == goodModel.date);
    emit(UserGoodsStates(goods: goods, completed: false));
  }

  Future deleteAskedService(AskedService askedService) async {
    usersFirestore.removeAskedService(askedService);
    askedServices.removeWhere((s) =>
        s.customerPhone == askedService.customerPhone &&
        s.date == askedService.date);
    emit(CustomersAskedServices(askedServices,false));
  }


}
