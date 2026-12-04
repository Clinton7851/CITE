(() => {
  "use strict";

  const root = document.documentElement;
  const stage = document.querySelector(".stage-viewport");
  const sheets = [...document.querySelectorAll(".sheet")];
  const count = document.querySelector("#viewer-count");
  const previous = document.querySelector("#previous-sheet");
  const next = document.querySelector("#next-sheet");
  const guides = document.querySelector("#guides-toggle");
  const print = document.querySelector("#print-button");
  let activeIndex = 0;

  function updatePosition() {
    if (!sheets.length) return;
    const isMobile = window.innerWidth <= 760;
    const arrowReserve = isMobile ? 74 : 112;
    const availableWidth = Math.max(1, stage.clientWidth - arrowReserve);
    const availableHeight = Math.max(1, stage.clientHeight - 24);
    const sheetWidth = sheets[0].offsetWidth;
    const sheetHeight = sheets[0].offsetHeight;
    const scale = Math.min(1, availableWidth / sheetWidth, availableHeight / sheetHeight);
    const frameWidth = sheetWidth * scale;
    const frameHeight = sheetHeight * scale;
    const gap = 24;

    root.style.setProperty("--sheet-scale", String(scale));
    root.style.setProperty("--frame-width", `${frameWidth}px`);
    root.style.setProperty("--frame-height", `${frameHeight}px`);
    root.style.setProperty("--track-offset", `${-frameWidth / 2 - activeIndex * (frameWidth + gap)}px`);
  }

  function showSheet(index) {
    activeIndex = Math.max(0, Math.min(index, sheets.length - 1));
    sheets.forEach((sheet, sheetIndex) => {
      sheet.setAttribute("aria-hidden", String(sheetIndex !== activeIndex));
      if ("inert" in sheet) sheet.inert = sheetIndex !== activeIndex;
    });
    const current = String(activeIndex + 1).padStart(2, "0");
    const total = String(sheets.length).padStart(2, "0");
    count.textContent = `${current} / ${total}`;
    previous.disabled = activeIndex === 0;
    next.disabled = activeIndex === sheets.length - 1;
    updatePosition();
  }

  previous.addEventListener("click", () => showSheet(activeIndex - 1));
  next.addEventListener("click", () => showSheet(activeIndex + 1));
  window.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowLeft" && activeIndex > 0) { event.preventDefault(); showSheet(activeIndex - 1); }
    if (event.key === "ArrowRight" && activeIndex < sheets.length - 1) { event.preventDefault(); showSheet(activeIndex + 1); }
  });

  guides.addEventListener("click", () => {
    const enabled = guides.getAttribute("aria-pressed") !== "true";
    guides.setAttribute("aria-pressed", String(enabled));
    root.dataset.guides = enabled ? "on" : "off";
  });
  print.addEventListener("click", () => window.print());

  if ("ResizeObserver" in window) {
    const resizeObserver = new ResizeObserver(updatePosition);
    resizeObserver.observe(stage);
  }
  window.addEventListener("resize", updatePosition);
  document.fonts.ready.then(updatePosition);
  showSheet(0);
})();
