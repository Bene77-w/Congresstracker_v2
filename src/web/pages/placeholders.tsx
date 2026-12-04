import { Link } from "@tanstack/react-router";
import { EmptyState, Page } from "../components/Page.tsx";

export function NotFoundPage() {
  return (
    <Page title="Seite nicht gefunden">
      <EmptyState title="Diese Adresse gibt es nicht">
        Zurück zum{" "}
        <Link
          to="/posteingang/$ordner"
          params={{ ordner: "neu" }}
          className="text-accent underline underline-offset-3"
        >
          Posteingang
        </Link>
        .
      </EmptyState>
    </Page>
  );
}
