// UFO abduction: when a shift is fully covered, a saucer flies in, beams the
// shift card up, and carries it away. Exposes window.abductShift(card), which
// resolves once the animation (or the reduced-motion fade) has finished.
(() => {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const random = (min, max) => min + Math.random() * (max - min);

  function make(tag, className, parent) {
    const node = document.createElement(tag);
    node.className = className;
    parent?.append(node);
    return node;
  }

  function buildUfo(layer) {
    const ufo = make("div", "abduct-ufo", layer);
    const body = make("div", "abduct-ufo-body", ufo);
    make("div", "abduct-ufo-halo", body);
    const dome = make("div", "abduct-ufo-dome", body);
    const pilot = make("span", "abduct-ufo-pilot", dome);
    make("span", "abduct-ufo-eyes", pilot);
    make("span", "abduct-ufo-arm", dome);
    const saucer = make("div", "abduct-ufo-saucer", body);
    for (let index = 0; index < 7; index++) {
      const light = make("span", "abduct-ufo-light", saucer);
      light.style.left = `${12 + index * 12.6}%`;
      light.style.animationDelay = `${index * 0.11}s`;
    }
    make("div", "abduct-ufo-belly", body);
    return { ufo, body };
  }

  async function fadeOnly(card) {
    await card.animate(
      [{ opacity: 1 }, { opacity: 0 }],
      { duration: 400, fill: "forwards" },
    ).finished;
  }

  async function collapse(card) {
    const height = card.offsetHeight;
    await card.animate([
      { height: `${height}px`, opacity: 0 },
      {
        height: "0px",
        marginTop: "0px",
        paddingTop: "0px",
        paddingBottom: "0px",
        borderWidth: "0px",
        opacity: 0,
      },
    ], { duration: 520, easing: "cubic-bezier(.4, 0, .2, 1)", fill: "forwards" })
      .finished;
  }

  function sparkles(layer, beam, count, duration) {
    const animations = [];
    for (let index = 0; index < count; index++) {
      const dot = make("span", "abduct-sparkle", layer);
      const x = random(beam.left + beam.width * 0.18, beam.right - beam.width * 0.18);
      const startY = beam.bottom - random(0, 30);
      const drift = random(-18, 18);
      const size = random(2, 5);
      dot.style.width = dot.style.height = `${size}px`;
      dot.style.left = `${x}px`;
      dot.style.top = `${startY}px`;
      animations.push(dot.animate([
        { transform: "translate(0, 0) scale(.4)", opacity: 0 },
        { opacity: 1, offset: 0.15 },
        {
          transform: `translate(${drift}px, ${(beam.top - startY) * 0.95}px) scale(1.2)`,
          opacity: 0,
        },
      ], {
        duration: random(duration * 0.5, duration),
        delay: random(0, duration * 0.6),
        easing: "cubic-bezier(.3, .1, .6, 1)",
        fill: "both",
      }));
    }
    return animations;
  }

  async function abduct(card) {
    if (!card?.isConnected) return;
    if (reduceMotion.matches) {
      await fadeOnly(card);
      return;
    }

    card.scrollIntoView({ behavior: "smooth", block: "center" });
    await wait(450);

    const rect = card.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const centerX = rect.left + rect.width / 2;
    const ufoWidth = Math.min(170, Math.max(130, viewportWidth * 0.32));
    const ufoHeight = ufoWidth * 0.56;
    const hoverY = Math.max(14, rect.top - ufoHeight - 110);
    const hoverX = centerX - ufoWidth / 2;
    const beamTop = hoverY + ufoHeight * 0.82;
    const beamWidth = Math.max(rect.width + 46, ufoWidth * 0.95);
    const beam = {
      left: centerX - beamWidth / 2,
      right: centerX + beamWidth / 2,
      width: beamWidth,
      top: beamTop,
      bottom: rect.bottom + 14,
    };
    const fromLeft = centerX > viewportWidth / 2;

    const layer = make("div", "abduct-layer", document.body);
    layer.setAttribute("aria-hidden", "true");
    // Keep the compact look of cards on busy days while they float.
    if (card.closest(".busy-day")) layer.classList.add("busy-day");
    layer.style.setProperty("--ufo-width", `${ufoWidth}px`);

    // The card that gets beamed up is a copy, so the calendar stays intact.
    const ghost = card.cloneNode(true);
    ghost.classList.add("abduct-ghost");
    ghost.querySelectorAll("button").forEach((button) => button.remove());
    Object.assign(ghost.style, {
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
    });
    layer.append(ghost);
    card.style.visibility = "hidden";

    const beamNode = make("div", "abduct-beam", layer);
    Object.assign(beamNode.style, {
      left: `${beam.left}px`,
      top: `${beam.top}px`,
      width: `${beam.width}px`,
      height: `${beam.bottom - beam.top}px`,
    });
    for (let index = 0; index < 4; index++) {
      const ring = make("span", "abduct-beam-ring", beamNode);
      ring.style.animationDelay = `${index * 0.32}s`;
    }
    const pool = make("div", "abduct-pool", layer);
    Object.assign(pool.style, {
      left: `${centerX - beamWidth * 0.62}px`,
      top: `${beam.bottom - 18}px`,
      width: `${beamWidth * 1.24}px`,
    });

    const { ufo, body } = buildUfo(layer);
    ufo.style.left = `${hoverX}px`;
    ufo.style.top = `${hoverY}px`;

    // 1. Swoop in on an arc and settle into a hover.
    const side = fromLeft ? -1 : 1;
    const startX = fromLeft ? -hoverX - ufoWidth - 60 : viewportWidth - hoverX + 60;
    await ufo.animate([
      {
        transform: `translate(${startX}px, ${-hoverY - 140}px) rotate(${side * 28}deg) scale(.45)`,
        opacity: 0,
      },
      { opacity: 1, offset: 0.12 },
      {
        transform: `translate(${startX * 0.35}px, ${70}px) rotate(${side * 14}deg) scale(.9)`,
        offset: 0.55,
      },
      {
        transform: `translate(${-side * 26}px, -12px) rotate(${-side * 9}deg) scale(1.04)`,
        offset: 0.82,
      },
      { transform: "translate(0, 0) rotate(0deg) scale(1)", opacity: 1 },
    ], { duration: 1500, easing: "cubic-bezier(.22, .8, .3, 1)", fill: "forwards" })
      .finished;
    body.classList.add("hovering");

    // 2. Tractor beam flickers on.
    beamNode.animate([
      { transform: "scaleY(0)", opacity: 0 },
      { transform: "scaleY(.35)", opacity: 0.9, offset: 0.25 },
      { transform: "scaleY(.3)", opacity: 0.2, offset: 0.35 },
      { transform: "scaleY(.8)", opacity: 1, offset: 0.6 },
      { transform: "scaleY(.75)", opacity: 0.45, offset: 0.68 },
      { transform: "scaleY(1)", opacity: 1 },
    ], { duration: 650, easing: "ease-out", fill: "forwards" });
    pool.animate([
      { transform: "scale(.2)", opacity: 0 },
      { transform: "scale(1)", opacity: 1 },
    ], { duration: 650, delay: 250, easing: "ease-out", fill: "forwards" });
    ghost.classList.add("in-beam");
    sparkles(layer, beam, 26, 2600);
    await wait(700);

    // 3. The card trembles, then rises in a slow spiral into the saucer.
    await ghost.animate([
      { transform: "translate(0, 0) rotate(0deg)" },
      { transform: "translate(-2px, -1px) rotate(-1.4deg)" },
      { transform: "translate(2px, -3px) rotate(1.6deg)" },
      { transform: "translate(-2px, -2px) rotate(-1.8deg)" },
      { transform: "translate(3px, -5px) rotate(2deg)" },
      { transform: "translate(0, -6px) rotate(0deg)" },
    ], { duration: 650, easing: "ease-in-out", fill: "forwards" }).finished;

    const liftX = centerX - (rect.left + rect.width / 2);
    const liftY = hoverY + ufoHeight * 0.55 - (rect.top + rect.height / 2);
    await ghost.animate([
      { transform: "translate(0, -6px) rotate(0deg) scale(1)", opacity: 1 },
      {
        transform: `translate(${liftX + 16}px, ${liftY * 0.3}px) rotate(-7deg) scale(.9)`,
        offset: 0.3,
      },
      {
        transform: `translate(${liftX - 14}px, ${liftY * 0.62}px) rotate(8deg) scale(.62)`,
        offset: 0.6,
      },
      {
        transform: `translate(${liftX + 6}px, ${liftY * 0.88}px) rotate(-4deg) scale(.3)`,
        opacity: 0.95,
        offset: 0.85,
      },
      {
        transform: `translate(${liftX}px, ${liftY}px) rotate(0deg) scale(.08)`,
        opacity: 0,
      },
    ], { duration: 1500, easing: "cubic-bezier(.45, 0, .55, 1)", fill: "forwards" })
      .finished;

    // 4. Gulp: flash, bounce, and a little celebration where the card was.
    const flash = make("div", "abduct-flash", layer);
    Object.assign(flash.style, {
      left: `${centerX}px`,
      top: `${hoverY + ufoHeight * 0.6}px`,
    });
    flash.animate([
      { transform: "translate(-50%, -50%) scale(.2)", opacity: 1 },
      { transform: "translate(-50%, -50%) scale(2.6)", opacity: 0 },
    ], { duration: 600, easing: "ease-out", fill: "forwards" });
    body.classList.add("gulp");
    const badge = make("div", "abduct-badge", layer);
    badge.textContent = "+1 shift covered";
    Object.assign(badge.style, {
      left: `${centerX}px`,
      top: `${rect.top + rect.height / 2}px`,
    });
    badge.animate([
      { transform: "translate(-50%, 0) scale(.6)", opacity: 0 },
      { transform: "translate(-50%, -14px) scale(1.08)", opacity: 1, offset: 0.25 },
      { transform: "translate(-50%, -22px) scale(1)", opacity: 1, offset: 0.75 },
      { transform: "translate(-50%, -40px) scale(.96)", opacity: 0 },
    ], { duration: 1800, easing: "ease-out", fill: "forwards" });
    beamNode.animate([
      { transform: "scaleY(1)", opacity: 1 },
      { transform: "scaleY(0)", opacity: 0 },
    ], { duration: 420, delay: 150, easing: "ease-in", fill: "forwards" });
    pool.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 420,
      delay: 150,
      fill: "forwards",
    });
    void collapse(card);
    await wait(650);

    // 5. Zip off into the distance.
    body.classList.remove("hovering");
    const exitX = (fromLeft ? 1 : -1) * (viewportWidth * 0.55 + ufoWidth);
    await ufo.animate([
      { transform: "translate(0, 0) rotate(0deg) scale(1)", opacity: 1 },
      {
        transform: `translate(${-exitX * 0.05}px, 10px) rotate(${(fromLeft ? -1 : 1) * 10}deg) scale(1.05, .92)`,
        offset: 0.2,
      },
      {
        transform: `translate(${exitX}px, ${-hoverY - 160}px) rotate(${(fromLeft ? 1 : -1) * 22}deg) scale(.2, .14)`,
        opacity: 0,
      },
    ], { duration: 900, easing: "cubic-bezier(.6, -0.2, .8, .4)", fill: "forwards" })
      .finished;
    await wait(500);
    layer.remove();
  }

  let queue = Promise.resolve();
  window.abductShift = (card) => {
    const run = queue.then(() => abduct(card)).catch(() => {
      document.querySelectorAll(".abduct-layer").forEach((node) => node.remove());
    });
    queue = run;
    return run;
  };
})();
