// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart';

import '../api/signed_reads.dart';

/// A milestone's private photograph, drawn from the API's own address for it (E1's
/// `/api/v1/requests/…/plan/stages/…/photos/N`).
///
/// The signed store address the API redirects to lapses in five minutes and is new at every
/// signing, so this keeps none. It asks [SignedReads] for one only when the picture LOADS, and it
/// is cached under the account and the API's address, which do not change. So a picture already
/// drawn is drawn again from memory however long the page stays open, with no signing, no
/// download and no blank while it reloads. A picture that loads for the first time, late, is
/// signed then (finder, E-3a LOW 2 and the fix's LOW A).
///
/// Memory only: nothing here touches the disk cache (E-3a LOW 3). The account in the key means
/// a picture one account loaded is never drawn for another (E-3a note 4).
@immutable
class PrivateImage extends ImageProvider<PrivateImageKey> {
  const PrivateImage(this.address, {required this.reads});

  /// The API's address for the picture — never a signed one.
  final String address;
  final SignedReads reads;

  @override
  Future<PrivateImageKey> obtainKey(ImageConfiguration configuration) async =>
      PrivateImageKey(await reads.accountId(), address);

  @override
  ImageStreamCompleter loadImage(PrivateImageKey key, ImageDecoderCallback decode) =>
      MultiFrameImageStreamCompleter(codec: _codec(key, decode), scale: 1.0, debugLabel: address);

  /// A load that fails takes itself out of the image cache, so the next draw asks again. Flutter's
  /// cache keeps a failed load under its key and hands the error to every later draw unless
  /// something evicts it: NetworkImage and ResizeImage evict their own keys, and this did not — so
  /// drawn without a ResizeImage around it, a stalled fetch failed for the rest of the session
  /// (finder, E-3a fix 3's LOW E).
  Future<ui.Codec> _codec(PrivateImageKey key, ImageDecoderCallback decode) async {
    try {
      return await decode(await ui.ImmutableBuffer.fromUint8List(await reads.fetch(address)));
    } catch (_) {
      scheduleMicrotask(() => PaintingBinding.instance.imageCache.evict(key));
      rethrow;
    }
  }

  @override
  bool operator ==(Object other) => other is PrivateImage && other.address == address && identical(other.reads, reads);

  @override
  int get hashCode => Object.hash(address, identityHashCode(reads));

  @override
  String toString() => 'PrivateImage("$address")';
}

/// What a [PrivateImage] is cached under: the account that loaded it, and the API's address.
@immutable
class PrivateImageKey {
  const PrivateImageKey(this.account, this.address);

  final String account;
  final String address;

  @override
  bool operator ==(Object other) => other is PrivateImageKey && other.account == account && other.address == address;

  @override
  int get hashCode => Object.hash(account, address);

  @override
  String toString() => 'PrivateImageKey($account, "$address")';
}
