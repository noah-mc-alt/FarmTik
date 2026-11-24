# FarmTik – Release Checkliste

Gültig für den Stand von `feature/testing` (Basis `d3eeed3`). Vor jeder Freigabe von unten nach oben abarbeiten. Jeder Schritt hat einen Befehl oder ein klares Kriterium; ein fehlgeschlagener Schritt stoppt die Freigabe.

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

## 6. Freigabe

- [ ] Die Schritte 2.1–2.5 sind im Log des Release-Threads mit Kommando und Ausgabe belegt.
- [ ] Bekannte Limitationen sind im Release-Thread genannt.
- [ ] Boss gibt die Freigabe; danach Merge/PR gemäß Team-Vereinbarung in `TEAM_TASKS.md`.

**Freigegeben von:** ____________________  **Datum:** ____________  **Commit:** ____________
