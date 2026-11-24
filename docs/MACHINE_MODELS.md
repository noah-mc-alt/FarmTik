# Maschinenmodelle – Aufbau und Quellen

Alle acht Landmaschinen in `public/models/farm.glb` werden aus `tools/build_farm_models.py`
erzeugt. Sie sind aus vielen Einzelteilen aufgebaut, nicht aus Quadern: verglaste
Kabinen mit Pfosten und Scheiben, Motorhauben mit Grill und Grillstabreihen,
Auspuff, Beacon, Spiegel, Trittstufen, Kotflügel, profilierte Räder mit Naben,
Schneidwerke mit Zinken/Haspel, Entladeschnecken beziehungsweise Schrägauswurf
sowie Bordwände und Ladung.

## Teile-Inventar (Bauteil-Aufrufe im Quelltext)

| Modell | Kästen | Zylinder | Kegel | Kugeln | Räder | Aufrufe gesamt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `Tractor` | 15 | 4 | 0 | 1 | 4 | 24 |
| `Harvester` | 15 | 2 | 0 | 0 | 4 | 21 |
| `Seeder` | 12 | 4 | 0 | 0 | 4 | 20 |
| `Trailer` | 11 | 1 | 0 | 1 | 4 | 17 |
| `YardRobot` | 9 | 3 | 0 | 1 | 4 | 17 |
| `Truck` | 18 | 2 | 0 | 1 | 4 | 25 |
| `Hauler` | 20 | 1 | 0 | 2 | 4 | 27 |
| `Chopper` | 16 | 3 | 1 | 0 | 4 | 24 |

Schleifen vervielfältigen viele dieser Aufrufe (Grillstäbe, Zinken, Sässchare,
Rippen, Ladenschollen). Tatsächlich enthält das GLB 562 Meshes und 17
Modellwurzeln; jede Maschine hat mindestens vier `Wheel_*`-Knoten ohne `Hub`.

## Farben, Videoabgleich

- **Traktor / Hoftraktor:** gelb-orange Karosserie, weiße Kabine, große dunkle
  Hinterräder und kleinere Vorderräder.
- **Häcksler (`Chopper`):** roter Körper, weißes Führerhaus, gelber
  Maispflücker-Aufsatz mit Zinken und langer schräger Auswurf.
- **Abfahrer (`Hauler`):** rote Bordwände, gelbe Silage-Ladung.
- **Mähdrescher (`Harvester`):** weißes Fahrerhaus, Korntank, Entladeschnecke,
  Schneidwerk mit Haspel und Zinken.

## Namens- und Geometrievertrag

- Die 17 Wurzelknoten und die Animationsnamen `Wheel_*`, `Wheel_*_Hub` und
  `WindmillRotor` bleiben stabil; die Render-Schicht spawnt darüber.
- `gable_roof()` erzeugt linken und rechten Dachpaneele mit entgegengesetzten
  Neigungen (`-slope` / `+slope`), First über den Paneelen über der Traufe,
  gefüllte Dreiecksgiebel an beiden Stirnseiten sowie Firstbrett und
  Traufenüberstand. Der gleiche Vertrag gilt in `src/world/structures.ts`.

## Webrecherche (Herstellerangaben als Größenanhaltspunkt)

- CLAAS JAGUAR 900 Feldhäcksler: Arbeitslänge 6.495 mm, Transporthöhe
  3.945 mm, ORBIS-Maisvorsätze 4,5–9,0 m Arbeitsbreite.
  https://claas.com/caas/claas/media/stable/1339736
  https://claasharvestcentre.com/wp-content/uploads/2024/11/Brochure-JAGUAR-front-attachments.pdf
- John Deere S790 Mähdrescher: Korntank 14.100 L, Entladeschnecke bis 8,7 m,
  Abmessungen inklusive Schneidwerk bis 12,87 m Länge.
  https://www.deere.com/assets/pdfs/common/products/combines/Grain_Harvesting_DSAA77440AU.pdf
  http://manuals.deere.com/omview/OMHXE122585_19/OUO6075,000434B_19_20161007.html
- Fendt 700 Vario Traktor: Länge 5.516 mm, Breite 2.570 mm, Kabinenhöhe
  3.142 mm, Radstand 2.900 mm, Serienreifen 540/65 R30 vorn und 650/65 R42
  hinten. https://api.fendt.com/techdata/GB/en/1152593/Fendt-700-Vario-Gen7
  https://assets.agcocorp.com/adobe/assets/urn:aaid:aem:a8e50cfc-f939-4d2f-9b55-99351dff0ed5/original/as/a8e50cfc-f939-4d2f-9b55-99351dff0ed5.pdf

Die Modelle sind bewusst stilisiert und auf die isometrische Spielkamera
skaliert; die Brochuren dienen der Silhouette, nicht dem maßstabsgetreuen
Nachbau.
