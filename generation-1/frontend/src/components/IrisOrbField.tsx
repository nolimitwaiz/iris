'use client';

/**
 * Voice presence — thin re-export.
 *
 * The shipping silhouette is the radial node field (`IrisNodes`). This module keeps the
 * old import path and `OrbPhase` name so every surface that already said `IrisOrbField`
 * picks up the radial design without a call-site rewrite. Prefer importing from
 * `IrisNodes` in new code.
 */
export { IrisNodes as IrisOrbField, type OrbPhase, PHASE_LABEL } from './IrisNodes';
