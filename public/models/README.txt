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

File: parchar-spacecraft.glb
Source: supplied by the Parchar project owner and included unchanged.
The planet scene loads this model for landed visits. Its imported mesh and PBR
materials are preserved; Parchar adds only the exhaust effect and connects the
existing landing, boarding, disembarking and takeoff controls.
The approved file is pinned by SHA-256 in tests/planet-ship.test.js. Keep it
unchanged unless a replacement is deliberately reviewed and approved.
