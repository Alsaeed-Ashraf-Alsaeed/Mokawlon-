// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { createContext } from "react";

/**
 * Whether the board card being drawn is the visitor's OWN project. The board's doors (`BoardCardItem`) know it from the ONE
 * read of the visitor's own projects, and say it to what is drawn inside the card, so the card's bookmark is not drawn on
 * one's own project: you have «مشاريعي», and saving your own project has no use (the app's `viewerOwnsRequest`; the owner, 23
 * Nov 2026, pathwalk item 19: «nothing an owner cannot use on his own item»). The app's board card cannot say (its row names
 * no customer, a backend batch of its own); the site's can, with no read more. False everywhere that is not such a board: the
 * saved list and a profile's rows hold no such read, and keep the bookmark.
 */
export const OwnCardContext = createContext(false);
