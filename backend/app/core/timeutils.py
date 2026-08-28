"""IST day boundaries over naive-UTC columns.

Every timestamp in this codebase is written with `datetime.utcnow()`, i.e.
naive UTC. The business runs in Chennai, so any user-facing notion of "today"
or "on this date" is an IST day. Comparing a UTC column against
`date.today()` silently misfiles everything between 00:00 and 05:30 IST into
the previous day -- which is exactly the window a day-end report is run in.

IST is a fixed UTC+05:30 with no daylight saving, so the offset is applied
directly rather than pulling in a tz database.
"""
import datetime

IST_OFFSET = datetime.timedelta(hours=5, minutes=30)


def ist_now() -> datetime.datetime:
    """Current wall-clock time in Chennai, as a naive datetime."""
    return datetime.datetime.utcnow() + IST_OFFSET


def ist_day_bounds(day: datetime.date) -> tuple:
    """Half-open [start, end) UTC bounds of the given IST calendar day.

    Returned as naive UTC so they can be compared directly against the
    `datetime.utcnow()` values stored in the database.
    """
    start_ist = datetime.datetime.combine(day, datetime.time.min)
    return start_ist - IST_OFFSET, start_ist + datetime.timedelta(days=1) - IST_OFFSET


def ist_today_start_utc() -> datetime.datetime:
    """Midnight of the current IST day, expressed as naive UTC."""
    return ist_day_bounds(ist_now().date())[0]
