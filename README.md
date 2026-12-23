# ריצת הקריסטלים · Crystal Run

> **New:** [ארץ הרוחות (Spirit Land)](adventure/) – a 3D adventure game in progress, in `adventure/`. See [the design doc](docs/design.md).

A 3D endless runner in a single HTML file: dodge rocks, jump over logs and collect crystals.

The adventure opens with a one-minute story film (`adventure/media/intro.mp4`). It plays on the first start, can be skipped, and can be replayed from the title slide.

## Play

Open `index.html` in a browser. No build step and no backend.

- **Keyboard:** ← / → (or A / D) to switch lanes, ↑ / Space / W to jump, P / Esc to pause.
- **Touch:** swipe left or right to switch lanes, swipe up or tap to jump, or use the on-screen buttons.

## Tech

- Three.js r128 from the cdnjs CDN (WebGL, soft shadows, fog)
- Vanilla JavaScript game loop with `requestAnimationFrame`
- All models built in code from Three.js shapes, so there are no asset files
- RTL Hebrew UI in HTML and CSS, using the Rubik font from Google Fonts
- High score saved in `localStorage`
