import type { TrackingEvent } from '@uniex/api-client';
import { MapPin } from 'lucide-react';
import { formatDateTime, statusLabel, statusTone } from '@/lib/format';

const DOT_TONE: Record<string, string> = {
  ok: 'bg-ok',
  info: 'bg-info',
  warn: 'bg-warn',
  danger: 'bg-danger',
  neutral: 'bg-muted-foreground',
};

/**
 * Shipment history. The most recent event is first and is the only one with a
 * filled marker, so the current position in the journey is readable at a
 * glance without relying on colour alone.
 */
export function Timeline({ events }: { events: TrackingEvent[] }) {
  if (events.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No tracking updates have been recorded for this shipment yet.
      </p>
    );
  }

  return (
    <ol className="space-y-1">
      {events.map((event, i) => {
        const current = i === 0;
        return (
          <li key={event.id ?? i} className="flex gap-4">
            <div className="flex flex-col items-center pt-1.5">
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  current ? DOT_TONE[statusTone(event.status)] : 'bg-muted-foreground/40'
                }`}
                aria-hidden="true"
              />
              {i < events.length - 1 ? (
                <span className="mt-1 w-px flex-1 bg-muted-foreground/25" aria-hidden="true" />
              ) : null}
            </div>

            <div className="min-w-0 pb-5">
              <p
                className={`text-sm ${
                  current ? 'font-medium text-foreground' : 'text-muted-foreground'
                }`}
              >
                {statusLabel(event.status)}
              </p>
              {event.location ? (
                <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                  <MapPin className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  {event.location}
                </p>
              ) : null}
              {event.description ? (
                <p className="mt-0.5 text-xs text-muted-foreground">{event.description}</p>
              ) : null}
              <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                {formatDateTime(event.timestamp)}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
