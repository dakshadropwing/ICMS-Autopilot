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
// ── Field-level validation message ───────────────────────────────────────
// Deliberately quick (0.18s): an error under an input must read as immediate
// feedback on what was just typed, not as a section animating in.
export const fieldError = {
    hidden: { opacity: 0, y: -4, height: 0 },
    show: {
        opacity: 1,
        y: 0,
        height: 'auto',
        transition: { duration: 0.18, ease },
    },
};
// ── Attention shake — for a rejected submit ──────────────────────────────
export const shake = {
    hidden: { x: 0 },
    show: {
        x: [0, -6, 6, -4, 4, 0],
        transition: { duration: 0.4, ease },
    },
};
// ── Pop in — badges, chips, counters ─────────────────────────────────────
export const popIn = {
    hidden: { opacity: 0, scale: 0.9 },
    show: {
        opacity: 1,
        scale: 1,
        transition: { duration: 0.34, ease },
    },
};
// ── Blur reveal — headline text ──────────────────────────────────────────
export const blurUp = {
    hidden: { opacity: 0, y: 20, filter: 'blur(6px)' },
    show: {
        opacity: 1,
        y: 0,
        filter: 'blur(0px)',
        transition: { duration: 0.6, ease },
    },
};
// ── Draw a line/underline from the left ──────────────────────────────────
export const drawLine = {
    hidden: { scaleX: 0, opacity: 0 },
    show: {
        scaleX: 1,
        opacity: 1,
        transition: { duration: 0.55, ease },
    },
};
// ── Slow ambient float — decorative hero elements ────────────────────────
export const float = {
    show: {
        y: [0, -10, 0],
        transition: { duration: 6, repeat: Infinity, ease: 'easeInOut' },
    },
};
// ── Card lift on hover — pair with whileHover ────────────────────────────
export const cardHover = {
    rest: { y: 0, transition: { duration: 0.25, ease } },
    hover: { y: -6, transition: { duration: 0.25, ease } },
};
/**
 * Respect the OS "reduce motion" setting.
 *
 * Framer's `useReducedMotion` disables transforms per-component, but these
 * variants are plain objects shared across pages, so the cheapest correct fix
 * is to let callers swap in a no-op container. Anything decorative (float,
 * shake, blurUp) should be wrapped in this at the call site.
 */
export const noMotion = {
    hidden: { opacity: 1 },
    show: { opacity: 1, transition: { duration: 0 } },
};
//# sourceMappingURL=motion.js.map