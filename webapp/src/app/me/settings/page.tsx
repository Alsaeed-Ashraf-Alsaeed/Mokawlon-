// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { SettingsPanel } from "@/components/me/SettingsPanel";
import { MeShell } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fsettings");
  return (
    <MeShell title="الإعدادات">
      <SettingsPanel />
    </MeShell>
  );
}
