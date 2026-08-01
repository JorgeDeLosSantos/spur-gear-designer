const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

function loadEngine() {
  const context = { console, Math, Number };
  vm.createContext(context);

  const files = ['materialsData.js', 'gearCalculations.js', 'gearStandards.js'];
  for (const file of files) {
    const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    vm.runInContext(source, context, { filename: file });
  }

  return {
    calculateGear: vm.runInContext('calculateGear', context)
  };
}

function baseInputs() {
  return {
    powerType: 'kW',
    power: 15,
    rpm: 1450,
    m: 4,
    N: 25,
    phi: 20,
    b: 40,
    materialId: 'sae1045',
    sigmaAdm: 210,
    userY: 0,
    standard: 'lewis',
    Qv: 8,
    powerSourceType: 'uniform',
    drivenMachineType: 'uniform',
    mountingPrecision: 'medium',
    gearRatio: 1,
    gearMaterialId: 'sae1045',
    targetFS: 1.25,
    allowUndercutting: true,
    agmaFactorMode: 'auto',
    shaftSupportFactor: 1.0,
    rimThicknessRatio: 1.2,
    manualKs: 1.0,
    manualKm: 1.15,
    manualKb: 1.0
  };
}

function runTest(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (error) {
    console.error(`FAIL: ${name}`);
    console.error(error.message);
    process.exitCode = 1;
  }
}

const { calculateGear } = loadEngine();

runTest('Lewis nominal case is valid and finite', () => {
  const result = calculateGear(baseInputs());
  assert.strictEqual(result.standard, 'lewis');
  assert.strictEqual(result.isValid, true);
  assert.ok(Number.isFinite(result.sigmaBend) && result.sigmaBend > 0);
  assert.ok(Number.isFinite(result.FS_bending) && result.FS_bending > 0);
});

runTest('Lewis rejects invalid rpm', () => {
  const result = calculateGear({ ...baseInputs(), rpm: 0 });
  assert.strictEqual(result.isValid, false);
  assert.ok(String(result.errorMessage).includes('RPM must be > 0'));
});

runTest('AGMA blocks undercutting by default for low tooth count', () => {
  const result = calculateGear({
    ...baseInputs(),
    standard: 'agma',
    N: 14,
    allowUndercutting: false
  });
  assert.strictEqual(result.isValid, false);
  assert.ok(String(result.errorMessage).includes('Undercutting risk detected'));
});

runTest('AGMA allows low tooth count when undercutting is accepted', () => {
  const result = calculateGear({
    ...baseInputs(),
    standard: 'agma',
    N: 14,
    allowUndercutting: true
  });
  assert.strictEqual(result.isValid, true);
  assert.ok(Number.isFinite(result.FS_bending));
  assert.ok(Number.isFinite(result.FS_contact));
});

runTest('AGMA flags invalid custom elastic data', () => {
  const result = calculateGear({
    ...baseInputs(),
    standard: 'agma',
    materialId: 'custom',
    gearMaterialId: 'custom'
  });
  assert.strictEqual(result.isValid, false);
  assert.ok(String(result.errorMessage).includes('Elastic modulus must be > 0'));
});

runTest('AGMA returns limiting criterion metadata', () => {
  const result = calculateGear({ ...baseInputs(), standard: 'agma' });
  assert.strictEqual(result.isValid, true);
  assert.ok(['bending', 'contact'].includes(result.limitingCriterion));
  assert.ok(Number.isFinite(result.limitingFS) && result.limitingFS > 0);
});

runTest('AGMA manual factors are applied as provided', () => {
  const result = calculateGear({
    ...baseInputs(),
    standard: 'agma',
    agmaFactorMode: 'manual',
    manualKs: 1.2,
    manualKm: 1.25,
    manualKb: 1.1
  });
  assert.strictEqual(result.isValid, true);
  assert.ok(Math.abs(result.factors.Ks - 1.2) < 1e-9);
  assert.ok(Math.abs(result.factors.Km - 1.25) < 1e-9);
  assert.ok(Math.abs(result.factors.Kb - 1.1) < 1e-9);
});

runTest('AGMA thin rim increases Kb in auto mode', () => {
  const robust = calculateGear({
    ...baseInputs(),
    standard: 'agma',
    agmaFactorMode: 'auto',
    rimThicknessRatio: 1.3
  });
  const thin = calculateGear({
    ...baseInputs(),
    standard: 'agma',
    agmaFactorMode: 'auto',
    rimThicknessRatio: 0.6
  });

  assert.strictEqual(robust.isValid, true);
  assert.strictEqual(thin.isValid, true);
  assert.ok(thin.factors.Kb > robust.factors.Kb);
});

runTest('Parameter sweep does not produce NaN/Infinity for valid ranges', () => {
  const modules = [2, 3, 4, 5, 6, 8];
  const teeth = [18, 22, 30, 40, 60];
  const widths = [20, 30, 40, 50];
  const rpms = [600, 1200, 1800, 2400];

  for (const standard of ['lewis', 'agma']) {
    for (const m of modules) {
      for (const N of teeth) {
        for (const b of widths) {
          for (const rpm of rpms) {
            const result = calculateGear({
              ...baseInputs(),
              standard,
              m,
              N,
              b,
              rpm,
              allowUndercutting: true
            });

            assert.strictEqual(result.isValid, true, `Expected valid result for ${standard} m=${m} N=${N} b=${b} rpm=${rpm}`);
            assert.ok(Number.isFinite(result.sigmaBend), `sigmaBend not finite for ${standard} m=${m} N=${N} b=${b} rpm=${rpm}`);
            assert.ok(Number.isFinite(result.FS_bending), `FS_bending not finite for ${standard} m=${m} N=${N} b=${b} rpm=${rpm}`);

            if (standard === 'agma') {
              assert.ok(Number.isFinite(result.sigmaContact), `sigmaContact not finite for AGMA m=${m} N=${N} b=${b} rpm=${rpm}`);
              assert.ok(Number.isFinite(result.FS_contact), `FS_contact not finite for AGMA m=${m} N=${N} b=${b} rpm=${rpm}`);
              assert.ok(Number.isFinite(result.factors.Ks));
              assert.ok(Number.isFinite(result.factors.Km));
              assert.ok(Number.isFinite(result.factors.Kb));
            }
          }
        }
      }
    }
  }
});

if (process.exitCode) {
  process.exit(process.exitCode);
}

console.log('All regression tests completed.');
