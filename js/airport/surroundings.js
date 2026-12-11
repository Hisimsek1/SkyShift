import * as THREE from "three";

const matte = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.94 });

function slab(group, material, width, length, x, z, height = 0.065) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, height, z);
  group.add(mesh);
}

function boxes(group, material, entries) {
  const meshes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, entries.length);
  const transform = new THREE.Object3D();
  entries.forEach(([x, y, z, width, height, length], index) => {
    transform.position.set(x, y, z);
    transform.scale.set(width, height, length);
    transform.updateMatrix();
    meshes.setMatrixAt(index, transform.matrix);
  });
  meshes.instanceMatrix.needsUpdate = true;
  group.add(meshes);
}

function addGroundAccess(group, road, marking) {
  const parking = matte("#596063");
  slab(group, road, 20, 1970, 665, 240);
  slab(group, road, 327, 16, 510, 343);
  slab(group, road, 223, 15, 767, 676);
  slab(group, road, 220, 15, 768, -215);
  slab(group, parking, 150, 154, 559, 250, 0.049);
  slab(group, parking, 125, 169, 568, 463, 0.049);

  const paint = ["#d9dfdd", "#435b73", "#86675c", "#779293"];
  const cars = paint.map(() => []);
  const carRoofs = [];
  const parkingMarks = [];
  for (const [left, firstRow, spaces] of [[496, 193, 24], [517, 400, 19]]) {
    for (let row = 0; row < 4; row += 1) {
      const z = firstRow + row * 35;
      for (let space = 0; space < spaces; space += 1) {
        const lineX = left + space * 5.1;
        parkingMarks.push([lineX, 0.118, z, 0.16, 0.012, 7.2]);
        if ((row * 17 + space * 13) % 8 < 3) continue;
        const x = lineX + 2.55;
        cars[(row + space) % cars.length].push([x, 0.7, z, 2.05, 1.35, 4.8]);
        carRoofs.push([x, 1.48, z, 1.72, 0.30, 2.58]);
      }
    }
  }

  paint.forEach((color, index) => boxes(group, matte(color), cars[index]));
  boxes(group, matte("#364857"), carRoofs);
  const roadDashes = [];
  for (let z = -716; z < 1200; z += 31) roadDashes.push([665, 0.12, z, 0.32, 0.015, 12]);
  boxes(group, marking, [...parkingMarks, ...roadDashes]);
}

function addMaintenance(group, road) {
  const ground = matte("#555c61");
  const yellow = new THREE.MeshBasicMaterial({ color: "#aa9565" });
  slab(group, ground, 311, 295, -295, -395, 0.045);
  for (const z of [-495, -285]) {
    slab(group, road, 156, 22, -100, z);
    slab(group, yellow, 154, 0.43, -101, z, 0.115);
  }
  slab(group, yellow, 0.42, 210, -182, -390, 0.109);

  const buildings = [
    [-407, 7, -488, 57, 14, 69], [-402, 8.5, -394, 68, 17, 73], [-400, 6, -303, 57, 12, 61],
    [803, 6.7, 712, 98, 13.4, 42], [801, 8, 761, 88, 16, 38], [854, 5, -187, 66, 10, 49],
  ];
  boxes(group, matte("#8a969d"), buildings);
  boxes(group, matte("#617785"), buildings.map(([x, y, z, width, height, length]) =>
    [x, y + height / 2 + 0.45, z, width + 2.6, 0.9, length + 2.6]));
  boxes(group, matte("#424e5a"), buildings.slice(0, 3).map(([x, , z, width, , length]) =>
    [x + width / 2 + 0.18, 3.8, z, 0.34, 7.6, length * 0.71]));

  const tanks = new THREE.InstancedMesh(new THREE.CylinderGeometry(6.5, 6.5, 7, 14), matte("#aeb9ba"), 5);
  for (let index = 0; index < tanks.count; index += 1) {
    tanks.setMatrixAt(index, new THREE.Matrix4().makeTranslation(-414 - index % 2 * 18, 3.5, -578 - Math.floor(index / 2) * 18));
  }
  group.add(tanks);
}

function addLandscape(group) {
  const parcels = [
    [-970, -628, 520, 389, "#4a5647"], [-1002, -175, 640, 435, "#556149"],
    [-930, 288, 558, 446, "#53634a"], [-648, 830, 510, 390, "#4c5b48"],
    [893, -675, 343, 322, "#58634b"], [1094, -225, 299, 501, "#4d5b4b"],
    [1170, 416, 389, 493, "#5c694e"], [1050, 1024, 583, 348, "#526549"],
  ];
  for (const [x, z, width, length, color] of parcels) {
    slab(group, matte(color), width, length, x, z, -0.02);
  }

  const trees = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), matte("#81946c"), 240);
  const transform = new THREE.Object3D();
  const color = new THREE.Color();
  let seed = 32718;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  const groves = [[-650, -815], [-680, 660], [685, 985], [926, 255], [520, -400]];
  for (let index = 0; index < trees.count; index += 1) {
    const [x, z] = groves[index % groves.length];
    const height = 4 + random() * 5;
    transform.position.set(x + (random() - 0.5) * 148, height * 0.74, z + (random() - 0.5) * 282);
    transform.scale.set(height * 0.57, height * 0.83, height * 0.57);
    transform.rotation.y = random() * Math.PI;
    transform.updateMatrix();
    trees.setMatrixAt(index, transform.matrix);
    trees.setColorAt(index, color.setHSL(0.25 + random() * 0.07, 0.22, 0.31 + random() * 0.32));
  }
  trees.instanceMatrix.needsUpdate = true;
  group.add(trees);
}

export function buildSurroundings() {
  const group = new THREE.Group();
  const road = matte("#444d53");
  const marking = new THREE.MeshBasicMaterial({
    color: "#adb5b3", polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -5,
  });
  addGroundAccess(group, road, marking);
  addMaintenance(group, road);
  addLandscape(group);
  return group;
}
