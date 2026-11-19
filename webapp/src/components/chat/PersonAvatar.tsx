// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import Image from "next/image";
import { personAvatar } from "@/lib/models/chatCard";

/**
 * A person in a circle in the chat room (chat_room_page.dart `_PersonAvatar`, the app's 1052c855; the owner, 12 Nov 2026: «put the
 * avatar image beside each message»): their picture when they have one — sized to the circle, never the original — else the first
 * letter of their name on the brand's light tint, else a person. `who` names whose it is for the room's tests and styles; the circle
 * says nothing to a screen reader, the name beside it does.
 */
export function PersonAvatar({ name, picture, size, who }: { name: string; picture: string; size: number; who: "mine" | "other" }) {
  const face = personAvatar(name, picture);
  const box = { width: size, height: size };
  if (face.kind === "photo") {
    return (
      <Image
        src={face.src}
        alt=""
        width={size}
        height={size}
        sizes={`${size}px`}
        data-avatar={who}
        className="shrink-0 rounded-full bg-tint object-cover ring-2 ring-white"
        style={box}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      data-avatar={who}
      className="grid shrink-0 place-items-center rounded-full bg-tint/80 font-bold text-accent ring-2 ring-white"
      style={{ ...box, fontSize: Math.round(size * 0.44) }}
    >
      {face.kind === "letter" ? (
        face.letter
      ) : (
        <svg width={Math.round(size * 0.56)} height={Math.round(size * 0.56)} viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21a8 8 0 0 1 16 0" />
        </svg>
      )}
    </span>
  );
}
