<div align="center">

# Turn My Room into a Dollhouse

**Drop in a 3D scan of your room. Get a tiny one you can spin, light and share.**

[![The trailer: a messy scan snaps into a tidy miniature, three rooms spin, furniture moves, and night falls](docs/trailer-loop.webp)](https://quentin-drucker.github.io/turn-my-room-into-a-dollhouse/trailer.mp4)

### [Play it in your browser](https://quentin-drucker.github.io/turn-my-room-into-a-dollhouse/) · [Watch the trailer with sound](https://quentin-drucker.github.io/turn-my-room-into-a-dollhouse/trailer.mp4)

No scan needed to start: three furnished rooms are waiting. Turn your sound on.

</div>

## From messy scan to miniature

| | |
|:---:|:---:|
| ![A tilted raw scan with floating scraps](docs/scan-before.webp)<br>**What a phone gives you** | ![The same room, straight and tidy in a wooden box](docs/scan-after.webp)<br>**What lands on the turntable** |

(This pair is the built-in demo, a sample room roughed up to look like a phone scan.)

1. Scan a room with a free app ([which one?](#which-scanning-app)).
2. Export it as **GLB** if you can. glTF, OBJ, PLY and USDZ also work.
3. Drop the file on the page, or open the page on your phone and choose the file there.

It finds the floor, stands the room upright, squares the walls, sweeps up floating scraps, lifts off the ceiling and sets it all in a wooden box.

**Your scan never leaves your device.** Nothing is uploaded, and links inside a file are never followed. The page remembers your last scan in your own browser so that a reload does not lose it.

## How I scanned my room

This is the way that worked for me, start to finish on an iPhone:

1. Install [Scaniverse](https://apps.apple.com/us/app/scaniverse-3d-scanner/id1541433223). It is free.
2. Start a new scan and choose **Mesh**, *not* Splat. This matters: a splat is a cloud of colored specks, with no walls or floor to work with.
3. For the size, choose **Large Object / Area**.
4. Turn the lights on, then walk slowly around the room, covering the walls, the floor and the furniture.
5. When it asks how to process the scan, choose **Area**.
6. Export the scan as **GLB** and save it to **Files** on the phone.
7. On the phone, open [the dollhouse page](https://quentin-drucker.github.io/turn-my-room-into-a-dollhouse/), tap **Bring your room**, then **Choose a scan**, and pick the GLB file.

A few seconds later the room is on the turntable. The page keeps it in that browser, under *My scan*.

## Which scanning app?

Whatever the app, make a **mesh**, not a *splat*: splats do not work here.

| You have | Try | Good to know |
|---|---|---|
| **iPhone or iPad** | [Scaniverse](https://apps.apple.com/us/app/scaniverse-3d-scanner/id1541433223) | Free, exports GLB. Pick **Mesh**, then the size for a large object or area. Models with a LiDAR sensor (Pro iPhones since the 12 Pro, iPad Pro) capture whole rooms best. |
| **iPhone or iPad with LiDAR**, second choice | [3d Scanner App](https://apps.apple.com/us/app/3d-scanner-app/id1419913995) | Free with paid extras, exports GLB, OBJ and glTF. |
| **Android** | [Scaniverse](https://play.google.com/store/apps/details?id=com.nianticlabs.scaniverse&hl=en) | Free, lists GLB export. Check that your phone offers mesh scans. |
| **Android**, second choice | [KIRI Engine](https://play.google.com/store/apps/details?id=com.kiriengine.app&hl=en) | Builds a mesh from photos, no LiDAR needed. Exports GLB and OBJ; the free version allows at least 3 exports a week. |
| **Any phone** | [Polycam](https://poly.cam/pricing) | The free plan exports glTF. Its room mode needs a compatible iPhone or iPad. |
| **No scanner at all** | The three sample rooms, or any 3D model of a room | *Bring your room* also has a pretend scan to try. |

Phones without LiDAR work out depth from pictures alone, so bare walls may come out bumpy or with holes. Light the room well, move slowly and overlap your passes. Prices and limits are from the apps' own pages in December 2026 and may change.

## Things to do

| | | |
|:---:|:---:|:---:|
| ![A bedroom with an unmade bed and an umbrella drying on the floor](docs/room-bedroom.webp)<br>**Rainy Sunday Bedroom** | ![A narrow kitchen with breakfast left on the table](docs/room-kitchen.webp)<br>**Late-for-Work Kitchen** | ![An attic with a model railway, lit by lamps](docs/room-attic.webp)<br>**Train Builder's Attic** |

- **Spin it.** The turntable coasts and clicks into its notches, and walls fold down when they get in your way.
- **Rearrange it.** Pick up any furniture in the sample rooms. What stands on it comes along.
- **Fill it.** Ten tiny things to place, from a mushroom lamp and a sleeping cat to a dollhouse for the dollhouse.
- **Light it.** The yellow ruler along the bottom is the day, from 6 am to midnight.
- **Share it.** Save a printed-looking postcard, a video of one full turn, or a 3D file at true 1:24 scale.

| | | |
|:---:|:---:|:---:|
| ![A crooked demo scan snaps into a tidy room](docs/clip-tidy.webp)<br>**Tidied up** | ![A kitchen spins and its near walls fold down](docs/clip-spin.webp)<br>**Walls fold away** | ![An attic goes from afternoon to lamplight](docs/clip-night.webp)<br>**Slide into evening** |

![The whole page, with the parts tray and the time ruler](docs/page.webp)

## Controls

| With a mouse | On a phone or tablet | To |
|---|---|---|
| Drag the house | Drag the house | Spin it |
| Drag a piece | Drag a piece | Move it |
| Click a piece | Tap a piece | Turn it, switch it on or put it away |
| Scroll while holding a piece | | Turn it |
| Drag the bench, or `Shift`-drag anywhere | Two fingers anywhere | Move the view |
| Right-drag | One finger beside the house | Look around |
| Scroll | Pinch | Zoom |

Keyboard: `←` `→` spin, `+` `-` zoom, `Ctrl Z` undo, `Delete` puts the chosen piece away, `N` picks the next piece, `Shift` with an arrow moves it.

## How it works

- **Three.js**, plain JavaScript and Vite. The rooms, furniture, textures and sounds are all made in code.
- **Cleanup** (`src/scan-core.js`) works on typed arrays. Surface directions, weighted by area, show which way is up and where the walls face. Connected pieces separate furniture from floating scraps. A million triangles took about a second on a desktop computer.
- **Photos** (`src/pictures.js`) are shrunk before they reach the graphics card, to 12 million pixels on a phone. The gaps between patches are filled with nearby color, and dim ones are lifted.
- **If the graphics give out**, the page restarts them with less detail. After a crash it opens a sample room, never the scan that caused it.
- **The miniature look** comes from the life-size tools beside the room. *Adjust* adds two optional effects, both off to start with: a depth-aware blur, as shallow as a real camera's a few inches from something tiny, and a hand-painted finish for scans.

**Known limits:** OBJ and PLY files do not say which way is up, so now and then a room lands on its side; *Adjust* has a button to tip it. Gaussian splats are not supported. So far it has been tried with one real scan, a Scaniverse mesh of a bedroom-sized room on an iPhone; a much denser scan may run slowly on a phone.

## What the first real scan taught me

The generated test rooms all worked. Then I tried my own, and it came out nearly black, stopped the graphics, and after a reload even the sample rooms stayed empty. There were three separate faults:

- **Too dark.** A scan's photos sit as patches on a black sheet. When the graphics card makes smaller copies of that sheet, black leaks into the patches. Indoor photos are also dim, and the toy's own light and shadow fell on top. Now the gaps are filled with the nearest color and dim photos are lifted, while white stays white.
- **Too big.** A 16 MB file can hold photos that unpack to hundreds of megabytes, which is the likely reason the phone's graphics gave out. They are now opened one at a time and shrunk before the graphics card sees them.
- **No way back.** The page opened the last scan before it drew anything, so one bad scan locked out every room. Now a sample room draws first, and a scan that did not survive its first moments waits behind a button until you ask for it.

The same scan now opens on the same phone.

## Run it yourself

```
npm install
npm run dev
npm test
```

The [listening page](https://quentin-drucker.github.io/turn-my-room-into-a-dollhouse/listen.html) plays every sound. `public/sounds/sound.js` is a copy of `src/sound.js`; after an edit, copy it across (a test checks).
