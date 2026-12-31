# Police chase in the browser

A night street race with the police behind you. Rain, nitro, roadblocks, and cars that bend and lose parts when they crash. It runs in a normal browser, with nothing to install.

![The race car and a police car in the rain at night](picture.jpg)

## Play

**[Play it here](https://claudeworkflows.github.io/browser-police-chase/)**

Use a computer with a keyboard or a phone, in Chrome, Edge, Safari or Firefox.

| Key | What it does |
| --- | --- |
| W A S D or arrows | Drive |
| Space | Drift |
| Shift | Nitro |
| F | Slow motion |
| B | Look back |
| C | Change camera |
| M | City map |
| R | Restart |
| Esc | Pause |

## Garage

Open it from the main menu. Drag to turn the car, scroll or pinch to zoom. Pick a car and change its paint, wheels, spoiler, ride height, window tint and performance. Everything is free, and your choices are saved in the browser.

## Run it on your own computer

Download the files, open a terminal in the folder and run:

```
python3 -m http.server 8000
```

Then open `http://localhost:8000`. Opening `index.html` by double click does not work, because browsers block the game's files that way.

## On a phone

Put a thumb anywhere on the left half to steer. Slide the other thumb from Gas to Nitro or Drift to use both at once, and drag on an empty spot to look around. Tap the small map for the whole city.

In Settings, Touch controls you can choose a thumb stick, a steering wheel, arrows or tilting the phone, and move and resize everything on the screen: buttons, speedometer, map and police bar.

## Add a car

1. Get a car model as a `.glb` file. Check that its licence lets you share it.
2. In `tools/car-convert`, add a rule to `convert.mjs` that says which material is paint, glass, lamps and so on, then run `npm install` and `node convert.mjs car.glb rulename ../../a/car.json`.
3. Add the car to `CARS` in `cars.js` with the wheel and lamp places the tool prints.

## Credits

**Cars (Sketchfab)**
- [BMW M3 GTR E46 NFS Mostwanted](https://sketchfab.com/3d-models/bmw-m3-gtr-e46-nfs-mostwanted-7f08ad131a694fc0b8c8d74856724773) by [Alex.Ka.](https://sketchfab.com/Alex.Ka.), licence [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Changes: fewer triangles, badges and plate text removed, new materials. The police car is the same model with a new black and white paint and a light bar.
- [Car Concept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept) by Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, licence [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), based on a public domain model by Unity Fan. Changes: fewer triangles, interior, textures and logos removed, new materials.

**City, trees and surfaces**
- Models, textures and photos from [Poly Haven](https://polyhaven.com), CC0.

**Sounds, all CC0 recordings**
- Engine: [CarEngines](https://github.com/buntine/CarEngines) by buntine, [Automobility](https://github.com/FoundationGames/Automobility) by FoundationGames.
- Crashes, nitro and metal: rubberduck, qubodup, spring-spring and Kenney, through [car-racer](https://github.com/spence-com-au/car-racer/blob/main/docs/credits.md).
- Glass: [Interface Sounds](https://kenney.nl/assets/interface-sounds) by Kenney.
- Tyres: [Chrysler LHS tire squeal](https://freesound.org/people/audible-edge/sounds/71737/) by audible-edge.

**Code and fonts**
- [Three.js](https://threejs.org), MIT licence.
- Barlow Condensed and Saira Extra Condensed, SIL Open Font License.

The car model may not be used to earn money, so this game is for free play only.
