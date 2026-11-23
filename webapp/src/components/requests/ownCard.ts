// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { createContext } from "react";

/** `true`: the visitor's own project. `false`: not known to be (another's, or no such board). `"waiting"`: the board has asked,
 *  and neither the answer nor the hold's end has come. */
export type OwnCardState = boolean | "waiting";

/**
 * Whether the board card being drawn is the visitor's OWN project. The board's doors (`BoardCardItem`) know it from the ONE
 * read of the visitor's own projects, and say it to what is drawn inside the card, so the card's bookmark is not drawn on
 * one's own project: you have «مشاريعي», and saving your own project has no use (the app's `viewerOwnsRequest`; the owner, 23
 * Nov 2026, pathwalk item 19: «nothing an owner cannot use on his own item»). The app's board card cannot say (its row names
 * no customer, a backend batch of its own); the site's can, with no read more. False everywhere that is not such a board: the
 * saved list and a profile's rows hold no such read, and keep the bookmark.
 *
 * `"waiting"` is the moment before the read has answered: the bookmark is not drawn yet, as the app's pages hold the heart
 * while the server has not said whose the item is (`OwnHold`, 3 s at most; the answer is the last word, and a read that fails is
 * «not his»). So an owner never sees the bookmark on his own card for the moment before it goes.
 */
export const OwnCardContext = createContext<OwnCardState>(false);
