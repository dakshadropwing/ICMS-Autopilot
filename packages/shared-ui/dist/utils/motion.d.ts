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
//# sourceMappingURL=motion.d.ts.map