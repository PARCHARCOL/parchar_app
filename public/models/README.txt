Astronaut EVA model

File: astronaut-lod1.glb (LOD1, 8,999 triangles)
Source: https://tevy.dev/models/astronaut
Pinned source version: https://tevy.dev/models/astronaut/v1/lod1.glb
License: CC0 1.0 Universal

The active 3D planet avatar is `parchar-astronaut.glb`, a rigged, textured
astronaut with walk and run clips. The optimized asset is approximately 2.3 MB
and 18,000 triangles. It is based on the CC0 model at
https://grab3d.com/models/characters/astronaut-in-spacesuit/?anim=walk . Parchar
applies its ochre suit palette and adds the Parchar patch to the uniform.
The approved production file is pinned by SHA-256 in
tests/planet-avatar-assets.test.js. Render runs that check before deployment;
an accidental replacement or deletion will fail the build. Keep this file
unchanged unless a new model version is deliberately reviewed and approved.

The earlier `astronaut-lod1.glb` remains in this directory as an unused legacy
asset. The procedural astronaut is retained only as a fallback if loading fails.

Parchar spacecraft

Active file: parchar-spacecraft-trellis.glb
Source: free single-image TRELLIS.2 reconstruction of the Parchar owner's
spacecraft reference, generated in the 3DValley viewer and optimized locally.
It contains 189,259 triangles and two 2048px WebP texture maps. It is an
approximation from one view, not an exact reconstruction of the reference.
Parchar aligns its long X axis with the +Z flight direction, scales the model,
adds a raised cockpit with seat, instrument panels and maneuvering thruster
cores, as well as the existing comet exhaust. It keeps the landing, boarding,
disembarking and takeoff controls. The 8.8 MB file is not precached at app startup; the
service worker caches it after the first planet visit.

Preserved source file: parchar-spacecraft.glb
This is the PG-0847 GLB supplied by the Parchar project owner. It remains
unchanged as a rollback asset and is not the active travel ship. Its SHA-256 is
pinned in tests/planet-ship.test.js.
