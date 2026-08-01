const MATERIALS_DATABASE = [
  { id: 'custom', name: 'Custom', sigmaAdm: 0, sigmaCAdm: 0, elasticModulus: 0, poisson: 0 },
  { id: 'sae1020', name: 'SAE 1020 Steel (Annealed)', sigmaAdm: 140, sigmaCAdm: 420, elasticModulus: 205, poisson: 0.29 },
  { id: 'sae1045', name: 'SAE 1045 Steel (Normalized)', sigmaAdm: 210, sigmaCAdm: 550, elasticModulus: 205, poisson: 0.29 },
  { id: 'sae4140', name: 'SAE 4140 Steel (Quenched & Tempered)', sigmaAdm: 320, sigmaCAdm: 750, elasticModulus: 205, poisson: 0.29 },
  { id: 'sae4340', name: 'SAE 4340 Steel (High Strength)', sigmaAdm: 400, sigmaCAdm: 900, elasticModulus: 205, poisson: 0.29 },
  { id: 'fundicion20', name: 'Gray Cast Iron Class 20', sigmaAdm: 55, sigmaCAdm: 180, elasticModulus: 100, poisson: 0.26 },
  { id: 'fundicion40', name: 'Gray Cast Iron Class 40', sigmaAdm: 95, sigmaCAdm: 260, elasticModulus: 110, poisson: 0.26 },
  { id: 'bronce', name: 'Gear Bronze (C90700)', sigmaAdm: 85, sigmaCAdm: 200, elasticModulus: 110, poisson: 0.34 },
  { id: 'nylon', name: 'Nylon 6/6 (Plastic)', sigmaAdm: 40, sigmaCAdm: 60, elasticModulus: 3, poisson: 0.40 }
];

const HP_TO_KW = 0.7457;

function toKilowatts(power, powerType) {
  return powerType === 'HP' ? power * HP_TO_KW : power;
}

// AGMA Application Factors (Ka) — simplified lookup
// Rows: power source type, Columns: driven machine type
const AGMA_KA_TABLE = {
  uniform:     { uniform: 1.00, lightShock: 1.25, moderateShock: 1.50, heavyShock: 1.75 },
  lightShock:  { uniform: 1.10, lightShock: 1.35, moderateShock: 1.60, heavyShock: 1.85 },
  moderateShock: { uniform: 1.25, lightShock: 1.50, moderateShock: 1.75, heavyShock: 2.00 },
  heavyShock:  { uniform: 1.50, lightShock: 1.75, moderateShock: 2.00, heavyShock: 2.25 }
};

// AGMA Quality number → Kv calculation constants
// Qv range: 3 (lowest precision) to 12 (highest precision)
function calculateAGMA_Kv(vt, Qv) {
  if (!Number.isFinite(vt) || vt < 0) {
    throw new Error('Tangential velocity must be a finite value >= 0 m/s');
  }
  const Qv_clamped = Math.max(3, Math.min(12, Qv));
  const B = (12 - Qv_clamped) ** (2 / 3) / 4;
  const A = 50 + 56 * (1 - B);

  if (vt < 2) {
    return 1.0;
  }

  // Simplified AGMA-style dynamic factor in SI units (vt in m/s).
  return Math.max(1.0, (A + Math.sqrt(200 * vt)) / A);
}

// AGMA Size Factor (Ks) — simplified
function calculateAGMA_Ks(m) {
  if (!Number.isFinite(m) || m <= 0) {
    throw new Error('Module m must be > 0 to compute AGMA Ks');
  }

  if (m <= 5) {
    return 1.0;
  }

  // Conservative size effect for larger modules.
  const ks = 1 + 0.02 * (m - 5);
  return Math.min(1.4, ks);
}

// AGMA Load Distribution Factor (Km) — simplified
function calculateAGMA_Km(b, mountingPrecision, shaftSupportFactor = 1.0) {
  if (!Number.isFinite(b) || b <= 0) {
    throw new Error('Face width b must be > 0 to compute AGMA Km');
  }

  const Cmc = mountingPrecision === 'high' ? 0.5 : mountingPrecision === 'medium' ? 0.8 : 1.0;
  const Cpf = b <= 25 ? b / (10 * 25.4) - 0.025 : b / (10 * 25.4) - 0.0375;
  const Cpm = Math.max(0.8, Math.min(1.3, shaftSupportFactor));
  const Cma = mountingPrecision === 'high' ? 0.12 : mountingPrecision === 'medium' ? 0.18 : 0.25;
  const Ce = 0.1;
  const km = 1 + Cmc * (Cpf * Cpm + Cma * Ce);
  return Math.max(1.0, km);
}

// AGMA Rim Thickness Factor (Kb) — simplified using rim-thickness ratio.
// ratio = rimThickness / toothHeight; typical robust rims ratio >= 1.2 => Kb ~= 1.0
function calculateAGMA_Kb(rimThicknessRatio) {
  if (!Number.isFinite(rimThicknessRatio) || rimThicknessRatio <= 0) {
    throw new Error('Rim thickness ratio must be > 0 to compute AGMA Kb');
  }

  if (rimThicknessRatio >= 1.2) {
    return 1.0;
  }
  if (rimThicknessRatio <= 0.5) {
    return 1.35;
  }

  const t = (1.2 - rimThicknessRatio) / (1.2 - 0.5);
  return 1.0 + 0.35 * t;
}

// AGMA Geometry Factor Yj — simplified approximation based on N and phi
function calculateAGMA_Yj(N, phi) {
  const YJ_TABLE_20 = [
    { n: 12, yj: 0.245 },
    { n: 16, yj: 0.285 },
    { n: 20, yj: 0.310 },
    { n: 25, yj: 0.330 },
    { n: 30, yj: 0.345 },
    { n: 40, yj: 0.365 },
    { n: 60, yj: 0.390 },
    { n: 80, yj: 0.405 },
    { n: 100, yj: 0.415 },
    { n: 150, yj: 0.430 },
    { n: 200, yj: 0.440 }
  ];

  const YJ_TABLE_145 = [
    { n: 12, yj: 0.215 },
    { n: 16, yj: 0.250 },
    { n: 20, yj: 0.275 },
    { n: 25, yj: 0.295 },
    { n: 30, yj: 0.312 },
    { n: 40, yj: 0.335 },
    { n: 60, yj: 0.360 },
    { n: 80, yj: 0.375 },
    { n: 100, yj: 0.385 },
    { n: 150, yj: 0.400 },
    { n: 200, yj: 0.410 }
  ];

  const table = phi === 14.5 ? YJ_TABLE_145 : YJ_TABLE_20;
  const n = Math.max(table[0].n, Math.min(table[table.length - 1].n, N));

  for (let i = 0; i < table.length; i++) {
    if (table[i].n === n) {
      return table[i].yj;
    }
  }

  for (let i = 0; i < table.length - 1; i++) {
    const left = table[i];
    const right = table[i + 1];
    if (n > left.n && n < right.n) {
      const ratio = (n - left.n) / (right.n - left.n);
      return left.yj + ratio * (right.yj - left.yj);
    }
  }

  throw new Error('Unable to interpolate AGMA Yj factor');
}

// AGMA Elastic Coefficient Cp (MPa^0.5)
// Based on material properties of pinion and gear
function calculateAGMA_Cp(E1, v1, E2, v2) {
  if (!Number.isFinite(E1) || !Number.isFinite(E2) || E1 <= 0 || E2 <= 0) {
    throw new Error('Elastic modulus must be > 0 for AGMA contact stress calculation');
  }
  const denom = Math.PI * ((1 - v1 * v1) / E1 + (1 - v2 * v2) / E2);
  if (!Number.isFinite(denom) || denom <= 0) {
    throw new Error('Invalid Cp denominator from material properties');
  }
  return Math.sqrt(1 / denom);
}

// AGMA Surface Geometry Factor I — simplified
function calculateAGMA_I(u, phi) {
  // u = gear ratio (N2/N1 >= 1)
  const phiRad = phi * Math.PI / 180;
  const mG = Math.max(1, u);
  return (Math.sin(phiRad) * Math.cos(phiRad) / 2) * (mG / (mG + 1));
}