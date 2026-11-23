// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A day is not more typing (the app's 1e18f6ba2, the offer walk's F2: `FocusManager.instance.primaryFocus?.unfocus()` before a
 * day's picker opens): the field typed in last — a title, details or an amount — lets its focus go before a day's month opens, so
 * a phone's browser does not hold its keyboard over the sheet while the month is drawn. Anything else holding the focus (a day's
 * button, a day in the month) keeps it. Shared by the two sheets that pick days beside fields: the milestone sheet and the offer
 * sheet.
 */
export function letGoOfTyping(active: Element | null): void {
  const typing = active as (Element & { blur?: () => void }) | null;
  if (typing && typeof typing.blur === "function" && typing.matches("input, textarea")) typing.blur();
}
