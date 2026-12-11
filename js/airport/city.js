import * as THREE from "three";

const matte = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.88 });

function box(group, material, width, height, length, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, length), material);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

function surface(group, material, width, length, x, z, y = 0.023) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

function instances(group, geometry, material, parts) {
  const mesh = new THREE.InstancedMesh(geometry, material, parts.length);
  const transform = new THREE.Object3D();
  parts.forEach(([x, y, z, width, height, length], index) => {
    transform.position.set(x, y, z);
    transform.scale.set(width, height, length);
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  group.add(mesh);
  return mesh;
}

function roofGeometry() {
  const points = [
    -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5,
    -0.28, 1, 0, 0.28, 1, 0,
  ];
  const roof = new THREE.BufferGeometry();
  roof.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  roof.setIndex([0, 4, 5, 0, 5, 1, 1, 5, 2, 2, 5, 4, 2, 4, 3, 3, 4, 0]);
  roof.computeVertexNormals();
  return roof;
}

function addNeighborhoods(group) {
  const asphalt = matte("#545d61");
  const sidewalks = matte("#797e74");
  const yards = matte("#58654b");
  const wallColors = ["#d3c3a9", "#d5d1c4", "#9eaaa7", "#b5957c"];
  const roofColors = ["#8a5948", "#6c4d46", "#936453", "#53616a"];
  const walls = wallColors.map(() => []);
  const roofs = roofColors.map(() => []);
  const tall = [];
  const curbs = [];
  const gardens = [];
  const districts = [
    { x: -1030, z: -420, columns: 4, rows: 3 },
    { x: -1060, z: 345, columns: 5, rows: 4 },
    { x: 858, z: -720, columns: 4, rows: 3 },
    { x: 995, z: 200, columns: 4, rows: 4 },
    { x: 945, z: -343, columns: 3, rows: 3 },
    { x: 720, z: 996, columns: 5, rows: 3 },
    { x: -770, z: 1130, columns: 6, rows: 3 },
  ];

  const blockWidth = 102;
  const blockLength = 93;
  surface(group, asphalt, 13, 1480, -789, 275, 0.025);
  surface(group, asphalt, 117, 13, -753, 102, 0.028);
  surface(group, asphalt, 13, 540, 783, -444, 0.027);
  districts.forEach(({ x, z, columns, rows }, district) => {
    const width = columns * blockWidth + 20;
    const length = rows * blockLength + 16;
    surface(group, asphalt, width, length, x, z);

    for (let column = 0; column < columns; column += 1) {
      for (let row = 0; row < rows; row += 1) {
        const cx = x + (column - (columns - 1) / 2) * blockWidth;
        const cz = z + (row - (rows - 1) / 2) * blockLength;
        curbs.push([cx, 0.071, cz, 87, 0.031, 76]);
        gardens.push([cx, 0.095, cz, 76, 0.031, 65]);
        for (let lot = 0; lot < 6; lot += 1) {
          const key = district * 137 + column * 31 + row * 17 + lot * 11;
          if (key % 13 === 0) continue;
          const bx = cx + (lot % 3 - 1) * 23 + (key % 5) - 2;
          const bz = cz + (lot < 3 ? -15 : 15);
          const height = 4.5 + (key % 6) * 0.95;
          const houseWidth = 12 + key % 5;
          const houseLength = 13 + key % 6;
          if (key % 11 === 0 && district > 1) {
            tall.push([bx, 9.2, bz, 17, 18, 17]);
          } else {
            walls[key % 4].push([bx, height / 2 + 0.12, bz, houseWidth, height, houseLength]);
            roofs[(key + row) % 4].push([bx, height + 0.12, bz, houseWidth + 1.2, 3.1, houseLength + 1.2]);
          }
        }
      }
    }
  });

  const house = new THREE.BoxGeometry(1, 1, 1);
  const roof = roofGeometry();
  instances(group, house, sidewalks, curbs);
  instances(group, house, yards, gardens);
  wallColors.forEach((color, index) => instances(group, house, matte(color), walls[index]));
  roofColors.forEach((color, index) => instances(group, roof, matte(color), roofs[index]));
  instances(group, house, matte("#a9ab9d"), tall);
}

function addHospital(parent) {
  const group = new THREE.Group();
  group.position.set(789, 0, -68);
  parent.add(group);
  const concrete = matte("#c8ccc9");
  const roof = matte("#697983");
  const glass = matte("#496479");
  const white = new THREE.MeshBasicMaterial({ color: "#eff0e8" });
  const cross = new THREE.MeshBasicMaterial({ color: "#ae4545" });
  surface(group, matte("#687274"), 206, 151, 0, 0, 0.13);
  surface(group, matte("#555e61"), 36, 13, -115, 14, 0.06);
  box(group, concrete, 96, 21, 39, 0, 10.6, 13);
  box(group, concrete, 32, 28, 89, 39, 14.1, -7);
  box(group, roof, 99, 0.9, 42, 0, 21.55, 13);
  box(group, roof, 34, 0.9, 91, 39, 28.55, -7);
  for (const y of [5.5, 10, 14.5, 19]) {
    box(group, glass, 91, 1.45, 0.22, 0, y, -6.65);
    box(group, glass, 91, 1.45, 0.22, 0, y, 32.66);
  }
  surface(group, roof, 25, 25, 39, -26, 29.05);
  for (const x of [35, 43]) surface(group, white, 1.5, 9.0, x, -26, 29.08);
  surface(group, white, 8.5, 1.5, 39, -26, 29.08);
  surface(group, white, 15, 15, -19, 12, 22.04);
  surface(group, cross, 3.2, 10, -19, 12, 22.06);
  surface(group, cross, 10, 3.2, -19, 12, 22.06);
}

function outline(angle, xRadius, zRadius) {
  const x = Math.cos(angle);
  const z = Math.sin(angle);
  return [Math.sign(x) * Math.abs(x) ** 0.58 * xRadius, Math.sign(z) * Math.abs(z) ** 0.58 * zRadius];
}

function stadiumRing(group, material, outer, inner) {
  const segments = 80;
  const vertices = [];
  const indices = [];
  for (let index = 0; index <= segments; index += 1) {
    const angle = index / segments * Math.PI * 2;
    for (const [radiusX, radiusZ, height] of [outer, inner]) {
      const [x, z] = outline(angle, radiusX, radiusZ);
      vertices.push(x, height, z);
    }
    if (index === segments) continue;
    const i = index * 2;
    indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  group.add(mesh);
}

function addStadium(parent) {
  const group = new THREE.Group();
  group.name = "Timsah Arena";
  group.position.set(-606, 0, 85);
  group.rotation.y = -0.23;
  parent.add(group);

  const green = matte("#547f58");
  green.side = THREE.DoubleSide;
  const darkGreen = matte("#34543e");
  darkGreen.side = THREE.DoubleSide;
  const white = matte("#cbd2c2");
  white.side = THREE.DoubleSide;
  const seats = matte("#5b8464");
  seats.side = THREE.DoubleSide;
  const pitch = matte("#446a40");
  const pitchPaint = new THREE.MeshBasicMaterial({ color: "#dce5cd" });
  const plaza = matte("#7c8176");
  const eyes = matte("#ded8ac");
  const pupil = matte("#252b27");
  const skin = new THREE.SphereGeometry(1, 24, 12);

  surface(group, plaza, 229, 235, 0, -10, 0.067);
  surface(group, plaza, 123, 15, 149, -26, 0.069);
  surface(group, pitch, 106, 68, 0, 0, 0.18);
  for (const x of [-51, 0, 51]) surface(group, pitchPaint, 0.55, 64, x, 0, 0.2);
  for (const z of [-32, 32]) surface(group, pitchPaint, 103, 0.55, 0, z, 0.2);
  surface(group, pitchPaint, 0.45, 37, -35, 0, 0.2);
  surface(group, pitchPaint, 0.45, 37, 35, 0, 0.2);
  const circle = new THREE.Mesh(new THREE.RingGeometry(8.6, 9.05, 32), pitchPaint);
  circle.rotation.x = -Math.PI / 2;
  circle.position.y = 0.21;
  group.add(circle);

  stadiumRing(group, darkGreen, [103, 81, 1], [104, 82, 18]);
  stadiumRing(group, green, [104, 82, 18], [95, 73, 34]);
  stadiumRing(group, white, [95, 73, 34], [86, 66, 39]);
  stadiumRing(group, green, [86, 66, 39], [67, 45, 40]);
  stadiumRing(group, white, [67, 45, 40], [64, 43, 39]);
  stadiumRing(group, seats, [65, 45, 26], [53.5, 35.5, 1.4]);

  const facade = [];
  for (let i = 0; i < 80; i += 1) {
    const angle = i * Math.PI / 40;
    const [x, z] = outline(angle, 103, 81);
    facade.push([x, 13 + (i % 2) * 2.7, z, 4.2, 3.1, 4.2]);
  }
  instances(group, skin, green, facade);

  // The roof shell and the large head at one end give the stadium its profile.
  instances(group, skin, green, [[0, 18, -76, 30, 19, 31], [0, 13, -96, 25, 11, 30]]);
  instances(group, skin, darkGreen, [[0, 8, -111, 18, 2.8, 18]]);
  instances(group, skin, eyes, [[-14, 24, -96, 3.3, 2.8, 2.7], [14, 24, -96, 3.3, 2.8, 2.7]]);
  instances(group, skin, pupil, [[-14, 24.1, -98, 1.25, 1.5, 1.05], [14, 24.1, -98, 1.25, 1.5, 1.05]]);
  const teeth = [];
  for (let i = -3; i <= 3; i += 1) teeth.push([i * 4, 7.1, -123 + Math.abs(i) * 0.32, 1.2, 2.2, 1.05]);
  instances(group, new THREE.ConeGeometry(0.65, 1, 4), white, teeth);
}

export function buildCity() {
  const city = new THREE.Group();
  addNeighborhoods(city);
  addHospital(city);
  addStadium(city);
  return city;
}
