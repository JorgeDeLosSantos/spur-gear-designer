/**
 * gearSTL.js
 * Generates STL (stereolithography) files from gear profiles.
 */

/**
 * Generates an ASCII STL string from a gear profile.
 * The profile is extruded along the Z axis by the face width.
 * 
 * @param {number} N - Number of teeth
 * @param {number} m - Module (mm)
 * @param {number} phi - Pressure angle (degrees)
 * @param {number} b - Face width (mm)
 * @param {number} [numPoints=30] - Points per involute flank
 * @returns {string} ASCII STL file content
 */
function generateGearSTL(N, m, phi, b, numPoints = 30) {
  const profile = generateGearProfile(N, m, phi, numPoints);
  const numProfile = profile.length;
  
  // Shaft hole radius (proportional to root diameter)
  const rPitch = (m * N) / 2;
  const rRoot = rPitch - 1.25 * m;
  const rShaft = Math.max(rRoot * 0.35, 5); // minimum 5mm
  
  // Generate shaft hole profile with same point count as outer profile
  // to avoid many-to-one mappings that create degenerate triangles.
  const numShaftPoints = numProfile;
  const shaftProfile = [];
  for (let i = 0; i < numShaftPoints; i++) {
    const a = (i / numShaftPoints) * 2 * Math.PI;
    shaftProfile.push({ x: rShaft * Math.cos(a), y: rShaft * Math.sin(a) });
  }
  
  let stl = '';
  
  // Write STL header
  stl += `solid spur_gear_N${N}_m${m}\n`;
  
  // Helper: write a triangle
  function writeTriangle(x1, y1, z1, x2, y2, z2, x3, y3, z3) {
    // Calculate normal
    const ux = x2 - x1, uy = y2 - y1, uz = z2 - z1;
    const vx = x3 - x1, vy = y3 - y1, vz = z3 - z1;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    const nnx = len > 0 ? nx / len : 0;
    const nny = len > 0 ? ny / len : 0;
    const nnz = len > 0 ? nz / len : 0;
    
    stl += `  facet normal ${nnx.toFixed(6)} ${nny.toFixed(6)} ${nnz.toFixed(6)}\n`;
    stl += `    outer loop\n`;
    stl += `      vertex ${x1.toFixed(4)} ${y1.toFixed(4)} ${z1.toFixed(4)}\n`;
    stl += `      vertex ${x2.toFixed(4)} ${y2.toFixed(4)} ${z2.toFixed(4)}\n`;
    stl += `      vertex ${x3.toFixed(4)} ${y3.toFixed(4)} ${z3.toFixed(4)}\n`;
    stl += `    endloop\n`;
    stl += `  endfacet\n`;
  }
  
  // --- SIDE WALLS (outer profile) ---
  // Connect consecutive profile points with quads (2 triangles each)
  for (let i = 0; i < numProfile; i++) {
    const j = (i + 1) % numProfile;
    const p1 = profile[i];
    const p2 = profile[j];
    
    // Two triangles for the quad: (p1_bottom, p2_bottom, p1_top) and (p2_bottom, p2_top, p1_top)
    writeTriangle(p1.x, p1.y, 0, p2.x, p2.y, 0, p1.x, p1.y, b);
    writeTriangle(p2.x, p2.y, 0, p2.x, p2.y, b, p1.x, p1.y, b);
  }
  
  // --- SIDE WALLS (shaft hole, reversed normals) ---
  for (let i = 0; i < numShaftPoints; i++) {
    const j = (i + 1) % numShaftPoints;
    const p1 = shaftProfile[i];
    const p2 = shaftProfile[j];
    
    // Reversed winding order for inner walls
    writeTriangle(p1.x, p1.y, 0, p1.x, p1.y, b, p2.x, p2.y, 0);
    writeTriangle(p2.x, p2.y, 0, p1.x, p1.y, b, p2.x, p2.y, b);
  }
  
  // --- BOTTOM FACE (Z=0) ---
  // Fan triangulate the area between shaft hole and outer profile
  // We need to triangulate the 2D region with a hole
  // Strategy: create a connecting bridge, then fan from centroid
  
  // Bottom face: connect each outer segment to corresponding inner segment.
  for (let i = 0; i < numProfile; i++) {
    const j = (i + 1) % numProfile;
    const si = i;
    const sj = j;
    
    const p1 = profile[i];
    const p2 = profile[j];
    const s1 = shaftProfile[si];
    const s2 = shaftProfile[sj];
    
    // Two triangles: (p1, p2, s1) and (p2, s2, s1)
    // Bottom face normals should point downward (negative Z)
    writeTriangle(p1.x, p1.y, 0, p2.x, p2.y, 0, s1.x, s1.y, 0);
    writeTriangle(p2.x, p2.y, 0, s2.x, s2.y, 0, s1.x, s1.y, 0);
  }
  
  // --- TOP FACE (Z=b) ---
  // Same as bottom but reversed winding and at Z=b
  for (let i = 0; i < numProfile; i++) {
    const j = (i + 1) % numProfile;
    const si = i;
    const sj = j;
    
    const p1 = profile[i];
    const p2 = profile[j];
    const s1 = shaftProfile[si];
    const s2 = shaftProfile[sj];
    
    // Reversed winding for top face (normals point upward, positive Z)
    writeTriangle(p1.x, p1.y, b, s1.x, s1.y, b, p2.x, p2.y, b);
    writeTriangle(p2.x, p2.y, b, s1.x, s1.y, b, s2.x, s2.y, b);
  }
  
  // Close STL
  stl += `endsolid spur_gear_N${N}_m${m}\n`;
  
  return stl;
}

/**
 * Triggers a download of the STL file.
 */
function downloadSTL(N, m, phi, b) {
  const stlContent = generateGearSTL(N, m, phi, b);
  const blob = new Blob([stlContent], { type: 'application/sla' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `gear_m${m}_z${N}.stl`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}