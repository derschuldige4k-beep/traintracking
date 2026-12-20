import { activeCheckin, refreshActive } from './checkins.ts';
import { listClaims } from './claims.ts';
import { getDb } from './db.ts';
import { resolvePlan, type Plan } from './plans.ts';
import { firstTime, getPrefs, sendToUser, usersWithSubscriptions } from './push.ts';

/*
  Benachrichtigungen, geprüft jede Minute:
  - Abfahrt in 10 Min. für geplante Fahrten (mit Echtzeit und Gleis, falls auffindbar)
  - Gleiswechsel bei Abfahrt bzw. Ankunft der laufenden Fahrt
  - Ankunft in 5 Min. mit Hinweis auf Anschlüsse
  - Entschädigung: neu möglich (nach der Fahrt) und Frist läuft in 7 Tagen ab (einmal täglich ab 18 Uhr)
  Jede Nachricht geht nur einmal raus (notify_log).
*/

const MIN = 60_000;
const hmFmt = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
const dayFmt = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Berlin' });
const hourFmt = new Intl.DateTimeFormat('de-DE', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Berlin' });
const hm = (iso: string | number) => hmFmt.format(new Date(iso));
const mins = (ms: number) => Math.max(1, Math.round(ms / MIN));
const track = (t: string | null | undefined, cat: string) => (t ? (['bus', 'tram', 'ubahn'].includes(cat) ? `Steig ${t}` : `Gl. ${t}`) : '');

const lastRefresh = new Map<number, number>();
let running = false;

export async function notifyTick(now = Date.now()): Promise<void> {
	if (running) return;
	running = true;
	try {
		for (const userId of usersWithSubscriptions()) {
			try {
				await forUser(userId, now);
			} catch (e) {
				console.error('[benachrichtigung]', e);
			}
		}
	} finally {
		running = false;
	}
}

async function forUser(userId: number, now: number) {
	const prefs = getPrefs(userId);

	// 1) Geplante Fahrten: 10 Minuten vor der Planabfahrt
	if (prefs.plan) {
		const plans = getDb()
			.prepare(`SELECT * FROM planned WHERE user_id = ? AND status = 'offen' AND dep_scheduled BETWEEN ? AND ?`)
			.all(userId, new Date(now - 2 * MIN).toISOString(), new Date(now + 10 * MIN).toISOString()) as Plan[];
		for (const p of plans) {
			if (!firstTime(userId, `plan:${p.id}`)) continue;
			const r = await resolvePlan(p).catch(() => null);
			const rt = r?.kind === 'fahrt' ? r : null;
			const dep = rt?.actual ?? p.dep_scheduled;
			const left = Date.parse(dep) - now;
			const delay = rt?.delayMin ? ` (+${rt.delayMin})` : '';
			const t = track(rt?.track ?? p.dep_track, p.category);
			await sendToUser(
				userId,
				{
					title: rt?.cancelled ? `Fällt aus: ${p.line}` : left > 0 ? `Abfahrt in ${mins(left)} Min.: ${p.line}` : `Jetzt: ${p.line}`,
					body: [`${hm(p.dep_scheduled)}${delay}`, t, `${p.from_name} → ${p.to_name}`].filter(Boolean).join(' · ') + (p.reservation ? `\n${p.reservation}` : ''),
					url: `/geplant/${p.id}`,
					tag: `plan-${p.id}`
				},
				{ ttl: 15 * 60, urgent: true }
			);
		}
	}

	// 2) Laufende Fahrt: Gleiswechsel und Ankunft
	const a = activeCheckin(userId);
	if (a && (prefs.gleis || prefs.ankunft)) {
		const dep = Date.parse(a.dep_actual ?? a.dep_scheduled);
		const arr = Date.parse(a.arr_actual ?? a.arr_scheduled ?? '');
		// Echtzeit holen: jede Minute, wenn Abfahrt oder Ankunft in 30 Min. ansteht, sonst alle 5 Minuten
		const soon = Math.abs(dep - now) < 30 * MIN || (Number.isFinite(arr) && arr - now < 30 * MIN);
		if (now - (lastRefresh.get(userId) ?? 0) >= (soon ? MIN - 5000 : 5 * MIN)) {
			lastRefresh.set(userId, now);
			await refreshActive(userId).catch(() => null);
		}
		const c = activeCheckin(userId);
		if (!c) return;
		const depNow = Date.parse(c.dep_actual ?? c.dep_scheduled);
		const arrNow = Date.parse(c.arr_actual ?? c.arr_scheduled ?? '');
		if (prefs.gleis) {
			if (c.dep_track && c.dep_track_scheduled && c.dep_track !== c.dep_track_scheduled && depNow > now && firstTime(userId, `gleis:ab:${c.id}:${c.dep_track}`))
				await sendToUser(
					userId,
					{ title: `Gleiswechsel: ${c.line}`, body: `Abfahrt ${hm(depNow)} in ${c.from_name} jetzt ${track(c.dep_track, c.category)} statt ${c.dep_track_scheduled}`, url: '/unterwegs', tag: `gleis-ab-${c.id}` },
					{ ttl: 10 * 60, urgent: true }
				);
			if (c.to_stop_id && c.arr_track && c.arr_track_scheduled && c.arr_track !== c.arr_track_scheduled && arrNow > now && firstTime(userId, `gleis:an:${c.id}:${c.arr_track}`))
				await sendToUser(
					userId,
					{ title: `Gleiswechsel: ${c.line}`, body: `Ankunft ${hm(arrNow)} in ${c.to_name} jetzt ${track(c.arr_track, c.category)} statt ${c.arr_track_scheduled}`, url: '/unterwegs', tag: `gleis-an-${c.id}` },
					{ ttl: 10 * 60, urgent: true }
				);
		}
		if (prefs.ankunft && c.to_stop_id && Number.isFinite(arrNow) && arrNow - now > 0 && arrNow - now <= 5.5 * MIN && firstTime(userId, `ankunft:${c.id}`)) {
			await sendToUser(
				userId,
				{
					title: `Ankunft in ${mins(arrNow - now)} Min.: ${c.to_name}`,
					body: [hm(arrNow), track(c.arr_track, c.category)].filter(Boolean).join(' · ') + ' – Anschlüsse ansehen',
					url: '/unterwegs',
					tag: `ankunft-${c.id}`
				},
				{ ttl: 5 * 60, urgent: true }
			);
		}
	}

	// 3) Entschädigung
	if (prefs.fristen) {
		const claims = listClaims(userId, now).filter((x) => x.status === 'offen' && Date.parse(x.deadline) > now);
		for (const x of claims.filter((x) => now - Date.parse(x.arrActual) < 24 * 3600 * 1000)) {
			if (!firstTime(userId, `claim:${x.id}`)) continue;
			await sendToUser(userId, { title: `Entschädigung möglich: ${x.line}`, body: `${x.from} → ${x.to}, +${x.delay} Min. bei Ankunft. Angaben fürs DB-Formular liegen bereit.`, url: `/fahrten/entschaedigung#t${x.id}`, tag: `claim-${x.id}` }, { ttl: 24 * 3600 });
		}
		if (Number(hourFmt.format(new Date(now))) >= 18) {
			const due = claims.filter((x) => Date.parse(x.deadline) - now < 7 * 86400000 && firstTime(userId, `frist:${x.id}`));
			if (due.length) {
				const first = due.sort((p, q) => p.deadline.localeCompare(q.deadline))[0];
				await sendToUser(
					userId,
					{
						title: due.length === 1 ? 'Entschädigung: Frist läuft bald ab' : `Entschädigung: ${due.length} Fristen laufen bald ab`,
						body: due.length === 1 ? `${first.line} vom ${dayFmt.format(new Date(first.depScheduled))}: Antrag bis ${dayFmt.format(new Date(first.deadline))}` : `Nächste Frist: ${dayFmt.format(new Date(first.deadline))} (${first.line})`,
						url: '/fahrten/entschaedigung',
						tag: 'fristen'
					},
					{ ttl: 24 * 3600 }
				);
			}
		}
	}
}
