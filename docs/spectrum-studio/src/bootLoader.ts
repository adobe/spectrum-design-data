// Copyright 2026 Adobe. All rights reserved.

/** The full-screen loader written into index.html, so it paints before any app code arrives. */
export const BOOT_LOADER_ID = "studio-boot";

/** The loader fades out first; then the app shell moves into place. */
export const BOOT_FADE_DURATION = 320;
export const BOOT_ENTER_DURATION = 480;
const BOOT_ENTER_OFFSET = 16;
const BOOT_ENTER_FROM = {
  nav: `translateX(-${BOOT_ENTER_OFFSET}px)`,
  header: `translateY(-${BOOT_ENTER_OFFSET}px)`,
  main: `translateY(${BOOT_ENTER_OFFSET}px)`,
} as const;

declare global {
  interface Window {
    /** Set by the inline boot network script in index.html. */
    __studioBootStop?: () => void;
  }
}

let dismissing = false;

/**
 * Once the loader has faded out, the shell's side navigation, header and main area each fade in
 * from a small offset (left, above and below). They stay hidden until then, and the transforms
 * drop away when done.
 */
function enterShell(reducedMotion: boolean) {
  document
    .querySelectorAll<HTMLElement>("[data-boot-enter]")
    .forEach((element) => {
      if (typeof element.animate !== "function") return;
      const from =
        BOOT_ENTER_FROM[
          element.dataset.bootEnter as keyof typeof BOOT_ENTER_FROM
        ] ?? "none";
      element.animate(
        reducedMotion
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [
              { opacity: 0, transform: from },
              { opacity: 1, transform: "none" },
            ],
        {
          duration: reducedMotion ? 1 : BOOT_ENTER_DURATION,
          delay: reducedMotion ? 0 : BOOT_FADE_DURATION,
          easing: "cubic-bezier(.2,.7,.3,1)",
          fill: "backwards",
        },
      );
    });
}

/**
 * Fades the boot loader out once the first page has painted, moves the app shell in underneath,
 * then removes the loader. Safe to call more than once, and does nothing where there is no boot
 * loader (tests and Storybook).
 */
export function dismissBootLoader() {
  const root = document.getElementById(BOOT_LOADER_ID);
  if (!root || dismissing) return;
  dismissing = true;
  const remove = () => {
    if (!root.isConnected) return;
    window.__studioBootStop?.();
    delete window.__studioBootStop;
    root.remove();
    // index.html paints the page dark behind the loader when dark mode was saved; the app owns it now.
    delete document.documentElement.dataset.bootScheme;
  };
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const reducedMotion =
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ??
        false;
      enterShell(reducedMotion);
      root.dataset.done = "";
      root.addEventListener("transitionend", remove, { once: true });
      // Reduced motion turns the fade off, so no transition ends.
      setTimeout(remove, BOOT_FADE_DURATION + 200);
    }),
  );
}
