/**
 * Calculates the Lewis Form Factor (Y) based on the number of teeth (Z)
 * for a standard 20° pressure angle.
 */
function calculateLewisFactor(N, phi = 20) {
  if (phi === 14.5) {
    return 0.39 - (2.15 / N);
  }
  // Standard 20°
  return 0.484 - (2.87 / N);
}

/**
 * Main calculation engine for spur gears according to the Lewis Equation.
 */
function calculateGear(inputs) {
  if (typeof calculateLewis === 'function') {
    return calculateLewis(inputs);
  }

  const {
    powerType, // 'kW' or 'HP'
    power,
    rpm,
    m, // Module (mm)
    N, // Number of teeth
    phi, // Pressure angle (deg)
    b, // Face width (mm)
    sigmaAdm, // Allowable stress (MPa)
    userY // Optional Y factor
  } = inputs;

  if (!Number.isFinite(power) || power <= 0) {
    throw new Error('Power must be > 0');
  }
  if (!Number.isFinite(rpm) || rpm <= 0) {
    throw new Error('RPM must be > 0');
  }
  if (!Number.isFinite(m) || m <= 0) {
    throw new Error('Module m must be > 0');
  }
  if (!Number.isFinite(N) || N < 12) {
    throw new Error('Number of teeth N must be >= 12');
  }
  if (!Number.isFinite(b) || b <= 0) {
    throw new Error('Face width b must be > 0');
  }
  if (!Number.isFinite(sigmaAdm) || sigmaAdm <= 0) {
    throw new Error('Allowable stress sigmaAdm must be > 0');
  }
  if (phi !== 20 && phi !== 14.5) {
    throw new Error('Pressure angle phi must be 14.5 or 20 degrees');
  }

  // Convert power to kW if coming from HP
  const powerkW = toKilowatts(power, powerType);

  // 1. Basic Geometry
  const d = m * N; // Pitch diameter (mm)
  const da = d + 2 * m; // Outside diameter (mm)
  const df = d - 2.5 * m; // Root diameter (mm)
  const p = Math.PI * m; // Circular pitch (mm)

  // 2. Kinematics & Dynamics
  const T = (9549.3 * powerkW) / rpm; // Torque (N·m)
  const vt = (Math.PI * d * rpm) / (60 * 1000); // Tangential velocity (m/s)
  if (!Number.isFinite(vt) || vt <= 0) {
    throw new Error('Tangential velocity must be > 0');
  }
  const Ft = (powerkW * 1000) / vt; // Tangential load (N)

  // 3. Strength (Lewis Equation)
  const Y = userY > 0 ? userY : calculateLewisFactor(N, phi);
  if (!Number.isFinite(Y) || Y <= 0) {
    throw new Error('Computed Lewis form factor Y is invalid');
  }
  
  // Nominal bending stress: sigma = Ft / (b * m * Y)
  const sigmaBend = Ft / (b * m * Y); // MPa (N/mm²)
  if (!Number.isFinite(sigmaBend) || sigmaBend <= 0) {
    throw new Error('Computed bending stress is invalid');
  }

  // Safety Factor (FS = sigma_adm / sigma_calculated)
  const FS = sigmaAdm / sigmaBend;

  // Maximum allowable load according to Lewis (N)
  const FtMax = sigmaAdm * b * m * Y;

  return {
    d,
    da,
    df,
    p,
    T,
    vt,
    Ft,
    Y,
    sigmaBend,
    FS,
    FtMax,
    isSafe: FS >= 1.25 // Safe design criterion
  };
}