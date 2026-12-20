// Gemeinsame Anzeige-Helfer für Linien und Zeiten (Browser und Server).

export const CATEGORIES = [
	{ id: 'fern', label: 'Fernverkehr' },
	{ id: 'regio', label: 'Regional' },
	{ id: 'sbahn', label: 'S-Bahn' },
	{ id: 'ubahn', label: 'U-/Stadtbahn' },
	{ id: 'tram', label: 'Tram' },
	{ id: 'bus', label: 'Bus' },
	{ id: 'sonst', label: 'Sonstige' }
] as const;

// Linienfarben wie bei travelynx: zuerst nach Liniennamen, sonst nach Verkehrsmittel.
const STYLE = {
	fern: { bg: '#B3261E', fg: '#ffffff' }, // ICE, IC, EC … rot
	re: { bg: '#1F3B73', fg: '#ffffff' }, // RE dunkelblau
	rb: { bg: '#6CB4EE', fg: '#0B1A2A' }, // RB, MEX, IRE … hellblau
	sbahn: { bg: '#2E8B57', fg: '#ffffff' }, // S-Bahn grün
	ubahn: { bg: '#F5C400', fg: '#1A1A1A' }, // U-/Stadtbahn gelb
	tram: { bg: '#F5C400', fg: '#1A1A1A' }, // Straßenbahn gelb (wie U-/Stadtbahn)
	bus: { bg: '#7B3FA0', fg: '#ffffff' }, // Bus lila
	sonst: { bg: '#5A6270', fg: '#ffffff' }
} as const;

export function lineStyle(line: string, category: string): { bg: string; fg: string } {
	const l = line.trim().toUpperCase();
	if (/^(ICE|ICD|IC|EC|ECE|EN|NJ|RJX?|TGV|FLX|ES|EST|IR|D)(\s|\d|$)/.test(l)) return STYLE.fern;
	if (/^IRE(\s|\d|$)/.test(l)) return STYLE.rb;
	if (/^RE(\s|\d|$)/.test(l)) return STYLE.re;
	if (/^(RB|MEX|RS|R)(\s|\d|$)/.test(l)) return STYLE.rb;
	if (/^S(\s|\d)/.test(l)) return STYLE.sbahn;
	if (/^(U|STB|STADTBAHN)(\s|\d)/.test(l)) return STYLE.ubahn;
	if (/^(STR|TRAM|T)(\s|\d)/.test(l)) return STYLE.tram;
	switch (category) {
		case 'fern':
			return STYLE.fern;
		case 'regio':
			return STYLE.rb;
		case 'sbahn':
			return STYLE.sbahn;
		case 'ubahn':
			return STYLE.ubahn;
		case 'tram':
			return STYLE.tram;
		case 'bus':
			return STYLE.bus;
		default:
			return STYLE.sonst;
	}
}

/** Bus, Tram und Stadtbahn halten an Steigen, Züge an Gleisen. */
export const atStop = (category: string) => category === 'bus' || category === 'tram' || category === 'ubahn';

const fmt = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
export const hm = (iso: string | null | undefined) => (iso ? fmt.format(new Date(iso)) : '–');

/** Verspätung in Minuten wie auf der Anzeigetafel (Sekunden abgeschnitten); null = keine Echtzeit. */
export function delayMin(scheduled: string | null, actual: string | null): number | null {
	if (!scheduled || !actual) return null;
	return Math.floor(Date.parse(actual) / 60000) - Math.floor(Date.parse(scheduled) / 60000);
}

/** Gleis oder Steig, je nach Verkehrsmittel. */
export function trackLabel(track: string | null | undefined, category: string): string {
	if (!track) return '';
	if (atStop(category)) return /^\d/.test(track) ? `Steig ${track}` : track;
	return `Gl. ${track}`;
}

/** „in 5 min“, „in 1 h 20 min“ */
export function duration(ms: number): string {
	const m = Math.max(0, Math.round(ms / 60000));
	if (m < 60) return `${m} min`;
	return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}

const dayFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'Europe/Berlin' });
const longFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Berlin' });
const monthFmt = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'Europe/Berlin' });

/** „So., 20.12.“ */
export const dayLabel = (iso: string) => dayFmt.format(new Date(iso));
/** „Sonntag, 20. Dezember 2026“ */
export const longDate = (iso: string) => longFmt.format(new Date(iso));
/** „Dezember 2026“ */
export const monthLabel = (iso: string) => monthFmt.format(new Date(iso));

export const km = (n: number) => `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: n < 10 ? 1 : 0 }).format(n)} km`;
