(() => {
  "use strict";

  const canvas = document.querySelector("#runway-scene");
  const scene = canvas.closest(".hero");
  const context = canvas.getContext("2d");
  if (!context) return;

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const camera = { x: 0, y: 0, targetX: 0, targetY: 0 };
  let width = 0;
  let height = 0;
  let frame = 0;
  let previousFrame = 0;
  let time = 0;

  const runwayHalfWidth = 3;
  const runwayLength = 140;
  const groundLights = Array.from({ length: 86 }, (_, index) => ({
    side: index % 2 ? 1 : -1,
    distance: 15 + (index * 37) % 154,
    offset: 4.2 + ((index * 59) % 158) / 10,
    brightness: 0.18 + ((index * 43) % 53) / 100,
  }));

  function createView() {
    const span = Math.min(width * 0.19, height * 0.46);
    const horizon = height * (0.56 - camera.y * 0.012);
    const center = width * (0.5 - camera.x * 0.014);

    function project(x, distance, elevation = 0) {
      const perspective = 1 / (1 + distance * 0.17);
      return {
        x: center + (x - camera.x * 0.44) * span * perspective,
        y: horizon + (height * 0.58 - span * elevation) * perspective,
        perspective,
      };
    }

    return { center, horizon, project };
  }

  function light(x, y, radius, color, brightness) {
    context.globalAlpha = brightness;
    const glow = context.createRadialGradient(x, y, 0, x, y, radius * 4);
    glow.addColorStop(0, `rgba(${color}, .72)`);
    glow.addColorStop(1, `rgba(${color}, 0)`);
    context.fillStyle = glow;
    context.fillRect(x - radius * 4, y - radius * 4, radius * 8, radius * 8);
    context.fillStyle = `rgb(${color})`;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
  }

  function drawAtmosphere({ center, horizon }) {
    const sky = context.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, "#050913");
    sky.addColorStop(0.63, "#0c1929");
    sky.addColorStop(1, "#283747");
    context.fillStyle = sky;
    context.fillRect(0, 0, width, horizon);

    const fog = context.createRadialGradient(center, horizon, 0, center, horizon, width * 0.52);
    fog.addColorStop(0, "#8697ab60");
    fog.addColorStop(0.35, "#516b8450");
    fog.addColorStop(1, "#14203200");
    context.fillStyle = fog;
    context.fillRect(0, 0, width, horizon);

    const ground = context.createLinearGradient(0, horizon, 0, height);
    ground.addColorStop(0, "#101926");
    ground.addColorStop(1, "#05080e");
    context.fillStyle = ground;
    context.fillRect(0, horizon, width, height - horizon);

    context.fillStyle = "#090f18";
    context.beginPath();
    context.moveTo(0, horizon + 2);
    for (let x = 0; x <= width + 40; x += 40) {
      const ridge = Math.sin((x + camera.x * 12) * 0.014) + Math.sin(x * 0.037) * 0.33;
      context.lineTo(x, horizon - 4 - ridge * 3);
    }
    context.lineTo(width, horizon + 4);
    context.closePath();
    context.fill();
  }

  function surface(project, left, right, near, far, fill) {
    const corners = [project(left, near), project(left, far), project(right, far), project(right, near)];
    context.beginPath();
    context.moveTo(corners[0].x, corners[0].y);
    for (const corner of corners.slice(1)) context.lineTo(corner.x, corner.y);
    context.closePath();
    context.fillStyle = fill;
    context.fill();
  }

  function drawRunway({ horizon, project }) {
    const asphalt = context.createLinearGradient(0, horizon, 0, height);
    asphalt.addColorStop(0, "#1e2b39");
    asphalt.addColorStop(0.35, "#141e29");
    asphalt.addColorStop(1, "#10151d");
    surface(project, -runwayHalfWidth, runwayHalfWidth, 0, runwayLength, asphalt);

    for (const side of [-1, 1]) {
      const edge = side * (runwayHalfWidth - 0.075);
      surface(project, edge - 0.025, edge + 0.025, 0, runwayLength, "#a5b6c272");
      for (let index = 0; index < 4; index += 1) {
        const offset = side * (0.73 + index * 0.39);
        surface(project, offset - 0.09, offset + 0.09, 2.6, 3.85, "#c3cedb85");
      }
      for (let distance = runwayLength; distance >= 0; distance -= 3.5) {
        const point = project(side * runwayHalfWidth, distance);
        const color = distance < 95 ? "196, 221, 250" : "243, 190, 128";
        light(point.x, point.y, 0.65 + point.perspective * 3.5, color, 0.87);
      }
    }

    for (let distance = 0; distance < runwayLength - 4; distance += 4.8) {
      surface(project, -0.047, 0.047, distance, distance + 1.8, "#d7e3efad");
    }
  }

  function drawAirfield({ project, center, horizon }) {
    for (const marker of groundLights) {
      const point = project(marker.side * marker.offset, marker.distance);
      light(point.x, point.y, 0.53 + 1.2 * point.perspective, "154, 196, 229", marker.brightness);
    }

    const approach = 0.5 - Math.cos(time * 0.27) * 0.5;
    const flightX = center + width * (0.22 - approach * 0.17) - camera.x * 4;
    const flightY = horizon - height * (0.115 - approach * 0.097);
    light(flightX - 2, flightY, 0.8, "221, 235, 253", 0.8);
    light(flightX + 2, flightY, 0.8, "221, 235, 253", 0.8);
  }

  function render() {
    if (!width || !height) return;
    const view = createView();
    drawAtmosphere(view);
    drawRunway(view);
    drawAirfield(view);
  }

  function animate(now) {
    const elapsed = previousFrame ? Math.min(now - previousFrame, 50) : 0;
    previousFrame = now;
    time += elapsed / 1000;
    const blend = 1 - Math.exp(-elapsed / 165);
    camera.x += (camera.targetX - camera.x) * blend;
    camera.y += (camera.targetY - camera.y) * blend;
    render();
    frame = requestAnimationFrame(animate);
  }

  function updatePlayback() {
    cancelAnimationFrame(frame);
    previousFrame = 0;
    if (document.hidden) return;

    if (reducedMotion.matches) {
      camera.x = camera.y = camera.targetX = camera.targetY = 0;
      time = 0;
      render();
    } else {
      frame = requestAnimationFrame(animate);
    }
  }

  new ResizeObserver(() => {
    const bounds = canvas.getBoundingClientRect();
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    width = bounds.width;
    height = bounds.height;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    render();
  }).observe(canvas);

  scene.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || reducedMotion.matches) return;
    const bounds = scene.getBoundingClientRect();
    camera.targetX = 2 * (event.clientX - bounds.left) / bounds.width - 1;
    camera.targetY = 2 * (event.clientY - bounds.top) / bounds.height - 1;
  });

  scene.addEventListener("pointerleave", () => {
    camera.targetX = 0;
    camera.targetY = 0;
  });

  reducedMotion.addEventListener("change", updatePlayback);
  document.addEventListener("visibilitychange", updatePlayback);
  updatePlayback();
})();
