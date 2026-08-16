import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/styles/my_style.dart';

/// True when the platform asks for reduced motion - every animation in this
/// folder falls back to a static widget in that case.
bool reduceMotion(BuildContext context) =>
    MediaQuery.disableAnimationsOf(context);

/// Small staggered fade + slide used when list items appear.
class EntranceAnimation extends StatelessWidget {
  const EntranceAnimation({
    super.key,
    required this.index,
    required this.child,
    this.horizontal = true,
  });

  final int index;
  final Widget child;
  final bool horizontal;

  @override
  Widget build(BuildContext context) {
    if (reduceMotion(context)) return child;

    final int delay = (index.clamp(0, 5)) * 70;
    final int total = 300 + delay;

    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: 0, end: 1),
      duration: Duration(milliseconds: total),
      curve: Interval(delay / total, 1, curve: Curves.easeOutCubic),
      builder: (context, value, child) => Opacity(
        opacity: value,
        child: Transform.translate(
          offset: Offset(
            horizontal ? (1 - value) * 18 : 0,
            horizontal ? 0 : (1 - value) * 14,
          ),
          child: child,
        ),
      ),
      child: child,
    );
  }
}

/// A card that dips slightly while pressed, instead of a flat ripple.
class PressableCard extends StatefulWidget {
  const PressableCard({
    super.key,
    required this.onTap,
    required this.child,
  });

  final VoidCallback onTap;
  final Widget child;

  @override
  State<PressableCard> createState() => _PressableCardState();
}

class _PressableCardState extends State<PressableCard> {
  bool pressed = false;

  void setPressed(bool value) {
    if (pressed == value) return;
    setState(() => pressed = value);
  }

  @override
  Widget build(BuildContext context) {
    final bool still = reduceMotion(context);

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTapDown: (_) => setPressed(true),
      onTapUp: (_) => setPressed(false),
      onTapCancel: () => setPressed(false),
      onTap: widget.onTap,
      child: AnimatedScale(
        scale: pressed && !still ? 0.97 : 1,
        duration: const Duration(milliseconds: 120),
        curve: Curves.easeOut,
        child: widget.child,
      ),
    );
  }
}

/// Pulsing placeholder block used while a list is loading.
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
  late final AnimationController controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1100),
  );

  @override
  void initState() {
    super.initState();
    controller.repeat(reverse: true);
  }

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final Widget box = Container(
      width: widget.width,
      height: widget.height,
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.5),
        borderRadius: BorderRadius.circular(widget.radius ?? 16.r),
        border: Border.all(color: MyStyles.c2.withValues(alpha: 0.12)),
      ),
    );

    if (reduceMotion(context)) return box;

    return FadeTransition(
      opacity: Tween<double>(begin: 0.45, end: 0.9).animate(
        CurvedAnimation(parent: controller, curve: Curves.easeInOut),
      ),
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
    return SizedBox(
      height: height,
      child: ListView.separated(
        reverse: true,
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
    );
  }
}
