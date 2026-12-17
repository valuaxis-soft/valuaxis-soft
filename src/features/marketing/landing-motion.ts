/**
 * The public page's only client code (docs/DISENO.md, "Movimiento"). The page
 * is server-rendered in its final state; this wires the DOM after hydration:
 * the header's scrolled state and active link, the in-view triggers that the
 * CSS in `motion.css` animates. With reduced motion it only does the header.
 */
export function startLandingMotion(): () => void {
  const stops = [watchHeader(), watchActiveLink()];
  const stopAll = () => stops.forEach((stop) => stop());

  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return stopAll;

  const triggers = Array.from(document.querySelectorAll<HTMLElement>('[data-vx="in"]'));
  // Without scroll-driven animations the plain entrances need the observer too.
  if (!CSS.supports("animation-timeline: view()")) triggers.push(...document.querySelectorAll<HTMLElement>(".vx-reveal"));

  // What is already on screen keeps its final state instead of replaying.
  const pending = triggers.filter((element) => {
    if (element.getBoundingClientRect().top < innerHeight) {
      element.dataset.on = "";
      return false;
    }
    return true;
  });
  document.documentElement.classList.add("vx-motion");

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        (entry.target as HTMLElement).dataset.on = "";
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: "0px 0px -12% 0px" },
  );
  pending.forEach((element) => observer.observe(element));
  stops.push(() => observer.disconnect());

  return () => {
    stopAll();
    document.documentElement.classList.remove("vx-motion");
  };
}

/** Compacts the header with a shadow once the page leaves the top. */
function watchHeader(): () => void {
  const header = document.querySelector<HTMLElement>("[data-vx-header]");
  if (!header) return () => {};
  let frame = 0;
  const update = () => {
    frame = 0;
    header.toggleAttribute("data-scrolled", scrollY > 12);
  };
  const onScroll = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  update();
  addEventListener("scroll", onScroll, { passive: true });
  return () => {
    removeEventListener("scroll", onScroll);
    cancelAnimationFrame(frame);
  };
}

/** Marks the header link of the section crossing the middle of the screen. */
function watchActiveLink(): () => void {
  const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-vx-nav] a[href^="#"]'));
  if (!links.length || !("IntersectionObserver" in window)) return () => {};
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const href = `#${entry.target.id}`;
        for (const link of links) {
          if (link.getAttribute("href") === href) link.setAttribute("aria-current", "location");
          else link.removeAttribute("aria-current");
        }
      }
    },
    { rootMargin: "-45% 0px -54% 0px" },
  );
  document.querySelectorAll("main section").forEach((section) => observer.observe(section));
  return () => observer.disconnect();
}
