<script lang="ts">
	import { goto } from '$app/navigation';
	import LineBadge from '#lib/components/LineBadge.svelte';
	import { berlinToIso } from '#lib/berlin.ts';
	import { parseDbTicket, productInfo, type TextItem, type TicketLeg } from '#lib/import/dbticket.ts';
	import { dayLabel, hm } from '#lib/lines.ts';

	let legs = $state<(TicketLeg & { ref: string; dep: string; arr: string })[]>([]);
	let warnings = $state<string[]>([]);
	let error = $state<string | null>(null);
	let reading = $state(false);
	let saving = $state(false);

	async function sha256(text: string) {
		const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
		return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
	}

	/** PDF im Browser lesen: nur Textpositionen, keine Bilder, keine Skripte aus dem PDF. */
	async function readPdf(file: File): Promise<TextItem[]> {
		const pdfjs = await import('pdfjs-dist');
		pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
		const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), disableFontFace: true, enableXfa: false, verbosity: 0 });
		const doc = await task.promise;
		const items: TextItem[] = [];
		for (let p = 1; p <= Math.min(doc.numPages, 10); p++) {
			const page = await doc.getPage(p);
			const vp = page.getViewport({ scale: 1 });
			const tc = await page.getTextContent();
			for (const it of tc.items) if ('str' in it && it.str.trim()) items.push({ page: p, x: it.transform[4], y: vp.height - it.transform[5], s: it.str });
		}
		await task.destroy();
		return items;
	}

	async function pick(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		legs = [];
		warnings = [];
		error = null;
		if (!file) return;
		if (file.size > 20 * 1024 * 1024) {
			error = 'Die Datei ist zu groß.';
			return;
		}
		reading = true;
		try {
			const r = parseDbTicket(await readPdf(file));
			warnings = r.warnings;
			// Auftragsnummer nur als Prüfwert (Hash) verwenden, damit dasselbe Ticket nicht doppelt importiert wird
			legs = await Promise.all(
				r.legs.map(async (l) => ({
					...l,
					ref: await sha256(`${r.orderNo ?? ''}|${l.label}|${l.seq}|${l.depLocal}|${l.product}|${l.from}`),
					dep: berlinToIso(l.depLocal) ?? '',
					arr: berlinToIso(l.arrLocal) ?? ''
				}))
			);
		} catch (err) {
			error = `Das PDF konnte nicht gelesen werden (${(err as Error).message}).`;
		} finally {
			reading = false;
		}
	}

	async function save() {
		saving = true;
		error = null;
		const plans = legs.map((l) => ({
			ref: l.ref,
			label: l.label,
			seq: l.seq,
			...productInfo(l.product),
			from_name: l.from,
			to_name: l.to,
			dep_scheduled: l.dep,
			arr_scheduled: l.arr,
			dep_track: l.depTrack,
			arr_track: l.arrTrack,
			reservation: l.reservation
		}));
		const res = await fetch('/api/geplant', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ plans }) });
		const r = await res.json().catch(() => null);
		saving = false;
		if (!res.ok || !r) {
			error = r?.message ?? `Speichern fehlgeschlagen (${res.status}).`;
			return;
		}
		const msg = `${r.added} ${r.added === 1 ? 'Fahrt' : 'Fahrten'} geplant${r.duplicates ? `, ${r.duplicates} waren schon vorhanden` : ''}.`;
		goto(`/fahrten?ansicht=geplant&importiert=${encodeURIComponent(msg)}`);
	}
</script>

<svelte:head><title>Ticket importieren – TrainTracking</title></svelte:head>

<div class="head">
	<a class="iconbtn" href="/fahrten?ansicht=geplant" aria-label="Zurück">
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" /></svg>
	</a>
	<h1>Ticket importieren</h1>
</div>

<section class="card block">
	<p>
		DB-Online-Ticket als PDF auswählen. Es wird <strong>nur in deinem Browser</strong> gelesen. An den Server gehen nur Verbindung, Zeiten, Gleise und
		Reservierung; Name, Preis, Barcode und Auftragsnummer nicht. Das PDF wird nicht gespeichert.
	</p>
	<label class="file">
		<span class="btn">{reading ? 'Lese Ticket …' : 'PDF auswählen'}</span>
		<input type="file" accept=".pdf,application/pdf" onchange={pick} disabled={reading || saving} />
	</label>
	{#if error}<div class="infobar error" role="alert"><span class="dot">!</span><span>{error}</span></div>{/if}
	{#each warnings as w (w)}<div class="infobar error" role="status"><span class="dot">!</span><span>{w}</span></div>{/each}
</section>

{#if legs.length}
	<section>
		<h2 class="section-title">Gefundene Fahrten</h2>
		<ul class="card list">
			{#each legs as l (l.ref)}
				{@const pi = productInfo(l.product)}
				<li>
					<span class="date"><span>{dayLabel(l.dep)}</span><small>{hm(l.dep)}–{hm(l.arr)}</small></span>
					<LineBadge line={pi.line} category={pi.category} />
					<span class="route">
						<span class="stations">{l.from} → {l.to}</span>
						<small>{[l.label, l.depTrack ? `Gl. ${l.depTrack}` : '', l.reservation].filter(Boolean).join(' · ')}</small>
					</span>
				</li>
			{/each}
		</ul>
	</section>
	<button class="btn primary" type="button" onclick={save} disabled={saving}>{saving ? 'Speichere …' : `${legs.length} ${legs.length === 1 ? 'Fahrt' : 'Fahrten'} planen`}</button>
{/if}

<style>
	.head {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.head h1 {
		font-size: 22px;
	}
	.iconbtn {
		width: 44px;
		height: 44px;
		flex: none;
		border-radius: var(--radius-sm);
		color: var(--fg);
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.block {
		padding: 14px;
		display: flex;
		flex-direction: column;
		gap: 10px;
		align-items: flex-start;
	}
	.block p {
		margin: 0;
		font-size: 14px;
	}
	.file {
		position: relative;
	}
	.file input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 4px;
	}
	.list li {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 10px;
	}
	.date {
		width: 82px;
		flex: none;
		display: flex;
		flex-direction: column;
		font-size: 14px;
		font-weight: 600;
	}
	.date small,
	.route small {
		font-size: 12px;
		font-weight: 400;
		color: var(--fg2);
	}
	.route {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.stations {
		overflow-wrap: break-word;
	}
</style>
