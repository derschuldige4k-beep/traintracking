import { getDb } from './db.ts';
import { nameCore } from './collect.ts';

/*
  „Lohnt sich mein Deutschlandticket?“
  Pro Monat: Summe der Einzelpreise aller Nahverkehrsfahrten gegen den Ticketpreis.
  Fernverkehr (ICE, IC, EC …) ist mit dem Deutschlandticket nicht nutzbar und zählt nicht mit.
  Preis je Fahrt, in dieser Reihenfolge:
    1. eigener Preis der Fahrt (aus dem Entschädigungs-Helfer, „Preis der einfachen Fahrt“)
    2. Streckenpreis (für eine Verbindung einmal eingetragen, gilt in beide Richtungen)
    3. grobe Schätzung nach Entfernung (Grundpreis + Preis pro km, mindestens Mindestpreis)
*/

export const LOCAL = ['regio', 'sbahn', 'ubahn', 'tram', 'bus', 'sonst'];

// Regulärer Preis pro Monat ab Monat (Cent). Quelle: Beschlüsse von Bund/Ländern bzw. Koordinierungsrat.
export const STANDARD_PRICES: { from: string; cents: number }[] = [
	{ from: '2023-05', cents: 4900 },
	{ from: '2025-01', cents: 5800 },
	{ from: '2026-01', cents: 6300 },
	{ from: '2027-01', cents: 6680 }
];

export type DtConfig = {
	mode: 'standard' | 'job' | 'eigen';
	ownCents: number; // nur bei „eigen“
	since: string; // JJJJ-MM, ab wann du das Ticket hast
	until: string | null; // JJJJ-MM, bis wann (einschließlich), leer = läuft noch
	minCents: number;
	baseCents: number;
	perKmCents: number; // Zehntel-Cent wären übertrieben: ganze Cent pro km
};

export const DEFAULT_CONFIG: DtConfig = { mode: 'standard', ownCents: 6300, since: '2023-05', until: null, minCents: 250, baseCents: 150, perKmCents: 20 };

export function getConfig(userId: number): DtConfig {
	const row = getDb().prepare("SELECT value FROM settings WHERE user_id = ? AND key = 'dticket'").get(userId) as { value: string } | undefined;
	if (!row) return { ...DEFAULT_CONFIG };
	try {
		return { ...DEFAULT_CONFIG, ...(JSON.parse(row.value) as Partial<DtConfig>) };
	} catch {
		return { ...DEFAULT_CONFIG };
	}
}

export function setConfig(userId: number, c: DtConfig) {
	getDb()
		.prepare(`INSERT INTO settings (user_id, key, value) VALUES (?, 'dticket', ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`)
		.run(userId, JSON.stringify(c));
}

const ym = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;

/** Ticketpreis für einen Monat, null = in dem Monat kein Ticket. */
export function ticketPrice(c: DtConfig, month: string): number | null {
	if (month < c.since || (c.until && month > c.until)) return null;
	if (c.mode === 'eigen') return c.ownCents;
	const p = [...STANDARD_PRICES].reverse().find((x) => x.from <= month);
	if (!p) return null; // vor Mai 2023 gab es das Ticket nicht
	return c.mode === 'job' ? Math.round(p.cents * 0.95) : p.cents;
}

export const estimateCents = (c: DtConfig, km: number) => Math.max(c.minCents, Math.round(c.baseCents + c.perKmCents * km));

const pairKey = (x: string, y: string) => (x < y ? [x, y] : [y, x]);

export function setRoutePrice(userId: number, fromName: string, toName: string, cents: number | null) {
	const a = nameCore(fromName);
	const b = nameCore(toName);
	if (!a || !b || a === b) return;
	const [k1, k2] = pairKey(a, b);
	const [n1, n2] = a < b ? [fromName, toName] : [toName, fromName];
	const db = getDb();
	if (cents === null) db.prepare('DELETE FROM route_prices WHERE user_id = ? AND a = ? AND b = ?').run(userId, k1, k2);
	else
		db.prepare(
			`INSERT INTO route_prices (user_id, a, b, a_name, b_name, cents) VALUES (?, ?, ?, ?, ?, ?)
			 ON CONFLICT(user_id, a, b) DO UPDATE SET cents = excluded.cents, a_name = excluded.a_name, b_name = excluded.b_name`
		).run(userId, k1, k2, n1, n2, cents);
}

type Row = { category: string; from_name: string; to_name: string | null; dep_scheduled: string; distance_m: number | null; claim_price_cents: number | null };

const monthFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit' });

export type Month = { month: string; ticket: number | null; value: number; exact: number; estimated: number; trips: number };
export type Route = { from: string; to: string; trips: number; cents: number | null; estimate: number; km: number };

export function computeDticket(userId: number, year: number) {
	const c = getConfig(userId);
	const rows = getDb()
		.prepare(
			`SELECT category, from_name, to_name, dep_scheduled, distance_m, claim_price_cents FROM checkins
			 WHERE user_id = ? AND status = 'fertig' AND dep_scheduled >= ? AND dep_scheduled < ?`
		)
		.all(userId, new Date(Date.UTC(year - 1, 11, 31)).toISOString(), new Date(Date.UTC(year + 1, 0, 2)).toISOString()) as Row[];
	const prices = new Map<string, number>();
	for (const r of getDb().prepare('SELECT a, b, cents FROM route_prices WHERE user_id = ?').all(userId) as { a: string; b: string; cents: number }[])
		prices.set(`${r.a}|${r.b}`, r.cents);

	const months: Month[] = Array.from({ length: 12 }, (_, i) => ({ month: ym(year, i + 1), ticket: ticketPrice(c, ym(year, i + 1)), value: 0, exact: 0, estimated: 0, trips: 0 }));
	const routes = new Map<string, Route>();
	let fern = 0;
	for (const r of rows) {
		const month = monthFmt.format(new Date(r.dep_scheduled));
		if (!month.startsWith(String(year))) continue;
		if (!LOCAL.includes(r.category)) {
			fern++;
			continue;
		}
		const m = months[Number(month.slice(5, 7)) - 1];
		const km = (r.distance_m ?? 0) / 1000;
		const est = estimateCents(c, km);
		const [k1, k2] = pairKey(nameCore(r.from_name), nameCore(r.to_name ?? ''));
		const key = `${k1}|${k2}`;
		const route = prices.get(key);
		let price: number;
		if (r.claim_price_cents) {
			price = r.claim_price_cents;
			m.exact += price;
		} else if (route !== undefined) {
			price = route;
			m.exact += price;
		} else {
			price = est;
			m.estimated += price;
		}
		m.value += price;
		m.trips++;
		const e = routes.get(key) ?? { from: r.from_name, to: r.to_name ?? '', trips: 0, cents: route ?? null, estimate: est, km };
		e.trips++;
		routes.set(key, e);
	}
	const withTicket = months.filter((m) => m.ticket !== null);
	const totals = {
		ticket: withTicket.reduce((a, m) => a + (m.ticket ?? 0), 0),
		value: withTicket.reduce((a, m) => a + m.value, 0),
		estimated: withTicket.reduce((a, m) => a + m.estimated, 0),
		months: withTicket.length,
		goodMonths: withTicket.filter((m) => m.value >= (m.ticket ?? 0)).length
	};
	return {
		config: c,
		months,
		totals,
		fern,
		routes: [...routes.values()].sort((a, b) => b.trips - a.trips).slice(0, 25)
	};
}
