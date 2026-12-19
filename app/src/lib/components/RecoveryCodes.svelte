<script lang="ts">
	let { codes }: { codes: string[] } = $props();
	let copied = $state(false);

	const text = $derived(
		`TrainTracking – Wiederherstellungscodes\nErstellt: ${new Date().toLocaleString('de-DE')}\nJeder Code funktioniert nur einmal.\n\n${codes.join('\n')}\n`
	);

	async function copy() {
		try {
			await navigator.clipboard.writeText(text);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			copied = false;
		}
	}

	function download() {
		const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
		const a = document.createElement('a');
		a.href = url;
		a.download = 'traintracking-wiederherstellungscodes.txt';
		a.click();
		URL.revokeObjectURL(url);
	}
</script>

<div class="infobar" role="status">
	<span class="dot" aria-hidden="true">!</span>
	<div>
		<strong>Jetzt sicher aufbewahren</strong>
		<small>Diese Codes werden nur einmal angezeigt. Mit jedem kommst du einmal ohne Authenticator-App hinein, z. B. in deinem Passwort-Manager speichern.</small>
	</div>
</div>

<ol class="card codes">
	{#each codes as c (c)}<li>{c}</li>{/each}
</ol>

<div class="actions">
	<button class="btn" type="button" onclick={copy}>{copied ? 'Kopiert ✓' : 'Kopieren'}</button>
	<button class="btn" type="button" onclick={download}>Als Datei speichern</button>
</div>

<style>
	.codes {
		margin: 0;
		padding: 14px 16px 14px 40px;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px 20px;
		font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
		font-size: 15px;
	}
	.codes li::marker {
		color: var(--fg2);
		font-size: 12px;
	}
	.actions {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.actions .btn {
		flex: 1;
	}
</style>
