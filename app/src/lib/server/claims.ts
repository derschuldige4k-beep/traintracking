import { getDb } from './db.ts';

/*
  Fahrgastrechte-Helfer (Stand der Regeln: DB/EU 2021/782):
  - Einzelfahrkarte: ab 60 Min. Verspätung am Zielbahnhof 25 %, ab 120 Min. 50 % des Fahrpreises der einfachen Fahrt.
  - Zeitkarten pauschal je Fall: Nahverkehr 1,50 € (2. Kl.) / 2,25 € (1. Kl.), Fernverkehr 5 € / 7,50 €, BahnCard 100 10 € / 15 €;
    insgesamt höchstens 25 % des Zeitkartenwerts.
  - Beträge unter 4 € werden nicht ausgezahlt (Zeitkarten: Fälle sammeln).
  - Antrag innerhalb von 3 Monaten nach der Fahrt.
  Maßgeblich ist das Ziel der Fahrkarte – die App kennt nur Teilfahrten und zeigt deshalb „möglich“, keine Garantie.
  Nur Bahn (Fern-, Regionalverkehr, S-Bahn); Bus, Tram und U-Bahn fallen nicht unter diese Regeln.
*/

export const CLAIM_TICKETS = {
	einzel: { label: 'Einzelfahrkarte (Preis eingeben)', flat: null },
	'zeitkarte-nah': { label: 'Deutschlandticket / Zeitkarte Nahverkehr, 2. Kl.', flat: 150 },
	'zeitkarte-nah-1': { label: 'Zeitkarte Nahverkehr, 1. Kl.', flat: 225 },
	'zeitkarte-fern': { label: 'Zeitkarte Fernverkehr, 2. Kl.', flat: 500 },
	'zeitkarte-fern-1': { label: 'Zeitkarte Fernverkehr, 1. Kl.', flat: 750 },
	bc100: { label: 'BahnCard 100, 2. Kl.', flat: 1000 },
	'bc100-1': { label: 'BahnCard 100, 1. Kl.', flat: 1500 }
} as const;
export type ClaimTicket = keyof typeof CLAIM_TICKETS;
export const isClaimTicket = (v: unknown): v is ClaimTicket => typeof v === 'string' && v in CLAIM_TICKETS;

export const CLAIM_STATUSES = ['offen', 'eingereicht', 'ausgezahlt', 'ignoriert'] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];
export const isClaimStatus = (v: unknown): v is ClaimStatus => typeof v === 'string' && (CLAIM_STATUSES as readonly string[]).includes(v);

const RAIL = ['fern', 'regio', 'sbahn'];
export const MIN_DELAY = 60;
export const MIN_PAYOUT_CENTS = 400;

export type Claim = {
	id: number;
	line: string;
	number: string;
	category: string;
	from: string;
	to: string;
	depScheduled: string;
	arrScheduled: string;
	arrActual: string;
	delay: number;
	deadline: string; // ISO, Ende der Frist
	status: ClaimStatus;
	ticket: ClaimTicket | null;
	priceCents: number | null;
	estimateCents: number | null;
};

/** Ende der Frist: 3 Monate nach der Fahrt (Kalendermonate, Tagesende deutscher Zeit). */
export function deadlineOf(depIso: string): string {
	const d = new Date(depIso);
	const y = d.getUTCFullYear();
	const m = d.getUTCMonth() + 3;
	// Tag begrenzen (30.11. + 3 Monate = 28./29.02., nicht 02.03.)
	const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
	return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), lastDay), 22, 59, 59)).toISOString();
}

export function estimate(ticket: ClaimTicket | null, priceCents: number | null, delay: number): number | null {
	if (!ticket) return null;
	const flat = CLAIM_TICKETS[ticket].flat;
	if (flat !== null) return flat;
	if (!priceCents) return null;
	return Math.round(priceCents * (delay >= 120 ? 0.5 : 0.25));
}

export function getDefaultTicket(userId: number): ClaimTicket | null {
	const row = getDb().prepare("SELECT value FROM settings WHERE user_id = ? AND key = 'claim_ticket'").get(userId) as { value: string } | undefined;
	return row && isClaimTicket(row.value) ? row.value : null;
}

export function setDefaultTicket(userId: number, t: ClaimTicket) {
	getDb()
		.prepare(`INSERT INTO settings (user_id, key, value) VALUES (?, 'claim_ticket', ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`)
		.run(userId, t);
}

type Row = {
	id: number;
	line: string;
	number: string;
	category: string;
	from_name: string;
	to_name: string | null;
	dep_scheduled: string;
	arr_scheduled: string;
	arr_actual: string;
	claim_status: string | null;
	claim_ticket: string | null;
	claim_price_cents: number | null;
};

/** Bahnfahrten der letzten 12 Monate mit mindestens 60 Min. Verspätung bei Ankunft. */
export function listClaims(userId: number, now = Date.now()): Claim[] {
	const since = new Date(now - 366 * 86400000).toISOString();
	const rows = getDb()
		.prepare(
			`SELECT id, line, number, category, from_name, to_name, dep_scheduled, arr_scheduled, arr_actual, claim_status, claim_ticket, claim_price_cents
			 FROM checkins
			 WHERE user_id = ? AND status = 'fertig' AND category IN (${RAIL.map(() => '?').join(',')})
			   AND arr_actual IS NOT NULL AND arr_scheduled IS NOT NULL AND dep_scheduled >= ?
			 ORDER BY dep_scheduled DESC`
		)
		.all(userId, ...RAIL, since) as Row[];
	const def = getDefaultTicket(userId);
	const out: Claim[] = [];
	for (const r of rows) {
		const delay = Math.floor(Date.parse(r.arr_actual) / 60000) - Math.floor(Date.parse(r.arr_scheduled) / 60000);
		if (delay < MIN_DELAY) continue;
		const ticket = isClaimTicket(r.claim_ticket) ? r.claim_ticket : def;
		out.push({
			id: r.id,
			line: r.line,
			number: r.number,
			category: r.category,
			from: r.from_name,
			to: r.to_name ?? '',
			depScheduled: r.dep_scheduled,
			arrScheduled: r.arr_scheduled,
			arrActual: r.arr_actual,
			delay,
			deadline: deadlineOf(r.dep_scheduled),
			status: isClaimStatus(r.claim_status) ? r.claim_status : 'offen',
			ticket,
			priceCents: r.claim_price_cents,
			estimateCents: estimate(ticket, r.claim_price_cents, delay)
		});
	}
	return out;
}

/** Offene Fälle, deren Frist noch läuft (für den Hinweis auf der Startseite). */
export function openClaims(userId: number, now = Date.now()): { count: number; nextDeadline: string | null } {
	const open = listClaims(userId, now).filter((c) => c.status === 'offen' && Date.parse(c.deadline) > now);
	const next = open.map((c) => c.deadline).sort()[0] ?? null;
	return { count: open.length, nextDeadline: next };
}

export function updateClaim(userId: number, id: number, patch: { status?: ClaimStatus; ticket?: ClaimTicket; priceCents?: number | null }) {
	const db = getDb();
	if (patch.status) db.prepare(`UPDATE checkins SET claim_status = ? WHERE user_id = ? AND id = ?`).run(patch.status, userId, id);
	if (patch.ticket) db.prepare(`UPDATE checkins SET claim_ticket = ? WHERE user_id = ? AND id = ?`).run(patch.ticket, userId, id);
	if (patch.priceCents !== undefined) db.prepare(`UPDATE checkins SET claim_price_cents = ? WHERE user_id = ? AND id = ?`).run(patch.priceCents, userId, id);
}
