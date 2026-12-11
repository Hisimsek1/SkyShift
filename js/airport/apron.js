import * as THREE from "three";

export const gates = [
  { x: 288, z: 160 },
  { x: 288, z: 271 },
  { x: 288, z: 382 },
  { x: 288, z: 493 },
];

function box(parent, material, width, height, length, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, length), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

export function buildTerminal() {
  const terminal = new THREE.Group();
  const walls = new THREE.MeshStandardMaterial({ color: "#a1a8ad", roughness: 0.86 });
  const roof = new THREE.MeshStandardMaterial({ color: "#65727d", roughness: 0.8 });
  const glazing = new THREE.MeshStandardMaterial({
    color: "#324d63", roughness: 0.54, metalness: 0.25,
    emissive: "#456d82", emissiveIntensity: 0.22,
  });
  const windows = new THREE.MeshBasicMaterial({ color: "#c8ae84" });
  const stripe = new THREE.MeshBasicMaterial({ color: "#b29959" });
  const curb = new THREE.MeshStandardMaterial({ color: "#424951", roughness: 0.96 });
  const service = new THREE.MeshStandardMaterial({ color: "#bfccd4", roughness: 0.78 });
  const tires = new THREE.MeshStandardMaterial({ color: "#23272a", roughness: 1 });

  box(terminal, curb, 165, 0.26, 465, 463, -0.12, 320);
  box(terminal, walls, 48, 15, 425, 402, 7.5, 325);
  box(terminal, roof, 54, 1.7, 432, 402, 15.9, 325);
  box(terminal, glazing, 0.32, 7, 420, 377.85, 9, 325);
  box(terminal, glazing, 0.32, 5.5, 414, 426.16, 9, 325);
  box(terminal, walls, 27, 5, 161, 410, 19, 325);
  box(terminal, roof, 32, 0.72, 167, 410, 21.7, 325);

  for (let z = 118; z <= 532; z += 8) {
    box(terminal, walls, 0.7, 7, 0.44, 377.6, 9, z);
    box(terminal, windows, 0.35, 0.22, 3.8, 377.51, 10.5, z + 3);
  }

  for (const { x, z } of gates) {
    box(terminal, stripe, 82, 0.025, 0.24, x - 13, 0.075, z);
    box(terminal, stripe, 16, 0.025, 0.31, x + 14, 0.078, z);
    for (const side of [-1, 1]) {
      box(terminal, stripe, 66, 0.025, 0.17, x + 3, 0.077, z + side * 26);
    }
    const bridgeStart = 307;
    const bridgeLength = 71;
    box(terminal, walls, bridgeLength, 2.8, 4.6, bridgeStart + bridgeLength / 2, 4.8, z - 9);
    box(terminal, glazing, bridgeLength - 4, 1.15, 0.19, bridgeStart + bridgeLength / 2, 5.25, z - 11.34);
    box(terminal, roof, 6.5, 3.4, 6.3, bridgeStart, 4.5, z - 6);
    box(terminal, roof, 1.15, 4, 1.15, bridgeStart + 17, 2, z - 9);

    const vehicleX = 321;
    const vehicleZ = z + 32;
    box(terminal, service, 6.1, 1.65, 2.4, vehicleX, 1.2, vehicleZ);
    box(terminal, glazing, 1.55, 0.7, 2.3, vehicleX + 2.6, 2.05, vehicleZ);
    for (const offset of [-1.8, 1.8]) {
      box(terminal, tires, 0.92, 0.78, 2.55, vehicleX + offset, 0.43, vehicleZ);
    }
  }

  return terminal;
}
