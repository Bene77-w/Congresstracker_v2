Gib je Ausschuss an:

- `code`: der Code aus dem Auftrag. Jeder Ausschuss kommt genau einmal vor.
- `zuordnungen`: je Industry
  - `industry`: Name genau wie in der Liste,
  - `begruendung`: ein deutscher Satz, der den direkten Wirkungsweg nennt,
  - `zitat`: eine zusammenhängende Stelle, Zeichen für Zeichen aus `text`, `titel`, `stand`, `wirkung`, `inhalt` oder `zitat` dieses Ausschusses oder seines Hauptausschusses kopiert. Nichts auslassen, nichts übersetzen.
- `grund`: bei keiner Industry ein Satz, warum keine passt. Bei mehr als zwei ein Satz, warum es so viele sind. Sonst `null`.
- `unsicher`: fast immer `null`. Nur wenn du bei einer Industry ebenso gut andersherum hättest entscheiden können, ein Satz: welche und warum. Erwogene und verworfene Industries gehören nicht hierher.
