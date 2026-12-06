<script lang="ts">
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import PdfAnsicht from '$lib/components/PdfAnsicht.svelte';

	const { data }: PageProps = $props();
	const id = $derived(String(data.dokument.id));
</script>

<svelte:head>
	<title>{data.dokument.titel}</title>
</svelte:head>

<div class="seite">
	<p><a class="button-quiet" href={resolve('/wissen/dokument/[id]', { id })}>Zurück</a></p>
	<h1 class="seitentitel">{data.dokument.titel}</h1>
	<PdfAnsicht quelle={resolve('/wissen/dokument/[id]/datei', { id })} />
</div>
