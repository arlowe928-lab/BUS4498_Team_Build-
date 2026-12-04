// Space dog: when someone claims part of a shift, a dog in a space suit
// trots in, bites the card, pulls out the claimed hours on a ticket, shows
// it to the user, and walks off with it. Exposes
// window.spaceDogBite(card, { range, name, remaining }), which resolves when
// done. remaining = { full, short } is the card's new time text, if any.
(() => {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const random = (min, max) => min + Math.random() * (max - min);

  // The dog is drawn facing right in a 120 x 96 box, then scaled.
  const BASE_W = 120;
  const BASE_H = 96;
  const MOUTH_X = 117 / BASE_W;
  const MOUTH_Y = 33 / BASE_H;

  function make(tag, className, parent, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    parent?.append(node);
    return node;
  }

  function buildDog(layer, scale) {
    const dog = make("div", "dog", layer);
    const flip = make("div", "dog-flip", dog);
    const art = make("div", "dog-art", flip);
    art.style.transform = `scale(${scale})`;
    const bob = make("div", "dog-bob", art);
    make("span", "dog-flame", bob);
    make("span", "dog-pack", bob);
    make("span", "dog-tail", bob);
    for (const leg of ["back-far", "front-far", "back", "front"]) {
      make("span", `dog-leg dog-leg-${leg}`, bob);
    }
    make("span", "dog-body", bob);
    make("span", "dog-stripe", bob);
    make("span", "dog-collar", bob);
    const head = make("div", "dog-head", bob);
    make("span", "dog-helmet", head);
    make("span", "dog-skull", head);
    make("span", "dog-ear", head);
    make("span", "dog-eye", head);
    make("span", "dog-snout", head);
    make("span", "dog-nose", head);
    make("span", "dog-jaw", head);
    make("span", "dog-tongue", head);
    return { dog, flip, art, head };
  }

  function biteMask(side, yPercent) {
    // Three overlapping circles cut from the edge facing the dog.
    const x = side === "right" ? "100%" : "0%";
    const inner = side === "right" ? "calc(100% - 9px)" : "9px";
    const holes = [
      `radial-gradient(circle 12px at ${x} ${yPercent - 9}%, transparent 97%, #000)`,
      `radial-gradient(circle 14px at ${x} ${yPercent + 4}%, transparent 97%, #000)`,
      `radial-gradient(circle 9px at ${inner} ${yPercent - 2}%, transparent 97%, #000)`,
    ];
    return holes.join(", ");
  }

  function crumbs(layer, x, y, side) {
    const direction = side === "right" ? 1 : -1;
    for (let index = 0; index < 14; index++) {
      const crumb = make("span", "dog-crumb", layer);
      const size = random(3, 7);
      Object.assign(crumb.style, {
        left: `${x}px`,
        top: `${y}px`,
        width: `${size}px`,
        height: `${size * random(0.7, 1)}px`,
      });
      const dx = direction * random(10, 60);
      const dy = random(-40, 10);
      crumb.animate([
        { transform: "translate(0, 0) rotate(0deg)", opacity: 1 },
        {
          transform: `translate(${dx}px, ${dy}px) rotate(${random(-180, 180)}deg)`,
          opacity: 1,
          offset: 0.5,
        },
        {
          transform: `translate(${dx * 1.3}px, ${dy + 70}px) rotate(${random(-360, 360)}deg)`,
          opacity: 0,
        },
      ], { duration: random(700, 1100), easing: "cubic-bezier(.2, .7, .4, 1)", fill: "forwards" });
    }
  }

  function sparkles(layer, x, y) {
    for (let index = 0; index < 12; index++) {
      const dot = make("span", "dog-sparkle", layer);
      const angle = (index / 12) * Math.PI * 2;
      const distance = random(50, 90);
      Object.assign(dot.style, { left: `${x}px`, top: `${y}px` });
      dot.animate([
        { transform: "translate(-50%, -50%) scale(.2)", opacity: 0 },
        { opacity: 1, offset: 0.2 },
        {
          transform: `translate(calc(-50% + ${Math.cos(angle) * distance}px), calc(-50% + ${Math.sin(angle) * distance}px)) scale(1)`,
          opacity: 0,
        },
      ], { duration: 900, delay: random(0, 150), easing: "ease-out", fill: "both" });
    }
  }

  // Swap the card's time for the hours still open, with a little glow.
  function updateCardTime(card, remaining) {
    card.classList.remove("bitten");
    card.style.webkitMaskImage = "";
    card.style.maskImage = "";
    if (!remaining) return;
    for (const [selector, text] of [
      [".shift-time", remaining.full],
      [".shift-time-short", remaining.short],
    ]) {
      const node = card.querySelector(selector);
      if (!node) continue;
      node.animate([
        { opacity: 1, transform: "translateY(0)" },
        { opacity: 0, transform: "translateY(-6px)" },
      ], { duration: 160, easing: "ease-in" }).finished.then(() => {
        node.textContent = text;
        node.animate([
          { opacity: 0, transform: "translateY(6px)", color: "#ffd66b" },
          { opacity: 1, transform: "translateY(0)", color: "#ffd66b", offset: 0.4 },
          { opacity: 1, transform: "translateY(0)" },
        ], { duration: 1100, easing: "ease-out" });
      });
    }
    card.animate([
      { boxShadow: "0 0 0 0 #ffd66b00" },
      { boxShadow: "0 0 0 2px #ffd66baa, 0 0 18px #ffd66b66", offset: 0.3 },
      { boxShadow: "0 0 0 0 #ffd66b00" },
    ], { duration: 1200, easing: "ease-out" });
  }

  async function bite(card, { range, name, remaining }) {
    if (!card?.isConnected) return;
    if (reduceMotion.matches) {
      await card.animate([{ opacity: 1 }, { opacity: 0.4 }, { opacity: 1 }], {
        duration: 600,
      }).finished;
      return;
    }

    const before = card.getBoundingClientRect();
    if (before.top < 80 || before.bottom > window.innerHeight - 20) {
      card.scrollIntoView({ behavior: "smooth", block: "center" });
      await wait(400);
    }

    const rect = card.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const scale = Math.min(1.3, Math.max(0.8, viewportWidth / 800));
    const dogW = BASE_W * scale;
    const dogH = BASE_H * scale;
    // Come from whichever side has more room.
    const fromRight = viewportWidth - rect.right > rect.left;
    const side = fromRight ? "right" : "left";
    const biteY = rect.top + rect.height * 0.45;
    const edgeX = fromRight ? rect.right : rect.left;
    const mouthOffsetX = fromRight ? dogW * (1 - MOUTH_X) : dogW * MOUTH_X;
    let dogX = fromRight ? edgeX + 8 - mouthOffsetX : edgeX - 8 - mouthOffsetX;
    dogX = Math.min(Math.max(dogX, 4), viewportWidth - dogW - 4);
    const dogY = biteY - dogH * MOUTH_Y;
    const mouthX = dogX + mouthOffsetX;
    const mouthY = biteY;

    const layer = make("div", "dog-layer", document.body);
    layer.setAttribute("aria-hidden", "true");
    const { dog, flip, head } = buildDog(layer, scale);
    Object.assign(dog.style, {
      left: `${dogX}px`,
      top: `${dogY}px`,
      width: `${dogW}px`,
      height: `${dogH}px`,
    });
    // Drawn facing right; coming from the right means facing left.
    if (fromRight) flip.classList.add("facing-left");

    // 1. Trot in.
    const startX = fromRight ? viewportWidth - dogX + 40 : -dogX - dogW - 40;
    dog.classList.add("walking");
    await dog.animate([
      { transform: `translate(${startX}px, -24px)` },
      { transform: `translate(${startX * 0.4}px, 10px)`, offset: 0.55 },
      { transform: "translate(0, 0)" },
    ], { duration: 1000, easing: "cubic-bezier(.25, .7, .35, 1)", fill: "forwards" })
      .finished;
    dog.classList.remove("walking");

    // 2. Sniff.
    dog.classList.add("sniffing");
    await wait(350);
    dog.classList.remove("sniffing");

    // 3. Chomp.
    const lunge = fromRight ? -10 : 10;
    dog.classList.add("biting");
    await dog.animate([
      { transform: "translate(0, 0)" },
      { transform: `translate(${lunge}px, 2px)`, offset: 0.55 },
      { transform: `translate(${lunge * 0.6}px, 1px)` },
    ], { duration: 280, easing: "cubic-bezier(.5, 0, .5, 1.4)", fill: "forwards" })
      .finished;
    const yPercent = ((biteY - rect.top) / rect.height) * 100;
    const mask = biteMask(side, yPercent);
    card.classList.add("bitten");
    card.style.webkitMaskImage = mask;
    card.style.maskImage = mask;
    crumbs(layer, edgeX, biteY, side);
    card.animate([
      { transform: "translate(0, 0) rotate(0deg)" },
      { transform: `translate(${-lunge * 0.4}px, 0) rotate(${fromRight ? 1.5 : -1.5}deg)` },
      { transform: `translate(${lunge * 0.2}px, 0) rotate(${fromRight ? -1 : 1}deg)` },
      { transform: "translate(0, 0) rotate(0deg)" },
    ], { duration: 380, easing: "ease-out" });
    dog.classList.remove("biting");

    // 4. Tug the ticket out of the card.
    const ticket = make("div", "dog-ticket", layer);
    make("span", "dog-ticket-label", ticket, "Partial shift");
    make("strong", "dog-ticket-range", ticket, range);
    make("span", "dog-ticket-name", ticket, `Covered by ${name}`);
    const ticketW = 150;
    const ticketH = 66;
    Object.assign(ticket.style, {
      left: `${edgeX - ticketW / 2}px`,
      top: `${biteY - ticketH / 2}px`,
      width: `${ticketW}px`,
    });
    dog.classList.add("holding");
    const backUp = fromRight ? 46 : -46;
    const tugX = mouthX + backUp - edgeX;
    dog.animate([
      { transform: `translate(${lunge * 0.6}px, 1px)` },
      { transform: `translate(${backUp * 0.35}px, -2px) rotate(${fromRight ? 4 : -4}deg)`, offset: 0.4 },
      { transform: `translate(${backUp * 0.3}px, 0) rotate(0deg)`, offset: 0.55 },
      { transform: `translate(${backUp}px, 0)` },
    ], { duration: 650, easing: "ease-in-out", fill: "forwards" });
    await ticket.animate([
      { transform: "translate(0, 0) scale(.15) rotate(0deg)", opacity: 0 },
      { transform: `translate(${tugX * 0.2}px, 0) scale(.3) rotate(${fromRight ? -6 : 6}deg)`, opacity: 1, offset: 0.4 },
      { transform: `translate(${tugX * 0.25}px, 0) scale(.32) rotate(0deg)`, offset: 0.55 },
      { transform: `translate(${tugX}px, 0) scale(.42) rotate(${fromRight ? 8 : -8}deg)`, opacity: 1 },
    ], { duration: 650, easing: "ease-in-out", fill: "forwards" }).finished;

    // 5. Proudly show it off.
    dog.classList.add("proud");
    const showX = Math.min(
      Math.max(dogX + backUp + dogW / 2, ticketW / 2 + 12),
      viewportWidth - ticketW / 2 - 12,
    );
    const showY = Math.max(ticketH / 2 + 12, dogY - ticketH / 2 - 18);
    const fromLeft = edgeX + tugX;
    await ticket.animate([
      { transform: `translate(${tugX}px, 0) scale(.42) rotate(${fromRight ? 8 : -8}deg)` },
      {
        transform: `translate(${showX - fromLeft + tugX}px, ${showY - biteY - 10}px) scale(1.12) rotate(${fromRight ? -3 : 3}deg)`,
        offset: 0.7,
      },
      { transform: `translate(${showX - fromLeft + tugX}px, ${showY - biteY}px) scale(1) rotate(0deg)` },
    ], { duration: 480, easing: "cubic-bezier(.3, 1.4, .5, 1)", fill: "forwards" })
      .finished;
    ticket.classList.add("shown");
    sparkles(layer, showX, showY);
    updateCardTime(card, remaining);
    await wait(1200);
    ticket.classList.remove("shown");

    // 6. Pop it back in the mouth and walk off.
    const exitMouthX = dogX + backUp + mouthOffsetX;
    await ticket.animate([
      { transform: `translate(${showX - fromLeft + tugX}px, ${showY - biteY}px) scale(1)` },
      { transform: `translate(${exitMouthX - edgeX}px, 0) scale(.38) rotate(${fromRight ? 10 : -10}deg)` },
    ], { duration: 280, easing: "ease-in", fill: "forwards" }).finished;
    dog.classList.remove("proud");

    flip.classList.toggle("facing-left");
    dog.classList.add("walking", "happy");
    const exitX = fromRight ? viewportWidth - dogX + 60 : -dogX - dogW - 60;
    const travel = exitX - backUp;
    const exitOptions = {
      duration: 1000,
      easing: "cubic-bezier(.4, 0, .7, 1)",
      fill: "forwards",
    };
    // The ticket's mouth position moves to the other side when the dog turns.
    const turnedMouthX = dogX + backUp + (fromRight ? dogW * MOUTH_X : dogW * (1 - MOUTH_X));
    ticket.animate([
      { transform: `translate(${turnedMouthX - edgeX}px, 0) scale(.38) rotate(${fromRight ? -10 : 10}deg)` },
      { transform: `translate(${turnedMouthX - edgeX + travel}px, -30px) scale(.38) rotate(${fromRight ? -4 : 4}deg)` },
    ], exitOptions);
    await dog.animate([
      { transform: `translate(${backUp}px, 0)` },
      { transform: `translate(${backUp + travel}px, -30px)` },
    ], exitOptions).finished;
    layer.remove();
  }

  let queue = Promise.resolve();
  window.spaceDogBite = (card, ticket) => {
    const run = queue.then(() => bite(card, ticket)).catch(() => {
      document.querySelectorAll(".dog-layer").forEach((node) => node.remove());
    });
    queue = run;
    return run;
  };
})();
