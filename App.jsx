function App() {
  const [inputs, setInputs] = React.useState({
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
    // Standard selector
    standard: 'lewis',
    // AGMA-specific inputs
    Qv: 8,
    powerSourceType: 'uniform',
    drivenMachineType: 'uniform',
    mountingPrecision: 'medium',
    gearRatio: 1,
    gearMaterialId: 'sae1045',
    targetFS: 1.25,
    allowUndercutting: false,
    agmaFactorMode: 'auto',
    shaftSupportFactor: 1.0,
    rimThicknessRatio: 1.2,
    manualKs: 1.0,
    manualKm: 1.15,
    manualKb: 1.0,
    desiredSafetyMargin: 0.25,
    robustMarginThreshold: 0.5
  });

  const [activeTab, setActiveTab] = React.useState('design');
  const [showFactors, setShowFactors] = React.useState(false);
  const [savedConfigs, setSavedConfigs] = React.useState([]);
  const [compareConfigId, setCompareConfigId] = React.useState('');
  const [importMode, setImportMode] = React.useState('replace');
  const importInputRef = React.useRef(null);

  React.useEffect(() => {
    try {
      const raw = localStorage.getItem('gearLab.savedConfigs');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setSavedConfigs(parsed);
        }
      }
    } catch (error) {
      console.warn('Failed to load saved configurations', error);
    }
  }, []);

  React.useEffect(() => {
    try {
      localStorage.setItem('gearLab.savedConfigs', JSON.stringify(savedConfigs));
    } catch (error) {
      console.warn('Failed to persist configurations', error);
    }
  }, [savedConfigs]);

  const results = calculateGear(inputs);

  const handleInputChange = (e) => {
    const { name, value, type } = e.target;
    const numericFields = new Set([
      'power', 'rpm', 'm', 'N', 'phi', 'b', 'sigmaAdm', 'userY',
      'Qv', 'gearRatio', 'targetFS',
      'shaftSupportFactor', 'rimThicknessRatio',
      'manualKs', 'manualKm', 'manualKb',
      'desiredSafetyMargin', 'robustMarginThreshold'
    ]);

    setInputs(prev => ({
      ...prev,
      [name]: type === 'checkbox'
        ? e.target.checked
        : numericFields.has(name)
          ? parseFloat(value) || 0
          : value
    }));
  };

  const handleMaterialChange = (e) => {
    const matId = e.target.value;
    const selected = MATERIALS_DATABASE.find(m => m.id === matId);
    setInputs(prev => ({
      ...prev,
      materialId: matId,
      sigmaAdm: selected ? selected.sigmaAdm : prev.sigmaAdm
    }));
  };

  const handleStandardChange = (e) => {
    setInputs(prev => ({ ...prev, standard: e.target.value }));
  };

  const exportPDF = () => {
    const element = document.getElementById('cad-report');
    const opt = {
      margin: 0.5,
      filename: `Gear_Report_${inputs.standard.toUpperCase()}_M${inputs.m}_Z${inputs.N}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, backgroundColor: '#0f172a' },
      jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' }
    };
    window.html2pdf().set(opt).from(element).save();
  };

  const isAGMA = inputs.standard === 'agma';
  const hasCalcError = results.isValid === false;
  const limitingLabel = results.limitingCriterion === 'contact' ? 'contact' : 'bending';
  const safetyMargin = isAGMA ? (results.limitingFS || 0) - (inputs.targetFS || 0) : (results.FS_bending || 0) - 1.25;
  const shockOptions = ['uniform', 'lightShock', 'moderateShock', 'heavyShock'];
  const shockLabels = { uniform: 'Uniform', lightShock: 'Light Shock', moderateShock: 'Moderate Shock', heavyShock: 'Heavy Shock' };
  const mountOptions = ['high', 'medium', 'low'];
  const mountLabels = { high: 'High Precision', medium: 'Medium Precision', low: 'Low Precision' };
  const selectedComparison = savedConfigs.find(c => c.id === compareConfigId) || null;

  const sensitivityRows = React.useMemo(() => {
    if (!results.isValid) {
      return [];
    }

    const metricFrom = (r) => (isAGMA ? r.limitingFS : r.FS_bending);
    const baseline = metricFrom(results);
    if (!Number.isFinite(baseline) || baseline <= 0) {
      return [];
    }

    const candidates = [
      { key: 'm', label: 'Module m', deltaType: 'percent', amount: 0.05 },
      { key: 'b', label: 'Face width b', deltaType: 'percent', amount: 0.10 },
      { key: 'N', label: 'Teeth N', deltaType: 'integer', amount: 1 },
      { key: 'rpm', label: 'Speed RPM', deltaType: 'percent', amount: 0.10 },
      { key: 'power', label: 'Power', deltaType: 'percent', amount: 0.10 }
    ];

    if (isAGMA) {
      candidates.push({ key: 'gearRatio', label: 'Gear ratio u', deltaType: 'percent', amount: 0.10 });
    }

    function buildPerturbedInput(base, key, sign, deltaType, amount) {
      const next = { ...base };
      const current = Number(base[key]);
      if (!Number.isFinite(current)) {
        return null;
      }

      if (deltaType === 'integer') {
        const step = Math.max(1, Math.round(amount));
        const raw = current + sign * step;
        next[key] = key === 'N' ? Math.max(12, Math.round(raw)) : raw;
      } else {
        const raw = current * (1 + sign * amount);
        const floor = key === 'm' ? 0.25 : key === 'b' ? 1 : key === 'rpm' ? 1 : key === 'power' ? 0.1 : key === 'gearRatio' ? 1 : 0;
        next[key] = Math.max(floor, raw);
      }

      return next;
    }

    const rows = [];
    for (const variable of candidates) {
      const plusInput = buildPerturbedInput(inputs, variable.key, +1, variable.deltaType, variable.amount);
      const minusInput = buildPerturbedInput(inputs, variable.key, -1, variable.deltaType, variable.amount);
      if (!plusInput || !minusInput) {
        continue;
      }

      const plusResult = calculateGear(plusInput);
      const minusResult = calculateGear(minusInput);
      if (!plusResult.isValid || !minusResult.isValid) {
        continue;
      }

      const plusMetric = metricFrom(plusResult);
      const minusMetric = metricFrom(minusResult);
      if (!Number.isFinite(plusMetric) || !Number.isFinite(minusMetric)) {
        continue;
      }

      const maxShift = Math.max(Math.abs(plusMetric - baseline), Math.abs(minusMetric - baseline));
      const betterDirection = plusMetric >= minusMetric ? 'increase' : 'decrease';
      rows.push({
        key: variable.key,
        variable: variable.label,
        deltaType: variable.deltaType,
        stepAmount: variable.amount,
        baseline,
        plusMetric,
        minusMetric,
        betterDirection,
        bestMetric: betterDirection === 'increase' ? plusMetric : minusMetric,
        impactPercent: (maxShift / baseline) * 100
      });
    }

    rows.sort((a, b) => b.impactPercent - a.impactPercent);
    return rows;
  }, [inputs, isAGMA, results]);

  const topSensitivity = sensitivityRows.length > 0 ? sensitivityRows[0] : null;

  const recommendedAdjustment = React.useMemo(() => {
    if (!results.isValid || !topSensitivity) {
      return null;
    }

    const target = isAGMA ? (Number(inputs.targetFS) || 1.25) : 1.25;
    const desiredMargin = Math.max(0, Number(inputs.desiredSafetyMargin) || 0);
    const designTarget = results.isSafe ? target + desiredMargin : target;
    const gap = Math.max(0, designTarget - topSensitivity.baseline);
    const perStepGain = topSensitivity.bestMetric - topSensitivity.baseline;

    if (!Number.isFinite(perStepGain) || perStepGain <= 0) {
      return null;
    }

    const steps = Math.max(1, Math.min(6, Math.ceil(gap / perStepGain)));
    const direction = topSensitivity.betterDirection;
    const current = Number(inputs[topSensitivity.key]);
    if (!Number.isFinite(current)) {
      return null;
    }

    if (topSensitivity.deltaType === 'integer') {
      const signedStep = direction === 'increase' ? topSensitivity.stepAmount : -topSensitivity.stepAmount;
      const totalDelta = signedStep * steps;
      const suggestedValue = Math.max(12, Math.round(current + totalDelta));
      return {
        key: topSensitivity.key,
        variable: topSensitivity.variable,
        direction,
        steps,
        suggestedValue,
        suggestionText: `${direction === 'increase' ? 'Increase' : 'Decrease'} ${topSensitivity.variable} by about ${Math.abs(totalDelta)} (target ≈ ${suggestedValue}).`
      };
    }

    const signedPercent = (direction === 'increase' ? 1 : -1) * topSensitivity.stepAmount * 100 * steps;
    const suggestedValue = Math.max(0, current * (1 + signedPercent / 100));
    return {
      key: topSensitivity.key,
      variable: topSensitivity.variable,
      direction,
      steps,
      suggestedValue,
      suggestionText: `${direction === 'increase' ? 'Increase' : 'Decrease'} ${topSensitivity.variable} by about ${Math.abs(signedPercent).toFixed(1)}% (target ≈ ${suggestedValue.toFixed(2)}).`
    };
  }, [inputs, isAGMA, results, topSensitivity]);

  const applyRecommendedAdjustment = () => {
    if (!recommendedAdjustment) {
      return;
    }

    setInputs(prev => {
      const next = { ...prev };
      const key = recommendedAdjustment.key;
      let value = recommendedAdjustment.suggestedValue;

      if (key === 'N') {
        value = Math.max(12, Math.round(value));
      }
      if (key === 'm') {
        value = Math.max(0.25, value);
      }
      if (key === 'b') {
        value = Math.max(1, value);
      }
      if (key === 'rpm') {
        value = Math.max(1, value);
      }
      if (key === 'power') {
        value = Math.max(0.1, value);
      }
      if (key === 'gearRatio') {
        value = Math.max(1, value);
      }

      next[key] = value;
      return next;
    });
  };

  const recommendationState = React.useMemo(() => {
    if (!results.isValid) {
      return {
        level: 'red',
        title: 'Invalid Inputs',
        message: 'Resolve input validation errors before design decisions.'
      };
    }

    if (results.isSafe) {
      const robustThreshold = Math.max(0, Number(inputs.robustMarginThreshold) || 0);
      if (safetyMargin > robustThreshold) {
        return {
          level: 'green',
          title: 'Robust Design',
          message: 'Safety margin is healthy. Validate manufacturability and cost next.'
        };
      }

      return {
        level: 'amber',
        title: 'Marginally Safe',
        message: 'Design passes but with limited margin. Consider strengthening the top sensitive variable.'
      };
    }

    const variable = topSensitivity ? topSensitivity.variable : 'geometry';
    return {
      level: 'red',
      title: 'Unsafe Design',
      message: `Primary leverage detected in ${variable}. Tune it first and re-check FS.`
    };
  }, [inputs.robustMarginThreshold, isAGMA, results, safetyMargin, topSensitivity]);

  const sensitivityTrend = React.useMemo(() => {
    const currentPoint = topSensitivity
      ? {
          label: 'Current',
          timestamp: new Date().toISOString(),
          variable: topSensitivity.variable,
          impactPercent: topSensitivity.impactPercent
        }
      : null;

    const historyPoints = savedConfigs
      .map(cfg => ({
        label: cfg.label,
        timestamp: cfg.timestamp,
        variable: cfg.sensitivityTop?.variable || '-',
        impactPercent: Number(cfg.sensitivityTop?.impactPercent || 0)
      }))
      .filter(point => point.variable !== '-');

    return [currentPoint, ...historyPoints].filter(Boolean).slice(0, 6);
  }, [savedConfigs, topSensitivity]);

  const saveCurrentConfig = () => {
    if (!results.isValid) {
      return;
    }

    const snapshot = {
      id: `${Date.now()}`,
      label: `m${inputs.m}-N${inputs.N}-${inputs.standard.toUpperCase()}`,
      timestamp: new Date().toISOString(),
      inputs: { ...inputs },
      sensitivityTop: topSensitivity
        ? {
            variable: topSensitivity.variable,
            impactPercent: topSensitivity.impactPercent
          }
        : null,
      results: {
        standard: results.standard,
        sigmaBend: results.sigmaBend,
        sigmaContact: results.sigmaContact,
        FS_bending: results.FS_bending,
        FS_contact: results.FS_contact,
        limitingCriterion: results.limitingCriterion,
        limitingFS: results.limitingFS,
        isSafe: results.isSafe
      }
    };

    setSavedConfigs(prev => [snapshot, ...prev].slice(0, 5));
  };

  const loadSelectedConfig = () => {
    if (!selectedComparison || !selectedComparison.inputs) {
      return;
    }

    setInputs(prev => ({
      ...prev,
      ...selectedComparison.inputs
    }));
  };

  const exportSavedConfigs = () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      items: savedConfigs
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gearlab-iterations-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const exportTechnicalPack = () => {
    exportPDF();

    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      current: {
        inputs,
        results,
        recommendationState,
        sensitivityRows
      },
      comparison: selectedComparison,
      savedConfigs
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gearlab-tech-pack-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const importSavedConfigs = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) {
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw = JSON.parse(String(reader.result || '{}'));
        const items = Array.isArray(raw) ? raw : (Array.isArray(raw.items) ? raw.items : []);
        const sanitized = items
          .filter(item => item && item.inputs && item.results)
          .map(item => ({
            ...item,
            id: item.id ? String(item.id) : String(Date.now() + Math.random()),
            label: item.label || `Imported-${(item.standard || item.results?.standard || 'gear').toUpperCase()}`,
            timestamp: item.timestamp || new Date().toISOString()
          }))
          .slice(0, 20);

        setSavedConfigs(prev => {
          if (importMode === 'replace') {
            return sanitized.slice(0, 5);
          }

          const merged = [...sanitized, ...prev];
          const unique = [];
          const seen = new Set();

          for (const cfg of merged) {
            const key = `${cfg.label}|${cfg.timestamp}`;
            if (seen.has(key)) {
              continue;
            }
            seen.add(key);
            unique.push(cfg);
          }

          unique.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
          return unique.slice(0, 5);
        });
      } catch (error) {
        console.warn('Failed to import configurations', error);
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="flex flex-col min-h-screen bg-slate-900 text-slate-100">
      {/* Header CAD */}
      <header className="border-b border-slate-800 bg-slate-950 px-6 py-3 flex justify-between items-center sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-blue-600 rounded-lg">
            <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-wide text-white">GearLab CAD</h1>
            <p className="text-xs text-slate-400">Spur Gear Strength Analysis</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Standard Selector */}
          <select
            value={inputs.standard}
            onChange={handleStandardChange}
            className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-blue-500"
          >
            <option value="lewis">Lewis (Simple)</option>
            <option value="agma">AGMA 2001-D04</option>
          </select>

          <button
            onClick={exportPDF}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-medium text-sm rounded-lg transition flex items-center gap-2 shadow-lg shadow-blue-500/20"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            Export PDF
          </button>
        </div>
      </header>

      {/* Main Body */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden" id="cad-report">
        {/* Left Panel: Inputs */}
        <aside className="w-full lg:w-80 bg-slate-950 border-r border-slate-800 p-5 space-y-6 overflow-y-auto">
          <div>
            <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Operating Parameters</h2>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-300 block mb-1">Power</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    name="power"
                    value={inputs.power}
                    onChange={handleInputChange}
                    className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                  <select
                    name="powerType"
                    value={inputs.powerType}
                    onChange={handleInputChange}
                    className="bg-slate-800 border border-slate-700 rounded text-xs px-2 text-slate-200"
                  >
                    <option value="kW">kW</option>
                    <option value="HP">HP</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-300 block mb-1">Speed (RPM)</label>
                <input
                  type="number"
                  name="rpm"
                  value={inputs.rpm}
                  onChange={handleInputChange}
                  className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          </div>

          <div>
            <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Gear Geometry</h2>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-300 block mb-1">Module m (mm)</label>
                <input
                  type="number"
                  name="m"
                  step="0.25"
                  value={inputs.m}
                  onChange={handleInputChange}
                  className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="text-xs text-slate-300 block mb-1">Number of Teeth (N)</label>
                <input
                  type="number"
                  name="N"
                  value={inputs.N}
                  onChange={handleInputChange}
                  className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                />
                {inputs.N < 18 && inputs.phi === 20 && (
                  <p className="text-xs text-amber-400 mt-1">⚠ Below 18 teeth may cause undercutting</p>
                )}
                {inputs.N < 32 && inputs.phi === 14.5 && (
                  <p className="text-xs text-amber-400 mt-1">⚠ Below 32 teeth may cause undercutting</p>
                )}
                {((inputs.phi === 20 && inputs.N < 18) || (inputs.phi === 14.5 && inputs.N < 32)) && (
                  <label className="mt-2 flex items-center gap-2 text-xs text-amber-300">
                    <input
                      type="checkbox"
                      name="allowUndercutting"
                      checked={inputs.allowUndercutting}
                      onChange={handleInputChange}
                      className="accent-amber-500"
                    />
                    I understand and accept undercutting risk for this geometry
                  </label>
                )}
              </div>

              <div>
                <label className="text-xs text-slate-300 block mb-1">Face Width b (mm)</label>
                <input
                  type="number"
                  name="b"
                  value={inputs.b}
                  onChange={handleInputChange}
                  className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="text-xs text-slate-300 block mb-1">Pressure Angle (°)</label>
                <select
                  name="phi"
                  value={inputs.phi}
                  onChange={handleInputChange}
                  className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                >
                  <option value={20}>20° (Standard)</option>
                  <option value={14.5}>14.5°</option>
                </select>
              </div>
            </div>
          </div>

          <div>
            <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Material & Factors</h2>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-300 block mb-1">Material Database</label>
                <select
                  value={inputs.materialId}
                  onChange={handleMaterialChange}
                  className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                >
                  {MATERIALS_DATABASE.map(m => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs text-slate-300 block mb-1">Allowable Stress σ_adm (MPa)</label>
                <input
                  type="number"
                  name="sigmaAdm"
                  value={inputs.sigmaAdm}
                  onChange={handleInputChange}
                  className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="text-xs text-slate-300 block mb-1">Lewis Form Factor Y (0 = auto)</label>
                <input
                  type="number"
                  step="0.001"
                  name="userY"
                  value={inputs.userY}
                  onChange={handleInputChange}
                  placeholder="Auto"
                  className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          </div>

          <div>
            <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Decision Tolerances</h2>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-300 block mb-1">Desired Margin Above Target FS</label>
                <input
                  type="number"
                  name="desiredSafetyMargin"
                  min="0"
                  max="2"
                  step="0.05"
                  value={inputs.desiredSafetyMargin}
                  onChange={handleInputChange}
                  className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="text-xs text-slate-300 block mb-1">Robust Green Threshold</label>
                <input
                  type="number"
                  name="robustMarginThreshold"
                  min="0"
                  max="2"
                  step="0.05"
                  value={inputs.robustMarginThreshold}
                  onChange={handleInputChange}
                  className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          </div>

          {/* AGMA-Specific Inputs */}
          {isAGMA && (
            <div>
              <h2 className="text-xs font-semibold text-cyan-400 uppercase tracking-wider mb-3">AGMA Parameters</h2>
              <div className="space-y-3">
                <div>
                  <label className="text-xs text-slate-300 block mb-1">Quality Grade (Qv)</label>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      name="Qv"
                      min="3"
                      max="12"
                      step="1"
                      value={inputs.Qv}
                      onChange={handleInputChange}
                      className="flex-1 accent-cyan-500"
                    />
                    <span className="text-sm font-mono text-cyan-400 w-6 text-right">{inputs.Qv}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">3 (coarse) → 12 (precision ground)</p>
                </div>

                <div>
                  <label className="text-xs text-slate-300 block mb-1">Power Source Type</label>
                  <select
                    name="powerSourceType"
                    value={inputs.powerSourceType}
                    onChange={handleInputChange}
                    className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                  >
                    {shockOptions.map(opt => (
                      <option key={opt} value={opt}>{shockLabels[opt]}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs text-slate-300 block mb-1">Driven Machine Type</label>
                  <select
                    name="drivenMachineType"
                    value={inputs.drivenMachineType}
                    onChange={handleInputChange}
                    className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                  >
                    {shockOptions.map(opt => (
                      <option key={opt} value={opt}>{shockLabels[opt]}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs text-slate-300 block mb-1">Mounting Precision</label>
                  <select
                    name="mountingPrecision"
                    value={inputs.mountingPrecision}
                    onChange={handleInputChange}
                    className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                  >
                    {mountOptions.map(opt => (
                      <option key={opt} value={opt}>{mountLabels[opt]}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs text-slate-300 block mb-1">Gear Ratio (u = N₂/N₁)</label>
                  <input
                    type="number"
                    name="gearRatio"
                    min="1"
                    step="0.1"
                    value={inputs.gearRatio}
                    onChange={handleInputChange}
                    className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div>
                  <label className="text-xs text-slate-300 block mb-1">Gear Material (mating)</label>
                  <select
                    name="gearMaterialId"
                    value={inputs.gearMaterialId}
                    onChange={handleInputChange}
                    className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                  >
                    {MATERIALS_DATABASE.map(m => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs text-slate-300 block mb-1">Target Safety Factor</label>
                  <input
                    type="number"
                    name="targetFS"
                    min="1"
                    max="4"
                    step="0.05"
                    value={inputs.targetFS}
                    onChange={handleInputChange}
                    className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div>
                  <label className="text-xs text-slate-300 block mb-1">AGMA Factor Mode</label>
                  <select
                    name="agmaFactorMode"
                    value={inputs.agmaFactorMode}
                    onChange={handleInputChange}
                    className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                  >
                    <option value="auto">Auto (model-based)</option>
                    <option value="manual">Manual Ks/Km/Kb</option>
                  </select>
                </div>

                {inputs.agmaFactorMode === 'auto' ? (
                  <>
                    <div>
                      <label className="text-xs text-slate-300 block mb-1">Shaft Support Factor (Cpm)</label>
                      <input
                        type="number"
                        name="shaftSupportFactor"
                        min="0.8"
                        max="1.3"
                        step="0.01"
                        value={inputs.shaftSupportFactor}
                        onChange={handleInputChange}
                        className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-300 block mb-1">Rim Thickness Ratio</label>
                      <input
                        type="number"
                        name="rimThicknessRatio"
                        min="0.5"
                        max="2"
                        step="0.05"
                        value={inputs.rimThicknessRatio}
                        onChange={handleInputChange}
                        className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="text-xs text-slate-300 block mb-1">Manual Ks</label>
                      <input
                        type="number"
                        name="manualKs"
                        min="0.5"
                        max="3"
                        step="0.01"
                        value={inputs.manualKs}
                        onChange={handleInputChange}
                        className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-300 block mb-1">Manual Km</label>
                      <input
                        type="number"
                        name="manualKm"
                        min="0.5"
                        max="3"
                        step="0.01"
                        value={inputs.manualKm}
                        onChange={handleInputChange}
                        className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-300 block mb-1">Manual Kb</label>
                      <input
                        type="number"
                        name="manualKb"
                        min="0.5"
                        max="3"
                        step="0.01"
                        value={inputs.manualKb}
                        onChange={handleInputChange}
                        className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </aside>

        {/* Main Display Areas */}
        <main className="flex-1 p-6 space-y-6 overflow-y-auto">
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
            <div className="text-xs text-slate-400">Save and compare up to 5 recent design iterations.</div>
            <div className="flex gap-2 items-center">
              <button
                onClick={saveCurrentConfig}
                disabled={!results.isValid}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-cyan-300 text-xs font-semibold rounded border border-slate-700"
              >
                Save Iteration
              </button>
              <select
                value={compareConfigId}
                onChange={(e) => setCompareConfigId(e.target.value)}
                className="bg-slate-900 border border-slate-700 rounded px-2 py-2 text-xs text-slate-200"
              >
                <option value="">No comparison</option>
                {savedConfigs.map(cfg => (
                  <option key={cfg.id} value={cfg.id}>
                    {cfg.label}
                  </option>
                ))}
              </select>
              <button
                onClick={loadSelectedConfig}
                disabled={!selectedComparison}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-blue-300 text-xs font-semibold rounded border border-slate-700"
              >
                Load Selected
              </button>
              <button
                onClick={exportSavedConfigs}
                disabled={savedConfigs.length === 0}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-emerald-300 text-xs font-semibold rounded border border-slate-700"
              >
                Export JSON
              </button>
              <button
                onClick={() => importInputRef.current?.click()}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold rounded border border-slate-700"
              >
                Import JSON
              </button>
              <select
                value={importMode}
                onChange={(e) => setImportMode(e.target.value)}
                className="bg-slate-900 border border-slate-700 rounded px-2 py-2 text-xs text-slate-200"
              >
                <option value="replace">Import: Replace</option>
                <option value="merge">Import: Merge</option>
              </select>
              <input
                ref={importInputRef}
                type="file"
                accept="application/json,.json"
                onChange={importSavedConfigs}
                className="hidden"
              />
              <button
                onClick={exportTechnicalPack}
                disabled={!results.isValid}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-fuchsia-300 text-xs font-semibold rounded border border-slate-700"
              >
                Export Tech Pack
              </button>
            </div>
          </div>

          <div className={`rounded-lg border p-4 ${
            recommendationState.level === 'green'
              ? 'bg-emerald-950/30 border-emerald-700 text-emerald-200'
              : recommendationState.level === 'amber'
                ? 'bg-amber-950/30 border-amber-700 text-amber-200'
                : 'bg-rose-950/30 border-rose-700 text-rose-200'
          }`}>
            <h4 className="text-sm font-semibold">Recommendation Semaphore: {recommendationState.title}</h4>
            <p className="text-xs mt-1">{recommendationState.message}</p>
            {topSensitivity && results.isValid && (
              <p className="text-xs mt-2 opacity-90">
                Most sensitive variable now: {topSensitivity.variable} (impact {topSensitivity.impactPercent.toFixed(2)}%)
              </p>
            )}
            {recommendedAdjustment && (
              <div className="mt-2">
                <p className="text-xs font-semibold opacity-95">Recommended next move: {recommendedAdjustment.suggestionText}</p>
                <button
                  onClick={applyRecommendedAdjustment}
                  className="mt-2 px-3 py-1.5 bg-slate-900/70 hover:bg-slate-800 text-xs font-semibold rounded border border-slate-700"
                >
                  Apply Recommendation
                </button>
              </div>
            )}
          </div>

          {selectedComparison && (
            <div className="bg-slate-950 border border-slate-800 rounded-lg p-4">
              <h4 className="text-sm font-semibold text-slate-200 mb-3">Comparison vs Saved Iteration</h4>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div className="bg-slate-900 rounded p-2 border border-slate-800">
                  <div className="text-slate-400">Delta sigma bend</div>
                  <div className="font-mono text-slate-200">
                    {(results.sigmaBend - selectedComparison.results.sigmaBend).toFixed(2)} MPa
                  </div>
                </div>
                <div className="bg-slate-900 rounded p-2 border border-slate-800">
                  <div className="text-slate-400">Delta FS bending</div>
                  <div className="font-mono text-slate-200">
                    {(results.FS_bending - selectedComparison.results.FS_bending).toFixed(3)}
                  </div>
                </div>
                <div className="bg-slate-900 rounded p-2 border border-slate-800">
                  <div className="text-slate-400">Delta FS contact</div>
                  <div className="font-mono text-slate-200">
                    {((results.FS_contact || 0) - (selectedComparison.results.FS_contact || 0)).toFixed(3)}
                  </div>
                </div>
                <div className="bg-slate-900 rounded p-2 border border-slate-800">
                  <div className="text-slate-400">Limiting criterion</div>
                  <div className="font-mono text-slate-200">
                    {results.limitingCriterion} vs {selectedComparison.results.limitingCriterion}
                  </div>
                </div>
              </div>
            </div>
          )}

          {results.isValid && sensitivityRows.length > 0 && (
            <div className="bg-slate-950 border border-slate-800 rounded-lg p-4">
              <h4 className="text-sm font-semibold text-slate-200 mb-3">Sensitivity Ranking (Local +/- perturbation)</h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {sensitivityRows.slice(0, 6).map(row => (
                  <div key={row.variable} className="bg-slate-900 rounded p-3 border border-slate-800">
                    <div className="text-slate-400">{row.variable}</div>
                    <div className="text-slate-200 font-mono mt-1">Impact: {row.impactPercent.toFixed(2)}%</div>
                    <div className="text-slate-500 font-mono">FS+ : {row.plusMetric.toFixed(3)} | FS- : {row.minusMetric.toFixed(3)}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {sensitivityTrend.length > 0 && (
            <div className="bg-slate-950 border border-slate-800 rounded-lg p-4">
              <h4 className="text-sm font-semibold text-slate-200 mb-3">Sensitivity Trend Across Iterations</h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {sensitivityTrend.map(point => (
                  <div key={`${point.label}-${point.timestamp}`} className="bg-slate-900 rounded p-3 border border-slate-800">
                    <div className="text-slate-400">{point.label}</div>
                    <div className="text-slate-200 font-mono mt-1">Top: {point.variable}</div>
                    <div className="text-slate-500 font-mono">Impact: {point.impactPercent.toFixed(2)}%</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Design Status Banner */}
          <div className={`p-4 rounded-xl border flex items-center justify-between ${
            results.isSafe 
              ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300' 
              : 'bg-rose-950/40 border-rose-500/30 text-rose-300'
          }`}>
            <div className="flex items-center gap-3">
                <div className={`p-2 rounded-full ${!hasCalcError && results.isSafe ? 'bg-emerald-500/20' : 'bg-rose-500/20'}`}>
                  {!hasCalcError && results.isSafe ? (
                  <svg className="w-6 h-6 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                  </svg>
                ) : (
                  <svg className="w-6 h-6 text-rose-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                )}
              </div>
              <div>
                <h3 className="font-bold text-base">
                  {hasCalcError ? '✗ INVALID INPUT / CALCULATION ERROR' : (results.isSafe ? '✓ SAFE DESIGN' : '✗ ALERT: UNSAFE DESIGN')}
                </h3>
                <p className="text-xs opacity-80">
                  {hasCalcError
                    ? (results.errorMessage || 'Review input ranges and AGMA/Lewis factors.')
                    : results.isSafe 
                    ? 'The design satisfies all stress requirements.' 
                    : results.standard === 'agma' 
                      ? `Limiting criterion: ${limitingLabel}. Margin to target FS (${inputs.targetFS.toFixed(2)}): ${safetyMargin.toFixed(2)}. Increase module, face width, or upgrade material.` 
                      : 'Bending stress exceeds allowable limits. Increase module, face width, or change material.'}
                </p>
              </div>
            </div>
            <div className="text-right">
              <span className="text-xs block opacity-70">Safety Factor{isAGMA ? ' (Bend/Contact)' : ''}</span>
              <span className="text-2xl font-black">
                {isAGMA 
                  ? `${results.FS_bending.toFixed(2)} / ${results.FS_contact?.toFixed(2) || '-'}`
                  : results.FS_bending.toFixed(2)
                }
              </span>
            </div>
          </div>

          {/* Key Metrics Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-slate-950 p-4 rounded-lg border border-slate-800">
              <span className="text-xs text-slate-400">Pitch Diameter (d)</span>
              <p className="text-xl font-bold text-blue-400 mt-1">{results.d.toFixed(2)} <span className="text-xs text-slate-500">mm</span></p>
            </div>
            <div className="bg-slate-950 p-4 rounded-lg border border-slate-800">
              <span className="text-xs text-slate-400">Nominal Torque (T)</span>
              <p className="text-xl font-bold text-cyan-400 mt-1">{results.T.toFixed(2)} <span className="text-xs text-slate-500">N·m</span></p>
            </div>
            <div className="bg-slate-950 p-4 rounded-lg border border-slate-800">
              <span className="text-xs text-slate-400">Tangential Force (Ft)</span>
              <p className="text-xl font-bold text-indigo-400 mt-1">{results.Ft.toFixed(1)} <span className="text-xs text-slate-500">N</span></p>
            </div>
            <div className="bg-slate-950 p-4 rounded-lg border border-slate-800">
              <span className="text-xs text-slate-400">Bending Stress (σ)</span>
              <p className={`text-xl font-bold mt-1 ${results.sigmaBend > inputs.sigmaAdm ? 'text-rose-400' : 'text-emerald-400'}`}>
                {results.sigmaBend.toFixed(1)} <span className="text-xs text-slate-500">MPa</span>
              </p>
            </div>
          </div>

          {/* AGMA-specific metrics card */}
          {isAGMA && results.sigmaContact !== null && (
            <div className="bg-slate-950 p-4 rounded-lg border border-cyan-800">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div>
                  <span className="text-xs text-slate-400">Contact Stress (σc)</span>
                  <p className={`text-xl font-bold mt-1 ${results.sigmaContact > (results.factors?.sigmaCAdm || 500) ? 'text-rose-400' : 'text-cyan-400'}`}>
                    {results.sigmaContact.toFixed(1)} <span className="text-xs text-slate-500">MPa</span>
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-400">Contact σ_adm</span>
                  <p className="text-xl font-bold mt-1 text-emerald-400">
                    {(results.factors?.sigmaCAdm || 0).toFixed(0)} <span className="text-xs text-slate-500">MPa</span>
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-400">Max Allowable Ft</span>
                  <p className="text-xl font-bold mt-1 text-amber-400">
                    {results.FtMax.toFixed(1)} <span className="text-xs text-slate-500">N</span>
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-400">Elastic Coeff. Cp</span>
                  <p className="text-xl font-bold mt-1 text-purple-400">
                    {(results.factors?.Cp || 0).toFixed(0)} <span className="text-xs text-slate-500">MPa^½</span>
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Factor Details (AGMA) — collapsible */}
          {isAGMA && (
            <div className="bg-slate-950 border border-slate-800 rounded-lg overflow-hidden">
              <button
                onClick={() => setShowFactors(!showFactors)}
                className="w-full px-5 py-3 flex justify-between items-center text-sm font-medium text-slate-300 hover:bg-slate-900 transition border-b border-slate-800"
              >
                <span>🔍 AGMA Factor Details</span>
                <svg className={`w-4 h-4 transition-transform ${showFactors ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              {showFactors && (
                <div className="p-5">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                    <div className="bg-slate-900 rounded p-3 border border-slate-800">
                      <span className="text-xs text-slate-500">Ka (Application)</span>
                      <p className="text-lg font-bold text-blue-400 mt-1">{results.factors.Ka.toFixed(3)}</p>
                    </div>
                    <div className="bg-slate-900 rounded p-3 border border-slate-800">
                      <span className="text-xs text-slate-500">Kv (Dynamic)</span>
                      <p className="text-lg font-bold text-cyan-400 mt-1">{results.factors.Kv.toFixed(3)}</p>
                    </div>
                    <div className="bg-slate-900 rounded p-3 border border-slate-800">
                      <span className="text-xs text-slate-500">Ks (Size)</span>
                      <p className="text-lg font-bold text-indigo-400 mt-1">{results.factors.Ks.toFixed(3)}</p>
                    </div>
                    <div className="bg-slate-900 rounded p-3 border border-slate-800">
                      <span className="text-xs text-slate-500">Km (Load Dist.)</span>
                      <p className="text-lg font-bold text-purple-400 mt-1">{results.factors.Km.toFixed(3)}</p>
                    </div>
                    <div className="bg-slate-900 rounded p-3 border border-slate-800">
                      <span className="text-xs text-slate-500">Yj (Geometry)</span>
                      <p className="text-lg font-bold text-emerald-400 mt-1">{results.factors.Yj.toFixed(4)}</p>
                    </div>
                    <div className="bg-slate-900 rounded p-3 border border-slate-800">
                      <span className="text-xs text-slate-500">I (Surface)</span>
                      <p className="text-lg font-bold text-amber-400 mt-1">{results.factors.I.toFixed(4)}</p>
                    </div>
                    <div className="bg-slate-900 rounded p-3 border border-slate-800">
                      <span className="text-xs text-slate-500">Kb (Rim Thickness)</span>
                      <p className="text-lg font-bold text-rose-400 mt-1">{results.factors.Kb.toFixed(2)}</p>
                    </div>
                    <div className="bg-slate-900 rounded p-3 border border-slate-800">
                      <span className="text-xs text-slate-500">u (Gear Ratio)</span>
                      <p className="text-lg font-bold text-slate-200 mt-1">{results.factors.gearRatio.toFixed(2)}</p>
                    </div>
                  </div>
                  <div className="mt-3 text-xs text-slate-500 bg-slate-900 rounded p-3 border border-slate-800">
                    <p>Pinion: <span className="text-slate-300">{results.factors.pinionMat}</span> | 
                    Gear: <span className="text-slate-300">{results.factors.gearMat}</span> | 
                    Qv: <span className="text-slate-300">{results.factors.Qv}</span> | 
                    Mounting: <span className="text-slate-300 capitalize">{results.factors.mountingPrecision}</span></p>
                    <p>AGMA mode: <span className="text-slate-300">{results.factors.agmaFactorMode}</span> |
                    <span className="text-slate-400 ml-2">Ks/Km/Kb:</span> <span className="text-slate-300">{results.factors.Ks.toFixed(3)} / {results.factors.Km.toFixed(3)} / {results.factors.Kb.toFixed(3)}</span></p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Central Tabbed Panel: CAD Model / Charts / Formulas */}
          <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
            <div className="flex border-b border-slate-800 bg-slate-900">
              <button
                onClick={() => setActiveTab('design')}
                className={`px-5 py-3 text-sm font-medium border-b-2 transition ${
                  activeTab === 'design' ? 'border-blue-500 text-blue-400 bg-slate-950' : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                Vector Plan View (SVG)
              </button>
              <button
                onClick={() => setActiveTab('charts')}
                className={`px-5 py-3 text-sm font-medium border-b-2 transition ${
                  activeTab === 'charts' ? 'border-blue-500 text-blue-400 bg-slate-950' : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                Parametric Analysis
              </button>
              <button
                onClick={() => setActiveTab('formulas')}
                className={`px-5 py-3 text-sm font-medium border-b-2 transition ${
                  activeTab === 'formulas' ? 'border-blue-500 text-blue-400 bg-slate-950' : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {isAGMA ? 'AGMA Equations & Factors' : 'Equations & Calculation Details'}
              </button>
            </div>

            <div className="p-5">
              {activeTab === 'design' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                  <GearSVG m={inputs.m} N={inputs.N} d={results.d} da={results.da} df={results.df} phi={inputs.phi} b={inputs.b} />
                  
                  <div className="space-y-3 text-sm">
                    <h4 className="font-bold text-slate-200 border-b border-slate-800 pb-2">Geometric Specifications</h4>
                    <div className="flex justify-between py-1 border-b border-slate-800/50">
                      <span className="text-slate-400">Outside Diameter (da):</span>
                      <span className="font-mono text-slate-200">{results.da.toFixed(2)} mm</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-800/50">
                      <span className="text-slate-400">Root Diameter (df):</span>
                      <span className="font-mono text-slate-200">{results.df.toFixed(2)} mm</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-800/50">
                      <span className="text-slate-400">Circular Pitch (p):</span>
                      <span className="font-mono text-slate-200">{results.p.toFixed(2)} mm</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-800/50">
                      <span className="text-slate-400">Linear Velocity (vt):</span>
                      <span className="font-mono text-slate-200">{results.vt.toFixed(2)} m/s</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-800/50">
                      <span className="text-slate-400">{isAGMA ? 'AGMA Yj Factor:' : 'Lewis Y Factor:'}</span>
                      <span className="font-mono text-slate-200">{results.Y.toFixed(4)}</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-slate-400">Max Allowable Load:</span>
                      <span className="font-mono text-emerald-400 font-bold">{results.FtMax.toFixed(1)} N</span>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'charts' && <Charts inputs={inputs} standard={inputs.standard} />}

              {activeTab === 'formulas' && (
                <div className="space-y-4 text-sm text-slate-300">
                  {!isAGMA ? (
                    <>
                      <div className="p-4 bg-slate-900 rounded-lg border border-slate-800 space-y-2">
                        <h4 className="font-bold text-blue-400">1. Basic Lewis Equation (Bending)</h4>
                        <p className="font-mono bg-slate-950 p-2 rounded text-slate-200">σ = Ft / (b · m · Y)</p>
                        <p className="text-xs text-slate-400">Where σ is the tangential stress at the tooth root, Ft is the tangential force, b is the face width, m is the module, and Y is the Lewis form factor.</p>
                      </div>

                      <div className="p-4 bg-slate-900 rounded-lg border border-slate-800 space-y-2">
                        <h4 className="font-bold text-cyan-400">2. Lewis Form Factor (Y) for 20°</h4>
                        <p className="font-mono bg-slate-950 p-2 rounded text-slate-200">Y = 0.484 − (2.87 / N)</p>
                        <p className="text-xs text-slate-400">For 14.5°: Y = 0.39 − (2.15 / N)</p>
                      </div>

                      <div className="p-4 bg-slate-900 rounded-lg border border-slate-800 space-y-2">
                        <h4 className="font-bold text-indigo-400">3. Dynamics & Kinematics</h4>
                        <p className="font-mono bg-slate-950 p-2 rounded text-slate-200">d = m · N</p>
                        <p className="font-mono bg-slate-950 p-2 rounded text-slate-200">vt = (π · d · n) / 60000  [m/s]</p>
                        <p className="font-mono bg-slate-950 p-2 rounded text-slate-200">Ft = P / vt  [N]</p>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="p-4 bg-slate-900 rounded-lg border border-cyan-800 space-y-2">
                        <h4 className="font-bold text-cyan-400">1. AGMA Bending Stress</h4>
                        <p className="font-mono bg-slate-950 p-2 rounded text-slate-200">σ = Ft · Ka · Kv · Ks · Km · Kb / (b · m · Yj)</p>
                        <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs mt-2">
                          <span>Ka (Application) = <span className="text-cyan-300">{results.factors.Ka.toFixed(3)}</span></span>
                          <span>Kv (Dynamic) = <span className="text-cyan-300">{results.factors.Kv.toFixed(3)}</span></span>
                          <span>Ks (Size) = <span className="text-cyan-300">{results.factors.Ks.toFixed(3)}</span></span>
                          <span>Km (Load Dist.) = <span className="text-cyan-300">{results.factors.Km.toFixed(3)}</span></span>
                          <span>Kb (Rim) = <span className="text-cyan-300">{results.factors.Kb.toFixed(3)}</span></span>
                          <span>Yj (Geometry) = <span className="text-cyan-300">{results.factors.Yj.toFixed(4)}</span></span>
                        </div>
                      </div>

                      <div className="p-4 bg-slate-900 rounded-lg border border-cyan-800 space-y-2">
                        <h4 className="font-bold text-emerald-400">2. AGMA Contact Stress (Pitting)</h4>
                        <p className="font-mono bg-slate-950 p-2 rounded text-slate-200">σc = Cp · √(Ft · Ka · Kv · Ks · Km / (b · d · I))</p>
                        <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs mt-2">
                          <span>Cp (Elastic Coeff.) = <span className="text-emerald-300">{results.factors.Cp.toFixed(0)}</span></span>
                          <span>I (Surface Factor) = <span className="text-emerald-300">{results.factors.I.toFixed(4)}</span></span>
                          <span>u (Gear Ratio) = <span className="text-emerald-300">{results.factors.gearRatio.toFixed(2)}</span></span>
                          <span>σc_adm = <span className="text-emerald-300">{results.factors.sigmaCAdm.toFixed(0)} MPa</span></span>
                        </div>
                      </div>

                      <div className="p-4 bg-slate-900 rounded-lg border border-cyan-800 space-y-2">
                        <h4 className="font-bold text-purple-400">3. AGMA Factor Details</h4>
                        <div className="text-xs space-y-1">
                          <p><span className="text-slate-400">Kv formula:</span> Kv = max(1, (A + √(200·vt)) / A), where A = 50 + 56·(1 − B), B = (12 − Qv)^(2/3) / 4</p>
                          <p><span className="text-slate-400">Pinion material:</span> {results.factors.pinionMat}</p>
                          <p><span className="text-slate-400">Gear material:</span> {results.factors.gearMat}</p>
                          <p><span className="text-slate-400">Quality:</span> Qv = {results.factors.Qv} | 
                          <span className="text-slate-400 ml-2">Mounting:</span> {mountLabels[results.factors.mountingPrecision]}</p>
                          <p><span className="text-slate-400">Target FS:</span> {results.factors.targetFS} | 
                          <span className="text-slate-400 ml-2">FS_bending:</span> {results.FS_bending.toFixed(2)} | 
                          <span className="text-slate-400 ml-2">FS_contact:</span> {results.FS_contact?.toFixed(2) || '-'}</p>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}