// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { SIGNUP_COMPARISON, SIGNUP_GUIDE, SIGNUP_ROLES, SIGNUP_WALL_COPY as COPY, type AccountRole } from "@/lib/signupRoles";

/**
 * The sign-up wall's choice of account (SIGNUP-ROLES + SIGNUP-GUIDE, owner 6 Nov 2026, on the app's
 * `signup_wall_page.dart`): «أيّ حساب يناسبك؟» in three sentences, one card per account saying who it is for, what it
 * can and cannot do, and «الفرق بين الحسابين» side by side. The cards are radio inputs, so the choice is a keyboard's
 * and a screen reader's as much as a tap's. Copy is `@/lib/signupRoles`', held to the Dart by its test.
 */
export function AccountChoiceCards({ role, onChange }: { role: AccountRole; onChange: (r: AccountRole) => void }) {
  return (
    <div className="mt-4 space-y-3">
      <fieldset className="space-y-3">
        <legend className="mb-2 font-semibold">{COPY.pick}</legend>
      <div className="rounded-xl bg-accent/10 p-3">
        <p className="text-sm font-bold">{COPY.which}</p>
        <ul className="mt-1 space-y-1 text-sm leading-relaxed">
          {SIGNUP_GUIDE.map((line) => (
            <li key={line}>• {line}</li>
          ))}
        </ul>
      </div>
        {SIGNUP_ROLES.map((r) => {
          const on = role === r.value;
          return (
            <label
              key={r.value}
              data-role={r.value}
              className={`block cursor-pointer rounded-xl border p-3.5 transition-colors duration-fast ${on ? "border-2 border-accent bg-accent/5" : "border-line bg-surface hover:border-accent/50"}`}
            >
              <span className="flex items-center gap-2">
                <input
                  type="radio"
                  name="signup-role"
                  value={r.value}
                  checked={on}
                  onChange={() => onChange(r.value)}
                  className="size-4 accent-accent"
                />
                <span className="font-bold">{r.title}</span>
              </span>
              <span className="mt-1.5 block text-sm leading-relaxed text-ink-muted">{r.forWhom}</span>
              <span className="mt-2 block text-sm font-bold">{COPY.can}</span>
              <ul className="mt-1 space-y-1 text-sm">
                {r.abilities.map((line) => (
                  <li key={line} className="flex gap-1.5">
                    <span aria-hidden="true" className="text-accent">✓</span>
                    {line}
                  </li>
                ))}
              </ul>
              <span className="mt-2 block text-sm font-bold">{COPY.cannot}</span>
              <ul className="mt-1 space-y-1 text-sm text-ink-muted">
                {r.notFor.map((line) => (
                  <li key={line} className="flex gap-1.5">
                    <span aria-hidden="true">−</span>
                    {line}
                  </li>
                ))}
              </ul>
            </label>
          );
        })}
      </fieldset>
      <div>
        <p className="font-bold">{COPY.comparison}</p>
        <table className="mt-2 w-full table-fixed border-collapse overflow-hidden rounded-lg border border-line text-xs">
          {/* The app's column widths (`FlexColumnWidth` 3 : 1.4 : 1.2): at a phone's width the account's name stays whole. */}
          <colgroup>
            <col style={{ width: "54%" }} />
            <col style={{ width: "25%" }} />
            <col style={{ width: "21%" }} />
          </colgroup>
          <thead className="bg-accent/5">
            <tr>
              <th scope="col" className="border border-line p-2 text-start">{COPY.feature}</th>
              {SIGNUP_ROLES.map((r) => (
                <th key={r.value} scope="col" className="border border-line p-1.5">{r.title}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SIGNUP_COMPARISON.map((row) => (
              <tr key={row.label}>
                <th scope="row" className="border border-line p-2 text-start font-normal leading-relaxed">{row.label}</th>
                {SIGNUP_ROLES.map((r) => {
                  const yes = row[r.value];
                  return (
                    <td key={r.value} className={`border border-line p-2 text-center ${yes ? "text-accent" : "text-ink-faint"}`}>
                      <span aria-hidden="true">{yes ? "✓" : "✕"}</span>
                      <span className="sr-only">{yes ? COPY.yes : COPY.no}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
