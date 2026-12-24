<script lang="ts">
	import { onMount } from 'svelte';
	// Kleines Website-Icon des Betreibers; verschwindet, wenn keins bekannt ist.
	// Nur im Browser gerendert: beim Server-Rendern hängt Svelte an Bilder mit Fehlerbehandlung ein
	// onerror-Attribut (Inline-Skript), und das blockiert die Content Security Policy.
	let { name, label = false, size = 14 }: { name: string | null | undefined; label?: boolean; size?: number } = $props();
	let failed = $state(false);
	let mounted = $state(false);
	onMount(() => (mounted = true));

	function watch(img: HTMLImageElement) {
		const fail = () => (failed = true);
		if (img.complete && img.naturalWidth === 0) fail();
		img.addEventListener('error', fail);
		return { destroy: () => img.removeEventListener('error', fail) };
	}
</script>

{#if mounted && name && !failed}
	<img
		class="op"
		src="/betreiber/icon?v=2&name={encodeURIComponent(name)}"
		alt={label ? name : ''}
		title={name}
		width={size}
		height={size}
		style="width:{size}px;height:{size}px"
		loading="lazy"
		decoding="async"
		use:watch
	/>
{/if}

<style>
	.op {
		width: 14px;
		height: 14px;
		border-radius: 3px;
		object-fit: contain;
		vertical-align: -2px;
		flex: none;
		margin-right: 4px;
	}
</style>
