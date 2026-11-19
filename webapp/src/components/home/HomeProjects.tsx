// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { Suspense } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { Section } from "@/components/layout/Section";
import { EmptyState } from "@/components/layout/EmptyState";
import { RequestCard } from "@/components/RequestCard";
import {
  HOME_PROJECTS, HOME_PROJECTS_BOARD, HOME_PROJECTS_LIMIT, HOME_PROJECTS_POST,
} from "@/lib/models/homeProjects";
import { ProjectsRail } from "./ProjectsRail";
import { SeesProjectsBoard } from "./SeesProjectsBoard";

/**
 * «المشاريع المعروضة» on the home: the app's projects carousel (home_feed.dart, `if (_seesBoard)`), its rules in
 * `@/lib/models/homeProjects`. The board's first page, in the board's own card in the app's carousel form
 * (`RequestCard compact`), drawn for a guest and a contractor and never for a customer (`SeesProjectsBoard`).
 *
 * Read cost: ONE core call per render, D1 `listRequests` with the app's limit (15), the board's own query
 * (`listRequestCards`), behind the home's hour-long `revalidate` like its other strips; the card's trade and place
 * names come from the catalogues the home already holds. A signed-in visitor's browser asks its own account (GET /me)
 * once per view and per return to the tab; a guest's asks nothing.
 */
export function HomeProjects() {
  return (
    <Suspense fallback={null}>
      <ProjectsSection />
    </Suspense>
  );
}

/**
 * The section: its one read, then the strip. Its data module is loaded when it renders, not when the home is imported,
 * so a test that imports the page (homeLook, homeSnapRows) loads no database reader; inside the boundary above, such a
 * render draws the page without the strip. The page is static (its `revalidate`), so a visitor never sees the boundary.
 */
export async function ProjectsSection() {
  const { listRequestCards } = await import("@/lib/data/requestCards");
  const { cards } = await listRequestCards({ limit: HOME_PROJECTS_LIMIT });

  return (
    <SeesProjectsBoard>
      <Section
        id="projects"
        title={
          <span className="inline-flex items-center gap-3">
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-tint/55 text-accent">
              {/* The app's `Icons.work_outline` on its tinted square. */}
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3.5" y="7" width="17" height="12.5" rx="2" />
                <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" />
              </svg>
            </span>
            {HOME_PROJECTS.title}
          </span>
        }
        subtitle={HOME_PROJECTS.subtitle}
        href={HOME_PROJECTS_BOARD}
        hrefLabel={HOME_PROJECTS.seeAll}
      >
        {cards.length > 0 ? (
          <ProjectsRail label={HOME_PROJECTS.title}>
            {cards.map((c, i) => (
              <RequestCard key={c.href} request={c} index={i} compact />
            ))}
          </ProjectsRail>
        ) : (
          <EmptyState
            icon={
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                {/* The app's `Icons.home_repair_service_outlined`: a toolbox. */}
                <path d="M3.5 10h17v9.5h-17z" />
                <path d="M8.5 10V7.5A1.5 1.5 0 0 1 10 6h4a1.5 1.5 0 0 1 1.5 1.5V10M3.5 14h17M9.5 13v2.5M14.5 13v2.5" />
              </svg>
            }
            title={HOME_PROJECTS.empty}
            action={
              // A guest's alone: a contractor's strip drops it (the app's `_isContractor ? null : onRequestService`).
              <span className="group-data-[board-viewer=contractor]/board:hidden">
                <Link href={HOME_PROJECTS_POST} className="btn btn-primary">
                  {HOME_PROJECTS.post}
                </Link>
              </span>
            }
          />
        )}
      </Section>
    </SeesProjectsBoard>
  );
}
