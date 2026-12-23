# Lathe training workshop

A metal lathe simulator with a handbook that teaches turning, from the first
facing cut to a small assembly. It runs in the browser, in German and English.

![Turning a cylinder on the Praktikant GSD](docs/workpiece.jpg)

You pick one of four machines, fetch a bar from the rack or have it cut and
delivered, chuck it, centre it with a dial gauge and a soft hammer, set the
gears and cut. The handbook ticks off the steps while you work. Finished parts
go into the delivery bin, where they are measured against the drawing.

Machines: WEILER Praktikant GSD, EMCO Compact 5 (the manual bench lathe), EMCO
Emcomat 17D, WEILER Commodor 180 GSD.

On the Praktikant, the Emcomat and the Compact 5 you change gears by hand behind
the end cover, for inch threads or, on the Compact 5, for every thread. The
speed of the Compact 5 is set by moving its belt. The Commodor cuts its threads
with levers alone, so it has nothing to change.

This is for practice only. It does not replace the safety briefing at a real
machine. The project is not affiliated with WEILER or EMCO.

## Run it

    npm start          # http://localhost:8080
    npm test           # Node 20 or newer, no browser needed

There is no build step and no dependency. The browser loads the files in `src/`
as they are. It needs WebGL2, a current Chrome is the target.

## Publish it

`.github/workflows/pages.yml` copies the site to GitHub Pages on every push to
`main` that changes it. Switch it on once under Settings > Pages > Source:
GitHub Actions.

`.github/workflows/tests.yml` runs only when started by hand, and only on a
self-hosted Linux runner.

## How it is built

| Folder | Content |
| --- | --- |
| `src/sim` | The machine and the metal: gears, axes, cutting, heat, wear, accidents. No graphics, runs in Node. |
| `src/machines` | Data (`specs.js`) and 3D models of the machines |
| `src/gfx` | Small WebGL2 renderer |
| `src/world` | Workshop, chips, camera, picking |
| `src/training` | Drawings, inspection, course, instructor hints, handbook texts |
| `src/ui` | Panels, sheets and input |
| `src/i18n` | Labels per language |
| `tests` | Physics, inspection, translations, views, and a scripted operator that makes every part of the course |

The workpiece is a map of radii: 72 lines around the bar, one cell every
0.025 mm along it. The tool profile is cut into that map, and the chip section
gives force, power, temperature, chatter, roughness and wear. The graphics card
reads the same map, so what you see is what gets measured.

Lengths are in millimetres. `x` points from the spindle nose to the tailstock,
`y` up, `z` to the operator.

Shortcuts that a real lathe does not have are marked as such on the screen: the
carriage starts next to a newly clamped bar, and an option lets you drag it with
the mouse (`place` and `slide` in `src/sim/lathe.js`).

### Add a machine

1. Add an entry to `SPECS` in `src/machines/specs.js`: sizes, gear selectors and
   the functions `rpm(sel)` and `feed(sel)`.
2. Add a model builder and register it in `src/machines/index.js`.
3. Add its line `machine.<id>` to the language files. A line
   `note.<id>.<chapter>` shows what is different on this machine in a chapter.

The machine tour of the handbook builds its list from this data and the controls
of the model (`src/machines/tour.js`). `tests/views.test.mjs` checks that every
part of it can be seen.

Optional fields for small machines: `fixedNut` (no half nut, the lead screw
coupling drives feed and threads), `oil` (hand oiling, no coolant pump),
`maxWork` (thickest bar), `grip` (clamping force of the chuck).

`drive` describes change gears and belts behind the end cover: the wheels in the
set, the chart, the train as delivered and the place for the studs. The fields
are explained at the top of `specs.js`, the geometry is in `src/sim/drive.js`,
the 3D view in `src/machines/drive.js`. `feed(sel, ratio)` then gets the ratio of
the fitted train. The tests check that every chart row can be mounted and gives
its pitch.

### Add a language

1. Copy `src/i18n/en.js` and `src/training/content/en.js` to `<code>.js` and
   translate them.
2. Register both in `src/i18n/index.js`. The tests report missing labels.

### How the picture is made

At the start the renderer photographs the empty workshop from the place of the
machine. That picture lights the scene and is what the metal reflects. Shadows
come from two depth maps, a sharp one around the camera target and a coarse one
of the whole room. Once nothing moves, 24 slightly shifted frames are averaged
and drawing stops, so a still picture has clean edges and costs nothing. Under
Settings > Picture quality, "Fast" switches this and the contact shadows off,
"High" keeps the full resolution on a slow graphics card. "Automatic" adapts.

## Where the numbers come from

Speeds, feeds and threads of the Praktikant and the Emcomat follow the tables in
their manuals. For the Commodor only the limits are published. The speeds in
between are the R5 standard series, and 40 of the 200 feeds are modelled.

Travel per handwheel turn and the scale rings follow the manual for the
Praktikant, and for the Compact 5 along and across. For the Emcomat the manual
gives only the value of one line; the travel per turn comes from the scale rings
in a brochure photo and is certain only for the top slide. For the Commodor
nothing is published, it uses the values of the Praktikant. The top slide of the
Compact 5 and the tailstock wheels of both EMCO machines are assumed. Arrow keys
turn the wheels as fast as a hand does (`HAND` in `src/sim/lathe.js`).

The Compact 5 follows its English manual: speeds, belt positions, feeds,
threads, slide travels and dials. Its colours are a guess. Three things are
additions for training that the original does not have: the chuck guard, the
emergency stop and the digital readout. Bars over 60 mm do not fit, so the parts
E13 and E16 need one of the bigger machines.

Change gears: wheels and charts of the Praktikant and the Emcomat are from the
manuals, without the module and DP tables, because there is no tool for those
threads. The manual of the Compact 5 confirms the wheels, the belt positions and
the number of pitches, but its tables were not readable. Its trains are
calculated, and the inch ones are off by about 0.05 %. Tooth size, position of
the shafts and the look behind the covers are estimated on all three. That the
spindle does not start with an open cover is a training addition on the Compact
5. The brochure of the Commodor says that it cuts nearly all threads without
changing wheels, and no chart was found.

Cutting forces follow Kienzle, tool life follows Taylor. The values are typical
textbook figures, good for learning, not for setting up a real job.

## Licence of the fonts

Barlow, SIL Open Font License 1.1, see `assets/fonts/OFL.txt`.
