import * as THREE from "three";

const cockpitOffset = new THREE.Vector3(0, 1.1, 15.8);
const forwardOffset = new THREE.Vector3(0, -19.0, 115);
const cameraMoveSeconds = 1.05;
const maxYaw = THREE.MathUtils.degToRad(12);
const maxPitch = THREE.MathUtils.degToRad(6);
const dragSensitivity = 0.0022;

export function createCockpit({ stage, camera, controls, traffic, queue, reducedMotion, isInteractive }) {
  const panel = stage.querySelector(".cockpit");
  const deck = panel.querySelector(".cockpit-deck");
  const canvas = controls.domElement;
  const exit = panel.querySelector(".cockpit-exit");
  const flightCode = panel.querySelector(".cockpit-flight");
  const fuel = panel.querySelector(".cockpit-fuel");
  const gauge = panel.querySelector(".cockpit-fuel-gauge");
  const rank = panel.querySelector(".cockpit-rank");
  const fuelStatus = panel.querySelector(".cockpit-fuel-status");
  const emergencyStatus = panel.querySelector(".cockpit-emergency");
  const runwayStatus = panel.querySelector(".cockpit-runway-status");
  const altitudeValue = panel.querySelector(".cockpit-altitude");
  const pitchValue = panel.querySelector(".cockpit-pitch");
  const rollValue = panel.querySelector(".cockpit-roll");
  const headingValue = panel.querySelector(".cockpit-heading");
  const attitudeDisplay = panel.querySelector(".cockpit-attitude-display");
  const headingDisplay = panel.querySelector(".cockpit-heading-display");
  const number = new Intl.NumberFormat("tr-TR");
  const angle = new Intl.NumberFormat("tr-TR", {
    signDisplay: "exceptZero", minimumFractionDigits: 1, maximumFractionDigits: 1,
  });

  const seat = new THREE.Vector3();
  const look = new THREE.Vector3();
  const up = new THREE.Vector3();
  const turn = new THREE.Matrix4();
  const seatRotation = new THREE.Quaternion();
  const lookRotation = new THREE.Euler(0, 0, 0, "YXZ");
  const fromPosition = new THREE.Vector3();
  const fromRotation = new THREE.Quaternion();
  const outsidePosition = new THREE.Vector3();
  const outsideRotation = new THREE.Quaternion();
  const outsideTarget = new THREE.Vector3();
  const projected = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const roots = new Set(traffic.aircraft);
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const groundPoint = new THREE.Vector3();
  let selected;
  let phase = "outside";
  let elapsed = 0;
  let lastFuel = -1;
  let lastRank = -1;
  let lastAltitude;
  let lastPitch;
  let lastRoll;
  let lastHeading;
  let lookDrag;
  let yaw = 0;
  let pitch = 0;
  let wantedYaw = 0;
  let wantedPitch = 0;

  function resetLook() {
    lookDrag = undefined;
    yaw = pitch = wantedYaw = wantedPitch = 0;
    deck.style.removeProperty("--look-x");
    deck.style.removeProperty("--look-y");
  }

  function updateLook(delta) {
    const blend = reducedMotion.matches ? 1 : 1 - Math.exp(-delta / 0.095);
    yaw = THREE.MathUtils.lerp(yaw, wantedYaw, blend);
    pitch = THREE.MathUtils.lerp(pitch, wantedPitch, blend);
    lookRotation.set(pitch, yaw, 0, "YXZ");
    deck.style.setProperty("--look-x", `${(yaw / maxYaw * 3.9).toFixed(3)}%`);
    deck.style.setProperty("--look-y", `${(-pitch / maxPitch * 3.7).toFixed(3)}%`);
  }

  function pickAircraft(event, canvas) {
    const bounds = canvas.getBoundingClientRect();
    pointer.set(
      (event.clientX - bounds.left) / bounds.width * 2 - 1,
      1 - (event.clientY - bounds.top) / bounds.height * 2,
    );
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(traffic.aircraft.filter((aircraft) => aircraft.visible), true)[0];
    if (hit) {
      let object = hit.object;
      while (object && !roots.has(object)) object = object.parent;
      if (object) return object;
    }

    // Distant aircraft get a small screen-space hit area around their center.
    let nearest;
    let bestDistance = 20;
    const groundDistance = raycaster.ray.intersectPlane(ground, groundPoint)
      ? raycaster.ray.origin.distanceTo(groundPoint)
      : Infinity;
    for (const aircraft of traffic.aircraft) {
      if (!aircraft.visible) continue;
      if (raycaster.ray.origin.distanceTo(aircraft.position) > groundDistance + 30) continue;
      projected.copy(aircraft.position).project(camera);
      if (projected.z < -1 || projected.z > 1) continue;
      const distance = Math.hypot(
        (projected.x - pointer.x) * bounds.width / 2,
        (projected.y - pointer.y) * bounds.height / 2,
      );
      if (distance >= bestDistance) continue;
      nearest = aircraft;
      bestDistance = distance;
    }
    return nearest;
  }

  function updateFlightInstruments() {
    const altitude = Math.max(0, Math.round((selected.userData.altitudeMeters ?? selected.position.y) * 3.28084));
    const pitchDegrees = Math.round(-THREE.MathUtils.radToDeg(selected.rotation.x) * 10) / 10;
    const rollDegrees = Math.round(THREE.MathUtils.radToDeg(selected.rotation.z) * 10) / 10;
    // World +Z points along runway 09 (east). World +X is north.
    const heading = THREE.MathUtils.euclideanModulo(Math.round(90 - THREE.MathUtils.radToDeg(selected.rotation.y)), 360);

    if (altitude !== lastAltitude) {
      altitudeValue.textContent = number.format(altitude);
      lastAltitude = altitude;
    }
    if (pitchDegrees !== lastPitch) {
      pitchValue.textContent = angle.format(pitchDegrees) + "°";
      attitudeDisplay.style.setProperty("--pitch-offset", THREE.MathUtils.clamp(pitchDegrees * 1.8, -24, 24) + "%");
      lastPitch = pitchDegrees;
    }
    if (rollDegrees !== lastRoll) {
      rollValue.textContent = angle.format(rollDegrees) + "°";
      attitudeDisplay.style.setProperty("--roll-angle", -rollDegrees + "deg");
      lastRoll = rollDegrees;
    }
    if (heading !== lastHeading) {
      headingValue.textContent = String(heading).padStart(3, "0") + "°";
      headingDisplay.style.setProperty("--heading-angle", -heading + "deg");
      lastHeading = heading;
    }
  }

  function updateReadings() {
    updateFlightInstruments();
    const details = queue.getFlight(selected.name);
    if (!details) return;
    const fuelKg = Math.round(details.fuelKg);
    if (fuelKg !== lastFuel) {
      fuel.textContent = number.format(fuelKg);
      gauge.value = fuelKg;
      lastFuel = fuelKg;
    }
    if (details.rank !== lastRank) {
      rank.textContent = details.rank ?? "—";
      lastRank = details.rank;
    }
    const status = { awaiting_request: "Pist talebi bekleniyor", waiting: "Beklemede", approach: "Yaklaşmada", rollout: "Pistte", exiting: "Pisti boşaltıyor", landed: "İndi", taxiing: "Piste taksi", takeoff_roll: "Kalkış koşusu", climbing: "Tırmanıyor", departed: "Kalktı" }[details.status];
    if (runwayStatus.textContent !== status) runwayStatus.textContent = status;
    fuelStatus.hidden = !details.critical;
    const emergency = details.emergencyReason ? "Acil iniş: " + details.emergencyReason : "";
    if (emergencyStatus.textContent !== emergency) emergencyStatus.textContent = emergency;
    emergencyStatus.hidden = !emergency;
    panel.classList.toggle("cockpit-critical", details.critical);
  }

  function enter(aircraft) {
    if (phase !== "outside") return;
    resetLook();
    selected = aircraft;
    outsidePosition.copy(camera.position);
    outsideRotation.copy(camera.quaternion);
    outsideTarget.copy(controls.target);
    fromPosition.copy(outsidePosition);
    fromRotation.copy(outsideRotation);
    controls.enabled = false;

    phase = "entering";
    elapsed = 0;
    lastFuel = lastRank = -1;
    flightCode.textContent = selected.name;
    fuel.textContent = rank.textContent = runwayStatus.textContent = "—";
    gauge.value = 0;
    fuelStatus.hidden = true;
    emergencyStatus.hidden = true;
    panel.classList.remove("cockpit-critical");
    updateReadings();
    panel.hidden = false;
    panel.inert = true;
    stage.classList.add("airport-in-cockpit");
  }

  function exitToOutside() {
    if (phase === "outside" || phase === "exiting") return;
    fromPosition.copy(camera.position);
    fromRotation.copy(camera.quaternion);
    phase = "exiting";
    elapsed = 0;
    panel.inert = true;
    stage.classList.remove("cockpit-visible");
  }

  function finishExit(restoreFocus) {
    selected.userData.cockpitHidden = false;
    selected.visible = !selected.userData.leftScene;
    selected = undefined;
    phase = "outside";
    camera.position.copy(outsidePosition);
    camera.quaternion.copy(outsideRotation);
    camera.near = 8;
    camera.updateProjectionMatrix();
    controls.target.copy(outsideTarget);
    controls.enabled = isInteractive();
    controls.update();
    panel.hidden = true;
    resetLook();
    stage.classList.remove("airport-in-cockpit", "cockpit-visible");
    if (restoreFocus && controls.enabled) stage.querySelector(".airport-reset").focus({ preventScroll: true });
  }

  function update(delta) {
    if (phase === "outside") return false;
    elapsed += delta;
    const immediate = reducedMotion.matches;
    if (phase === "exiting") {
      const progress = immediate ? 1 : THREE.MathUtils.smoothstep(elapsed, 0, 0.8);
      camera.position.lerpVectors(fromPosition, outsidePosition, progress);
      camera.quaternion.slerpQuaternions(fromRotation, outsideRotation, progress);
      selected.userData.cockpitHidden = progress < 0.53;
      selected.visible = !selected.userData.cockpitHidden && !selected.userData.leftScene;
      if (progress === 1) finishExit(true);
      return true;
    }

    updateReadings();
    updateLook(delta);
    seat.copy(cockpitOffset).applyQuaternion(selected.quaternion).add(selected.position);
    look.copy(forwardOffset).applyEuler(lookRotation).applyQuaternion(selected.quaternion).add(seat);
    up.set(0, 1, 0).applyQuaternion(selected.quaternion);
    turn.lookAt(seat, look, up);
    seatRotation.setFromRotationMatrix(turn);
    const progress = phase === "inside" || immediate
      ? 1 : THREE.MathUtils.smoothstep(elapsed, 0, cameraMoveSeconds);

    camera.position.lerpVectors(fromPosition, seat, progress);
    camera.quaternion.slerpQuaternions(fromRotation, seatRotation, progress);
    if (progress > 0.67) stage.classList.add("cockpit-visible");
    if (progress > 0.76 && selected.visible) {
      selected.userData.cockpitHidden = true;
      selected.visible = false;
      camera.near = 2;
      camera.updateProjectionMatrix();
    }
    if (progress === 1 && phase === "entering") {
      phase = "inside";
      panel.inert = false;
      exit.focus({ preventScroll: true });
    }
    return true;
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (phase !== "inside" || event.button !== 0 || lookDrag) return;
    lookDrag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (phase !== "inside" || lookDrag?.id !== event.pointerId) return;
    wantedYaw = THREE.MathUtils.clamp(wantedYaw - (event.clientX - lookDrag.x) * dragSensitivity, -maxYaw, maxYaw);
    wantedPitch = THREE.MathUtils.clamp(wantedPitch + (event.clientY - lookDrag.y) * dragSensitivity, -maxPitch, maxPitch);
    lookDrag.x = event.clientX;
    lookDrag.y = event.clientY;
  });
  function releaseLook(event) {
    if (lookDrag?.id === event.pointerId) lookDrag = undefined;
  }
  canvas.addEventListener("pointerup", releaseLook);
  canvas.addEventListener("pointercancel", releaseLook);
  canvas.addEventListener("lostpointercapture", releaseLook);

  exit.addEventListener("click", exitToOutside);
  window.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || phase === "outside") return;
    event.preventDefault();
    exitToOutside();
  });

  return {
    pickAircraft,
    enter,
    update,
    isActive: () => phase !== "outside",
    leaveScene() {
      if (phase !== "outside") finishExit(false);
    },
  };
}
