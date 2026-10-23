const FORBIDDEN = [/</, />/, /url\s*\(/i, /expression\s*\(/i, /@import/i, /javascript:/i, /behaviou?r/i, /-moz-binding/i, /\\/];

export function sanitiseThemeCss(css: string): string {
  if (!css) return '';
  if (FORBIDDEN.some((re) => re.test(css))) return '';
  return css;
}
