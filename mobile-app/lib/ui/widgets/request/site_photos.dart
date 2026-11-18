// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/// Site photos on a service request — picking them, showing them, opening them.
///
/// ## Why this exists
///
/// A request was text and nothing else. "ترميم دورة مياه" is a sentence a
/// contractor cannot price: it does not say whether the tiling comes off, how
/// the pipework runs, or how much of the room is still standing. The app has
/// been carrying the cost of that gap in three visible places —
/// [ServiceApplication.price] treats `0` as "بعد المعاينة" rather than as a
/// price, the comparison bar counts unpriced offers separately because they
/// cannot be ranked against anything, and the payment plan seeded from an
/// accepted offer has no figure to start from.
///
/// Photos are the cheapest fix for all three at once. They are also the one
/// content type the app had never let a customer attach, while a سلعة in the
/// marketplace has required one since the beginning.
///
/// ## Cost
///
/// Nothing here adds a read: the URLs ride on the request every listing
/// already fetches. The upload — the API's U1/U2, down the ladder — stores
/// each photo at three sizes, so a card pulls a ~30 KB thumbnail and only
/// [SitePhotoViewer] pays for the full-size file.
library;

import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:image_picker/image_picker.dart';

import '../../../data/api/photo_uploads.dart';
import '../../../data/api/signed_reads.dart';
import '../../../data/models/asked_service_model.dart';
import '../../../styles/app_theme.dart';
import '../../../styles/motion.dart';
import '../home/remote_image.dart';


/// The editable grid used while composing or editing a request.
///
/// Owns nothing but the picker: the list of photos lives with the caller, which
/// is what lets the same widget serve the create sheet (a list that has never
/// been written) and the edit sheet (a list read back off the server).
///
/// Each photo is a [PickedPhoto] — the address, and the upload id the write
/// routes take (H4c-2). The picker does not know which store it is
/// talking to: [upload] is the caller's, and each form hands in the one for
/// what it is uploading, so a milestone's photograph and a listing's cannot go
/// to the same place by accident.
class SitePhotoPicker extends StatefulWidget {
  const SitePhotoPicker({
    super.key,
    required this.upload,
    required this.photos,
    required this.onChanged,
    this.enabled = true,
    this.maxImages = kMaxRequestImages,
    this.pickFiles,
    this.onUploadingChanged,
  });

  /// How many picked photos are still uploading, told to the form each time it changes, so the form can hold its
  /// save until they land. A photo joins [photos] only once its upload is done: a save sent while one is still
  /// uploading would go without it, and the upload would finish attached to nothing (the owner's project of
  /// 18 Nov 2026 was posted with none of its photos that way). A picker its form removes mid-upload says «0» once,
  /// after that frame, so the callback checks the form is still `mounted`.
  final ValueChanged<int>? onUploadingChanged;

  /// Where a picked file goes — `UsersCubit.uploadPublicPhoto` for everything a
  /// visitor may see, and a store of its own for what they may not.
  final Future<PickedPhoto> Function(File file) upload;

  /// Already-uploaded photos, newest last. Never mutated in place — every
  /// change goes back through [onChanged] as a fresh list.
  final List<PickedPhoto> photos;

  final ValueChanged<List<PickedPhoto>> onChanged;

  /// The gallery, behind a seam: the platform's picker needs a platform, and a
  /// widget test has none. Null means the system gallery.
  final Future<List<XFile>> Function()? pickFiles;

  /// Cleared while the sheet is submitting, so a photo cannot be added to a
  /// request that is already on its way to the server.
  final bool enabled;

  /// How many photos this particular caller may attach.
  ///
  /// Defaults to [kMaxRequestImages], which is what every call site here means
  /// and what the API enforces on a request (request-routes.ts). It is a
  /// parameter only because الإعلانات الممولة reuse this whole picker — the
  /// pick, the compress, the three-rung upload, the failure copy — against
  /// their own, smaller ceiling ([kMaxAdImages]). Hard-coding the request's
  /// number here would have meant either a second copy of the picker or an ad
  /// that silently accepts six photos its card and its rules do not.
  final int maxImages;

  @override
  State<SitePhotoPicker> createState() => _SitePhotoPickerState();
}

class _SitePhotoPickerState extends State<SitePhotoPicker> with AutomaticKeepAliveClientMixin {
  /// How many picked files are still uploading.
  ///
  /// A count rather than a flag: [ImagePicker.pickMultiImage] can hand back
  /// four photos at once, and they upload together. A bool would clear on the
  /// first one that landed and hide the other three.
  int _uploading = 0;

  String? _error;

  bool get _busy => _uploading > 0;

  /// Kept alive while a photo is on its way (18 Nov 2026). A step form's `PageView` disposes the step the customer
  /// leaves, and a long step's list disposes what it scrolls away: a picker disposed mid-upload dropped the photo
  /// when its upload ended (the `mounted` checks in [_pick]) and never brought its form's count back down, so the
  /// form waited for it for good — «السابق» on the project form's last step was enough. The keep-alive notice
  /// travels up through every holder above it, so the step's list item and the form's page both stay, and it is
  /// let go once the last upload ends.
  @override
  bool get wantKeepAlive => _uploading > 0;

  @override
  void dispose() {
    // Removed for good with photos still on their way (its form dropped it): those photos go with it, and the form
    // is told none is uploading any more, so it is never held by a picker that no longer exists. After this frame:
    // a form's setState is refused while the tree is being finalised, and a form closed with it checks `mounted`.
    if (_uploading > 0) {
      final ValueChanged<int>? told = widget.onUploadingChanged;
      if (told != null) WidgetsBinding.instance.addPostFrameCallback((_) => told(0));
    }
    super.dispose();
  }

  int get _remaining => widget.maxImages - widget.photos.length;

  static Future<List<XFile>> _gallery() => ImagePicker().pickMultiImage();

  Future<void> _pick() async {
    if (!widget.enabled || _busy || _remaining <= 0) return;

    List<XFile> picked;
    try {
      picked = await (widget.pickFiles ?? _gallery)();
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'تعذر فتح معرض الصور');
      return;
    }
    if (picked.isEmpty || !mounted) return;

    // Trimmed here as well as guarded above: the OS picker has no idea how many
    // slots are left, so a customer with four photos already attached can
    // legitimately come back holding six.
    final List<XFile> accepted = picked.take(_remaining).toList();
    final bool trimmed = accepted.length < picked.length;

    _setUploading(accepted.length);
    setState(() {
      _error = trimmed
          ? 'يمكن إضافة ${widget.maxImages} صور كحد أقصى — تم رفع أول '
              '${accepted.length} منها'
          : null;
    });

    // Accumulated locally rather than read back off `widget.photos` each time
    // round. `onChanged` reaches the parent's `setState`, but this widget's
    // `photos` field only takes the new value when the parent actually rebuilds
    // — a frame later. Two uploads that complete inside one frame would
    // therefore both append to the *same* stale list, and the first photo would
    // silently disappear.
    final List<PickedPhoto> accumulated = <PickedPhoto>[...widget.photos];

    int failed = 0;
    for (final XFile file in accepted) {
      PickedPhoto? photo;
      try {
        photo = await widget.upload(File(file.path));
      } catch (_) {
        failed++;
      }
      if (!mounted) return;

      // Reported one at a time rather than in a single batch at the end: an
      // upload over a Saudi mobile connection is measured in seconds per photo,
      // and a thumbnail appearing as each one lands is the difference between
      // "it is working" and "it has frozen".
      // The photo first, then the count: the form never sees «nothing uploading» before the photo is in its list.
      if (photo != null && photo.url.isNotEmpty) {
        accumulated.add(photo);
        widget.onChanged(<PickedPhoto>[...accumulated]);
      }
      _setUploading(_uploading - 1);
    }

    if (!mounted || failed == 0) return;
    setState(() => _error = failed == accepted.length
        ? 'تعذر رفع الصور، تحقق من الاتصال وحاول مرة أخرى'
        : 'تعذر رفع $failed من الصور');
  }

  void _setUploading(int n) {
    setState(() => _uploading = n);
    updateKeepAlive();
    widget.onUploadingChanged?.call(n);
  }

  void _remove(int index) {
    final List<PickedPhoto> next = <PickedPhoto>[...widget.photos]..removeAt(index);
    widget.onChanged(next);
    if (_error != null) setState(() => _error = null);
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final int slots = widget.photos.length + _uploading;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Wrap(
          spacing: 8.w,
          runSpacing: 8.h,
          // Right-to-left so the first photo sits where an Arabic reader starts,
          // and the add button trails the row rather than leading it.
          textDirection: TextDirection.rtl,
          children: <Widget>[
            for (int i = 0; i < widget.photos.length; i++)
              _Thumb(
                url: widget.photos[i].url,
                preview: widget.photos[i].preview,
                onRemove: widget.enabled && !_busy ? () => _remove(i) : null,
                // A private upload has no address the full-screen viewer can
                // fetch; its thumbnail is the local file, and that is all.
                onTap: widget.photos[i].url.isEmpty
                    ? null
                    : () => SitePhotoViewer.open(
                          context,
                          urls: widget.photos.urls,
                          initialIndex: i,
                        ),
              ),
            for (int i = 0; i < _uploading; i++) const _UploadingThumb(),
            if (slots < widget.maxImages) _addTile(),
          ],
        ),
        if (_error != null) ...<Widget>[
          SizedBox(height: 8.h),
          Text(
            _error!,
            textAlign: TextAlign.right,
            style: TextStyle(fontSize: 11.r, color: Colors.red.shade700),
          ),
        ],
      ],
    );
  }

  Widget _addTile() {
    final bool on = widget.enabled && !_busy;
    return Opacity(
      opacity: on ? 1 : 0.5,
      child: InkWell(
        onTap: on ? _pick : null,
        borderRadius: BorderRadius.circular(12.r),
        child: Container(
          width: _kThumb,
          height: _kThumb,
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(12.r),
            border: Border.all(color: AppTheme.accent, width: 1.2),
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: <Widget>[
              Icon(Icons.add_a_photo_outlined,
                  size: 20.r, color: AppTheme.accent),
              SizedBox(height: 4.h),
              Text(
                'أضف صورة',
                style: TextStyle(fontSize: 10.r, color: AppTheme.accent),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

double get _kThumb => 78.r;

/// One uploaded photo in the picker, with its remove affordance.
class _Thumb extends StatelessWidget {
  const _Thumb({required this.url, this.preview, required this.onRemove, required this.onTap});

  final String url;

  /// The picked file, drawn when the photo has no [url] anyone can fetch — a
  /// private upload (`PickedPhoto.preview`).
  final String? preview;
  final VoidCallback? onRemove;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: _kThumb,
      height: _kThumb,
      child: Stack(
        children: <Widget>[
          Positioned.fill(
            child: GestureDetector(
              onTap: onTap,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(12.r),
                child: url.isEmpty && preview != null
                    ? Image.file(
                        File(preview!),
                        width: _kThumb,
                        height: _kThumb,
                        fit: BoxFit.cover,
                        errorBuilder: (_, __, ___) => Container(color: AppTheme.tint),
                      )
                    : RemoteImage(
                        url: url,
                        width: _kThumb,
                        height: _kThumb,
                        backgroundColor: AppTheme.tint,
                      ),
              ),
            ),
          ),
          if (onRemove != null)
            PositionedDirectional(
              top: 2,
              start: 2,
              child: GestureDetector(
                onTap: onRemove,
                // The tap target is the padded box, not the 14px glyph — a
                // delete control smaller than a fingertip is a control that
                // deletes the wrong photo.
                child: Container(
                  padding: EdgeInsets.all(4.r),
                  decoration: const BoxDecoration(
                    color: Colors.black54,
                    shape: BoxShape.circle,
                  ),
                  child: Icon(Icons.close, size: 12.r, color: Colors.white),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// A slot held open for a photo that is still uploading.
class _UploadingThumb extends StatelessWidget {
  const _UploadingThumb();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: _kThumb,
      height: _kThumb,
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(12.r),
      ),
      alignment: Alignment.center,
      child: SizedBox(
        width: 18.r,
        height: 18.r,
        child: CircularProgressIndicator(
          strokeWidth: 2,
          color: AppTheme.accent,
        ),
      ),
    );
  }
}

/// The read-only gallery on a request's detail page.
///
/// Renders nothing at all when there are no photos, so every request written
/// before this feature keeps exactly the page it had.
///
/// Used twice on that page, for two lists that mean opposite things: the site
/// as it is now, and — from a دفتر أفكار — the look the customer is after. The
/// labels are parameters rather than two copies of this widget, because the
/// only thing that differs between them is the words: both are a horizontal
/// strip of thumbnails opening the same full-screen viewer, and two copies
/// would drift.
class SitePhotoStrip extends StatelessWidget {
  const SitePhotoStrip({
    super.key,
    required this.urls,
    this.singleLabel = 'صورة الموقع',
    this.pluralLabel = 'صور الموقع',
    this.icon = Icons.photo_camera_outlined,
    this.hint = 'اضغط على الصورة لعرضها بالحجم الكامل',
    this.reads,
  });

  final List<String> urls;

  /// How a private photograph's API address becomes a picture (E-3a), here and in the viewer
  /// this opens; the app's own when none is handed in.
  final SignedReads? reads;

  /// Heading when there is exactly one photo, and when there is more than one —
  /// Arabic does not form a plural by appending anything, so both are given.
  final String singleLabel;
  final String pluralLabel;

  final IconData icon;

  /// The line under the strip. Also where the second use says where its photos
  /// came from, which is the difference between a reference and a site photo.
  final String hint;

  @override
  Widget build(BuildContext context) {
    if (urls.isEmpty) return const SizedBox.shrink();

    final double height = 150.h;

    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            mainAxisAlignment: MainAxisAlignment.end,
            children: <Widget>[
              // Flexible: a long label on a narrow phone or a large text size wraps instead of overflowing.
              Flexible(
                child: Text(
                  urls.length == 1
                      ? singleLabel
                      : '$pluralLabel (${urls.length})',
                  style: TextStyle(
                    fontSize: 14.r,
                    color: AppTheme.accent,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
              SizedBox(width: 6.w),
              Icon(icon, size: 16.r, color: AppTheme.accent),
            ],
          ),
          SizedBox(height: 10.h),
          SizedBox(
            height: height,
            child: ListView.separated(
              // Not reversed: RTL already lays this out from the right. See `locale:` in main.dart.
              scrollDirection: Axis.horizontal,
              itemCount: urls.length,
              separatorBuilder: (_, __) => SizedBox(width: 8.w),
              itemBuilder: (BuildContext context, int index) {
                // A single photo fills the card instead of sitting as a stamp
                // against a stretch of empty white.
                final double width = urls.length == 1 ? 300.w : 190.w;
                return GestureDetector(
                  onTap: () => SitePhotoViewer.open(
                    context,
                    urls: urls,
                    initialIndex: index,
                    reads: reads,
                  ),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(12.r),
                    child: RemoteImage(
                      url: urls[index],
                      width: width,
                      height: height,
                      backgroundColor: AppTheme.tint,
                      reads: reads,
                    ),
                  ),
                );
              },
            ),
          ),
          SizedBox(height: 8.h),
          Text(
            hint,
            textAlign: TextAlign.right,
            style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
          ),
        ],
      ),
    );
  }
}

/// Full-screen, pinch-zoomable, swipeable photo viewer.
///
/// This is the screen the whole feature is for: a contractor deciding what to
/// quote needs to look closely at a crack or a junction box, and a 190-wide
/// thumbnail cannot answer that. It is the only place that fetches the
/// full-size file.
class SitePhotoViewer extends StatefulWidget {
  const SitePhotoViewer({
    super.key,
    required this.urls,
    this.initialIndex = 0,
    this.reads,
  });

  final List<String> urls;
  final int initialIndex;

  /// As [SitePhotoStrip.reads]: carried here because a pushed route is not under the strip.
  final SignedReads? reads;

  static Future<void> open(
    BuildContext context, {
    required List<String> urls,
    int initialIndex = 0,
    SignedReads? reads,
  }) {
    if (urls.isEmpty) return Future<void>.value();
    return Navigator.of(context).push<void>(
      PageRouteBuilder<void>(
        opaque: false,
        barrierColor: Colors.black,
        transitionDuration: AppMotion.medium,
        reverseTransitionDuration: AppMotion.fast,
        pageBuilder: (_, __, ___) => SitePhotoViewer(
          urls: urls,
          initialIndex: initialIndex,
          reads: reads,
        ),
        transitionsBuilder: (_, Animation<double> animation, __, Widget child) =>
            FadeTransition(opacity: animation, child: child),
      ),
    );
  }

  @override
  State<SitePhotoViewer> createState() => _SitePhotoViewerState();
}

class _SitePhotoViewerState extends State<SitePhotoViewer> {
  late final PageController _pages;
  late int _index;

  @override
  void initState() {
    super.initState();
    _index = widget.initialIndex.clamp(0, widget.urls.length - 1);
    _pages = PageController(initialPage: _index);
  }

  @override
  void dispose() {
    _pages.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final Size screen = MediaQuery.sizeOf(context);

    return Scaffold(
      backgroundColor: Colors.black,
      body: Stack(
        children: <Widget>[
          PageView.builder(
            controller: _pages,
            itemCount: widget.urls.length,
            onPageChanged: (int i) => setState(() => _index = i),
            itemBuilder: (BuildContext context, int index) => InteractiveViewer(
              minScale: 1,
              maxScale: 4,
              child: Center(
                child: RemoteImage(
                  url: widget.urls[index],
                  width: screen.width,
                  height: screen.height,
                  // Contain, not cover: this screen exists so the whole photo
                  // can be examined, and cropping the edges off is exactly the
                  // thing it is here to stop.
                  fit: BoxFit.contain,
                  backgroundColor: Colors.black,
                  reads: widget.reads,
                ),
              ),
            ),
          ),
          // Close sits under the status bar and above the photo, in a scrim, so
          // it stays findable over a bright photo and a dark one alike.
          PositionedDirectional(
            top: MediaQuery.paddingOf(context).top + 8,
            start: 8,
            child: GestureDetector(
              onTap: () => Navigator.of(context).maybePop(),
              child: Container(
                padding: EdgeInsets.all(8.r),
                decoration: const BoxDecoration(
                  color: Colors.black54,
                  shape: BoxShape.circle,
                ),
                child: Icon(Icons.close, size: 20.r, color: Colors.white),
              ),
            ),
          ),
          if (widget.urls.length > 1)
            PositionedDirectional(
              bottom: MediaQuery.paddingOf(context).bottom + 20,
              start: 0,
              end: 0,
              child: Center(
                child: Container(
                  padding:
                      EdgeInsets.symmetric(horizontal: 12.w, vertical: 6.h),
                  decoration: BoxDecoration(
                    color: Colors.black54,
                    borderRadius: BorderRadius.circular(20.r),
                  ),
                  child: Text(
                    // Position first, total second — read right to left this is
                    // "٢ من ٥", which is the order an Arabic speaker says it in.
                    '${_index + 1} / ${widget.urls.length}',
                    style: TextStyle(fontSize: 12.r, color: Colors.white),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// The photo a request card leads with, with a count when there are more.
///
/// Deliberately a small fixed square rather than a banner across the card: the
/// list is scanned for trade, budget and age, and a full-width photo per row
/// would push three of those below the fold.
class SitePhotoThumbnail extends StatelessWidget {
  const SitePhotoThumbnail({
    super.key,
    required this.urls,
    required this.size,
  });

  final List<String> urls;
  final double size;

  @override
  Widget build(BuildContext context) {
    if (urls.isEmpty) return const SizedBox.shrink();

    return SizedBox(
      width: size,
      height: size,
      child: Stack(
        children: <Widget>[
          Positioned.fill(
            child: ClipRRect(
              borderRadius: BorderRadius.circular(10.r),
              child: RemoteImage(
                url: urls.first,
                width: size,
                height: size,
                backgroundColor: AppTheme.tint,
              ),
            ),
          ),
          if (urls.length > 1)
            PositionedDirectional(
              bottom: 3,
              end: 3,
              child: Container(
                padding: EdgeInsets.symmetric(horizontal: 5.w, vertical: 1.h),
                decoration: BoxDecoration(
                  color: Colors.black54,
                  borderRadius: BorderRadius.circular(8.r),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Icon(Icons.photo_library_outlined,
                        size: 9.r, color: Colors.white),
                    SizedBox(width: 2.w),
                    Text(
                      '${urls.length}',
                      style: TextStyle(fontSize: 9.r, color: Colors.white),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}
