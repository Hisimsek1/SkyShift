import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { buildAirfield } from "./airfield.js";
import { buildTraffic } from "./traffic.js";
import { buildSurroundings } from "./surroundings.js";
import { buildCity } from "./city.js";
import { createCockpit } from "./cockpit.js";
import { createTrafficClient } from "./traffic-client.js";
import { buildTower, createTowerView } from "./tower.js";

const stage = document.querySelector(".airport");
const viewport = stage.querySelector(".airport-viewport");
const message = stage.querySelector(".airport-status");
const count = stage.querySelector(".airport-count");
const resetButton = stage.querySelector(".airport-reset");
const zoomOut = stage.querySelector(".airport-zoom-out");
const zoomIn = stage.querySelector(".airport-zoom-in");
const towerButton = stage.querySelector(".airport-tower");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const cameraHome = new THREE.Vector3(685, 455, -1020);
const targetHome = new THREE.Vector3(85, 92, 90);

function skyTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  const base = ctx.createLinearGradient(0, 0, 0, canvas.height);
  base.addColorStop(0, "#15263f");
  base.addColorStop(0.38, "#526989");
  base.addColorStop(0.46, "#777f96");
  base.addColorStop(0.50, "#c1a79c");
  base.addColorStop(0.55, "#5d626e");
  base.addColorStop(1, "#293239");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const sun = ctx.createRadialGradient(235, 253, 1, 235, 253, 160);
  sun.addColorStop(0, "#ffe1afc8");
  sun.addColorStop(0.24, "#eab88971");
  sun.addColorStop(1, "#f9a77b00");
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.mapping = THREE.EquirectangularReflectionMapping;
  return texture;
}

function setupWorld(world) {
  world.background = skyTexture();
  world.fog = new THREE.FogExp2("#8992a1", 0.00025);
  world.add(new THREE.HemisphereLight("#c2d8ff", "#5a554b", 1.75));
  const sun = new THREE.DirectionalLight("#ffd3aa", 2.25);
  sun.position.set(-1150, 410, 400);
  world.add(sun, buildAirfield(), buildSurroundings(), buildCity());
}

async function createScene() {
  if (location.protocol === "file:") return;

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  const world = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(44, 1, 8, 15000);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  setupWorld(world);
  const towerModel = buildTower();
  world.add(towerModel.group);
  const queue = createTrafficClient();
  queue.update(0);
  const traffic = await buildTraffic();
  world.add(traffic.group);
  traffic.update(0);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.enablePan = false;
  // Zoom is handled separately to keep the page scroll free above the scene.
  controls.enableZoom = false;
  controls.minDistance = 105;
  controls.maxDistance = 3150;
  controls.maxPolarAngle = Math.PI / 2 - 0.07;
  controls.rotateSpeed = 0.58;

  const offset = new THREE.Vector3();
  const flightCamera = new THREE.Vector3();
  const flightTarget = new THREE.Vector3();
  const followOffset = new THREE.Vector3(52, 22, -127);
  const lookAhead = new THREE.Vector3(0, -10, 51);
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const picker = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const landingPoint = new THREE.Vector3();
  const panStart = new THREE.Vector3();
  const panCamera = new THREE.Vector3();
  const panEnd = new THREE.Vector3();
  const panDelta = new THREE.Vector3();
  let visible = false;
  let seconds = 0;
  let previousTime;
  let frame = 0;
  let panElapsed = null;
  let interactive = false;
  let zoomTarget;
  let reveal = !reducedMotion.matches;
  const cockpit = createCockpit({ stage, camera, controls, traffic, queue, reducedMotion, isInteractive: () => interactive });
  const tower = createTowerView({
    stage, camera, controls, model: towerModel, queue, traffic, reducedMotion,
    isInteractive: () => interactive && !cockpit.isActive(),
    stopMotion() {
      reveal = false;
      panElapsed = null;
      zoomTarget = undefined;
    },
  });

  function goHome() {
    reveal = false;
    zoomTarget = undefined;
    panElapsed = null;
    camera.position.copy(cameraHome);
    controls.target.copy(targetHome);
    controls.update();
  }

  function openingCamera() {
    const blend = THREE.MathUtils.smoothstep(seconds, 0.6, 3.7);
    flightCamera.copy(traffic.lead.position).add(followOffset);
    flightTarget.copy(traffic.lead.position).add(lookAhead);
    camera.position.lerpVectors(flightCamera, cameraHome, blend);
    controls.target.lerpVectors(flightTarget, targetHome, blend);
    if (blend === 1) reveal = false;
  }

  function draw(now) {
    const elapsed = previousTime === undefined ? 0 : Math.min(0.06, (now - previousTime) / 1000);
    previousTime = now;
    if (interactive && !reducedMotion.matches) seconds += elapsed;
    queue.update(seconds);
    traffic.update(seconds, queue.getSnapshot()?.movements);
    if (!cockpit.update(elapsed) && !tower.update(elapsed)) {
      if (reveal && !reducedMotion.matches) openingCamera();
      if (panElapsed !== null) updatePan(elapsed);
      if (zoomTarget !== undefined) updateZoom(elapsed);
      controls.update();
    }
    renderer.render(world, camera);
    tower.updateMarker();
    frame = requestAnimationFrame(draw);
  }

  function syncVisibility() {
    cancelAnimationFrame(frame);
    previousTime = undefined;
    if (visible && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function resize() {
    const { clientWidth, clientHeight } = viewport;
    if (!clientWidth || !clientHeight) return;
    camera.aspect = clientWidth / clientHeight;
    camera.fov = camera.aspect < 0.75 ? 59 : 44;
    camera.updateProjectionMatrix();
    renderer.setSize(clientWidth, clientHeight);
  }

  function zoom(factor) {
    reveal = false;
    panElapsed = null;
    const current = zoomTarget ?? camera.position.distanceTo(controls.target);
    zoomTarget = THREE.MathUtils.clamp(current * factor, controls.minDistance, controls.maxDistance);
  }

  function updateZoom(elapsed) {
    offset.subVectors(camera.position, controls.target);
    const current = offset.length();
    const distance = reducedMotion.matches
      ? zoomTarget
      : THREE.MathUtils.lerp(current, zoomTarget, 1 - Math.exp(-elapsed / 0.11));
    offset.setLength(distance);
    camera.position.copy(controls.target).add(offset);
    if (Math.abs(distance - zoomTarget) < 0.3) zoomTarget = undefined;
  }

  function goToGround(event) {
    if (!interactive || cockpit.isActive() || tower.isActive()) return;
    const bounds = renderer.domElement.getBoundingClientRect();
    pointer.set(
      (event.clientX - bounds.left) / bounds.width * 2 - 1,
      1 - (event.clientY - bounds.top) / bounds.height * 2,
    );
    picker.setFromCamera(pointer, camera);
    if (!picker.ray.intersectPlane(ground, landingPoint)) return;
    if (Math.hypot(landingPoint.x, landingPoint.z) > 2800) return;
    reveal = false;
    zoomTarget = undefined;
    panStart.copy(controls.target);
    panCamera.copy(camera.position);
    panEnd.copy(landingPoint);
    panElapsed = 0;
  }

  function updatePan(elapsed) {
    panElapsed += elapsed;
    const progress = reducedMotion.matches ? 1 : THREE.MathUtils.smoothstep(panElapsed, 0, 0.68);
    controls.target.lerpVectors(panStart, panEnd, progress);
    panDelta.subVectors(controls.target, panStart);
    camera.position.copy(panCamera).add(panDelta);
    if (progress === 1) panElapsed = null;
  }

  goHome();
  controls.enabled = false;
  reveal = !reducedMotion.matches;
  if (reveal) openingCamera();
  controls.update();
  viewport.append(renderer.domElement);
  resize();
  renderer.render(world, camera);
  resetButton.disabled = zoomIn.disabled = zoomOut.disabled = towerButton.disabled = false;
  count.textContent = String(traffic.count);
  queue.subscribe(({ snapshot }) => {
    if (snapshot) count.textContent = String(snapshot.flights.filter(flight => (flight.operation === "arrival" && (flight.status === "waiting" || flight.status === "approach")) || flight.status === "climbing").length);
  });
  message.hidden = true;
  stage.classList.add("airport-ready");

  controls.addEventListener("start", () => { reveal = false; panElapsed = null; });
  renderer.domElement.addEventListener("dblclick", goToGround);
  let press;
  renderer.domElement.addEventListener("pointerdown", (event) => {
    if (event.button === 0) press = { x: event.clientX, y: event.clientY };
  });
  renderer.domElement.addEventListener("pointercancel", () => { press = undefined; });
  renderer.domElement.addEventListener("click", (event) => {
    const origin = press;
    press = undefined;
    if (!interactive || cockpit.isActive() || tower.isActive() || !origin || event.detail !== 1) return;
    if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 6) return;
    if (tower.pick(event, renderer.domElement)) {
      tower.enter();
      return;
    }
    const aircraft = cockpit.pickAircraft(event, renderer.domElement);
    if (!aircraft) return;
    reveal = false;
    panElapsed = null;
    zoomTarget = undefined;
    cockpit.enter(aircraft);
  });
  stage.addEventListener("wheel", (event) => {
    if (!interactive || event.ctrlKey) return;
    if (tower.isActive() && event.target.closest(".tower-console, .benchmark-dialog")) return;
    event.preventDefault();
    if (cockpit.isActive() || tower.isActive() || event.deltaY === 0 || Number(getComputedStyle(viewport).opacity) < 0.98) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 120 : 1;
    zoom(Math.exp(THREE.MathUtils.clamp(event.deltaY * unit, -160, 160) * 0.00175));
  }, { passive: false });
  resetButton.addEventListener("click", goHome);
  zoomIn.addEventListener("click", () => zoom(0.8));
  zoomOut.addEventListener("click", () => zoom(1.25));
  reducedMotion.addEventListener("change", () => {
    if (reducedMotion.matches && !cockpit.isActive() && !tower.isActive()) goHome();
  });
  document.addEventListener("visibilitychange", syncVisibility);
  new ResizeObserver(resize).observe(viewport);
  new IntersectionObserver(([entry]) => {
    visible = entry.intersectionRatio >= 0.25;
    interactive = entry.intersectionRatio >= 0.90;
    if (!interactive) {
      cockpit.leaveScene();
      tower.leaveScene();
    }
    controls.enabled = interactive && !cockpit.isActive() && !tower.isActive();
    stage.classList.toggle("airport-revealed", interactive);
    stage.classList.toggle("airport-interactive", interactive);
    syncVisibility();
  }, { threshold: [0, 0.25, 0.90] }).observe(stage);
}

new IntersectionObserver((entries, observer) => {
  if (!entries[0].isIntersecting) return;
  observer.disconnect();
  createScene().catch((error) => {
    console.error("SkyShift 3B sahnesi başlatılamadı.", error);
    message.textContent = "3B sahne açılamadı. WebGL desteğini kontrol edip sayfayı yenile.";
  });
}, { rootMargin: "1500px 0px" }).observe(stage);
