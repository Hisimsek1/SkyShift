import * as THREE from "three";
import { connectBenchmark } from "./benchmark.js";
import { connectHashSearch } from "./hash-search.js";
import { createRadar } from "./radar.js";

const station = new THREE.Vector3(437, 43.9, 35);
const stationView = new THREE.Vector3(-40, 6, -194);
const operationLabel = { arrival: "İniş", departure: "Kalkış" };
const style = new Intl.NumberFormat("tr-TR");
const percent = new Intl.NumberFormat("tr-TR", { style: "percent", maximumFractionDigits: 1 });

function duration(seconds) {
  const rounded = Math.round(seconds);
  return Math.floor(rounded / 60) + ":" + String(rounded % 60).padStart(2, "0");
}
const movementLabel = {
  awaiting_request: "Pist talebi bekleniyor",
  approach: "Yaklaşmada",
  rollout: "Pistte",
  exiting: "Pisti boşaltıyor",
  landed: "İndi",
  taxiing: "Piste taksi",
  takeoff_roll: "Kalkış koşusu",
  climbing: "Tırmanıyor",
  departed: "Kalktı",
};

function part(parent, material, size, position) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position);
  parent.add(mesh);
  return mesh;
}

export function buildTower() {
  const group = new THREE.Group();
  group.name = "SkyShift kontrol kulesi";
  const shell = new THREE.MeshStandardMaterial({ color: "#9ba5a8", roughness: 0.87 });
  const trim = new THREE.MeshStandardMaterial({ color: "#53626a", roughness: 0.82 });
  const glass = new THREE.MeshStandardMaterial({
    color: "#527d91", emissive: "#42677b", emissiveIntensity: 0.24, roughness: 0.32,
  });
  const amber = new THREE.MeshBasicMaterial({ color: "#ffc289" });

  part(group, trim, [31, 1, 28], [station.x, 0.5, station.z]);
  part(group, shell, [10.5, 38, 10.5], [station.x, 19, station.z]);
  part(group, trim, [15, 3, 15], [station.x, 36.5, station.z]);
  part(group, glass, [0.55, 31, 1.7], [station.x + 5.1, 18, station.z - 1.7]);
  const cab = new THREE.Group();
  group.add(cab);
  part(cab, trim, [25, 2, 21], [station.x, 40, station.z]);
  part(cab, glass, [22, 5.7, 18], [station.x, 43.65, station.z]);
  part(cab, trim, [24.8, 1.2, 20.7], [station.x, 47, station.z]);
  for (const x of [-10.15, -3.35, 3.35, 10.15]) {
    for (const z of [-9.08, 9.08]) {
      part(cab, trim, [0.40, 5.8, 0.24], [station.x + x, 43.65, station.z + z]);
    }
  }
  for (const x of [-11.08, 11.08]) {
    for (const z of [-4.3, 4.3]) {
      part(cab, trim, [0.24, 5.8, 0.40], [station.x + x, 43.65, station.z + z]);
    }
  }
  part(cab, trim, [0.28, 7, 0.28], [station.x + 4, 51, station.z]);
  part(cab, amber, [0.40, 0.50, 0.40], [station.x + 4, 54.6, station.z]);
  return { group, cab };
}

function towerDashboard(panel, queue, traffic) {
  const selection = panel.querySelector(".tower-structure");
  const status = panel.querySelector(".tower-status");
  const dataHint = panel.querySelector(".tower-structure-note");
  const stepLabel = panel.querySelector(".tower-trace-step");
  const replay = panel.querySelector(".tower-trace-replay");
  const graph = panel.querySelector(".tower-graph");
  const list = panel.querySelector(".tower-linear");
  const body = panel.querySelector(".tower-flights");
  const next = panel.querySelector(".tower-next");
  const stamp = panel.querySelector(".tower-stamp");
  const averageWait = panel.querySelector(".tower-average-wait");
  const utilization = panel.querySelector(".tower-utilization");
  const runwayState = panel.querySelector(".tower-runway-state");
  const runwayFlight = panel.querySelector(".tower-runway-flight");
  const graphCanvas = graph.querySelector("canvas");
  const context = graphCanvas.getContext("2d");
  const nodes = graph.querySelector(".tower-heap-nodes");
  const rows = new Map();
  const altitudeById = new Map(traffic.aircraft.map((aircraft) => [aircraft.name, aircraft]));
  let layoutKey;
  let treePoints = [];
  let active = false;
  let current;
  let traceTimer;
  let playingTrace;
  let seenTrace;

  function addRow(flightId) {
    const row = document.createElement("tr");
    const cells = Array.from({ length: 7 }, (_, index) => {
      const cell = document.createElement(index === 1 ? "th" : "td");
      if (index === 1) cell.scope = "row";
      row.append(cell);
      return cell;
    });
    cells[1].textContent = flightId;
    const emergency = document.createElement("small");
    emergency.className = "tower-emergency";
    emergency.textContent = "ACİL";
    emergency.hidden = true;
    cells[1].append(emergency);
    const entry = { row, cells, emergency };
    rows.set(flightId, entry);
    return entry;
  }

  function drawEdges() {
    if (graph.hidden || !context) return;
    const { clientWidth: width, clientHeight: height } = graph;
    if (!width || !height) return;
    const scale = Math.min(devicePixelRatio, 2);
    graphCanvas.width = Math.round(width * scale);
    graphCanvas.height = Math.round(height * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.strokeStyle = "#62acc194";
    context.lineWidth = 1.15;
    treePoints.forEach(({ x, y }, index) => {
      if (index === 0) return;
      const parent = treePoints[(index - 1) >> 1];
      context.beginPath();
      context.moveTo(width * parent.x, height * parent.y);
      context.lineTo(width * x, height * y);
      context.stroke();
    });
  }

  function renderLayout(snapshot, step) {
    const layout = step?.layout ?? snapshot.layout;
    const isLinked = snapshot.mode === "linked";
    const isFifo = snapshot.mode === "fifo";
    const hasEndpoints = isLinked || isFifo;
    const nextId = hasEndpoints ? layout[0] : step?.flightId ?? snapshot.order[0]?.id;
    const focus = step?.indices ?? [];
    const key = JSON.stringify([snapshot.mode, layout, nextId, focus, step?.action]);
    if (key === layoutKey) return;
    layoutKey = key;
    const isHeap = snapshot.mode === "heap";
    graph.hidden = !isHeap;
    list.hidden = isHeap;
    dataHint.textContent = layout.length === 0 ? "Bekleyen uçuş yok." :
      isHeap ? "Kökte sıradaki uçak görünür." :
      snapshot.mode === "array" ? "Dizideki hücreler öncelik kuralıyla taranır." :
      isLinked ? "En yüksek öncelik listenin başında." :
        "Uçaklar sondan girer, baştan çıkar.";

    if (!isHeap) {
      list.classList.toggle("tower-linked", isLinked);
      list.classList.toggle("tower-queue-line", hasEndpoints);
      list.tabIndex = hasEndpoints ? 0 : -1;
      list.setAttribute("aria-label", isLinked ? "Sıralı çift bağlı liste" : isFifo ? "FIFO kuyruğu" : "Dizinin yerleşimi");
      const cells = layout.map((code, index) => {
        const item = document.createElement("li");
        item.textContent = code;
        item.classList.toggle("tower-node-next", code === nextId);
        item.classList.toggle("tower-node-step", focus.includes(index));
        if (hasEndpoints) {
          const label = index === 0 ? (layout.length === 1 ? "Baş / Son" : "Baş") : index === layout.length - 1 ? "Son" : "";
          if (label) {
            const endpoint = document.createElement("small");
            endpoint.className = "tower-node-endpoint";
            endpoint.textContent = label;
            item.prepend(endpoint);
          }
          item.classList.toggle("tower-node-removing", index === 0 && step?.action === "head");
        }
        return item;
      });
      list.replaceChildren(...cells);
      if (hasEndpoints && cells[focus[0]]) {
        const target = cells[focus[0]].getBoundingClientRect();
        const viewport = list.getBoundingClientRect();
        if (target.right > viewport.right) list.scrollLeft += target.right - viewport.right + 8;
        if (target.left < viewport.left) list.scrollLeft += target.left - viewport.left - 8;
      }
      if (hasEndpoints && step?.action === "removed") list.scrollLeft = 0;
      return;
    }

    const previous = new Map(Array.from(nodes.children, (node) => [node.textContent, node]));
    const levels = Math.max(1, Math.floor(Math.log2(layout.length)) + 1);
    treePoints = layout.map((flightId, index) => {
      const level = Math.floor(Math.log2(index + 1));
      const indexOnLevel = index + 1 - 2 ** level;
      const x = 0.025 + 0.95 * (indexOnLevel + 0.5) / 2 ** level;
      const y = (level + 0.5) / levels;
      const node = previous.get(flightId) ?? document.createElement("span");
      if (!node.isConnected) nodes.append(node);
      node.className = "tower-heap-node";
      node.classList.toggle("tower-node-next", index === 0);
      node.classList.toggle("tower-node-step", focus.includes(index));
      node.textContent = flightId;
      node.title = index === 0 ? "Sıradaki uçak" : `Dizi indisi: ${index}`;
      node.style.setProperty("--node-x", x * 100 + "%");
      node.style.setProperty("--node-y", y * 100 + "%");
      return { x, y };
    });
    for (const [id, node] of previous) {
      if (!layout.includes(id)) node.remove();
    }
    graph.setAttribute("aria-label", layout.length ? "Heap dizilimi: " + layout.join(", ") : "Heap boş");
    drawEdges();
  }

  function stopTrace() {
    clearTimeout(traceTimer);
    playingTrace = undefined;
    stepLabel.textContent = "İşlem izi";
  }

  function traceText(step, mode) {
    const labels = {
      root: "Kök seçildi",
      replace: "Son düğüm köke taşındı",
      swap: "Takas edilecek düğümler",
      swapped: "Düğümler yer değiştirdi",
      scan: "Dizi taranıyor · En iyi aday",
      "tail-check": "Son düğümle karşılaştırılıyor",
      "linked-scan": "Bağlı liste taranıyor",
      inserted: "Listeye eklendi",
      enqueue: "Kuyruğun sonuna ekleniyor",
      enqueued: "Kuyruğun sonuna eklendi",
      head: "Baştaki uçak pist için seçildi",
      removed: mode === "linked" ? "Listeden çıkarıldı" : mode === "fifo" ? "Kuyruktan çıkarıldı" : "Pist izni verildi",
    };
    const visited = step.action === "linked-scan" || step.action === "tail-check"
      ? " → " + step.layout[step.indices[0]] : "";
    return labels[step.action] + " · " + step.flightId + visited;
  }

  function playTrace(trace) {
    stopTrace();
    playingTrace = trace;
    let index = 0;
    function advance() {
      if (!active || current?.snapshot?.mode !== trace.mode) {
        stopTrace();
        return;
      }
      const step = trace.steps[index++];
      if (!step) {
        stopTrace();
        renderLayout(current.snapshot);
        return;
      }
      stepLabel.textContent = index + "/" + trace.steps.length + " · " + traceText(step, trace.mode);
      renderLayout(current.snapshot, step);
      traceTimer = setTimeout(advance, step.action === "scan" || step.action === "linked-scan" ? 325 : 560);
    }
    advance();
  }

  replay.addEventListener("click", () => {
    const trace = current?.snapshot?.operationTrace;
    if (trace) playTrace(trace);
  });

  function render() {
    if (!active || !current) return;
    const { mode, snapshot, error } = current;
    selection.value = mode;
    status.hidden = Boolean(snapshot) && !error;
    status.textContent = error ? "Python motoruna ulaşılamadı. Bağlantı yeniden deneniyor." : "Pist sırası yükleniyor…";
    if (!snapshot) {
      stopTrace();
      replay.disabled = true;
      averageWait.textContent = utilization.textContent = "—";
      next.textContent = "—";
      stamp.textContent = "";
      body.replaceChildren();
      graph.hidden = list.hidden = true;
      layoutKey = undefined;
      return;
    }
    const first = snapshot.order[0];
    next.textContent = first ? first.id + " · " + operationLabel[first.operation] + " · " + first.reason : "Bekleyen uçuş yok";
    runwayState.textContent = snapshot.runway.busy ? "Pist dolu" : "Pist boş";
    runwayState.classList.toggle("tower-runway-busy", snapshot.runway.busy);
    runwayFlight.textContent = snapshot.runway.busy
      ? [snapshot.runway.flightId, operationLabel[snapshot.runway.operation], movementLabel[snapshot.runway.phase], snapshot.runway.emergencyReason].filter(Boolean).join(" · ")
      : "Pist açık";
    stamp.textContent = style.format(snapshot.time) + " sn";
    const metrics = snapshot.metrics;
    averageWait.textContent = metrics?.averageWaitSeconds == null ? "—" : duration(metrics.averageWaitSeconds);
    utilization.textContent = metrics ? percent.format(metrics.runwayUtilization) : "—";

    for (const [index, flight] of snapshot.flights.entries()) {
      const { row, cells, emergency } = rows.get(flight.id) ?? addRow(flight.id);
      const aircraft = altitudeById.get(flight.id);
      const altitude = Math.round((aircraft.userData.altitudeMeters ?? aircraft.position.y) * 3.28084);
      cells[0].textContent = flight.rank ?? "—";
      cells[2].textContent = operationLabel[flight.operation];
      cells[3].textContent = style.format(Math.round(flight.fuelKg));
      cells[4].textContent = style.format(altitude);
      cells[5].textContent = duration(flight.waitSeconds);
      const description = movementLabel[flight.status] ?? flight.reason;
      cells[6].textContent = flight.emergencyReason && !description.includes(flight.emergencyReason)
        ? description + " · " + flight.emergencyReason
        : description;
      row.classList.toggle("tower-row-next", flight.rank === 1);
      row.classList.toggle("tower-row-runway", flight.id === snapshot.runway.flightId);
      row.classList.toggle("tower-row-alert", flight.emergency || flight.critical);
      cells[3].classList.toggle("tower-fuel-critical", flight.critical);
      emergency.hidden = !flight.emergency;
      if (body.children[index] !== row) body.insertBefore(row, body.children[index] ?? null);
    }
    const trace = snapshot.operationTrace;
    replay.disabled = !trace;
    const traceKey = trace && trace.mode + ":" + trace.at;
    if (traceKey && traceKey !== seenTrace) {
      seenTrace = traceKey;
      if (snapshot.time - trace.at <= 5) playTrace(trace);
    }
    if (!playingTrace) renderLayout(snapshot);
  }

  selection.addEventListener("change", () => queue.setMode(selection.value));
  queue.subscribe((state) => { current = state; render(); });
  new ResizeObserver(drawEdges).observe(graph);
  return (show) => {
    active = show;
    if (!show) stopTrace();
    render();
  };
}

export function createTowerView({ stage, camera, controls, model, queue, traffic, reducedMotion, isInteractive, stopMotion }) {
  const panel = stage.querySelector(".tower");
  const button = stage.querySelector(".airport-tower");
  const marker = stage.querySelector(".tower-marker");
  const exit = panel.querySelector(".tower-exit");
  const showDashboard = towerDashboard(panel, queue, traffic);
  connectBenchmark(panel);
  const closeHashSearch = connectHashSearch(panel, queue);
  const drawRadar = createRadar(panel.querySelector(".tower-radar canvas"), traffic.aircraft);

  const savedPosition = new THREE.Vector3();
  const savedTarget = new THREE.Vector3();
  const savedRotation = new THREE.Quaternion();
  const startPosition = new THREE.Vector3();
  const startRotation = new THREE.Quaternion();
  const stationRotation = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().lookAt(station, stationView, new THREE.Vector3(0, 1, 0)),
  );
  const pointer = new THREE.Vector2();
  const hit = new THREE.Raycaster();
  const markerPoint = new THREE.Vector3(station.x, 57, station.z);
  const projected = new THREE.Vector3();
  let phase = "outside";
  let elapsed = 0;

  function enter() {
    if (phase !== "outside" || !isInteractive()) return;
    stopMotion();
    savedPosition.copy(camera.position);
    savedTarget.copy(controls.target);
    savedRotation.copy(camera.quaternion);
    startPosition.copy(savedPosition);
    startRotation.copy(savedRotation);
    controls.enabled = false;
    stage.classList.add("airport-in-tower");
    panel.hidden = false;
    panel.inert = true;
    phase = "entering";
    elapsed = 0;
    showDashboard(true);
  }

  function leave() {
    if (phase === "outside" || phase === "exiting") return;
    startPosition.copy(camera.position);
    startRotation.copy(camera.quaternion);
    panel.inert = true;
    stage.classList.remove("tower-visible");
    phase = "exiting";
    elapsed = 0;
  }

  function restore(focus) {
    model.cab.visible = true;
    camera.position.copy(savedPosition);
    camera.quaternion.copy(savedRotation);
    controls.target.copy(savedTarget);
    controls.enabled = isInteractive();
    controls.update();
    phase = "outside";
    panel.querySelector(".benchmark-dialog").close();
    closeHashSearch();
    panel.hidden = true;
    stage.classList.remove("airport-in-tower", "tower-visible");
    showDashboard(false);
    if (focus && controls.enabled) button.focus({ preventScroll: true });
  }

  function update(delta) {
    if (phase === "outside") return false;
    drawRadar(queue.getSnapshot(), performance.now());
    elapsed += delta;
    const entering = phase !== "exiting";
    const progress = phase === "inside" || reducedMotion.matches
      ? 1 : THREE.MathUtils.smoothstep(elapsed, 0, entering ? 1.16 : 0.82);

    camera.position.lerpVectors(startPosition, entering ? station : savedPosition, progress);
    camera.quaternion.slerpQuaternions(startRotation, entering ? stationRotation : savedRotation, progress);
    model.cab.visible = entering ? progress < 0.7 : progress > 0.62;

    if (entering && progress > 0.72) stage.classList.add("tower-visible");
    if (phase === "entering" && progress === 1) {
      phase = "inside";
      panel.inert = false;
      exit.focus({ preventScroll: true });
    }
    if (!entering && progress === 1) restore(true);
    return true;
  }

  function pick(event, canvas) {
    const rect = canvas.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    hit.setFromCamera(pointer, camera);
    return hit.intersectObject(model.group, true).length > 0;
  }

  function updateMarker() {
    projected.copy(markerPoint).project(camera);
    marker.hidden = !isInteractive() || phase !== "outside" || projected.z < -1 || projected.z > 1
      || Math.abs(projected.x) > 0.91 || Math.abs(projected.y) > 0.86;
    if (marker.hidden) return;
    marker.style.left = (projected.x + 1) * 50 + "%";
    marker.style.top = (1 - projected.y) * 50 + "%";
  }

  button.addEventListener("click", enter);
  marker.addEventListener("click", enter);
  exit.addEventListener("click", leave);
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && phase !== "outside" && !panel.querySelector("dialog[open]")) {
      event.preventDefault();
      leave();
    }
  });

  return { enter, pick, update, updateMarker, isActive: () => phase !== "outside",
    leaveScene() { if (phase !== "outside") restore(false); },
  };
}
