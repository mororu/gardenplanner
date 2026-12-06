<script lang="ts">
	import { onMount, tick } from 'svelte';

	/*
		Ein PDF **in der Anwendung** gezeichnet, Seite um Seite auf je ein <canvas>.

		**Warum nicht der Betrachter des Geräts** (Meldung Manuel, 2026-12-06): in
		der vom Homescreen gestarteten Anwendung auf dem iPhone (`display:
		standalone`) öffnet jedes PDF aus dem eigenen Ursprung bildschirmfüllend und
		ohne Knopf zum Schliessen — mit `attachment` (Protokolle) wie mit `inline`
		(Wissen), mit `target="_blank"` wie ohne. Abgenommen auf dem Gerät; die
		Anwendung musste jedes Mal ganz geschlossen werden. Hier gezeichnet, bleibt
		die Seite eine Seite der Anwendung: Navigation unten, Weg zurück oben.

		**pdf.js wird erst beim Einhängen geladen**, nicht mit der Seite: die
		Bibliothek samt Worker wiegt rund 1.8 MB (gemessen an
		`legacy/build/*.min.mjs`), und jede andere Seite soll davon nichts tragen.
		Die `legacy`-Fassung, weil sie auch ältere iOS-Versionen bedient — welche
		auf den Telefonen im Garten laufen, weiss diese Datei nicht.

		**Grenze, ausgeschrieben:** die Seiten sind Bilder. Kein auswählbarer Text,
		und ein Screenreader liest nur den Ersatzinhalt „Seite n von m“. Für diesen Weg steht ausserhalb
		der installierten Anwendung der Link zur Datei darunter; in ihr fehlt er
		absichtlich, weil er genau in die Falle von oben führte.
	*/

	type Props = {
		/** Adresse der PDF-Datei, aus demselben Ursprung. */
		quelle: string;
	};
	const { quelle }: Props = $props();

	let behaelter = $state<HTMLElement | null>(null);
	let zustand = $state<'laedt' | 'fertig' | 'fehler'>('laedt');
	let seitenzahl = $state(0);
	let installiert = $state(true);
	/* Die Canvas legt das Markup an, je Seite eines; das Skript zeichnet nur hinein. */
	const leinwaende = $state<(HTMLCanvasElement | null)[]>([]);

	onMount(() => {
		installiert =
			window.matchMedia('(display-mode: standalone)').matches ||
			(navigator as Navigator & { standalone?: boolean }).standalone === true;

		let abgebrochen = false;
		let freigeben: (() => Promise<void>) | null = null;

		void (async () => {
			try {
				const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
				const { default: worker } = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
				pdfjs.GlobalWorkerOptions.workerSrc = worker;

				/*
					Der Server kennt keine Range-Anfragen; ohne die zwei Schalter versucht
					pdf.js es zuerst und fällt dann zurück.
				*/
				const aufgabe = pdfjs.getDocument({
					url: quelle,
					disableRange: true,
					disableStream: true,
				});
				freigeben = () => aufgabe.destroy();
				const dokument = await aufgabe.promise;
				if (abgebrochen || behaelter === null) return;
				seitenzahl = dokument.numPages;
				// Erst nach dem Rendern stehen die Canvas im Markup.
				await tick();

				/*
					Höchstens doppelte Pixeldichte: iOS begrenzt den Speicher aller
					Canvas zusammen, und ein Protokoll mit zwanzig Seiten in dreifacher
					Dichte käme dort an die Grenze. Gezeichnet wird auf die Breite beim
					Laden; danach skaliert CSS.
				*/
				const dichte = Math.min(window.devicePixelRatio || 1, 2);
				const breite = behaelter.clientWidth;
				for (let nummer = 1; nummer <= dokument.numPages; nummer++) {
					const seite = await dokument.getPage(nummer);
					if (abgebrochen || behaelter === null) return;
					const grund = seite.getViewport({ scale: 1 });
					const ansicht = seite.getViewport({ scale: (breite / grund.width) * dichte });
					const leinwand = leinwaende[nummer - 1];
					if (leinwand === null || leinwand === undefined) return;
					leinwand.width = Math.floor(ansicht.width);
					leinwand.height = Math.floor(ansicht.height);
					await seite.render({ canvas: leinwand, viewport: ansicht }).promise;
				}
				zustand = 'fertig';
			} catch {
				if (!abgebrochen) zustand = 'fehler';
			}
		})();

		return () => {
			abgebrochen = true;
			void freigeben?.();
		};
	});
</script>

<!-- Die Ansage steht immer im Markup, damit ein Wechsel vorgelesen wird. -->
<p class="hinweis" role="status">
	{#if zustand === 'laedt'}
		Wird geladen …
	{:else if zustand === 'fehler'}
		Das PDF lässt sich hier nicht anzeigen.
	{:else}
		{seitenzahl === 1 ? '1 Seite' : `${seitenzahl} Seiten`}
	{/if}
</p>

<div class="pdf" bind:this={behaelter}>
	{#each { length: seitenzahl }, stelle (stelle)}
		<canvas class="pdf__seite" bind:this={leinwaende[stelle]}
			>Seite {stelle + 1} von {seitenzahl}</canvas
		>
	{/each}
</div>

{#if !installiert}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- `quelle` ist schon aufgelöst -->
	<p class="hinweis"><a href={quelle}>Datei herunterladen</a></p>
{/if}

<style>
	.pdf {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	/* Die weisse Fläche malt pdf.js selbst; die Kante trennt sie vom Grund. */
	.pdf__seite {
		display: block;
		width: 100%;
		height: auto;
		border: var(--border-hairline) solid var(--hairline);
	}
</style>
