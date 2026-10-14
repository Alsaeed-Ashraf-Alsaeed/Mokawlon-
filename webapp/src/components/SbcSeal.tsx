// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { usePathname } from "next/navigation";
import {
  SBC_SEAL_INSET,
  SBC_SEAL_POSITION,
  SBC_SEAL_SANDBOX,
  SBC_SEAL_SIZE,
  SBC_SEAL_TOKEN,
  listenForSealSize,
  sealFrameUrl,
  sealShownOn,
  whenPageLoaded,
} from "@/lib/sbcSeal";

/**
 * The Saudi Business Center's verification seal, bottom-left, as the centre's embed places it, on every
 * page but the two `SBC_SEAL_HIDDEN_ON` names — rendered here rather than by the centre's script (see
 * `@/lib/sbcSeal` for why, and for what it costs).
 *
 * The frame mounts after the page's own load, so its 110 KB do not compete with the page's and the load
 * event does not wait for a third party; the server's HTML carries the same frame inside <noscript>, so
 * a browser that runs no script still shows the seal. The container keeps the embed's own markup in the
 * server's HTML either way, with `data-sbc-mounted`, which seal.js reads as done, so a copy of the
 * centre's script added later mounts no second seal.
 *
 * `z-40` keeps it over the page and under the header, its menus, the drawer and every dialog (`z-50` and
 * up), which the centre's own number, the largest a browser keeps, would cover. The footer keeps the end
 * of every page clear of it (`SBC_SEAL_CLEARANCE`).
 */
export function SbcSeal() {
  const shown = sealShownOn(usePathname() ?? "/");
  const frame = useRef<HTMLIFrameElement>(null);
  const [mounted, setMounted] = useState(false);
  const [size, setSize] = useState<{ width: number; height: number }>(SBC_SEAL_SIZE);

  useEffect(() => whenPageLoaded(document, window, () => setMounted(true)), []);
  useEffect(
    () =>
      listenForSealSize(window, () => frame.current?.contentWindow ?? null, (next) =>
        setSize((s) => ({ width: next.width ?? s.width, height: next.height ?? s.height })),
      ),
    [],
  );

  if (!shown) return null;

  const style: CSSProperties = {
    position: "fixed",
    bottom: SBC_SEAL_INSET,
    left: SBC_SEAL_INSET,
    width: size.width,
    height: size.height,
  };
  const attributes = {
    src: sealFrameUrl("ar"),
    title: "ختم التوثيق من المركز السعودي للتنافسية والأعمال",
    sandbox: SBC_SEAL_SANDBOX,
    // Said here as well as in next.config, so what the centre learns of a page view — our origin, never
    // the path — does not rest on a header set somewhere else.
    referrerPolicy: "strict-origin-when-cross-origin",
    scrolling: "no",
    className: "z-40 max-w-full border-0 transition-[width,height] duration-200",
    style,
  } as const;

  return (
    <div
      className="sbc-verify-seal"
      data-token={SBC_SEAL_TOKEN}
      data-position={SBC_SEAL_POSITION}
      data-sbc-mounted="1"
    >
      {mounted && <iframe ref={frame} {...attributes} />}
      <noscript>
        <iframe {...attributes} />
      </noscript>
    </div>
  );
}
