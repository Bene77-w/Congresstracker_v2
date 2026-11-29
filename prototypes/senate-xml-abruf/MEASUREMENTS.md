# Messbelege für den Senate-XML-Fetcher

Aufgezeichnete Messungen vom 29. November 2026. Die Messungen stammen aus der
Zeit vor der Änderung der Abrufpause.

## Messmatrix für SSAF

Bei HTTP-Clients sind die Bytes die Länge des Response-Bodys. Bei den Browser-Probes
sind es die aufgezeichneten Bytes des sichtbaren Textes (`text_bytes`).

| Probe | HTTP | Bytes | Auszug | Beleg |
|---|---:|---:|---|---|
| curl ohne Browser-UA | 403 | 487 | `<TITLE>Access Denied</TITLE>` | [Baseline](../baseline.txt) |
| curl nur mit Chrome-UA | 403 | 487 | `<TITLE>Access Denied</TITLE>` | [Body](../ua_only.bin) |
| curl mit Chrome-UA und weiteren Browser-Headern | 200 | 12.778 | `<?xml …?><committee_membership>` | [Body](../curl_headers.bin) |
| curl_cffi Chrome 152, 145, 136, Firefox 155, Safari 270 und 184 | jeweils 200 | jeweils 12.778 | `<?xml …?><committee_membership>` | [HTTP-Probes](../probe_cffi.jsonl) |
| v1-identischer curl_cffi-Aufruf | 200 | 12.778 | `<?xml …?><committee_membership>` | Status aus dem Prüfauftrag und [Body](../v1method.bin) |
| Playwright Chromium headless, direkt | 403 | 269 | `Access Denied` | [Playwright-Probes](../probe_pw.jsonl) |
| Playwright Chromium headless, nach Homepage-Abruf | 403 | 267 | `Access Denied` | [Playwright-Probes](../probe_pw.jsonl) |
| Playwright Chromium headless, normaler Chrome-UA | 403 | 269 | `Access Denied` | [Playwright-Probes](../probe_pw.jsonl) |
| Playwright Chromium Full headless | 403 | 267 | `Access Denied` | [Playwright-Probes](../probe_pw.jsonl) |
| Playwright Chromium Full headful | 200 | 13.685 | `This XML file does not appear to have any style information…` | [Playwright-Probes](../probe_pw.jsonl) |
| Google Chrome per CDP, headless mit Standard-UA | 403 | 267 | `Access Denied` | [CDP-Probes](../probe_cdp.jsonl) |
| Google Chrome per CDP, headless mit normalem Chrome-UA | 200 | 13.685 | `This XML file does not appear to have any style information…` | [CDP-Probes](../probe_cdp.jsonl) |
| Google Chrome per CDP, headful nach Homepage-Abruf | 200 | 13.685 | `This XML file does not appear to have any style information…` | [CDP-Probes](../probe_cdp.jsonl) |

## Gemessene Läufe

| Lauf | Dateien | Dauer | Beleg |
|---|---:|---:|---|
| HTTP, Block 1 | 9 | 80,2 s | Überlieferte Laufzeit aus dem Prüfauftrag |
| HTTP, Block 2 | 9 | 80,4 s | Überlieferte Laufzeit aus dem Prüfauftrag |
| HTTP, Block 3 | 8 | 70,1 s | [Manifest des letzten Blocks](../run-full/_manifest.json) |
| Browser-Stichprobe, SSAP, SSHR, SSJU und SSCM | 4 | 30,3 s | [Manifest](../run-browser2/_manifest.json) |
| Google Chrome headless ohne `DISPLAY`, SSEG | 1 | 2,3 s | [Manifest](../run-nodisplay/_manifest.json) |
| Google Chrome headful unter Xvfb, SSAF | 1 | 6,5 s | [Manifest](../run-xvfb/_manifest.json) |

Die 26 XML-Dateien aus den drei HTTP-Blöcken umfassen zusammen **202.663 Bytes**.
Die lokale Nachvalidierung dokumentiert alle Dateien mit Größe und SHA-256.
[Nachvalidierung](../run-full/_local_validation.json)

## Extrapolation für einen vollständigen Lauf

Bei 26 XML-Dateien und Discovery ergeben sich im HTTP-Modus 27 Abrufe mit
26 Pausen, im Browser-Modus mit Warm-up 28 Abrufe mit 27 Pausen. Beim
Standardabstand entsprechen die Pausen allein 260 bzw. 270 Sekunden. Dazu
kommen Abrufdauer, Verarbeitungszeit und gegebenenfalls Retries.
