<script lang="ts">
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import { datumLang } from '$lib/client/utils/date';

	const { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Traktandenliste</title>
</svelte:head>

<div class="seite">
	<p><a class="button-quiet" href={resolve('/sitzungen')}>Zurück zu den Sitzungen</a></p>
	<h1 class="seitentitel">Traktandenliste vom {datumLang(data.liste.createdAt)}</h1>
	<pre class="fliesstext traktanden">{data.text}</pre>
</div>

<style>
	/* Die Datei ist getippter Text mit Zeilenumbrüchen; lange Zeilen brechen um. */
	.traktanden {
		font-family: inherit;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
</style>
