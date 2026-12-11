import * as THREE from "three";

const interceptZ = -1180;
const touchdownZ = -640;
const exitZ = 344;

// Reserve the runway during merge, final approach, rollout, and runway exit.
// The terminal-side taxi starts only after the aircraft has cleared the strip.
export function createLandingPath(schedule, sampleHolding, groundHeight) {
  const { assignedAt, touchdownAt, rolloutAt, clearAt, slot } = schedule;
  const finalStart = touchdownAt - 9;
  const finalHeight = groundHeight + 30;
  const start = new THREE.Vector3();
  const startDirection = new THREE.Vector3();
  sampleHolding(assignedAt, start, startDirection);

  const merge = new THREE.CubicBezierCurve3(
    start,
    start.clone().addScaledVector(startDirection, 215),
    new THREE.Vector3(0, finalHeight + 8, interceptZ - 247),
    new THREE.Vector3(0, finalHeight, interceptZ),
  );
  const exit = new THREE.CubicBezierCurve3(
    new THREE.Vector3(0, groundHeight, exitZ),
    new THREE.Vector3(0, groundHeight, 368),
    new THREE.Vector3(22, groundHeight, 365),
    new THREE.Vector3(56, groundHeight, 365),
  );
  const parkingX = slot % 2 === 0 ? 184 : 228;
  const parkingZ = 133 + Math.floor(slot / 2) * 70;
  const taxi = new THREE.CatmullRomCurve3([
    new THREE.Vector3(56, groundHeight, 365),
    new THREE.Vector3(118, groundHeight, 365),
    new THREE.Vector3(139, groundHeight, 351),
    new THREE.Vector3(141, groundHeight, parkingZ),
    new THREE.Vector3(parkingX, groundHeight, parkingZ),
  ]);

  function sample(time, output) {
    if (time < assignedAt) return sampleHolding(time, output);
    if (time < finalStart) return merge.getPointAt((time - assignedAt) / (finalStart - assignedAt), output);
    if (time < touchdownAt) {
      const progress = (time - finalStart) / (touchdownAt - finalStart);
      return output.set(0, groundHeight + 30 * (1 - progress) ** 1.3,
        THREE.MathUtils.lerp(interceptZ, touchdownZ, progress));
    }
    if (time < rolloutAt) {
      const progress = (time - touchdownAt) / (rolloutAt - touchdownAt);
      return output.set(0, groundHeight, THREE.MathUtils.lerp(touchdownZ, exitZ, 1 - (1 - progress) ** 1.45));
    }
    if (time < clearAt) return exit.getPointAt((time - rolloutAt) / (clearAt - rolloutAt), output);
    return taxi.getPointAt(THREE.MathUtils.clamp((time - clearAt) / 24, 0, 1), output);
  }

  return { sample, touchdownAt };
}

export function createTakeoffPath(schedule, gate, groundHeight) {
  const { assignedAt, lineupAt, liftoffAt, clearAt } = schedule;
  const startZ = -620;
  const liftZ = 440;
  const taxi = new THREE.CatmullRomCurve3([
    [gate.x, gate.z], [166, gate.z], [115, gate.z - 48],
    [115, -585], [110, -640], [76, -655], [29, -655], [5, -647], [0, startZ],
  ].map(([x, z]) => new THREE.Vector3(x, groundHeight, z)));

  function sample(time, output) {
    if (time < lineupAt) {
      return taxi.getPointAt(THREE.MathUtils.clamp((time - assignedAt) / (lineupAt - assignedAt), 0, 1), output);
    }
    if (time < liftoffAt) {
      const progress = (time - lineupAt) / (liftoffAt - lineupAt);
      return output.set(0, groundHeight, THREE.MathUtils.lerp(startZ, liftZ, progress ** 1.6));
    }
    const elapsed = time - liftoffAt;
    return output.set(0, groundHeight + elapsed * 7, liftZ + elapsed * 92);
  }

  return { sample, liftoffAt, leaveAt: clearAt + 22 };
}
