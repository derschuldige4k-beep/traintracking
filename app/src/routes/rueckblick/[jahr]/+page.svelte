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
	// Raster aus kleinen Karten, jede mit dem Farbverlauf ihrer Wischkarte
	type Tile = { c1: string; c2: string; dark?: boolean; kicker: string; big: string; small: string };
	function tiles(): Tile[] {
		const t: Tile[] = [
			{ c1: '#1e3c72', c2: '#2a5298', kicker: 'Fahrten', big: nf(w.count), small: `an ${nf(w.days)} Tagen` },
			{ c1: '#11998e', c2: '#38ef7d', kicker: 'Strecke', big: `${nf(w.km)} km`, small: `${nf(Math.round((w.km / 40075) * 100))} % um die Erde` },
			{ c1: '#8e2de2', c2: '#4a00e0', kicker: 'Unterwegs', big: `${nf(Math.round(w.minutes / 60))} Std.`, small: 'in Bahn und Bus' }
		];
		if (w.topLines[0]) t.push({ c1: w.topLines[0].color, c2: '#111111', kicker: 'Linie des Jahres', big: w.topLines[0].line, small: `${nf(w.topLines[0].count)}-mal gefahren` });
		if (w.punctual !== null) t.push({ c1: '#f7971e', c2: '#ffd200', dark: true, kicker: 'Pünktlich', big: `${w.punctual} %`, small: 'unter 6 Min. zu spät' });
		if (w.punctual !== null && w.delayMinutes > 0) {
			const h = w.delayMinutes / 60;
			t.push({
				c1: '#c94b4b',
				c2: '#4b134f',
				kicker: 'Verspätung',
				big: h >= 2 ? `${nf(h, h < 10 ? 1 : 0)} Std.` : `${nf(w.delayMinutes)} Min.`,
				small: w.maxDelay ? `max. +${w.maxDelay.value} Min.` : 'insgesamt'
			});
		}
		if (withStation && w.topStation) t.push({ c1: '#ee0979', c2: '#ff6a00', kicker: 'Bahnhof des Jahres', big: w.topStation.name, small: `${nf(w.topStation.count)}-mal Start oder Ziel` });
		return t;
	}

	async function makeImage(): Promise<Blob> {
		const W = 1080;
		const H = 1350;
		const M = 60; // Rand
		const GAP = 24;
		const cv = document.createElement('canvas');
		cv.width = W;
		cv.height = H;
		const g = cv.getContext('2d')!;
		const font = (wt: number, px: number) => `${wt} ${px}px "Segoe UI", system-ui, -apple-system, Roboto, sans-serif`;
		const round = (x: number, y: number, w: number, h: number, r: number) => {
			g.beginPath();
			if (g.roundRect) g.roundRect(x, y, w, h, r);
			else g.rect(x, y, w, h);
		};
		// Text verkleinern, bis er in die Breite passt
		const fit = (text: string, maxW: number, start: number, wt = 700) => {
			let px = start;
			g.font = font(wt, px);
			while (px > 28 && g.measureText(text).width > maxW) g.font = font(wt, (px -= 2));
			return px;
		};

		// Hintergrund
		const bg = g.createLinearGradient(0, 0, W * 0.4, H);
		bg.addColorStop(0, '#0d1b2a');
		bg.addColorStop(1, '#1b263b');
		g.fillStyle = bg;
		g.fillRect(0, 0, W, H);
		g.fillStyle = '#ffffff';
		g.font = font(600, 36);
		g.globalAlpha = 0.8;
		g.fillText('TrainTracking', M, 110);
		g.globalAlpha = 1;
		g.font = font(700, 88);
		g.fillText(`Mein Jahr ${w.year}`, M, 210);

		const list = tiles();
		const rows = Math.ceil(list.length / 2);
		const top = 270;
		const tileH = (H - M - top - GAP * (rows - 1)) / rows;
		const colW = (W - 2 * M - GAP) / 2;
		list.forEach((t, i) => {
			const row = Math.floor(i / 2);
			const full = i === list.length - 1 && list.length % 2 === 1; // letzte Karte allein: volle Breite
			const x = full ? M : M + (i % 2) * (colW + GAP);
			const y = top + row * (tileH + GAP);
			const w2 = full ? W - 2 * M : colW;
			const grad = g.createLinearGradient(x, y, x + w2 * 0.6, y + tileH);
			grad.addColorStop(0, t.c1);
			grad.addColorStop(1, t.c2);
			round(x, y, w2, tileH, 32);
			g.fillStyle = grad;
			g.fill();
			const ink = t.dark ? '#1a1a1a' : '#ffffff';
			const pad = 32;
			g.fillStyle = ink;
			g.globalAlpha = 0.85;
			g.font = font(700, 26);
			g.fillText(t.kicker.toUpperCase(), x + pad, y + pad + 26);
			g.globalAlpha = 1;
			const px = fit(t.big, w2 - 2 * pad, Math.min(84, tileH * 0.42));
			g.font = font(700, px);
			g.fillText(t.big, x + pad, y + tileH / 2 + px * 0.35);
			g.globalAlpha = 0.9;
			fit(t.small, w2 - 2 * pad, 30, 400);
			g.fillText(t.small, x + pad, y + tileH - pad);
			g.globalAlpha = 1;
		});
		return new Promise((res) => cv.toBlob((b) => res(b!), 'image/png'));
	}

	// Teilen-Menü nur anbieten, wenn der Browser Dateien teilen kann (meist auf dem Handy)
	let canShareFiles = $state(false);
	onMount(() => {
		try {
			canShareFiles = !!navigator.canShare?.({ files: [new File([''], 'x.png', { type: 'image/png' })] });
		} catch {
			canShareFiles = false;
		}
	});

	async function preview(): Promise<Blob> {
		const blob = await makeImage();
		if (imgUrl) URL.revokeObjectURL(imgUrl);
		imgUrl = URL.createObjectURL(blob);
		return blob;
	}

	async function download() {
		shareError = null;
		await preview();
		const a = document.createElement('a');
		a.href = imgUrl!;
		a.download = `traintracking-${w.year}.png`;
		document.body.append(a);
		a.click();
		a.remove();
	}

	async function share() {
		shareError = null;
		const blob = await preview();
		try {
			await navigator.share({ files: [new File([blob], `traintracking-${w.year}.png`, { type: 'image/png' })], title: `Mein Jahr ${w.year}` });
		} catch (e) {
			if ((e as Error).name !== 'AbortError') shareError = 'Teilen hat nicht geklappt. Du kannst das Bild herunterladen.';
		}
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
			{#if imgUrl}<img class="preview" src={imgUrl} alt="Vorschau des Teilen-Bilds" />{/if}
			<label class="check"><input type="checkbox" bind:checked={withStation} /> Bahnhof des Jahres zeigen</label>
			<div class="share-btns">
				<button class="btn primary" type="button" onclick={download}>Herunterladen</button>
				{#if canShareFiles}<button class="btn" type="button" onclick={share}>Teilen</button>{/if}
			</div>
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
	.share-btns {
		display: flex;
		gap: 8px;
	}
	.preview {
		width: 46%;
		max-width: 220px;
		border-radius: 12px;
		box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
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
