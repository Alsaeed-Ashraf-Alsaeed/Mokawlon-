// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../styles/app_theme.dart';

/// The home feed's opening film: a map closes on a district, a pin lands, and
/// the pin opens into a floor plan whose walls rise around you.
///
/// ## Why it is painted rather than mapped
///
/// The website plays the same three acts with Mapbox GL, because a browser tab
/// on a desktop can afford 230 kB and a live tilted city. The top of this
/// feed cannot: it is the first thing a mid-range Android draws on a Saudi
/// mobile network, and a `MapWidget` there is a platform view, a GL surface and
/// a tile download before anything else on the screen has painted. It would
/// also be the fourth map in the app, and the only one nobody is allowed to
/// touch.
///
/// So it is two `CustomPainter`s and one controller. No SDK, no tiles, no
/// network, no platform view — and it draws identically on a device whose GPU
/// cannot run the Maps SDK at all, which is exactly the device this has to be
/// polite to.
///
/// ## What it costs
///
/// One 20-second `AnimationController` and two painters that repaint only the
/// card's own box, and it runs in exactly one situation: while some part of the
/// panel is on screen and the platform has not asked for less motion.
///
///  * **Off screen it stops.** `home_feed.dart` uses `ListView(children: …)`,
///    which never disposes a section by scrolling — so a controller left
///    running would tick, and rebuild this subtree, for the whole session while
///    the reader is somewhere else in the feed. Flutter skips painting a widget
///    outside the viewport; it does not skip rebuilding one.
///  * **Reduced motion skips it entirely** — see
///    [MediaQuery.disableAnimationsOf], which both «تقليل الحركة» on iOS and
///    «إزالة الرسوم المتحركة» on Android set. The last act is then drawn once,
///    statically, so the panel still says what it is.
///  * **Backgrounding and navigation are already handled** by the framework:
///    a `SingleTickerProviderStateMixin` ticker is muted when the app has no
///    frames to draw and when its route is not the visible one.
class PropertyFlyover extends StatefulWidget {
  const PropertyFlyover({
    super.key,
    required this.onPublish,
    required this.onBrowse,
  });

  /// «أضف عقارك» — the publish flow.
  final VoidCallback onPublish;

  /// «ابحث عن عقار» — the board.
  final VoidCallback onBrowse;

  @override
  State<PropertyFlyover> createState() => _PropertyFlyoverState();
}

class _PropertyFlyoverState extends State<PropertyFlyover>
    with SingleTickerProviderStateMixin {
  late final AnimationController _film = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 20500),
  );

  /// Where each act begins, as a fraction of the film. One table, so the two
  /// painters and the caption can never disagree about which act is playing.
  static const double _pinAt = 0.33;
  static const double _insideAt = 0.48;

  bool _started = false;

  /// Whether the platform will let this animate at all. Set once.
  bool _allowed = false;

  /// The feed this panel is scrolled inside, so the film can stop when the
  /// panel is not on screen.
  ScrollPosition? _scroll;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Read here rather than in `initState`: `MediaQuery` is not available
    // during `initState`, and asking for it there throws.
    if (_started) return;
    _started = true;
    _allowed = !MediaQuery.disableAnimationsOf(context);
    if (!_allowed) return;

    // ---- stop the film when the panel is off screen ----------------------
    //
    // `home_feed.dart` builds its children with `ListView(children: …)`, which
    // is eager: every section is constructed at once and none is ever disposed
    // by scrolling. So without this the controller ticks — and `AnimatedBuilder`
    // rebuilds this subtree — sixty times a second for the whole session, while
    // the reader is somewhere else entirely in the feed. Flutter skips PAINTING
    // a widget outside the viewport; it does not skip rebuilding one.
    //
    // That is the constraint at the top of AGENTS.md, spent on a decoration
    // nobody is looking at. The website's half of this film already gates on an
    // `IntersectionObserver` and only ever started when it was seen; this is the
    // same bargain, and its absence here was an asymmetry rather than a
    // decision.
    //
    // Notifications bubble UP from a scrollable to its ancestors, and this is a
    // descendant — so it listens to the position directly instead.
    _scroll = Scrollable.maybeOf(context)?.position;
    _scroll?.addListener(_syncToVisibility);
    WidgetsBinding.instance.addPostFrameCallback((_) => _syncToVisibility());
  }

  /// Runs the film only while some part of the panel is on screen.
  ///
  /// Deliberately generous — it asks whether the panel overlaps the window at
  /// all, not whether it is comfortably inside it — because the cost of being
  /// wrong in one direction is a stopped animation the reader can see, and in
  /// the other a few wasted frames at the edge of the viewport.
  void _syncToVisibility() {
    if (!_allowed || !mounted) return;
    final RenderObject? object = context.findRenderObject();
    if (object is! RenderBox || !object.attached) return;

    final double top = object.localToGlobal(Offset.zero).dy;
    final double screen = MediaQuery.sizeOf(context).height;
    final bool visible = top < screen && top + object.size.height > 0;

    if (visible && !_film.isAnimating) {
      // Resumes where it left off rather than restarting: a reader scrolling
      // back should not be shown the opening frame again as if nothing had
      // happened while they were away.
      _film.repeat();
    } else if (!visible && _film.isAnimating) {
      _film.stop(canceled: false);
    }
  }

  @override
  void dispose() {
    _scroll?.removeListener(_syncToVisibility);
    _film.dispose();
    super.dispose();
  }

  String _caption(double t) {
    if (t < _pinAt) return 'من خريطة المملكة…';
    if (t < _insideAt) return '…إلى الحي، ثم إلى العقار';
    return '…وحتى داخل العقار نفسه';
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 8.h, 16.w, 4.h),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(18.r),
        child: AspectRatio(
          aspectRatio: 16 / 11,
          child: AnimatedBuilder(
            animation: _film,
            builder: (BuildContext context, Widget? child) {
              // `_allowed`, not `isAnimating` — the two stopped states mean
              // opposite things.
              //
              // A film that was never allowed to run sits at 0, which is the
              // opening frame and says nothing; parked at the last act instead,
              // the still panel shows the floor plan and the card, which is the
              // part that explains what the platform is.
              //
              // A film merely PAUSED off screen must keep the frame it stopped
              // on. Reading `isAnimating` here would have jumped it to the last
              // act every time it was paused and snapped back on resume — a
              // visible flinch, introduced by the visibility gate rather than
              // fixed by it.
              final double t = _allowed ? _film.value : 0.86;
              return Stack(
                fit: StackFit.expand,
                children: <Widget>[
                  CustomPaint(
                    painter: _MapPainter(
                      t: t,
                      pinAt: _pinAt,
                      insideAt: _insideAt,
                      accent: AppTheme.accent,
                    ),
                  ),
                  CustomPaint(
                    painter: _InteriorPainter(
                      t: t,
                      insideAt: _insideAt,
                      accent: AppTheme.accent,
                      textDirection: Directionality.of(context),
                    ),
                  ),
                  _copy(t),
                ],
              );
            },
          ),
        ),
      ),
    );
  }

  /// The words and the two actions, over the film.
  ///
  /// The actions are the point of the panel: a picture of the product with
  /// nothing to press is decoration, and this is the top of the feed.
  Widget _copy(double t) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Padding(
        padding: EdgeInsets.all(14.w),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Text(
              'اعرض عقارك، واعثر على عقارك القادم',
              style: TextStyle(
                fontSize: 16.r,
                fontWeight: FontWeight.bold,
                color: Colors.white,
                shadows: const <Shadow>[
                  Shadow(color: Colors.black54, blurRadius: 8),
                ],
              ),
            ),
            SizedBox(height: 4.h),
            // Says what the film is showing while it shows it — the one thing
            // here that is not decoration.
            Text(
              _caption(t),
              style: TextStyle(
                fontSize: 11.5.r,
                color: Colors.white.withValues(alpha: .82),
                shadows: const <Shadow>[
                  Shadow(color: Colors.black54, blurRadius: 6),
                ],
              ),
            ),
            const Spacer(),
            Row(
              children: <Widget>[
                _action(
                  label: 'أضف عقارك',
                  icon: Icons.add_home_work_outlined,
                  filled: true,
                  onTap: widget.onPublish,
                ),
                SizedBox(width: 8.w),
                _action(
                  label: 'ابحث عن عقار',
                  icon: Icons.search,
                  filled: false,
                  onTap: widget.onBrowse,
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _action({
    required String label,
    required IconData icon,
    required bool filled,
    required VoidCallback onTap,
  }) {
    return Material(
      color: filled ? AppTheme.accent : Colors.white.withValues(alpha: .92),
      borderRadius: BorderRadius.circular(22.r),
      child: InkWell(
        borderRadius: BorderRadius.circular(22.r),
        onTap: onTap,
        child: Padding(
          padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 9.h),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Icon(
                icon,
                size: 16.r,
                color: filled ? Colors.white : AppTheme.accent,
              ),
              SizedBox(width: 6.w),
              Text(
                label,
                style: TextStyle(
                  fontSize: 13.r,
                  fontWeight: FontWeight.bold,
                  color: filled ? Colors.white : AppTheme.accent,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Act one and two: the map, and the pin that lands on it.
///
/// Not a real map and not pretending to be one — a stylised block plan that
/// scales and slides, which is what a fly-down reads as. A real map here would
/// be a tile download on the first frame of the feed, and a screenshot of one
/// would be a picture of somebody else's city.
class _MapPainter extends CustomPainter {
  const _MapPainter({
    required this.t,
    required this.pinAt,
    required this.insideAt,
    required this.accent,
  });

  final double t;
  final double pinAt;
  final double insideAt;
  final Color accent;

  static const Color _ground = Color(0xFF0B1710);
  static const Color _land = Color(0xFF12241A);

  @override
  void paint(Canvas canvas, Size size) {
    final Rect rect = Offset.zero & size;
    canvas.drawRect(rect, Paint()..color = _ground);

    // The zoom. Eased so the descent slows as it arrives rather than stopping
    // dead — a linear camera reads as a slide, not a flight.
    final double descent = Curves.easeInOutCubic.transform(
      (t / insideAt).clamp(0.0, 1.0),
    );
    final double scale = 1 + descent * 7.5;

    canvas.save();
    canvas.clipRect(rect);
    // Toward the pin, which sits a little above centre so the copy at the
    // bottom of the card never lands on top of it.
    final Offset focus = Offset(size.width * .52, size.height * .42);
    canvas.translate(focus.dx, focus.dy);
    canvas.scale(scale);
    canvas.translate(-focus.dx, -focus.dy);

    _paintLand(canvas, size, scale);
    canvas.restore();

    // The vignette, so white type over any corner stays readable.
    canvas.drawRect(
      rect,
      Paint()
        ..shader = RadialGradient(
          center: Alignment.center,
          radius: .95,
          colors: <Color>[
            Colors.transparent,
            Colors.black.withValues(alpha: .62),
          ],
          stops: const <double>[.45, 1],
        ).createShader(rect),
    );

    if (t >= pinAt && t < insideAt) _paintPin(canvas, size, focus);
  }

  /// Blocks and the roads between them. Drawn in the card's own coordinates and
  /// scaled by the camera, so the same geometry reads as a country at 1x and as
  /// a district at 8x.
  void _paintLand(Canvas canvas, Size size, double scale) {
    final Paint block = Paint()..color = _land;
    final Paint road = Paint()
      ..color = Colors.white.withValues(alpha: .07)
      ..strokeWidth = .8 / scale;

    // A fixed lattice: 14 columns by 10 rows over the card. Deterministic
    // rather than random, so the panel draws the same city every time it is
    // built — a plan that reshuffles on every rebuild reads as noise.
    const int cols = 14;
    const int rows = 10;
    final double cw = size.width / cols;
    final double ch = size.height / rows;

    for (int c = 0; c < cols; c++) {
      for (int r = 0; r < rows; r++) {
        // A cheap deterministic hash, so blocks vary in size without a
        // random number generator and without an asset.
        final int h = (c * 73856093) ^ (r * 19349663);
        final double jitter = ((h >> 4) & 0xFF) / 255.0;
        if (jitter < .18) continue; // a gap: a park, a lot, a wadi
        final double inset = 1.5 + jitter * 3.5;
        final Rect b = Rect.fromLTWH(
          c * cw + inset,
          r * ch + inset,
          cw - inset * 2,
          ch - inset * 2,
        );
        canvas.drawRRect(
          RRect.fromRectAndRadius(b, const Radius.circular(1.5)),
          // The greener a block, the "newer" it reads. Two shades is enough to
          // stop the grid looking printed.
          jitter > .74
              ? (Paint()..color = accent.withValues(alpha: .22))
              : block,
        );
      }
    }

    for (int c = 1; c < cols; c++) {
      canvas.drawLine(
        Offset(c * cw, 0),
        Offset(c * cw, size.height),
        road,
      );
    }
    for (int r = 1; r < rows; r++) {
      canvas.drawLine(Offset(0, r * ch), Offset(size.width, r * ch), road);
    }
  }

  void _paintPin(Canvas canvas, Size size, Offset at) {
    final double local = ((t - pinAt) / (insideAt - pinAt)).clamp(0.0, 1.0);
    // Drops in over the first third, then holds while the ring pulses.
    final double drop = Curves.easeOutBack.transform(
      (local / .34).clamp(0.0, 1.0),
    );
    final double pulse = (local * 2.4) % 1.0;

    // The ring, expanding out of the point and fading as it goes.
    canvas.drawCircle(
      at,
      6 + pulse * 34,
      Paint()
        ..color = accent.withValues(alpha: (1 - pulse) * .5)
        ..style = PaintingStyle.fill,
    );

    final double h = 34 * drop;
    if (h <= 0) return;
    final Offset tip = at.translate(0, -(1 - drop) * 26);
    final Path pin = Path()
      ..moveTo(tip.dx, tip.dy)
      ..cubicTo(tip.dx - h * .62, tip.dy - h * .72, tip.dx - h * .5,
          tip.dy - h * 1.35, tip.dx, tip.dy - h * 1.35)
      ..cubicTo(tip.dx + h * .5, tip.dy - h * 1.35, tip.dx + h * .62,
          tip.dy - h * .72, tip.dx, tip.dy);
    canvas.drawPath(
      pin,
      Paint()..color = Colors.black.withValues(alpha: .35),
    );
    canvas.drawPath(pin, Paint()..color = accent);
    canvas.drawPath(
      pin,
      Paint()
        ..color = Colors.white
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.6,
    );
    canvas.drawCircle(
      Offset(tip.dx, tip.dy - h * .86),
      h * .2,
      Paint()..color = Colors.white,
    );
  }

  @override
  bool shouldRepaint(_MapPainter old) => old.t != t;
}

/// Act three: inside.
///
/// An axonometric floor plan that assembles — the slab, then the rooms, then
/// the walls standing up out of them. Same three beats as the website's CSS 3D
/// set, drawn here with one projection instead of a `preserve-3d` tree.
class _InteriorPainter extends CustomPainter {
  const _InteriorPainter({
    required this.t,
    required this.insideAt,
    required this.accent,
    required this.textDirection,
  });

  final double t;
  final double insideAt;
  final Color accent;
  final TextDirection textDirection;

  /// The plan, in its own units. One 340×250 floor, four rooms.
  static const double _planW = 340;
  static const double _planH = 250;

  static const List<_Room> _rooms = <_Room>[
    _Room(8, 8, 150, 130, 'مجلس'),
    _Room(166, 8, 166, 96, 'غرفة نوم'),
    _Room(166, 112, 166, 130, 'مطبخ'),
    _Room(8, 146, 150, 96, 'صالة'),
  ];

  /// Outer walls at the back and the far side only. A cutaway: a camera above
  /// a floor plan can only see the floor if the near walls are missing.
  static const List<_Wall> _walls = <_Wall>[
    _Wall(0, 0, _planW, 0, 62, 0.10),
    _Wall(0, 0, 0, _planH, 62, 0.22),
    _Wall(162, 0, 162, _planH, 44, 0.62),
    _Wall(162, 108, _planW, 108, 44, 0.72),
  ];

  @override
  void paint(Canvas canvas, Size size) {
    if (t < insideAt) return;
    final double local = ((t - insideAt) / (1 - insideAt)).clamp(0.0, 1.0);

    // The cut. The map stays underneath, dimmed rather than removed, so the
    // building reads as standing on the district it was just found in.
    final double dim = Curves.easeOut.transform((local / .12).clamp(0.0, 1.0));
    canvas.drawRect(
      Offset.zero & size,
      Paint()..color = const Color(0xFF0B1710).withValues(alpha: .74 * dim),
    );

    // The camera settles from a steeper, further angle rather than appearing.
    final double settle = Curves.easeOutCubic.transform(
      (local / .18).clamp(0.0, 1.0),
    );
    final double tilt = math.pi / 180 * (34 - 8 * settle);
    // Fit the projected plan inside the card with a margin, then ease in.
    final double fit = size.width / (_planW * math.cos(tilt) * 2.05);
    final double scale = fit * (0.62 + 0.38 * settle);

    final Offset origin = Offset(size.width / 2, size.height * .46);
    final _Projection p =
        _Projection(tilt: tilt, scale: scale, origin: origin);

    _paintSlab(canvas, p, settle);
    _paintRooms(canvas, p, local);
    _paintWalls(canvas, p, local);
    _paintLabels(canvas, p, local);
    _paintCard(canvas, size, local);
  }

  void _paintSlab(Canvas canvas, _Projection p, double settle) {
    if (settle <= 0) return;
    final Path floor = Path()
      ..addPolygon(<Offset>[
        p(0, 0),
        p(_planW, 0),
        p(_planW, _planH),
        p(0, _planH),
      ], true);
    canvas.drawPath(
      floor,
      Paint()
        ..color = Colors.black.withValues(alpha: .45 * settle)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 14),
    );
    canvas.drawPath(
      floor,
      Paint()..color = const Color(0xFFF2EFE6).withValues(alpha: settle),
    );
  }

  void _paintRooms(Canvas canvas, _Projection p, double local) {
    for (int i = 0; i < _rooms.length; i++) {
      // Each room lands after the one before it, so the floor assembles.
      final double at = 0.20 + i * 0.045;
      final double on =
          Curves.easeOut.transform(((local - at) / .10).clamp(0.0, 1.0));
      if (on <= 0) continue;
      final _Room r = _rooms[i];
      final Path path = Path()
        ..addPolygon(<Offset>[
          p(r.x, r.y),
          p(r.x + r.w, r.y),
          p(r.x + r.w, r.y + r.h),
          p(r.x, r.y + r.h),
        ], true);
      canvas.drawPath(
        path,
        Paint()..color = accent.withValues(alpha: .16 * on),
      );
      canvas.drawPath(
        path,
        Paint()
          ..color = accent.withValues(alpha: .45 * on)
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.1,
      );
    }
  }

  void _paintWalls(Canvas canvas, _Projection p, double local) {
    for (final _Wall w in _walls) {
      final double on = Curves.easeOutCubic
          .transform(((local - w.at) / .12).clamp(0.0, 1.0));
      if (on <= 0) continue;
      final double h = w.height * on;
      final Path quad = Path()
        ..addPolygon(<Offset>[
          p(w.x1, w.y1),
          p(w.x2, w.y2),
          p(w.x2, w.y2, h),
          p(w.x1, w.y1, h),
        ], true);
      canvas.drawPath(quad, Paint()..color = const Color(0xFFE4DFD2));
      canvas.drawPath(
        quad,
        Paint()
          ..color = Colors.black.withValues(alpha: .10)
          ..style = PaintingStyle.stroke
          ..strokeWidth = .9,
      );
      // The cap, so a wall reads as having thickness rather than as a card
      // standing on its edge.
      canvas.drawLine(
        p(w.x1, w.y1, h),
        p(w.x2, w.y2, h),
        Paint()
          ..color = Colors.white
          ..strokeWidth = 1.6,
      );
    }
  }

  void _paintLabels(Canvas canvas, _Projection p, double local) {
    for (int i = 0; i < _rooms.length; i++) {
      final double at = 0.34 + i * 0.04;
      final double on =
          Curves.easeOut.transform(((local - at) / .10).clamp(0.0, 1.0));
      if (on <= 0) continue;
      final _Room r = _rooms[i];
      // Drawn upright rather than laid into the plane: a name skewed with the
      // floor is a texture, not a label, and Arabic skewed is unreadable.
      final TextPainter painter = TextPainter(
        text: TextSpan(
          text: r.label,
          style: TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.bold,
            color: const Color(0xFF2C5A3D).withValues(alpha: on),
          ),
        ),
        textDirection: textDirection,
      )..layout();
      final Offset at2 = p(r.x + r.w / 2, r.y + r.h / 2);
      painter.paint(
        canvas,
        at2 - Offset(painter.width / 2, painter.height / 2),
      );
    }
  }

  /// The listing the whole flight was looking for.
  void _paintCard(Canvas canvas, Size size, double local) {
    final double on =
        Curves.easeOutBack.transform(((local - 0.52) / .14).clamp(0.0, 1.0));
    if (on <= 0) return;

    const double w = 148;
    const double h = 62;
    final Rect box = Rect.fromLTWH(
      12,
      size.height - h - 12 + (1 - on) * 12,
      w,
      h,
    );
    final RRect card = RRect.fromRectAndRadius(box, const Radius.circular(12));
    canvas.drawRRect(
      card,
      Paint()..color = Colors.white.withValues(alpha: .95 * on.clamp(0.0, 1.0)),
    );

    void line(String text, double dy, TextStyle style) {
      final TextPainter painter = TextPainter(
        text: TextSpan(text: text, style: style),
        textDirection: TextDirection.rtl,
      )..layout(maxWidth: w - 16);
      painter.paint(canvas, Offset(box.right - 8 - painter.width, box.top + dy));
    }

    final double alpha = on.clamp(0.0, 1.0);
    line(
      'فيلا · حي النرجس',
      8,
      TextStyle(
        fontSize: 11.5,
        fontWeight: FontWeight.bold,
        color: Colors.black87.withValues(alpha: alpha),
      ),
    );
    line(
      'الرياض · ٤٢٠ م² · ٥ غرف',
      24,
      TextStyle(
        fontSize: 9.5,
        color: Colors.black54.withValues(alpha: alpha),
      ),
    );
    line(
      '٢٬٤٥٠٬٠٠٠ ريال',
      38,
      TextStyle(
        fontSize: 13,
        fontWeight: FontWeight.bold,
        color: accent.withValues(alpha: alpha),
      ),
    );
  }

  @override
  bool shouldRepaint(_InteriorPainter old) => old.t != t;
}

/// Plan coordinates to screen, in a simple axonometric projection.
///
/// `x` runs right along the plan, `y` runs down it, `z` stands up out of it.
/// The two floor axes fan out from the origin by [tilt] and heights subtract
/// straight up the screen — which is all a floor plan needs to read as a room
/// rather than as a diagram.
class _Projection {
  const _Projection({
    required this.tilt,
    required this.scale,
    required this.origin,
  });

  final double tilt;
  final double scale;
  final Offset origin;

  Offset call(double x, double y, [double z = 0]) {
    final double cx = x - _InteriorPainter._planW / 2;
    final double cy = y - _InteriorPainter._planH / 2;
    final double c = math.cos(tilt);
    final double s = math.sin(tilt);
    return Offset(
      origin.dx + (cx - cy) * c * scale,
      origin.dy + ((cx + cy) * s - z) * scale,
    );
  }
}

class _Room {
  const _Room(this.x, this.y, this.w, this.h, this.label);
  final double x, y, w, h;
  final String label;
}

class _Wall {
  const _Wall(this.x1, this.y1, this.x2, this.y2, this.height, this.at);
  final double x1, y1, x2, y2;
  final double height;

  /// When it starts rising, as a fraction of act three.
  final double at;
}
