/**
 * gearStandards.js
 * Multi-standard gear calculation engine.
 * Supports: Lewis (simple) and AGMA 2001-D04 (simplified).
 */

// ============================================================
// LEWIS STANDARD (existing logic, refactored)
// ============================================================
function buildInvalidResult(standard, inputs, errorMessage) {
  const isAGMA = standard === 'agma';
  return {
    standard,
    d: 0,
    da: 0,
    df: 0,
    p: 0,
    T: 0,
    vt: 0,
    Ft: 0,
    Y: 0,
    sigmaBend: 0,
    sigmaContact: isAGMA ? 0 : null,
    FS_bending: 0,
    FS_contact: isAGMA ? 0 : null,
    FtMax: 0,
    isSafe: false,
    isValid: false,
    limitingCriterion: 'invalid',
    limitingFS: 0,
    errorMessage,
    factors: isAGMA
      ? {
          Ka: 0,
          Kv: 0,
          Ks: 0,
          Km: 0,
          Kb: 0,
          Yj: 0,
          Cp: 0,
          I: 0,
          Qv: inputs?.Qv || 0,
          powerSourceType: inputs?.powerSourceType || 'uniform',
          drivenMachineType: inputs?.drivenMachineType || 'uniform',
          mountingPrecision: inputs?.mountingPrecision || 'medium',
          gearRatio: inputs?.gearRatio || 1,
          gearMaterialId: inputs?.gearMaterialId || 'sae1045',
          targetFS: inputs?.targetFS || 1.25,
          agmaFactorMode: inputs?.agmaFactorMode || 'auto',
          shaftSupportFactor: inputs?.shaftSupportFactor || 1.0,
          rimThicknessRatio: inputs?.rimThicknessRatio || 1.2,
          manualKs: inputs?.manualKs || 1.0,
          manualKm: inputs?.manualKm || 1.0,
          manualKb: inputs?.manualKb || 1.0,
          pinionMat: '-',
          gearMat: '-',
          sigmaCAdm: 0
        }
      : { Y: 0 }
  };
}

function validateCommonInputs(inputs, standard) {
  const errors = [];
  const phi = Number(inputs.phi);
  const nTeeth = Number(inputs.N);
  const allowedPhi = [14.5, 20];

  if (!Number.isFinite(inputs.power) || inputs.power <= 0) {
    errors.push('Power must be > 0');
  }
  if (!Number.isFinite(inputs.rpm) || inputs.rpm <= 0) {
    errors.push('RPM must be > 0');
  }
  if (!Number.isFinite(inputs.m) || inputs.m <= 0) {
    errors.push('Module m must be > 0');
  }
  if (!Number.isFinite(nTeeth) || nTeeth < 12) {
    errors.push('Number of teeth N must be >= 12');
  }
  if (!Number.isFinite(inputs.b) || inputs.b <= 0) {
    errors.push('Face width b must be > 0');
  }
  if (!Number.isFinite(inputs.sigmaAdm) || inputs.sigmaAdm <= 0) {
    errors.push('Allowable bending stress sigmaAdm must be > 0');
  }
  if (!allowedPhi.includes(phi)) {
    errors.push('Pressure angle phi must be 14.5 or 20 degrees');
  }

  const minWithoutUndercut = phi === 14.5 ? 32 : 18;
  if (Number.isFinite(nTeeth) && allowedPhi.includes(phi) && nTeeth < minWithoutUndercut && !inputs.allowUndercutting) {
    errors.push(`Undercutting risk detected: N must be >= ${minWithoutUndercut} for phi=${phi} unless risk is accepted`);
  }

  if (standard === 'agma') {
    if (!Number.isFinite(inputs.gearRatio) || inputs.gearRatio < 1) {
      errors.push('AGMA gear ratio must be >= 1');
    }
    if (!Number.isFinite(inputs.targetFS) || inputs.targetFS < 1) {
      errors.push('AGMA target safety factor must be >= 1');
    }
    if (!['auto', 'manual'].includes(inputs.agmaFactorMode || 'auto')) {
      errors.push('AGMA factor mode must be auto or manual');
    }

    if ((inputs.agmaFactorMode || 'auto') === 'manual') {
      if (!Number.isFinite(inputs.manualKs) || inputs.manualKs <= 0) {
        errors.push('Manual Ks must be > 0');
      }
      if (!Number.isFinite(inputs.manualKm) || inputs.manualKm <= 0) {
        errors.push('Manual Km must be > 0');
      }
      if (!Number.isFinite(inputs.manualKb) || inputs.manualKb <= 0) {
        errors.push('Manual Kb must be > 0');
      }
    } else {
      if (!Number.isFinite(inputs.shaftSupportFactor) || inputs.shaftSupportFactor <= 0) {
        errors.push('Shaft support factor must be > 0');
      }
      if (!Number.isFinite(inputs.rimThicknessRatio) || inputs.rimThicknessRatio <= 0) {
        errors.push('Rim thickness ratio must be > 0');
      }
    }
  }

  return errors;
}

function calculateLewis(inputs) {
  const {
    powerType, power, rpm, m, N, phi, b, sigmaAdm, userY
  } = inputs;

  const validationErrors = validateCommonInputs(inputs, 'lewis');
  if (validationErrors.length > 0) {
    return buildInvalidResult('lewis', inputs, validationErrors.join(' | '));
  }

  const powerkW = toKilowatts(power, powerType);

  // Geometry
  const d = m * N;
  const da = d + 2 * m;
  const df = d - 2.5 * m;
  const p = Math.PI * m;

  // Kinematics
  const T = (9549.3 * powerkW) / rpm;
  const vt = (Math.PI * d * rpm) / (60 * 1000);
  if (!Number.isFinite(vt) || vt <= 0) {
    return buildInvalidResult('lewis', inputs, 'Tangential velocity must be > 0');
  }
  const Ft = (powerkW * 1000) / vt;

  // Lewis Form Factor
  const Y = userY > 0 ? userY : calculateLewisFactor(N, phi);
  if (!Number.isFinite(Y) || Y <= 0) {
    return buildInvalidResult('lewis', inputs, 'Computed Lewis form factor Y is invalid');
  }

  // Bending stress
  const sigmaBend = Ft / (b * m * Y);
  if (!Number.isFinite(sigmaBend) || sigmaBend <= 0) {
    return buildInvalidResult('lewis', inputs, 'Computed bending stress is invalid');
  }
  const FS = sigmaAdm / sigmaBend;
  const FtMax = sigmaAdm * b * m * Y;
  if (!Number.isFinite(FS) || FS <= 0 || !Number.isFinite(FtMax) || FtMax <= 0) {
    return buildInvalidResult('lewis', inputs, 'Computed safety factors are invalid');
  }

  return {
    standard: 'lewis',
    d, da, df, p, T, vt, Ft, Y,
    sigmaBend,
    sigmaContact: null,
    FS_bending: FS,
    FS_contact: null,
    FtMax,
    isValid: true,
    errorMessage: '',
    isSafe: FS >= 1.25,
    limitingCriterion: 'bending',
    limitingFS: FS,
    factors: { Y }
  };
}

// ============================================================
// AGMA 2001-D04 STANDARD (simplified)
// ============================================================
function calculateAGMA(inputs) {
  const {
    powerType, power, rpm, m, N, phi, b, sigmaAdm, userY,
    // AGMA-specific inputs
    Qv = 8,
    powerSourceType = 'uniform',
    drivenMachineType = 'uniform',
    mountingPrecision = 'medium',
    gearRatio = 1,
    gearMaterialId = 'sae1045',
    targetFS = 1.25,
    agmaFactorMode = 'auto',
    shaftSupportFactor = 1.0,
    rimThicknessRatio = 1.2,
    manualKs = 1.0,
    manualKm = 1.0,
    manualKb = 1.0
  } = inputs;

  const validationErrors = validateCommonInputs(inputs, 'agma');
  if (validationErrors.length > 0) {
    return buildInvalidResult('agma', inputs, validationErrors.join(' | '));
  }

  const powerkW = toKilowatts(power, powerType);

  // --- Geometry (same as Lewis) ---
  const d = m * N;
  const da = d + 2 * m;
  const df = d - 2.5 * m;
  const p = Math.PI * m;

  // --- Kinematics ---
  const T = (9549.3 * powerkW) / rpm;
  const vt = (Math.PI * d * rpm) / (60 * 1000);
  if (!Number.isFinite(vt) || vt <= 0) {
    return buildInvalidResult('agma', inputs, 'Tangential velocity must be > 0');
  }
  const Ft = (powerkW * 1000) / vt;

  // --- AGMA Factors ---

  // 1. Application Factor Ka
  const sourceRow = AGMA_KA_TABLE[powerSourceType] || AGMA_KA_TABLE.uniform;
  const Ka = sourceRow[drivenMachineType] || 1.0;

  // 2. Dynamic Factor Kv
  const Kv = calculateAGMA_Kv(vt, Qv);

  // 3-5. Size / load distribution / rim-thickness factors
  let Ks;
  let Km;
  let Kb;
  if (agmaFactorMode === 'manual') {
    Ks = manualKs;
    Km = manualKm;
    Kb = manualKb;
  } else {
    try {
      Ks = calculateAGMA_Ks(m);
      Km = calculateAGMA_Km(b, mountingPrecision, shaftSupportFactor);
      Kb = calculateAGMA_Kb(rimThicknessRatio);
    } catch (error) {
      return buildInvalidResult('agma', inputs, error.message);
    }
  }

  // 6. Geometry Factor Yj (AGMA equivalent of Lewis Y)
  const Yj = userY > 0 ? userY : calculateAGMA_Yj(N, phi);
  if (!Number.isFinite(Yj) || Yj <= 0) {
    return buildInvalidResult('agma', inputs, 'Computed AGMA geometry factor Yj is invalid');
  }

  // --- Bending Stress (AGMA) ---
  // sigma = Ft * Ka * Km * Ks * Kv * Kb / (b * m * Yj)
  const sigmaBend = Ft * Ka * Km * Ks * Kv * Kb / (b * m * Yj);
  if (!Number.isFinite(sigmaBend) || sigmaBend <= 0) {
    return buildInvalidResult('agma', inputs, 'Computed AGMA bending stress is invalid');
  }
  const FS_bending = sigmaAdm / sigmaBend;

  // --- Contact Stress (AGMA) ---
  // Get material properties for pinion and gear
  const pinionMat = MATERIALS_DATABASE.find(mat => mat.id === inputs.materialId) || MATERIALS_DATABASE[2];
  const gearMat = MATERIALS_DATABASE.find(mat => mat.id === gearMaterialId) || MATERIALS_DATABASE[2];

  // Elastic Coefficient Cp
  let Cp;
  try {
    Cp = calculateAGMA_Cp(
      pinionMat.elasticModulus,
      pinionMat.poisson,
      gearMat.elasticModulus,
      gearMat.poisson
    );
  } catch (error) {
    return buildInvalidResult('agma', inputs, error.message);
  }

  // Surface Geometry Factor I
  const u = Math.max(1, gearRatio);
  const I = calculateAGMA_I(u, phi);

  // Contact stress
  // sigma_c = Cp * sqrt(Ft * Ka * Km * Ks * Kv / (b * d * I))
  const numerator = Ft * Ka * Km * Ks * Kv;
  const denominator = b * d * I;
  if (!Number.isFinite(denominator) || denominator <= 0) {
    return buildInvalidResult('agma', inputs, 'Computed AGMA contact denominator is invalid');
  }
  const sigmaContact = Cp * Math.sqrt(numerator / denominator);
  if (!Number.isFinite(sigmaContact) || sigmaContact <= 0) {
    return buildInvalidResult('agma', inputs, 'Computed AGMA contact stress is invalid');
  }

  // Contact stress allowable (use gear material's sigmaCAdm, or 2.5 * sigmaAdm as fallback)
  const sigmaCAdm = Math.min(
    pinionMat.sigmaCAdm || 2.5 * sigmaAdm,
    gearMat.sigmaCAdm || 2.5 * sigmaAdm
  );
  if (!Number.isFinite(sigmaCAdm) || sigmaCAdm <= 0) {
    return buildInvalidResult('agma', inputs, 'Allowable contact stress sigmaCAdm must be > 0');
  }
  const FS_contact = sigmaCAdm / sigmaContact;

  const limitingFS = Math.min(FS_bending, FS_contact);
  const limitingCriterion = FS_bending <= FS_contact ? 'bending' : 'contact';

  // Maximum allowable tangential load (bending)
  const FtMax = sigmaAdm * b * m * Yj / (Ka * Km * Ks * Kv * Kb);
  if (!Number.isFinite(FS_bending) || FS_bending <= 0 || !Number.isFinite(FS_contact) || FS_contact <= 0) {
    return buildInvalidResult('agma', inputs, 'Computed AGMA safety factors are invalid');
  }
  if (!Number.isFinite(FtMax) || FtMax <= 0) {
    return buildInvalidResult('agma', inputs, 'Computed AGMA maximum allowable tangential load is invalid');
  }

  return {
    standard: 'agma',
    d, da, df, p, T, vt, Ft, Y: Yj,
    sigmaBend,
    sigmaContact,
    FS_bending,
    FS_contact,
    FtMax,
    isValid: true,
    errorMessage: '',
    isSafe: FS_bending >= targetFS && FS_contact >= targetFS,
    limitingCriterion,
    limitingFS,
    factors: {
      Ka, Kv, Ks, Km, Kb, Yj, Cp, I,
      Qv, powerSourceType, drivenMachineType, mountingPrecision,
      gearRatio, gearMaterialId, targetFS,
      agmaFactorMode, shaftSupportFactor, rimThicknessRatio,
      manualKs, manualKm, manualKb,
      pinionMat: pinionMat.name,
      gearMat: gearMat.name,
      sigmaCAdm
    }
  };
}

// ============================================================
// Dispatcher
// ============================================================
function calculateGear(inputs) {
  const standard = inputs.standard || 'lewis';
  if (standard === 'agma') {
    return calculateAGMA(inputs);
  }
  return calculateLewis(inputs);
}