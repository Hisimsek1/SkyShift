(() => {
  "use strict";

  const track = document.querySelector(".opening-track");
  const stage = track.querySelector(".hero");
  const airport = document.querySelector(".airport-track");
  const letter = stage.querySelector(".plane-letter");
  const aircraft = stage.querySelector(".transition-plane");
  const copy = stage.querySelector(".hero-copy");
  const scene = stage.querySelector(".hero-scene");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  const flybyEnd = 0.90;

  let frame = 0;
  let start;
  let viewport;
  let stageOffset = 0;
  let displayedProgress = 0;
  let previousFrame = 0;
  let airportEntered = false;

  const clamp = (value) => Math.min(1, Math.max(0, value));
  const lerp = (from, to, amount) => from + (to - from) * amount;
  const smooth = (value) => {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
  };

  function bezier(t, a, b, c, d) {
    const remaining = 1 - t;
    return remaining ** 3 * a + 3 * remaining ** 2 * t * b
      + 3 * remaining * t ** 2 * c + t ** 3 * d;
  }

  function flightPose(progress) {
    const { width, height, top, stacked } = viewport;
    const departure = 0.1;
    const turn = 0.38;
    const approach = 0.7;
    const turnX = width * 0.79;
    const turnY = top + height * (stacked ? 0.51 : 0.29);
    const approachX = width * 0.64;
    const approachY = top + height * (stacked ? 0.65 : 0.55);

    if (progress < departure) {
      const t = smooth(progress / departure);
      return { x: start.x + 5 * t, y: start.y - 6 * t, angle: 15 * t, scale: 1 };
    }

    if (progress < turn) {
      const t = (progress - departure) / (turn - departure);
      return {
        x: bezier(t, start.x + 5, start.x + width * 0.08, width * 0.54, turnX),
        y: bezier(t, start.y - 6, start.y - height * 0.13, top + height * (stacked ? 0.57 : 0.17), turnY),
        angle: lerp(15, 114, smooth(t)),
        scale: lerp(1, 0.47, smooth(t)),
      };
    }

    if (progress < approach) {
      const t = (progress - turn) / (approach - turn);
      return {
        x: bezier(t, turnX, width * 1.02, width * 0.94, approachX),
        y: bezier(t, turnY, top + height * (stacked ? 0.62 : 0.40), top + height * (stacked ? 0.78 : 0.71), approachY),
        angle: lerp(114, 294, t),
        scale: lerp(0.47, 0.75, smooth(t)),
      };
    }

    const t = clamp((progress - approach) / (flybyEnd - approach));
    const closeUp = Math.min(width * 0.60 / start.width, height * 0.72 / start.height);
    return {
      x: bezier(t, approachX, width * 0.44, width * 0.48, width * 0.50),
      y: bezier(t, approachY, top + height * 0.46, top + height * 0.24, top - height * 0.48),
      angle: lerp(294, 360, smooth(t)),
      scale: lerp(0.75, closeUp, smooth(t)),
    };
  }

  function reset() {
    stage.style.removeProperty("--blackout");
    letter.style.removeProperty("visibility");
    aircraft.style.removeProperty("visibility");
    copy.style.removeProperty("opacity");
    scene.style.removeProperty("opacity");
  }

  function render(now) {
    frame = 0;
    if (!viewport || reducedMotion.matches) {
      displayedProgress = previousFrame = 0;
      reset();
      return;
    }

    const travel = track.offsetHeight - stage.offsetHeight;
    const target = travel > 0
      ? clamp((stageOffset - track.getBoundingClientRect().top) / travel)
      : 0;
    const elapsed = previousFrame ? Math.min(40, now - previousFrame) : 16;
    displayedProgress = lerp(displayedProgress, target, 1 - Math.exp(-elapsed / 92));

    if (Math.abs(target - displayedProgress) < 0.0015) {
      displayedProgress = target;
      previousFrame = 0;
    } else {
      previousFrame = now;
      scheduleRender();
    }

    const progress = displayedProgress;
    if (target < 0.55) airportEntered = false;
    if (progress === 0) {
      reset();
      return;
    }

    letter.style.visibility = "hidden";
    aircraft.style.visibility = progress < flybyEnd ? "visible" : "hidden";
    const blackout = target >= flybyEnd ? 1 : smooth((progress - (flybyEnd - 0.035)) / 0.035);
    stage.style.setProperty("--blackout", blackout);
    copy.style.opacity = 1 - smooth((progress - 0.14) / 0.38);
    scene.style.opacity = 1 - 0.87 * smooth((progress - 0.74) / 0.25);

    const pose = flightPose(progress);
    aircraft.style.transform = `translate3d(${pose.x}px, ${pose.y}px, 0)
      translate(-50%, -50%) rotate(${pose.angle}deg) scale(${pose.scale})`;

    if (progress >= flybyEnd && target >= flybyEnd && !airportEntered) {
      airportEntered = true;
      if (airport.getBoundingClientRect().top > 1) {
        airport.scrollIntoView({ block: "start", behavior: "instant" });
      }
    }
  }

  function scheduleRender() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  function measure() {
    const stageRect = stage.getBoundingClientRect();
    const letterRect = letter.getBoundingClientRect();
    const height = document.documentElement.clientHeight;
    stageOffset = Math.min(0, height - stageRect.height);
    stage.style.setProperty("--stage-top", `${stageOffset}px`);

    viewport = {
      width: stageRect.width, height, top: -stageOffset,
      stacked: stageRect.width <= 760,
    };
    start = {
      x: letterRect.left - stageRect.left + letterRect.width / 2,
      y: letterRect.top - stageRect.top + letterRect.height / 2,
      width: letterRect.width,
      height: letterRect.height,
    };
    aircraft.style.width = `${letterRect.width}px`;
    aircraft.style.height = `${letterRect.height}px`;
    scheduleRender();
  }

  track.classList.add("has-scroll-flight");
  const resizeObserver = new ResizeObserver(measure);
  resizeObserver.observe(stage);
  resizeObserver.observe(letter);
  window.addEventListener("resize", measure);
  window.addEventListener("scroll", scheduleRender, { passive: true });
  reducedMotion.addEventListener("change", measure);
  measure();
})();
