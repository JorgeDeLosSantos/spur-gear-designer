function Charts({ inputs, standard }) {
  const chartRef1 = React.useRef(null);
  const chartRef2 = React.useRef(null);
  const chartRef3 = React.useRef(null);

  const instancesRef = React.useRef({});

  React.useEffect(() => {
    // Destroy previous charts to avoid overlap
    Object.values(instancesRef.current).forEach(chart => chart?.destroy());

    // Common style configuration
    const commonOptions = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: '#94a3b8' } }
      },
      scales: {
        x: { ticks: { color: '#64748b' }, grid: { color: '#334155' } },
        y: { ticks: { color: '#64748b' }, grid: { color: '#334155' } }
      }
    };

    // 1. Stress vs Module (m)
    const mValues = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    const sigmaVsM = mValues.map(m => {
      const result = calculateGear({ ...inputs, m, standard });
      return result.isValid === false ? null : result.sigmaBend;
    });

    const ctx1 = chartRef1.current.getContext('2d');
    instancesRef.current.chart1 = new Chart(ctx1, {
      type: 'line',
      data: {
        labels: mValues,
        datasets: [
          { label: 'Stress (MPa)', data: sigmaVsM, borderColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.1)', fill: true, tension: 0.3 },
          { label: 'Allowable Stress', data: mValues.map(() => inputs.sigmaAdm), borderColor: '#ef4444', borderDash: [5, 5], pointRadius: 0 }
        ]
      },
      options: { ...commonOptions, plugins: { ...commonOptions.plugins, title: { display: true, text: 'Stress vs. Module (m)', color: '#f8fafc' } } }
    });

    // 2. Stress vs Face Width (b)
    const bValues = Array.from({ length: 10 }, (_, i) => (i + 1) * 10);
    const sigmaVsB = bValues.map(b => {
      const result = calculateGear({ ...inputs, b, standard });
      return result.isValid === false ? null : result.sigmaBend;
    });

    const ctx2 = chartRef2.current.getContext('2d');
    instancesRef.current.chart2 = new Chart(ctx2, {
      type: 'line',
      data: {
        labels: bValues,
        datasets: [
          { label: 'Stress (MPa)', data: sigmaVsB, borderColor: '#06b6d4', backgroundColor: 'rgba(6, 182, 212, 0.1)', fill: true, tension: 0.3 },
          { label: 'Allowable Stress', data: bValues.map(() => inputs.sigmaAdm), borderColor: '#ef4444', borderDash: [5, 5], pointRadius: 0 }
        ]
      },
      options: { ...commonOptions, plugins: { ...commonOptions.plugins, title: { display: true, text: 'Stress vs. Face Width b (mm)', color: '#f8fafc' } } }
    });

    // 3. Stress vs Number of Teeth (N)
    const nValues = [12, 16, 20, 25, 30, 40, 50, 60, 80, 100];
    const sigmaVsN = nValues.map(N => {
      const result = calculateGear({ ...inputs, N, standard });
      return result.isValid === false ? null : result.sigmaBend;
    });

    const ctx3 = chartRef3.current.getContext('2d');
    instancesRef.current.chart3 = new Chart(ctx3, {
      type: 'line',
      data: {
        labels: nValues,
        datasets: [
          { label: 'Stress (MPa)', data: sigmaVsN, borderColor: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.1)', fill: true, tension: 0.3 },
          { label: 'Allowable Stress', data: nValues.map(() => inputs.sigmaAdm), borderColor: '#ef4444', borderDash: [5, 5], pointRadius: 0 }
        ]
      },
      options: { ...commonOptions, plugins: { ...commonOptions.plugins, title: { display: true, text: 'Stress vs. Number of Teeth (N)', color: '#f8fafc' } } }
    });

    return () => {
      Object.values(instancesRef.current).forEach(chart => chart?.destroy());
    };
  }, [inputs, standard]);

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 w-full">
      <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 h-64">
        <canvas ref={chartRef1}></canvas>
      </div>
      <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 h-64">
        <canvas ref={chartRef2}></canvas>
      </div>
      <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 h-64">
        <canvas ref={chartRef3}></canvas>
      </div>
    </div>
  );
}