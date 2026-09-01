/**
 * Class name utility for conditionally merging Tailwind classes
 */

export function cn(...classes: (string | undefined | null | false)[]): string {
  return classes.filter(Boolean).join(' ');
}
