# Monitor Mount Lab

An interactive 3D CAD-style web studio for planning ergonomic multi-monitor setups and articulated wall or desk-clamp monitor arms.

Design your exact desk, wall, displays, and monitor arms in real time—complete with 3D transform gizmos, live analytical inverse kinematics (IK), 3D reach envelopes, exact OBB clearance measurements, and portable JSON import/export.

![Monitor Mount Lab 3D Workspace](docs/screenshots/workspace-overview.png)

## Visual Overview

| Articulated Arms & 3D Reach Envelopes | Top-Down Orthographic Clearances & Templates |
| --- | --- |
| ![Articulated monitor arms with 3D reach envelopes](docs/screenshots/arm-reach-envelope.png) | ![Ultrawide and vertical side setup in top view with dimension overlays](docs/screenshots/ultrawide-top-view.png) |

## Features

- **Arbitrary Multi-Monitor Modeling:** Add, edit, and remove any number of displays with custom dimensions (width, height, body thickness, bezel, VESA mount offset, accent color) or start from quick presets (`24" 16:9`, `27" 16:9`, `32" 16:9`, `34" Ultrawide`, `49" Super-Ultrawide`).
- **Articulated Wall & Desk-Clamp Arms:** Configure wall-mounted or rear-edge desk-clamp arms with custom link lengths (`L1`, `L2`, standoff/post height, head offset) and joint limits (base swivel, elbow swivel, gas elevation, head yaw/pitch/roll).
- **Live Analytical IK & Reach Envelopes:** Attach any arm to a display and watch the articulated arm solve in real time as you move or rotate screens. Toggle **Reach** in the viewport to visualize each arm's 3D horizontal and vertical reach envelope.
- **Exact 3D Clearance & Collision Diagnostics:** Uses oriented bounding box (OBB) Separating Axis Theorem (SAT) and closest-segment math to compute physical 3D screen-to-screen gaps, orthographic projected gaps, wall/desk/shelf clearances, and viewer facing error.
- **Multi-Layout Workspace & Starter Templates:** Switch between saved ergonomic arrangements (*Dual Horizontal*, *Main + Vertical Side*, *Stacked*, *Ultrawide + Side*), duplicate or rename custom layouts, and undo/redo up to 100 steps (`Ctrl+Z` / `Ctrl+Shift+Z`).
- **CAD-Grade Viewport UX:** Isometric, Front, Top, and Side camera presets; `W` (Move) / `E` (Rotate) transform gizmos with optional `1 cm / 5°` snapping and World/Local axes; passive contextual SVG dimension overlays; and automatic wall/shelf ghosting when orbiting behind obstructions.
- **Local Autosave & Portable JSON:** Projects autosave to browser `localStorage` and export/import cleanly as validated JSON.

## Quick Start

Requires **Node.js 20+** and a WebGL-capable browser.

```bash
npm install
npm run dev
```

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the local Vite development server |
| `npm run build` | Type-check (`tsc --noEmit`) and build static assets for production |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run ESLint across TypeScript and React sources |
| `npm test` | Run the Vitest unit test suite |

## User Guide

1. **Choose a Starter Template or Configure Your Room:** Open the **Room** tab to pick a starter template (*Dual Horizontal*, *Main + Vertical Side*, *Stacked*, or *Ultrawide + Side*) and enter your desk width, depth, height, wall clearance, optional overhead shelf, and seated eye reference.
2. **Customize Monitors:** In the **Monitors** tab, add displays from presets or fine-tune exact dimensions and VESA offsets. Click any display in the 3D scene to select it, then press `W` to move or `E` to rotate with the 3D gizmo, or use **Aim at eye** to angle it toward your seated position.
3. **Configure Monitor Arms:** In the **Arms** tab, add wall mounts or desk clamps, set anchor positions, link lengths, and joint limits, and bind each arm to a display. Toggle **Reach** in the top-left viewport bar to verify that every layout stays inside the arm's reach envelope.
4. **Inspect & Export:** Open the **Inspect** tab to review live 3D clearances, arm reach diagnostics, and coordinate tables. Click **Export** in the top-right header to save a portable `.json` backup or share your setup.

## Architecture & Geometry

- **Coordinate System:**
  - Editor & UI display: **centimeters** and **degrees** (`X` right from desk left edge, `Y` depth forward from the wall plane, `Z` height up from the floor).
  - Physical measurement & kinematics kernel (`src/core/measurements.ts`, `src/core/armSolver.ts`, `src/core/armKinematics.ts`): **millimeters** and **radians**, decoupled from Three.js rendering.
- **Core Modules:**
  - `src/core/types.ts` & `src/core/presets.ts` — Parametric project schema, monitor/arm presets, and starter templates.
  - `src/core/editor.ts` — VESA-pivoted transforms, Euler `YXZ` pose helpers, eye-aiming math, and strict JSON validation.
  - `src/core/armSolver.ts` — Analytical 2-link planar + gas elevation inverse kinematics solver with branch selection, wall-interference checks, and joint-limit diagnostics.
  - `src/core/measurements.ts` — 3D OBB clearance (SAT + closest edge/corner pairs), 2D convex-hull projected clearances, and room boundary checks.
  - `src/core/measurementDisplay.ts` & `src/core/measurementPlacement.ts` — Contextual dimension selection and non-overlapping screen-space label placement.

## Tech Stack

- **React 19** + **TypeScript 5**
- **Three.js** + **React Three Fiber** + **@react-three/drei**
- **Vite 6** + **Vitest** + **ESLint 9**

## Contributing

Contributions are welcome! Please ensure `npm run lint`, `npm test`, and `npm run build` all pass cleanly before opening a pull request.

## Safety Disclaimer

> **Planning tool only — not certified engineering or drilling instructions.**
>
> Monitor Mount Lab models simplified rectangular display enclosures and idealized articulated arm kinematics. Real-world hardware tolerances, VESA recess geometry, cable bend radii, spring tension under load, wall construction (studs, drywall, masonry), and anchor load ratings are **not** certified by this software. Always verify physical measurements, clearances, and structural wall anchors with manufacturer documentation before drilling or mounting equipment.

## License

[MIT](LICENSE)
