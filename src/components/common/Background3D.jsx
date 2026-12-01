import React from 'react';

/**
 * Background3D
 * Clean, lightweight Neumorphic ambient surface for the FinSight User Panel.
 * Avoids distracting continuous animations or dark glassmorphic overlays.
 */
export function Background3D() {
  return (
    <div className="fintech-3d-bg" aria-hidden="true">
      <div className="bg-gradient-base" />
    </div>
  );
}
