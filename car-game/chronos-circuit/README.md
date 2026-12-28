# CHRONOS CIRCUIT — Time-Travel Racing

A self-contained 3D arcade racer where one closed lap crosses four eras through time portals:
**Neo-Chronos 2199 → Cretaceous 66M BC → Kingdom of Aethel 1347 → Present Day**.
The track climbs hills, drops off cliff edges, and threads hairpin turns with three AI rivals.

## Run it

ES modules need an HTTP server (opening `index.html` via `file://` will not load the modules):

```powershell
cd chronos-circuit
python -m http.server 8000
```

Then open `http://localhost:8000/`. Three.js r169 and its postprocessing addons are vendored in `vendor/three`, so no network access or build step is required.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Accelerate | `W` / `↑` | GAS |
| Brake / reverse | `S` / `↓` | BRAKE |
| Steer | `A` `D` / `←` `→` | LEFT / RIGHT |
| Nitro boost | `Shift` | BOOST |
| Handbrake drift | `Space` | DRIFT |
| Mute / unmute | `M` | SOUND button |

Drifting refills boost fuel faster. Pass through three portal arches to advance eras and finish back at the time-rift gantry for your placement, lap time, and era splits.

## Rendering features

- Procedural fBm value-noise height fields driving albedo, **normal maps**, and **roughness maps** on road, barriers, ground, rock, and car paint.
- **Ambient occlusion**: road-edge AO map plus soft contact-shadow decals under cars.
- **Soft directional shadows** via VSM shadow mapping (2048², blurred) with a stable sun direction that follows the player.
- **Subsurface scattering** on foliage and dinosaur skin (backlit wrap lighting).
- **Fresnel rim lighting** on cars, glass towers, and dinosaur silhouettes.
- **Planar reflection** (mirrored virtual camera + render target) and animated procedural **water caustics** on the prehistoric lagoon and modern pond.
- **Emissive bloom** (UnrealBloomPass) on portals, neon rails, lamps, flames, and car lights, with **ACES filmic tone mapping**.

## Source layout

- `src/main.js` — renderer/composer, loop, camera, HUD/minimap, race state.
- `src/track.js` — closed Catmull-Rom circuit, era palettes, road/barrier geometry, portals.
- `src/world.js` — per-era scenery, clearance-checked placement, props, water pools.
- `src/car.js` — car mesh, wheels, brake lights, nitro flames, underglow.
- `src/physics.js` — arcade player physics and AI rivals.
- `src/materials.js` — procedural noise, texture generators, SSS and Fresnel shader hooks.
- `src/water.js` — planar reflection + caustics water shader.
- `src/audio.js` — WebAudio engine, drift, portal, crash, and countdown sounds.
