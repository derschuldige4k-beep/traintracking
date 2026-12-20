<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { convertTravelynx } from '#lib/import/travelynx.ts';
	import { IMPORT_BATCH, type ImportTrip } from '#lib/import/types.ts';
	import { longDate } from '#lib/lines.ts';

	// ---- Eigener Export ----
	type Own = { trips: unknown[]; favorites: unknown[]; planned: unknown[]; exportedAt: string };
	let own = $state<Own | null>(null);
	let ownError = $state<string | null>(null);
	let ownRunning = $state(false);
	let ownDone = $state(0);
	let ownResult = $state<{ imported: number; duplicates: number; invalid: number; favorites: number; plans: number } | null>(null);

	async function pickOwn(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		own = null;
		ownError = null;
		ownResult = null;
		if (!file) return;
		try {
			const d = JSON.parse(await file.text());
			if (d?.format !== 'traintracking-export' || !Array.isArray(d.trips)) throw new Error('Das ist kein TrainTracking-Export.');
			if (d.version > 1) throw new Error('Der Export stammt aus einer neueren Version der App.');
			own = {
				trips: d.trips,
				favorites: Array.isArray(d.favorites) ? d.favorites : [],
				planned: Array.isArray(d.planned) ? d.planned.filter((p: { status?: string }) => p?.status !== 'erledigt') : [],
				exportedAt: String(d.exportedAt ?? '')
			};
		} catch (err) {
			ownError = err instanceof SyntaxError ? 'Die Datei ist kein gültiges JSON.' : (err as Error).message;
		}
	}

	async function runOwn() {
		if (!own) return;
		ownRunning = true;
		ownDone = 0;
		ownError = null;
		const sum = { imported: 0, duplicates: 0, invalid: 0, favorites: 0, plans: 0 };
		const post = async (body: object) => {
			const res = await fetch('/api/import/eigen', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
			if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? `Fehler ${res.status}`);
			const r = await res.json();
			for (const k of Object.keys(sum) as (keyof typeof sum)[]) sum[k] += r[k] ?? 0;
		};
		try {
			const b = await fetch('/api/sicherung', { method: 'POST' });
			if (!b.ok) throw new Error('Sicherung vor dem Import fehlgeschlagen');
			for (let i = 0; i < own.trips.length; i += IMPORT_BATCH) {
				await post({ trips: own.trips.slice(i, i + IMPORT_BATCH) });
				ownDone = Math.min(own.trips.length, i + IMPORT_BATCH);
			}
			if (own.favorites.length) await post({ favorites: own.favorites.slice(0, 200) });
			for (let i = 0; i < own.planned.length; i += 50) await post({ planned: own.planned.slice(i, i + 50) });
			ownResult = sum;
			own = null;
			await invalidateAll();
		} catch (err) {
			ownError = `Import abgebrochen: ${(err as Error).message}. Schon übertragene Fahrten bleiben gespeichert; ein erneuter Import überspringt sie.`;
			ownResult = sum;
		} finally {
			ownRunning = false;
		}
	}

	let { data, form } = $props();

	let trips = $state<ImportTrip[]>([]);
	let skipped = $state(0);
	let fileError = $state<string | null>(null);
	let reading = $state(false);
	let running = $state(false);
	let done = $state(0);
	let result = $state<{ imported: number; duplicates: number; invalid: number } | null>(null);
	let runError = $state<string | null>(null);

	const range = $derived.by(() => {
		if (!trips.length) return null;
		const ts = trips.map((t) => t.dep_scheduled).sort();
		return { from: ts[0], to: ts.at(-1)! };
	});

	async function pick(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = ''; // dieselbe Datei später nochmal wählbar
		trips = [];
		result = null;
		fileError = null;
		runError = null;
		if (!file) return;
		if (file.size > 200 * 1024 * 1024) {
			fileError = 'Die Datei ist zu groß.';
			return;
		}
		reading = true;
		try {
			// Umrechnung im Browser: Die große Datei verlässt dein Gerät nicht als Ganzes.
			const r = convertTravelynx(JSON.parse(await file.text()));
			trips = r.trips;
			skipped = r.skipped;
			if (!trips.length) fileError = 'In der Datei wurden keine Fahrten gefunden.';
		} catch (err) {
			fileError = err instanceof SyntaxError ? 'Die Datei ist kein gültiges JSON.' : (err as Error).message;
		} finally {
			reading = false;
		}
	}

	async function run() {
		running = true;
		done = 0;
		runError = null;
		const sum = { imported: 0, duplicates: 0, invalid: 0 };
		try {
			// Vorher eine Sicherung anlegen, damit sich ein missglückter Import zurückspielen lässt
			const b = await fetch('/api/sicherung', { method: 'POST' });
			if (!b.ok) throw new Error('Sicherung vor dem Import fehlgeschlagen');
			for (let i = 0; i < trips.length; i += IMPORT_BATCH) {
				const res = await fetch('/api/import/travelynx', {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ trips: trips.slice(i, i + IMPORT_BATCH) })
				});
				if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? `Fehler ${res.status}`);
				const r = await res.json();
				sum.imported += r.imported;
				sum.duplicates += r.duplicates;
				sum.invalid += r.invalid;
				done = Math.min(trips.length, i + IMPORT_BATCH);
			}
			result = sum;
			trips = [];
			await invalidateAll();
		} catch (err) {
			runError = `Import abgebrochen: ${(err as Error).message}. Schon übertragene Fahrten bleiben gespeichert; ein erneuter Import überspringt sie.`;
			result = sum;
		} finally {
			running = false;
		}
	}

	function confirmRemove(e: Event) {
		if (!confirm(`Alle ${data.imported} aus travelynx importierten Fahrten löschen? Deine anderen Fahrten bleiben erhalten.`)) e.preventDefault();
	}
</script>

<svelte:head><title>Import – TrainTracking</title></svelte:head>

<div class="head">
	<a class="iconbtn" href="/einstellungen" aria-label="Zurück">
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" /></svg>
	</a>
	<h1>Import</h1>
</div>

<h2 class="section-title">Aus travelynx</h2>
<section class="card block">
	<p>
		In travelynx unter <strong>Konto → Export</strong> die Fahrten als <strong>JSON</strong> herunterladen und hier auswählen. Die Datei wird in deinem Browser
		umgerechnet; an den Server gehen nur die Fahrten selbst.
	</p>
	<label class="file">
		<span class="btn">{reading ? 'Lese Datei …' : 'Datei auswählen'}</span>
		<input type="file" accept=".json,application/json" onchange={pick} disabled={reading || running} />
	</label>
	{#if fileError}<div class="infobar error" role="alert"><span class="dot">!</span><span>{fileError}</span></div>{/if}
</section>

{#if trips.length && range}
	<section class="card block">
		<h2 class="section-title">Gefunden</h2>
		<p>
			<strong>{trips.length} Fahrten</strong> vom {longDate(range.from)} bis {longDate(range.to)}.
			{#if skipped}{skipped} Einträge sind unvollständig und werden übersprungen.{/if}
		</p>
		<p class="hint">
			Fahrten, die schon importiert sind oder die du schon in TrainTracking hast (gleiche Abfahrt ±3 Minuten am selben Ort), werden übersprungen.
			Haltestellennamen bleiben wie in travelynx; in der Statistik werden nah beieinanderliegende Halte zusammengefasst.
		</p>
		{#if running}
			<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax={trips.length} aria-valuenow={done}>
				<span style="width:{(done / trips.length) * 100}%"></span>
			</div>
			<p class="hint">{done} von {trips.length} übertragen …</p>
		{:else}
			<button class="btn primary" type="button" onclick={run}>{trips.length} Fahrten importieren</button>
		{/if}
	</section>
{/if}

{#if runError}<div class="infobar error" role="alert"><span class="dot">!</span><span>{runError}</span></div>{/if}
{#if result}
	<div class="infobar" role="status">
		<span class="dot" aria-hidden="true">✓</span>
		<div>
			<strong>{result.imported} Fahrten importiert</strong>
			<small>
				{result.duplicates ? `${result.duplicates} übersprungen (schon vorhanden). ` : ''}{result.invalid ? `${result.invalid} ungültig. ` : ''}
				<a href="/fahrten?jahr=alle">Zu den Fahrten</a> · <a href="/karte?jahr=alle">Zur Karte</a>
			</small>
		</div>
	</div>
{/if}

{#if data.imported}
	<section class="card block">
		<h2 class="section-title">Import rückgängig machen</h2>
		<p>Aktuell sind <strong>{data.imported}</strong> Fahrten aus travelynx gespeichert.</p>
		<form method="POST" action="?/entfernen" use:enhance={() => async ({ update }) => { await update(); result = null; }}>
			<button class="btn danger" type="submit" onclick={confirmRemove}>Alle importierten Fahrten löschen</button>
		</form>
	</section>
{/if}
{#if form?.removed !== undefined}
	<div class="infobar" role="status"><span class="dot" aria-hidden="true">✓</span><span>{form.removed} importierte Fahrten gelöscht.</span></div>
{/if}

<h2 class="section-title" id="eigen">Aus TrainTracking-Export</h2>
<section class="card block">
	<p>JSON-Export dieser App auswählen (Einstellungen → Daten → Exportieren → JSON). Vorhandene Fahrten werden übersprungen; vorher wird automatisch gesichert.</p>
	<label class="file">
		<span class="btn">Datei auswählen</span>
		<input type="file" accept=".json,application/json" onchange={pickOwn} disabled={ownRunning} />
	</label>
	{#if ownError}<div class="infobar error" role="alert"><span class="dot">!</span><span>{ownError}</span></div>{/if}
	{#if own}
		<p><strong>{own.trips.length} Fahrten</strong>, {own.favorites.length} Favoriten und {own.planned.length} geplante Fahrten{own.exportedAt ? ` (Export vom ${longDate(own.exportedAt)})` : ''}.</p>
		{#if ownRunning}
			<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax={own.trips.length} aria-valuenow={ownDone}><span style="width:{(ownDone / Math.max(1, own.trips.length)) * 100}%"></span></div>
		{:else}
			<button class="btn primary" type="button" onclick={runOwn}>Importieren</button>
		{/if}
	{/if}
	{#if ownResult}
		<div class="infobar" role="status">
			<span class="dot" aria-hidden="true">✓</span>
			<div>
				<strong>{ownResult.imported} Fahrten importiert</strong>
				<small>{ownResult.duplicates} schon vorhanden{ownResult.invalid ? `, ${ownResult.invalid} ungültig` : ''} · {ownResult.favorites} Favoriten · {ownResult.plans} Pläne</small>
			</div>
		</div>
	{/if}
</section>

<style>
	.section-title {
		margin: 6px 0 -6px;
	}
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
	.block .section-title {
		margin: 0;
	}
	.hint {
		font-size: 12px !important;
		color: var(--fg2);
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
	.progress {
		width: 100%;
		height: 6px;
		border-radius: 3px;
		background: var(--subtle);
		overflow: hidden;
	}
	.progress span {
		display: block;
		height: 100%;
		background: var(--accent);
		transition: width 0.2s;
	}
</style>
