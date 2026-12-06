import { error } from '@sveltejs/kit';
import type { ServerLoadEvent } from '@sveltejs/kit';
import {
	traktandenlistedateiLesen,
	traktandenlistenLesen,
	type Traktandenliste,
} from '../../../../lib/server/db/queries/meetings.ts';
import { traktandenlisteLesen } from '../../../../lib/server/protokollablage.ts';
import { NICHT_GEFUNDEN } from '../../../../lib/texte.ts';

/*
 * /sitzungen/traktandenliste/[id] — eine gezogene Traktandenliste als Text in
 * der Anwendung. Dieselbe Falle wie beim Protokoll (siehe
 * $lib/components/PdfAnsicht.svelte): die `.txt` als `attachment` öffnete in der
 * installierten Anwendung auf dem iPhone ohne Weg zurück. Die Datei liefert
 * weiterhin /sitzungen/liste/[id].
 *
 * Der Text geht als Zeichenkette in die Seite und wird dort als Text gesetzt —
 * Svelte maskiert ihn, aus einer getippten Zeile wird kein Markup.
 */
export function load({ params }: ServerLoadEvent): { liste: Traktandenliste; text: string } {
	const roh = params.id ?? '';
	const id = /^[0-9]+$/.test(roh) ? Number(roh) : Number.NaN;
	if (!Number.isSafeInteger(id) || id <= 0) error(404, { message: NICHT_GEFUNDEN });

	const liste = traktandenlistenLesen().find((zeile) => zeile.id === id);
	const datei = traktandenlistedateiLesen(id);
	if (liste === undefined || datei === null) error(404, { message: NICHT_GEFUNDEN });

	const bytes = traktandenlisteLesen(datei);
	if (bytes === null) error(404, { message: NICHT_GEFUNDEN });

	return { liste, text: new TextDecoder().decode(bytes) };
}
