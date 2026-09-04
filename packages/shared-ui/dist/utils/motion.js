/**
 * Shared Framer Motion variants — import these everywhere
 * for consistent, professional animation across all pages.
 *
 * Rule: fast + subtle + purposeful.
 * - fade durations: 0.4–0.55s
 * - stagger delay: 0.07–0.10s per child
 * - easing: [0.25, 0.1, 0.25, 1] (standard ease)
 */
export const ease = [0.25, 0.1, 0.25, 1];
// ── Fade up — default for most sections ──────────────────────────
export const fadeUp = {
    hidden: { opacity: 0, y: 18 },
    show: {
        opacity: 1,
        y: 0,
        transition: { duration: 0.48, ease },
    },
};
// ── Fade in — pure opacity, no Y shift ───────────────────────────
export const fadeIn = {
    hidden: { opacity: 0 },
    show: {
        opacity: 1,
        transition: { duration: 0.45, ease },
    },
};
// ── Slide in from left ───────────────────────────────────────────
export const slideLeft = {
    hidden: { opacity: 0, x: -24 },
    show: {
        opacity: 1,
        x: 0,
        transition: { duration: 0.5, ease },
    },
};
// ── Slide in from right ──────────────────────────────────────────
export const slideRight = {
    hidden: { opacity: 0, x: 24 },
    show: {
        opacity: 1,
        x: 0,
        transition: { duration: 0.5, ease },
    },
};
// ── Scale in — for images and hero visuals ───────────────────────
export const scaleIn = {
    hidden: { opacity: 0, scale: 0.96 },
    show: {
        opacity: 1,
        scale: 1,
        transition: { duration: 0.5, ease },
    },
};
// ── Container: staggered children ───────────────────────────────
export const staggerContainer = {
    hidden: {},
    show: {
        transition: {
            staggerChildren: 0.08,
            delayChildren: 0.05,
        },
    },
};
// ── Fast stagger (cards in a tight grid) ────────────────────────
export const fastStagger = {
    hidden: {},
    show: {
        transition: {
            staggerChildren: 0.06,
            delayChildren: 0,
        },
    },
};
// ── Item for stagger (fade up) ───────────────────────────────────
export const staggerItem = {
    hidden: { opacity: 0, y: 14 },
    show: {
        opacity: 1,
        y: 0,
        transition: { duration: 0.42, ease },
    },
};
// ── Viewport options: re-use across all whileInView calls ────────
export const VIEW_ONCE = {
    once: true,
    margin: '-60px 0px',
};
//# sourceMappingURL=motion.js.map