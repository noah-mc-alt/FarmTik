# Blender-Modelle

Die Hof-Modelle werden mit Blender 5.3 erzeugt und als einzelne GLB-Datei
`public/models/farm.glb` ausgeliefert. Sie ersetzen die prozeduralen
Platzhalter im Hof, sobald die Datei geladen ist; bis dahin bleibt die
prozedurale Szene sichtbar.

## Neu erzeugen

```bash
"/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup \
  --python tools/build_farm_models.py -- --out public/models/farm.glb
```

Quelle: `tools/build_farm_models.py`. Dort sind alle Modelle, Materialfarben
und Bauteile beschrieben. Die Oberflächen nutzen prozedural erzeugte
Rauschtexturen (verwittertes Holz, Rostblech, Beton, Verzinkung, Silage,
Maschinenlack), die direkt in der GLB eingebettet sind. Farben und
Fahrzeugkombination orientieren sich am Reference-Video: roter Häcksler mit
weißem Führerhaus, gelber Traktor, roter Abfahrer mit gelbem Futter,
Fahrsilo mit Betonwänden. Es werden keine fremden Modelle oder Texturen
verwendet – alles ist prozedural in Blender aufgebaut.

## Enthaltene Modelle

`Tractor`, `Harvester`, `Seeder`, `Trailer`, `YardRobot`, `Barn`, `Farmhouse`,
`Silo`, `BunkerSilo`, `Windmill`, `CowBarn`, `Cow`, `HayBale`, `FlowerStrip`,
`Truck`, `Hauler` (Abfahrer), `Chopper` (Häcksler).

Räder heißen `Wheel_*` (ohne `*Hub`) und können in der Renderschicht gedreht
werden; der Windmill-Rotor heißt `WindmillRotor`. Die Platzierung des Hofes
liegt in `src/integration/videoLook.ts` (`YARD`).

## Einbindung

`src/integration/blenderModels.ts` lädt die GLB asynchron via `GLTFLoader`.
Vite kopiert `public/models/` unverändert nach `dist/models/`; der Electron-Build
nimmt sie dadurch automatisch mit.
