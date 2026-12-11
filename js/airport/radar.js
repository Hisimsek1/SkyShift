const colors = { arrival: "#8ad6e9", departure: "#beaafa", active: "#ffce83" };

export function createRadar(canvas, aircraft) {
  const ctx = canvas.getContext("2d");
  const fleet = new Map(aircraft.map((plane) => [plane.name, plane]));
  let lastFrame = -Infinity;

  return function draw(snapshot, now) {
    if (!ctx || !snapshot || now - lastFrame < 80) return;
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    lastFrame = now;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelsX = Math.round(width * dpr);
    const pixelsY = Math.round(height * dpr);
    if (canvas.width !== pixelsX || canvas.height !== pixelsY) {
      canvas.width = pixelsX;
      canvas.height = pixelsY;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#07161d";
    ctx.fillRect(0, 0, width, height);
    const scale = Math.min(width, height) / 2360;
    const x = (meters) => width / 2 + meters * scale;
    const y = (meters) => height / 2 - meters * scale;

    ctx.strokeStyle = "#4c97a83d";
    for (const radius of [320, 640, 960]) {
      ctx.beginPath();
      ctx.arc(x(0), y(0), radius * scale, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = "#7397a0";
    ctx.fillRect(x(-22.5), y(800), Math.max(3, 45 * scale), 1600 * scale);
    ctx.strokeStyle = "#678b95";
    ctx.beginPath();
    ctx.moveTo(x(115), y(710));
    ctx.lineTo(x(115), y(-710));
    for (const z of [-655, 365]) {
      ctx.moveTo(x(22.5), y(z));
      ctx.lineTo(x(115), y(z));
    }
    ctx.stroke();

    ctx.font = "10px monospace";
    ctx.fillStyle = "#9cb7c4";
    ctx.fillText("27", x(0) + 5, y(800) - 3);
    ctx.fillText("09", x(0) + 5, y(-800) + 10);
    ctx.fillText("D ↑", 8, 14);
    for (const flight of snapshot.flights) {
      const plane = fleet.get(flight.id);
      if (!plane || plane.userData.leftScene) continue;
      const px = x(plane.position.x);
      const py = y(plane.position.z);
      if (px < 5 || px > width - 5 || py < 8 || py > height - 5) continue;
      const active = flight.id === snapshot.runway.flightId;
      ctx.fillStyle = active ? colors.active : colors[flight.operation];
      ctx.beginPath();
      ctx.arc(px, py, active ? 3.8 : 2.3, 0, Math.PI * 2);
      ctx.fill();
      const labelX = px > width - 43 ? px - 37 : px + 5;
      ctx.fillText(flight.id, labelX, py + (flight.operation === "departure" ? -5 : 9));
    }
  };
}
