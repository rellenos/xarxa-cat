// Scheduled service per line: departures on a representative weekday, Saturday and Sunday (from GTFS calendars).

// Catalan public holidays that are the same date every year (MMDD); Easter is computed
const FIXED_HOLIDAYS = new Set(['0101', '0106', '0501', '0624', '0815', '0911', '1012', '1101', '1206', '1208', '1225', '1226']);

function easter(y) { // anonymous Gregorian algorithm
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(y, month - 1, day));
}

const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');
export const addDays = (s, n) => ymd(new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8) + n)));

function isHoliday(d) {
  if (FIXED_HOLIDAYS.has(ymd(d).slice(4))) return true;
  const e = easter(d.getUTCFullYear()).getTime();
  const t = d.getTime();
  return t === e - 2 * 864e5 || t === e + 864e5; // Good Friday, Easter Monday
}

/**
 * Candidate dates around `today` (YYYYMMDD), skipping holidays: 12 Tuesdays–Thursdays (weekday), 6 Saturdays,
 * 6 Sundays, starting two weeks back. Each line uses the candidate with the most service, so works or gaps in a feed on one day don't
 * leave it empty.
 */
export function pickDays(today) {
  // from two weeks back: feeds published for a few weeks ahead (Rodalies: ~30 days) still cover these dates
  const start = new Date(Date.UTC(+today.slice(0, 4), +today.slice(4, 6) - 1, +today.slice(6, 8) - 15));
  const take = (weekdays, n) => {
    const out = [];
    const x = new Date(start);
    while (out.length < n) {
      x.setUTCDate(x.getUTCDate() + 1);
      if (weekdays.includes(x.getUTCDay()) && !isHoliday(x)) out.push(ymd(x));
    }
    return out;
  };
  return { f: take([2, 3, 4], 12), s: take([6], 6), d: take([0], 6) };
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** calendar.txt + calendar_dates.txt -> active(service, YYYYMMDD) */
export function makeCalendar() {
  const cal = new Map(), exc = new Map();
  return {
    addCalendar(c) { cal.set(c.service_id, c); },
    addDate(c) { (exc.get(c.service_id) || exc.set(c.service_id, new Map()).get(c.service_id)).set(c.date, c.exception_type); },
    active(sid, date) {
      const e = exc.get(sid)?.get(date);
      if (e === '1') return true;
      if (e === '2') return false;
      const c = cal.get(sid);
      if (!c || date < c.start_date || date > c.end_date) return false;
      const wd = new Date(Date.UTC(+date.slice(0, 4), +date.slice(4, 6) - 1, +date.slice(6, 8))).getUTCDay();
      return c[WEEKDAYS[wd]] === '1';
    },
  };
}

export const toMin = (t) => {
  const [h, m] = t.split(':');
  return +h * 60 + +m;
};

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

// Median gap (minutes) between consecutive departures inside [from, to)
function headway(deps, from, to) {
  const inWin = deps.filter((t) => t >= from && t < to);
  if (inWin.length < 2) return null;
  const gaps = [];
  for (let i = 1; i < inWin.length; i++) if (inWin[i] > inWin[i - 1]) gaps.push(inWin[i] - inWin[i - 1]);
  return median(gaps);
}

/**
 * byDir: Map(direction -> departure minutes from the first stop). Returns
 * { n: trips (all directions), m: trips in the busiest direction, a: first, z: last (minutes),
 *   p: peak headway 7:00–9:30, o: headway 9:30–20:00, h: departures per hour in the busiest direction }
 */
export function summarize(byDir, date) {
  const dirs = [...byDir.values()].map((d) => d.sort((a, b) => a - b));
  if (!dirs.length) return null;
  const all = dirs.flat();
  const main = dirs.reduce((a, b) => (b.length > a.length ? b : a));
  const h = new Array(24).fill(0);
  for (const t of main) h[Math.floor(t / 60) % 24]++;
  return {
    dt: date,
    n: all.length,
    m: main.length,
    a: Math.min(...all),
    z: Math.max(...all),
    p: headway(main, 7 * 60, 9 * 60 + 30),
    o: headway(main, 9 * 60 + 30, 20 * 60),
    h,
  };
}
