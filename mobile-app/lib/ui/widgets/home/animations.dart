// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/styles/motion.dart';
import 'package:real_state/styles/my_style.dart';

/// True when the platform asks for reduced motion — every animation in this
/// file falls back to a static widget in that case.
///
/// Kept as a re-export so the existing call sites do not all have to change;
/// the definition now lives in `styles/motion.dart` so page routes can reach it
/// without importing the home feed's widgets.
bool reduceMotion(BuildContext context) => prefersReducedMotion(context);

/// Staggered fade + slide used when list items appear.
///
/// [index] is the item's position; neighbouring items trail each other by
/// [AppMotion.stagger] up to [AppMotion.maxStaggerIndex], after which they
/// animate together — otherwise a list of thirty takes two seconds to finish
/// arriving and the last rows look broken.
class EntranceAnimation extends StatelessWidget {
  const EntranceAnimation({
    super.key,
    required this.index,
    required this.child,
    this.horizontal = true,
  });

  final int index;
  final Widget child;

  /// Horizontal for carousels (items arrive along the scroll axis), vertical
  /// for stacked lists.
  final bool horizontal;

  @override
  Widget build(BuildContext context) {
    if (reduceMotion(context)) return child;

    final int delay = index.clamp(0, AppMotion.maxStaggerIndex) *
        AppMotion.stagger.inMilliseconds;
    final int total = AppMotion.medium.inMilliseconds + delay;

    // In RTL a carousel item should arrive from the trailing edge it scrolls
    // in from, which is the left.
    final bool rtl = Directionality.of(context) == TextDirection.rtl;
    final double dx = horizontal ? (rtl ? -18 : 18) : 0;

    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: 0, end: 1),
      duration: Duration(milliseconds: total),
      curve: Interval(delay / total, 1, curve: AppMotion.enter),
      builder: (context, value, child) => Opacity(
        opacity: value,
        child: Transform.translate(
          offset: Offset(
            (1 - value) * dx,
            horizontal ? 0 : (1 - value) * 14,
          ),
          child: child,
        ),
      ),
      child: child,
    );
  }
}

/// A card that dips and lifts while pressed, instead of a flat ripple.
///
/// The shadow softens as the card scales down, so the press reads as the card
/// being pushed into the page rather than merely shrinking.
class PressableCard extends StatefulWidget {
  const PressableCard({
    super.key,
    required this.onTap,
    required this.child,
    this.scale = 0.97,
  });

  final VoidCallback onTap;
  final Widget child;

  /// How far the card dips. Small cards need less travel to read as pressed.
  final double scale;

  @override
  State<PressableCard> createState() => _PressableCardState();
}

class _PressableCardState extends State<PressableCard> {
  bool pressed = false;

  void setPressed(bool value) {
    if (pressed == value || !mounted) return;
    setState(() => pressed = value);
  }

  @override
  Widget build(BuildContext context) {
    final bool still = reduceMotion(context);
    final bool down = pressed && !still;

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTapDown: (_) => setPressed(true),
      onTapUp: (_) => setPressed(false),
      onTapCancel: () => setPressed(false),
      onTap: widget.onTap,
      child: AnimatedScale(
        scale: down ? widget.scale : 1,
        duration: AppMotion.fast,
        curve: AppMotion.enter,
        child: AnimatedOpacity(
          opacity: down ? 0.92 : 1,
          duration: AppMotion.fast,
          child: widget.child,
        ),
      ),
    );
  }
}

/// Drives one shared shimmer sweep for everything beneath it.
///
/// A single controller for the whole skeleton screen, rather than one per box:
/// twenty independently-started controllers produce twenty sweeps out of phase
/// with each other, which looks like static rather than loading. Sharing the
/// clock is what makes the placeholders read as one surface.
class _ShimmerClock extends InheritedWidget {
  const _ShimmerClock({required this.animation, required super.child});

  final Animation<double> animation;

  static Animation<double>? maybeOf(BuildContext context) => context
      .dependOnInheritedWidgetOfExactType<_ShimmerClock>()
      ?.animation;

  @override
  bool updateShouldNotify(_ShimmerClock oldWidget) =>
      animation != oldWidget.animation;
}

/// Wrap a loading screen in this so every [SkeletonBox] under it sweeps
/// together. Optional — a lone box drives itself.
class ShimmerScope extends StatefulWidget {
  const ShimmerScope({super.key, required this.child});

  final Widget child;

  @override
  State<ShimmerScope> createState() => _ShimmerScopeState();
}

class _ShimmerScopeState extends State<ShimmerScope>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: AppMotion.shimmer,
  )..repeat();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) =>
      _ShimmerClock(animation: _controller, child: widget.child);
}

/// A placeholder block that sweeps while content loads.
///
/// Was a plain opacity pulse, which reads as "something is broken and
/// blinking". A directional sweep reads as work in progress — and it runs the
/// right way round in RTL.
class SkeletonBox extends StatefulWidget {
  const SkeletonBox({
    super.key,
    required this.width,
    required this.height,
    this.radius,
  });

  final double width;
  final double height;
  final double? radius;

  @override
  State<SkeletonBox> createState() => _SkeletonBoxState();
}

class _SkeletonBoxState extends State<SkeletonBox>
    with SingleTickerProviderStateMixin {
  /// Only created when there is no [ShimmerScope] above to borrow a clock from.
  AnimationController? _own;

  @override
  void dispose() {
    _own?.dispose();
    super.dispose();
  }

  Animation<double> _clock(BuildContext context) {
    final Animation<double>? shared = _ShimmerClock.maybeOf(context);
    if (shared != null) {
      // A scope appeared above us; stop paying for our own ticker.
      _own?.dispose();
      _own = null;
      return shared;
    }
    return _own ??= AnimationController(
      vsync: this,
      duration: AppMotion.shimmer,
    )..repeat();
  }

  @override
  Widget build(BuildContext context) {
    final Widget box = Container(
      width: widget.width,
      height: widget.height,
      decoration: BoxDecoration(
        color: MyStyles.c1.withValues(alpha: 0.45),
        borderRadius: BorderRadius.circular(widget.radius ?? 16.r),
      ),
    );

    if (reduceMotion(context)) return box;

    final bool rtl = Directionality.of(context) == TextDirection.rtl;
    final Animation<double> clock = _clock(context);

    return AnimatedBuilder(
      animation: clock,
      builder: (context, child) {
        // Travels from one edge to the other, with a band wide enough to be
        // visible on a narrow chip and short enough to still sweep on a card.
        final double t = clock.value * 2 - 1;
        return ShaderMask(
          blendMode: BlendMode.srcATop,
          shaderCallback: (Rect bounds) => LinearGradient(
            begin: Alignment(rtl ? 1.0 : -1.0, -0.3),
            end: Alignment(rtl ? -1.0 : 1.0, 0.3),
            colors: <Color>[
              Colors.transparent,
              Colors.white.withValues(alpha: 0.65),
              Colors.transparent,
            ],
            stops: <double>[
              (t - 0.3).clamp(0.0, 1.0),
              t.clamp(0.0, 1.0),
              (t + 0.3).clamp(0.0, 1.0),
            ],
          ).createShader(bounds),
          child: child,
        );
      },
      child: box,
    );
  }
}

/// A row of skeleton cards matching a carousel's shape.
class SkeletonCarousel extends StatelessWidget {
  const SkeletonCarousel({
    super.key,
    required this.height,
    required this.itemWidth,
    this.count = 4,
  });

  final double height;
  final double itemWidth;
  final int count;

  @override
  Widget build(BuildContext context) {
    return ShimmerScope(
      child: SizedBox(
        height: height,
        child: ListView.separated(
          // Not reversed: RTL already lays this out from the right. See `locale:` in main.dart.
          scrollDirection: Axis.horizontal,
          physics: const NeverScrollableScrollPhysics(),
          padding: EdgeInsets.symmetric(horizontal: 16.w),
          itemCount: count,
          separatorBuilder: (ctx, idx) => SizedBox(width: 12.w),
          itemBuilder: (ctx, idx) => SkeletonBox(
            width: itemWidth,
            height: height,
          ),
        ),
      ),
    );
  }
}

/// A stack of skeleton rows, for vertical lists.
class SkeletonList extends StatelessWidget {
  const SkeletonList({
    super.key,
    this.count = 5,
    this.itemHeight,
    this.padding,
  });

  final int count;
  final double? itemHeight;
  final EdgeInsetsGeometry? padding;

  @override
  Widget build(BuildContext context) {
    return ShimmerScope(
      child: ListView.separated(
        physics: const NeverScrollableScrollPhysics(),
        padding: padding ?? EdgeInsets.symmetric(horizontal: 16.w, vertical: 8.h),
        itemCount: count,
        separatorBuilder: (ctx, idx) => SizedBox(height: 10.h),
        itemBuilder: (ctx, idx) => SkeletonBox(
          width: double.infinity,
          height: itemHeight ?? 92.h,
        ),
      ),
    );
  }
}

/// A number that counts up to its value when it first appears, and rolls to
/// each new one after that.
///
/// Used for the counts people actually read — ratings, applicant totals, views
/// — where a figure snapping into place is easy to miss entirely.
class AnimatedCount extends StatelessWidget {
  const AnimatedCount({
    super.key,
    required this.value,
    required this.builder,
    this.duration,
  });

  final double value;

  /// Renders the in-between value. Kept as a builder so the caller owns the
  /// formatting — '4.5', '1,200 ريال' and '12 مشاهدة' all use this.
  final Widget Function(BuildContext context, double value) builder;

  final Duration? duration;

  @override
  Widget build(BuildContext context) {
    if (reduceMotion(context)) return builder(context, value);

    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: 0, end: value),
      duration: duration ?? AppMotion.deliberate,
      curve: AppMotion.enter,
      // TweenAnimationBuilder hands the builder a third `child` slot this
      // widget has no use for; the caller's builder takes just the value.
      builder: (BuildContext context, double value, Widget? _) =>
          builder(context, value),
    );
  }
}

/// Fades and lifts its child in once, when it is first built.
///
/// For one-off moments — an empty state, a result card — where a stagger index
/// would be meaningless.
class FadeSlideIn extends StatelessWidget {
  const FadeSlideIn({
    super.key,
    required this.child,
    this.delay = Duration.zero,
    this.offset = 12,
  });

  final Widget child;
  final Duration delay;
  final double offset;

  @override
  Widget build(BuildContext context) {
    if (reduceMotion(context)) return child;

    final int total =
        AppMotion.deliberate.inMilliseconds + delay.inMilliseconds;

    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: 0, end: 1),
      duration: Duration(milliseconds: total),
      curve: Interval(
        delay.inMilliseconds / total,
        1,
        curve: AppMotion.enter,
      ),
      builder: (context, value, child) => Opacity(
        opacity: value,
        child: Transform.translate(
          offset: Offset(0, (1 - value) * offset),
          child: child,
        ),
      ),
      child: child,
    );
  }
}
