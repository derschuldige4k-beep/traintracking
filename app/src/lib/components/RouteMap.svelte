<script lang="ts" module>
	import type { LatLon } from '#lib/polyline.ts';
	export type MapLine = { points: LatLon[]; color: string; dashed?: boolean; weight?: number; popup?: { title: string; sub?: string; href?: string } };
	export type MapMarker = { at: LatLon; kind: 'stop' | 'end' | 'pos' | 'station'; label?: string; color?: string; popup?: { title: string; sub?: string; href?: string } };
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import 'leaflet/dist/leaflet.css';
	import { page } from '$app/state';
	import type * as Leaflet from 'leaflet';

	/*
	  Karte mit Leaflet. Kacheln kommen über den eigenen Server (/karte/kacheln), nie direkt von OSM.
	  Popups werden per DOM gebaut (textContent), damit Halte- oder Liniennamen kein HTML einschleusen können.
	*/
	let {
		lines = [],
		markers = [],
		height = 260,
		fitKey = ''
	}: { lines?: MapLine[]; markers?: MapMarker[]; height?: number | string; fitKey?: string } = $props();

	let el = $state<HTMLDivElement>();
	let L: typeof Leaflet | null = $state(null);
	let map: Leaflet.Map | null = null;
	let layer: Leaflet.LayerGroup | null = null;
	let fitted = '';
	let ro: ResizeObserver | null = null;
	let renderer: Leaflet.Canvas | null = null;

	onMount(() => {
		let destroyed = false;
		import('leaflet').then((mod) => {
			if (destroyed || !el) return;
			L = mod.default ?? mod;
			// Canvas mit großzügiger Trefferfläche: Linien sind dünn, Finger nicht (14 px um jede Linie zählen als Treffer)
			renderer = L.canvas({ tolerance: 14, padding: 0.5 });
			map = L.map(el, { zoomControl: true, attributionControl: true, preferCanvas: true, renderer, zoomSnap: 0.25, zoomDelta: 0.5, tapTolerance: 20 }).setView([51.1, 10.4], 6);
			L.tileLayer('/karte/kacheln/{z}/{x}/{y}.png', {
				maxZoom: 18,
				minZoom: 4,
				attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>-Mitwirkende'
			}).addTo(map);
			map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
			layer = L.layerGroup().addTo(map);
			// Größe nachführen, wenn sich das Layout ändert (Schriften, Einblenden, Drehen)
			ro = new ResizeObserver(() => map?.invalidateSize());
			ro.observe(el);
			draw();
		});
		return () => {
			destroyed = true;
			ro?.disconnect();
			map?.remove();
			map = null;
		};
	});

	function popupEl(p: NonNullable<MapLine['popup']>): HTMLElement {
		const box = document.createElement('div');
		box.className = 'tt-pop';
		const t = document.createElement(p.href ? 'a' : 'strong');
		t.textContent = p.title;
		if (p.href) (t as HTMLAnchorElement).href = p.href;
		box.append(t);
		if (p.sub) {
			const s = document.createElement('div');
			s.textContent = p.sub;
			box.append(s);
		}
		return box;
	}

	function draw() {
		if (!L || !map || !layer) return;
		layer.clearLayers();
		const bounds: LatLon[] = [];
		const card = '#ffffff';
		for (const l of lines) {
			if (l.points.length < 2) continue;
			// weißer Rand unter der Linie: hebt auch dunkle Farben (RE, Fernverkehr) auf dunkler Karte ab
			L.polyline(l.points, { color: '#ffffff', weight: (l.weight ?? 5) + 3, opacity: 0.85, interactive: false, lineCap: 'round', lineJoin: 'round', renderer: renderer ?? undefined }).addTo(layer);
			const pl = L.polyline(l.points, { color: l.color, weight: l.weight ?? 5, opacity: 1, dashArray: l.dashed ? '8 7' : undefined, lineCap: 'round', lineJoin: 'round', renderer: renderer ?? undefined }).addTo(layer);
			if (l.popup) pl.bindPopup(popupEl(l.popup));
			bounds.push(...l.points);
		}
		for (const m of markers) {
			if (m.kind === 'station') {
				const sm = L.circleMarker(m.at, { radius: 5, color: card, weight: 1.5, fillColor: m.color ?? '#005fb8', fillOpacity: 1, renderer: renderer ?? undefined }).addTo(layer);
				if (m.popup) sm.bindPopup(popupEl(m.popup));
				else if (m.label) sm.bindTooltip(m.label, { direction: 'top', offset: [0, -6] });
				bounds.push(m.at);
				continue;
			}
			const style =
				m.kind === 'pos'
					? { radius: 8, color: card, weight: 3, fillColor: 'var(--accent)', fillOpacity: 1 }
					: m.kind === 'end'
						? { radius: 6, color: '#1a1a1a', weight: 2, fillColor: card, fillOpacity: 1 }
						: { radius: 3.5, color: '#1a1a1a', weight: 1.5, fillColor: card, fillOpacity: 1 };
			const cm = L.circleMarker(m.at, { ...style, fillColor: m.kind === 'pos' ? getComputedStyle(el!).getPropertyValue('--accent').trim() || '#005fb8' : style.fillColor }).addTo(layer);
			if (m.label) cm.bindTooltip(m.label, { direction: 'top', offset: [0, -6] });
			if (m.kind !== 'stop') bounds.push(m.at);
		}
		if (bounds.length && fitted !== fitKey) {
			fitted = fitKey;
			map.invalidateSize();
			map.fitBounds(L.latLngBounds(bounds), { padding: [24, 24], maxZoom: 14 });
		}
	}

	// Neu zeichnen, wenn sich Linien oder Marker ändern (z. B. Live-Position).
	$effect(() => {
		void lines;
		void markers;
		void fitKey;
		draw();
	});
</script>

<div class="map card" data-map={page.data.mapStyle ?? 'auto'} bind:this={el} style="height:{typeof height === 'number' ? `${height}px` : height}" role="region" aria-label="Karte"></div>

<style>
	.map {
		width: 100%;
		overflow: hidden;
		z-index: 0;
	}
	.map :global(.tt-pop a),
	.map :global(.tt-pop strong) {
		font-weight: 600;
		color: var(--accent);
	}
	.map :global(.tt-pop div) {
		color: var(--fg2);
		font-size: 12px;
		margin-top: 2px;
	}
</style>
