# *星潮 · Starry Tide* — Autonomous Multi-Agent Evolution Ledger

> Repository: `https://github.com/xing4-go/sea-game-`
> Workflow: **Scorer (`game-scorer`) → Builder (`game-builder`) → Auditor (`game-auditor`)** (strict approval gate: `>= 88/100` overall AND `>= 17/20` per dimension, `0` blocking defects)
> Cadence: Autonomous 20-minute nightly evolution rounds with atomic, traceable Git commits.

---

## Round 0 — Baseline Recovery Checkpoint
- **Timestamp**: `2026-12-20 03:05 +08:00`
- **Commit**: `fc46455` (`chore(checkpoint): preserve pre-evolution collision, chart, and pilot baseline`)
- **Verification**: `5 / 5` tests passing (`collision.test.js`), `vite build` 0 errors.
- **Rollback**: `git checkout fc46455` (restores exact pre-evolution state).

---

## Round 1 — 5-Chapter Starlight Route Choreography, Hydrodynamics, Proactive 8-Way Pilot & Relic Sanctuary Modeling
- **Timestamp**: `2026-12-20 03:33 +08:00`
- **Baseline Commit**: `fc46455`
- **Scorer Pre-Round Assessment (`game-scorer`)**: **47 / 100** (Rejected Baseline)
  - Modeling: `12 / 20` | Motion: `9 / 20` | Routes: `8 / 20` | Pilot & Polish: `10 / 20` | Engineering: `8 / 20`
- **Auditor Pass 1 (`game-auditor`)**: **85 / 100 — REJECTED**
  - Caught 2 blocking defects in `src/pilot.js` (periodic `0.35s` LOS replan resetting `stall=0` and starving `pickClearDepth()` recovery; fixed-size binary heap lacking indexed `decreaseKey` risking overflow) + 4 polish issues (frame-rate dependent sanctuary blend/spin, swapped fish pitch/roll axes, outward diver turn banking, rotated obstacle bounds & `prowShoal` angle sign + mangrove stilt visual depth).
- **Auditor Pass 2 (`game-auditor`)**: **95 / 100 — APPROVED (+48 pts)**
  - Modeling: `19 / 20` | Motion: `19 / 20` | Routes: `19 / 20` | Pilot & Polish: `19 / 20` | Engineering: `19 / 20` | Blocking Defects: `0`

### Key Architectural & Gameplay Upgrades
1. **Deterministic World & Single-Source Route Registry (`src/rng.js`, `src/routes.js`, `src/collision.js`)**:
   - Deterministic Mulberry32 PRNG (`createRng`, `seeded`) replaces all unseeded `Math.random()` obstacle placements across `world.js`, `seabed.js`, `trail.js`, and `life.js`.
   - Shared obstacle layout registry guarantees 100% visual-to-collider parity and Node headless testability (`world.js` & `animals.js` DOM-guarded).
   - Eliminated per-frame heap allocations across `main.js`, `life.js`, `trail.js`, `collision.js`, `chart.js`, and `animals.js`.
   - Aligned underwater diver seabed floor clamp with `ground(x, z) - zone.depth - 3` (matching minimap soundings).
2. **Bespoke 5-Chapter Starlight & Hairpin-Free Underwater Routes (`src/routes.js`, `src/biomes.js`, `src/trail.js`, `src/main.js`, `src/chart.js`)**:
   - Designed 5 biome-choreographed 10-star surface constellations and 5 smooth progressive 15-pearl underwater CatmullRom trails leading cleanly into chapter-specific Relic Sanctuaries (zero 150°–180° hairpin U-turns; max pearl turn angle `11.16°–36.56° < 55°`).
   - Verified minimum surface obstacle clearance `3.52m–8.28m (>= 3.2m)`, underwater clearance `2.21m–7.16m (>= 1.8m)`, and seabed floor clearance `3.18m–3.47m (>= 1.2m)` across all 5 chapters.
   - Ordered star target stability with `2.9m` free-roam star pickup, active-star orbital halo & pulsing highlight, pooled 120-mote 3D Constellation Shimmer Ribbon, and dashed golden constellation polyline on the minimap.
3. **2D Sailboat Hydrodynamics, 3D Diving Kinematics & Wildlife Locomotion (`src/kinematics.js`, `src/motion.js`, `src/animals.js`)**:
   - Hull-local forward/lateral decomposition preserves carving leeway and tangential wall-sliding momentum across frames; caps reverse speed at `-3.2 m/s` with responsive braking and coasting wave-surge response.
   - Fluid 3D diving adds smooth braking & back-paddle (`-1.5 m/s`), camera pitch-coupled forward glide, calm neutral buoyancy (eliminating forced idle sink at `depth < 4`), inward turn banking, and fin-kick cadence synchronization.
   - Upgraded green sea turtle (asymmetric power-stroke + hydro-glide), fish shoals (zero-alloc velocity steering, avoidance, roll/pitch banking), and humpback whale (smooth heading/pitch/roll turn toward sonar target).
4. **Proactive 8-Way Octile Autopilot & Sensory Polish (`src/pilot.js`, `src/main.js`, `index.html`)**:
   - Upgraded `pilot.js` with clamped grid bounds (`[-52,52] × [-53,38]`), proactive LOS corridor detection before collision, O(log N) indexed binary min-heap 8-way octile A* with corner-clipping guard and soft obstacle-proximity cost buffer, terminal-preserving string-pulling, and reliable stall/vertical-depth recovery (`pickClearDepth()`).
   - Added pooled 220-particle 3D collection & awakening bursts, harmonic maritime chimes / awakening chord arpeggio / frequency-swept sonar ping, and updated HUD controls (`F`, `R`, `B`).
5. **5-Chapter Landmarks & Monumental Seabed Relic Sanctuary (`src/world.js`, `src/main.js`)**:
   - Ch.I spread harbour village + rotating volumetric lighthouse beam; Ch.II playable sculpted emerald islets + navigable natural stone sea-arch; Ch.III amber stilt harbour lanterns extending to seabed; Ch.IV pelagic tilted wreck prow/mast, sea stacks, and blinking storm buoys; Ch.V towering obsidian star-monoliths with glowing runes & broken star-arches.
   - Replaced bare octahedron relic with a 3-tier **Ancient Star-Astrolabe Relic Sanctuary** (6 progressive rune obelisks, 2 dt-independent counter-rotating gimbal rings, crystal core + volumetric beacon pillar with full awakening flare) and soft radial underwater dust particles.

### Verification & Rollback
- **Automated Tests**: `npm test` (`node --test`) — **24 / 24 passed, 0 failed** (`collision.test.js` 5 + `evolution.test.js` 19).
- **Production Build**: `npm run build` (`vite build`) — **24 modules transformed, 0 errors**.
- **Rollback**: `git revert HEAD` (reverts Round 1 cleanly back to checkpoint `fc46455`).

---

## Upcoming Nightly Evolution Roadmap (For Next 20-Minute Rounds)
- **Round 2 — Dynamic Wind-Sail Physics, Spatial Audio Soundscape & Creature Ecology**:
  - True wind vector field per biome affecting sail billow angle, point-of-sail speed bonus (reaching vs close-hauled), dynamic windward heel, and subtle wind-vane indicator on the chart.
  - Procedural WebAudio ambient ocean swell, underwater filtered low-pass ambience, spatialized whale song harmonics, and wooden hull creak/spray hiss synced to `buoyancy` slam intensity.
  - Richer underwater ecology: manta rays banking gracefully through kelp/wreck corridors, jellyfish bioluminescent pulse waves reactive to sonar `R`, turtle/fish obstacle avoidance, and interactive journal specimen discovery effects.
- **Round 3 — Van Gogh Impasto Underwater Caustics, Dynamic Weather/Swell & Visual Narrative**:
  - Animated Van Gogh swirl-caustic light projection on reefs, wreck timbers, and diver; depth-graded bioluminescent plankton currents; chapter-opening poetic vignette transitions and enhanced boat wake foam/lantern reflections on waves.
- **Round 4 — Vessel & Diver Detailed Articulation, Camera Cinematography & End-to-End Playthrough Simulation**:
  - Enhanced sailboat rigging/rudder/tiller animation responding to `turn`, diver hand/head tracking toward nearby stars/creatures, dynamic cinematic framing during Vortex entry & Relic awakening, and headless full-chapter 5-stage autopilot soak test.

---

## Phase 1 (Controls) + Modeling Round M1 — Mouse/Snorkeling Control Overhaul & Submarine/Diver/Sailboat Realism
- **Timestamp**: `2026-12-20 11:45 +08:00`
- **Pre-Evolution Checkpoint**: `dce47c6` (`chore(checkpoint): save submarine, abyss lighting, and encounter baseline`)
- **Phase 1 Controls Commit**: `ecab7b0` (**96 / 100 · APPROVED**, `47 / 47` tests) — Pointer-lock free-look + left-drag fallback, normalized mouse-wheel buoyancy trim, human diver slowed (`3.1 -> 1.85 m/s`), crisp directional response & release arrest, fixed shallow-water snorkeling camera ceiling trap, aim reticle.
- **Round M1 Scorer Baseline**: **40 / 100** (`modeling: 7, sub_motion: 6, diver: 6, sailboat: 9, engineering: 12`)
- **Round M1 Auditor Pass 1**: **82 / 100 · REJECTED** (caught inverted submarine rudder/hydroplane signs, cockpit dial/glare-shield clipping, diver eye-through-visor clipping + gap, Fresnel `gl_FrontFacing`, jib tacking pop, mainsheet overhang)
- **Round M1 Auditor Pass 2**: **94 / 100 · APPROVED (+54 pts)** (`modeling: 19, sub_motion: 19, diver: 18, sailboat: 19, engineering: 19`, `0` blocking defects)
  - Shared multi-tier PBR baker & Fresnel glass shader (`src/craft.js`), sculpted pressure-hull submarine with transparent acrylic bow dome + illuminated interior cockpit/pilot/console + hollow Kort nozzles + pitch-gimbaled differential-RPM thrusters + articulating hydroplanes/rudder + twin manipulators (`src/vehicles.js`), anatomical wetsuit diver with BCD/tank/Fresnel visor/J-tube snorkel/2-segment elastic fins (`src/motion.js`), parametric lofted sailboat hull + boom/jib/rigging/pennant (`src/world.js`) + 2-bone elbow IK helmsman (`src/vehicles.js`).
  - Verified **51 / 51 tests passed** (`modeling.test.js` added), `vite build` 0 errors, draw calls `<= 17` per hero asset.

---

## Modeling Round M2 — Marine Creatures Anatomical Realism (All 10 Species)
- **Timestamp**: `2026-12-20 12:25 +08:00`
- **Previous Commit**: `a35579e` (Round M1)
- **Round M2 Scorer Baseline**: **34 / 100** (`modeling: 5, motion: 5, routes: 8, pilot_polish: 6, engineering: 10`)
- **Round M2 Auditor Pass 1**: **83 / 100 · REJECTED** (caught 3 GLSL ES 3.00 inverted `smoothstep(edge0 > edge1)` UB sites, whale torso-to-peduncle uncapped seam mismatch, whale & turtle eyes buried inside head geometry, plus school literal hoist & seahorse dorsal fin root)
- **Round M2 Auditor Pass 2**: **95 / 100 · APPROVED (+61 pts)** (`modeling: 19, motion: 19, routes: 19, pilot_polish: 19, engineering: 19`, `0` blocking defects)
  - Added organic PBR tiers (`skin`, `keratin`, `scales`) in `src/craft.js`.
  - **Humpback Whale** (`src/animals.js`): Lofted 36×28 torso with 18 ventral rorqual throat pleats, rostral/mandibular tubercles, blowholes, falcate dorsal hump, shoulder-pivoted cambered pectoral flippers, watertight dome-capped 3-segment peduncle→tailMid→crescent notched flukes propagating a phase-lagged wave, proud visible eyes/brows, 6 draw calls, exact `matrixWorld` probe parity.
  - **Green Sea Turtle** (`src/animals.js`): Voronoi-sculpted hexagonal vertebral/costal/marginal carapace scutes + creamy plastron, wrinkled neck/beaked head with proud bilateral eyes & eyelids, shoulder-pivoted feathering front flippers + rear rudder flippers, 6 draw calls.
  - **Manta Ray & Golden Jellyfish** (`src/life.js`): Closed 3D double-surface cambered hydrofoil manta wing with dorsal chevrons + creamy ventral 5-pair gill slits, curled cephalic horn lobes, tapered whip tail (2 draw calls/ray); abyss-safe Fresnel `MeshStandardMaterial` scalloped jellyfish bell + 4-lobed horseshoe gonads + 4 broad spiraled ruffled oral ribbons + 20 fine marginal tentacles with out-of-phase sway.
  - **Seahorse, Horizontal Leafy Seadragon, 4 Fish Species & 10 Naturalist Plates** (`src/animals.js`): Distinct upright 18-ring armored seahorse vs horizontal sleek seadragon with 16 branching 3D kelp-leaf appendages (bilateral eyes, 2 draw calls each); 1-draw-call `InstancedMesh` `MeshStandardMaterial` fish with all 6 3D fins, `gl_InstanceID` wave, species morphs & glowing emissive lanternfish photophores; 10 bespoke 2D field-guide canvas plates.
  - Verified **56 / 56 tests passed** (including GLSL `smoothstep`, whale seam continuity, and eye protrusion assertions), `vite build` 0 errors.

---

## Modeling Round M3 — Mangrove Forest Ecosystem, Sunken Galleon Wreck, Reef Flora & Relic Sanctuary Masonry
- **Timestamp**: `2026-12-20 12:52 +08:00`
- **Previous Commit**: `60587ac` (Round M2)
- **Round M3 Scorer Baseline**: **37 / 100** (`mangrove: 6, wreck: 5, reefs_kelp_vents: 8, sanctuary_harbour: 7, batching_glsl_contracts: 11`)
- **Round M3 Auditor Pass 1**: **89 / 100 · REJECTED** (caught detached wreck rudder pivoting around ship midships instead of sternpost `z=8.70`, backwards gunport cannon barrels, lighthouse beam cone apex exiting masonry 1.8m below Fresnel lantern room, plus sanctuary obelisk rune-inlay taper gap)
- **Round M3 Auditor Pass 2**: **97 / 100 · APPROVED (+60 pts)** (`mangrove: 19, wreck: 19, reefs_kelp_vents: 19, sanctuary_harbour: 20, batching_glsl_contracts: 20`, `0` blocking defects)
  - Added botanical/architectural PBR tiers (`bark`, `foliage`, `stone`, `coral`, `crystal`) in `src/craft.js`.
  - **Mangrove Forest (`src/trail.js`, `src/world.js`)**: Draw calls cut **500 → 4** (`1` baked furrowed 3-zone tidal bark + 60 hanging aerial drop-roots + 60 propagules mesh, `240` instanced intertidal barnacles, `180` instanced mudbank pneumatophores, `480` instanced 9-leaf botanical foliage sprays with breeze sway, plus `400` floating mangrove leaves/propagules in `world.js` while preserving `getSurfaceLandmarkLayout(1..4)` strictly `['kind']`).
  - **Sunken Galleon Wreck (`src/trail.js`)**: Draw calls cut **97 → 4** (curved keel, bow stempost, hinged sternpost rudder, breached continuous hull strakes, outward gunport cannons, cambered planked deck + breached hold, raised quarterdeck + companionway + balustrade + stern cabin gallery + 8-spoke Ship's Wheel + bowsprit + crow's nests + marine encrustation + swaying tattered cloth sails).
  - **Coral Reefs, Giant Kelp & Abyssal Vents (`src/life.js`, `src/seabed.js`)**: Grounded all 132 staghorn corals on `ground(x, z) - 0.08` with rounded polyp buds; added `80` brain coral domes, `65` swaying Gorgonian sea fans, `65` glowing-tip swaying sea anemones, `236` giant kelp with holdfasts/stipes/9 ruffled fronds/9 golden pneumatocyst gas bladders, `24` Ch.V basalt hydrothermal chimneys, and `48` bioluminescent crystal clusters safely clear of routes.
  - **Ancient Relic Sanctuary & Harbour (`src/world.js`)**: Zero `wireframe: true` (replaced with baked 3D gilded armillary filigree cage), carved 3-tier ashlar dais + 4 cardinal stairways + celestial deck inlay + 6 tapered rune-channel obelisks; upgraded lighthouse with Fresnel glass lantern room, rotating brass lens drum, aligned volumetric beams, iron gallery + 16 balusters; X-braced timber pier with bollards/lanterns; 30 pitched gabled coastal cottages; riveted Fresnel storm buoys.
  - Audited **all 14 custom `onBeforeCompile` shader hooks** (unique `customProgramCacheKey`, intact `#include` anchors, zero inverted `smoothstep`).
  - Verified **62 / 62 tests passed**, `vite build` 0 errors.
