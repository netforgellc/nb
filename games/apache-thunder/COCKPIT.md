# Apache Thunder · Cockpit flight

Design agreed for a private desktop proof. The existing campaign stays one game. Every desktop map starts overhead until this computer has chosen a view. The first parked launch shows a centered, clickable panel with 1 Overhead, 2 Cockpit and the V shortcut. Keep the pointer free while it is open; takeoff without a choice remembers Overhead. Later launches use the remembered view and skip the card. V switches during flight with a one-second move over the tail, reversed on the way out, ending on the live overhead camera. Reduce motion switches instantly. Phones stay overhead. No changes to touch play, saves, objectives, lives, rewards or enemy rules.

## The flight

Skim the ground on terrain following. Hold Shift above a ridge, find a truck in a stabilized daylight or thermal sight, slide sideways while keeping the gun on it, then release Shift to sink behind cover. Fly to a pickup, slow down and center it by hand with the downward camera. Take the load home as usual. Radar shows nearby contacts subject to the existing sensors; directional warnings cover things out of sight. Terrain still blocks sight and rounds.

| Desktop control | Action |
|---|---|
| V | Toggle overhead / cockpit. Preserve motion, altitude, damage, ammunition, cargo, mission and time. Keep the old movement direction until movement keys change. |
| WASD / mouse | Move relative to the nose in cockpit, world axes overhead. Sight moves across the center of the glass first; the nose follows with smooth acceleration and braking. Keep swiping for a sustained turn. Excess movement past the limit is discarded. Aim for about 1.4 s per sustained 180° reversal in both desktop views; no overshoot. Bank and pitch the view with the aircraft. Only the gunner sight is stabilized. |
| Shift / B | Hold to rise above automatic clearance in either view, release to settle. Boost moves to B. Normal landing and pickup need low flight [assumed]. |
| Left / right / middle mouse | Left fires the cannon. Right fires rockets unless missiles are selected, then it launches only on a completed lock. Middle also launches selected missiles. Rockets require nose alignment. |
| Space / X / Q / F / G | Selected weapon (initially cannon), rockets, launch selected missiles, flares, drop. |
| Wheel / 1–3 | Cycle loaded weapons, or select one directly. |
| 3, then aim | Select missiles. The crosshair acquires a visible target without firing. A fresh launch press is required after lock; an early press is never queued. A completed lock tolerates 0.35 seconds off target if still visible and in range. Higher-tier second targets get a separate bracket. Touch/console launch controls are unchanged. |
| E / T | Toggle full-screen stabilized magnified gunner sight / toggle daylight and thermal in that sight. Keep strafing. No target memory, automatic tracking or new lead cue. |
| Hold panel key [assumed: C] | Glance down and free a cursor; keep heading and WASD, no time slowdown, block mouse fire. Release for immediate aiming. Radar range, map, objective selection, weapon selection/readiness, ammo and flares work from panel. Keep keyboard alternatives. |
| Tab / Esc | Existing operations map / pause. Preserve exit and resume. |

## From the seat

Balanced A framing normally; glance down toward C (full panel) during interaction and winching. Start with a simple 3D canopy and working screens, not final art. Heading, speed, ground clearance, reticle and readiness stay readable against sand. Radar/map and weapons occupy separate screens. On a slow pickup approach automatically show the downward view with centering and drift cues; the player lines up, existing winch handles lift. Keep a threat cue available. Avoid an automatic camera swing during a combat pass [assumed].

Use existing text co-pilot with short threat bearings and rescue corrections, directional warning tones, muffled exterior sounds and rotor vibration. Respect volume and reduced motion [assumed: limit bank and remove vibration]. No recorded dialogue, hands, damage overlays, startup checklist or new failures. On shootdown show warning and first spin inside, cut outside for the existing crash, restore preferred view at respawn.

## Desert Coast campaign pass

`?flight=campaign` opens Desert Coast on the normal operations map, using regular campaign saves on the private test origin. Choose a job, Fly, and launch from the pad. The campaign and test drills use the same desktop handling. In gunner view the stabilized optic looks along the sight within the same limits; the aircraft follows. Keep the existing bank, touch controls, loadout screens and automatic touchdown.

- Keep a small home bearing alongside mission steering, distance and the current action. No gates or permanent vehicle labels. Identify a visible contact briefly on a sight sweep. No automatic target tracking.
- Mark a nearby visible pickup on approach, then hand off to the downward camera. Show drift and pad centering on return. Show actual repair, ammo, fuel and passenger states. Confirm saves only after a successful campaign write, never during a drill.
- Warship: show the current phase, count and escape timer where applicable. Identify vulnerable parts under the sight, not a field of pins. Warn when the ship's deck masks a shot.
- First review target: finish the normal coast from base to warship. Other campaigns have not been tuned for cockpit play yet.

## Vertical handling

Desktop windshield pitch stops at 22° down and 15° up, including acceleration dip, cruise trim and braking. The sight leads by up to 8° down or 10° up before the nose follows. Movement shifts both. After four idle seconds, ease back over two seconds to 5° below level plus motion trim. Hold while firing, sighted on a target, acquiring a lock or using C, E or L. No flight-height input comes from the mouse.

E opens the independently stabilized sensor (85° down to 25° up) and restores prior windshield pitch on exit. Outside the vertical weapon arc, GUN ONLY inhibits rockets and missile acquisition. No change to yaw, banking, terrain following, touch or overhead firing.

## Interior art pass

One modeled seat. Keep the forward framing, bank and yaw tuning. C leans toward the screens for clicks; L plus mouse looks around without steering or firing. Release L to return to the sight. Look down for the stick, pedals and consoles, sideways for the fitted stores. No pilot body. Main screens stay left map/down camera, right weapons. Amber annunciator handles mission, range and pad service. The optics retain deadlines, not routine messages. Acknowledge MASTER CAUTION with C and a click; the active lamp stays lit and new alerts sound again. Hit shudder and brief screen interference respect reduced motion. The cockpit uses longer-range scenery without changing engagement rules.

## Playable proof

Open `?flight=convoy`, `?flight=ridge` or `?flight=rescue` from the game root. H returns from flight to the drill picker. Each drill starts fresh with four flares; convoy and ridge also have boost, while rescue keeps the standard engine for hover testing. C holds the live panel. Keyboard equivalents: 1–3 select weapons, N toggles map/radar, Z changes range, J selects the next available job. The belly camera replaces the map on slow approaches. The first-pass panel and thermal shading are provisional; review banking, aiming, visibility and sound on a desktop before the art pass.

## Proof and release gates

1. Private Desert Coast flight: one-key switch, FPS aim, banking, pop up, gun versus rockets. Offer repeatable convoy, ridge and rescue starts isolated from campaign saves [assumed].
2. Test the stabilized sight, thermal visibility, radar, live panel and downward camera in those flights. Use shared simulation and renderer; derive aim from the view ray, not an overhead ground cursor. Keep HUD and cockpit out of sensor feeds. Tune angles, zoom and rise by play [assumed].
3. Stop for desktop flight feedback. Can you keep a truck in sight in a bank, duck out of view, and line up a pickup without switching overhead? Does switching mid-strafe preserve intent? Check real hardware frame rate and comfort before commissioning detailed cockpit art or final sound. Check browser focus, live panel input and crash recovery.
4. Before release test every campaign environment, progression, old saves, touch regression, pause/help and controls, high terrain, night, ship and heavy cargo. No publishing as part of this proof.