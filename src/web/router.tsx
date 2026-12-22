import { createRootRoute, createRoute, createRouter, notFound, redirect } from "@tanstack/react-router";
import type { JSX } from "react";
import { isInboxFolder } from "../shared/api.ts";
import { parsePageQuery } from "../shared/paging.ts";
import { parseTradeListQuery } from "../shared/trade-filter.ts";
import { AppShell } from "./components/AppShell.tsx";
import { CommitteePage } from "./pages/committees/CommitteePage.tsx";
import { CommitteesPage } from "./pages/committees/CommitteesPage.tsx";
import { InboxPage } from "./pages/inbox/InboxPage.tsx";
import { EmptyInboxPane, FilingPane } from "./pages/inbox/panes.tsx";
import { MemberPage } from "./pages/members/MemberPage.tsx";
import { MembersPage } from "./pages/members/MembersPage.tsx";
import { NotFoundPage } from "./pages/placeholders.tsx";
import { EmptyProblemPane, ProblemPane, ProblemsPage } from "./pages/problems/ProblemsPage.tsx";
import { SecurityPage } from "./pages/security/SecurityPage.tsx";
import { TradePage } from "./pages/trade/TradePage.tsx";
import { SavedFiltersPage } from "./pages/trades/SavedFiltersPage.tsx";
import { TradesPage } from "./pages/trades/TradesPage.tsx";

const rootRoute = createRootRoute({ component: AppShell, notFoundComponent: NotFoundPage });

const page = (path: string, component: () => JSX.Element) =>
  createRoute({ getParentRoute: () => rootRoute, path, component });

// Posteingang: /posteingang/<ordner>[/<ptrId>][?seite=<n>], der Lesebereich ist die Kindroute.
const inboxRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/posteingang/$ordner",
  validateSearch: parsePageQuery,
  beforeLoad: ({ params }) => {
    if (!isInboxFolder(params.ordner)) throw notFound();
  },
  component: InboxPage,
});

// Meldungen: /meldungen[/<schlüssel>], aufgebaut wie der Posteingang.
const problemsRoute = page("/meldungen", ProblemsPage);

const routeTree = rootRoute.addChildren([
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    beforeLoad: () => {
      throw redirect({ to: "/posteingang/$ordner", params: { ordner: "neu" }, replace: true });
    },
  }),
  inboxRoute.addChildren([
    createRoute({ getParentRoute: () => inboxRoute, path: "/", component: EmptyInboxPane }),
    createRoute({ getParentRoute: () => inboxRoute, path: "$ptrId", component: FilingPane }),
  ]),
  problemsRoute.addChildren([
    createRoute({ getParentRoute: () => problemsRoute, path: "/", component: EmptyProblemPane }),
    createRoute({ getParentRoute: () => problemsRoute, path: "$schluessel", component: ProblemPane }),
  ]),
  // Filterzustand und Seite der Trade-Tabelle in den Suchparametern.
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/trades",
    validateSearch: parseTradeListQuery,
    component: TradesPage,
  }),
  page("/trades/$tradeId", TradePage),
  page("/wertpapiere/$symbol", SecurityPage),
  page("/filter", SavedFiltersPage),
  page("/abgeordnete", MembersPage),
  // Seite der Trade-Liste in den Suchparametern.
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/abgeordnete/$bioguide",
    validateSearch: parsePageQuery,
    component: MemberPage,
  }),
  page("/ausschuesse", CommitteesPage),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/ausschuesse/$code",
    validateSearch: parsePageQuery,
    component: CommitteePage,
  }),
]);

export const router = createRouter({ routeTree, defaultPreload: "intent" });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
