// Gemeinsame Anzeige-Helfer für Linien und Zeiten (Browser und Server).

export const CATEGORIES = [
	{ id: 'fern', label: 'Fernverkehr', color: '#1F3B73' },
	{ id: 'regio', label: 'Regional', color: '#B3261E' },
	{ id: 'sbahn', label: 'S-Bahn', color: '#2E7D4F' },
	{ id: 'ubahn', label: 'U-Bahn/Tram', color: '#9C4A00' },
	{ id: 'bus', label: 'Bus', color: '#7B3FA0' },
	{ id: 'sonst', label: 'Sonstige', color: '#5A6270' }
] as const;

export const colorOf = (c: string) => CATEGORIES.find((x) => x.id === c)?.color ?? '#5A6270';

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
	if (category === 'bus' || category === 'ubahn') return /^\d/.test(track) ? `Steig ${track}` : track;
	return `Gl. ${track}`;
}

/** „in 5 min“, „in 1 h 20 min“ */
export function duration(ms: number): string {
	const m = Math.max(0, Math.round(ms / 60000));
	if (m < 60) return `${m} min`;
	return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}
