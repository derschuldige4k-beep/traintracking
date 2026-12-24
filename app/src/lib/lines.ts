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

// Linienfarben: Standard wie bei travelynx, in den Einstellungen je Zugart änderbar.
export const LINE_GROUPS = [
	{ id: 'fern', label: 'Fernverkehr', hint: 'ICE, IC, EC, Nightjet …', example: 'ICE 513', color: '#B3261E' },
	{ id: 're', label: 'Regional-Express', hint: 'RE', example: 'RE5', color: '#1F3B73' },
	{ id: 'rb', label: 'Regionalbahn', hint: 'RB, MEX, IRE …', example: 'MEX12', color: '#6CB4EE' },
	{ id: 'sbahn', label: 'S-Bahn', hint: 'S', example: 'S4', color: '#2E8B57' },
	{ id: 'ubahn', label: 'U-/Stadtbahn', hint: 'U, Stadtbahn', example: 'U7', color: '#F5C400' },
	{ id: 'tram', label: 'Straßenbahn', hint: 'Tram', example: '4', color: '#F5C400' },
	{ id: 'bus', label: 'Bus', hint: 'Stadt- und Regionalbus', example: '61', color: '#7B3FA0' },
	{ id: 'sonst', label: 'Sonstige', hint: 'Fähre, Seilbahn …', example: 'F1', color: '#5A6270' }
] as const;
export type LineGroup = (typeof LINE_GROUPS)[number]['id'];
export type LineColors = Partial<Record<LineGroup, string>>;
export const isLineGroup = (v: string): v is LineGroup => LINE_GROUPS.some((g) => g.id === v);
export const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** Zu welcher Zugart gehört eine Linie? Zuerst nach dem Namen, sonst nach dem Verkehrsmittel. */
export function lineGroup(line: string, category: string): LineGroup {
	const l = line.trim().toUpperCase();
	if (/^(ICE|ICD|IC|EC|ECE|EN|NJ|RJX?|TGV|FLX|ES|EST|IR|D)(\s|\d|$)/.test(l)) return 'fern';
	if (/^IRE(\s|\d|$)/.test(l)) return 'rb';
	if (/^RE(\s|\d|$)/.test(l)) return 're';
	if (/^(RB|MEX|RS|R)(\s|\d|$)/.test(l)) return 'rb';
	if (/^S(\s|\d)/.test(l)) return 'sbahn';
	if (/^(U|STB|STADTBAHN)(\s|\d)/.test(l)) return 'ubahn';
	if (/^(STR|TRAM|T)(\s|\d)/.test(l)) return 'tram';
	switch (category) {
		case 'fern':
			return 'fern';
		case 'regio':
			return 'rb';
		case 'sbahn':
			return 'sbahn';
		case 'ubahn':
			return 'ubahn';
		case 'tram':
			return 'tram';
		case 'bus':
			return 'bus';
		default:
			return 'sonst';
	}
}

/** Schrift auf dem Badge: weiß oder dunkel, je nachdem, was auf der Hintergrundfarbe besser lesbar ist (WCAG-Kontrast). */
export function textOn(bg: string): string {
	const c = [1, 3, 5].map((i) => {
		const v = parseInt(bg.slice(i, i + 2), 16) / 255;
		return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
	});
	const lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
	const dark = 0.012; // Luminanz von #1A1A1A
	return (1.05) / (lum + 0.05) >= (lum + 0.05) / (dark + 0.05) ? '#ffffff' : '#1A1A1A';
}

export function lineStyle(line: string, category: string, colors?: LineColors | null): { bg: string; fg: string } {
	const g = lineGroup(line, category);
	const own = colors?.[g];
	const bg = own && HEX_COLOR.test(own) ? own : LINE_GROUPS.find((x) => x.id === g)!.color;
	return { bg, fg: textOn(bg) };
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
