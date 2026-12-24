<script lang="ts">
	import NotifySettings from '#lib/components/NotifySettings.svelte';
	import LineColorSettings from '#lib/components/LineColorSettings.svelte';
	import { version } from '$app/env';
	import { enhance } from '$app/forms';
	import RecoveryCodes from '#lib/components/RecoveryCodes.svelte';
	import PasskeyManager from '#lib/components/PasskeyManager.svelte';

	let { data, form } = $props();

	const options = [
		{ value: 'hell', label: 'Hell' },
		{ value: 'dunkel', label: 'Dunkel' },
		{ value: 'system', label: 'Wie das System' }
	] as const;

	const skinOptions = [
		{ value: 'w11', label: 'Windows 11', hint: 'schlicht, abgerundet' },
		{ value: 'metro', label: 'Metro', hint: 'flach, eckig, bunte Kacheln' },
		{ value: 'aero', label: 'Frutiger Aero', hint: 'Himmel, Glas, glänzende Knöpfe' }
	] as const;
	// svelte-ignore state_referenced_locally
	let skin = $state(data.skin);
	let skinForm: HTMLFormElement;
	function chooseSkin(value: string) {
		skin = value as typeof skin;
		document.documentElement.dataset.skin = value;
		skinForm.requestSubmit();
	}

	const mapOptions = [
		{ value: 'auto', label: 'Automatisch', hint: 'grau, passend zum Design' },
		{ value: 'hell', label: 'Hell', hint: 'hellgrau' },
		{ value: 'dunkel', label: 'Dunkel', hint: 'dunkelgrau' },
		{ value: 'farbig', label: 'Farbig', hint: 'normale OpenStreetMap-Karte' }
	] as const;
	let mapForm: HTMLFormElement;

	// svelte-ignore state_referenced_locally
	let theme = $state(data.theme);
	let themeForm: HTMLFormElement;
	let showDisable = $state(false);
	let backingUp = $state(false);
	let showRegenerate = $state(false);

	// Vorschau sofort umschalten, gespeichert wird per Formular.
	function choose(value: string) {
		theme = value as typeof theme;
		document.documentElement.dataset.theme = value;
		themeForm.requestSubmit();
	}

	const newCodes = $derived(form && 'codes' in form ? form.codes : null);
	const errorFor = (section: string) => (form && 'section' in form && form.section === section && 'message' in form ? form.message : null);
</script>

<svelte:head><title>Einstellungen – TrainTracking</title></svelte:head>

<h1>Einstellungen</h1>

{#if data.usedRecovery && data.totpEnabled}
	<div class="infobar" role="status">
		<span class="dot" aria-hidden="true">!</span>
		<div>
			<strong>Mit Wiederherstellungscode angemeldet</strong>
			<small>Noch {data.recoveryLeft} von 10 Codes übrig. Erzeuge bei Bedarf unten neue.</small>
		</div>
	</div>
{/if}

<section>
	<h2 class="section-title">Darstellung</h2>
	<form method="POST" action="?/design" bind:this={skinForm} use:enhance={() => async ({ update }) => update({ reset: false })}>
		<h3 class="sub-title first">Design</h3>
		<fieldset class="card options">
			<legend class="sr-only">Design</legend>
			{#each skinOptions as o (o.value)}
				<label class="option">
					<input type="radio" name="design" value={o.value} checked={skin === o.value} onchange={() => chooseSkin(o.value)} />
					<span>{o.label} <small>{o.hint}</small></span>
				</label>
			{/each}
		</fieldset>
		<noscript><button class="btn" type="submit">Speichern</button></noscript>
	</form>

	<form method="POST" action="?/theme" bind:this={themeForm} use:enhance={() => async ({ update }) => update({ reset: false })}>
		<h3 class="sub-title">Hell oder dunkel</h3>
		<fieldset class="card options">
			<legend class="sr-only">Hell oder dunkel</legend>
			{#each options as o (o.value)}
				<label class="option">
					<input type="radio" name="theme" value={o.value} checked={theme === o.value} onchange={() => choose(o.value)} />
					<span>{o.label}</span>
				</label>
			{/each}
		</fieldset>
		<noscript><button class="btn" type="submit">Speichern</button></noscript>
	</form>

	<form method="POST" action="?/karte" bind:this={mapForm} use:enhance={() => async ({ update }) => update({ reset: false, invalidateAll: true })}>
		<h3 class="sub-title">Karte</h3>
		<fieldset class="card options">
			<legend class="sr-only">Kartendarstellung</legend>
			{#each mapOptions as o (o.value)}
				<label class="option">
					<input type="radio" name="karte" value={o.value} checked={data.mapStyle === o.value} onchange={() => mapForm.requestSubmit()} />
					<span>{o.label} <small>{o.hint}</small></span>
				</label>
			{/each}
		</fieldset>
		<noscript><button class="btn" type="submit">Speichern</button></noscript>
	</form>

	<LineColorSettings colors={data.lineColors} />
</section>

<section>
	<h2 class="section-title">Daten</h2>
	<div class="card block">
		<div class="row">
			<div>
				<div class="value">Aus travelynx importieren</div>
				<div class="status">Bisherige Fahrten aus dem JSON-Export übernehmen</div>
			</div>
			<a class="btn" href="/einstellungen/import">Öffnen</a>
		</div>
		<div class="row sep">
			<div>
				<div class="value">Aus TrainTracking-Export importieren</div>
				<div class="status">Fahrten, Favoriten und Pläne aus einer JSON-Datei dieser App</div>
			</div>
			<a class="btn" href="/einstellungen/import#eigen">Öffnen</a>
		</div>
		<div class="row sep">
			<div>
				<div class="value">Exportieren</div>
				<div class="status">CSV für Excel/LibreOffice, JSON zum Wiederherstellen in TrainTracking. Ohne Passwort und Zugangsdaten.</div>
			</div>
			<span class="exp">
				<a class="btn" href="/einstellungen/export?format=csv" download data-sveltekit-reload>CSV</a>
				<a class="btn" href="/einstellungen/export?format=json" download data-sveltekit-reload>JSON</a>
			</span>
		</div>
	</div>
</section>

<section>
	<h2 class="section-title">Benachrichtigungen</h2>
	<NotifySettings devices={data.pushDevices} prefs={data.notifyPrefs} />
</section>

<section>
	<h2 class="section-title">System</h2>
	<div class="card block">
		<div class="row">
			<div>
				<div class="value">Protokoll</div>
				<div class="status">Was die App gerade tut: Echtzeit-Änderungen, Check-ins, Benachrichtigungen, Sicherungen, Fehler</div>
			</div>
			<a class="btn" href="/einstellungen/protokoll">Öffnen</a>
		</div>
		<div class="row sep">
			<div>
				<div class="value">Betreiber-Icons</div>
				<div class="status">Website je Verkehrsunternehmen prüfen oder selbst festlegen</div>
			</div>
			<a class="btn" href="/einstellungen/betreiber">Öffnen</a>
		</div>
	</div>
</section>

<section>
	<h2 class="section-title">Datensicherung</h2>
	<div class="card block">
		<div class="row">
			<div>
				<div class="value">{data.backups[0] ? `Letzte Sicherung: ${new Date(data.backups[0].createdAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin' })}` : 'Noch keine Sicherung'}</div>
				<div class="status">Täglich ab 3:30 Uhr automatisch, zusätzlich vor jedem Import. Ordner im Container: <code>{data.backupDir}</code></div>
			</div>
			<form method="POST" action="?/sichern" use:enhance={() => { backingUp = true; return async ({ update }) => { await update(); backingUp = false; }; }}>
				<button class="btn" type="submit" disabled={backingUp}>{backingUp ? 'Sichere …' : 'Jetzt sichern'}</button>
			</form>
		</div>
		{#if errorFor('sicherung')}<div class="infobar error" role="alert"><span class="dot">!</span><span>{errorFor('sicherung')}</span></div>{/if}
		{#if form && 'backup' in form && form.backup}<div class="infobar" role="status"><span class="dot" aria-hidden="true">✓</span><span>Gesichert: {form.backup}</span></div>{/if}
		{#if data.backups.length}
			<ul class="backups">
				{#each data.backups as b (b.name)}
					<li>
						<span>{new Date(b.createdAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Berlin' })}</span>
						<span class="kind">{b.kind === 'taeglich' ? 'täglich' : b.kind === 'manuell' ? 'manuell' : 'vor Import'}</span>
						<span class="size">{(b.size / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB</span>
					</li>
				{/each}
			</ul>
		{/if}
		<p class="hint-small">Die Sicherungen liegen nur auf dem Server und enthalten auch deine Zugangsdaten (verschlüsselt). Kopiere den Ordner regelmäßig auf ein anderes Gerät – eine Sicherung auf derselben Platte hilft nicht bei einem Plattendefekt.</p>
	</div>
</section>

<section>
	<h2 class="section-title">Sicherheit</h2>
	<div class="card block">
		<div class="row">
			<div>
				<div class="value">Zwei-Faktor (TOTP)</div>
				{#if data.totpEnabled}
					<div class="status ok">Aktiv · {data.recoveryLeft} Wiederherstellungscodes übrig</div>
				{:else}
					<div class="status">Nicht eingerichtet</div>
				{/if}
			</div>
			{#if !data.totpEnabled}
				<a class="btn primary" href="/einstellungen/zwei-faktor">Einrichten</a>
			{/if}
		</div>

		{#if form && 'disabled' in form && form.disabled}
			<div class="infobar" role="status"><span class="dot" aria-hidden="true">i</span><span>Zwei-Faktor wurde deaktiviert.</span></div>
		{/if}

		{#if data.totpEnabled}
			{#if newCodes}
				<RecoveryCodes codes={newCodes} />
			{/if}

			<div class="actions">
				<button class="btn" type="button" aria-expanded={showRegenerate} onclick={() => ((showRegenerate = !showRegenerate), (showDisable = false))}>
					Neue Wiederherstellungscodes
				</button>
				<button class="btn danger" type="button" aria-expanded={showDisable} onclick={() => ((showDisable = !showDisable), (showRegenerate = false))}>
					Deaktivieren
				</button>
			</div>

			{#if showRegenerate && !newCodes}
				<form method="POST" action="?/regenerate" class="sub" use:enhance={() => async ({ update }) => update({ reset: false })}>
					<p>Die bisherigen Codes werden ungültig. Zur Bestätigung den aktuellen Code aus der App eingeben.</p>
					{#if errorFor('regenerate')}<div class="infobar error" role="alert"><span class="dot">!</span><span>{errorFor('regenerate')}</span></div>{/if}
					<div class="field">
						<label for="rcode">Code aus der App</label>
						<input id="rcode" name="code" inputmode="numeric" autocomplete="one-time-code" required />
					</div>
					<button class="btn primary" type="submit">Neue Codes erzeugen</button>
				</form>
			{/if}

			{#if showDisable}
				<form method="POST" action="?/disable" class="sub" use:enhance={() => async ({ update }) => update({ reset: false })}>
					<p>Ohne Zwei-Faktor reicht wieder das Passwort zur Anmeldung. Bestätige mit Passwort und Code.</p>
					{#if errorFor('disable')}<div class="infobar error" role="alert"><span class="dot">!</span><span>{errorFor('disable')}</span></div>{/if}
					<div class="field">
						<label for="dpass">Passwort</label>
						<input id="dpass" name="password" type="password" autocomplete="current-password" required />
					</div>
					<div class="field">
						<label for="dcode">Code aus der App oder Wiederherstellungscode</label>
						<input id="dcode" name="code" autocomplete="one-time-code" required />
					</div>
					<button class="btn danger" type="submit">Zwei-Faktor deaktivieren</button>
				</form>
			{/if}
		{/if}
	</div>
	<div class="card block passkeys">
		<PasskeyManager passkeys={data.passkeys} totpEnabled={data.totpEnabled} />
	</div>
</section>

<section>
	<h2 class="section-title">Konto</h2>
	<div class="card block">
		<div class="row">
			<div>
				<div class="label">Angemeldet als</div>
				<div class="value">{data.user?.username}</div>
			</div>
			<form method="POST" action="/logout">
				<button class="btn danger" type="submit">Abmelden</button>
			</form>
		</div>
	</div>
</section>

<p class="ver">TrainTracking {version} · <a href="https://github.com/derschuldige4k-beep/traintracking" target="_blank" rel="noopener noreferrer">Quellcode</a> · Fahrplandaten: <a href="https://transitous.org/sources/" target="_blank" rel="noopener noreferrer">Transitous</a></p>

<style>
	.ver {
		margin: 4px 0 0;
		font-size: 12px;
		color: var(--fg2);
		text-align: center;
	}
	.sub-title {
		font-size: 13px;
		font-weight: 600;
		color: var(--fg2);
		margin: 14px 0 8px;
	}
	.row.sep {
		margin-top: 12px;
		padding-top: 12px;
		border-top: 1px solid var(--stroke);
	}
	.exp {
		display: flex;
		gap: 6px;
		flex: none;
	}
	.exp .btn {
		text-decoration: none;
		padding: 0 12px;
	}
	.backups {
		list-style: none;
		margin: 10px 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 13px;
		font-variant-numeric: tabular-nums;
	}
	.backups li {
		display: flex;
		gap: 10px;
	}
	.backups .kind {
		flex: 1;
		color: var(--fg2);
	}
	.backups .size {
		color: var(--fg2);
	}
	.hint-small {
		margin: 10px 0 0;
		font-size: 12px;
		color: var(--fg2);
	}
	code {
		font-size: 12px;
	}
	.sub-title.first {
		margin-top: 0;
	}
	.option small {
		color: var(--fg2);
		font-size: 12px;
		margin-left: 4px;
	}
	section {
		display: flex;
		flex-direction: column;
	}
	.options {
		margin: 0;
		padding: 4px;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.option {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 44px;
		padding: 0 10px;
		border-radius: var(--radius-sm);
		cursor: pointer;
	}
	.option:hover {
		background: var(--subtle);
	}
	.option input {
		width: 20px;
		height: 20px;
		accent-color: var(--accent);
		margin: 0;
	}
	.block {
		padding: 12px 14px;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.label,
	.status {
		font-size: 12px;
		color: var(--fg2);
	}
	.status.ok {
		color: var(--success);
		font-weight: 600;
	}
	.value {
		font-weight: 600;
	}
	.actions {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.actions .btn {
		flex: 1;
	}
	.sub {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding-top: 4px;
		border-top: 1px solid var(--stroke);
	}
	.sub p {
		margin: 8px 0 0;
		font-size: 13px;
		color: var(--fg2);
	}
	a.btn {
		text-decoration: none;
	}
	.passkeys {
		margin-top: 8px;
	}
</style>
