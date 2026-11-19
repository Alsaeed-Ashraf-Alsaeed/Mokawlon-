// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { Container } from "@/components/layout/Container";
import { PROFILE_WORDS } from "@/lib/models/publicProfile";
import { RatingsMotion } from "@/components/ratings/RatingsMotion";

/** A person through a door that names nobody (a miss of any kind, a deleted or suspended person included: the server's one 404), in
 *  the app's words: «هذا الملف غير متاح» (kPublicProfileGone). Also under the person's ratings page. */
export default function PersonNotFound() {
  return (
    <main className="relative isolate flex min-h-[60dvh] items-center overflow-hidden bg-ground">
      <RatingsMotion />
      <div aria-hidden="true" className="aurora opacity-60" />
      <div aria-hidden="true" className="grid-lines absolute inset-0 -z-10 opacity-50" />
      <Container className="relative py-20 text-center">
        <span aria-hidden="true" className="mk-avatar-in mx-auto flex size-20 items-center justify-center rounded-full bg-white/80 text-accent shadow-soft backdrop-blur">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
            <path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM4 20.5c0-3 3.6-5.3 8-5.3s8 2.3 8 5.3" />
            <path d="M3 3l18 18" />
          </svg>
        </span>
        <h1 className="mt-6 text-balance text-h2 font-extrabold">{PROFILE_WORDS.gone}</h1>
        <div className="mt-8 flex justify-center">
          <Link href="/" className="btn btn-primary">الصفحة الرئيسية</Link>
        </div>
      </Container>
    </main>
  );
}
