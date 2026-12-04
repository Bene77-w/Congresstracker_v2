import { createRootRoute, createRoute, createRouter, notFound, redirect } from "@tanstack/react-router";
import type { JSX } from "react";
import { AppShell } from "./components/AppShell.tsx";
import { isFolder } from "./pages/inbox/folders.ts";
import { InboxPage } from "./pages/inbox/InboxPage.tsx";
import { EmptyPane, FilingPane, TradePane } from "./pages/inbox/panes.tsx";
import {
  CommitteesPage,
  MembersPage,
  NotFoundPage,
  ProblemsPage,
  SavedFiltersPage,
  TradesPage,
} from "./pages/placeholders.tsx";

const rootRoute = createRootRoute({ component: AppShell, notFoundComponent: NotFoundPage });

const page = (path: string, component: () => JSX.Element) =>
  createRoute({ getParentRoute: () => rootRoute, path, component });

// Posteingang: /posteingang/<ordner>[/<ptrId>[/trade/<tradeId>]], der Lesebereich ist die Kindroute.
const inboxRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/posteingang/$ordner",
  beforeLoad: ({ params }) => {
    if (!isFolder(params.ordner)) throw notFound();
  },
  component: InboxPage,
});

const routeTree = rootRoute.addChildren([
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    beforeLoad: () => {
      throw redirect({ to: "/posteingang/$ordner", params: { ordner: "neu" }, replace: true });
    },
  }),
  inboxRoute.addChildren([
    createRoute({ getParentRoute: () => inboxRoute, path: "/", component: EmptyPane }),
    createRoute({ getParentRoute: () => inboxRoute, path: "$ptrId", component: FilingPane }),
    createRoute({ getParentRoute: () => inboxRoute, path: "$ptrId/trade/$tradeId", component: TradePane }),
  ]),
  page("/meldungen", ProblemsPage),
  page("/trades", TradesPage),
  page("/filter", SavedFiltersPage),
  page("/abgeordnete", MembersPage),
  page("/ausschuesse", CommitteesPage),
]);

export const router = createRouter({ routeTree, defaultPreload: "intent" });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
