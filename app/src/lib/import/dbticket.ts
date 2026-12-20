/*
  DB-Online-Ticket (PDF) auslesen: Tabelle „Ihre Reiseverbindung und Reservierung – Hinfahrt am …“.
  Läuft im Browser. Gelesen werden nur Halte, Zeiten, Gleise, Züge und Reservierungen –
  Name, Preis, Barcode und Ticketcode werden nicht ausgewertet.
*/

export type TextItem = { page: number; x: number; y: number; s: string };

export type TicketLeg = {
	label: string; // „Hinfahrt“, „Rückfahrt“, …
	seq: number;
	product: string; // „ICE 1272“
	from: string;
	to: string;
	depLocal: string; // „2027-01-22T09:23“ (Berliner Zeit)
	arrLocal: string;
	depTrack: string | null;
	arrTrack: string | null;
	reservation: string;
};

export type TicketParse = { legs: TicketLeg[]; orderNo: string | null; warnings: string[] };

const COLS = ['Halt', 'Datum', 'Zeit', 'Gleis', 'Produkte', 'Reservierung'] as const;
type Col = (typeof COLS)[number];

function rowsOf(items: TextItem[]): TextItem[][] {
	const rows: TextItem[][] = [];
	for (const it of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
		const r = rows.at(-1);
		if (r && Math.abs(r[0].y - it.y) <= 2.5) r.push(it);
		else rows.push([it]);
	}
	for (const r of rows) r.sort((a, b) => a.x - b.x);
	return rows;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function parseDbTicket(items: TextItem[]): TicketParse {
	const warnings: string[] = [];
	const all = items.map((i) => i.s).join(' ');
	const orderNo = /Auftragsnummer:?\s*(\d{6,20})/.exec(all)?.[1] ?? null;
	const legs: TicketLeg[] = [];

	for (const page of [...new Set(items.map((i) => i.page))]) {
		const rows = rowsOf(items.filter((i) => i.page === page));
		for (let r = 0; r < rows.length; r++) {
			const line = rows[r].map((i) => i.s).join(' ');
			const head = /Ihre Reiseverbindung(?: und Reservierung)?\s*-?\s*(.+?)\s+am\s+(\d{2})\.(\d{2})\.(\d{4})/.exec(line);
			if (!head) continue;
			const label = head[1].trim();
			const baseMonth = Number(head[3]);
			const baseYear = Number(head[4]);

			// Spaltenköpfe in einer der nächsten Zeilen suchen
			const hr = rows.slice(r + 1, r + 4).find((row) => row.some((i) => i.s.trim() === 'Halt') && row.some((i) => i.s.startsWith('Zeit')));
			if (!hr) {
				warnings.push(`Tabelle „${label}“ hat ein unbekanntes Format.`);
				continue;
			}
			const colX = new Map<Col, number>();
			for (const c of COLS) {
				const it = hr.find((i) => i.s.trim().startsWith(c));
				if (it) colX.set(c, it.x);
			}
			const starts = [...colX.entries()].sort((a, b) => a[1] - b[1]);
			const colOf = (x: number): Col => {
				let c: Col = starts[0][0];
				for (const [name, sx] of starts) if (x >= sx - 3) c = name;
				return c;
			};

			// Datenzeilen bis zur nächsten Überschrift
			const hIdx = rows.indexOf(hr);
			type Cell = Record<Col, string>;
			const data: Cell[] = [];
			for (let k = hIdx + 1; k < rows.length; k++) {
				const txt = rows[k].map((i) => i.s).join(' ');
				if (/Ihre Reiseverbindung|Ticketcode|Seite \d|Wichtige Nutzungshinweise/.test(txt)) break;
				const cell = Object.fromEntries(COLS.map((c) => [c, ''])) as Cell;
				for (const it of rows[k]) cell[colOf(it.x)] = (cell[colOf(it.x)] + ' ' + it.s).trim();
				if (!/(ab|an)\s*\d{1,2}:\d{2}/.test(cell.Zeit)) {
					// Fortsetzungszeile (umbrochener Halt-Name oder Hinweis)
					const prev = data.at(-1);
					if (prev) {
						if (cell.Halt) prev.Halt += ' ' + cell.Halt;
						// Reservierungen stehen bei der Abfahrt: Fortsetzung dort anhängen
						const lastDep = [...data].reverse().find((x) => /^ab/.test(x.Zeit));
						if (cell.Reservierung && lastDep) lastDep.Reservierung += ' ' + cell.Reservierung;
						continue;
					}
					if (data.length === 0 && !cell.Halt) continue;
					break;
				}
				data.push(cell);
			}

			const local = (date: string, time: string) => {
				const d = /(\d{1,2})\.(\d{1,2})\./.exec(date);
				const t = /(\d{1,2}):(\d{2})/.exec(time);
				if (!d || !t) return null;
				const month = Number(d[2]);
				const year = month < baseMonth - 6 ? baseYear + 1 : baseYear; // Jahreswechsel während der Reise
				return `${year}-${pad(month)}-${pad(Number(d[1]))}T${pad(Number(t[1]))}:${t[2]}`;
			};

			let seq = 0;
			for (let k = 0; k < data.length; k++) {
				const dep = data[k];
				if (!/^ab/.test(dep.Zeit)) continue;
				const arr = data.slice(k + 1).find((x) => /^an/.test(x.Zeit));
				if (!arr) {
					warnings.push(`Zu „${dep.Halt}“ fehlt die Ankunft.`);
					continue;
				}
				const depLocal = local(dep.Datum, dep.Zeit);
				const arrLocal = local(arr.Datum || dep.Datum, arr.Zeit);
				if (!depLocal || !arrLocal || !dep.Produkte) {
					warnings.push(`Abschnitt ab „${dep.Halt}“ ist unvollständig.`);
					continue;
				}
				legs.push({
					label,
					seq: seq++,
					product: dep.Produkte.replace(/\s+/g, ' ').trim(),
					from: dep.Halt.replace(/\s+/g, ' ').trim(),
					to: arr.Halt.replace(/\s+/g, ' ').trim(),
					depLocal,
					arrLocal,
					depTrack: dep.Gleis.trim() || null,
					arrTrack: arr.Gleis.trim() || null,
					// Hinweise können in die Ankunftszeile umbrechen
					reservation: `${dep.Reservierung} ${arr.Reservierung}`.replace(/\s+/g, ' ').replace(/,\s*$/, '').trim()
				});
			}
		}
	}
	if (!legs.length) warnings.push('Keine Verbindung gefunden. Tickets ohne feste Verbindung (z. B. Deutschlandticket, Flexpreis ohne Reiseplan) lassen sich nicht planen.');
	return { legs, orderNo, warnings };
}

/** Zug → Linie, Nummer und Verkehrsmittel („ICE 1272“ → ICE 1272 / 1272 / fern). */
export function productInfo(product: string): { line: string; number: string; category: string } {
	const p = product.trim();
	const number = /(\d{2,6})\)?\s*$/.exec(p)?.[1] ?? '';
	const word = p.split(/[\s\d]/)[0].toUpperCase();
	const category = ['ICE', 'IC', 'EC', 'ECE', 'NJ', 'EN', 'FLX', 'RJ', 'RJX', 'TGV', 'D'].includes(word)
		? 'fern'
		: word === 'S'
			? 'sbahn'
			: ['BUS', 'BSV'].includes(word)
				? 'bus'
				: ['STR', 'TRAM'].includes(word)
					? 'tram'
					: ['U', 'STB'].includes(word)
						? 'ubahn'
						: 'regio';
	return { line: p.slice(0, 40), number, category };
}
