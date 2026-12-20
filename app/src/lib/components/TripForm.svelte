<script lang="ts">
	import { enhance } from '$app/forms';
	import { CATEGORIES } from '#lib/lines.ts';

	// Formular für „Fahrt bearbeiten“ und „Fahrt von Hand eintragen“. Zeiten in Berliner Ortszeit.
	type Values = Record<string, string>;
	let { values, action = '', submitLabel, error = null }: { values: Values; action?: string; submitLabel: string; error?: string | null } = $props();
	let busy = $state(false);
	// svelte-ignore state_referenced_locally
	const v = $state({ ...values });

	// „Tatsächlich“ beim ersten Antippen mit der Planzeit vorbelegen, damit nur die Uhrzeit geändert werden muss.
	// Unangetastet bleibt das Feld leer (= keine Echtzeit). Direkt am Element setzen, damit der Picker den Wert schon sieht.
	function prefill(e: Event, actual: 'dep_actual' | 'arr_actual', planned: 'dep_scheduled' | 'arr_scheduled') {
		const el = e.currentTarget as HTMLInputElement;
		if (!v[actual] && v[planned]) {
			el.value = v[planned];
			v[actual] = v[planned];
		}
	}
</script>

<form
	method="POST"
	{action}
	class="tripform"
	use:enhance={() => {
		busy = true;
		return async ({ update }) => {
			await update({ reset: false });
			busy = false;
		};
	}}
>
	{#if error}
		<div class="infobar error" role="alert"><span class="dot">!</span><span>{error}</span></div>
	{/if}

	<fieldset class="card">
		<legend>Verbindung</legend>
		<div class="grid">
			<div class="field"><label for="line">Linie *</label><input id="line" name="line" required maxlength="40" bind:value={v.line} placeholder="z. B. MEX12" /></div>
			<div class="field">
				<label for="category">Verkehrsmittel *</label>
				<select id="category" name="category" required bind:value={v.category}>
					{#each CATEGORIES as c (c.id)}<option value={c.id}>{c.label}</option>{/each}
				</select>
			</div>
			<div class="field"><label for="number">Zugnummer</label><input id="number" name="number" maxlength="20" bind:value={v.number} inputmode="numeric" /></div>
			<div class="field"><label for="agency">Betreiber</label><input id="agency" name="agency" maxlength="80" bind:value={v.agency} /></div>
		</div>
	</fieldset>

	<fieldset class="card">
		<legend>Start</legend>
		<div class="field"><label for="from_name">Halt *</label><input id="from_name" name="from_name" required maxlength="120" bind:value={v.from_name} /></div>
		<div class="grid times">
			<div class="field"><label for="dep_scheduled">Abfahrt laut Plan *</label><input id="dep_scheduled" name="dep_scheduled" type="datetime-local" required bind:value={v.dep_scheduled} /></div>
			<div class="field">
				<span class="lab"><label for="dep_actual">Tatsächlich</label>{#if v.dep_actual}<button type="button" class="clear" onclick={() => (v.dep_actual = '')}>leeren</button>{/if}</span>
				<input id="dep_actual" name="dep_actual" type="datetime-local" bind:value={v.dep_actual} onpointerdown={(e) => prefill(e, 'dep_actual', 'dep_scheduled')} onfocus={(e) => prefill(e, 'dep_actual', 'dep_scheduled')} />
			</div>
		</div>
		<div class="field short"><label for="dep_track">Gleis/Steig</label><input id="dep_track" name="dep_track" maxlength="10" bind:value={v.dep_track} /></div>
	</fieldset>

	<fieldset class="card">
		<legend>Ziel</legend>
		<div class="field"><label for="to_name">Halt *</label><input id="to_name" name="to_name" required maxlength="120" bind:value={v.to_name} /></div>
		<div class="grid times">
			<div class="field"><label for="arr_scheduled">Ankunft laut Plan *</label><input id="arr_scheduled" name="arr_scheduled" type="datetime-local" required bind:value={v.arr_scheduled} /></div>
			<div class="field">
				<span class="lab"><label for="arr_actual">Tatsächlich</label>{#if v.arr_actual}<button type="button" class="clear" onclick={() => (v.arr_actual = '')}>leeren</button>{/if}</span>
				<input id="arr_actual" name="arr_actual" type="datetime-local" bind:value={v.arr_actual} onpointerdown={(e) => prefill(e, 'arr_actual', 'arr_scheduled')} onfocus={(e) => prefill(e, 'arr_actual', 'arr_scheduled')} />
			</div>
		</div>
		<div class="field short"><label for="arr_track">Gleis/Steig</label><input id="arr_track" name="arr_track" maxlength="10" bind:value={v.arr_track} /></div>
	</fieldset>

	<fieldset class="card">
		<legend>Weitere Angaben</legend>
		<div class="grid">
			<div class="field"><label for="km">Strecke (km)</label><input id="km" name="km" inputmode="decimal" maxlength="12" bind:value={v.km} /></div>
			<div class="field"><label for="direction">Richtung</label><input id="direction" name="direction" maxlength="120" bind:value={v.direction} placeholder="Endhalt der Linie" /></div>
		</div>
		<div class="field"><label for="note">Notiz</label><textarea id="note" name="note" rows="3" maxlength="1000" bind:value={v.note}></textarea></div>
		<span class="hint">„Tatsächlich“ übernimmt beim Antippen die Planzeit. Leer lassen, wenn keine Echtzeit bekannt ist; dann zählt die Fahrt nicht zur Pünktlichkeit.</span>
	</fieldset>

	<button class="btn primary" type="submit" disabled={busy}>{busy ? 'Speichere …' : submitLabel}</button>
</form>

<style>
	.tripform {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	fieldset {
		margin: 0;
		padding: 12px 14px 14px;
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-width: 0;
	}
	legend {
		float: left;
		width: 100%;
		padding: 0;
		font-size: 14px;
		font-weight: 600;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 12px;
	}
	@media (max-width: 520px) {
		.times {
			grid-template-columns: 1fr;
		}
	}
	.lab {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 8px;
	}
	.lab label {
		font-size: 14px;
		font-weight: 600;
	}
	.clear {
		border: 0;
		background: none;
		padding: 0;
		color: var(--accent);
		font: inherit;
		font-size: 13px;
		cursor: pointer;
	}
	.short {
		max-width: 50%;
	}
	.hint {
		font-size: 12px;
		color: var(--fg2);
	}
</style>
