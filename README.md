# Obsidian Cube

A standalone Three.js study of the black cube on the [Resend homepage](https://resend.com/).

![Black 3×3 cube tumbling while its outer slices turn under soft striped lighting](cube.gif)

## How it works

- **Surfaces.** The 27 rounded cubies use seven finishes. Procedural maps give the perforated metal, crosshatched plastic, and speckled rubber their texture.
- **Lighting.** A soft studio environment gives the polished edges their reflections. A projected spotlight combines a broad gradient with faint shadow bands.
- **Motion.** The cube tumbles on two axes in a ten-second loop. The left and right slices make half-turns on separate five- and eight-second cycles, following the [published motion trace](https://reanimate.niazmorshed.dev/#examples).

## Run locally

```sh
npm ci
npm run dev
```

Open `http://127.0.0.1:5173`. Drag or use the arrow keys to orbit. Click a face to turn it, or press **Enter** to turn the face closest to you. **Space** pauses or plays, and **Home** resets the cube.
