# FarmTik – Tests und Known-Issues-Workflow

Dieses Dokument beschreibt die Qualitätsbasis des Worktrees `feature/testing`. Die Suite ist bewusst klein und contract-zentriert: Sie läuft bereits, während die Module `core`, `world`, `gameplay` und `ui` noch entstehen, und lässt sich ohne Umbau erweitern.

## Voraussetzungen

- Node.js und npm (Projektbaseline: Vite 6, TypeScript 5.8, Vitest 3).
- Im Worktree `npm install --no-audit --no-fund` ausführen. `node_modules` wird nicht eingecheckt.
- Getestet wird immer im jeweiligen Worktree, nie im Integrationsordner des Boss.

## Befehle

| Zweck | Befehl | Erwartung |
| --- | --- | --- |
| Alle Tests einmalig ausführen | `npm test` | `vitest run`, alle Tests grün, keine `.todo`-Fehler |
| Typprüfung | `npx tsc --noEmit` | Exit 0, keine Diagnosen |
| Build + Artefaktprüfung | `node tests/validate-build.mjs` | Ausgabe `OK: Build-Validierung erfolgreich`, Exit 0 |
| Nur Build | `npm run build` | `tsc --noEmit && vite build`, Ausgabe in `dist/` |

Bei einem Fehler bricht `tests/validate-build.mjs` mit `FEHLER: …` und Exit-Code 1 ab. Die Meldung nennt die fehlgeschlagene Stufe: Buildstart, Build-Exit-Code, `dist/`, `index.html`, JS-Artefakte oder Asset-Referenz.

## Aufbau von `tests/`

```text
tests/
  helpers/contracts.ts              Laufzeit-Guards + Fixtures zu src/types/index.ts
  contracts/public-contracts.test.ts Smoke-Suite auf die öffentlichen Verträge
  validate-build.mjs               Build- und Artefaktvalidierung (Exit 0 / 1)
```

Konventionen:

- Neue Tests heißen `*.test.ts` und liegen unter `tests/<modul>/`. Vitest findet sie über `test.include` in `vite.config.ts`; diese Datei wird nicht verändert.
- Getestet wird gegen öffentliche Verträge und beobachtbares Verhalten, nicht gegen interne Implementierungsdetails anderer Module.
- Fixtures kommen aus `tests/helpers/`. Wer einen Guard ergänzt, importiert den zugehörigen Typ aus `src/types`, damit die Suite beim Kompilieren an den Vertrag gebunden bleibt.
- Keine echten Netzwerk-, TikTok- oder Electron-Aufrufe in Tests. Externe Effekte werden über Fixtures und reine Daten nachgestellt.
- `vitest` läuft im Environment `node` (siehe `vite.config.ts`). UI-Tests mit DOM brauchen eine andere Environment und damit eine Abstimmung mit dem Boss, weil `vite.config.ts` und `package.json` nicht in diesem Worktree verändert werden.

## Was die Smoke-Suite abdeckt

- **FieldStage** – genau die sechs Stadien `idle`, `cultivated`, `seeded`, `growing`, `ready`, `harvested`; unbekannte Werte werden abgewiesen.
- **MachineStatus** – genau `idle`, `routing`, `working`, `blocked`, `refueling`, `offline`.
- **GameSnapshot** – vollständige, versionierte Struktur (`version: 1`), JSON-Rundlauf ohne Datenverlust, Ablehnung falscher Version, fehlender Felder/Maschinen und ungültiger Enum-Werte.
- **GameCommand** – alle drei Varianten (`machine.assign`, `viewer.effect`, `game.pause`) inklusive ihrer Job-/Effekt-Literale; Ablehnung unbekannter Typen und falscher Feldtypen.

Zusätzlich sichern Kompilierzeit-Assertions, dass die Wertelisten der Guards exakt den Union-Typen in `src/types/index.ts` entsprechen. Ändert jemand den Vertrag, ohne die Guards anzupassen, schlägt `npx tsc --noEmit` fehl.

Für künftige Module sind `it.todo`-Platzhalter für Welt-, Gameplay-, Netz- und UI-Tests enthalten. Sie schlagen nicht fehl und zeigen im Testergebnis als ausstehend auf.

## M1-Expansionsprüfungen

`tests/expansion/expansion.test.ts` deckt die sechs M1-Abnahmepunkte ab: Ziel erreicht → genau ein Feld, Feld bearbeitbar, Meilenstein → Bunkersilo, Silo-Kapazität, Persistenz ohne Duplikate und keine doppelte Auszahlung bei wiederholten Events. Dazu kommt ein Test für kollisionsfreie Platzierung in der Plan-Größe nahe dem Anker.

Da die echte Expansion/GoalManager-Implementierung noch fehlt, nutzen die Tests den Referenz-Harness `tests/expansion/harness.ts` und die Guards in `tests/helpers/expansion-contracts.ts`. Alle Objekte werden gegen die öffentlichen Typen in `src/types/index.ts` geprüft. Der Harness ist bewusst austauschbar: Wenn das echte Modul geliefert ist, wird nur `createExpansionHarness` umgestellt, nicht die Tests. `Simulation.addField` existiert heute noch nicht – dafür steht das Test-Double `createWorkableSimulation`. Zusätzlich beweist ein Test mit der realen `createSimulation`, dass ein expansions Feld tatsächlich bearbeitet wird.

## Erweiterung um Welten-, Gameplay- und UI-Tests

1. Neue Datei anlegen, z. B. `tests/gameplay/jobs.test.ts` oder `tests/world/scene.test.ts`.
2. Öffentliche Typen aus `src/types` importieren; bei Bedarf einen Guard in `tests/helpers/contracts.ts` ergänzen.
3. Für deterministische Simulationen feste Zeitstempel und seeds verwenden – `simulatedAtMs` ist Teil des Vertrags.
4. Für UI-Tests zuerst mit dem Boss klären, wie die DOM-Environment bereitgestellt wird; die Konfiguration liegt außerhalb dieses Arbeitsstrangs.
5. Neue Tests müssen unter `npm test` laufen, ohne dass `package.json`, `tsconfig.json` oder `vite.config.ts` geändert werden.

## Known-Issues-Workflow

Kanone ist die bestehende Datei `KNOWN_ISSUES.md` im Repository-Root. Sie liegt außerhalb der Ownership dieses Arbeitsstrangs und wird hier nicht bearbeitet; Änderungen laufen über den Boss.

1. **Erkennen** – Ein Test, die Typprüfung oder die Build-Validierung schlägt fehl, oder ein Modul liefert noch keine vertragstreuen Daten.
2. **Einordnen** – Handelt es sich um ein Problem in `core`, `world`, `gameplay`, `net` oder `ui`? Dann gehört es nicht in diesen Arbeitsstrang und wird nicht als behoben markiert.
3. **Melden** – Dem Boss mit Modul, Symptom, reproduzierendem Befehl und der exakten Fehlermeldung melden. Die Meldung enthält den Stand (Commit) und, falls bekannt, den betroffenen Vertrag.
4. **Erfassen** – Der Boss ergänzt `KNOWN_ISSUES.md` unter **Active** mit Kurzname, Modul, Auswirkung und Verweis auf die Meldung. Format: `- **Kurznam** (Modul) – Auswirkung. Repro: <Befehl>. Ref: <Thread/PR>.`
5. **Verlinken** – Die Release-Checkliste verweist auf den aktuellen Stand der Known Issues; ein Release mit offenen **Active**-Einträgen braucht eine ausdrückliche Freigabe.
6. **Auflösen** – Erst wenn der verantwortliche Module-Owner den Fix geliefert und die Suite grün ist, wandert der Eintrag unter **Resolved** (mit Fix-Commit). Der Qualitätsstrang bestätigt nur durch erneutes Ausführen von `npm test`, `npx tsc --noEmit` und `node tests/validate-build.mjs`.

Regel: Ein Fehler eines anderen Moduls wird gemeldet, nicht stillschweigend umgangen, abgeschwächt oder in der Suite als erwartet markiert. `it.todo` ist ausschließlich für bewusst noch nicht geschriebene Tests reserviert.

## Aktueller Stand (Basis `c674547`)

`npm test` (70 bestanden, 4 todo), `npx tsc --noEmit` und `node tests/validate-build.mjs` laufen fehlerfrei; das Validierungsskript meldet `OK: Build-Validierung erfolgreich` mit Exit 0. Der frühere Build-Fehler durch das fehlende `src/main.ts` ist behoben.

Für M1 fehlt weiterhin die echte Expansion-/GoalManager-Implementierung in `src/`; die Abnahme läuft über den austauschbaren Vertrags-Harness (siehe Abschnitt M1-Expansionsprüfungen). `Simulation.addField` ist ebenfalls noch nicht Teil der öffentlichen `Simulation`-Schnittstelle. Beides ist dem Boss gemeldet und wird hier nicht als implementiert markiert.
