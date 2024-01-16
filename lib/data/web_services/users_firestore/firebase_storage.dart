import 'dart:io';
import 'dart:typed_data';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter_image_compress/flutter_image_compress.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:image/image.dart' as img;

class Storage {
  FirebaseStorage storage = FirebaseStorage.instance;

  Future<String> uploadImage(File file, String name) async {
    File? resizedFile = await compressFile2(file,50000);

    await storage.ref('images/$name').putFile(resizedFile);
    return await storage.ref('images/$name').getDownloadURL();
  }
}

Future<File> compressFile2(File file, int targetSize) async {
  final filePath = file.absolute.path;

  // Create output file path
  // eg:- "Volume/VM/abcd_out.jpeg"
  final lastIndex = filePath.lastIndexOf(RegExp(r'.jp'));
  final splitted = filePath.substring(0, (lastIndex));
  final outPath = "${splitted}_out${filePath.substring(lastIndex)}";

  int quality = 20;
  XFile? result;
  int currentSize = await file.length();

  do {
    result = await FlutterImageCompress.compressAndGetFile(
      file.absolute.path,
      outPath,
      quality: quality,
    );
    int lenght = await result!.length();
    print('========================= $lenght');

      quality -= 2;

    currentSize = await result.length();
  }while (currentSize > targetSize && quality>=6);

  return File(result!.path);
}



Future<File> compressFile(File file) async {
  final filePath = file.absolute.path;

  // Create output file path
  // eg:- "Volume/VM/abcd_out.jpeg"
  final lastIndex = filePath.lastIndexOf(RegExp(r'.jp'));
  final splitted = filePath.substring(0, (lastIndex));
  final outPath = "${splitted}_out${filePath.substring(lastIndex)}";
  XFile? result = await FlutterImageCompress.compressAndGetFile(
    file.absolute.path,
    outPath,
    quality: 50,
  );

  print('File =============${file.lengthSync()}');
  File resultFile = File(result!.path);
  int resultLenght = await resultFile.length();

  try {
    for (int i = 0; i < 6; i++) {
      if (resultLenght > 50000) {
        XFile? result = await FlutterImageCompress.compressAndGetFile(
          resultFile.absolute.path,
          '${splitted}_out${DateTime.now()}${filePath.substring(lastIndex)}',
          quality: 50,
        );

        resultFile = File(result!.path);
        resultLenght = await resultFile.length();
        print('last result lenght ************************** $resultLenght');
      }
    }
  } catch (e) {
    print('=================$e');
  }

  return resultFile;
}
