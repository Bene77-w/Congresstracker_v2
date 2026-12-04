import { Link } from "@tanstack/react-router";
import { EmptyState, Page } from "../components/Page.tsx";

// Leere Seiten des Projektgerüsts (#22). Die folgenden Tickets ersetzen sie durch echte Inhalte.

export function InboxNewPage() {
  return (
    <Page title="Neu">
      <EmptyState title="Noch keine PTR-Meldungen">
        Sobald der erste Abruf gelaufen ist, stehen hier die neuen PTR-Meldungen seit dem letzten Besuch.
      </EmptyState>
    </Page>
  );
}

export function InboxAllPage() {
  return (
    <Page title="Alle Meldungen">
      <EmptyState title="Noch keine PTR-Meldungen">
        Hier stehen nach dem ersten Abruf alle PTR-Meldungen, nach Meldetag gruppiert.
      </EmptyState>
    </Page>
  );
}

export function ProblemsPage() {
  return (
    <Page title="Meldungen">
      <EmptyState title="Keine Meldungen">
        Probleme bei Abruf, Neubau oder Profil-Update erscheinen hier gesammelt, ungelesen zuerst.
      </EmptyState>
    </Page>
  );
}

export function TradesPage() {
  return (
    <Page title="Trades">
      <EmptyState title="Noch keine Trades">
        Nach dem ersten Abruf stehen hier alle Trades seit 2025 mit Filtern und Gruppierung.
      </EmptyState>
    </Page>
  );
}

export function SavedFiltersPage() {
  return (
    <Page title="Gespeicherte Filter">
      <EmptyState title="Noch keine gespeicherten Filter">
        Filter der{" "}
        <Link to="/trades" className="text-accent underline underline-offset-3">
          Trade-Tabelle
        </Link>{" "}
        lassen sich unter einem Namen speichern und erscheinen dann hier.
      </EmptyState>
    </Page>
  );
}

export function MembersPage() {
  return (
    <Page title="Abgeordnete">
      <EmptyState title="Noch keine Profile">
        Nach dem ersten Profil-Update stehen hier alle Mitglieder ab dem 119. Kongress.
      </EmptyState>
    </Page>
  );
}

export function CommitteesPage() {
  return (
    <Page title="Ausschüsse">
      <EmptyState title="Noch keine Ausschüsse">
        Nach dem ersten Profil-Update stehen hier alle Ausschüsse nach Kammer mit Unterausschüssen.
      </EmptyState>
    </Page>
  );
}

export function NotFoundPage() {
  return (
    <Page title="Seite nicht gefunden">
      <EmptyState title="Diese Adresse gibt es nicht">
        Zurück zum{" "}
        <Link to="/posteingang/neu" className="text-accent underline underline-offset-3">
          Posteingang
        </Link>
        .
      </EmptyState>
    </Page>
  );
}
