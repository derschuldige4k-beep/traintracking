/** Prüft Koordinaten aus der Anfrage. Gibt null zurück, wenn sie fehlen oder unsinnig sind. */
export function coords(lat: unknown, lon: unknown): { lat: number; lon: number } | null {
	const la = Number(lat);
	const lo = Number(lon);
	if (!Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) return null;
	return { lat: la, lon: lo };
}

/** Haltestellen-Kennungen von Transitous: begrenzte Länge, keine Steuerzeichen. */
export function stopId(v: unknown): string | null {
	const s = String(v ?? '');
	return s.length > 0 && s.length <= 200 && !/[\u0000-\u001f]/.test(s) ? s : null;
}

/** Fahrt-Kennungen von Transitous (enthalten Datum, Uhrzeit und Quelle). */
export function tripId(v: unknown): string | null {
	const s = String(v ?? '');
	return s.length > 0 && s.length <= 400 && !/[\u0000-\u001f]/.test(s) ? s : null;
}

/** Zeitpunkt im ISO-Format, normalisiert. */
export function isoTime(v: unknown): string | null {
	const s = String(v ?? '');
	if (s.length > 40) return null;
	const t = Date.parse(s);
	return Number.isFinite(t) ? new Date(t).toISOString() : null;
}
