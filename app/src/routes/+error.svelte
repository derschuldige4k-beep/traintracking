<script lang="ts">
	import { page } from '$app/state';
</script>

<svelte:head><title>Fehler – TrainTracking</title></svelte:head>

<h1>{page.status === 404 ? 'Nicht gefunden' : 'Da ist etwas schiefgelaufen'}</h1>
<div class="infobar error" role="alert">
	<span class="dot">!</span>
	<div>
		<strong>Fehler {page.status}</strong>
		<small>{page.error?.message}</small>
	</div>
</div>
<a class="btn" href="/">Zur Startseite</a>

<style>
	a.btn {
		text-decoration: none;
		align-self: flex-start;
	}
</style>
