# Hofplan (M1 – vergrößerter Hof)

Verbindliche Koordinaten in Metern auf der XZ-Ebene, `y = 0` ist Hofniveau.
Quelle: `src/world/types.ts` → `DEFAULT_YARD_PLAN` (Single Source of Truth).
Die prozedurale Welt (`src/world/structures.ts`) und die Blender-Platzierung
in `src/integration/videoLook.ts` müssen dieselben Werte verwenden.

## Fläche und Wegenetz

| Element | Wert |
| --- | --- |
| Hoffläche | x = 10 … 112, z = -42 … 2 (102 × 44 m) |
| Hauptstraße | z = 2, Breite 5 m (unverändert, Boss-Ownership) |
| Querstraße | z = -2, x = 10 … 112, Breite 4 m |
| Stichwege | x = 20, 46, 76, 92, jeweils z = -2 … -38, Breite 4 m |
| Einfahrt | Lücke im Nordzaun bei x = 56 … 66 |
| Obstgarten | Zone x = 12 … 18, z = -38 … -20; Bäume in einer Reihe bei x ≈ 12,6 |
| Weide | x = 40 … 54, z = -22 … -14 (keine Gebäude) |

Die Stichwege führen als Zufahrten bis an die Gebäude heran; sie liegen unter
den Fundamenten und enden an der Rückseite der Gebäudereihe.

## Koordinatentabelle (Center, Ausdehnung X × Z)

| Objekt | id | x | z | Breite | Tiefe |
| --- | --- | ---: | ---: | ---: | ---: |
| Hofhaus | `house` | 20 | -32 | 10 | 9 |
| Gewächshaus | `greenhouse` | 31,5 | -30 | 11 | 10 |
| Kuhstall | `cowBarn` | 46 | -32 | 16 | 11 |
| Scheune | `barn` | 76 | -32 | 17 | 12 |
| Silo 1 | `siloWest` | 70 | -16 | 5 | 5 |
| Silo 2 | `siloEast` | 78 | -16 | 5 | 5 |
| Bunkersilo | `bunker` | 92 | -16 | 16 | 9 |
| Windmühle | `windmill` | 104 | -28 | 4 | 4 |
| Hoftraktor | `yardTractor` | 24 | -9 | 3,5 | 6 |
| Häcksler | `chopper` | 64 | -8 | 5 | 7 |
| Abfahrer | `hauler` | 74 | -8 | 5 | 8 |
| Heuballen | `hayBales` | 86 | -8 | 6 | 2 |
| Reserve-Silo 1 | `expansionSilo1` | 106 | -16 | 5 | 5 |
| Reserve-Silo 2 | `expansionSilo2` | 112 | -16 | 5 | 5 |

Alle 14 Rechtecke sind paarweise überschneidungsfrei (Test in
`src/world/world.test.ts`). Das Gewächshaus liegt mit 1 m Abstand zwischen
Hofhaus und Kuhstall. Der zweite Reserve-Silo liegt auf der Ostgrenze; sein
Fundament ragt 2,5 m über x = 112 hinaus.

Felder bleiben auf z ≥ 14 und damit außerhalb des Hofs (z ≤ 2).

## Dachvertrag

Gilt für `tools/build_farm_models.py` (`gable_roof`, `gable_end`) und
`src/world/structures.ts` (`gableRoof`) gleichermaßen:

1. **First über der Traufe:** Firsthöhe = Traufhöhe + 0,22 · Dachbreite.
   Scheune Blender: Traufe 6,7 → First 10,53 m; Ridge-Knoten 10,67 m.
2. **Entgegengesetzte Neigungen:** linke und rechte Dachfläche haben
   Vorzeichen-Wechsel (Blender `-slope` / `+slope` um Y, Three.js
   `+slope` / `-slope` um Z). Ein gleichsinniger Winkel erzeugt eine Rinne,
   kein Dach.
3. **Giebel gefüllt:** beide Stirnseiten erhalten dreieckige Wände
   (`*_GableFront`, `*_GableBack` bzw. `*-roof-gable-front/back`).
4. **Traufenüberstand:** 0,6 m über die Gebäudekante hinaus, dazu ein
   Firstbrett (`*_Ridge` bzw. `*-roof-ridge`).

Betroffen: `Barn_Roof`, `House_Roof`, `CowBarn_Roof` im GLB sowie Scheune,
Hofhaus, Kuhstall und Gewächshaus im prozeduralen Fallback. Alte,
tiefliegende Einzelfirste (`Barn_Ridge`, `House_Ridge`, `CowBarn_Ridge`)
wurden entfernt, damit sie nicht mit dem echten First kollidieren.

## Erzeugen des GLB

```bash
"/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup \
  --python tools/build_farm_models.py -- --out public/models/farm.glb
```

Geprüft: 346 Knoten, darunter `Barn_Roof_Left/Right` mit gegenläufigen
Rotationen, `Barn_Roof_Ridge` über der Traufe und beide Giebelknoten.
