/**
 * Class name utility for conditionally merging Tailwind classes
 */
export function cn(...classes) {
    return classes.filter(Boolean).join(' ');
}
//# sourceMappingURL=cn.js.map