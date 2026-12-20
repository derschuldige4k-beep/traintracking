import { getDb } from './db.ts';
import { departures, nearbyStops, shortName, trip as loadTrip, TransitousError, type Departure } from './transitous.ts';

/*
  Startseite: zuletzt eingecheckte Haltestellen und Verbindungsvorschläge.
  Vorschläge entstehen aus der eigenen Fahrtenhistorie (auch importiert): Welche Strecke fährst du an diesem
  Wochentag-Typ um diese Uhrzeit häufig? Stärker gewichtet wird, was dort beginnt, wo du zuletzt angekommen bist
  oder gerade bist. Danach wird live die nächste passende Abfahrt gesucht.
*/

// ---------- Zuletzt eingecheckt ----------

export type RecentStation = { id: string; name: string; lat: number; lon: number; kind: 'zug' | 'bus' };

export function recentStations(userId: number, limit = 5): RecentStation[] {
	const rows = getDb()
		.prepare(
			`SELECT from_name AS name, COALESCE(from_station_id, from_stop_id) AS id, from_lat AS lat, from_lon AS lon, category, MAX(checked_in_at) AS last
			 FROM checkins
			 WHERE user_id = ? AND provider = 'transitous' AND from_lat IS NOT NULL AND from_lon IS NOT NULL
			 GROUP BY from_name ORDER BY last DESC LIMIT ?`
		)
		.all(userId, limit) as { name: string; id: string; lat: number; lon: number; category: string }[];
	return rows.map((r) => ({ id: r.id, name: r.name, lat: r.lat, lon: r.lon, kind: r.category === 'bus' ? 'bus' : 'zug' }));
}

// ---------- Muster aus der Historie ----------

type Row = {
	line: string;
	category: string;
	provider: string;
	from_name: string;
	from_lat: number;
	from_lon: number;
	from_station_id: string | null;
	to_name: string;
	to_lat: number;
	to_lon: number;
	dep_scheduled: string;
	arr_actual: string | null;
	arr_scheduled: string | null;
	checked_out_at: number | null;
};

type Cluster = { lat: number; lon: number; name: string; stationId: string | null };

const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function berlin(t: number) {
	const p = Object.fromEntries(parts.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
	return { weekend: p.weekday === 'Sat' || p.weekday === 'Sun', minute: Number(p.hour) * 60 + Number(p.minute) };
}

const normLine = (l: string) => l.replace(/\s+/g, '').toUpperCase();
function metres(aLat: number, aLon: number, bLat: number, bLon: number) {
	const k = Math.cos((aLat * Math.PI) / 180);
	return Math.hypot((aLat - bLat) * 111320, (aLon - bLon) * 111320 * k);
}

export type Pattern = {
	from: Cluster;
	to: Cluster;
	line: string; // wie zuletzt gefahren
	category: string;
	score: number;
	count: number; // Fahrten zu ähnlicher Zeit
	typicalMinute: number; // typische Abfahrtszeit (Minuten nach Mitternacht)
	reason: 'ankunft' | 'standort' | 'gewohnheit';
	recent: boolean; // zuletzt in den letzten 6 Wochen gefahren
};

/** Häufige Fahrten zu dieser Zeit, nach Wahrscheinlichkeit sortiert. Reine Datenbankauswertung, schnell. */
export function findPatterns(userId: number, now = Date.now(), pos?: { lat: number; lon: number }, limit = 3): Pattern[] {
	const since = new Date(now - 400 * 86400000).toISOString();
	const rows = getDb()
		.prepare(
			`SELECT line, category, provider, from_name, from_lat, from_lon, from_station_id, to_name, to_lat, to_lon, dep_scheduled, arr_actual, arr_scheduled, checked_out_at
			 FROM checkins
			 WHERE user_id = ? AND status = 'fertig' AND dep_scheduled >= ?
			   AND from_lat IS NOT NULL AND from_lon IS NOT NULL AND to_lat IS NOT NULL AND to_lon IS NOT NULL
			 ORDER BY dep_scheduled DESC`
		)
		.all(userId, since) as Row[];
	if (!rows.length) return [];

	// Halte nach Ort zusammenfassen (300 m), neueste Fahrt bestimmt Name und Stations-Kennung
	const clusters: Cluster[] = [];
	const clusterOf = (name: string, lat: number, lon: number, stationId: string | null): Cluster => {
		let c = clusters.find((c) => metres(c.lat, c.lon, lat, lon) < 300);
		if (!c) clusters.push((c = { lat, lon, name, stationId }));
		else if (!c.stationId && stationId) c.stationId = stationId;
		return c;
	};

	const nowB = berlin(now);
	// Letzte Ankunft der vergangenen 6 Stunden: dort geht es wahrscheinlich weiter
	const last = rows[0];
	const lastArr = Date.parse(last.arr_actual ?? last.arr_scheduled ?? '');
	const lastTo = Number.isFinite(lastArr) && now - lastArr < 6 * 3600000 && now > lastArr ? clusterOf(last.to_name, last.to_lat, last.to_lon, null) : null;

	// Name und Stations-Kennung kommen aus den Fahrten der Gruppe selbst: Am Bahnhof liegen oft Bushaltestellen
	// im selben 300-m-Umkreis, deren Name/Kennung für einen Zug falsch wäre.
	type Acc = { from: Cluster; to: Cluster; line: string; category: string; score: number; count: number; last: number; minutes: { m: number; w: number }[] };
	const groups = new Map<string, Acc>();
	// Schienenersatzverkehr (Bus mit Zug-Liniennamen) ist vorübergehend und keine Gewohnheit
	const isSev = (r: Row) => r.category === 'bus' && /^(MEX|RE|RB|IRE|IC|ICE|EC|S\s?\d)/i.test(r.line.trim());
	for (const r of rows) {
		if (isSev(r)) continue;
		const from = clusterOf(r.from_name, r.from_lat, r.from_lon, r.provider === 'transitous' ? r.from_station_id : null);
		const to = clusterOf(r.to_name, r.to_lat, r.to_lon, null);
		if (from === to) continue;
		const t = Date.parse(r.dep_scheduled);
		const b = berlin(t);
		// Abstand zur aktuellen Uhrzeit (negativ = übliche Zeit schon vorbei), über Mitternacht hinweg
		let dm = b.minute - nowB.minute;
		if (dm > 720) dm -= 1440;
		if (dm < -720) dm += 1440;
		if (dm < -60 || dm > 120) continue; // bis 1 Std. zurück, 2 Std. voraus
		const timeW = Math.exp(-((dm / (dm < 0 ? 25 : 50)) ** 2) / 2);
		const dayW = b.weekend === nowB.weekend ? 1 : 0.25;
		const ageDays = (now - t) / 86400000;
		const recencyW = Math.exp(-ageDays / 120);
		const w = timeW * dayW * recencyW;
		const key = `${clusters.indexOf(from)}|${clusters.indexOf(to)}|${normLine(r.line)}`;
		const g = groups.get(key) ?? {
			from: { lat: r.from_lat, lon: r.from_lon, name: r.from_name, stationId: null },
			to: { lat: r.to_lat, lon: r.to_lon, name: r.to_name, stationId: null },
			line: r.line,
			category: r.category,
			score: 0,
			count: 0,
			last: t,
			minutes: []
		};
		if (!g.from.stationId && r.provider === 'transitous' && r.from_station_id) g.from.stationId = r.from_station_id;
		g.score += w;
		if (dm >= -30 && dm <= 60 && dayW === 1) g.count++;
		g.minutes.push({ m: b.minute, w });
		groups.set(key, g);
	}

	const out: Pattern[] = [];
	for (const g of groups.values()) {
		let reason: Pattern['reason'] = 'gewohnheit';
		let score = g.score;
		if (lastTo && metres(g.from.lat, g.from.lon, lastTo.lat, lastTo.lon) < 300) {
			score *= 3;
			reason = 'ankunft';
		} else if (pos && metres(g.from.lat, g.from.lon, pos.lat, pos.lon) < 1500) {
			score *= 3;
			reason = 'standort';
		} else if (pos) {
			score *= 0.4; // Standort bekannt, aber woanders
		}
		// Schwache oder veraltete Muster weglassen: mindestens 3 ähnliche Fahrten, oder 2 davon in den letzten 6 Wochen
		const recent = now - g.last < 42 * 86400000;
		if (score < 0.6 || g.count < 2 || (g.count < 3 && !recent)) continue;
		// gewichteter Median der Abfahrtszeiten
		const ms = g.minutes.sort((a, b) => a.m - b.m);
		const half = ms.reduce((s, x) => s + x.w, 0) / 2;
		let acc = 0;
		let typical = ms[0].m;
		for (const x of ms) {
			acc += x.w;
			if (acc >= half) {
				typical = x.m;
				break;
			}
		}
		out.push({ from: g.from, to: g.to, line: g.line, category: g.category, score, count: g.count, typicalMinute: typical, reason, recent });
	}
	// Pro Startort/Ziel nur die beste Linie
	out.sort((a, b) => b.score - a.score);
	const seen = new Set<string>();
	return out
		.filter((p) => {
			const k = `${p.from.name}|${p.to.name}`;
			if (seen.has(k)) return false;
			seen.add(k);
			return true;
		})
		.slice(0, limit);
}

// ---------- Live: nächste passende Abfahrt ----------

export type Suggestion = {
	from: { id: string | null; name: string; lat: number; lon: number };
	to: { name: string; lat: number; lon: number };
	line: string;
	category: string;
	count: number;
	typical: string; // „07:12“
	reason: Pattern['reason'];
	departure: (Pick<Departure, 'tripId' | 'stopId' | 'scheduled' | 'actual' | 'delayMin' | 'track' | 'line' | 'category' | 'direction'>) | null;
};

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

async function stationFor(c: Cluster, rail: boolean): Promise<{ id: string; name: string; lat: number; lon: number } | null> {
	if (c.stationId) return { id: c.stationId, name: c.name, lat: c.lat, lon: c.lon };
	// Importierte Halte haben keine Transitous-Kennung: nächstgelegene Haltestelle suchen
	const near = await nearbyStops(c.lat, c.lon);
	const best = near.filter((s) => (s.distance ?? 1e9) < 400).sort((a, b) => Number((b.kind === 'zug') === rail) - Number((a.kind === 'zug') === rail) || a.distance! - b.distance!)[0];
	return best ? { id: best.id, name: best.name, lat: best.lat, lon: best.lon } : null;
}

/** Sucht zu jedem Muster die nächste Abfahrt derselben Linie, die auch am Ziel hält. */
export async function resolveSuggestions(patterns: Pattern[], now = Date.now()): Promise<Suggestion[]> {
	const all = await Promise.all(
		patterns.map(async (p): Promise<Suggestion> => {
			const base: Suggestion = {
				from: { id: null, name: shortName(p.from.name), lat: p.from.lat, lon: p.from.lon },
				to: { name: shortName(p.to.name), lat: p.to.lat, lon: p.to.lon },
				line: p.line,
				category: p.category,
				count: p.count,
				typical: hhmm(p.typicalMinute),
				reason: p.reason,
				departure: null
			};
			try {
				const rail = !['bus', 'tram'].includes(p.category);
				const st = await stationFor(p.from, rail);
				if (!st) return base;
				base.from = { ...base.from, id: st.id };
				const { list } = await departures(st.id, st.lat, st.lon, new Date(now - 2 * 60000), new Date(now + 120 * 60000));
				const want = normLine(p.line);
				const candidates = list.filter((d) => !d.cancelled && normLine(d.line) === want && Date.parse(d.delayMin === null ? d.scheduled : d.actual) >= now - 60000).slice(0, 4);
				for (const d of candidates) {
					// Fährt diese Abfahrt zum Ziel? Halteliste prüfen (wird 30 s zwischengespeichert)
					const t = await loadTrip(d.tripId);
					const bi = t.stops.findIndex((s) => s.stopId === d.stopId || s.parentId === d.stopId || Math.abs(Date.parse(s.depScheduled ?? '') - Date.parse(d.scheduled)) < 30000);
					const reaches = t.stops.some((s, i) => i > bi && s.arrScheduled && !s.cancelled && metres(s.lat, s.lon, p.to.lat, p.to.lon) < 600);
					if (bi >= 0 && reaches) {
						base.departure = { tripId: d.tripId, stopId: d.stopId, scheduled: d.scheduled, actual: d.actual, delayMin: d.delayMin, track: d.track, line: d.line, category: d.category, direction: d.direction };
						break;
					}
				}
			} catch (e) {
				if (!(e instanceof TransitousError)) throw e;
			}
			return base;
		})
	);
	// Ohne passende Abfahrt nur zeigen, wenn die Gewohnheit stark und aktuell ist (sonst eher Rauschen)
	return all.filter((s, i) => s.departure || (patterns[i].count >= 4 && patterns[i].recent));
}
