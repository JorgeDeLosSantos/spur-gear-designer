# GearLab CAD - Formulas, Assumptions, and Limits

## Scope
This app provides pre-design checks for external spur gears using:
- Lewis bending method (simplified)
- AGMA-style bending and contact stress model (simplified)

The output is intended for early-stage sizing and comparison, not final production release.

## Units
- Power: kW (or HP converted to kW)
- Speed: rpm
- Module: mm
- Diameters: mm
- Face width: mm
- Stress: MPa
- Torque: N*m
- Tangential velocity: m/s
- Tangential force: N

## Core Geometry
Given module m and teeth N:
- Pitch diameter: d = m * N
- Outside diameter: da = d + 2m
- Root diameter: df = d - 2.5m
- Circular pitch: p = pi * m

## Power and Kinematics
- kW conversion: P_kW = P_HP * 0.7457
- Torque: T = 9549.3 * P_kW / rpm
- Pitch-line speed: vt = pi * d * rpm / 60000
- Tangential force: Ft = (P_kW * 1000) / vt

## Lewis Bending
- Form factor Y:
  - phi = 20 deg: Y = 0.484 - 2.87/N
  - phi = 14.5 deg: Y = 0.39 - 2.15/N
- Bending stress: sigma_b = Ft / (b * m * Y)
- Bending safety factor: FS_b = sigma_adm / sigma_b

## AGMA-Style Bending and Contact
### Factors
- Ka: application factor from matrix (source/driven machine type)
- Kv: dynamic factor (quality-dependent simplified expression)
- Ks: size factor
- Km: load distribution factor
- Kb: rim thickness factor
- Yj: geometry factor from tabulated interpolation
- Cp: elastic coefficient from E and Poisson ratio
- I: surface geometry factor (external gears)

### Bending
- sigma_b = Ft * Ka * Kv * Ks * Km * Kb / (b * m * Yj)
- FS_b = sigma_adm / sigma_b

### Contact
- sigma_c = Cp * sqrt(Ft * Ka * Kv * Ks * Km / (b * d * I))
- FS_c = sigma_c_adm / sigma_c

### Limiting criterion
- Limiting FS: min(FS_b, FS_c)
- Limiting mode: bending if FS_b <= FS_c, otherwise contact

## AGMA Factor Modes
### Auto mode
- Ks estimated from module trend (bounded)
- Km estimated from mounting precision + shaft support factor
- Kb estimated from rim thickness ratio

### Manual mode
User directly provides:
- manualKs
- manualKm
- manualKb

## Input Validation Rules
- power > 0
- rpm > 0
- m > 0
- N >= 12
- b > 0
- sigmaAdm > 0
- phi in {14.5, 20}
- AGMA: gearRatio >= 1, targetFS >= 1
- Under-cut risk guard:
  - phi = 20 deg: N < 18 requires explicit acceptance
  - phi = 14.5 deg: N < 32 requires explicit acceptance

## Numerical Safeguards
The engine invalidates the result when a required value is:
- non-finite
- non-positive where physically required
- structurally inconsistent (for example invalid Cp denominator)

Invalid results return:
- isValid = false
- isSafe = false
- diagnostic errorMessage

## Known Simplifications
- External spur gears only
- No helical gearing model
- No internal gears model
- No profile shift/correction model
- Material allowables are database values and should be validated for your standard/process
- AGMA factors are simplified and intended for pre-design only

## Recommended Engineering Workflow
1. Use this app for concept sizing and trade-offs.
2. Keep factor mode Auto unless you have validated manual factors.
3. Use saved iterations and sensitivity ranking to prioritize design moves.
4. Validate finalists with detailed standard-compliant tools and full manufacturing constraints.
