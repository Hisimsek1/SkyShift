import * as THREE from "three";
import { buildTerminal } from "./apron.js";

const runwayLength = 1600;
const runwayWidth = 45;

function surface(parent, material, width, length, x, z, height) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, height, z);
  parent.add(mesh);
  return mesh;
}

function pavementTexture(url, color = false) {
  const texture = new THREE.TextureLoader().load(url);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 128);
  texture.anisotropy = 4;
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function terrainTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d");
  const pixels = ctx.createImageData(512, 512);
  let seed = 93801;
  for (let y = 0; y < 512; y += 1) {
    for (let x = 0; x < 512; x += 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = ((seed >>> 28) - 7) * 0.34;
      const grass = 8 * Math.cos(x / 16 + y / 41) + 6 * Math.sin(y / 36);
      const stripe = Math.floor(x / 7) % 2 ? 2 : 0;
      const shade = grass + noise + stripe;
      const index = (y * 512 + x) * 4;
      pixels.data[index] = 69 + shade;
      pixels.data[index + 1] = 80 + shade;
      pixels.data[index + 2] = 66 + shade;
      pixels.data[index + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
  texture.repeat.set(8, 8);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function addHorizon(parent) {
  const material = new THREE.MeshStandardMaterial({ color: "#536478", roughness: 1, side: THREE.DoubleSide });
  const positions = [];
  const indices = [];
  const segments = 96;

  for (let segment = 0; segment <= segments; segment += 1) {
    const angle = segment / segments * Math.PI * 2;
    const crest = 140 + 66 * Math.sin(angle * 5) + 44 * Math.sin(angle * 11 + 1);
    const ridge = [[3250, -4], [4020, crest * 0.55], [4800, crest], [5700, -4]];
    for (const [radius, height] of ridge) {
      positions.push(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
    }
    if (segment === segments) continue;
    for (let band = 0; band < 3; band += 1) {
      const vertex = segment * 4 + band;
      indices.push(vertex, vertex + 4, vertex + 1, vertex + 1, vertex + 4, vertex + 5);
    }
  }

  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  parent.add(new THREE.Mesh(mesh, material));
}

function paintRunway(parent) {
  const marking = new THREE.MeshBasicMaterial({
    color: "#d4dce1", polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
  });
  const stripe = (width, length, x, z) => surface(parent, marking, width, length, x, z, 0.1);
  for (const x of [-21.3, 21.3]) stripe(0.36, runwayLength - 16, x, 0);
  for (let z = -620; z <= 620; z += 46) stripe(0.75, 23, 0, z);

  for (const end of [-1, 1]) {
    for (let x = -16; x <= 16; x += 4) stripe(1.7, 20, x, end * 772);
    for (const x of [-10, 10]) stripe(3.5, 24, x, end * 560);

    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 128;
    const ink = canvas.getContext("2d");
    ink.fillStyle = "#d4dce1";
    ink.font = "bold 108px Arial";
    ink.textAlign = "center";
    ink.textBaseline = "middle";
    ink.fillText(end < 0 ? "09" : "27", 128, 69);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
    const number = surface(parent, material, 18, 15, 0, end * 724, 0.12);
    if (end > 0) number.rotation.z = Math.PI;
  }
}

function addLights(parent, positions, color, size, glowMap) {
  const lights = new THREE.InstancedMesh(
    new THREE.SphereGeometry(size, 6, 4),
    new THREE.MeshBasicMaterial({ color }),
    positions.length,
  );
  const transform = new THREE.Matrix4();
  positions.forEach(([x, y, z], index) => {
    lights.setMatrixAt(index, transform.makeTranslation(x, y, z));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowMap, color, opacity: 0.45, blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    halo.position.set(x, y, z);
    halo.scale.setScalar(size * 12);
    parent.add(halo);
  });
  lights.instanceMatrix.needsUpdate = true;
  parent.add(lights);
}

function lightGlow() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext("2d");
  const halo = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  halo.addColorStop(0, "#fff");
  halo.addColorStop(0.22, "#fff6");
  halo.addColorStop(1, "#fff0");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(canvas);
}

function addRunwayLighting(parent) {
  const halo = lightGlow();
  const edges = [];
  const threshold = [];
  const end = [];
  const taxi = [];
  for (let z = -778; z <= 778; z += 46) {
    edges.push([-23.7, 0.24, z], [23.7, 0.24, z]);
    taxi.push([104, 0.24, z], [126, 0.24, z]);
  }
  for (let x = -21; x <= 21; x += 3) {
    threshold.push([x, 0.25, -795]);
    end.push([x, 0.25, 795]);
  }
  addLights(parent, edges, "#e1efff", 0.38, halo);
  addLights(parent, threshold, "#68f5ac", 0.44, halo);
  addLights(parent, end, "#ff776a", 0.44, halo);
  addLights(parent, taxi, "#669dff", 0.25, halo);
}

function addApron(parent, pavement) {
  surface(parent, pavement, 22, 1490, 115, 0, 0.035);
  for (const z of [-655, 365, 658]) surface(parent, pavement, 94, 20, 69, z, 0.036);
  surface(parent, pavement, 316, 528, 273, 325, 0.025);

  const yellow = new THREE.MeshBasicMaterial({ color: "#978151", polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
  surface(parent, yellow, 0.43, 1490, 115, 0, 0.08);
  for (const z of [-655, 365, 658]) surface(parent, yellow, 87, 0.43, 72.5, z, 0.08);

  parent.add(buildTerminal());
}

export function buildAirfield() {
  const airfield = new THREE.Group();
  const terrain = new THREE.MeshStandardMaterial({ map: terrainTexture(), roughness: 1 });
  const shoulder = new THREE.MeshStandardMaterial({ color: "#474b4e", roughness: 0.97 });
  const pavement = new THREE.MeshStandardMaterial({
    color: "#535c65", roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3,
  });
  const asphalt = new THREE.MeshStandardMaterial({
    color: "#8c939c",
    roughness: 0.94,
    map: pavementTexture(new URL("../../assets/airfield/asphalt_01_diff_1k.jpg", import.meta.url).href, true),
    normalMap: pavementTexture(new URL("../../assets/airfield/asphalt_01_nor_gl_1k.jpg", import.meta.url).href),
    normalScale: new THREE.Vector2(0.42, 0.42),
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -3,
  });
  surface(airfield, terrain, 14000, 14000, 0, 0, -0.13);
  surface(airfield, shoulder, 55, 1620, 0, 0, -0.025);
  surface(airfield, asphalt, runwayWidth, runwayLength, 0, 0, 0.035);
  addHorizon(airfield);
  addApron(airfield, pavement);
  paintRunway(airfield);
  addRunwayLighting(airfield);
  return airfield;
}
