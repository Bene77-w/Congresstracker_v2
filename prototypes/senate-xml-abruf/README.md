# Senate committee XML fetch — Prototyp

Lädt alle 26 Senate-Ausschuss-XMLs von `senate.gov` trotz Akamai-403,
headless auf einem Linux-Server, mit 10 s Pause zwischen den Abrufen.

## Warum das funktioniert (Stand 2026-11-29)

Akamai blockt keine TLS-Fingerabdrücke, sondern eine *stimmige Browser-Signatur*:

| Client | Ergebnis |
|---|---|
| `curl` ohne Browser-UA | 403 |
| `curl` + nur Chrome-UA | 403 |
| `curl` + Chrome-UA, `Accept`, `Accept-Language`, `sec-ch-ua*` | **200** |
| `curl_cffi` (Chrome/Firefox/Safari-Profile) | **200** |
| Playwright-Chromium headless (auch mit normalem UA) | 403 |
| Playwright + installiertes Google Chrome, headless, normaler UA | **200** |
| echtes Chrome `--headless=new` ohne UA-Override | 403 (UA enthält `HeadlessChrome`) |

Konsequenz für den Code: echtes Google Chrome (nicht das Playwright-Chromium),
`channel="chrome"`, und der UA muss das `HeadlessChrome`-Token loswerden.

## Installation

```bash
python3 -I -m venv .venv
.venv/bin/python -I -m pip install -r requirements.txt
# echtes Chrome muss installiert sein:
google-chrome --version        # z. B. Google Chrome 158.x
```

Playwright verwendet das installierte Google Chrome. Fehlende Systembibliotheken
lassen sich mit `sudo .venv/bin/python -I -m playwright install-deps chrome` installieren.

## Lauf

```bash
# empfohlen: erst curl_cffi, bei Block automatisch headless Chrome
.venv/bin/python -I fetch_senate_committees.py --out raw

# nur HTTP (schnell, kleinste Abhängigkeit)
.venv/bin/python -I fetch_senate_committees.py --out raw --engine http

# nur Browser (headless)
.venv/bin/python -I fetch_senate_committees.py --out raw --engine browser

# Browser mit Fenster (auf dem Server nur mit Xvfb/DISPLAY sinnvoll)
xvfb-run -a .venv/bin/python -I fetch_senate_committees.py --out raw --engine browser --headful
```

Ein erfolgreicher Lauf (Exit 0) schreibt `raw/<CODE>.xml` und aktualisiert
`raw/_manifest.json` mit Zeitstempel, Bytes, SHA-256, Anzahl der
`committee_code`-Einträge und Transport. Discovery-Fehler (Exit 2) und
Dateifehler nach den Retries (Exit 1) stehen mit Zeitstempel und Abrufzahl in
`raw/_last_error.json`. Das Manifest bleibt auf dem letzten erfolgreichen Stand.
Ein Lauf mit Dateifehlern kann bereits einzelne XML-Dateien aktualisiert haben.
Der nächste erfolgreiche Lauf löscht die Fehlerdatei.

Die Committee-Liste kommt aus dem Dropdown auf
`https://www.senate.gov/committees/membership_assignments.htm` (aktuell 26 Codes).
`--codes SSAF,SSAP` überspringt die Discovery und den Manifestvergleich. Die
Discovery bricht ab, wenn sie nur eine echte Teilmenge der bisherigen Codes
liefert. `--allow-shrink` akzeptiert die kleinere Menge ausdrücklich, etwa bei
einem Kongresswechsel. Mindestens 10 Codes bleiben für die Discovery Pflicht.

## Betrieb

- **Abrufabstand.** `--delay` ist standardmäßig 10 Sekunden und muss endlich und
  mindestens 10 sein. Die Pause beginnt nach Abschluss des vorigen Seitenabrufs
  und gilt auch für den Browser-Warm-up und Retries. Weiterleitungen und
  Ressourcen innerhalb einer Seite folgen dem Ladeverhalten des jeweiligen Clients.
  Ein voller Lauf ohne Fehler braucht 27 Seitenabrufe (1 Discovery und 26 XML),
  im Browser-Modus 28 einschließlich Warm-up. Die Grenze von 10 Abrufen gilt
  nur für Netz-Testläufe. Die Laufzeit für einen vollen Lauf ist extrapoliert.
  [Messbelege](MEASUREMENTS.md)
- **Alle 14 Tage.** Die folgenden systemd-Units starten den Job 10 Minuten nach
  jedem Boot und danach im Abstand von 14 Tagen. Bei `OnBootSec` und
  `OnUnitActiveSec` gibt es keine Nachholläufe für die Zeit, in der der Rechner
  aus war. `Persistent=true` wirkt nur bei Kalendertimern.

  ```ini
  # /etc/systemd/system/senate-xml.service
  [Service]
  Type=oneshot
  WorkingDirectory=/opt/ct2-senate
  ExecStart=/opt/ct2-senate/.venv/bin/python -I fetch_senate_committees.py --out /var/lib/ct2-senate/raw
  ```

  ```ini
  # /etc/systemd/system/senate-xml.timer
  [Timer]
  OnBootSec=10min
  OnUnitActiveSec=14d

  [Install]
  WantedBy=timers.target
  ```

  ```bash
  sudo systemctl daemon-reload
  sudo systemctl enable --now senate-xml.timer
  ```

- **Wenn Akamai nachschärft:** zuerst `--engine browser` testen. Bleibt auch das
  headless blockiert, mit Xvfb headful fahren — dieser Weg hat die geringste
  Signatur-Differenz zu einem Desktop-Browser.
- **Proxys sind explizit deaktiviert.** HTTP ignoriert Proxy-Umgebungsvariablen
  mit `trust_env=False`, und Chrome startet mit `--no-proxy-server`.

## Lokale Tests

Im Prototyp-Verzeichnis ausführen. Die Tests ersetzen HTTP und Browser durch
Fakes und lesen die vorhandenen XML-Dateien aus `../run-full/`.

```bash
.venv/bin/python -I -m unittest discover -s . -v
```
