// Umrechnung zwischen UTC und deutscher Ortszeit für <input type="datetime-local"> (Browser und Server).

const TZ = 'Europe/Berlin';
const parts = new Intl.DateTimeFormat('en-US', {
	timeZone: TZ,
	hourCycle: 'h23',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	second: '2-digit'
});

function fields(t: number) {
	const p = Object.fromEntries(parts.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
	return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}

/** Abstand Berlin–UTC in Minuten zum Zeitpunkt t (60 im Winter, 120 im Sommer). */
function offsetMin(t: number): number {
	const f = fields(t);
	return Math.round((Date.UTC(f.y, f.mo - 1, f.d, f.h, f.mi, f.s) - Math.floor(t / 1000) * 1000) / 60000);
}

/** „2026-12-20T01:24“ (Berliner Zeit) → ISO in UTC; null bei ungültiger Eingabe. */
export function berlinToIso(local: string | null | undefined): string | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(local ?? '').trim());
	if (!m) return null;
	const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
	if (!Number.isFinite(guess)) return null;
	let t = guess - offsetMin(guess) * 60000;
	const again = guess - offsetMin(t) * 60000;
	if (again !== t) t = again;
	return new Date(t).toISOString();
}

/** ISO (UTC) → „2026-12-20T01:24“ in Berliner Zeit; leer, wenn nichts da ist. */
export function isoToBerlin(iso: string | null | undefined): string {
	if (!iso) return '';
	const t = Date.parse(iso);
	if (!Number.isFinite(t)) return '';
	const f = fields(t);
	const z = (n: number) => String(n).padStart(2, '0');
	return `${f.y}-${z(f.mo)}-${z(f.d)}T${z(f.h)}:${z(f.mi)}`;
}
