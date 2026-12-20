// Einheitliches Format für importierte Fahrten (Browser rechnet um, Server prüft).
export type ImportTrip = {
	ext_id: string; // Kennung in der Quelle, z. B. travelynx-ID
	line: string;
	number: string;
	category: string;
	agency: string;
	direction: string;
	from_name: string;
	to_name: string;
	from_lat: number | null;
	from_lon: number | null;
	to_lat: number | null;
	to_lon: number | null;
	dep_scheduled: string; // ISO UTC
	dep_actual: string | null;
	arr_scheduled: string;
	arr_actual: string | null;
	dep_track: string | null;
	arr_track: string | null;
	distance_m: number | null;
	geometry: string | null; // Polyline, Genauigkeit 5
	note: string;
};

export const IMPORT_BATCH = 40;
