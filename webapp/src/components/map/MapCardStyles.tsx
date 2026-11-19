// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";


/**
 * The property map's card, styled: the app's card (`map_card_image.dart`) as a web element — a white body with a soft
 * shadow and one outline running round its tail, the photo square on the start side, the price bold with its unit
 * small beside it, the title cut with «…», the offer in the accent (the blue for a need); the card last opened wears
 * the accent border. It pops onto its point when placed and lifts under a pointer; transform and opacity only, and
 * still under `prefers-reduced-motion`.
 *
 * Here and not in the map's own style block, whose declarations a test reads one by one and which holds no at-rule.
 * The map positions the OUTER element (`.pm-pin`) with a transform of its own, so everything that moves here moves the
 * card inside it; the outer's bottom padding is the tail, so its bottom edge — the marker's anchor — is the tail's tip.
 * The measures are the app's `MapCardSize` (`mapCards.ts`'s CARD): 184 by 60, a 48 photo, an 8 tail.
 */
export function MapCardStyles() {
  return (
    <style jsx global>{`
      @keyframes pm-card-in {
        from { opacity: 0; transform: translateY(6px) scale(0.86); }
        to { opacity: 1; transform: none; }
      }
      .pm-pin {
        padding-bottom: 8px;
      }
      .pm-pin:hover,
      .pm-pin:focus-within {
        z-index: 4;
      }
      .pm-card {
        position: relative;
        display: flex;
        align-items: center;
        gap: 8px;
        width: 184px;
        height: 60px;
        padding: 6px;
        background: #fff;
        border: 1px solid #ddd;
        border-radius: 12px;
        box-shadow: 0 4px 14px rgba(16, 40, 27, 0.2);
        cursor: pointer;
        font: inherit;
        color: inherit;
        text-align: start;
        transform-origin: 50% calc(100% + 8px);
        animation: pm-card-in var(--duration-medium) var(--ease-pop) both;
        transition: box-shadow var(--duration-fast) var(--ease-enter), translate var(--duration-fast) var(--ease-enter);
      }
      .pm-card:hover,
      .pm-card:focus-visible {
        translate: 0 -3px;
        box-shadow: 0 10px 26px rgba(16, 40, 27, 0.26);
      }
      .pm-card::after {
        content: "";
        position: absolute;
        left: 50%;
        bottom: -8px;
        width: 14px;
        height: 14px;
        background: #fff;
        border-right: 1px solid #ddd;
        border-bottom: 1px solid #ddd;
        transform: translate(-50%, -50%) rotate(45deg);
        border-bottom-right-radius: 3px;
      }
      .pm-card--on {
        border: 2px solid var(--color-accent);
      }
      .pm-card--on::after {
        border-right: 2px solid var(--color-accent);
        border-bottom: 2px solid var(--color-accent);
      }
      .pm-card__photo {
        flex: none;
        width: 48px;
        height: 48px;
        border-radius: 9px;
        overflow: hidden;
        background: var(--color-tint);
        display: grid;
        place-items: center;
        color: color-mix(in srgb, var(--color-accent) 55%, transparent);
      }
      .pm-card__photo img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
      .pm-card__text {
        min-width: 0;
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 1px;
        line-height: 1.2;
      }
      .pm-card__price {
        display: flex;
        align-items: baseline;
        gap: 4px;
        white-space: nowrap;
        overflow: hidden;
      }
      .pm-card__price b {
        font-size: 14px;
        font-weight: 800;
        color: rgba(0, 0, 0, 0.87);
      }
      .pm-card__price small {
        font-size: 9.5px;
        font-weight: 600;
        color: rgba(0, 0, 0, 0.54);
      }
      .pm-card__title {
        font-size: 11px;
        color: rgba(0, 0, 0, 0.6);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .pm-card__offer {
        font-size: 9.5px;
        font-weight: 700;
        color: var(--color-accent);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .pm-card__offer--wanted {
        color: #2e6fa8;
      }
    `}</style>
  );
}
