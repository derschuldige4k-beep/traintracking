<script lang="ts">
	import { onMount } from 'svelte';
	import { CATEGORIES, longDate } from '#lib/lines.ts';

	let { data } = $props();
	const w = $derived(data.w);

	const nf = (n: number, d = 0) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: d, minimumFractionDigits: d }).format(n);
	const catLabel = (id: string) => CATEGORIES.find((c) => c.id === id)?.label ?? id;
	const date = (iso: string) => new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', timeZone: 'Europe/Berlin' });

	type Card = { bg: string; dark?: boolean; kicker: string; big: string; unit?: string; text: string; sub?: string };

	// Eine Aussage pro Karte, große Zahl, ein Vergleich
	const cards = $derived.by<Card[]>(() => {
		const c: Card[] = [];
		c.push({ bg: 'linear-gradient(160deg,#1e3c72,#2a5298)', kicker: `Dein Jahr ${w.year}`, big: nf(w.count), unit: w.count === 1 ? 'Fahrt' : 'Fahrten', text: `An ${nf(w.days)} Tagen warst du unterwegs.`, sub: w.streak > 2 ? `Längste Serie: ${w.streak} Tage am Stück.` : undefined });
		if (w.km > 0) {
			const earth = w.km / 40075;
			c.push({
				bg: 'linear-gradient(160deg,#11998e,#38ef7d)',
				kicker: 'Strecke',
				big: nf(w.km),
				unit: 'km',
				text: earth >= 1 ? `Das ist ${nf(earth, 1)}-mal um die Erde.` : `Das sind ${nf(Math.round(earth * 100))} % einer Erdumrundung.`,
				sub: `Im Schnitt ${nf(w.km / w.count, 1)} km pro Fahrt.`
			});
		}
		if (w.minutes > 0) {
			const h = w.minutes / 60;
			c.push({ bg: 'linear-gradient(160deg,#8e2de2,#4a00e0)', kicker: 'Zeit unterwegs', big: nf(h), unit: 'Stunden', text: h >= 24 ? `Mehr als ${nf(Math.floor(h / 24))} volle Tage in Bahn und Bus.` : 'in Bahn und Bus.', sub: `Genug Zeit für ${nf(Math.floor(h / 2))} Spielfilme.` });
		}
		if (w.topLines.length) {
			const [a, b, cc] = w.topLines;
			c.push({ bg: `linear-gradient(160deg,${a.color},#111)`, kicker: 'Deine Linie des Jahres', big: a.line, text: `${nf(a.count)}-mal bist du mitgefahren.`, sub: [b, cc].filter(Boolean).map((x) => `${x.line} (${x.count}×)`).join(' · ') || undefined });
		}
		if (w.topStation) {
			c.push({ bg: 'linear-gradient(160deg,#ee0979,#ff6a00)', kicker: 'Dein Bahnhof des Jahres', big: w.topStation.name, text: `${nf(w.topStation.count)}-mal Start oder Ziel.`, sub: `Insgesamt ${nf(w.stations)} verschiedene Halte${w.newStations ? `, davon ${nf(w.newStations)} zum ersten Mal` : ''}.` });
		}
		if (w.punctual !== null) {
			const games = w.delayMinutes / 90;
			c.push({
				bg: 'linear-gradient(160deg,#f7971e,#ffd200)',
				dark: true,
				kicker: 'Pünktlichkeit',
				big: `${w.punctual} %`,
				text: 'deiner Fahrten kamen pünktlich an (weniger als 6 Minuten zu spät).',
				sub: w.delayMinutes > 0 ? `Zusammen ${nf(w.delayMinutes)} Minuten Verspätung – so lang wie ${nf(games, games < 10 ? 1 : 0)} Fußballspiele.` : undefined
			});
		}
		if (w.maxDelay && w.maxDelay.value >= 10) {
			c.push({ bg: 'linear-gradient(160deg,#c94b4b,#4b134f)', kicker: 'Größte Geduldsprobe', big: `+${w.maxDelay.value}`, unit: 'Minuten', text: `${w.maxDelay.line} von ${w.maxDelay.from} nach ${w.maxDelay.to}`, sub: `am ${date(w.maxDelay.date)}.` });
		}
		if (w.longest) {
			c.push({ bg: 'linear-gradient(160deg,#00b4db,#0083b0)', kicker: 'Weiteste Fahrt', big: nf(w.longest.value), unit: 'km', text: `${w.longest.line} von ${w.longest.from} nach ${w.longest.to}`, sub: `am ${date(w.longest.date)}.` });
		}
		if (w.month && w.weekday) {
			c.push({ bg: 'linear-gradient(160deg,#0f2027,#2c5364)', kicker: 'Am fleißigsten', big: w.month.name, text: `${nf(w.month.count)} Fahrten in einem Monat.`, sub: `Dein Lieblingstag: ${w.weekday.name} (${nf(w.weekday.count)} Fahrten).` });
		}
		if (w.earliest && w.latest && w.earliest.id !== w.latest.id) {
			c.push({ bg: 'linear-gradient(160deg,#141e30,#243b55)', kicker: 'Frühaufsteher & Nachteule', big: `${w.earliest.time} · ${w.latest.time}`, text: `Früheste Abfahrt: ${w.earliest.line} ab ${w.earliest.from}.`, sub: `Späteste: ${w.latest.line} ab ${w.latest.from}.` });
		}
		if (w.mix.length > 1) {
			c.push({ bg: 'linear-gradient(160deg,#355c7d,#6c5b7b,#c06c84)', kicker: 'Dein Mix', big: `${w.mix[0].share} %`, unit: catLabel(w.mix[0].category), text: w.mix.slice(1, 4).map((m) => `${catLabel(m.category)} ${m.share} %`).join(' · ') });
		}
		return c;
	});

	// ---- Wischen ----
	let track = $state<HTMLDivElement>();
	let index = $state(0);
	const total = $derived(cards.length + 1); // + Teilen-Karte
	function go(i: number) {
		index = Math.max(0, Math.min(total - 1, i));
		track?.scrollTo({ left: index * track.clientWidth, behavior: 'smooth' });
	}
	function onScroll() {
		if (track) index = Math.round(track.scrollLeft / track.clientWidth);
	}
	onMount(() => {
		const key = (e: KeyboardEvent) => {
			if (e.key === 'ArrowRight') go(index + 1);
			if (e.key === 'ArrowLeft') go(index - 1);
		};
		addEventListener('keydown', key);
		return () => removeEventListener('keydown', key);
	});

	// ---- Teilen-Bild (entsteht nur auf dem Gerät) ----
	let withStation = $state(false);
	let imgUrl = $state<string | null>(null);
	let shareError = $state<string | null>(null);
	async function makeImage(): Promise<Blob> {
		const W = 1080;
		const H = 1350;
		const cv = document.createElement('canvas');
		cv.width = W;
		cv.height = H;
		const g = cv.getContext('2d')!;
		const grad = g.createLinearGradient(0, 0, W * 0.6, H);
		grad.addColorStop(0, '#1e3c72');
		grad.addColorStop(1, '#2a5298');
		g.fillStyle = grad;
		g.fillRect(0, 0, W, H);
		const font = (w: number, s: number) => `${w} ${s}px "Segoe UI", system-ui, -apple-system, Roboto, sans-serif`;
		g.fillStyle = '#ffffff';
		g.font = font(600, 44);
		g.fillText('TrainTracking', 80, 120);
		g.font = font(700, 96);
		g.fillText(`Mein Jahr ${w.year}`, 80, 250);
		const rows: [string, string][] = [
			[nf(w.count), w.count === 1 ? 'Fahrt' : 'Fahrten'],
			[`${nf(w.km)} km`, 'unterwegs'],
			[`${nf(Math.round(w.minutes / 60))} Std.`, 'in Bahn und Bus']
		];
		if (w.topLines[0]) rows.push([w.topLines[0].line, `Linie des Jahres (${w.topLines[0].count}×)`]);
		if (w.punctual !== null) rows.push([`${w.punctual} %`, 'pünktlich angekommen']);
		if (withStation && w.topStation) rows.push([w.topStation.name, 'Bahnhof des Jahres']);
		let y = 420;
		for (const [big, small] of rows) {
			g.font = font(700, big.length > 14 ? 64 : 88);
			g.fillText(big, 80, y);
			g.font = font(400, 40);
			g.globalAlpha = 0.85;
			g.fillText(small, 80, y + 54);
			g.globalAlpha = 1;
			y += 160;
		}
		return new Promise((res) => cv.toBlob((b) => res(b!), 'image/png'));
	}
	async function share() {
		shareError = null;
		const blob = await makeImage();
		const file = new File([blob], `traintracking-${w.year}.png`, { type: 'image/png' });
		if (navigator.canShare?.({ files: [file] })) {
			try {
				await navigator.share({ files: [file], title: `Mein Jahr ${w.year}` });
				return;
			} catch (e) {
				if ((e as Error).name === 'AbortError') return;
			}
		}
		if (imgUrl) URL.revokeObjectURL(imgUrl);
		imgUrl = URL.createObjectURL(blob);
	}
</script>

<svelte:head><title>Dein Jahr {w.year} – TrainTracking</title></svelte:head>

<div class="wrap">
	<div class="top">
		<a class="close" href="/fahrten?ansicht=statistik&jahr={w.year}" aria-label="Schließen">
			<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
		</a>
		<div class="dots" aria-hidden="true">
			{#each Array(total) as _, i (i)}<span class:on={i <= index}></span>{/each}
		</div>
	</div>

	<div class="track" bind:this={track} onscroll={onScroll} role="region" aria-roledescription="Karussell" aria-label="Jahresrückblick {w.year}">
		{#each cards as c, i (i)}
			<section class="slide" class:dark={c.dark} style="background:{c.bg}" aria-label="{i + 1} von {total}">
				<span class="kicker">{c.kicker}</span>
				<span class="big" class:long={c.big.length > 12}>{c.big}{#if c.unit}<small>{c.unit}</small>{/if}</span>
				<p class="text">{c.text}</p>
				{#if c.sub}<p class="sub">{c.sub}</p>{/if}
			</section>
		{/each}
		<section class="slide share" style="background:linear-gradient(160deg,#1e3c72,#2a5298)" aria-label="Teilen">
			<span class="kicker">Das war {w.year}</span>
			<span class="big long">Teilen?</span>
			<p class="text">Das Bild entsteht auf deinem Gerät. Es zeigt nur Zahlen, keine Strecken.</p>
			<label class="check"><input type="checkbox" bind:checked={withStation} /> Bahnhof des Jahres zeigen</label>
			<button class="btn primary" type="button" onclick={share}>Bild erstellen</button>
			{#if imgUrl}<a class="btn" href={imgUrl} download="traintracking-{w.year}.png">Bild herunterladen</a>{/if}
			{#if shareError}<p class="sub">{shareError}</p>{/if}
		</section>
	</div>

	<div class="nav">
		<button class="btn" type="button" onclick={() => go(index - 1)} disabled={index === 0} aria-label="Zurück">‹</button>
		<span>{index + 1} / {total}</span>
		<button class="btn" type="button" onclick={() => go(index + 1)} disabled={index === total - 1} aria-label="Weiter">›</button>
	</div>
</div>

<style>
	.wrap {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.top {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.close {
		width: 40px;
		height: 40px;
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--fg);
		border-radius: var(--radius-sm);
	}
	.dots {
		flex: 1;
		display: flex;
		gap: 4px;
	}
	.dots span {
		flex: 1;
		height: 4px;
		border-radius: 2px;
		background: var(--subtle);
	}
	.dots span.on {
		background: var(--accent);
	}
	.track {
		display: flex;
		overflow-x: auto;
		scroll-snap-type: x mandatory;
		scrollbar-width: none;
		border-radius: var(--radius);
		height: min(68vh, 620px);
	}
	.track::-webkit-scrollbar {
		display: none;
	}
	.slide {
		flex: 0 0 100%;
		scroll-snap-align: start;
		padding: 28px 24px;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 12px;
		color: #ffffff;
		text-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
	}
	.slide.dark {
		color: #1a1a1a;
		text-shadow: none;
	}
	.kicker {
		font-size: 15px;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		opacity: 0.85;
	}
	.big {
		font-size: 72px;
		font-weight: 700;
		line-height: 1.02;
		overflow-wrap: break-word;
		hyphens: auto;
		display: flex;
		flex-direction: column;
	}
	.big.long {
		font-size: 44px;
	}
	.big small {
		font-size: 24px;
		font-weight: 600;
		opacity: 0.9;
	}
	.text {
		margin: 0;
		font-size: 20px;
		line-height: 1.3;
	}
	.sub {
		margin: 0;
		font-size: 15px;
		opacity: 0.85;
	}
	.share .btn {
		align-self: flex-start;
		text-shadow: none;
		text-decoration: none;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 15px;
	}
	.check input {
		width: 18px;
		height: 18px;
	}
	.nav {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.nav .btn {
		width: 56px;
		font-size: 22px;
	}
	.nav span {
		color: var(--fg2);
		font-size: 14px;
	}
</style>
