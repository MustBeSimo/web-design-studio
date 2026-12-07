# Splat scene

Use Gaussian splats when the subject is a real, captured place or object and the brief
supplies a capture or can produce one. Inspect its attributes first: ordinary XYZ/RGB
point clouds and mesh PLY files are not Gaussian-splat captures. In the original 3D
Gaussian Splatting (Graphdeco) export convention, the PLY header lists, per vertex,
position (`x`, `y`, `z`), `opacity`, `scale_0`–`scale_2`, `rot_0`–`rot_3` and colour
as `f_dc_0`–`f_dc_2`, often with `f_rest_*` terms. Packed or compressed PLY variants
use other layouts. If those fields are missing or named otherwise, ask for the
exporter or convert with the capture tool rather than guessing a mapping. Keep
ordinary point clouds and meshes on a suitable point/mesh renderer unless a conversion
is explicitly part of the work.
A splat scene is photoreal from the viewpoints that were captured and falls apart
away from them, so the camera path is the design. Everything in the
[real-time 3D](real-time-3d.md) scene contract applies.

## Renderer

Spark ([`@sparkjsdev/spark`](https://sparkjs.dev/docs/splat-mesh/), MIT, maintained
by World Labs) renders splats as a Three.js object, so the existing renderer,
camera and lifecycle stay in charge:

```js
import { SplatMesh } from "@sparkjsdev/spark";

const room = new SplatMesh({ url: "/captures/room.spz" });
scene.add(room);
```

This is attachment only: await `room.initialized` inside the scene's error-handled
loader, and enter `ready` only after a rendered frame. Adding the object does not
prove the capture loaded; retain the poster on rejection or timeout.

Supported inputs include PLY, compressed PLY, SPZ, SPLAT, KSPLAT and SOG. It targets
WebGL2 and its documentation pairs it with recent Three.js releases; pin Spark and
Three.js together and preflight the actual capture in a minimal page before building
the chapters.

## Capture and asset rules

- Prefer compressed formats such as SPZ or SOG and state the file size in the
  handoff. Measure, do not assume: a hero capture is often tens of megabytes, which
  decides whether it loads before or after the visitor reaches the chapter.
- Record provenance: who captured it, where, and whether people, interiors or
  artworks in it need consent or a licence.
- Export a poster from the capture itself at the opening camera stop. The poster is
  in the document before any script runs.

## Camera design

- Choose camera stops inside the captured volume and near the capture trajectory.
  Without supplied camera poses, choose them by inspecting the scene, then check the
  whole interpolated path, not just the stops, for holes, floaters and blur.
  Test each stop; a view that shows floating fragments or holes is outside the data.
- Map scroll progress to a bounded path between stops, with enough stable time at
  each stop to read the copy beside it.
- On coarse pointers shorten the path or replace it with a sequence of stable views
  in normal flow. Reduced motion shows the stable views and no automatic travel.

## Performance

- Cap the pixel ratio and measure frame time on a real device; splat sorting and
  overdraw cost more than most meshes of similar visual weight.
- Load the capture only when the chapter approaches, after poster and copy exist.
- Sleep the render loop off screen and when the page is hidden; dispose the splat
  mesh and renderer resources on teardown.

## Proof

- Two camera stops render visibly different frames, in forward and reverse scroll.
- Blocking the capture URL, the Spark module and WebGL each leaves the poster, all
  copy and the page's explicit failure state.
- Resize, restored scroll position, context loss and page visibility behave.
- One real mobile device confirms load time and frame rate where the splat renders;
  emulation does not. A phone served authored stills instead is checked for time to
  the first still and for never requesting the splat file.
