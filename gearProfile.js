/**
 * gearProfile.js
 * Generates true involute tooth profiles for spur gears.
 * Used by GearSVG.jsx for display and by STL export for 3D geometry.
 */

/**
 * Generates a single point on the involute curve.
 * @param {number} rb - Base circle radius (mm)
 * @param {number} t - Parameter (radians), typically 0 to some max
 * @returns {{x: number, y: number}} Point on the involute
 */
function involutePoint(rb, t) {
  return {
    x: rb * (Math.cos(t) + t * Math.sin(t)),
    y: rb * (Math.sin(t) - t * Math.cos(t))
  };
}

/**
 * Returns the polar angle (in radians) of an involute point at parameter t.
 */
function involutePolarAngle(t) {
  return Math.atan2(Math.sin(t) - t * Math.cos(t), Math.cos(t) + t * Math.sin(t));
}

/**
 * Returns the radius of an involute point at parameter t on base circle rb.
 */
function involuteRadius(rb, t) {
  return rb * Math.sqrt(1 + t * t);
}

/**
 * Generates the full 2D profile of a spur gear.
 * Returns an array of {x, y} points forming the complete gear outline.
 * The gear is centered at (0, 0).
 * 
 * @param {number} N - Number of teeth
 * @param {number} m - Module (mm)
 * @param {number} phi - Pressure angle (degrees)
 * @param {number} [numPoints=20] - Points per involute flank
 * @returns {Array<{x: number, y: number}>} Complete gear profile (closed loop)
 */
function generateGearProfile(N, m, phi, numPoints = 20) {
  const phiRad = phi * Math.PI / 180;
  
  // Radii
  const rPitch = (m * N) / 2;
  const rBase = rPitch * Math.cos(phiRad);
  const rOuter = rPitch + m;
  const rRoot = rPitch - 1.25 * m;
  
  // Angular pitch
  const angleStep = (2 * Math.PI) / N;
  
  // Involute roll angle at pressure angle: inv(phi) = tan(phi) - phi
  const invPhi = Math.tan(phiRad) - phiRad;
  
  // Angular half-thickness at pitch circle
  const halfToothAngle = Math.PI / (2 * N) + invPhi;
  
  // Involute parameter limits
  const tMax = Math.sqrt(Math.max(0, (rOuter / rBase) ** 2 - 1));
  
  // For a given tooth i and a given angle a (relative to tooth center at angle 0),
  // determine the radius of the gear profile at that angle.
  // This function returns the radius for a single tooth centered at angle 0.
  function toothRadiusAtAngle(a) {
    // a is the angle from tooth centerline, in range [-angleStep/2, angleStep/2]
    const absA = Math.abs(a);
    
    // Check if we're on the tooth (between the two flanks)
    // The right flank is at angle = involutePolarAngle(t) - halfToothAngle
    // The left flank is at angle = halfToothAngle - involutePolarAngle(t)
    // For a given angle a, we need to find the involute parameter t such that
    // the involute point is at that angle, then return the radius at that t.
    
    // On the tooth (between the two flanks at the outside)
    if (absA <= halfToothAngle - involutePolarAngle(tMax)) {
      // We're on the top arc (outside circle)
      return rOuter;
    }
    
    // On the right flank (negative angles) or left flank (positive angles)
    // We need to find t such that involutePolarAngle(t) = halfToothAngle - absA
    // This is a nonlinear equation, but we can solve it iteratively
    // For now, use a binary search
    if (absA < halfToothAngle) {
      // We're on the involute flank
      const targetAngle = halfToothAngle - absA;
      
      // Binary search for t
      let lo = 0;
      let hi = tMax;
      const tolerance = 1e-6;
      let iter = 0;
      while (hi - lo > tolerance && iter < 50) {
        const mid = (lo + hi) / 2;
        const angle = involutePolarAngle(mid);
        if (angle < targetAngle) {
          lo = mid;
        } else {
          hi = mid;
        }
        iter++;
      }

      if (iter >= 50) {
        return rRoot;
      }

      const t = (lo + hi) / 2;
      return involuteRadius(rBase, t);
    }
    
    // We're in the tooth space (root area)
    // Return the root radius (with fillet blending)
    return rRoot;
  }
  
  // Generate the profile by sampling angles around the gear
  const profile = [];
  const totalPoints = N * (numPoints * 2 + 10); // flanks + top + root
  
  for (let i = 0; i < totalPoints; i++) {
    const a = (i / totalPoints) * 2 * Math.PI;
    
    // Determine which tooth this angle belongs to
    const toothIndex = Math.floor(a / angleStep);
    const localAngle = a - (toothIndex + 0.5) * angleStep; // angle relative to tooth center
    
    const r = toothRadiusAtAngle(localAngle);
    profile.push({ x: r * Math.cos(a), y: r * Math.sin(a) });
  }
  
  return profile;
}

/**
 * Converts a gear profile to SVG path string.
 * @param {Array<{x: number, y: number}>} profile - Array of 2D points
 * @param {number} centerX - SVG center X
 * @param {number} centerY - SVG center Y
 * @param {number} scale - Scale factor
 * @returns {string} SVG path data
 */
function profileToSVGPath(profile, centerX, centerY, scale) {
  if (profile.length === 0) return '';
  
  let path = '';
  for (let i = 0; i < profile.length; i++) {
    const x = centerX + profile[i].x * scale;
    const y = centerY + profile[i].y * scale;
    if (i === 0) {
      path += `M ${x} ${y} `;
    } else {
      path += `L ${x} ${y} `;
    }
  }
  path += 'Z';
  return path;
}