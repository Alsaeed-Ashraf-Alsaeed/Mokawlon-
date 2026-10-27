// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { currentAccount } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { SettingsPanel } from "@/components/me/SettingsPanel";
import { DeleteAccountByBuild } from "@/components/me/DeleteAccountByBuild";
import { MeShell } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

/** Whether the visitor is signed in, by the build's sign-in: the API's (`currentAccount`, W-11a) or Firebase's. The
 *  page reads nothing else of them: its settings are the device's, and the deletion asks its own doors. */
async function signedIn(): Promise<boolean> {
  return signInFrom(process.env) === "api" ? (await currentAccount()) !== null : Boolean(await currentPhone());
}

export default async function SettingsPage() {
  if (!(await signedIn())) redirect("/login?next=%2Fme%2Fsettings");
  return (
    <MeShell title="الإعدادات">
      <div className="flex flex-col gap-5">
        <SettingsPanel />
        {/* The app has had account deletion since Guideline 5.1.1(v) asked for
            it; the site had none, so anyone who signed up in a browser and
            never installed the app had no way to exercise an erasure right the
            PDPL gives them. Last on the page, and behind a typed confirmation,
            because it is the one control here that cannot be undone. */}
        <DeleteAccountByBuild />
      </div>
    </MeShell>
  );
}
