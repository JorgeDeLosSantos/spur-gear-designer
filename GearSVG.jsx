function GearSVG({ m, N, d, da, df, phi, b }) {
  const svgSize = 400;
  const center = svgSize / 2;
  const scale = (svgSize * 0.4) / (da / 2 || 1);

  const rPitch = (d / 2) * scale;
  const rOuter = (da / 2) * scale;
  const rRoot = Math.max(0, (df / 2) * scale);
  const rShaft = Math.max(rRoot * 0.35, 5 * scale); // Match STL minimum shaft hole of 5 mm

  // Generate involute profile
  const gearProfile = React.useMemo(() => {
    return generateGearProfile(N, m, phi, 20);
  }, [N, m, phi]);

  const svgPath = profileToSVGPath(gearProfile, center, center, scale);

  const downloadSVG = () => {
    const svgElement = document.getElementById('gear-svg-container');
    const svgData = new XMLSerializer().serializeToString(svgElement);
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl = URL.createObjectURL(svgBlob);
    const downloadLink = document.createElement('a');
    downloadLink.href = svgUrl;
    downloadLink.download = `gear_m${m}_z${N}.svg`;
    document.body.appendChild(downloadLink);
    downloadLink.click();
    document.body.removeChild(downloadLink);
  };

  return (
    <div className="flex flex-col items-center w-full">
      <div className="relative border border-slate-700 rounded-lg bg-slate-950 p-4 w-full flex justify-center">
        <svg
          id="gear-svg-container"
          width={svgSize}
          height={svgSize}
          viewBox={`0 0 ${svgSize} ${svgSize}`}
          className="max-w-full h-auto"
        >
          {/* CAD Grid Background */}
          <defs>
            <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#1e293b" strokeWidth="0.5" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#grid)" />

          {/* Root Circle */}
          <circle cx={center} cy={center} r={rRoot} fill="none" stroke="#64748b" strokeWidth="1" strokeDasharray="4 4" />

          {/* Base Circle */}
          {(() => {
            const rBase = (d / 2) * Math.cos(phi * Math.PI / 180) * scale;
            return (
              <circle cx={center} cy={center} r={rBase} fill="none" stroke="#f59e0b" strokeWidth="0.8" strokeDasharray="3 3" opacity="0.6" />
            );
          })()}

          {/* Pitch Circle */}
          <circle cx={center} cy={center} r={rPitch} fill="none" stroke="#06b6d4" strokeWidth="1.5" strokeDasharray="6 3" />

          {/* Outside Circle */}
          <circle cx={center} cy={center} r={rOuter} fill="none" stroke="#475569" strokeWidth="1" strokeDasharray="2 2" />

          {/* Tooth Geometry — Involute Profile */}
          <path d={svgPath} fill="rgba(59, 130, 246, 0.15)" stroke="#3b82f6" strokeWidth="1.5" />

          {/* Central shaft and approximate keyway */}
          <circle cx={center} cy={center} r={rShaft} fill="#0f172a" stroke="#94a3b8" strokeWidth="1.5" />

          {/* Center Cross */}
          <line x1={center - 15} y1={center} x2={center + 15} y2={center} stroke="#ef4444" strokeWidth="1" />
          <line x1={center} y1={center - 15} x2={center} y2={center + 15} stroke="#ef4444" strokeWidth="1" />
        </svg>

        {/* Layer Legend */}
        <div className="absolute top-2 left-2 text-xs bg-slate-900/80 p-2 rounded border border-slate-800 space-y-1">
          <div className="flex items-center gap-2"><span className="w-3 h-0.5 bg-cyan-400"></span> Pitch (d)</div>
          <div className="flex items-center gap-2"><span className="w-3 h-0.5 bg-blue-500"></span> Involute Profile</div>
          <div className="flex items-center gap-2"><span className="w-3 h-0.5 bg-amber-500"></span> Base Circle</div>
          <div className="flex items-center gap-2"><span className="w-3 h-0.5 stroke-slate-500 border-t border-dashed w-3"></span> Root (df)</div>
        </div>
      </div>

      <div className="flex gap-3 mt-3">
        <button
          onClick={downloadSVG}
          className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-cyan-400 text-sm font-semibold rounded-md border border-slate-600 transition flex items-center gap-2"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          Export SVG
        </button>
        <button
          onClick={() => downloadSTL(N, m, phi, b)}
          className="px-4 py-2 bg-emerald-800 hover:bg-emerald-700 text-emerald-300 text-sm font-semibold rounded-md border border-emerald-600 transition flex items-center gap-2"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
          </svg>
          Export STL (3D)
        </button>
      </div>
    </div>
  );
}