/**
 * Shared Framer Motion variants — import these everywhere
 * for consistent, professional animation across all pages.
 *
 * Rule: fast + subtle + purposeful.
 * - fade durations: 0.4–0.55s
 * - stagger delay: 0.07–0.10s per child
 * - easing: [0.25, 0.1, 0.25, 1] (standard ease)
 */
export declare const ease: readonly [0.25, 0.1, 0.25, 1];
export declare const fadeUp: {
    hidden: {
        opacity: number;
        y: number;
    };
    show: {
        opacity: number;
        y: number;
        transition: {
            duration: number;
            ease: readonly [0.25, 0.1, 0.25, 1];
        };
    };
};
export declare const fadeIn: {
    hidden: {
        opacity: number;
    };
    show: {
        opacity: number;
        transition: {
            duration: number;
            ease: readonly [0.25, 0.1, 0.25, 1];
        };
    };
};
export declare const slideLeft: {
    hidden: {
        opacity: number;
        x: number;
    };
    show: {
        opacity: number;
        x: number;
        transition: {
            duration: number;
            ease: readonly [0.25, 0.1, 0.25, 1];
        };
    };
};
export declare const slideRight: {
    hidden: {
        opacity: number;
        x: number;
    };
    show: {
        opacity: number;
        x: number;
        transition: {
            duration: number;
            ease: readonly [0.25, 0.1, 0.25, 1];
        };
    };
};
export declare const scaleIn: {
    hidden: {
        opacity: number;
        scale: number;
    };
    show: {
        opacity: number;
        scale: number;
        transition: {
            duration: number;
            ease: readonly [0.25, 0.1, 0.25, 1];
        };
    };
};
export declare const staggerContainer: {
    hidden: {};
    show: {
        transition: {
            staggerChildren: number;
            delayChildren: number;
        };
    };
};
export declare const fastStagger: {
    hidden: {};
    show: {
        transition: {
            staggerChildren: number;
            delayChildren: number;
        };
    };
};
export declare const staggerItem: {
    hidden: {
        opacity: number;
        y: number;
    };
    show: {
        opacity: number;
        y: number;
        transition: {
            duration: number;
            ease: readonly [0.25, 0.1, 0.25, 1];
        };
    };
};
export declare const VIEW_ONCE: {
    readonly once: true;
    readonly margin: "-60px 0px";
};
export declare const fieldError: {
    hidden: {
        opacity: number;
        y: number;
        height: number;
    };
    show: {
        opacity: number;
        y: number;
        height: string;
        transition: {
            duration: number;
            ease: readonly [0.25, 0.1, 0.25, 1];
        };
    };
};
export declare const shake: {
    hidden: {
        x: number;
    };
    show: {
        x: number[];
        transition: {
            duration: number;
            ease: readonly [0.25, 0.1, 0.25, 1];
        };
    };
};
export declare const popIn: {
    hidden: {
        opacity: number;
        scale: number;
    };
    show: {
        opacity: number;
        scale: number;
        transition: {
            duration: number;
            ease: readonly [0.25, 0.1, 0.25, 1];
        };
    };
};
export declare const blurUp: {
    hidden: {
        opacity: number;
        y: number;
        filter: string;
    };
    show: {
        opacity: number;
        y: number;
        filter: string;
        transition: {
            duration: number;
            ease: readonly [0.25, 0.1, 0.25, 1];
        };
    };
};
export declare const drawLine: {
    hidden: {
        scaleX: number;
        opacity: number;
    };
    show: {
        scaleX: number;
        opacity: number;
        transition: {
            duration: number;
            ease: readonly [0.25, 0.1, 0.25, 1];
        };
    };
};
export declare const float: {
    show: {
        y: number[];
        transition: {
            duration: number;
            repeat: number;
            ease: string;
        };
    };
};
export declare const cardHover: {
    rest: {
        y: number;
        transition: {
            duration: number;
            ease: readonly [0.25, 0.1, 0.25, 1];
        };
    };
    hover: {
        y: number;
        transition: {
            duration: number;
            ease: readonly [0.25, 0.1, 0.25, 1];
        };
    };
};
/**
 * Respect the OS "reduce motion" setting.
 *
 * Framer's `useReducedMotion` disables transforms per-component, but these
 * variants are plain objects shared across pages, so the cheapest correct fix
 * is to let callers swap in a no-op container. Anything decorative (float,
 * shake, blurUp) should be wrapped in this at the call site.
 */
export declare const noMotion: {
    hidden: {
        opacity: number;
    };
    show: {
        opacity: number;
        transition: {
            duration: number;
        };
    };
};
//# sourceMappingURL=motion.d.ts.map