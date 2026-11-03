'use client';

/**
 * AnimatedSection — wraps any section/div with a whileInView fade-up.
 * Use as a drop-in wrapper: <AnimatedSection className="py-16">…</AnimatedSection>
 */

import { motion, useReducedMotion } from 'framer-motion';
import { fadeUp, VIEW_ONCE } from '@/lib/motion';

interface Props {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  variant?: 'fadeUp' | 'fadeIn' | 'slideLeft' | 'slideRight';
}

const VARIANTS = {
  fadeUp: {
    hidden: { opacity: 0, y: 20 },
    show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.25, 0.1, 0.25, 1] } },
  },
  fadeIn: {
    hidden: { opacity: 0 },
    show: { opacity: 1, transition: { duration: 0.45, ease: [0.25, 0.1, 0.25, 1] } },
  },
  slideLeft: {
    hidden: { opacity: 0, x: -24 },
    show: { opacity: 1, x: 0, transition: { duration: 0.5, ease: [0.25, 0.1, 0.25, 1] } },
  },
  slideRight: {
    hidden: { opacity: 0, x: 24 },
    show: { opacity: 1, x: 0, transition: { duration: 0.5, ease: [0.25, 0.1, 0.25, 1] } },
  },
} as const;

export default function AnimatedSection({
  children,
  className = '',
  delay = 0,
  variant = 'fadeUp',
}: Props) {
  const v = VARIANTS[variant];
  const reduce = useReducedMotion();

  // Under reduced motion the content still appears, it just arrives without
  // the translate and without waiting on the viewport.
  if (reduce) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      className={className}
      variants={{
        hidden: v.hidden,
        show: {
          ...v.show,
          transition: {
            ...(v.show as { transition: Record<string, unknown> }).transition,
            delay,
          },
        },
      }}
      initial="hidden"
      whileInView="show"
      viewport={VIEW_ONCE}
    >
      {children}
    </motion.div>
  );
}

// Re-export fadeUp so callers can also use the raw variant
export { fadeUp };
