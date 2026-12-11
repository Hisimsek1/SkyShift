import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { gates } from "./apron.js";
import { createLandingPath, createTakeoffPath } from "./landing.js";

const trailDuration = 3;
const trailSamples = 22;

const holdingRoutes = [
  { id: "SS201", x: -270, z: -190, altitude: 115, width: 190, length: 625, phase: 0.05, speed: 78 },
  { id: "SS204", x: -270, z: -190, altitude: 115, width: 190, length: 625, phase: 0.53, speed: 78 },
  { id: "SS218", x: 320, z: -45, altitude: 165, width: 200, length: 645, phase: 0.13, speed: 84 },
  { id: "SS306", x: 320, z: -45, altitude: 165, width: 200, length: 645, phase: 0.61, speed: 84 },
  { id: "SS322", x: -590, z: 180, altitude: 235, width: 260, length: 540, phase: 0.06, speed: 89 },
  { id: "SS412", x: -590, z: 180, altitude: 235, width: 260, length: 540, phase: 0.57, speed: 89 },
  { id: "SS520", x: 550, z: 310, altitude: 280, width: 255, length: 655, phase: 0.43, speed: 95 },
];

function holdingCurve({ x, z, altitude, width, length }) {
  const points = [];
  for (const end of [1, -1]) {
    for (let index = 0; index <= 12; index += 1) {
      const angle = (index / 12 + (end < 0 ? 1 : 0)) * Math.PI;
      points.push(new THREE.Vector3(
        x + Math.cos(angle) * width,
        altitude,
        z + Math.sin(angle) * width + end * (length - width),
      ));
    }
  }
  return new THREE.CatmullRomCurve3(points, true);
}

function leadCurve() {
  return new THREE.CatmullRomCurve3([
    [0, 76, -720], [0, 77, -250], [0, 95, 325], [-45, 145, 875],
    [-490, 185, 1060], [-740, 190, 520], [-735, 160, -415],
    [-485, 120, -985], [-95, 85, -1060],
  ].map((point) => new THREE.Vector3(...point)), true);
}

function applySkyShiftLivery(model) {
  model.traverse((object) => {
    if (!object.isMesh) return;
    const original = object.material.map;
    const canvas = document.createElement("canvas");
    canvas.width = original.image.width;
    canvas.height = original.image.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(original.image, 0, 0);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);

    for (let index = 0; index < image.data.length; index += 4) {
      const red = image.data[index];
      const green = image.data[index + 1];
      const blue = image.data[index + 2];
      const bluePaint = THREE.MathUtils.smoothstep(Math.min(blue - red, green - red), 25, 65);
      const silver = Math.min(246, 169 + (green + blue) * 0.18);
      image.data[index] = THREE.MathUtils.lerp(red, silver, bluePaint);
      image.data[index + 1] = THREE.MathUtils.lerp(green, silver + 3, bluePaint);
      image.data[index + 2] = THREE.MathUtils.lerp(blue, silver + 8, bluePaint);
    }

    ctx.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = original.colorSpace;
    texture.flipY = original.flipY;
    texture.anisotropy = 4;
    object.material.map = texture;
    object.material.roughness = 0.5;
    object.material.needsUpdate = true;
    original.dispose();
  });
}

function createTrail(material) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(trailSamples * 3), 3)
    .setUsage(THREE.DynamicDrawUsage));
  const colors = new Float32Array(trailSamples * 4);
  for (let index = 0; index < trailSamples; index += 1) {
    colors.set([0.65, 0.78, 0.91, (index / (trailSamples - 1)) ** 1.65], index * 4);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 4));
  const line = new THREE.Line(geometry, material);
  line.frustumCulled = false;
  return line;
}

function updateTrail(trail, curve, phase, speed, length, seconds, point, forward) {
  trail.visible = seconds > 0.12;
  if (!trail.visible) return;
  const positions = trail.geometry.attributes.position;
  for (let index = 0; index < trailSamples; index += 1) {
    const age = trailDuration * (1 - index / (trailSamples - 1));
    const progress = (phase + Math.max(0, seconds - age) * speed / length) % 1;
    curve.getPointAt(progress, point);
    curve.getTangentAt(progress, forward);
    point.addScaledVector(forward, -17);
    positions.setXYZ(index, point.x, point.y, point.z);
  }
  positions.needsUpdate = true;
}

export async function buildTraffic() {
  const asset = new URL("../../assets/aircraft/A320_nologo.glb", import.meta.url).href;
  const { scene: model } = await new GLTFLoader().loadAsync(asset);
  applySkyShiftLivery(model);
  const bounds = new THREE.Box3().setFromObject(model);
  const center = bounds.getCenter(new THREE.Vector3());
  const groundHeight = center.y - bounds.min.y + 0.05;
  model.position.sub(center);
  const orientedModel = new THREE.Group();
  orientedModel.add(model);
  // The source model faces +X. Route poses use +Z as forward.
  orientedModel.rotation.y = -Math.PI / 2;

  const group = new THREE.Group();
  const trailPoint = new THREE.Vector3();
  const trailForward = new THREE.Vector3();
  const landingPrevious = new THREE.Vector3();
  const landingNext = new THREE.Vector3();
  const trailMaterial = new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.34, depthWrite: false,
  });
  const directions = new THREE.Vector3();
  const nextDirection = new THREE.Vector3();
  const definitions = [
    { id: "SS101", curve: leadCurve(), phase: 0, speed: 73 },
    ...holdingRoutes.map((route) => ({ ...route, curve: holdingCurve(route) })),
    ...gates.slice(0, 3).map((gate, index) => ({ id: "SS60" + (index + 1), gate })),
  ];
  const lightGeometry = new THREE.SphereGeometry(0.32, 6, 4);
  const port = new THREE.MeshBasicMaterial({ color: "#ff606c" });
  const starboard = new THREE.MeshBasicMaterial({ color: "#6dff99" });

  const flights = definitions.map(({ id, curve, phase, speed, gate }) => {
    const aircraft = new THREE.Group();
    aircraft.name = id;
    aircraft.add(orientedModel.clone());
    for (const [x, material] of [[17.3, port], [-17.3, starboard]]) {
      const lamp = new THREE.Mesh(lightGeometry, material);
      lamp.position.set(x, -1, -3);
      aircraft.add(lamp);
    }
    const trail = createTrail(trailMaterial);
    group.add(aircraft, trail);
    return { aircraft, curve, phase, speed, gate, length: curve?.getLength(), trail };
  });

  const flightMap = new Map(flights.map((flight) => [flight.aircraft.name, flight]));
  function update(seconds, landings = []) {
    for (const schedule of landings) {
      const flight = flightMap.get(schedule.id);
      if (flight.landing) continue;
      const { curve, phase, speed, length, gate } = flight;
      if (gate) {
        flight.landing = createTakeoffPath(schedule, gate, groundHeight);
        continue;
      }
      flight.landing = createLandingPath(schedule, (time, point, direction) => {
        const progress = THREE.MathUtils.euclideanModulo(phase + time * speed / length, 1);
        if (direction) curve.getTangentAt(progress, direction);
        return curve.getPointAt(progress, point);
      }, groundHeight);
    }

    for (const { aircraft, curve, phase, speed, length, trail, landing, gate } of flights) {
      if (landing) {
        landing.sample(seconds, aircraft.position);
        landing.sample(seconds - 0.08, landingPrevious);
        landing.sample(seconds + 0.08, landingNext);
        directions.subVectors(landingNext, landingPrevious);
        const onGround = gate ? seconds <= landing.liftoffAt : seconds >= landing.touchdownAt;
        if (directions.lengthSq() > 0.0001) {
          const yaw = Math.atan2(directions.x, directions.z);
          const pitch = onGround ? 0 : -Math.atan2(directions.y, Math.hypot(directions.x, directions.z));
          aircraft.rotation.set(pitch, yaw, 0, "YXZ");
        }
        aircraft.userData.altitudeMeters = onGround ? 0 : aircraft.position.y - groundHeight;
        aircraft.userData.leftScene = landing.leaveAt !== undefined && seconds >= landing.leaveAt;
        aircraft.visible = !aircraft.userData.leftScene && !aircraft.userData.cockpitHidden;
        trail.visible = false;
        continue;
      }
      if (gate) {
        aircraft.position.set(gate.x, groundHeight, gate.z);
        aircraft.rotation.y = -Math.PI / 2;
        aircraft.userData.altitudeMeters = 0;
        trail.visible = false;
        continue;
      }
      const progress = (phase + seconds * speed / length) % 1;
      curve.getPointAt(progress, aircraft.position);
      aircraft.userData.altitudeMeters = aircraft.position.y;
      curve.getTangentAt(progress, directions);
      curve.getTangentAt((progress + 0.009) % 1, nextDirection);
      const heading = Math.atan2(directions.x, directions.z);
      const pitch = -Math.atan2(directions.y, Math.hypot(directions.x, directions.z));
      const turn = Math.atan2(
        directions.z * nextDirection.x - directions.x * nextDirection.z,
        directions.x * nextDirection.x + directions.z * nextDirection.z,
      );
      aircraft.rotation.set(pitch, heading, THREE.MathUtils.clamp(-turn * 1.6, -0.28, 0.28), "YXZ");
      updateTrail(trail, curve, phase, speed, length, seconds, trailPoint, trailForward);
    }
  }

  return {
    group,
    lead: flights[0].aircraft,
    count: holdingRoutes.length + 1,
    aircraft: flights.map((flight) => flight.aircraft),
    update,
  };
}
