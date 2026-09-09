// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { SettingsPanel } from "@/components/me/SettingsPanel";
import { DeleteAccount } from "@/components/me/DeleteAccount";
import { MeShell } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fsettings");
  return (
    <MeShell title="الإعدادات">
      <div className="flex flex-col gap-5">
        <SettingsPanel />
        {/* The app has had account deletion since Guideline 5.1.1(v) asked for
            it; the site had none, so anyone who signed up in a browser and
            never installed the app had no way to exercise an erasure right the
            PDPL gives them. Last on the page, and behind a typed confirmation,
            because it is the one control here that cannot be undone. */}
        <DeleteAccount />
      </div>
    </MeShell>
  );
}
