// iAutomatia Academy – landing page interactions (no frameworks).
// Compiled to public/js/client/main.js and loaded as an ES module.

import { initBatches } from "./batches.js";
import { initRegisterForm } from "./register.js";

const PHOTO_EXTS = ["jpg", "jpeg", "png", "webp"] as const;

function $<T extends Element>(selector: string, root: ParentNode = document): T | null {
  return root.querySelector<T>(selector);
}

function $$<T extends Element>(selector: string, root: ParentNode = document): T[] {
  return Array.from(root.querySelectorAll<T>(selector));
}

// ---------- Mobile navigation ----------
// Below 900px the menu is a full-screen sheet under the header; the page behind it doesn't scroll while it's open.
const MOBILE_NAV = "(max-width: 900px)";

function initNav(): void {
  const toggle = $<HTMLButtonElement>(".nav-toggle");
  const nav = document.getElementById("site-nav");
  if (!toggle || !nav) return;

  const setOpen = (open: boolean): void => {
    nav.classList.toggle("open", open);
    document.documentElement.classList.toggle("nav-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  };

  toggle.addEventListener("click", () => setOpen(!nav.classList.contains("open")));
  $$<HTMLAnchorElement>("a", nav).forEach((link) => link.addEventListener("click", () => setOpen(false)));
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !nav.classList.contains("open")) return;
    setOpen(false);
    toggle.focus();
  });
  // Rotating a tablet or widening the window past the breakpoint closes the sheet.
  window.matchMedia?.(MOBILE_NAV).addEventListener?.("change", (e) => {
    if (!e.matches) setOpen(false);
  });
  // The current page's menu item is marked aria-current="page" at build time (scripts/build-pages.mjs).
}

// ---------- Scroll reveal ----------
// Content below the fold eases up into place as it scrolls into view. Nothing is hidden without JavaScript,
// with reduced motion, or when it's already on screen at load (so there's no flash).
const REVEAL_SELECTOR = [
  ".section-head",
  ".audience-card",
  ".cta-strip",
  ".batch-list-wrap",
  ".value-card",
  ".explore-card",
  ".program-card",
  ".program-more",
  ".career-items > li",
  ".proof-placeholders",
  ".phase-card",
  ".syllabus",
  ".tech-card",
  ".gallery > *",
  ".faq",
  ".enquiry-form",
  ".section-end-cta",
].join(", ");

function initReveal(): void {
  if (!("IntersectionObserver" in window)) return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        entry.target.classList.add("is-revealed");
      }
    },
    { rootMargin: "0px 0px -6% 0px" },
  );

  const fold = window.innerHeight;
  $$<HTMLElement>(REVEAL_SELECTOR).forEach((el) => {
    if (el.closest(".hero") || el.getBoundingClientRect().top < fold) return;
    // Tiles in the same row follow one another.
    const index = el.parentElement ? Array.prototype.indexOf.call(el.parentElement.children, el) : 0;
    el.style.setProperty("--reveal-delay", `${Math.min(Math.max(index, 0), 4) * 80}ms`);
    el.classList.add("reveal");
    // Once in place, drop the classes so the element's own transitions (e.g. hover) apply again.
    // Only the reveal-in counts: ignore the element's own transitions and any from its children.
    const done = (e: TransitionEvent): void => {
      if (e.target !== el || e.propertyName !== "opacity" || !el.classList.contains("is-revealed")) return;
      el.removeEventListener("transitionend", done);
      el.classList.remove("reveal", "is-revealed");
      el.style.removeProperty("--reveal-delay");
    };
    el.addEventListener("transitionend", done);
    observer.observe(el);
  });
}

// ---------- Old single-page links ----------
// The site used to be one page with #sections; send old links and bookmarks (e.g. /#programs) to the page that now holds that section.
const MOVED_SECTIONS: Record<string, string> = {
  programs: "/programs",
  careers: "/programs#careers",
  curriculum: "/syllabus",
  lab: "/lab",
  projects: "/lab#projects",
  faq: "/faq",
  enquire: "/contact",
};

function redirectOldLinks(): boolean {
  if (location.pathname !== "/" && location.pathname !== "/index.html") return false;
  const target = MOVED_SECTIONS[location.hash.slice(1)];
  if (!target) return false;
  location.replace(target);
  return true;
}

// ---------- Photos ----------
// assets/photos/manifest.json (written by `npm run build`) lists the photo files,
// so the page only requests photos that exist.
interface MediaManifest {
  files: string[];
  media: string[];
}

let manifest: Promise<MediaManifest> | null = null;

function loadManifest(): Promise<MediaManifest> {
  manifest ??= fetch("/assets/photos/manifest.json", { cache: "no-cache" })
    .then((res): Promise<Partial<MediaManifest>> | Partial<MediaManifest> => (res.ok ? (res.json() as Promise<Partial<MediaManifest>>) : {}))
    .then((body) => ({ files: body.files ?? [], media: body.media ?? [] }))
    .catch(() => ({ files: [], media: [] }));
  return manifest;
}

async function listPhotos(): Promise<string[]> {
  return (await loadManifest()).files;
}

/** Resolves with the URL of assets/photos/<name>.<ext> for the first extension that exists, or null. */
async function findPhoto(name: string): Promise<string | null> {
  const files = await listPhotos();
  for (const ext of PHOTO_EXTS) {
    const file = `${name}.${ext}`;
    if (files.includes(file)) return `/assets/photos/${file}`;
  }
  return null;
}

// Each placeholder with data-photo="name" is replaced by assets/photos/name.* when that file exists.
function initPhotoSlots(): void {
  $$<HTMLElement>(".ph[data-photo]").forEach(async (box) => {
    const src = await findPhoto(box.dataset.photo ?? "");
    if (!src) return;
    const img = new Image();
    img.src = src;
    img.alt = box.dataset.alt ?? "";
    img.className = "ph-img";
    img.loading = "lazy";
    box.replaceChildren(img);
    box.classList.add("has-photo");
    box.classList.remove("ph-cutout");
    box.classList.toggle("fit-contain", box.dataset.fit === "contain");
  });
}

// Section background video: the <template> inside the section's background layer, used when its
// file is in assets/. Small screens play the lighter portrait cut (`mobileVideo`) when it exists.
// Reduced motion and data saver get the poster still instead, so they never download a video.
// `lazy` waits until the section is near the viewport. Returns true if a background was set up.
interface BgVideo {
  section: string;
  layer: string;
  video: string;
  mobileVideo: string;
  poster: string;
  lazy?: boolean;
}

// Some browsers refuse autoplay at first (e.g. iOS before any interaction): start on the first tap or scroll.
function playWhenAllowed(video: HTMLVideoElement): void {
  const retry = (): void => {
    void video.play().then(stop, () => undefined);
  };
  const events = ["touchstart", "scroll", "click"] as const;
  const stop = (): void => events.forEach((type) => window.removeEventListener(type, retry));
  video.play().catch(() => events.forEach((type) => window.addEventListener(type, retry, { passive: true })));
}

async function initBgVideo({ section, layer, video: file, mobileVideo, poster, lazy = false }: BgVideo): Promise<boolean> {
  const host = $<HTMLElement>(section);
  const bg = host ? $<HTMLElement>(layer, host) : null;
  const template = bg ? $<HTMLTemplateElement>("template", bg) : null;
  if (!host || !bg || !template) return false;
  const { media } = await loadManifest();
  if (!media.includes(file)) return false;

  const video = template.content.firstElementChild?.cloneNode(true);
  if (!(video instanceof HTMLVideoElement)) return false;
  // A cloned <video> does not pick up the muted state from its attribute, and mobile browsers only autoplay muted, inline video.
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  const source = $<HTMLSourceElement>("source", video);
  if (source && media.includes(mobileVideo) && window.matchMedia?.("(max-width: 640px)").matches) {
    source.src = source.src.replace(file, mobileVideo);
  }

  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const useStill = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || connection?.saveData === true;

  let el: HTMLElement = video;
  if (useStill) {
    if (!media.includes(poster)) return false;
    const img = new Image();
    img.src = video.poster;
    img.alt = "";
    img.className = video.className;
    el = img;
  }
  const show = (): void => {
    bg.appendChild(el);
    if (el instanceof HTMLVideoElement) playWhenAllowed(el); // until it plays, the poster stays visible
  };

  host.classList.add("has-video");
  if (lazy && "IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        show();
      },
      { rootMargin: "300px 0px" },
    );
    observer.observe(host);
  } else {
    show();
  }
  return true;
}

// Hero background slideshow: assets/photos/hero-bg-1, hero-bg-2, ... until the first missing number.
async function initHeroSlideshow(): Promise<void> {
  const hero = $<HTMLElement>(".hero");
  const heroBg = hero ? $<HTMLElement>(".hero-bg", hero) : null;
  if (!hero || !heroBg) return;

  const MAX_SLIDES = 8;
  const found: string[] = [];
  for (let n = 1; n <= MAX_SLIDES; n++) {
    const src = await findPhoto(`hero-bg-${n}`);
    if (!src) break;
    found.push(src);
  }
  if (found.length === 0) return;

  const slides = found.map((src, i) => {
    const slide = document.createElement("div");
    slide.className = "hero-slide" + (i === 0 ? " active" : "");
    slide.style.backgroundImage = `url("${src}")`;
    heroBg.appendChild(slide);
    return slide;
  });
  hero.classList.add("has-bg");

  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (slides.length < 2 || reduceMotion) return;
  let current = 0;
  window.setInterval(() => {
    slides[current].classList.remove("active");
    current = (current + 1) % slides.length;
    slides[current].classList.add("active");
  }, 5000);
}

// ---------- Footer year ----------
function initYear(): void {
  const year = document.getElementById("year");
  if (year) year.textContent = String(new Date().getFullYear());
}

// Each page only has some of these sections; the init functions skip what isn't there.
if (!redirectOldLinks()) {
  initNav();
  initReveal();
  initPhotoSlots();
  void initBgVideo({ section: ".hero", layer: ".hero-bg", video: "hero-bg-video.mp4", mobileVideo: "hero-bg-video-mobile.mp4", poster: "hero-bg-poster.jpg" })
    .then((shown) => (shown ? undefined : initHeroSlideshow()));
  void initBgVideo({ section: "#lab", layer: ".section-bg", video: "lab-bg-video.mp4", mobileVideo: "lab-bg-video-mobile.mp4", poster: "lab-bg-poster.jpg", lazy: true });
  void initBatches();
  initRegisterForm();
  initYear();
}
