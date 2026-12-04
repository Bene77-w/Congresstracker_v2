import { Link, useParams } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { MemberDetail, Trade } from "../../../shared/api.ts";
import { latestTerm, memberName } from "../../../shared/legislators.ts";
import { ErrorState, Loading, Page } from "../../components/Page.tsx";
import { useMember } from "../../lib/api.ts";
import { formatDay, memberLinks, seatLabel, termChamber, tradeDirection } from "../../lib/format.ts";
import { TradeChip } from "../inbox/InboxPage.tsx";

/** Profil als Steckbrief: Stammdaten, Kennzahlen, Amtszeiten, Führungsrollen, Links und Trades. */
export function MemberPage() {
  const { bioguide } = useParams({ from: "/abgeordnete/$bioguide" });
  const member = useMember(bioguide);
  if (member.isPending)
    return (
      <Page title="Profil">
        <Loading label="Profil wird geladen" />
      </Page>
    );
  if (member.isError)
    return (
      <Page title="Profil">
        <ErrorState error={member.error} />
      </Page>
    );
  return <Profile member={member.data} />;
}

const card = "rounded-lg border border-line bg-surface shadow-card";
const cell = "px-3.5 py-2.5";

function Profile({ member }: { member: MemberDetail }) {
  const { profile, bioguide, trades } = member;
  const name = memberName(profile);
  const term = latestTerm(profile);
  const links = memberLinks(bioguide, name);
  const ptrs = new Set(trades.map((t) => t.ptrId)).size;
  const directions = trades.map((t) => tradeDirection(t.type));

  return (
    <Page title={name}>
      <p className="-mt-2 mb-6 text-ink-muted">
        {term.party ?? "Partei unbekannt"} · {termChamber(term)} · {seatLabel(term)} ·{" "}
        {member.serving ? "im Amt" : "ausgeschieden"}
      </p>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <section aria-labelledby="steckbrief" className={`${card} px-5 py-4`}>
          <h2 id="steckbrief" className="font-semibold text-lg">
            Steckbrief
          </h2>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
            <Fact label="BioGuide-ID">
              <span className="font-mono">{bioguide}</span>
            </Fact>
            {profile.bioguide_previous && (
              <Fact label="Frühere IDs">
                <span className="font-mono">{profile.bioguide_previous.join(", ")}</span>
              </Fact>
            )}
            <Fact label="Trades">{trades.length}</Fact>
            <Fact label="PTR-Meldungen">{ptrs}</Fact>
            <Fact label="Käufe / Verkäufe">
              {directions.filter((d) => d === "buy").length} / {directions.filter((d) => d === "sell").length}
            </Fact>
            <Fact label="Letzte Meldung">{formatDay(trades[0]?.disclosureDate ?? null)}</Fact>
          </dl>
          <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1">
            <ExternalLink href={links.bioguide}>Bioguide</ExternalLink>
            <ExternalLink href={links.congressGov}>congress.gov</ExternalLink>
          </ul>
        </section>

        <div className="grid min-w-0 gap-6">
          <section aria-labelledby="amtszeiten" className={`${card} overflow-x-auto`}>
            <table className="w-full border-collapse">
              <caption id="amtszeiten" className="px-3.5 pt-3 pb-2 text-left font-semibold text-lg">
                Amtszeiten ab dem 119. Kongress
              </caption>
              <thead>
                <tr className="border-line border-y bg-surface-muted text-left text-ink-subtle text-sm">
                  {["Kammer", "Wahlkreis", "Partei", "Beginn", "Ende"].map((label) => (
                    <th key={label} scope="col" className={`${cell} font-semibold`}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {profile.terms.map((t) => (
                  <tr key={t.start} className="border-line-subtle border-b last:border-b-0">
                    <td className={cell}>{termChamber(t)}</td>
                    <td className={cell}>{seatLabel(t)}</td>
                    <td className={cell}>
                      {t.party_affiliations?.map((a) => `${a.party} ab ${formatDay(a.start)}`).join(", ") ??
                        t.party ??
                        "–"}
                    </td>
                    <td className={`${cell} whitespace-nowrap`}>{formatDay(t.start)}</td>
                    <td className={`${cell} whitespace-nowrap`}>{formatDay(t.end)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section aria-labelledby="fuehrungsrollen" className={`${card} px-5 py-4`}>
            <h2 id="fuehrungsrollen" className="font-semibold text-lg">
              Führungsrollen
            </h2>
            {profile.leadership_roles?.length ? (
              <ul className="mt-2 grid gap-1">
                {profile.leadership_roles.map((role) => (
                  <li key={`${role.title}-${role.start}`}>
                    {role.title} · {formatDay(role.start)} bis {role.end ? formatDay(role.end) : "heute"}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-ink-muted">Keine Führungsrolle seit dem 119. Kongress.</p>
            )}
          </section>
        </div>
      </div>

      <MemberTrades trades={trades} />
    </Page>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-ink-muted">{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <li>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-accent underline underline-offset-3"
      >
        {children}
        <span aria-hidden="true"> ↗</span>
        <span className="sr-only"> (öffnet in neuem Tab)</span>
      </a>
    </li>
  );
}

function MemberTrades({ trades }: { trades: Trade[] }) {
  return (
    <section aria-labelledby="trades" className={`${card} mt-6 overflow-x-auto`}>
      <table className="w-full border-collapse">
        <caption id="trades" className="px-3.5 pt-3 pb-2 text-left font-semibold text-lg">
          Trades
        </caption>
        {trades.length > 0 && (
          <thead>
            <tr className="border-line border-y bg-surface-muted text-left text-ink-subtle text-sm">
              {["Meldedatum", "Wertpapier", "Typ", "Handelsdatum", "Betrag"].map((label) => (
                <th key={label} scope="col" className={`${cell} font-semibold`}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {trades.length === 0 && (
            <tr>
              <td className={`${cell} text-ink-muted`}>Keine Trades seit 2025.</td>
            </tr>
          )}
          {trades.map((trade) => (
            <tr key={trade.tradeId} className="border-line-subtle border-b last:border-b-0">
              <td className={`${cell} whitespace-nowrap`}>{formatDay(trade.disclosureDate)}</td>
              <td className={cell}>
                <Link
                  to="/posteingang/$ordner/$ptrId/trade/$tradeId"
                  params={{ ordner: "alle", ptrId: trade.ptrId, tradeId: trade.tradeId }}
                  className="font-semibold text-accent underline underline-offset-3"
                >
                  {trade.symbol || "ohne Symbol"}
                </Link>
                <span className="block text-ink-muted text-sm">{trade.assetDescription}</span>
              </td>
              <td className={cell}>
                <TradeChip type={trade.type} label={trade.type ?? "–"} />
              </td>
              <td className={`${cell} whitespace-nowrap`}>{formatDay(trade.transactionDate)}</td>
              <td className={`${cell} whitespace-nowrap`}>{trade.amount ?? "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
