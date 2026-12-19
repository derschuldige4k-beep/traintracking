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
