<script lang="ts">
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { LINE_GROUPS, textOn, type LineColors, type LineGroup } from '#lib/lines.ts';

	let { colors }: { colors: LineColors } = $props();

	// Lokale Kopie für die Vorschau beim Ziehen im Farbwähler; nach dem Speichern kommen die Werte vom Server.
	const current = () => Object.fromEntries(LINE_GROUPS.map((g) => [g.id, colors[g.id] ?? g.color.toLowerCase()])) as Record<LineGroup, string>;
	let local = $state(current());
	$effect(() => {
		local = current();
	});

	let form: HTMLFormElement;
	const isDefault = (id: LineGroup) => local[id].toLowerCase() === LINE_GROUPS.find((g) => g.id === id)!.color.toLowerCase();
	const anyChanged = $derived(LINE_GROUPS.some((g) => !isDefault(g.id)));

	async function reset(id?: LineGroup) {
		for (const g of LINE_GROUPS) if (!id || g.id === id) local[g.id] = g.color.toLowerCase();
		await tick();
		form.requestSubmit();
	}
</script>

<form method="POST" action="?/linienfarben" bind:this={form} use:enhance={() => async ({ update }) => update({ reset: false, invalidateAll: true })}>
	<h3 class="sub-title">Linienfarben</h3>
	<div class="card colors">
		{#each LINE_GROUPS as g (g.id)}
			<div class="crow">
				<span class="badge" style="background:{local[g.id]};color:{textOn(local[g.id])}">{g.example}</span>
				<label class="cname" for="lc-{g.id}"><strong>{g.label}</strong><small>{g.hint}</small></label>
				{#if !isDefault(g.id)}
					<button class="reset" type="button" onclick={() => reset(g.id)} aria-label="{g.label}: Standardfarbe wiederherstellen" title="Standardfarbe">
						<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.34-5.66M4 4v5h5" /></svg>
					</button>
				{/if}
				<input id="lc-{g.id}" type="color" name="c_{g.id}" bind:value={local[g.id]} onchange={() => form.requestSubmit()} />
			</div>
		{/each}
	</div>
	<div class="foot">
		<small>Die Schriftfarbe auf dem Linienzeichen passt sich automatisch an. Gilt auch für die Strecken auf den Karten.</small>
		{#if anyChanged}<button class="btn" type="button" onclick={() => reset()}>Alle zurücksetzen</button>{/if}
	</div>
	<noscript><button class="btn" type="submit">Speichern</button></noscript>
</form>

<style>
	.sub-title {
		font-size: 13px;
		font-weight: 600;
		color: var(--fg2);
		margin: 14px 0 8px;
	}
	.colors {
		padding: 4px 0;
	}
	.crow {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 6px 14px;
		min-height: 48px;
	}
	.crow + .crow {
		border-top: 1px solid var(--stroke);
	}
	.badge {
		flex: none;
		min-width: 54px;
		height: 22px;
		padding: 0 6px;
		border-radius: var(--radius-xs);
		font-size: 12px;
		font-weight: 600;
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}
	.cname {
		flex: 1;
		display: flex;
		flex-direction: column;
		min-width: 0;
		cursor: pointer;
	}
	.cname strong {
		font-size: 14px;
		font-weight: 600;
	}
	.cname small {
		font-size: 12px;
		color: var(--fg2);
	}
	input[type='color'] {
		flex: none;
		width: 44px;
		height: 32px;
		padding: 2px;
		border: 1px solid var(--ctrl-stroke);
		border-radius: var(--radius-sm);
		background: var(--ctrl);
		cursor: pointer;
	}
	.reset {
		all: unset;
		width: 32px;
		height: 32px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: var(--radius-sm);
		color: var(--fg2);
		cursor: pointer;
	}
	.reset:hover {
		color: var(--fg);
		background: var(--subtle);
	}
	.reset:focus-visible {
		outline: 2px solid var(--accent);
	}
	.foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-top: 8px;
	}
	.foot small {
		color: var(--fg2);
		font-size: 12px;
	}
	.foot .btn {
		flex: none;
	}
</style>
