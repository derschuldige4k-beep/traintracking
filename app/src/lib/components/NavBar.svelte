<script lang="ts">
	let { current }: { current: string } = $props();

	// "Karte" folgt in einem späteren Schritt.
	const items = [
		{ href: '/', label: 'Start', icon: 'home', ready: true },
		{ href: '/fahrten', label: 'Fahrten', icon: 'list', ready: true },
		{ href: '/karte', label: 'Karte', icon: 'map', ready: false },
		{ href: '/einstellungen', label: 'Einstellungen', icon: 'gear', ready: true }
	];

	// Pfad gehört zu einem Bereich, wenn er genau passt oder darunter liegt („/fahrt“ ≠ „/fahrten“).
	const under = (path: string, base: string) => path === base || path.startsWith(base + '/');
	const START = ['/abfahrten', '/fahrt', '/unterwegs'];
	const isActive = (href: string) => (href === '/' ? current === '/' || START.some((p) => under(current, p)) : under(current, href));
</script>

<nav aria-label="Hauptnavigation">
	{#each items as item (item.href)}
		{#if item.ready}
			<a href={item.href} aria-current={isActive(item.href) ? 'page' : undefined} class:active={isActive(item.href)}>
				{@render icon(item.icon)}
				<span>{item.label}</span>
				<i class="pill" aria-hidden="true"></i>
			</a>
		{:else}
			<span class="soon" aria-disabled="true" title="Folgt in einem späteren Schritt">
				{@render icon(item.icon)}
				<span>{item.label}</span>
				<i class="pill" aria-hidden="true"></i>
			</span>
		{/if}
	{/each}
</nav>

{#snippet icon(name: string)}
	<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
		{#if name === 'home'}
			<path d="M4 11 12 4l8 7v9a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z" />
		{:else if name === 'list'}
			<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
		{:else if name === 'map'}
			<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z" /><path d="M9 4v14M15 6v14" />
		{:else}
			<circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" />
		{/if}
	</svg>
{/snippet}

<style>
	nav {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		display: flex;
		justify-content: center;
		gap: 0;
		padding: 6px 8px calc(10px + env(safe-area-inset-bottom));
		background: var(--nav);
		backdrop-filter: blur(24px);
		-webkit-backdrop-filter: blur(24px);
		border-top: 1px solid var(--stroke);
	}
	nav > a,
	nav > span {
		flex: 1;
		max-width: 160px;
		min-height: 52px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 3px;
		font-size: 11px;
		color: var(--fg2);
		text-decoration: none;
	}
	nav > a.active {
		color: var(--fg);
		font-weight: 600;
	}
	nav > a.active :global(svg) {
		color: var(--accent);
	}
	.soon {
		opacity: 0.5;
	}
	.pill {
		width: 16px;
		height: 3px;
		border-radius: 2px;
	}
	a.active .pill {
		background: var(--accent);
	}
</style>
