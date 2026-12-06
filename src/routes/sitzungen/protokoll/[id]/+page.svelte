<script lang="ts">
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import { datumLang } from '$lib/client/utils/date';
	import PdfAnsicht from '$lib/components/PdfAnsicht.svelte';

	const { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Protokoll</title>
</svelte:head>

<div class="seite">
	<p><a class="button-quiet" href={resolve('/sitzungen')}>Zurück zu den Sitzungen</a></p>
	<h1 class="seitentitel">Protokoll vom {datumLang(data.protokoll.sitzungAm)}</h1>
	<PdfAnsicht quelle={resolve('/sitzungen/[id]', { id: String(data.protokoll.id) })} />
</div>
