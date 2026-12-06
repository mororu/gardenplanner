import { error } from '@sveltejs/kit';
import type { ServerLoadEvent } from '@sveltejs/kit';
import { dokumentLesen, type Dokument } from '../../../../../lib/server/db/queries/documents.ts';
import { NICHT_GEFUNDEN } from '../../../../../lib/texte.ts';

/*
 * /wissen/dokument/[id]/ansehen — das PDF in der Anwendung angezeigt. Die Datei
 * liefert weiterhin /wissen/dokument/[id]/datei; warum es diese Seite davor
 * braucht, steht an $lib/components/PdfAnsicht.svelte.
 */
export function load({ params }: ServerLoadEvent): { dokument: Dokument } {
	const roh = params.id ?? '';
	const id = /^[0-9]+$/.test(roh) ? Number(roh) : Number.NaN;
	if (!Number.isSafeInteger(id) || id <= 0) error(404, { message: NICHT_GEFUNDEN });

	const dokument = dokumentLesen(id);
	if (dokument === null) error(404, { message: NICHT_GEFUNDEN });

	return { dokument };
}
