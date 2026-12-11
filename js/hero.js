(() => {
  "use strict";

  const canvas = document.querySelector("#approach-scene");
  const scene = canvas.closest(".hero-scene");
  const context = canvas.getContext("2d");
  if (!context) return;

  const fullTurn = 2 * Math.PI;
  const samples = 112;
  const laneOffsets = [-0.073, -0.036, 0, 0.036, 0.073];
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const routes = [
    { radius: 1.04, height: -0.22, angle: -0.4, stretch: 0.64, phases: [0.11], speed: 0.052 },
    { radius: 1.26, height: 0.04, angle: 0.35, stretch: 0.65, phases: [0.18, 0.67], speed: 0.044 },
    { radius: 1.45, height: 0.38, angle: 0.95, stretch: 0.57, phases: [0.29, 0.77], speed: 0.039 },
    { radius: 1.63, height: 0.69, angle: -0.38, stretch: 0.64, phases: [0.12, 0.48, 0.90], speed: 0.034 },
    { radius: 1.82, height: 1.05, angle: 0.35, stretch: 0.62, phases: [0.14, 0.48, 0.81], speed: 0.028 },
    { radius: 1.97, height: 1.39, angle: -0.2, stretch: 0.64, phases: [0.03, 0.36, 0.69], speed: 0.024 },
  ];

  const routeMeshes = routes.map((route) => ({
    lanes: laneOffsets.map((offset) => Array.from({ length: samples + 1 },
      (_, index) => routePoint(route, index / samples, offset))),
  }));
  const flights = routes.flatMap((route) =>
    route.phases.map((phase) => ({ route, phase })));

  let width = 0;
  let height = 0;
  let frame = 0;
  let startTime = 0;
  let previousFrame = 0;
  const camera = { x: 0, y: 0, targetX: 0, targetY: 0 };

  function routePoint(route, fraction, offset = 0) {
    const angle = fraction * fullTurn;
    const radius = route.radius + offset;
    const x = radius * Math.cos(angle);
    const z = radius * route.stretch * Math.sin(angle);
    return {
      x: x * Math.cos(route.angle) - z * Math.sin(route.angle),
      y: route.height + 0.16 * Math.sin(angle * 2 + route.angle),
      z: x * Math.sin(route.angle) + z * Math.cos(route.angle),
    };
  }

  function createProjection(time) {
    const angle = -0.61 + 0.18 * Math.sin(time * 0.32) + camera.x * 0.42;
    const tilt = 0.48 + 0.06 * Math.cos(time * 0.25) + camera.y * 0.17;
    const scale = Math.min(width / 3.94, height / 2.64);
    const cosAngle = Math.cos(angle);
    const sinAngle = Math.sin(angle);
    const cosTilt = Math.cos(tilt);
    const sinTilt = Math.sin(tilt);

    return ({ x, y, z }) => {
      const turnedX = x * cosAngle - z * sinAngle;
      const turnedZ = x * sinAngle + z * cosAngle;
      const depth = turnedZ * cosTilt + y * sinTilt;
      const vertical = turnedZ * sinTilt - y * cosTilt;
      const perspective = 5 / (5 - depth);
      return {
        x: width * 0.5 + turnedX * scale * perspective,
        y: height * 0.60 + vertical * scale * perspective,
        depth,
      };
    };
  }

  function drawLine(from, to, color, lineWidth = 1) {
    context.beginPath();
    context.moveTo(from.x, from.y);
    context.lineTo(to.x, to.y);
    context.strokeStyle = color;
    context.lineWidth = lineWidth;
    context.stroke();
  }

  function drawGround(project) {
    const ground = (x, z) => project({ x, y: -0.43, z });
    for (let step = -6; step <= 6; step += 1) {
      const offset = step * 0.28;
      drawLine(ground(-1.9, offset), ground(1.9, offset), "#dce8ec13");
      drawLine(ground(offset, -1.5), ground(offset, 1.5), "#dce8ec13");
    }

    const corners = [ground(-1.1, -0.15), ground(1.1, -0.15), ground(1.1, 0.15), ground(-1.1, 0.15)];
    context.beginPath();
    context.moveTo(corners[0].x, corners[0].y);
    for (const corner of corners.slice(1)) context.lineTo(corner.x, corner.y);
    context.closePath();
    context.fillStyle = "#171c1d";
    context.fill();
    context.strokeStyle = "#dce8ec85";
    context.stroke();

    for (let x = -0.75; x <= 0.8; x += 0.25) {
      drawLine(ground(x, 0), ground(x + 0.1, 0), "#eef1ea9c");
    }
    for (const direction of [-1, 1]) {
      for (let stripe = -2; stripe <= 2; stripe += 1) {
        const z = stripe * 0.044;
        drawLine(ground(direction * 0.94, z), ground(direction * 1.045, z), "#eef1eaba");
      }
      for (let light = -5; light <= 5; light += 1) {
        const p = ground(light * 0.2, direction * 0.16);
        context.fillStyle = "#b2c9dea8";
        context.fillRect(p.x - 1, p.y - 1, 2, 2);
      }
    }
  }

  function drawRoutes(project) {
    for (const { lanes } of routeMeshes) {
      const projected = lanes.map((lane) => lane.map(project));
      for (const [laneIndex, lane] of projected.entries()) {
        const centerLane = laneOffsets[laneIndex] === 0;
        let previous = lane[0];
        for (let sample = 1; sample <= samples; sample += 1) {
          const next = lane[sample];
          const depth = (next.depth + previous.depth) / 2;
          const opacity = Math.max(0.07, 0.21 + depth * 0.10);
          drawLine(previous, next, `rgba(214, 226, 225, ${centerLane ? opacity + 0.20 : opacity * 0.75})`);
          if (centerLane && sample % 4 === 0 && sample < samples) {
            const left = projected[0][sample];
            const right = projected.at(-1)[sample + 2];
            drawLine(left, right, `rgba(214, 226, 225, ${opacity * 0.65})`);
          }
          previous = next;
        }
      }
    }
  }

  function drawFlights(project, time) {
    flights.forEach(({ route, phase }, index) => {
      const progress = phase + time * route.speed;
      const color = index === 2 ? "178, 201, 222" : "218, 235, 234";
      let point = project(routePoint(route, progress - 0.036));
      for (let i = 1; i <= 12; i += 1) {
        const next = project(routePoint(route, progress - 0.036 * (1 - i / 12)));
        drawLine(point, next, `rgba(${color}, ${i / 15})`, 1.4);
        point = next;
      }

      const ahead = project(routePoint(route, progress + 0.004));
      const heading = Math.atan2(ahead.y - point.y, ahead.x - point.x);
      drawAircraft(point, heading, color);
    });
  }

  function drawAircraft(point, heading, color) {
    context.save();
    context.translate(point.x, point.y);
    context.rotate(heading);
    const size = Math.max(0.68, Math.min(1.35, width / 790)) * (1 + point.depth * 0.09);
    context.scale(size, size);
    context.fillStyle = `rgb(${color})`;
    context.shadowColor = context.fillStyle;
    context.shadowBlur = 9;
    context.beginPath();
    context.moveTo(7, 0);
    context.lineTo(2, 1.1);
    context.lineTo(-2, 5.2);
    context.lineTo(-4, 5.2);
    context.lineTo(-2, 1.1);
    context.lineTo(-6, 0.8);
    context.lineTo(-7, 2.3);
    context.lineTo(-7, -2.3);
    context.lineTo(-6, -0.8);
    context.lineTo(-2, -1.1);
    context.lineTo(-4, -5.2);
    context.lineTo(-2, -5.2);
    context.lineTo(2, -1.1);
    context.closePath();
    context.fill();
    context.restore();
  }

  function render(time) {
    if (!width || !height) return;
    context.clearRect(0, 0, width, height);
    const project = createProjection(time);
    drawGround(project);
    drawRoutes(project);
    drawFlights(project, time);
  }

  function animate(now) {
    if (!startTime) startTime = now;
    const elapsed = previousFrame ? now - previousFrame : 0;
    previousFrame = now;
    const blend = 1 - Math.exp(-elapsed / 140);
    camera.x += (camera.targetX - camera.x) * blend;
    camera.y += (camera.targetY - camera.y) * blend;
    render((now - startTime) / 1000);
    frame = requestAnimationFrame(animate);
  }

  function updatePlayback() {
    cancelAnimationFrame(frame);
    startTime = 0;
    previousFrame = 0;
    if (document.hidden) return;
    if (reducedMotion.matches) {
      camera.x = camera.y = camera.targetX = camera.targetY = 0;
      render(0);
    } else {
      frame = requestAnimationFrame(animate);
    }
  }

  new ResizeObserver(() => {
    const bounds = canvas.getBoundingClientRect();
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    width = bounds.width;
    height = bounds.height;
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    if (reducedMotion.matches) render(0);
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
