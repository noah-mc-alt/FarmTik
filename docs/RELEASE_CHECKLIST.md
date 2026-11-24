# FarmTik – Release Checkliste

Gültig für den Stand von `feature/testing` (Basis `f500d9f`). Vor jeder Freigabe von unten nach oben abarbeiten. Jeder Schritt hat einen Befehl oder ein klares Kriterium; ein fehlgeschlagener Schritt stoppt die Freigabe.

## 1. Stand und Sauberkeit

- [ ] Branch ist aktuell: `git fetch && git rebase origin/develop` (oder vom Boss bestätigt).
- [ ] `git status --short` – keine unerwarteten uncommitted Änderungen, keine generierten Artefakte eingecheckt.
- [ ] Keine fremden Dateien aus dem Integrationsordner des Boss in diesem Worktree.

## 2. Automatische Prüfungen

| Nr. | Befehl | Erfolgskriterium |
| --- | --- | --- |
| 2.1 | `npm install --no-audit --no-fund` | Exit 0, Abhängigkeiten vollständig |
| 2.2 | `npm test` | Alle Tests grün, keine gefailten `it.todo` |
| 2.3 | `npx tsc --noEmit` | Exit 0, keine Diagnosen |
| 2.4 | `node tests/validate-build.mjs` | Meldung `OK: Build-Validierung erfolgreich`, Exit 0 |
| 2.5 | `npm run build` | `dist/index.html` und mindestens ein JS-Artefakt vorhanden und von HTML referenziert |

Das Validierungsskript bricht mit `FEHLER: …` und Exit-Code 1 ab, wenn einer der Punkte 2.4/2.5 nicht gilt. Die Ausgabe nennt die fehlgeschlagene Stufe. Details zu den Tests: `docs/TESTING.md`.

## 3. Verträge und Ownership

- [ ] `src/types/index.ts` unverändert, außer der Boss hat eine Vertragsänderung freigegeben.
- [ ] Änderungen an `package.json`, `tsconfig.json`, `vite.config.ts` oder `index.html` sind in diesem Worktree nicht erfolgt.
- [ ] Event-Namen und Payloads folgen der Tabelle in `ARCHITECTURE.md` (`field.stageChanged`, `machine.statusChanged`, `viewer.eventReceived`, `game.snapshotChanged`, `world.ready`).
- [ ] Netzentwicklung: TikTok-Brücke bleibt getrennt, solange sie nicht konfiguriert ist. Die UI muss „getrennt"/„degradiert" wahrheitsgemäß anzeigen – keine vorgetäuschte Verbindung.

## 4. Known Issues

- [ ] `KNOWN_ISSUES.md` (Repository-Root) gelesen; alle Einträge unter **Active** geprüft.
- [ ] Jeder Active-Eintrag hat Modul, Auswirkung, Reproduktionsbefehl und Verweis.
- [ ] Offene Active-Einträge, die für dieses Release relevant sind, sind vom Boss ausdrücklich freigegeben.
- [ ] Fehler anderer Module wurden gemeldet und nicht in diesem Arbeitsstrang als behoben markiert (Workflow in `docs/TESTING.md`).

## 5. Manuelle / noch nicht automatisierbare Prüfungen

- [ ] `npm run electron:build` – derzeit **nicht** verifizierbar: Im Repository fehlt der Einstiegspunkt `electron/main.cjs`, auf den `package.json` verweist. Freigabe erst nach Lieferung durch den Boss; das Ergebnis hier dokumentieren.
- [ ] Laufzeit-Sichtprüfung der Oberfläche, sobald `src/ui` vorhanden ist (HUD, LIVE-Board, Lade-/Fehlerzustände).
- [ ] Performancebudget (60 FPS, 20-Hz-Simulation) gegen die Zielhardware prüfen, sobald `src/world` und `src/gameplay` vorhanden sind.

## 6. M1 – Dynamische Erweiterungen (Abnahme)

Verträge: `ExpansionSnapshot`, `ExpansionSystemApi`, `GoalDefinition`, `GoalProgress`, `SiloState`, `FieldExpansionPlan`, `SiloExpansionPlan` in `src/types/index.ts`. Tests: `tests/expansion/expansion.test.ts` mit dem Vertrags-Harness in `tests/expansion/harness.ts`.

| Nr. | Abnahmepunkt | automatisiert |
| --- | --- | --- |
| 6.1 | TikTok-Ziel erreicht erzeugt **genau ein** Feld mit Name, Crop und Plan-Abmessungen | ja |
| 6.2 | Neue Felder liegen kollisionsfrei nahe dem Anker und sind bearbeitbar (`Simulation.addField` und reale Simulation mit `machine.assign`) | ja (Größe/Position/Harness; `addField` derzeit Test-Double) |
| 6.3 | Weiterer Meilenstein erzeugt genau einen Bunkersilo mit Position, Crop und Kapazität aus dem Plan | ja |
| 6.4 | Silo nimmt Erntegut bis `capacity` auf, ignoriert fremde Früchte und Überläufe | ja |
| 6.5 | Neustart/Persistenz behält Felder, Silos und abgeschlossene Ziele ohne Duplikate | ja (JSON-Rundlauf + Storage-Double) |
| 6.6 | Wiederholte Events zahlen nicht erneut aus: ein Reward pro Ziel, Fortschritt wird bei `target` gekappt | ja (`rewards`-Log des Harness) |

Befehle: `npm test` und `npx tsc --noEmit` müssen fehlerfrei sein.

**Wichtig:** Die echte Expansion-/GoalManager-Implementierung liegt zum Stand `c674547` noch nicht in `src/`. Die Tests prüfen die Vertragssemantik gegen einen testseitigen Referenz-Harness. Nach Lieferung des echten Moduls ist der Harness auf dieses Modul umzustellen und die Abnahme erneut zu fahren; erst dann gelten die Punkte 6.1–6.6 als integriert verifiziert. `rewardCredits` sind nicht Teil des öffentlichen `ExpansionSnapshot` und werden über den `onReward`-Hook des Harness beobachtet.

## 7. Hofgröße und Dächer (Abnahme)

Plan-Konstante: `tests/yard/yardPlan.test.ts` (Hofgrenze x=10..112, z=-42..2; Gebäude, Silos, Maschinen, Heuballen, Ausbaufelder). Dachprüfung: `tests/integration/roof.test.ts` gegen `tools/build_farm_models.py` und `public/models/farm.glb`.

| Nr. | Abnahmepunkt | automatisiert |
| --- | --- | --- |
| 7.1 | Alle Anker liegen in x10..112 / z-42..2; Grundrisse der bestehenden Bauten vollständig in der Fläche | ja |
| 7.2 | Keine zwei Gebäude-/Silo-Rechtecke überlappen sich | ja |
| 7.3 | Kein Bau schneidet ein Feld (Felder ab z=14, 40x30, auch Ausbaufelder) | ja |
| 7.4 | Dach: First über Traufe, linke/rechte Neigung entgegengesetzt, Dach und First decken beide Giebelenden ab | ja (Quelltext + GLB) |
| 7.5 | Physische Neigung der Dachhälften zum First (nicht zur Traufe) | ja (GLB-Quaternions: linke Innenkante steigt, rechte Innenkante steigt) |

**Bekannte Abweichung:** Das östliche Erweiterungssilo bei x=112 ragt mit radius 2,4 um 2,4 Einheiten über die Flächengrenze hinaus. Der Anker liegt auf der Grenze; die Grundfläche nicht. Der Test dokumentiert den Überstand, markiert ihn aber nicht als behoben.

Befehle: `npm test` und `npx tsc --noEmit` müssen fehlerfrei sein. Die Hofplan-Konstante ist nach der Integration über `DEFAULT_YARD_PLAN` mit dem echten Modul verdrahtet; `videoLook.ts` und `registerModules.ts` lesen denselben Plan.

## 8. Großfelder & Maschinen (Plan v2)

Plan-Konstanten: `tests/yard/yardPlan.test.ts`. Baum-Exclusion: `tests/yard/vegetation.test.ts`. Maschinen/Dächer: `tests/integration/machines.test.ts` gegen `tools/build_farm_models.py` und `public/models/farm.glb`. Abschnitt 7 ist durch Plan v2 ersetzt.

| Nr. | Abnahmepunkt | automatisiert |
| --- | --- | --- |
| 8.1 | Genau sieben Felder 60x50 an den vorgegebenen Ankern, paarweise überschneidungsfrei, innerhalb `fieldArea` x=-72..68 / z=10..262 | ja |
| 8.2 | Kein Feld schneidet Hof (x10..112 / z-42..2) oder Straßen (Hauptstraße z=2/8, Einfahrt x=61, Mittelspur x=-2/8 z2..199, Querspuren z=71/135/199) | ja |
| 8.3 | Bäume nur bei \|x\|>80 oder z>266 oder z<-46; keine Bäume auf Feldern, Straßen oder Hof | ja (Punkt-in-Rechteck, Stichprobenraster) |
| 8.4 | 17 Modellwurzeln im Quelltext und im GLB; jede der acht Maschinen mit mindestens vier `Wheel_*`-Knoten (ohne `Hub`) und mehreren Bauteilen | ja |
| 8.5 | `gable_roof` mit zwei entgegengesetzten Paneelen; Dachhälften im GLB entgegengesetzt geneigt | ja |
| 8.6 | Realistische Maschinenproportionen gegen Herstellerbilder/Webreferenzen | nein – `it.todo`, Sichtprüfung offen |

Befehle: `npm test` und `npx tsc --noEmit` müssen fehlerfrei sein. Die Konstanten sind testseitig; der Boss verdrahtet sie nach der Integration auf das echte Modul. Ein neues GLB kann die Tests ersetzen, ohne dass die Invariants geändert werden.

## 9. Freigabe

- [ ] Die Schritte 2.1–2.5 sind im Log des Release-Threads mit Kommando und Ausgabe belegt.
- [ ] Bekannte Limitationen sind im Release-Thread genannt.
- [ ] Boss gibt die Freigabe; danach Merge/PR gemäß Team-Vereinbarung in `TEAM_TASKS.md`.

**Freigegeben von:** ____________________  **Datum:** ____________  **Commit:** ____________
