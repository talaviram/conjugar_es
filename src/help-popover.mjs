export function setupHelpPopover(popover, trigger) {
  if (typeof popover.hidePopover !== "function") {
    trigger.hidden = true;
    return () => {};
  }

  const dialog = trigger.closest("dialog");
  const viewport = window.visualViewport;

  function close() {
    if (popover.matches(":popover-open")) popover.hidePopover();
  }

  function position() {
    if (!popover.matches(":popover-open")) return;
    const { top, right, bottom } = trigger.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    const viewportLeft = viewport?.offsetLeft ?? 0;
    const viewportTop = viewport?.offsetTop ?? 0;
    const viewportWidth = viewport?.width ?? clientWidth;
    const viewportBottom = viewportTop + (viewport?.height ?? clientHeight);
    const dialogBounds = dialog?.getBoundingClientRect();
    const visibleTop = Math.max(viewportTop, dialogBounds?.top ?? viewportTop);
    const visibleBottom = Math.min(viewportBottom, dialogBounds?.bottom ?? viewportBottom);
    if (!trigger.getClientRects().length || bottom < visibleTop || top > visibleBottom) {
      close();
      return;
    }

    const inset = 12;
    const gap = 8;
    const spaceAbove = top - gap - viewportTop - inset;
    const spaceBelow = viewportBottom - bottom - gap - inset;
    popover.style.maxWidth = `${Math.max(0, viewportWidth - 2 * inset)}px`;
    const naturalHeight = popover.scrollHeight + popover.offsetHeight - popover.clientHeight;
    const opensAbove = spaceBelow < naturalHeight && spaceAbove > spaceBelow;
    popover.style.maxHeight = `${Math.max(0, opensAbove ? spaceAbove : spaceBelow)}px`;

    const { offsetWidth, offsetHeight } = popover;
    const left = Math.max(viewportLeft + inset, Math.min(right - offsetWidth, viewportLeft + viewportWidth - offsetWidth - inset));
    popover.style.left = `${left}px`;
    popover.style.top = `${opensAbove ? top - offsetHeight - gap : bottom + gap}px`;
    popover.toggleAttribute("data-positioned", true);
  }

  function positionOnOpen() {
    if (!popover.hasAttribute("data-positioned")) position();
  }

  popover.addEventListener("beforetoggle", (event) => {
    popover.removeAttribute("data-positioned");
    // Measure after the popover opens and before the browser paints the next frame.
    if (event.newState === "open") requestAnimationFrame(positionOnOpen);
  });
  popover.addEventListener("toggle", positionOnOpen);
  window.addEventListener("resize", position);
  window.addEventListener("scroll", position, { passive: true, capture: true });
  viewport?.addEventListener("resize", position);
  viewport?.addEventListener("scroll", position);
  return close;
}
