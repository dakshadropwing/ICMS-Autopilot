/**
 * Vendor "logo" for a courier result card.
 *
 * We don't hold a license to display DHL/FedEx/UPS/Aramex's actual
 * trademarked logotypes, and fetching them from the web to embed on a
 * commercial site would misrepresent an affiliation/endorsement we don't
 * have. Instead this renders a colored monogram badge in each carrier's real
 * brand color — the same pattern rate-comparison sites use before a formal
 * logo licensing agreement is in place.
 */
const COURIER_BRANDS: Record<string, { bg: string; fg: string; mark: string }> = {
  DHL:      { bg: '#D40511', fg: '#FFCC00', mark: 'DHL' },
  FedEx:    { bg: '#4D148C', fg: '#FFFFFF', mark: 'Fx' },
  UPS:      { bg: '#351C15', fg: '#FFB500', mark: 'UPS' },
  Aramex:   { bg: '#EA8A0B', fg: '#FFFFFF', mark: 'ARX' },
  Atlantic: { bg: '#0055A5', fg: '#FFFFFF', mark: 'ATL' },
};

const FALLBACK = { bg: '#6B7280', fg: '#FFFFFF' };

export default function CourierLogo({ name, size = 36 }: { name: string; size?: number }) {
  const brand = COURIER_BRANDS[name];
  const initials = brand?.mark ?? name.slice(0, 3).toUpperCase();
  const bg = brand?.bg ?? FALLBACK.bg;
  const fg = brand?.fg ?? FALLBACK.fg;

  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-lg font-semibold tracking-tight shadow-sm"
      style={{ width: size, height: size, backgroundColor: bg, color: fg, fontSize: size * 0.32 }}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}
