<div align="center">

# Turn My Room into a Dollhouse

**Drop in a 3D scan of your room. Get a tiny one you can spin, light and share.**

[![A miniature bedroom turns once on a wooden turntable as afternoon fades into lamplight](docs/loop.webp)](https://quentin-drucker.github.io/turn-my-room-into-a-dollhouse/)

### [Play it in your browser](https://quentin-drucker.github.io/turn-my-room-into-a-dollhouse/)

No scan needed to start: three furnished rooms are waiting. Turn your sound on.

</div>

## From messy scan to miniature

| | |
|:---:|:---:|
| ![A tilted raw scan with floating scraps](docs/scan-before.webp)<br>**What a phone gives you** | ![The same room, straight and tidy in a wooden box](docs/scan-after.webp)<br>**What lands on the turntable** |

(This pair is the built-in demo, a sample room roughed up to look like a phone scan.)

1. Scan a room with an app such as Scaniverse or Polycam.
2. Export it as **GLB** if you can. glTF, OBJ, PLY and USDZ also work.
3. Drop the file on the page.

It finds the floor, stands the room upright, squares the walls, sweeps up floating scraps, lifts off the ceiling and sets it all in a wooden box.

**Your scan never leaves your device.** Nothing is uploaded, and links inside a file are never followed. The page remembers your last scan in your own browser so that a reload does not lose it.

## Things to do

| | | |
|:---:|:---:|:---:|
| ![A bedroom with an unmade bed and an umbrella drying on the floor](docs/room-bedroom.webp)<br>**Rainy Sunday Bedroom** | ![A narrow kitchen with breakfast left on the table](docs/room-kitchen.webp)<br>**Late-for-Work Kitchen** | ![An attic with a model railway, lit by lamps](docs/room-attic.webp)<br>**Train Builder's Attic** |

- **Spin it.** The turntable coasts and clicks into its notches, and walls fold down when they get in your way.
- **Rearrange it.** Pick up any furniture in the sample rooms. What stands on it comes along.
- **Fill it.** Ten tiny things to place, from a mushroom lamp and a sleeping cat to a dollhouse for the dollhouse.
- **Light it.** The yellow ruler along the bottom is the day, from 6 am to midnight.
- **Share it.** Save a printed-looking postcard, a video of one full turn, or a 3D file at true 1:24 scale.

![The whole page, with the parts tray and the time ruler](docs/page.webp)

## Controls

| With a mouse | On a phone or tablet | To |
|---|---|---|
| Drag the house | Drag the house | Spin it |
| Drag a piece | Drag a piece | Move it |
| Click a piece | Tap a piece | Turn it, switch it on or put it away |
| Scroll while holding a piece | | Turn it |
| Drag the bench | One finger on the bench | Slide the view |
| Right-drag | Slide two fingers | Look around |
| Scroll | Pinch | Zoom |

Keyboard: `←` `→` spin, `+` `-` zoom, `Ctrl Z` undo, `Delete` puts the chosen piece away.

## How it works

- **Three.js**, plain JavaScript and Vite. The rooms, furniture, textures and sounds are all made in code.
- **Cleanup** (`src/scan-core.js`) works on typed arrays. Surface directions, weighted by area, show which way is up and where the walls face. Connected pieces separate furniture from floating scraps. A million triangles took about a second on a desktop computer.
- **The miniature look** is mostly the lens: a depth-aware blur as shallow as a real camera's a few inches from something tiny, beside life-size tools.

**Known limits:** OBJ and PLY files do not say which way is up, so now and then a room lands on its side; *Adjust* has a button to tip it. Gaussian splats are not supported. It has been tested with generated scans, not yet with one from a real phone.

## Run it yourself

```
npm install
npm run dev
npm test
```

The [listening page](https://quentin-drucker.github.io/turn-my-room-into-a-dollhouse/listen.html) plays every sound. `public/sounds/sound.js` is a copy of `src/sound.js`; after an edit, copy it across (a test checks).
