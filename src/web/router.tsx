import { createRootRoute, createRoute, createRouter, redirect } from "@tanstack/react-router";
import { AppShell } from "./components/AppShell.tsx";
import {
  CommitteesPage,
  InboxAllPage,
  InboxNewPage,
  MembersPage,
  NotFoundPage,
  ProblemsPage,
  SavedFiltersPage,
  TradesPage,
} from "./pages/placeholders.tsx";

const rootRoute = createRootRoute({ component: AppShell, notFoundComponent: NotFoundPage });

const page = (path: string, component: () => React.JSX.Element) =>
  createRoute({ getParentRoute: () => rootRoute, path, component });

const routeTree = rootRoute.addChildren([
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    beforeLoad: () => {
      throw redirect({ to: "/posteingang/neu", replace: true });
    },
  }),
  page("/posteingang/neu", InboxNewPage),
  page("/posteingang/alle", InboxAllPage),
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
