import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/good_model.dart';

import '../../data/models/asked_service_model.dart';

abstract class UserStates {}

class UserInitialStates extends UserStates {}

class UserDataStates extends UserStates {
  UserModel userModel;

  UserDataStates({
    required this.userModel,
  });
}

class UserGoodsStates extends UserStates {
  bool completed;

  List<GoodModel> goods = [];

  UserGoodsStates({required this.goods, required this.completed});
}

class WorkersStates extends UserStates {
  List<UserModel> workers = [];
  bool completed;

  WorkersStates(this.workers, this.completed);
}

class WorkersLoadingStates extends UserStates {}
class WorkersByRatingStates extends UserStates {
  bool completed;

  List<UserModel> workersByRating = [];

  WorkersByRatingStates({required this.workersByRating,required this.completed});
}

class CustomersAskedServices extends UserStates{
  List<AskedService> askedServices =[];
  bool completed = false;
  CustomersAskedServices(this.askedServices,this.completed);
}


class UserUpdated extends UserStates{
  bool updated = false;

  UserUpdated({required this.updated});
}