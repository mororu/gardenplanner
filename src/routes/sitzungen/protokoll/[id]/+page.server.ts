import { error } from '@sveltejs/kit';
import type { ServerLoadEvent } from '@sveltejs/kit';
import { protokolleLesen, type Protokoll } from '../../../../lib/server/db/queries/meetings.ts';
import { NICHT_GEFUNDEN } from '../../../../lib/texte.ts';

/*
 * /sitzungen/protokoll/[id] — ein abgelegtes Protokoll, in der Anwendung
 * angezeigt. Die Datei selbst liefert weiterhin /sitzungen/[id]; warum es diese
 * Seite davor braucht, steht an $lib/components/PdfAnsicht.svelte.
 *
 * Gesucht wird in `protokolleLesen` und nicht mit einer eigenen Abfrage: die
 * Liste ist die eines Vereins, ein paar Dutzend Zeilen im Jahr, und so trägt
 * die Seite denselben Anzeigenamen wie die Liste, aus der man kommt.
 */
export function load({ params }: ServerLoadEvent): { protokoll: Protokoll } {
	const roh = params.id ?? '';
	const id = /^[0-9]+$/.test(roh) ? Number(roh) : Number.NaN;
	if (!Number.isSafeInteger(id) || id <= 0) error(404, { message: NICHT_GEFUNDEN });

	const protokoll = protokolleLesen().find((zeile) => zeile.id === id);
	if (protokoll === undefined) error(404, { message: NICHT_GEFUNDEN });

	return { protokoll };
}
