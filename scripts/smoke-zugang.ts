/*
 * smoke — der ausgeführte Nachweis der Zusagen dieser Story.
 *
 * Dieses Projekt hat bewusst kein Testframework. Ohne dieses Skript hingen alle
 * Kernzusagen an einem curl von Hand.
 *
 * **Bauform, benannt und mit ihren Grenzen.** Das Skript stellt SvelteKit nach:
 * ein resolve-Stub, eine Cookie-Attrappe, eine eigene Wiedergabe der
 * Fehlerseite. Jede nachgestellte Grenze kann Behauptungen erzeugen, die sich
 * selbst bestätigen — das ist die Fehlerklasse, die drei Prüfrunden hier
 * gefunden haben. Der User hat entschieden, die Bauform zu behalten und die
 * Lücken einzeln zu flicken.
 *
 * Seit Story 3.0 steht die Empfehlung nicht mehr nur da: scripts/smoke-http.ts
 * fährt den **gebauten** Baum auf einem freien Port und misst dieselben Grenzen
 * an echten Antworten. Die zwei Skripte ersetzen einander nicht — dieses hier
 * kommt an Innenwerte, an die über HTTP niemand herankommt (der Inhalt eines
 * Optionsobjekts bei cookies.set, der Wurf einer action, die Reihenfolge in
 * einer load), und jenes an alles, was erst zwischen resolve und Steckdose
 * entsteht. Wo beide dieselbe Zusage berühren, gilt die Messung am Server.
 *
 * Damit eine Behauptung nicht bloss ihre eigene Vorbereitung liest, gilt hier:
 *
 *   - Die Attrappe **zeichnet auf**, statt zu verwerfen: Cookie-Setzungen samt
 *     Optionsobjekt und jeden setHeaders-Aufruf. Der Abdruck der Fehlerfälle
 *     besteht darum nicht nur aus Status und Satz, sondern auch aus den
 *     Nebenwirkungen an der Wurfstelle. Ein setHeaders an **einer** der beiden
 *     403-Wurfstellen fällt damit auf.
 *   - Die Saat eines eingehenden Cookies wird **nicht** als Setzung gezählt —
 *     echtes SvelteKit tut das nie, und die Schwelle der gleitenden Erneuerung
 *     wäre sonst schon durch die Vorbereitung erfüllt.
 *   - Die Fehlerseite kommt aus SvelteKits **eigener** aus src/error.html
 *     erzeugter Vorlage; `svelte-kit sync` läuft dazu am Anfang.
 *   - `handleError`, `startPruefen` und `init` werden **ausgeführt**, nicht nur
 *     als vorhanden angenommen.
 *   - Die Attrappe **verhält sich wie das Original**: alles, was
 *     Produktionscode aus dem Ereignis oder aus `cookies` herausnehmen darf
 *     (`setHeaders`, `get`, `set`, `delete`), liegt als gebundene eigene
 *     Eigenschaft auf der Instanz, nicht als Prototyp-Methode. SvelteKit baut
 *     diese Objekte mit eigenen Funktionen; eine destrukturierende Route hätte
 *     das Skript sonst mit einem TypeError abgebrochen, statt geprüft zu werden.
 *   - Ein **unerwarteter Wurf ist ein Befund**, kein Absturz: der Rahmen unten
 *     benennt ihn, räumt die Wegwerfverzeichnisse weg und endet mit 1 — dasselbe
 *     Versprechen, das scripts/gate.mjs schon gibt. Das Benennen, das Zählen und
 *     das Wegräumen liegen seit Story 3.0 in scripts/pruefhelfer.ts, damit die
 *     zwei Prüfskripte gleich melden.
 *   - Die POST-Behauptungen fahren **echte** Formulardaten: das Ereignis baut
 *     `new Request(url, { method: 'POST', body: FormData })`, damit
 *     `await request.formData()` in der action wirklich etwas zu parsen hat.
 *     Ohne Rumpf bekäme jede action eine leere Menge und die Prüfung läse nur
 *     ihre eigene Vorbereitung.
 *
 * Nicht abgedeckt bleibt hier respond.js — die Schicht, die den Wurf in die
 * Vorlage überführt, Kopfzeilen anhängt und Cookies ausliefert. Hier steht
 * ausdrücklich keine Behauptung darüber; sie stehen seit Story 3.0 in
 * scripts/smoke-http.ts, ausgeführt statt festgehalten.
 *
 * Am Ende zählt das Skript, wie viele Behauptungen tatsächlich gelaufen sind,
 * und vergleicht mit einer festen Zahl. Eine Behauptung, die in einem `if`
 * stillschweigend ausfällt, fällt damit auf.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
	aufraeumen,
	pruefen,
	pruefenGleich,
	unerwarteterWurf,
	wegwerfVerzeichnis,
	zaehlerstand,
} from './pruefhelfer.ts';
import Database from 'better-sqlite3';
import { eq } from 'drizzle-orm';
import { isActionFailure, isHttpError, isRedirect, text } from '@sveltejs/kit';
import type { Cookies, Handle, RequestEvent, ServerLoadEvent } from '@sveltejs/kit';
import {
	sitzungAusstellen,
	sitzungLoeschen,
	sitzungsgeheimnisPruefen,
} from '../src/lib/server/auth.ts';
import { AUFGABE_HOECHSTLAENGE, PLAN_HOECHSTZAHL } from '../src/lib/aufgabentext.ts';
import { datenbank, datenschichtStarten } from '../src/lib/server/db/index.ts';
import { ortVereinheitlichen } from '../src/lib/beet.ts';
import { datumKurz, datumOhneJahr } from '../src/lib/client/utils/date.ts';
import {
	DIENSTART_TRAENKEN,
	dutyWeeks,
	members,
	ohneTokenHash,
	sheets,
	signupTasks,
	tasks,
} from '../src/lib/server/db/schema.ts';
import { abschluesseBuendeln, buendeln, letzteJeStelle, nachBeet } from '../src/lib/wellness.ts';
import {
	ERNTE_HOECHSTLAENGE,
	NOTIZ_HOECHSTLAENGE,
	NOTIZ_ZU_LANG,
	ORT_ZU_LANG,
	nachBeetGliedern,
	notizPruefen,
	ortPruefen,
	type Erntestatus,
} from '../src/lib/ernte.ts';
import {
	ernteAbernten,
	ernteEintragen,
	erntestandLesen,
	erntezeileLesen,
} from '../src/lib/server/db/queries/harvests.ts';
import {
	abgeschlosseneBehandlungenLesen,
	behandlungEintragen,
	behandlungLesen,
	behandlungWegnehmen,
	behandlungenLesen,
	kulturAbschliessen,
} from '../src/lib/server/db/queries/treatments.ts';
import { blattAnlegen, blattLesen } from '../src/lib/server/db/queries/sheets.ts';
import type { AngemeldetesMitglied, NewTask } from '../src/lib/server/db/schema.ts';
import {
	aktiveMitgliederAuflisten,
	mitgliedAnlegen,
	mitgliedDeaktivieren,
	mitgliederZaehlen,
	mitgliedUmbenennen,
} from '../src/lib/server/db/queries/members.ts';
/*
 * Die Tränkeplan-Schicht aus Story 3.1. Sie kommt als **Wert** herein und wird
 * ausgeführt, nicht beschrieben: dass eine beendete Person als unbesetzt
 * erscheint und ihr Datensatz trotzdem stehenbleibt, ist keine Zusage der
 * Oberfläche, sondern eine der Abfrage.
 */
import {
	dienstwocheAustragen,
	dienstwocheBesetzen,
	dienstwocheEintragen,
	dienstwochenLesen,
	eigeneDienstwoche,
} from '../src/lib/server/db/queries/duty-weeks.ts';
import {
	aufgabeAbhaken,
	aufgabeAendern,
	aufgabeAnlegen,
	aufgabeEntfernen,
	aufgabenStapelAnlegen,
	erledigteAufgabenAuflisten,
	offeneAufgabenAuflisten,
} from '../src/lib/server/db/queries/tasks.ts';
/*
 * Die Einzelaufgaben-Schicht aus Story 3.2. Sie kommt als **Wert** herein und
 * wird ausgeführt, aus demselben Grund wie die Tränkeplan-Schicht darüber: dass
 * eine Zeile auf ein beendetes Mitglied wieder als frei gilt und dass zwei
 * gleichzeitige Zusagen nicht beide durchkommen, sind Zusagen der Abfrage und
 * nicht der Oberfläche.
 */
import {
	abgeschlosseneEinzelaufgabenLesen,
	eigeneEinzelaufgabenLesen,
	einzelaufgabeAbschliessen,
	einzelaufgabeAusschreiben,
	einzelaufgabeUebernehmen,
	einzelaufgabenLesen,
	freieEinzelaufgabeLesen,
	freieEinzelaufgabenLesen,
} from '../src/lib/server/db/queries/signup-tasks.ts';
import { tokenErzeugen, tokenHashen } from '../src/lib/server/token.ts';
/*
 * Aus zeit.ts kommen seit Story 2.2 fünf Werte herein, und zwei davon sind
 * Grössen und keine Funktionen: die Schwelle und die Woche. Die Zeilen der
 * Überfälligkeitsmatrix werden **relativ zu ihnen** gesät, und der Tag wird aus
 * der Woche gerechnet. Eine 21 oder eine 604800 im Prüfskript wäre eine zweite
 * Wahrheit über dieselbe Produktentscheidung — und eine Prüfliste, die grün
 * bleibt, wenn jemand die Schwelle in zeit.ts verschiebt, prüfte die falsche
 * Zusage.
 */
import {
	FRIST_FENSTER_TAGE,
	fristfenster,
	heuteAlsFeldwert,
	isoWocheVon,
	istImFristfenster,
	istWoche,
	monatsendeAlsFeldwert,
	montagDerWoche,
	fristlage,
	tagesendeInUnixSekunden,
	UEBERFAELLIG_SEKUNDEN,
	WOCHE_SEKUNDEN,
	wochenOffenSeit,
	wochendatum,
	wochenfenster,
	wochenImJahr,
	wochenSchluessel,
} from '../src/lib/zeit.ts';
/*
 * zeilenErkennen kommt als **Wert** herein und nicht nur als Text: die Zahl
 * unter dem Textfeld auf /monatsplan ist eine Zusage der Akzeptanzkriterien
 * (`24 Aufgaben erkannt` bei 27 Zeilen, davon drei leeren), und die einzige
 * Stelle, an der sie ohne einen Browser ausführbar zu belegen ist, ist die
 * Funktion selbst. Textlich geprüft wird daneben, dass Zähler und action
 * wirklich diese Funktion rufen.
 */
import { aufgabentextFalten, zeilenErkennen } from '../src/lib/aufgabentext.ts';
/*
 * Die Blattregel aus Story 4.1, ebenfalls als **Wert**. Die Zusage der Story
 * lautet „Absätze und Zeilenumbrüche bleiben erhalten", und sie steht und fällt
 * mit `blatttextFalten`; ein abgeschriebener Erwartungswert im Skript prüfte
 * eine Behauptung über eine Behauptung. Die vier Sätze kommen aus demselben
 * Grund von hier und nicht als Literal — dieselbe Begründung wie bei NAME_FEHLT
 * darunter: die Zusage ist nicht der Wortlaut, sondern dass **beide** Routen
 * dieselbe Regel werfen.
 */
import {
	BLATT_HOECHSTLAENGE,
	BLATT_TEXT_FEHLT,
	BLATT_TEXT_ZU_LANG,
	BLATT_TITEL_FEHLT,
	BLATT_TITEL_ZU_LANG,
	blattTextPruefen,
	blattTitelPruefen,
	blatttextFalten,
} from '../src/lib/blatttext.ts';
import {
	DOKUMENT_DATEI_FEHLT,
	DOKUMENT_HOECHSTGROESSE,
	DOKUMENT_KEIN_PDF,
	DOKUMENT_TITEL_FEHLT,
	DOKUMENT_ZU_GROSS,
	PDF_TYP,
	dateinamenFalten,
	groesseAlsSatz,
	istPdfAnfang,
} from '../src/lib/dokument.ts';
import {
	SUCHE_HOECHSTLAENGE,
	alsLikeMuster,
	fundstelleSchneiden,
	suchbegriffFalten,
} from '../src/lib/suche.ts';
import { dateiLesen } from '../src/lib/server/ablage.ts';
import { dokumentAblageLesen, dokumenteLesen } from '../src/lib/server/db/queries/documents.ts';
/*
 * Die Namensregel kommt als **Wert** herein und nicht als abgeschriebener Satz.
 *
 * Seit Story 3.0.1 hat sie drei Leser — die actions aufnehmen und umbenennen auf
 * /verwaltung und scripts/create-admin.ts —, und die Zusage lautet nicht „dieser
 * Wortlaut", sondern „alle drei werfen dieselbe Regel". Ein NAME_FEHLT als
 * Literal in diesem Skript wäre die vierte Kopie und bliebe grün, wenn eine der
 * drei Wurfstellen sich vom Modul löste. Die Grenze steht aus demselben Grund
 * nicht als 81 im Skript: sie wird aus NAME_HOECHSTLAENGE gerechnet.
 */
import {
	KURZNAME_HOECHSTLAENGE,
	KURZNAME_ZU_LANG,
	NAME_FEHLT,
	NAME_HOECHSTLAENGE,
	NAME_ZU_LANG,
	anzeigename,
	gleicheAnzeigenamen,
	kurznamePruefen,
	namePruefen,
} from '../src/lib/mitgliedsname.ts';
import {
	AUFGABE_NICHT_ANSPRECHBAR,
	BEHANDLUNG_NICHT_ANSPRECHBAR,
	DATUM_FEHLT,
	EIGENE_RECHTE_GESCHUETZT,
	EIGENER_ZUGANG_GESCHUETZT,
	LETZTE_ADMINPERSON,
	EINZELAUFGABE_NICHT_ANSPRECHBAR,
	FRIST_AUSSERHALB,
	KEIN_ZUGANG,
	MITGLIED_NICHT_ANSPRECHBAR,
	NICHT_GEFUNDEN,
	UNERWARTETER_FEHLER,
	WOCHE_NICHT_ANSPRECHBAR,
} from '../src/lib/texte.ts';
import { handle, handleError, startPruefen } from '../src/hooks.server.ts';
import {
	TRAKTANDEN_LEER,
	TRAKTANDUM_HOECHSTLAENGE,
	TRAKTANDUM_NICHT_ANSPRECHBAR,
	istPdf,
	traktandenlisteSchreiben,
	traktandumPruefen,
} from '../src/lib/sitzung.ts';
import {
	protokollAblegen,
	protokollLesen,
	traktandenlisteLesen,
} from '../src/lib/server/protokollablage.ts';
import {
	protokolleLesen,
	protokollVermerken,
	traktandenLesen,
	traktandenlistedateiLesen,
	traktandenlistenLesen,
} from '../src/lib/server/db/queries/meetings.ts';

/**
 * So viele Behauptungen muss ein vollständiger Lauf ablegen, die Schlusszählung
 * selbst nicht mitgerechnet. Die Zahl ist Absicht und kein Zierrat: eine
 * Behauptung, die in einem `if` stillschweigend ausfällt, hinterlässt sonst
 * keine Spur, und das Skript meldete weiter grün mit weniger Deckung.
 * Wer eine Behauptung hinzufügt oder entfernt, zieht die Zahl mit.
 */
const ERWARTETE_BEHAUPTUNGEN = 831;

const HERKUNFT = 'https://garten.example.ch';
const EIN_JAHR = 60 * 60 * 24 * 365;
const GUTES_GEHEIMNIS = 'smoke-geheimnis-mit-genug-verschiedenen-zeichen-0123456789';

const wurzel = fileURLToPath(new URL('..', import.meta.url));
// migrationsFolder ist arbeitsverzeichnisrelativ; das Skript darf von überall
// aufgerufen werden.
process.chdir(wurzel);

const arbeit = wegwerfVerzeichnis('gartenplaner-smoke-');
process.env.DATABASE_PATH = join(arbeit, 'smoke.sqlite');
process.env.SESSION_SECRET = GUTES_GEHEIMNIS;
process.env.ORIGIN = HERKUNFT;

/** Ein Unterprozess mit Zeitschranke und Prüfung auf einen Startfehler. */
function starten(argumente: string[], umgebung: Record<string, string | undefined>) {
	const lauf = spawnSync(process.execPath, argumente, {
		cwd: wurzel,
		encoding: 'utf8',
		env: umgebung,
		timeout: 60_000,
		stdio: ['ignore', 'pipe', 'pipe'],
	});
	pruefen(
		`Unterprozess ${argumente.join(' ').slice(0, 60)} ist gelaufen`,
		lauf.error === undefined,
		lauf.error?.message
	);
	return lauf;
}

// ---------------------------------------------------------------------------
// SvelteKits eigene Fehlerseiten-Vorlage, erzeugt aus src/error.html.
// ---------------------------------------------------------------------------
type Fehlervorlage = (werte: { status: number; message: string }) => string;

/**
 * Wird im Rahmen unten gesetzt. Als Wurf statt als Vorgabewert, damit ein
 * fehlgeschlagener Lauf von `svelte-kit sync` eine benannte Verletzung ergibt
 * und nicht eine Fehlerseite, die niemand geschrieben hat.
 */
let fehlerVorlage: Fehlervorlage | null = null;

/** Holt die aus src/error.html erzeugte Vorlage, frisch gesynct. */
async function fehlervorlageLaden(): Promise<Fehlervorlage> {
	const lauf = spawnSync(
		process.execPath,
		[join('node_modules', '@sveltejs', 'kit', 'src', 'cli.js'), 'sync'],
		{ cwd: wurzel, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120_000 }
	);
	if (lauf.error !== undefined || lauf.status !== 0) {
		throw new Error(
			`svelte-kit sync ist gescheitert (${lauf.error?.message ?? `Status ${lauf.status}`}).\n` +
				'Ohne den Lauf stammt die Fehlerseiten-Vorlage womöglich von einem älteren\n' +
				`Stand von src/error.html.\n${(lauf.stderr ?? '').trim()}`
		);
	}

	const pfad = join(wurzel, '.svelte-kit', 'generated', 'shared', 'error-template.js');
	const modul = (await import(pathToFileURL(pfad).href)) as { default: Fehlervorlage };
	return modul.default;
}

/** Die Maskierung aus SvelteKits escape_html: nur & und < tragen Bedeutung. */
function maskieren(wert: string): string {
	return wert.replace(/&/g, '&amp;').replace(/</g, '&lt;');
}

/**
 * Spiegelt static_error_page aus SvelteKit: dieselbe erzeugte Vorlage, dieselbe
 * Maskierung, dasselbe text(). Das Ergebnis ist ein echtes Response-Objekt.
 *
 * Die content-type-Kopfzeile ist hier ein Literal. Eine Behauptung darüber wäre
 * unfalsifizierbar und steht darum nicht in diesem Skript — was SvelteKit
 * tatsächlich ausliefert, ist am laufenden Server gemessen.
 */
function fehlerseite(status: number, meldung: string): Response {
	if (fehlerVorlage === null) {
		throw new Error('Die Fehlerseiten-Vorlage ist nicht geladen — der Rahmen ist verrutscht.');
	}
	return text(fehlerVorlage({ status, message: maskieren(meldung) }), {
		headers: { 'content-type': 'text/html; charset=utf-8' },
		status,
	});
}

// ---------------------------------------------------------------------------
// Die Attrappen. Sie zeichnen auf, statt zu verwerfen.
// ---------------------------------------------------------------------------
type Optionen = {
	httpOnly?: boolean;
	sameSite?: string;
	path?: string;
	maxAge?: number;
	secure?: boolean;
};
type Setzung = { name: string; wert: string; optionen: Optionen };

class Kekse {
	#werte = new Map<string, string>();
	#setzungen: Setzung[] = [];

	/**
	 * Ein eingehendes Cookie legen, **ohne** es als Setzung zu zählen. Echtes
	 * SvelteKit zeichnet ein eingehendes Cookie nie als Setzung auf; täte die
	 * Attrappe es doch, wäre die Schwelle der gleitenden Erneuerung schon durch
	 * die Vorbereitung erfüllt und bedeutete nicht, was sie liest.
	 */
	saat(name: string, wert: string): void {
		this.#werte.set(name, wert);
	}

	/*
	 * get, set und delete sind **gebundene eigene Eigenschaften**, keine
	 * Prototyp-Methoden. SvelteKit baut `cookies` als Objekt mit eigenen
	 * Funktionen; Produktionscode darf sie deshalb aus dem Objekt herausnehmen
	 * (`const { get } = cookies`), ohne die Bindung zu verlieren. Eine Attrappe
	 * mit Prototyp-Methoden bräche an genau dieser Stelle mit einem TypeError —
	 * das Prüfskript stürzte ab, statt zu prüfen. Siehe denselben Grund bei
	 * Ereignis.setHeaders.
	 */
	get = (name: string): string | undefined => this.#werte.get(name);

	set = (name: string, wert: string, optionen: Optionen): void => {
		this.#werte.set(name, wert);
		this.#setzungen.push({ name, wert, optionen });
	};

	delete = (name: string, optionen: Optionen): void => {
		this.#werte.delete(name);
		this.#setzungen.push({ name, wert: '', optionen });
	};

	get setzungen(): readonly Setzung[] {
		return this.#setzungen;
	}

	letzteSetzung(name: string): Setzung | undefined {
		return [...this.#setzungen].reverse().find((setzung) => setzung.name === name);
	}

	alsCookies(): Cookies {
		return this as unknown as Cookies;
	}
}

/**
 * Ein erfundenes Ereignis, das jede Nebenwirkung mitschreibt: Cookie-Setzungen
 * und jeden setHeaders-Aufruf. Dasselbe Objekt bedient den Wächter **und** die
 * Einlöseroute, damit die Nebenwirkungen beider Stellen in einer Liste landen.
 */
class Ereignis {
	readonly kekse = new Kekse();
	readonly gesetzteKopfzeilen: string[] = [];
	readonly locals: Record<string, unknown> = {};
	readonly url: URL;
	readonly request: Request;
	readonly params: Record<string, string>;
	readonly cookies: Cookies;

	/**
	 * @param formular fehlt für ein GET; steht dafür, wird die Anfrage ein POST
	 *   mit multipart-Formulardaten. Ein Wert darf ein Blob sein: nur so lässt
	 *   sich der Fall „das Feld ist da, ist aber kein String" überhaupt
	 *   ausführen — ein Datei-Upload auf ein Textfeld.
	 *
	 * Ohne den dritten Parameter baute diese Attrappe nur `new Request(this.url)`
	 * — ohne Methode und ohne Rumpf. Eine form action, die `await
	 * request.formData()` ruft, bekäme darauf eine leere Menge und wäre nicht
	 * von einer geprüft, sondern nur ausgeführt. Der Rumpf entsteht aus einem
	 * echten FormData, damit ihn `request.formData()` auch wirklich parst.
	 */
	constructor(pfad: string, keks?: string, formular?: Record<string, string | Blob>) {
		this.url = new URL(`${HERKUNFT}${pfad}`);
		if (formular === undefined) {
			this.request = new Request(this.url);
		} else {
			const daten = new FormData();
			for (const [feld, wert] of Object.entries(formular)) daten.set(feld, wert);
			this.request = new Request(this.url, { method: 'POST', body: daten });
		}
		/*
		 * Die Pfadparameter. `token` seit Story 1.2 für /i/[token], `id` seit
		 * Story 4.1 für /wissen/[id] und seit dem 2026-09-20 auch für
		 * /wissen/dokument/[id].
		 *
		 * Beide werden aus dem Pfad **gerechnet** und nicht als Argument
		 * mitgegeben: das Ereignis soll die Adresse abbilden, und ein Parameter,
		 * den der Aufrufer frei setzt, könnte einen anderen sagen als der Pfad.
		 * Genau die Verwechslung wäre in der action `aendern` ein geändertes
		 * Blatt, das nicht das angezeigte ist.
		 *
		 * **Der längere Pfad wird zuerst geprüft**, und das ist keine Feinheit:
		 * das alte Muster allein läse aus `/wissen/dokument/5` die Id `dokument`
		 * — eine nicht numerische, also ein 404, und jede Behauptung über die
		 * Dokumentseite wäre still an der Fehlerseite gescheitert statt an der
		 * Sache.
		 *
		 * Ein Pfad ohne das jeweilige Muster ergibt eine leere Zeichenkette, und
		 * die deutet `idLesen` in der Route als „keine Id" — dieselbe Antwort wie
		 * auf `/wissen/abc`.
		 */
		this.params = {
			token: pfad.replace(/^\/i\//, '').replace(/\/+$/, ''),
			id:
				(/^\/wissen\/dokument\/([^/?]*)/.exec(pfad) ?? [])[1] ??
				(/^\/wissen\/([^/?]*)/.exec(pfad) ?? ['', ''])[1] ??
				'',
		};
		this.cookies = this.kekse.alsCookies();
		if (keks !== undefined) this.kekse.saat('sitzung', keks);
	}

	/*
	 * setHeaders ist eine **gebundene eigene Eigenschaft**, keine
	 * Prototyp-Methode — und das ist keine Kosmetik.
	 *
	 * SvelteKit baut das RequestEvent als Objekt mit eigenen Funktionen. Darum
	 * ist `export async function GET({ params, cookies, setHeaders })` dort
	 * gültig und idiomatisch, und genau so ist die Einlöseroute geschrieben: sie
	 * destrukturiert. Eine Prototyp-Methode verliert beim Destrukturieren ihre
	 * Bindung; die Attrappe hätte an dieser Stelle mit einem TypeError
	 * abgebrochen, statt eine Behauptung rot zu machen — gemessen, als eine
	 * Mutation in eben diesem Stil geschrieben wurde. Alles, was
	 * Produktionscode aus dem Ereignis herausnehmen darf, gehört deshalb als
	 * eigene Eigenschaft auf die Instanz.
	 */
	setHeaders = (neue: Record<string, string>): void => {
		for (const [name, wert] of Object.entries(neue)) {
			this.gesetzteKopfzeilen.push(`${name.toLowerCase()}: ${wert}`);
		}
	};

	alsRequestEvent(): RequestEvent {
		return this as unknown as RequestEvent;
	}

	/*
	 * Derselbe Cast für die load-Funktionen, die ein ServerLoadEvent deklarieren.
	 * Er geht ebenfalls über unknown, und die Aussage darin ist dieselbe: parent,
	 * depends und untrack fehlen dieser Attrappe, und behauptet wird damit, dass
	 * keine load sie braucht. Ruft eine sie je doch, bricht der Aufruf mit einem
	 * TypeError, und der Rahmen unten macht daraus eine benannte Verletzung.
	 */
	alsServerLoadEvent(): ServerLoadEvent {
		return this as unknown as ServerLoadEvent;
	}

	/** Alle aufgezeichneten Nebenwirkungen als eine sortierte Zeichenkette. */
	nebenwirkungen(): string {
		const setzungen = this.kekse.setzungen.map(
			({ name, wert, optionen }) =>
				`cookie ${name}=${wert.length > 0 ? '<wert>' : '<leer>'} ${JSON.stringify(optionen)}`
		);
		return [...setzungen, ...this.gesetzteKopfzeilen].sort().join('\n');
	}
}

type Ausgang =
	| { art: 'antwort'; antwort: Response; mitglied: unknown; ereignis: Ereignis }
	| { art: 'abweisung'; status: number; meldung: string; antwort: Response; ereignis: Ereignis };

let routenModul: { GET: (ereignis: RequestEvent) => Promise<Response> } | null = null;

async function routeAufrufen(ereignis: Ereignis): Promise<Response> {
	if (routenModul === null) {
		routenModul = (await import('../src/routes/i/[token]/+server.ts')) as {
			GET: (ereignis: RequestEvent) => Promise<Response>;
		};
	}
	try {
		return await routenModul.GET(ereignis.alsRequestEvent());
	} catch (fehler) {
		if (isRedirect(fehler)) {
			// Spiegelt redirect_response aus SvelteKit.
			return new Response(undefined, {
				status: fehler.status,
				headers: { location: fehler.location },
			});
		}
		throw fehler;
	}
}

/** Ein Aufruf durch den echten Wächter; auf /i/ ruft resolve die echte Route. */
async function aufrufen(pfad: string, keks?: string): Promise<Ausgang> {
	const ereignis = new Ereignis(pfad, keks);

	try {
		const antwort = await handle({
			event: ereignis.alsRequestEvent(),
			resolve: (weiter: RequestEvent) =>
				weiter.url.pathname.startsWith('/i/')
					? routeAufrufen(ereignis)
					: Promise.resolve(
							new Response('Nichts offen.', {
								status: 200,
								headers: { 'content-type': 'text/html' },
							})
						),
		} as unknown as Parameters<Handle>[0]);
		return { art: 'antwort', antwort, mitglied: ereignis.locals.mitglied, ereignis };
	} catch (fehler) {
		if (isHttpError(fehler)) {
			return {
				art: 'abweisung',
				status: fehler.status,
				meldung: fehler.body.message,
				antwort: fehlerseite(fehler.status, fehler.body.message),
				ereignis,
			};
		}
		throw fehler;
	}
}

/*
 * Ein Platzhalter für den Fall, dass ein Aufruf anders ausgeht als behauptet.
 *
 * 599 statt 0: die Response-Klasse lässt nur 200 bis 599 zu, und ein Wurf hier
 * hätte das Skript mit einem Stacktrace abgebrochen — mitten in der Prüfliste,
 * vor der Schlusszählung. Genau das ist bei einer Mutationsprobe passiert.
 * Der Platzhalter trägt einen eigenen Rumpf, damit auch der Abdruck darüber rot
 * wird und nicht bloss die eine Behauptung.
 */
const PLATZHALTER_STATUS = 599;

/** Erwartet eine durchgelassene Antwort. Meldet selbst rot, wenn nicht. */
function antwortOderRot(name: string, ausgang: Ausgang): Ausgang & { art: 'antwort' } {
	pruefen(
		name,
		ausgang.art === 'antwort',
		ausgang.art === 'abweisung' ? `abgewiesen mit ${ausgang.status}` : undefined
	);
	return ausgang.art === 'antwort'
		? ausgang
		: {
				art: 'antwort',
				antwort: new Response('(abgewiesen)', { status: PLATZHALTER_STATUS }),
				mitglied: null,
				ereignis: ausgang.ereignis,
			};
}

/** Erwartet eine Abweisung. Meldet selbst rot, wenn nicht. */
function abweisungOderRot(name: string, ausgang: Ausgang): Ausgang & { art: 'abweisung' } {
	pruefen(
		name,
		ausgang.art === 'abweisung' && ausgang.status === 403 && ausgang.meldung === KEIN_ZUGANG,
		ausgang.art === 'antwort'
			? `durchgelassen mit ${ausgang.antwort.status}`
			: `${ausgang.status}: ${ausgang.meldung}`
	);
	return ausgang.art === 'abweisung'
		? ausgang
		: {
				art: 'abweisung',
				status: PLATZHALTER_STATUS,
				meldung: '(durchgelassen)',
				antwort: new Response('(durchgelassen)', { status: PLATZHALTER_STATUS }),
				ereignis: ausgang.ereignis,
			};
}

/**
 * Der Abdruck eines Fehlerfalls: Status, alle Kopfzeilen und die Rumpfbytes der
 * Antwort **plus** jede Nebenwirkung, die an der Wurfstelle aufgezeichnet wurde.
 *
 * Der zweite Teil ist der Grund, dass dieser Vergleich etwas prüft. Ohne ihn
 * wäre der Abdruck eine reine Funktion über Status und Satz — beides schon
 * einzeln behauptet, der Vergleich also nur ein Zweitsymptom. Mit ihm fällt ein
 * setHeaders oder ein sitzungLoeschen an **einer** der beiden Wurfstellen auf.
 */
async function abdruck(ausgang: Ausgang & { art: 'abweisung' }): Promise<string> {
	const kopfzeilen = [...ausgang.antwort.headers]
		.map(([name, wert]) => `${name}: ${wert}`)
		.sort()
		.join('\n');
	const rumpf = Buffer.from(await ausgang.antwort.clone().arrayBuffer());
	return [
		`status ${ausgang.status}`,
		kopfzeilen,
		`nebenwirkungen:\n${ausgang.ereignis.nebenwirkungen()}`,
		rumpf.toString('base64'),
	].join('\n---\n');
}

// ---------------------------------------------------------------------------
// Die Routenmodule von /verwaltung und /mehr, direkt gerufen.
//
// Direkt und nicht durch den Wächter: die Adminschranke sitzt in der Route, und
// der Wächter kennt is_admin gar nicht. Was hier geprüft wird, ist genau die
// Schranke — vier Aufrufstellen, von denen jede einzeln vergessen werden kann.
// ---------------------------------------------------------------------------
type Aktion = (ereignis: RequestEvent) => Promise<unknown>;
type VerwaltungsModul = {
	load: (ereignis: RequestEvent) => unknown;
	actions: Record<string, Aktion>;
};
type MehrModul = { load: (ereignis: RequestEvent) => unknown };

let verwaltungsModul: VerwaltungsModul | null = null;
let mehrModul: MehrModul | null = null;

/*
 * Die zwei Casts gehen über `unknown`, und das ist eine Aussage: die echten
 * load-Funktionen nehmen ein ServerLoadEvent, das Ereignis oben ist ein
 * RequestEvent ohne parent, depends und untrack. Behauptet wird damit, dass
 * diese drei Angebote von keiner der beiden load-Funktionen gebraucht werden —
 * was für eine synchrone Repository-Abfrage stimmt. Ruft eine load sie je doch,
 * bricht der Aufruf mit einem TypeError, und der Rahmen unten macht daraus eine
 * benannte Verletzung statt eines stillen Durchlaufs.
 */
async function verwaltungLaden(): Promise<VerwaltungsModul> {
	verwaltungsModul ??=
		(await import('../src/routes/verwaltung/+page.server.ts')) as unknown as VerwaltungsModul;
	return verwaltungsModul;
}

async function mehrLaden(): Promise<MehrModul> {
	mehrModul ??= (await import('../src/routes/mehr/+page.server.ts')) as unknown as MehrModul;
	return mehrModul;
}

/*
 * Die Startseite aus Story 1.4. Ihre load nimmt seit Story 1.5 ein Ereignis und
 * deklariert dafür ein ServerLoadEvent — der Typ hier sagt dasselbe, nicht ein
 * RequestEvent, das eine andere Form hat.
 *
 * Dass sie daraus **allein die Adresse** liest, war bis Story 1.5 durch die
 * Signatur belegt: sie nahm gar kein Ereignis. Dieser Beleg ist mit der
 * Verbreiterung verlorengegangen und steht jetzt als eigene, ausgeführte
 * Behauptung unten — mit einem Ereignis, dessen locals und cookies beim Lesen
 * werfen.
 */
type StartseitenModul = {
	load: (ereignis: ServerLoadEvent) => unknown;
	actions: Record<string, Aktion>;
};
let startseitenModul: StartseitenModul | null = null;

async function startseiteLaden(): Promise<StartseitenModul> {
	startseitenModul ??=
		(await import('../src/routes/+page.server.ts')) as unknown as StartseitenModul;
	return startseitenModul;
}

/*
 * Der Tränkeplan aus Story 3.1. Er hat beides: eine load, die jedes aktive
 * Mitglied lesen darf, und **eine** action hinter der Adminschranke.
 */
type TraenkeplanModul = {
	load: (ereignis: ServerLoadEvent) => unknown;
	actions: Record<string, Aktion>;
};
let traenkeplanModul: TraenkeplanModul | null = null;

async function traenkeplanLaden(): Promise<TraenkeplanModul> {
	traenkeplanModul ??=
		(await import('../src/routes/traenkeplan/+page.server.ts')) as unknown as TraenkeplanModul;
	return traenkeplanModul;
}

/*
 * Die zwei Seiten der Einzelaufgabe aus Story 3.2.
 *
 * Beide loads nehmen **kein** Ereignis, und beide Typen sagen das mit —
 * derselbe Beleg wie bei /monatsplan: der Aufruf unten fährt ohne Argument, und
 * eine load, die je ein Ereignis fordert, greift auf `undefined` zu und wirft.
 *
 * `/einzelaufgaben` hat kein `actions`, und das ist keine Auslassung dieses
 * Typs, sondern eine Zusage: übernommen wird auf `/`, wo die freien
 * Einzelaufgaben stehen. Eine eigene Behauptung darunter hält sie fest.
 */
type EinzelaufgabeModul = { load: () => unknown; actions: Record<string, Aktion> };
type EinzelaufgabenModul = { load: () => unknown };
let einzelaufgabeModul: EinzelaufgabeModul | null = null;
let einzelaufgabenModul: EinzelaufgabenModul | null = null;

async function einzelaufgabeLaden(): Promise<EinzelaufgabeModul> {
	einzelaufgabeModul ??=
		(await import('../src/routes/einzelaufgabe/+page.server.ts')) as unknown as EinzelaufgabeModul;
	return einzelaufgabeModul;
}

async function einzelaufgabenLaden(): Promise<EinzelaufgabenModul> {
	einzelaufgabenModul ??=
		(await import('../src/routes/einzelaufgaben/+page.server.ts')) as unknown as EinzelaufgabenModul;
	return einzelaufgabenModul;
}

/*
 * Das Archiv vom 2026-09-17.
 *
 * Seine load nimmt **kein** Ereignis — alle sehen dieselbe Liste, und der
 * Aufruf ohne Argument weiter unten ist die Behauptung: fordert sie je eines,
 * greift sie auf undefined zu und wirft. Dieselbe Bauform wie bei WissenModul.
 *
 * `actions` fehlt im Typ, und das trägt für sich genommen nichts: `as unknown
 * as ArchivModul` löscht jede Beziehung zum echten Modul. Die Zusage steht
 * darum als ausgeführte Behauptung im Block weiter unten, gelesen am geladenen
 * Modul **und** am Quelltext — dieselbe zwei Wege wie bei /einzelaufgaben.
 */
type ArchivModul = { load: () => unknown };
let archivModul: ArchivModul | null = null;

/*
 * Die Sitzungsseite vom 2026-09-17. Ihre load **braucht** ein Ereignis: sie
 * liest locals (der Wächter hat schon abgewiesen, die Prüfung steht wegen des
 * Typs da) und die Adresse für `?abgelegt`.
 */
type SitzungenModul = {
	load: (ereignis: ServerLoadEvent) => unknown;
	actions: Record<string, Aktion>;
};
let sitzungenModul: SitzungenModul | null = null;

async function sitzungenLaden(): Promise<SitzungenModul> {
	sitzungenModul ??=
		(await import('../src/routes/sitzungen/+page.server.ts')) as unknown as SitzungenModul;
	return sitzungenModul;
}

/*
 * /wellness seit dem 2026-10-12: geprüft werden die zwei actions, die eine
 * Kultur abschliessen und den Abschluss zurücknehmen
 * (spec-wellness-abschliessen-ins-archiv.md). Die load braucht hier niemand —
 * was offen ist, liest `behandlungenLesen` direkt.
 */
type WellnessModul = { actions: Record<string, Aktion> };
let wellnessModul: WellnessModul | null = null;

async function wellnessLaden(): Promise<WellnessModul> {
	wellnessModul ??=
		(await import('../src/routes/wellness/+page.server.ts')) as unknown as WellnessModul;
	return wellnessModul;
}

/*
 * /ernte seit dem 2026-10-26: geprüft wird nur, dass `eintragen` den Ort in
 * die eine Schreibweise bringt (spec-beet-schreibweise.md). Die übrigen
 * actions und die load misst `smoke:sicht` am gerenderten Ergebnis.
 */
type ErnteModul = { actions: Record<string, Aktion> };
let ernteModul: ErnteModul | null = null;

async function ernteLaden(): Promise<ErnteModul> {
	ernteModul ??= (await import('../src/routes/ernte/+page.server.ts')) as unknown as ErnteModul;
	return ernteModul;
}

async function archivLaden(): Promise<ArchivModul> {
	archivModul ??= (await import('../src/routes/archiv/+page.server.ts')) as unknown as ArchivModul;
	return archivModul;
}

/*
 * Die zwei Wissen-Seiten aus Story 4.1.
 *
 * Die Liste bringt eine load **ohne** Ereignis mit — alle sehen dieselbe Liste,
 * es gibt keine persönliche Sicht auf Wissen —, und der Typ hier sagt das mit:
 * `load: () => unknown`. Der Aufruf weiter unten fährt ohne Argument; fordert
 * die load je eines, greift sie auf undefined zu und wirft, und der Rahmen macht
 * daraus eine benannte Verletzung. Dieselbe Bauform wie bei MonatsplanModul.
 */
/*
 * **Die load von /wissen nimmt seit dem 2026-09-20 ein Ereignis** — vorher
 * stand hier `load: () => unknown`, und der Aufruf ohne Argument war die
 * Zusage, dass die Seite weder locals noch cookies noch die Adresse liest.
 *
 * Das gilt nicht mehr: sie liest `?geloescht` aus der Adresse, seit das
 * Löschen auf /wissen/[id] hierher weiterleitet. Der alte Aufruf hat genau das
 * gemeldet, wofür der Rahmen gebaut ist — `Cannot destructure property 'url' of
 * 'undefined'` als benannte Verletzung statt eines stillen Durchlaufs, und die
 * Prüfliste brach an Ort und Stelle ab.
 */
type WissenModul = {
	load: (ereignis: unknown) => unknown;
	actions: Record<string, Aktion>;
};
let wissenModul: WissenModul | null = null;

async function wissenLaden(): Promise<WissenModul> {
	wissenModul ??= (await import('../src/routes/wissen/+page.server.ts')) as unknown as WissenModul;
	return wissenModul;
}

/*
 * Das einzelne Blatt. Anders als die Liste **braucht** seine load ein Ereignis:
 * sie liest die Kennung aus `params` und die zwei Meldungsparameter aus `url`.
 * Sie liest weiterhin weder locals noch cookies — lesen darf jedes aktive
 * Mitglied, und der Wächter hat den Rest schon abgewiesen.
 */
type BlattseitenModul = {
	load: (ereignis: ServerLoadEvent) => unknown;
	actions: Record<string, Aktion>;
};
let blattseitenModul: BlattseitenModul | null = null;

async function blattseiteLaden(): Promise<BlattseitenModul> {
	blattseitenModul ??=
		(await import('../src/routes/wissen/[id]/+page.server.ts')) as unknown as BlattseitenModul;
	return blattseitenModul;
}

/*
 * Die Dokumentseite und ihre Dateiroute, seit dem 2026-09-20.
 *
 * Die Seite braucht ein Ereignis wie das Blatt — Kennung aus `params`,
 * `?angelegt` aus `url`, `istAdmin` aus `locals`. Die Dateiroute ist **kein**
 * `+page.server.ts`, sondern ein `+server.ts`: sie hat keine load und keine
 * actions, sondern ein GET, und der Typ hier sagt genau das.
 */
type DokumentseitenModul = {
	load: (ereignis: ServerLoadEvent) => unknown;
	actions: Record<string, Aktion>;
};
let dokumentseitenModul: DokumentseitenModul | null = null;

async function dokumentseiteLaden(): Promise<DokumentseitenModul> {
	dokumentseitenModul ??=
		(await import('../src/routes/wissen/dokument/[id]/+page.server.ts')) as unknown as DokumentseitenModul;
	return dokumentseitenModul;
}

type DateiroutenModul = { GET: (ereignis: { params: Record<string, string> }) => Response };
let dateiroutenModul: DateiroutenModul | null = null;

async function dateirouteLaden(): Promise<DateiroutenModul> {
	dateiroutenModul ??=
		(await import('../src/routes/wissen/dokument/[id]/datei/+server.ts')) as unknown as DateiroutenModul;
	return dateiroutenModul;
}

/*
 * Die Erfassenseite aus Story 1.5. Sie hat **keine** load — die Seite zeigt ein
 * leeres Feld und hat nichts zu laden —, und der Typ hier sagt das mit: fügt
 * jemand eine load hinzu, ohne sie zu prüfen, fällt das hier auf.
 */
type AufgabeModul = { actions: Record<string, Aktion> };
let aufgabeModul: AufgabeModul | null = null;

async function aufgabeLaden(): Promise<AufgabeModul> {
	aufgabeModul ??=
		(await import('../src/routes/aufgabe/+page.server.ts')) as unknown as AufgabeModul;
	return aufgabeModul;
}

/*
 * Die Massen-Eingabe aus Story 2.1. Anders als /aufgabe bringt sie eine load
 * mit — sie gibt die Vorbelegung des Datumsfeldes —, und die nimmt **kein**
 * Ereignis: sie liest weder locals noch cookies noch die Adresse.
 *
 * Der Typ hier belegt das **nicht**. `as unknown as MonatsplanModul` löscht jede
 * Beziehung zum echten Modul; er beschreibt, wie dieses Skript das Modul
 * benutzt, und nicht, wie das Modul aussieht. Was trägt, ist der Aufruf weiter
 * unten: `monatsplan.load()` fährt **ohne Argument**. Fordert die load je ein
 * Ereignis, greift sie auf `undefined` zu und wirft — und der Rahmen unten macht
 * daraus eine benannte Verletzung statt eines stillen Durchlaufs.
 */
type MonatsplanModul = {
	load: () => unknown;
	actions: Record<string, Aktion>;
};
let monatsplanModul: MonatsplanModul | null = null;

async function monatsplanLaden(): Promise<MonatsplanModul> {
	monatsplanModul ??=
		(await import('../src/routes/monatsplan/+page.server.ts')) as unknown as MonatsplanModul;
	return monatsplanModul;
}

/**
 * Die drei Ausgänge, die eine load oder eine action nehmen kann.
 *
 * `redirect()` wirft, `fail()` gibt zurück — beides muss beobachtbar sein, sonst
 * liesse sich eine 303 nicht von einem stillen Erfolg unterscheiden.
 */
type Routenausgang =
	| { art: 'wert'; wert: Record<string, unknown> }
	| { art: 'weiter'; status: number; ort: string }
	| { art: 'fehlschlag'; status: number; daten: Record<string, unknown> };

async function routenausgang(lauf: () => unknown): Promise<Routenausgang> {
	try {
		const ergebnis = await lauf();
		if (isActionFailure(ergebnis)) {
			return {
				art: 'fehlschlag',
				status: ergebnis.status,
				daten: (ergebnis.data ?? {}) as Record<string, unknown>,
			};
		}
		return { art: 'wert', wert: (ergebnis ?? {}) as Record<string, unknown> };
	} catch (fehler) {
		if (isRedirect(fehler)) {
			return { art: 'weiter', status: fehler.status, ort: fehler.location };
		}
		throw fehler;
	}
}

/** Ein Ereignis mit gesetztem locals.mitglied — so, wie der Wächter es ablegt. */
function alsMitglied(
	pfad: string,
	mitglied: AngemeldetesMitglied | null,
	formular?: Record<string, string | Blob>
): Ereignis {
	const ereignis = new Ereignis(pfad, undefined, formular);
	ereignis.locals.mitglied = mitglied;
	return ereignis;
}

/** Behauptet eine Weiterleitung mit 303 auf `/` — die Antwort der Adminschranke. */
function wegGeleitet(name: string, ausgang: Routenausgang): void {
	pruefen(
		name,
		ausgang.art === 'weiter' && ausgang.status === 303 && ausgang.ort === '/',
		ausgang.art === 'weiter' ? `${ausgang.status} auf ${ausgang.ort}` : `Ausgang ${ausgang.art}`
	);
}

/** Behauptet einen Fehlschlag mit 400 und genau diesem Satz. */
function abgewiesen(name: string, ausgang: Routenausgang, satz: string): void {
	pruefen(
		name,
		ausgang.art === 'fehlschlag' && ausgang.status === 400 && ausgang.daten.meldung === satz,
		ausgang.art === 'fehlschlag'
			? `${ausgang.status}: ${JSON.stringify(ausgang.daten.meldung)}`
			: `Ausgang ${ausgang.art}`
	);
}

/** Die vollständige Mitgliedszeile als Zeichenkette — samt Hash, für Vergleiche. */
function zeileAbdruck(id: number): string {
	const zeile = datenbank().select().from(members).where(eq(members.id, id)).get();
	return JSON.stringify(zeile ?? null);
}

/**
 * Legt eine Aufgabe an — mit **ausdrücklichem** created_at.
 *
 * Direkt über Drizzle und nicht über die Repository-Funktion aufgabeAnlegen,
 * die es seit Story 1.5 gibt: die nimmt **kein** created_at entgegen, weil der
 * Zeitstempel dort aus dem Schema kommt ($defaultFn). Genau das braucht diese
 * Hilfe aber. Gate-Regel 9 verbietet den direkten Zugriff nur unter src/routes/.
 *
 * Der Zeitstempel steht hier statt aus $defaultFn zu kommen, damit die
 * Reihenfolge der Liste prüfbar ist: die drei Aufgaben werden **nicht** in der
 * Reihenfolge ihres created_at eingefügt. Ohne das liesse sich „älteste zuerst"
 * nicht von „nach Id" unterscheiden, und eine Sortierung nach der Id wäre grün.
 *
 * `dueAt` ist optional, weil eine vor Ort erfasste Aufgabe keine Frist hat —
 * genau die Lücke, die Story 2.2 mit COALESCE(due_at, created_at) abfängt. Wer
 * eine Planaufgabe säen will, gibt den dritten Wert mit.
 */
function aufgabeSaen(text: string, createdAt: number, dueAt?: number): number {
	return datenbank()
		.insert(tasks)
		.values({ text, createdAt, dueAt } satisfies NewTask)
		.returning({ id: tasks.id })
		.get().id;
}

/** Die vollständige Aufgabenzeile als Zeichenkette — samt Erledigt-Spalten. */
function aufgabenAbdruck(id: number): string {
	const zeile = datenbank().select().from(tasks).where(eq(tasks.id, id)).get();
	return JSON.stringify(zeile ?? null);
}

/** Die vollständige Aufgabe zu einer Id, oder null. */
function aufgabeLesen(id: number) {
	return datenbank().select().from(tasks).where(eq(tasks.id, id)).get() ?? null;
}

/**
 * Steht in diesen Daten irgendwo eine Erledigt-Spalte?
 *
 * Gesucht wird nach dem **Feldnamen**, nicht nach einem Wert: completed_by ist
 * bei einer offenen Aufgabe null, und eine Projektion, die das Feld aufnimmt,
 * fiele bei einer Wertsuche nicht auf — sie würde erst dann auffallen, wenn
 * wirklich jemand abgehakt hat und die Zeile trotzdem noch in der Liste steht.
 * AD-5 verbietet die Zuordnung und nicht bloss ihren sichtbaren Wert.
 */
function nenntErledigt(daten: unknown): boolean {
	return /completed/i.test(JSON.stringify(daten));
}

/**
 * Die Ids der offenen Aufgaben in der Reihenfolge, in der die load sie liefert.
 *
 * `nurIds` schneidet die Antwort auf die Zeilen zu, die der fragende Block
 * **selbst gesät** hat. Ohne diesen Filter sagt jede Reihenfolgebehauptung
 * etwas über den ganzen Tabelleninhalt zu, und das ist mehr, als sie meint:
 * ein späterer Block, der Aufgaben mit älterem created_at anlegt, stellt sie
 * vor alles Frühere und macht die festen Id-Ketten rot, ohne dass an der
 * Sortierung etwas falsch wäre. Genau das tut der Story-2.2-Block mit seinen
 * bis zu 60 Tage alten Zeitstempeln; er filtert aus demselben Grund über
 * `gesaeteIds`, und seit dieser Fassung tun es die älteren Ketten auch.
 *
 * Zugesagt ist damit die **relative** Reihenfolge der eigenen Zeilen. Dass eine
 * fremde dazwischensteht, ist keine gebrochene Zusage — dass eine eigene fehlt
 * oder an falscher Stelle steht, weiterhin schon.
 */
function offeneReihenfolge(
	ausgang: Routenausgang,
	nurIds?: readonly (number | undefined)[]
): string {
	const zeilen = (wertVon(ausgang).aufgaben ?? []) as { id: number }[];
	const eigene = nurIds === undefined ? null : new Set(nurIds);
	return zeilen
		.map((zeile) => zeile.id)
		.filter((id) => eigene === null || eigene.has(id))
		.join(' | ');
}

/** Der Rückgabewert einer geglückten load oder action, oder ein leeres Objekt. */
function wertVon(ausgang: Routenausgang): Record<string, unknown> {
	return ausgang.art === 'wert' ? ausgang.wert : {};
}

/** Die Daten eines Fehlschlags, oder ein leeres Objekt. */
function datenVon(ausgang: Routenausgang): Record<string, unknown> {
	return ausgang.art === 'fehlschlag' ? ausgang.daten : {};
}

/**
 * Trägt dieser Rückgabewert irgendwo ein Token?
 *
 * Gesucht wird nach der **Form, in der ein Token den Server verlässt**: als
 * Feld `link` oder als Pfad `/i/<43 Zeichen>`. Ein nacktes
 * `/[A-Za-z0-9_-]{43}/` wäre hier falsch und war es: die zurückgegebene
 * Eingabe eines 81 Zeichen langen Namens erfüllt dieses Muster von selbst, und
 * die Behauptung wurde rot, ohne dass etwas ausgelaufen war. Ein Prüfmuster,
 * das auf harmlosen Eingaben anschlägt, wird beim nächsten roten Lauf
 * abgeschwächt statt gelesen.
 */
function traegtToken(daten: Record<string, unknown>): boolean {
	const text = JSON.stringify(daten);
	return 'link' in daten || /\/i\/[A-Za-z0-9_-]{43}/.test(text);
}

/** Ein Feld als Zeichenkette; alles andere wird zur leeren Zeichenkette. */
function textFeld(daten: Record<string, unknown>, feld: string): string {
	const wert = daten[feld];
	return typeof wert === 'string' ? wert : '';
}

/** Alle Token-Hashes der Datenbank. Für die Suche im ausgelieferten Zustand. */
function alleHashes(): string[] {
	return datenbank()
		.select({ hash: members.inviteTokenHash })
		.from(members)
		.all()
		.map((zeile) => zeile.hash);
}

/**
 * Behauptet die **fünf** Attribute des einzigen Zugangsmittels der Anwendung.
 * `secure` gehört dazu: es war das eine ungeprüfte, und `secure: false` liess in
 * Iteration 3 alle Tore grün.
 */
function cookieAttributePruefen(wo: string, setzung: Setzung | undefined): void {
	if (setzung === undefined) {
		for (const was of [
			'gesetzt',
			'httpOnly',
			'sameSite lax',
			'path /',
			'maxAge ein Jahr',
			'secure',
		]) {
			pruefen(`${wo}: ${was}`, false, 'keine Setzung aufgezeichnet');
		}
		return;
	}
	pruefen(`${wo}: gesetzt`, setzung.wert.length > 0);
	pruefenGleich(`${wo}: httpOnly`, setzung.optionen.httpOnly, true);
	pruefenGleich(`${wo}: sameSite lax`, setzung.optionen.sameSite, 'lax');
	pruefenGleich(`${wo}: path /`, setzung.optionen.path, '/');
	pruefenGleich(`${wo}: maxAge ein Jahr`, setzung.optionen.maxAge, EIN_JAHR);
	// secure hängt an NODE_ENV: in der Entwicklung muss es fehlen, sonst kommt
	// das Cookie über http://localhost nie an. Hier läuft NODE_ENV nicht auf
	// 'development', also muss es stehen.
	pruefenGleich(`${wo}: secure ausserhalb der Entwicklung`, setzung.optionen.secure, true);
}

/** Fängt console.error ein, um Protokollzeilen behaupten zu können. */
async function protokollMitschreiben(lauf: () => Promise<void> | void): Promise<string> {
	const zeilen: string[] = [];
	const echt = console.error;
	console.error = (...teile: unknown[]) => {
		zeilen.push(teile.map((teil) => String(teil)).join(' '));
	};
	try {
		await lauf();
	} finally {
		console.error = echt;
	}
	return zeilen.join('\n');
}

// ===========================================================================
// Der Rahmen. Jeder unerwartete Wurf wird hier eine benannte Verletzung, die
// Wegwerfverzeichnisse werden weggeräumt, und der Prozess endet mit 1.
//
// gate.mjs verspricht dasselbe ausdrücklich: "Auch ein unerwarteter Fehler ist
// ein benannter Verstoss, nie ein Stacktrace." Dieses Skript ist derselbe
// Testersatz und hielt es nicht — ein TypeError in der Attrappe lieferte einen
// nackten Stacktrace, null benannte Zeilen und keine Schlusszählung.
// ===========================================================================
try {
	fehlerVorlage = await fehlervorlageLaden();

	// -----------------------------------------------------------------------
	// Der fehlende-Verzeichnis-Zweig — und zwar vor allem anderen
	// -----------------------------------------------------------------------
	/*
	 * src/lib/server/db/index.ts prüft mit existsSync, ob das Verzeichnis der
	 * Datenbank da ist, und wirft sonst mit dem Verzeichnis im Text. Auf genau
	 * diesem Zweig ruht die /data/db-Konstruktion des Betriebsstapels: das
	 * Named Volume hängt auf /data, die Datei liegt unter /data/db/db.sqlite,
	 * und ein verlorenes Volume lässt /data/db fehlen. Der Container endet dann
	 * laut, statt still eine leere Datenbank anzulegen und der Gemeinschaft
	 * `Nichts offen.` ohne jeden Hinweis auf den Datenverlust zu zeigen.
	 *
	 * Gedeckt hat das bis hierher nichts: jeder DATABASE_PATH dieses Skripts
	 * zeigt in ein vorhandenes Verzeichnis, der Zweig wurde nie betreten. Wer
	 * den Wächter durch ein mkdirSync(…, { recursive: true }) ersetzte, bekam
	 * grünes lint, grünes check — und den stillen Leerstart zurück.
	 *
	 * Diese Behauptung steht **vor** datenschichtStarten() und muss dort
	 * bleiben. Die Schicht merkt sich ihre Verbindung, ein zweiter Aufruf tut
	 * nichts; nach dem ersten erfolgreichen Start ist dieser Zweig im selben
	 * Prozess nicht mehr auszulösen. Das ist kein stilles Risiko: rutscht die
	 * Behauptung je dahinter, wirft startPruefen nicht mehr und sie wird rot.
	 */
	{
		const gemerkterPfad = process.env.DATABASE_PATH;
		const fehlendesVerzeichnis = join(arbeit, 'kein-solches-verzeichnis');
		process.env.DATABASE_PATH = join(fehlendesVerzeichnis, 'db.sqlite');
		let fehlendMeldung: string | null = null;
		try {
			startPruefen();
		} catch (fehler) {
			fehlendMeldung = fehler instanceof Error ? fehler.message : String(fehler);
		}
		process.env.DATABASE_PATH = gemerkterPfad;
		pruefen(
			'startPruefen wirft, wenn das Verzeichnis der Datenbank fehlt, und nennt das Verzeichnis',
			fehlendMeldung !== null && fehlendMeldung.includes(fehlendesVerzeichnis),
			fehlendMeldung ?? 'kein Wurf — der existsSync-Wächter in db/index.ts greift nicht mehr'
		);
	}

	// -----------------------------------------------------------------------
	// Datenschicht auf leerer Datei
	// -----------------------------------------------------------------------
	datenschichtStarten();
	pruefenGleich('leeres System hat null Mitglieder', mitgliederZaehlen(), 0);

	const annaToken = tokenErzeugen();
	const anna = mitgliedAnlegen({
		name: 'Anna',
		inviteTokenHash: tokenHashen(annaToken),
		isAdmin: true,
	});
	pruefen('Datenschicht startet auf leerer Datei', anna.id > 0);
	pruefenGleich('is_admin kommt als echtes boolean zurück', anna.isAdmin, true);
	pruefenGleich('is_active steht ohne Angabe auf true', anna.isActive, true);

	// -----------------------------------------------------------------------
	// startPruefen und init — ausgeführt, nicht angenommen
	// -----------------------------------------------------------------------
	let startGeworfen: string | null = null;
	try {
		startPruefen();
	} catch (fehler) {
		startGeworfen = fehler instanceof Error ? fehler.message : String(fehler);
	}
	pruefen(
		'startPruefen läuft mit vollständiger Umgebung durch',
		startGeworfen === null,
		startGeworfen ?? undefined
	);

	// DATABASE_PATH fehlt in dieser Aufzählung mit Absicht: sein Fehlen und sein
	// Zeigen ins Leere sind beide geprüft, aber weiter oben — die Datenschicht
	// merkt sich ihre Verbindung und wirft hier unten nicht mehr.
	for (const [was, name] of [
		['SESSION_SECRET', 'SESSION_SECRET'],
		['ORIGIN', 'ORIGIN'],
	] as const) {
		const gemerkt = process.env[was];
		delete process.env[was];
		let meldung: string | null = null;
		try {
			startPruefen();
		} catch (fehler) {
			meldung = fehler instanceof Error ? fehler.message : String(fehler);
		}
		process.env[was] = gemerkt;
		pruefen(
			`startPruefen wirft ohne ${name} und benennt die Variable`,
			meldung !== null && meldung.includes(name),
			meldung ?? 'kein Wurf'
		);
	}

	// Der Hook selbst: nur im Unterprozess beobachtbar, weil er beendet. Damit
	// fällt auch auf, wenn jemand process.exit(1) entfernt oder den Aufruf in ein
	// schluckendes catch wickelt.
	const initUmgebung: Record<string, string | undefined> = {
		...process.env,
		DATABASE_PATH: join(arbeit, 'init-probe.sqlite'),
	};
	delete initUmgebung.ORIGIN;
	const initLauf = starten(
		[
			'--input-type=module',
			'-e',
			`const m = await import(${JSON.stringify(pathToFileURL(join(wurzel, 'src', 'hooks.server.ts')).href)});` +
				'await m.init();' +
				"console.log('init ist durchgelaufen');",
		],
		initUmgebung
	);
	pruefenGleich('der init-Hook endet ohne ORIGIN mit Exit 1', initLauf.status, 1);
	pruefen(
		'der init-Hook nennt die fehlende Variable',
		(initLauf.stderr ?? '').includes('ORIGIN'),
		JSON.stringify((initLauf.stderr ?? '').slice(0, 120))
	);
	pruefen(
		'der init-Hook gibt keinen Stacktrace aus',
		!/^\s+at /m.test(`${initLauf.stdout ?? ''}${initLauf.stderr ?? ''}`)
	);
	pruefen(
		'der init-Hook läuft nicht weiter, wenn eine Prüfung fehlschlägt',
		!(initLauf.stdout ?? '').includes('init ist durchgelaufen')
	);

	// -----------------------------------------------------------------------
	// Einlösen über den echten Wächter samt Route
	// -----------------------------------------------------------------------
	const eingeloest = antwortOderRot(
		'gültiges Token wird eingelöst',
		await aufrufen(`/i/${annaToken}`)
	);
	pruefenGleich('Einlösen antwortet 303', eingeloest.antwort.status, 303);
	pruefenGleich('Einlösen leitet auf / weiter', eingeloest.antwort.headers.get('location'), '/');
	pruefenGleich(
		'die tokentragende Antwort trägt Referrer-Policy: no-referrer',
		eingeloest.antwort.headers.get('referrer-policy'),
		'no-referrer'
	);
	cookieAttributePruefen('Einlöseroute', eingeloest.ereignis.kekse.letzteSetzung('sitzung'));
	pruefenGleich(
		'die Einlöseroute setzt genau ein Cookie',
		eingeloest.ereignis.kekse.setzungen.length,
		1
	);

	const gueltigerKeks = eingeloest.ereignis.kekse.get('sitzung');
	pruefen('das Einlösen hinterlässt einen Keks', gueltigerKeks !== undefined);

	// Mit Schrägstrich am Ende: der Bypass greift, die Route löst dasselbe Token ein.
	const mitSchraegstrich = antwortOderRot(
		'Link mit Schrägstrich am Ende wird eingelöst',
		await aufrufen(`/i/${annaToken}/`)
	);
	pruefenGleich('auch dort 303', mitSchraegstrich.antwort.status, 303);

	// -----------------------------------------------------------------------
	// Zweites Gerät.
	//
	// Hier wird ausdrücklich **nicht** behauptet, dass die zwei Kekse
	// verschieden aussehen: iat und exp sind sekundengenau, zwei Einlösungen im
	// selben Sekundenfenster ergeben ein byte-identisches JWT. Behauptet wird,
	// was die Zusage wirklich ausmacht — jede Einlösung stellt ihr eigenes
	// Cookie aus, und beide werden angenommen, ohne dass die erste erlischt.
	// Dass der Signierer nicht einfach einen festen Wert liefert, belegt der
	// Vergleich zweier Sitzungen für zwei verschiedene Mitglieder darunter.
	// -----------------------------------------------------------------------
	const zweitesGeraet = antwortOderRot(
		'dasselbe Token auf einem zweiten Gerät',
		await aufrufen(`/i/${annaToken}`)
	);
	pruefenGleich(
		'die zweite Einlösung stellt ihr eigenes Cookie aus',
		zweitesGeraet.ereignis.kekse.setzungen.length,
		1
	);
	const keksZwei = zweitesGeraet.ereignis.kekse.get('sitzung');
	const durchZwei = antwortOderRot('zweites Gerät kommt durch', await aufrufen('/', keksZwei));
	const durchEins = antwortOderRot(
		'die erste Sitzung bleibt gültig',
		await aufrufen('/', gueltigerKeks)
	);
	pruefenGleich('zweites Gerät sieht die Liste', durchZwei.antwort.status, 200);
	pruefenGleich('erstes Gerät sieht die Liste', durchEins.antwort.status, 200);

	const berta = mitgliedAnlegen({
		name: 'Berta',
		inviteTokenHash: tokenHashen(tokenErzeugen()),
		isAdmin: false,
	});
	const keksAnna = new Kekse();
	const keksBerta = new Kekse();
	await sitzungAusstellen(keksAnna.alsCookies(), anna.id);
	await sitzungAusstellen(keksBerta.alsCookies(), berta.id);
	pruefen(
		'zwei Mitglieder bekommen verschiedene Sitzungen — der Signierer liefert keinen festen Wert',
		keksAnna.get('sitzung') !== keksBerta.get('sitzung')
	);

	// -----------------------------------------------------------------------
	// Wiederkehr: locals, Kopfzeile, gleitende Erneuerung
	// -----------------------------------------------------------------------
	const mitglied = durchEins.mitglied as Record<string, unknown> | null;
	pruefenGleich('locals.mitglied ist gesetzt', mitglied?.id, anna.id);
	pruefenGleich('locals.mitglied trägt den Namen', mitglied?.name, 'Anna');
	pruefen(
		'locals.mitglied trägt die Hash-Spalte nicht',
		mitglied !== null && !('inviteTokenHash' in mitglied),
		JSON.stringify(Object.keys(mitglied ?? {}))
	);
	pruefenGleich(
		'Referrer-Policy: no-referrer auf dem gewachten Pfad',
		durchEins.antwort.headers.get('referrer-policy'),
		'no-referrer'
	);
	// Genau eine Setzung: die Saat des eingehenden Cookies zählt nicht mit, sonst
	// wäre die Schwelle schon durch die Vorbereitung erfüllt.
	pruefenGleich(
		'der Wächter erneuert das Cookie genau einmal',
		durchEins.ereignis.kekse.setzungen.length,
		1
	);
	cookieAttributePruefen('gleitende Erneuerung', durchEins.ereignis.kekse.letzteSetzung('sitzung'));
	pruefenGleich(
		'der Wächter setzt auf dem Erfolgspfad keine eigene Kopfzeile über setHeaders',
		durchEins.ereignis.gesetzteKopfzeilen.length,
		0
	);

	// sitzungLoeschen behält dieselben Attribute — sonst löscht der Browser ein
	// anderes Cookie als das gesetzte.
	const loeschKekse = new Kekse();
	sitzungLoeschen(loeschKekse.alsCookies());
	const geloescht = loeschKekse.letzteSetzung('sitzung');
	pruefenGleich('sitzungLoeschen setzt maxAge 0', geloescht?.optionen.maxAge, 0);
	pruefenGleich('sitzungLoeschen behält path /', geloescht?.optionen.path, '/');
	pruefenGleich('sitzungLoeschen behält httpOnly', geloescht?.optionen.httpOnly, true);
	pruefenGleich('sitzungLoeschen behält secure', geloescht?.optionen.secure, true);

	// -----------------------------------------------------------------------
	// Widerruf einer bereits **lebenden** Sitzung.
	// -----------------------------------------------------------------------
	const doraToken = tokenErzeugen();
	const dora = mitgliedAnlegen({
		name: 'Dora',
		inviteTokenHash: tokenHashen(doraToken),
		isAdmin: false,
	});
	const doraKekse = new Kekse();
	await sitzungAusstellen(doraKekse.alsCookies(), dora.id);
	const doraKeks = doraKekse.get('sitzung');
	const doraVorher = antwortOderRot(
		'lebende Sitzung: Aufruf gelingt vor dem Widerruf',
		await aufrufen('/', doraKeks)
	);
	pruefenGleich('lebende Sitzung sieht die Liste', doraVorher.antwort.status, 200);

	datenbank().update(members).set({ isActive: false }).where(eq(members.id, dora.id)).run();

	const doraNachher = abweisungOderRot(
		'lebende Sitzung: derselbe Keks wird nach dem Widerruf abgewiesen',
		await aufrufen('/', doraKeks)
	);
	const doraZweiterVersuch = abweisungOderRot(
		'und beim zweiten Versuch ebenso',
		await aufrufen('/', doraKeks)
	);
	const doraEinloesen = abweisungOderRot(
		'widerrufenes gespeichertes Token wird von der Einlöseroute abgewiesen',
		await aufrufen(`/i/${doraToken}`)
	);

	// -----------------------------------------------------------------------
	// Der Einlösepfad umgeht den Wächter
	// -----------------------------------------------------------------------
	const bypass = antwortOderRot(
		'Einlösepfad ohne Cookie erreicht die Route statt der 403',
		await aufrufen(`/i/${annaToken}/`)
	);
	pruefenGleich('dort ist locals.mitglied null', bypass.mitglied, null);
	const zuTief = abweisungOderRot(
		'ein tieferer Pfad unter /i/ umgeht den Wächter nicht',
		await aufrufen('/i/eins/zwei')
	);

	// -----------------------------------------------------------------------
	// Die Fälle ohne Zugang
	// -----------------------------------------------------------------------
	const ohneKeks = abweisungOderRot('ohne Zugang: kein Cookie', await aufrufen('/'));
	const kaputterKeks = abweisungOderRot(
		'ohne Zugang: Cookie manipuliert',
		await aufrufen('/', `${(gueltigerKeks ?? '').slice(0, -4)}xxxx`)
	);
	const unbekanntesToken = abweisungOderRot(
		'ohne Zugang: Token unbekannt',
		await aufrufen(`/i/${tokenErzeugen()}`)
	);

	const geloeschteZeile = new Kekse();
	await sitzungAusstellen(geloeschteZeile.alsCookies(), 999_999);
	const zeileWeg = abweisungOderRot(
		'ohne Zugang: Cookie gültig, Mitgliedszeile weg',
		await aufrufen('/', geloeschteZeile.get('sitzung'))
	);

	// Keine Nebenwirkung an einer Wurfstelle: kein Cookie, keine Kopfzeile.
	// Diese zwei Behauptungen lesen aufgezeichnete Nebenwirkungen, nicht ein
	// Literal aus fehlerseite() — ein sitzungLoeschen vor dem Wurf fällt auf.
	for (const [name, fall] of [
		['Wächter', ohneKeks],
		['Einlöseroute', unbekanntesToken],
	] as const) {
		pruefenGleich(
			`${name}: die Wurfstelle setzt kein Cookie`,
			fall.ereignis.kekse.setzungen.length,
			0
		);
		pruefenGleich(
			`${name}: die Wurfstelle registriert keine Kopfzeile`,
			fall.ereignis.gesetzteKopfzeilen.length,
			0
		);
	}

	// Abdruck über echte Antwortobjekte **samt aufgezeichneten Nebenwirkungen**.
	const abdruecke = await Promise.all(
		[ohneKeks, kaputterKeks, unbekanntesToken, doraNachher].map(abdruck)
	);
	pruefen(
		'die vier Fälle ohne Zugang sind ununterscheidbar, samt Kopfzeilen und Nebenwirkungen',
		new Set(abdruecke).size === 1,
		`${new Set(abdruecke).size} verschiedene Abdrücke`
	);
	pruefen(
		'auch fehlende Mitgliedszeile, zweiter Versuch, widerrufenes Token und tiefer Pfad fallen zusammen',
		new Set([
			...abdruecke,
			await abdruck(zeileWeg),
			await abdruck(doraZweiterVersuch),
			await abdruck(doraEinloesen),
			await abdruck(zuTief),
		]).size === 1
	);

	// Der Satz muss in der einzigen sichtbaren Zeile stehen.
	const seite = await ohneKeks.antwort.clone().text();
	const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(seite);
	pruefenGleich('das gerenderte h1 trägt genau den vorgeschriebenen Satz', h1?.[1], KEIN_ZUGANG);
	pruefen(
		'die gerenderte Fehlerseite ist ein HTML-Dokument',
		seite.trimStart().toLowerCase().startsWith('<!doctype html>')
	);

	// -----------------------------------------------------------------------
	// handleError — ausgeführt
	// -----------------------------------------------------------------------
	const vierNullVier = new Ereignis('/gibtsnicht');
	let vierNullVierAntwort: unknown;
	const vierNullVierProtokoll = await protokollMitschreiben(async () => {
		vierNullVierAntwort = await handleError({
			error: new Error('Not Found'),
			event: vierNullVier.alsRequestEvent(),
			status: 404,
			message: 'Not Found',
		});
	});
	pruefenGleich(
		'handleError gibt einem unbekannten Pfad seinen eigenen Satz',
		(vierNullVierAntwort as { message?: string } | undefined)?.message,
		NICHT_GEFUNDEN
	);
	pruefenGleich('ein 404 landet nicht in der Fehlerausgabe', vierNullVierProtokoll, '');

	const fuenfHundert = new Ereignis('/');
	let fuenfHundertAntwort: unknown;
	const fuenfHundertProtokoll = await protokollMitschreiben(async () => {
		fuenfHundertAntwort = await handleError({
			error: new Error('kaputt'),
			event: fuenfHundert.alsRequestEvent(),
			status: 500,
			message: 'Internal Error',
		});
	});
	pruefenGleich(
		'handleError gibt statt "Internal Error" einen deutschen Satz zurück',
		(fuenfHundertAntwort as { message?: string } | undefined)?.message,
		UNERWARTETER_FEHLER
	);
	pruefen(
		'ein 500 wird protokolliert',
		fuenfHundertProtokoll.includes('500') && fuenfHundertProtokoll.includes('kaputt'),
		JSON.stringify(fuenfHundertProtokoll)
	);

	// Die Token-Schwärzung: der Klartext darf in keiner Protokollzeile stehen.
	const tokenImPfad = tokenErzeugen();
	const mitToken = new Ereignis(`/i/${tokenImPfad}`);
	const tokenProtokoll = await protokollMitschreiben(async () => {
		await handleError({
			error: new Error('kaputt'),
			event: mitToken.alsRequestEvent(),
			status: 500,
			message: 'Internal Error',
		});
	});
	pruefen(
		'handleError schreibt kein Klartext-Token ins Protokoll',
		!tokenProtokoll.includes(tokenImPfad),
		JSON.stringify(tokenProtokoll)
	);
	pruefen(
		'handleError protokolliert den Pfad geschwärzt',
		tokenProtokoll.includes('/i/'),
		JSON.stringify(tokenProtokoll)
	);

	// -----------------------------------------------------------------------
	// src/error.html — die rahmenlose Minimalseite
	// -----------------------------------------------------------------------
	const vorlage = readFileSync(join(wurzel, 'src', 'error.html'), 'utf8');
	pruefen('src/error.html steht auf lang="de"', vorlage.includes('<html lang="de">'));
	pruefenGleich('src/error.html hat genau ein h1', (vorlage.match(/<h1\b/g) ?? []).length, 1);
	pruefen(
		'src/error.html füllt das h1 aus dem Rumpf des Wurfs',
		vorlage.includes('%sveltekit.error.message%')
	);
	pruefen(
		'src/error.html verweist auf nichts von draussen',
		!/<link\b/.test(vorlage) && !/@import/.test(vorlage) && !/\ssrc=/.test(vorlage)
	);
	pruefen(
		'src/error.html trägt keine Titel- und keine Navigationsleiste',
		!/title-bar|nav-bar/.test(vorlage)
	);
	pruefen(
		'src/error.html trägt meta referrer no-referrer',
		/<meta\s+name="referrer"\s+content="no-referrer"/.test(vorlage)
	);
	// Hex-Werte und GrayText prüft Regel 1 des Tors, mit Fehlerproben dahinter.
	// Hier steht darum nur, was das Tor nicht liest.

	// -----------------------------------------------------------------------
	// SESSION_SECRET: die Prüfung selbst ausführen
	// -----------------------------------------------------------------------
	for (const [wie, wert] of [
		['leer', ''],
		['31 Zeichen', 'a'.repeat(30) + 'b'],
		['32 gleiche Zeichen', 'a'.repeat(32)],
	] as const) {
		process.env.SESSION_SECRET = wert;
		let geworfen = false;
		try {
			sitzungsgeheimnisPruefen();
		} catch {
			geworfen = true;
		}
		pruefen(`SESSION_SECRET ${wie} wird abgewiesen`, geworfen);
	}
	process.env.SESSION_SECRET = GUTES_GEHEIMNIS;
	let gutGeworfen = false;
	try {
		sitzungsgeheimnisPruefen();
	} catch {
		gutGeworfen = true;
	}
	pruefen('ein brauchbares SESSION_SECRET wird angenommen', !gutGeworfen);

	// -----------------------------------------------------------------------
	// create-admin
	// -----------------------------------------------------------------------
	const ohneNamen = wegwerfVerzeichnis('gartenplaner-smoke-ohne-namen-');
	const laufOhneNamen = starten(['scripts/create-admin.ts'], {
		...process.env,
		DATABASE_PATH: join(ohneNamen, 'db.sqlite'),
		ORIGIN: HERKUNFT,
	});
	pruefen(
		'create-admin ohne Namen endet mit 1 und einer Meldung',
		laufOhneNamen.status === 1 && laufOhneNamen.stderr.includes(NAME_FEHLT),
		`Status ${laufOhneNamen.status}, stderr ${JSON.stringify(laufOhneNamen.stderr)}`
	);
	pruefenGleich(
		'create-admin ohne Namen legt keine Datenbankdatei an',
		readdirSync(ohneNamen).length,
		0
	);
	rmSync(ohneNamen, { recursive: true, force: true });

	/*
	 * Die zwei Namen, die das Skript bis Story 3.0.1 **durchliess**.
	 *
	 * Es prüfte mit einer eigenen Kette — `.replace(/\s+/g, ' ').trim()` und ein
	 * Vergleich auf die leere Zeichenkette —, also ohne Nullbreiten-Sieb und ohne
	 * Längengrenze. Ein Name aus reinen Nullbreiten-Zeichen legte damit das erste,
	 * einzige und mit Adminrechten ausgestattete Mitglied als leere Lücke an; die
	 * Oberfläche wies denselben Namen seit Story 1.3 ab. Das ist der ausgeführte
	 * Beweis dafür, dass die Regel ein geteiltes Modul sein muss.
	 *
	 * Behauptet wird zugleich die Reihenfolge: der Abbruch fällt **vor**
	 * datenschichtStarten, es entsteht also keine Datei. Ohne diese Hälfte bliebe
	 * eine Prüfung, die erst nach dem Anlegen der Datenbank abwiese, grün.
	 */
	for (const [wie, argument, satz] of [
		['aus Nullbreiten-Zeichen', '\u200B\u200C\u200D\u2060\uFEFF', NAME_FEHLT],
		['über 80 Zeichen', 'A'.repeat(NAME_HOECHSTLAENGE + 1), NAME_ZU_LANG],
	] as const) {
		const verzeichnis = wegwerfVerzeichnis('gartenplaner-smoke-name-');
		const lauf = starten(['scripts/create-admin.ts', argument], {
			...process.env,
			DATABASE_PATH: join(verzeichnis, 'db.sqlite'),
			ORIGIN: HERKUNFT,
		});
		pruefen(
			`create-admin weist einen Namen ${wie} ab, bevor die Datenschicht startet`,
			lauf.status === 1 && lauf.stderr.includes(satz) && readdirSync(verzeichnis).length === 0,
			`Status ${lauf.status}, ${readdirSync(verzeichnis).length} Datei(en), stderr ${JSON.stringify(lauf.stderr.slice(0, 120))}`
		);
		rmSync(verzeichnis, { recursive: true, force: true });
	}

	const ohneHerkunft = wegwerfVerzeichnis('gartenplaner-smoke-ohne-origin-');
	const umgebungOhneOrigin: Record<string, string | undefined> = {
		...process.env,
		DATABASE_PATH: join(ohneHerkunft, 'db.sqlite'),
	};
	delete umgebungOhneOrigin.ORIGIN;
	const laufOhneOrigin = starten(['scripts/create-admin.ts', 'Dora'], umgebungOhneOrigin);
	pruefen(
		'create-admin ohne ORIGIN endet mit 1 und legt keine Datenbank an',
		laufOhneOrigin.status === 1 && readdirSync(ohneHerkunft).length === 0,
		`Status ${laufOhneOrigin.status}`
	);
	rmSync(ohneHerkunft, { recursive: true, force: true });

	for (const [wie, wert] of [
		['Pfad', `${HERKUNFT}/app?x=1`],
		['Fragment', `${HERKUNFT}#irgendwo`],
	] as const) {
		const verzeichnis = wegwerfVerzeichnis('gartenplaner-smoke-origin-');
		const lauf = starten(['scripts/create-admin.ts', 'Dora'], {
			...process.env,
			DATABASE_PATH: join(verzeichnis, 'db.sqlite'),
			ORIGIN: wert,
		});
		pruefen(
			`create-admin weist ein ORIGIN mit ${wie} ab, bevor ein Token entsteht`,
			lauf.status === 1 && readdirSync(verzeichnis).length === 0,
			`Status ${lauf.status}, stderr ${JSON.stringify(lauf.stderr.slice(0, 120))}`
		);
		rmSync(verzeichnis, { recursive: true, force: true });
	}

	const mitNamen = wegwerfVerzeichnis('gartenplaner-smoke-admin-');
	const adminDb = join(mitNamen, 'db.sqlite');
	const adminUmgebung = { ...process.env, DATABASE_PATH: adminDb, ORIGIN: HERKUNFT };
	const laufAdmin = starten(['scripts/create-admin.ts', 'Anna', 'Meier'], adminUmgebung);
	pruefen(
		'create-admin endet mit 0',
		laufAdmin.status === 0,
		`Status ${laufAdmin.status}, stderr ${JSON.stringify(laufAdmin.stderr)}`
	);

	const linkZeilen = laufAdmin.stdout.split('\n').filter((zeile) => zeile.includes('/i/'));
	pruefenGleich('create-admin gibt genau eine Link-Zeile aus', linkZeilen.length, 1);

	const laufZweimal = starten(['scripts/create-admin.ts', 'Berta'], adminUmgebung);
	pruefen(
		'ein zweiter Lauf von create-admin wird abgewiesen',
		laufZweimal.status === 1 && laufZweimal.stderr.includes('erste'),
		`Status ${laufZweimal.status}, stderr ${JSON.stringify(laufZweimal.stderr)}`
	);

	if (linkZeilen.length === 1 && existsSync(adminDb)) {
		const klartext = linkZeilen[0].trim().replace(`${HERKUNFT}/i/`, '');
		pruefen('das Klartext-Token ist base64url aus 32 Byte', /^[A-Za-z0-9_-]{43}$/.test(klartext));

		const gelesen = new Database(adminDb, { readonly: true });
		const zeilen = gelesen
			.prepare('SELECT id, name, invite_token_hash, is_admin, is_active FROM members')
			.all() as {
			id: number;
			name: string;
			invite_token_hash: string;
			is_admin: number;
			is_active: number;
		}[];
		gelesen.close();

		pruefenGleich('nach dem Zweitlauf steht genau ein Mitglied in members', zeilen.length, 1);
		const zeile = zeilen[0];
		pruefenGleich('der Name kommt aus allen Argumenten', zeile.name, 'Anna Meier');
		pruefenGleich('create-admin legt is_admin = 1 an', zeile.is_admin, 1);
		pruefenGleich('das erste Mitglied ist aktiv', zeile.is_active, 1);
		pruefen(
			'in members steht ein 64-stelliger Hex-Hash',
			/^[0-9a-f]{64}$/.test(zeile.invite_token_hash)
		);
		pruefenGleich(
			'der Hash gehört zum ausgegebenen Token',
			zeile.invite_token_hash,
			tokenHashen(klartext)
		);
		pruefen('in members steht nirgends der Klartext', !JSON.stringify(zeile).includes(klartext));
		pruefen(
			'auch die Datenbankdatei enthält den Klartext nicht',
			!readFileSync(adminDb, 'latin1').includes(klartext)
		);
		pruefen(
			'der Hash steht dagegen in der Datenbankdatei',
			readFileSync(adminDb, 'latin1').includes(zeile.invite_token_hash)
		);
	} else {
		for (const was of [
			'das Klartext-Token ist base64url aus 32 Byte',
			'nach dem Zweitlauf steht genau ein Mitglied in members',
			'der Name kommt aus allen Argumenten',
			'create-admin legt is_admin = 1 an',
			'das erste Mitglied ist aktiv',
			'in members steht ein 64-stelliger Hex-Hash',
			'der Hash gehört zum ausgegebenen Token',
			'in members steht nirgends der Klartext',
			'auch die Datenbankdatei enthält den Klartext nicht',
			'der Hash steht dagegen in der Datenbankdatei',
		]) {
			pruefen(was, false, 'die Link-Zeile von create-admin war nicht auswertbar');
		}
	}
	rmSync(mitNamen, { recursive: true, force: true });

	// =======================================================================
	// /verwaltung und /mehr — Story 1.3.
	//
	// Die Routenmodule werden direkt gerufen, mit gesetztem locals.mitglied.
	// Das ist die Grenze, an der die Adminschranke sitzt: der Wächter kennt
	// is_admin nicht, und eine action ohne Schranke fällt in der Oberfläche
	// nicht auf, weil Nicht-Admins den Knopf ohnehin nicht sehen.
	// =======================================================================
	const verwaltung = await verwaltungLaden();
	const mehr = await mehrLaden();

	const veraToken = tokenErzeugen();
	const vera = mitgliedAnlegen({
		name: 'Vera',
		inviteTokenHash: tokenHashen(veraToken),
		isAdmin: true,
	});
	const nico = mitgliedAnlegen({
		name: 'Nico',
		inviteTokenHash: tokenHashen(tokenErzeugen()),
		isAdmin: false,
	});
	const veraLocals = ohneTokenHash(vera);
	const nicoLocals = ohneTokenHash(nico);

	// -----------------------------------------------------------------------
	// Die Adminschranke: load und alle fünf actions
	// -----------------------------------------------------------------------
	const vorSchranke = mitgliederZaehlen();
	const veraVorSchranke = zeileAbdruck(vera.id);

	wegGeleitet(
		'Nicht-Admin auf die load von /verwaltung: 303 auf /',
		await routenausgang(() =>
			verwaltung.load(alsMitglied('/verwaltung', nicoLocals).alsRequestEvent())
		)
	);

	for (const aktion of [
		'aufnehmen',
		'neuAusstellen',
		'widerrufen',
		'umbenennen',
		'rechteSetzen',
	] as const) {
		// Die Formulardaten sind vollständig und gültig: was hier abgewiesen
		// wird, ist allein die fehlende Adminschaft. Ohne adminOderWeg in dieser
		// action entstünde ein Mitglied beziehungsweise änderte sich eine Zeile.
		//
		// `rechteSetzen` ist die teuerste der fünf: ohne Schranke machte der POST
		// hier Nico zur Adminperson, und zwar auf eigenen Wunsch.
		wegGeleitet(
			`Nicht-Admin auf die action ${aktion}: 303 auf /`,
			await routenausgang(() =>
				verwaltung.actions[aktion](
					alsMitglied('/verwaltung', nicoLocals, {
						name: 'Eve Eindringling',
						neuerName: 'Eve Eindringling',
						mitgliedId: String(vera.id),
						neueRechte: 'admin',
					}).alsRequestEvent()
				)
			)
		);
	}

	pruefenGleich(
		'die sechs abgewiesenen Aufrufe haben kein Mitglied angelegt',
		mitgliederZaehlen(),
		vorSchranke
	);
	pruefenGleich(
		'und rechteSetzen hat Nico keine Rechte gegeben',
		datenbank().select().from(members).where(eq(members.id, nico.id)).get()?.isAdmin,
		false
	);
	pruefenGleich(
		'und die angesprochene Zeile ist unverändert',
		zeileAbdruck(vera.id),
		veraVorSchranke
	);

	// -----------------------------------------------------------------------
	// Aufnehmen: der Klartext verlässt den Server genau einmal
	// -----------------------------------------------------------------------
	// Das Ereignis wird festgehalten: die Kopfzeilen, die die action über
	// setHeaders anmeldet, stehen nur darauf.
	const aufnahmeEreignis = alsMitglied('/verwaltung', veraLocals, { name: '  Emma   Studer ' });
	const aufnahme = await routenausgang(() =>
		verwaltung.actions.aufnehmen(aufnahmeEreignis.alsRequestEvent())
	);
	const aufnahmeLink = textFeld(wertVon(aufnahme), 'link');
	const emmaToken = aufnahmeLink.replace(`${HERKUNFT}/i/`, '');

	pruefen(
		'aufnehmen gibt einen Klartext-Link zurück',
		aufnahme.art === 'wert' && aufnahmeLink !== '',
		`Ausgang ${aufnahme.art}`
	);
	pruefen(
		'der Link steht auf der Herkunft und trägt ein base64url-Token',
		new RegExp(`^${HERKUNFT}/i/[A-Za-z0-9_-]{43}$`).test(aufnahmeLink),
		JSON.stringify(aufnahmeLink)
	);
	pruefenGleich(
		'der Name kommt getrimmt und mit einfachen Leerzeichen an',
		textFeld(wertVon(aufnahme), 'name'),
		'Emma Studer'
	);

	const emma = datenbank()
		.select()
		.from(members)
		.where(eq(members.inviteTokenHash, tokenHashen(emmaToken)))
		.get();
	pruefenGleich('das aufgenommene Mitglied hat is_admin = 0', emma?.isAdmin, false);
	pruefenGleich('das aufgenommene Mitglied ist aktiv', emma?.isActive, true);
	pruefen(
		'in members steht ein 64-stelliger Hex-Hash',
		/^[0-9a-f]{64}$/.test(emma?.inviteTokenHash ?? ''),
		JSON.stringify(emma?.inviteTokenHash)
	);

	/*
	 * Die Rohdatei-Suche geht über **alle** Dateien der Datenbank, nicht nur
	 * über die Hauptdatei: die Verbindung läuft in WAL, und ein eben
	 * geschriebener Wert steht zuerst in smoke.sqlite-wal. Eine Suche allein in
	 * smoke.sqlite fände weder den Klartext noch den Hash und wäre damit eine
	 * Behauptung, die immer grün ist.
	 */
	const rohdaten = readdirSync(arbeit)
		.filter((datei) => datei.startsWith('smoke.sqlite'))
		.map((datei) => readFileSync(join(arbeit, datei), 'latin1'))
		.join('\n');
	pruefen('der Klartext steht in keiner Datenbankdatei', !rohdaten.includes(emmaToken));
	// Positive Gegenprobe: ohne sie wäre die Zeile darüber auch bei einer
	// leeren Suchmenge grün.
	pruefen(
		'der Hash steht dagegen in einer Datenbankdatei',
		rohdaten.includes(emma?.inviteTokenHash ?? 'kein-hash')
	);

	/*
	 * no-store auf der Antwort, die Klartext trägt.
	 *
	 * Es ist die einzige Kopfzeile, die die Zusage „nie gespeichert" überhaupt
	 * trägt: ohne sie darf der Browser die POST-Antwort im Verlauf und im
	 * Plattenzwischenspeicher behalten — und ohne JavaScript ist diese Antwort
	 * ein vollständiges HTML-Dokument mit dem Link darin.
	 */
	pruefenGleich(
		'aufnehmen meldet cache-control: no-store an',
		aufnahmeEreignis.gesetzteKopfzeilen.join('\n'),
		'cache-control: no-store'
	);

	const nachAufnahme = await routenausgang(() =>
		verwaltung.load(alsMitglied('/verwaltung', veraLocals).alsRequestEvent())
	);
	pruefen(
		'ein Neuladen der Seite kennt den Klartext nicht mehr',
		!JSON.stringify(wertVon(nachAufnahme)).includes(emmaToken)
	);

	// -----------------------------------------------------------------------
	// Leerer Name: kein Mitglied, kein Token
	// -----------------------------------------------------------------------
	const vorLeer = mitgliederZaehlen();
	const leererName = await routenausgang(() =>
		verwaltung.actions.aufnehmen(
			alsMitglied('/verwaltung', veraLocals, { name: '   ' }).alsRequestEvent()
		)
	);
	pruefen(
		'ein Name aus Leerzeichen ergibt einen Fehlschlag mit 400 am Feld name',
		leererName.art === 'fehlschlag' &&
			leererName.status === 400 &&
			leererName.daten.feld === 'name',
		`Ausgang ${leererName.art}`
	);
	pruefenGleich('und legt kein Mitglied an', mitgliederZaehlen(), vorLeer);
	pruefen('und lässt kein Token nach draussen', !traegtToken(datenVon(leererName)));
	pruefenGleich(
		'die Eingabe kommt unverändert zum Feld zurück',
		textFeld(datenVon(leererName), 'eingabe'),
		'   '
	);

	/*
	 * Namen, die trim() besteht und die trotzdem keiner sind.
	 *
	 * Nullbreiten-Zeichen haben keine Breite und sind für trim() kein Leerraum:
	 * ein Name aus ihnen legte eine Zeile ohne lesbaren Namen an, mit einem
	 * lebenden Einladungslink und ohne jede Aussage, wer das ist. Seit Story 3.0.1
	 * gibt es dafür ein Umbenennen; endgültig ist der Fehler damit nicht mehr,
	 * aber er stünde bis zu seiner Entdeckung im Tränkeplan vor allen.
	 *
	 * Die Überlänge steht daneben, weil beide dieselbe Stelle prüfen und beide
	 * dieselbe Zusage tragen: kein Mitglied, kein Token.
	 */
	for (const [wie, eingabe] of [
		['aus Nullbreiten-Zeichen', '\u200B\u200C\u200D\u2060\uFEFF'],
		['aus Nullbreite mit Leerzeichen', ' \u200B \uFEFF '],
		['über 80 Zeichen', 'A'.repeat(81)],
		['über 80 Zeichen nach dem Zusammenziehen', `${'B'.repeat(40)}   ${'C'.repeat(41)}`],
	] as const) {
		const vorher = mitgliederZaehlen();
		const ausgang = await routenausgang(() =>
			verwaltung.actions.aufnehmen(
				alsMitglied('/verwaltung', veraLocals, { name: eingabe }).alsRequestEvent()
			)
		);
		pruefen(
			`ein Name ${wie} wird mit 400 am Feld name abgewiesen`,
			ausgang.art === 'fehlschlag' && ausgang.status === 400 && ausgang.daten.feld === 'name',
			`Ausgang ${ausgang.art}`
		);
		pruefenGleich(`ein Name ${wie} legt kein Mitglied an`, mitgliederZaehlen(), vorher);
		pruefen(`ein Name ${wie} lässt kein Token nach draussen`, !traegtToken(datenVon(ausgang)));
	}

	// Gegenprobe: ein Name **mit** einem Nullbreiten-Zeichen darin, der nach dem
	// Aussieben lesbar bleibt, muss durchgehen — sonst wäre die Prüfung zu breit
	// und wiese Namen ab, die aus einem Chat eingefügt wurden.
	const mitUnsichtbarem = await routenausgang(() =>
		verwaltung.actions.aufnehmen(
			alsMitglied('/verwaltung', veraLocals, {
				name: 'Ida\u200BLenz',
			}).alsRequestEvent()
		)
	);
	pruefenGleich(
		'ein lesbarer Name mit einem Nullbreiten-Zeichen darin wird gesäubert und angenommen',
		textFeld(wertVon(mitUnsichtbarem), 'name'),
		'IdaLenz'
	);

	// Und die Grenze selbst: genau 80 Zeichen sind erlaubt, 81 nicht.
	const genauAchtzig = await routenausgang(() =>
		verwaltung.actions.aufnehmen(
			alsMitglied('/verwaltung', veraLocals, { name: 'D'.repeat(80) }).alsRequestEvent()
		)
	);
	pruefen(
		'genau 80 Zeichen werden angenommen — die Grenze liegt bei 81',
		genauAchtzig.art === 'wert' && textFeld(wertVon(genauAchtzig), 'name').length === 80,
		`Ausgang ${genauAchtzig.art}`
	);

	// -----------------------------------------------------------------------
	// Link neu ausstellen: der alte Link stirbt, der neue lebt
	// -----------------------------------------------------------------------
	const emmaId = emma?.id ?? 0;
	const alterHash = emma?.inviteTokenHash ?? '';
	const neuEreignis = alsMitglied('/verwaltung', veraLocals, { mitgliedId: String(emmaId) });
	const neuAusgestellt = await routenausgang(() =>
		verwaltung.actions.neuAusstellen(neuEreignis.alsRequestEvent())
	);
	pruefenGleich(
		'neuAusstellen meldet cache-control: no-store an',
		neuEreignis.gesetzteKopfzeilen.join('\n'),
		'cache-control: no-store'
	);
	const neuerLink = textFeld(wertVon(neuAusgestellt), 'link');
	const emmaTokenNeu = neuerLink.replace(`${HERKUNFT}/i/`, '');
	pruefen(
		'neuAusstellen gibt einen neuen Klartext-Link zurück',
		neuAusgestellt.art === 'wert' && neuerLink !== '' && emmaTokenNeu !== emmaToken,
		`Ausgang ${neuAusgestellt.art}`
	);

	const emmaNachNeu = datenbank().select().from(members).where(eq(members.id, emmaId)).get();
	pruefen(
		'der neue Hash ersetzt den alten',
		emmaNachNeu?.inviteTokenHash === tokenHashen(emmaTokenNeu) &&
			emmaNachNeu?.inviteTokenHash !== alterHash,
		JSON.stringify(emmaNachNeu?.inviteTokenHash)
	);
	pruefen(
		'Id und Name bleiben — es ist ein UPDATE derselben Zeile',
		emmaNachNeu?.id === emmaId && emmaNachNeu?.name === 'Emma Studer',
		JSON.stringify({ id: emmaNachNeu?.id, name: emmaNachNeu?.name })
	);

	abweisungOderRot(
		'der alte Link wird von der Einlöseroute abgewiesen',
		await aufrufen(`/i/${emmaToken}`)
	);
	const neuEingeloest = antwortOderRot(
		'der neue Link wird eingelöst',
		await aufrufen(`/i/${emmaTokenNeu}`)
	);
	pruefenGleich('und zwar mit 303', neuEingeloest.antwort.status, 303);

	// -----------------------------------------------------------------------
	// Widerrufen: deaktivieren, nicht löschen
	// -----------------------------------------------------------------------
	const widerrufEreignis = alsMitglied('/verwaltung', veraLocals, { mitgliedId: String(emmaId) });
	const widerrufen = await routenausgang(() =>
		verwaltung.actions.widerrufen(widerrufEreignis.alsRequestEvent())
	);
	// Gegenprobe zu den zwei Behauptungen darüber: eine Antwort ohne Geheimnis
	// braucht die Kopfzeile nicht, und ein pauschales setHeaders in allen drei
	// actions wäre kein Nachweis, sondern eine Gewohnheit.
	pruefenGleich(
		'widerrufen meldet keine Kopfzeile an — es steht kein Klartext in der Antwort',
		widerrufEreignis.gesetzteKopfzeilen.length,
		0
	);
	pruefen(
		'widerrufen gelingt und nennt den Namen',
		widerrufen.art === 'wert' && textFeld(wertVon(widerrufen), 'name') === 'Emma Studer',
		`Ausgang ${widerrufen.art}`
	);

	const emmaNachWiderruf = datenbank().select().from(members).where(eq(members.id, emmaId)).get();
	pruefenGleich('is_active steht danach auf false', emmaNachWiderruf?.isActive, false);
	pruefen(
		'Name und Hash stehen unverändert — gelöscht und geleert wird nichts',
		emmaNachWiderruf?.name === 'Emma Studer' &&
			emmaNachWiderruf?.inviteTokenHash === emmaNachNeu?.inviteTokenHash,
		JSON.stringify(emmaNachWiderruf)
	);
	abweisungOderRot(
		'der Link ergibt nach dem Widerruf die Fehlerseite',
		await aufrufen(`/i/${emmaTokenNeu}`)
	);

	// -----------------------------------------------------------------------
	// Umbenennen: ein anderer Name, derselbe Zugang — Story 3.0.1
	// -----------------------------------------------------------------------
	/*
	 * Die Zeile wird **gelesen**, bevor und nachdem sie umbenannt wird, und zwar
	 * vollständig samt Hash. Die Zusage der Story ist nicht „der Name ändert
	 * sich", sondern „nur der Name ändert sich": ein Umbenennen, das den Zugang
	 * neu ausstellte oder die Zeile ersetzte, nähme der Person ab Story 3.1 alle
	 * künftigen Dienstwochen — genau der Umweg, für den es diese action gibt.
	 */
	const zita = mitgliedAnlegen({
		name: 'Zita Achermann',
		inviteTokenHash: tokenHashen(tokenErzeugen()),
		isAdmin: false,
	});
	const zitaVorher = datenbank().select().from(members).where(eq(members.id, zita.id)).get();

	/**
	 * Die Namen einer frisch geladenen Liste in ihrer Reihenfolge, und der Platz
	 * einer **Id** darin.
	 *
	 * Über die Id und nicht über den Namen: auf `name` gibt es ausdrücklich keine
	 * Eindeutigkeitsbedingung, zwei Mitglieder dürfen gleich heissen. Eine Suche
	 * über den Namen fände dann die falsche Zeile — und ausgerechnet diese
	 * Behauptung dreht sich um einen Namen, der sich ändert.
	 */
	const listeLaden = async (): Promise<{ id: number; name: string; isActive: boolean }[]> => {
		const geladen = wertVon(
			await routenausgang(() =>
				verwaltung.load(alsMitglied('/verwaltung', veraLocals).alsRequestEvent())
			)
		);
		return (geladen.mitglieder ?? []) as { id: number; name: string; isActive: boolean }[];
	};
	const platzInDerListe = async (id: number): Promise<number> =>
		(await listeLaden()).findIndex((reihe) => reihe.id === id);

	const platzVorUmbenennen = await platzInDerListe(zita.id);
	const umbenannt = await routenausgang(() =>
		verwaltung.actions.umbenennen(
			alsMitglied('/verwaltung', veraLocals, {
				mitgliedId: String(zita.id),
				bekannterName: zita.name,
				neuerName: '  Anna   Meier ',
			}).alsRequestEvent()
		)
	);
	pruefenGleich(
		'umbenennen gelingt und gibt den gefalteten Namen zurück',
		umbenannt.art === 'wert' ? textFeld(wertVon(umbenannt), 'name') : `Ausgang ${umbenannt.art}`,
		'Anna Meier'
	);

	const zitaNachher = datenbank().select().from(members).where(eq(members.id, zita.id)).get();
	pruefenGleich('der neue Name steht in der Zeile', zitaNachher?.name, 'Anna Meier');
	/*
	 * Alles ausser dem Namen, als ein Abdruck. Ein Feld einzeln zu behaupten
	 * liesse jedes künftige Feld still durchrutschen; `ohneNamen` nimmt darum die
	 * ganze Zeile und schneidet genau die eine Spalte heraus, die sich ändern
	 * darf.
	 */
	const ohneNamensspalte = (zeile: typeof zitaVorher) =>
		JSON.stringify({ ...(zeile ?? {}), name: '(egal)' });
	pruefenGleich(
		'Id, Hash, Adminrecht, Aktivsein und Aufnahmezeitpunkt bleiben unberührt',
		ohneNamensspalte(zitaNachher),
		ohneNamensspalte(zitaVorher)
	);

	/*
	 * Die Liste sortiert nach Namen (de-CH), also verschiebt ein Umbenennen die
	 * Zeile.
	 *
	 * Behauptet wird **zweierlei zugleich und keine Richtung**: der Platz hat sich
	 * geändert, und die aktive Gruppe steht danach vollständig in der Ordnung von
	 * de-CH. Eine festgeschriebene Richtung („der Platz wird kleiner") hinge an
	 * der Saat: benennte jemand die Zeile in einen Namen um, der sie auf ihrem
	 * Platz liesse, wäre die Behauptung rot, obwohl das Umbenennen stimmt. Und die
	 * Bewegung allein wäre zu schwach — eine Liste, die irgendwie umsortiert,
	 * erfüllte sie auch.
	 */
	const listeNachUmbenennen = await listeLaden();
	const platzNachUmbenennen = listeNachUmbenennen.findIndex((reihe) => reihe.id === zita.id);
	const aktiveNachUmbenennen = listeNachUmbenennen
		.filter((reihe) => reihe.isActive)
		.map((reihe) => reihe.name);
	pruefen(
		'die Zeile steht danach an ihrer neuen alphabetischen Stelle',
		platzVorUmbenennen >= 0 &&
			platzNachUmbenennen >= 0 &&
			platzNachUmbenennen !== platzVorUmbenennen &&
			aktiveNachUmbenennen.join(' | ') ===
				[...aktiveNachUmbenennen].sort(new Intl.Collator('de-CH').compare).join(' | '),
		`vorher ${platzVorUmbenennen}, nachher ${platzNachUmbenennen}, Folge ${aktiveNachUmbenennen.join(' | ')}`
	);

	/*
	 * Die eigene Zeile. Anders als bei neuAusstellen und widerrufen ist das
	 * **erlaubt**: ein Name ist kein Zugang, ein Selbst-Umbenennen sperrt
	 * niemanden aus, und es gibt genau eine Adminperson, die es sonst täte.
	 *
	 * Dafür steht hier eine **eigene** Adminperson und nicht Vera. Ein
	 * Selbstumbenennen von Vera machte veraLocals veraltet — die Attrappe trüge
	 * weiter den alten Namen, während die Datenbank den neuen führt —, und die
	 * Behauptung über /mehr weiter unten läse dann ihre eigene Vorbereitung statt
	 * des echten Zustands. Genau die Reihenfolgefalle, vor der die
	 * Epic-3-Vorbereitung warnt.
	 */
	const selma = mitgliedAnlegen({
		name: 'Selma Widmer',
		inviteTokenHash: tokenHashen(tokenErzeugen()),
		isAdmin: true,
	});
	const selbstUmbenannt = await routenausgang(() =>
		verwaltung.actions.umbenennen(
			alsMitglied('/verwaltung', ohneTokenHash(selma), {
				mitgliedId: String(selma.id),
				bekannterName: selma.name,
				neuerName: 'Selma Brunner',
			}).alsRequestEvent()
		)
	);
	pruefen(
		'umbenennen auf die eigene Zeile gelingt — kein EIGENER_ZUGANG_GESCHUETZT',
		selbstUmbenannt.art === 'wert' &&
			textFeld(wertVon(selbstUmbenannt), 'name') === 'Selma Brunner' &&
			textFeld(datenVon(selbstUmbenannt), 'meldung') !== EIGENER_ZUGANG_GESCHUETZT,
		`Ausgang ${selbstUmbenannt.art}: ${JSON.stringify(datenVon(selbstUmbenannt))}`
	);
	pruefenGleich(
		'und die eigene Zeile trägt den neuen Namen',
		datenbank().select().from(members).where(eq(members.id, selma.id)).get()?.name,
		'Selma Brunner'
	);

	// Derselbe Name noch einmal: ein Erfolg und keine Abweisung. Die Person hat
	// bekommen, was sie wollte; eine Meldung wäre die Aufforderung, etwas zu
	// ändern, das schon stimmt.
	const unveraendert = await routenausgang(() =>
		verwaltung.actions.umbenennen(
			alsMitglied('/verwaltung', veraLocals, {
				mitgliedId: String(zita.id),
				bekannterName: 'Anna Meier',
				neuerName: 'Anna Meier',
			}).alsRequestEvent()
		)
	);
	pruefen(
		'ein unveränderter Name ist ein Erfolg, keine Abweisung',
		unveraendert.art === 'wert' && textFeld(wertVon(unveraendert), 'name') === 'Anna Meier',
		`Ausgang ${unveraendert.art}`
	);

	/*
	 * Die drei Namen, die keine sind — dieselbe Regel wie bei aufnehmen, weil es
	 * dieselbe Funktion ist. Behauptet wird jedes Mal die Marke `neuerName` und
	 * nicht bloss der Satz: `name` gehört dem Aufnahmeformular, und unter einer
	 * gemeinsamen Marke trüge die Aufnahme die Kante und den verworfenen Namen.
	 */
	for (const [wie, eingabe, satz] of [
		['aus Leerzeichen', '   ', NAME_FEHLT],
		['aus Nullbreiten-Zeichen', '\u200B\u200C\u200D\u2060\uFEFF', NAME_FEHLT],
		['über 80 Zeichen', 'A'.repeat(NAME_HOECHSTLAENGE + 1), NAME_ZU_LANG],
	] as const) {
		const vorher = zeileAbdruck(zita.id);
		const ausgang = await routenausgang(() =>
			verwaltung.actions.umbenennen(
				alsMitglied('/verwaltung', veraLocals, {
					mitgliedId: String(zita.id),
					bekannterName: 'Anna Meier',
					neuerName: eingabe,
				}).alsRequestEvent()
			)
		);
		pruefen(
			`ein neuer Name ${wie} wird mit 400 am Feld neuerName abgewiesen`,
			ausgang.art === 'fehlschlag' &&
				ausgang.status === 400 &&
				ausgang.daten.feld === 'neuerName' &&
				ausgang.daten.meldung === satz,
			`Ausgang ${ausgang.art}: ${JSON.stringify(datenVon(ausgang))}`
		);
		pruefenGleich(
			`ein neuer Name ${wie} lässt die Zeile unverändert`,
			zeileAbdruck(zita.id),
			vorher
		);
		pruefenGleich(
			`ein neuer Name ${wie} kommt unverändert zum Feld zurück`,
			textFeld(datenVon(ausgang), 'eingabe'),
			eingabe
		);
		/*
		 * **Die Zeile kommt vom Server**, nicht aus einem Client-Zustand.
		 *
		 * Ohne sie wäre die Zuordnung an JavaScript gebunden: der Rückruf müsste
		 * die mitgliedId aus dem formData lesen, und ohne JavaScript läuft kein
		 * Rückruf. Das Feld zeigte dann wieder den alten Namen, das Formular wäre
		 * zu, aria-invalid fehlte und der Fokus spränge in eine leere Region —
		 * belegt, und der Grund für das vierte Argument von abweisen.
		 */
		pruefenGleich(
			`ein neuer Name ${wie} nennt die abgewiesene Zeile`,
			datenVon(ausgang).zeile,
			zita.id
		);
	}

	/*
	 * **Beides ungültig zugleich** — die Id nicht ansprechbar und der Name leer.
	 *
	 * Das ist der Beleg für die Reihenfolge Id-vor-Name in der action, und ohne
	 * ihn deckt sie keine Behauptung. Umgedreht wäre der Ausgang `feld:
	 * 'neuerName'` mit einer Zeile, die es nicht gibt: die Oberfläche fände keine,
	 * an der sie den Satz anbringen könnte, und die abgewiesene Eingabe
	 * verschwände spurlos. Der Satz über das nicht ansprechbare Mitglied gehört
	 * nach oben, ohne Feld und ohne Zeile.
	 */
	for (const [wie, mitgliedId] of [
		['nicht numerisch', 'abc'],
		['unbekannt', '999999'],
		['schon beendet', String(emmaId)],
	] as const) {
		const beidesFalsch = await routenausgang(() =>
			verwaltung.actions.umbenennen(
				alsMitglied('/verwaltung', veraLocals, {
					mitgliedId,
					neuerName: '   ',
				}).alsRequestEvent()
			)
		);
		pruefen(
			`Id ${wie} und Name leer zugleich: die Zeile gewinnt, ohne Feld und ohne Zeile`,
			beidesFalsch.art === 'fehlschlag' &&
				beidesFalsch.daten.meldung === MITGLIED_NICHT_ANSPRECHBAR &&
				beidesFalsch.daten.feld === null &&
				beidesFalsch.daten.zeile === null,
			`Ausgang ${beidesFalsch.art}: ${JSON.stringify(datenVon(beidesFalsch))}`
		);
	}

	/*
	 * **Die Bedingung im UPDATE selbst**, an der Repository-Funktion gemessen.
	 *
	 * Die Route fragt seit dem Review vorher, ob die Zeile ansprechbar ist, und
	 * fängt damit jede Abweisung ab, die über eine action liefe: über sie ist die
	 * Bedingung `is_active = 1` im UPDATE nicht mehr erreichbar. Gemessen — nach
	 * dem Einbau der Vorprüfung blieb die ganze Kette grün, als die Bedingung aus
	 * mitgliedUmbenennen entfernt wurde.
	 *
	 * Sie steht trotzdem dort, und diese Behauptung ist ihr Nachweis: die
	 * Vorprüfung entscheidet, **welchen Satz** die Person liest, die Bedingung im
	 * UPDATE, **ob** geschrieben wird. Zwischen beiden liegt ein Fenster, in dem
	 * ein Widerruf laufen kann — und dann darf kein Name mehr in eine beendete
	 * Zeile geschrieben werden. Der eingefrorene Block verlangt die Bedingung
	 * ausdrücklich in der Query und nicht in der Route.
	 */
	/*
	 * **Der veraltete Tab**, ausgeführt.
	 *
	 * Zurückgestellt aus Story 3.0.1: die action schrieb den Namen aus dem
	 * abgeschickten Formular, ohne zu prüfen, welchen Stand die Seite gesehen
	 * hatte. Wer /verwaltung in einem zweiten Tab offen hatte, dort das Formular
	 * aufklappte und nach einer Umbenennung im ersten Tab abschickte,
	 * überschrieb den neueren Namen mit dem älteren — ohne Hinweis, weil das
	 * UPDATE gelang.
	 *
	 * Nachgestellt wird genau das: der zweite Tab hat `Anna Meier` gesehen, im
	 * ersten wird auf `Anna Berger` umbenannt, und dann kommt der Versand des
	 * zweiten mit seinem veralteten Abdruck. Er muss abgewiesen werden **und**
	 * die Zeile unverändert lassen.
	 */
	const vorVeraltet = zeileAbdruck(zita.id);
	const imErstenTab = await routenausgang(() =>
		verwaltung.actions.umbenennen(
			alsMitglied('/verwaltung', veraLocals, {
				mitgliedId: String(zita.id),
				bekannterName: 'Anna Meier',
				neuerName: 'Anna Berger',
			}).alsRequestEvent()
		)
	);
	pruefen(
		'der erste Tab benennt um und sieht den neuen Namen',
		imErstenTab.art === 'wert' && textFeld(wertVon(imErstenTab), 'name') === 'Anna Berger',
		`Ausgang ${imErstenTab.art}`
	);
	const nachErstemTab = zeileAbdruck(zita.id);
	const ausVeraltetemTab = await routenausgang(() =>
		verwaltung.actions.umbenennen(
			alsMitglied('/verwaltung', veraLocals, {
				mitgliedId: String(zita.id),
				// Der Stand, den dieser Tab gesehen hat — inzwischen überholt.
				bekannterName: 'Anna Meier',
				neuerName: 'Anna Meier',
			}).alsRequestEvent()
		)
	);
	pruefen(
		'ein Versand aus dem veralteten Tab wird abgewiesen und dreht nichts zurück',
		ausVeraltetemTab.art === 'fehlschlag' &&
			ausVeraltetemTab.status === 400 &&
			ausVeraltetemTab.daten.meldung === MITGLIED_NICHT_ANSPRECHBAR,
		`Ausgang ${ausVeraltetemTab.art}: ${JSON.stringify(datenVon(ausVeraltetemTab))}`
	);
	pruefenGleich(
		'und die Zeile trägt danach unverändert den neueren Namen',
		zeileAbdruck(zita.id),
		nachErstemTab
	);
	/*
	 * Und der Satz steht **oben**, ohne Feld und ohne Zeile: es ist derselbe wie
	 * bei jeder anderen nicht ansprechbaren Zeile, und die Auskunft
	 * `Lade die Liste neu.` ist auf diesen Fall die richtige.
	 */
	pruefen(
		'der Satz dazu trägt weder Feld noch Zeile — er gehört nach oben',
		ausVeraltetemTab.art === 'fehlschlag' &&
			ausVeraltetemTab.daten.feld === null &&
			ausVeraltetemTab.daten.zeile === null,
		JSON.stringify(datenVon(ausVeraltetemTab))
	);
	/*
	 * Ein fehlendes Feld `bekannterName` fällt auf dieselbe Abweisung — die leere
	 * Zeichenkette trifft keinen gespeicherten Namen. Kein eigener Zweig, kein
	 * eigener Satz; ohne diese Zeile bliebe die Prüfliste grün, wenn jemand einen
	 * Rückfall auf „ohne Abdruck einfach schreiben" einbaute.
	 */
	const ohneAbdruck = await routenausgang(() =>
		verwaltung.actions.umbenennen(
			alsMitglied('/verwaltung', veraLocals, {
				mitgliedId: String(zita.id),
				neuerName: 'Anna Ganz Anders',
			}).alsRequestEvent()
		)
	);
	pruefen(
		'ein Versand ganz ohne Abdruck wird ebenso abgewiesen',
		ohneAbdruck.art === 'fehlschlag' &&
			ohneAbdruck.status === 400 &&
			ohneAbdruck.daten.meldung === MITGLIED_NICHT_ANSPRECHBAR,
		`Ausgang ${ohneAbdruck.art}: ${JSON.stringify(datenVon(ohneAbdruck))}`
	);
	pruefenGleich('und auch er hat nichts geschrieben', zeileAbdruck(zita.id), nachErstemTab);
	/*
	 * Zurück auf `Anna Meier`, damit die Zeilen darunter weiterlaufen wie bisher:
	 * sie fahren ihre eigenen Abdrucke und sollen von dieser Probe nichts erben.
	 */
	await routenausgang(() =>
		verwaltung.actions.umbenennen(
			alsMitglied('/verwaltung', veraLocals, {
				mitgliedId: String(zita.id),
				bekannterName: 'Anna Berger',
				neuerName: 'Anna Meier',
			}).alsRequestEvent()
		)
	);
	pruefen(
		'die Probe hat die Zeile so hinterlassen, wie sie sie vorfand',
		zeileAbdruck(zita.id) === vorVeraltet,
		`jetzt ${zeileAbdruck(zita.id)}`
	);

	const emmaVorSchreibversuch = zeileAbdruck(emmaId);
	pruefenGleich(
		'mitgliedUmbenennen trifft eine beendete Zeile nicht — is_active = 1 steht im UPDATE',
		mitgliedUmbenennen(
			emmaId,
			{ name: 'Emma Neu', kurzname: null },
			{ name: 'Emma Studer', kurzname: null }
		),
		null
	);
	pruefenGleich(
		'und die beendete Zeile ist danach unverändert',
		zeileAbdruck(emmaId),
		emmaVorSchreibversuch
	);

	// Und die Grenze selbst: genau 80 Zeichen gehen durch, 81 nicht.
	const genauAchtzigNeu = await routenausgang(() =>
		verwaltung.actions.umbenennen(
			alsMitglied('/verwaltung', veraLocals, {
				mitgliedId: String(zita.id),
				bekannterName: 'Anna Meier',
				neuerName: 'E'.repeat(NAME_HOECHSTLAENGE),
			}).alsRequestEvent()
		)
	);
	pruefen(
		'genau 80 Zeichen werden auch beim Umbenennen angenommen',
		genauAchtzigNeu.art === 'wert' &&
			textFeld(wertVon(genauAchtzigNeu), 'name').length === NAME_HOECHSTLAENGE,
		`Ausgang ${genauAchtzigNeu.art}`
	);

	// -----------------------------------------------------------------------
	// Auf sich selbst: abgewiesen in der action, nicht nur in der Oberfläche
	// -----------------------------------------------------------------------
	const selbstSaetze = new Set<string>();
	for (const aktion of ['widerrufen', 'neuAusstellen'] as const) {
		const vorher = zeileAbdruck(vera.id);
		const ausgang = await routenausgang(() =>
			verwaltung.actions[aktion](
				alsMitglied('/verwaltung', veraLocals, { mitgliedId: String(vera.id) }).alsRequestEvent()
			)
		);
		abgewiesen(`${aktion} auf die eigene Id wird abgewiesen`, ausgang, EIGENER_ZUGANG_GESCHUETZT);
		pruefenGleich(`${aktion} auf die eigene Id ändert nichts`, zeileAbdruck(vera.id), vorher);
		selbstSaetze.add(textFeld(datenVon(ausgang), 'meldung'));
	}
	/*
	 * Ein Satz für beide Wurfstellen — und einer, der auf beide passt.
	 *
	 * Die frühere Fassung sagte „kannst du hier nicht beenden" und war damit
	 * beim Neuausstellen eine Ablehnung für eine Handlung, die niemand versucht
	 * hat. Diese Behauptung hält den einen Satz fest; dass er kein Verb der
	 * einen Aktion nennt, prüft die Zeile darunter.
	 */
	pruefen(
		'beide Selbst-actions tragen denselben Satz',
		selbstSaetze.size === 1,
		`${selbstSaetze.size} verschiedene Sätze: ${JSON.stringify([...selbstSaetze])}`
	);
	pruefen(
		'und der Satz nennt kein Verb, das nur auf eine der beiden actions passt',
		!/\bbeenden\b|\bwiderruf/i.test(EIGENER_ZUGANG_GESCHUETZT) &&
			!/\bausstell/i.test(EIGENER_ZUGANG_GESCHUETZT),
		JSON.stringify(EIGENER_ZUGANG_GESCHUETZT)
	);

	// -----------------------------------------------------------------------
	// Nicht ansprechbar: vier Zustände, ein Satz
	// -----------------------------------------------------------------------
	const tabelleVorher = JSON.stringify(datenbank().select().from(members).all());
	const saetze = new Set<string>();
	const felder = new Set<string>();
	/*
	 * `neuerName` steht in **jedem** Formular dieser Schleife, auch dort, wo die
	 * action ihn gar nicht liest. Ohne ihn führe umbenennen bei einer beendeten
	 * Zeile in den Namensfehler statt in den, den diese Schleife prüft — und die
	 * Behauptung läse dann ihre eigene Vorbereitung.
	 */
	for (const [wie, formular] of [
		['unbekannt', { mitgliedId: '999999' }],
		['fehlend', {}],
		['nicht numerisch', { mitgliedId: 'abc' }],
		['schon beendet', { mitgliedId: String(emmaId) }],
	] as const) {
		for (const aktion of ['widerrufen', 'neuAusstellen', 'umbenennen'] as const) {
			const ausgang = await routenausgang(() =>
				verwaltung.actions[aktion](
					alsMitglied('/verwaltung', veraLocals, {
						...formular,
						neuerName: 'Ein tadelloser Name',
					}).alsRequestEvent()
				)
			);
			abgewiesen(`${aktion}, mitgliedId ${wie}`, ausgang, MITGLIED_NICHT_ANSPRECHBAR);
			saetze.add(textFeld(datenVon(ausgang), 'meldung'));
			// Ohne Feld: der Satz gehört in die Live-Region oben und nicht an ein
			// Namensfeld, das zu einer Zeile gehörte, die es womöglich nicht gibt.
			felder.add(JSON.stringify(datenVon(ausgang).feld ?? null));
		}
	}
	pruefen(
		'alle vier Zustände und alle drei actions tragen denselben Satz',
		saetze.size === 1,
		`${saetze.size} verschiedene Sätze`
	);
	pruefen(
		'und keiner von ihnen benennt ein Feld',
		felder.size === 1 && felder.has('null'),
		`Felder: ${JSON.stringify([...felder])}`
	);
	pruefenGleich(
		'und keiner von ihnen hat die Tabelle angefasst',
		JSON.stringify(datenbank().select().from(members).all()),
		tabelleVorher
	);

	// -----------------------------------------------------------------------
	// Verwaltungsrechte geben und nehmen
	// -----------------------------------------------------------------------
	/*
	 * Was hier geprüft wird, ist nicht „die Spalte ändert sich", sondern die
	 * Folge: wer Rechte hat, kommt durch adminOderWeg, und wer sie verliert,
	 * nicht mehr. Darum werden die locals nach jedem Schritt **frisch aus der
	 * Zeile** gebaut und nicht wiederverwendet — `nicoLocals` weiter oben ist ein
	 * Abdruck vom Anlegen und wüsste von nichts.
	 */
	const nicoLocalsFrisch = (): AngemeldetesMitglied =>
		ohneTokenHash(datenbank().select().from(members).where(eq(members.id, nico.id)).get()!);

	wegGeleitet(
		'vor dem Rechtegeben: Nico kommt nicht in die Verwaltung',
		await routenausgang(() =>
			verwaltung.load(alsMitglied('/verwaltung', nicoLocalsFrisch()).alsRequestEvent())
		)
	);

	const nicoVorRechten = datenbank().select().from(members).where(eq(members.id, nico.id)).get();
	const gebenEreignis = alsMitglied('/verwaltung', veraLocals, {
		mitgliedId: String(nico.id),
		neueRechte: 'admin',
	});
	const gegeben = await routenausgang(() =>
		verwaltung.actions.rechteSetzen(gebenEreignis.alsRequestEvent())
	);
	pruefen(
		'rechteSetzen gibt Rechte und nennt den Namen',
		gegeben.art === 'wert' && textFeld(wertVon(gegeben), 'name') === 'Nico',
		`Ausgang ${gegeben.art}`
	);
	pruefenGleich(
		'und meldet den Zustand aus der Zeile, nicht die Anfrage',
		wertVon(gegeben).istAdmin,
		true
	);
	// Gegenprobe zur Zusage an NO_STORE: in dieser Antwort steht kein Klartext.
	pruefenGleich(
		'rechteSetzen meldet keine Kopfzeile an',
		gebenEreignis.gesetzteKopfzeilen.length,
		0
	);

	const nicoNachRechten = datenbank().select().from(members).where(eq(members.id, nico.id)).get();
	pruefenGleich('is_admin steht danach auf true', nicoNachRechten?.isAdmin, true);
	/*
	 * Nur is_admin. Ein Rechtegeben, das den Hash neu setzte oder die Zeile
	 * ersetzte, nähme der Person ihren Link und ihre Dienstwochen — dieselbe
	 * Zusage wie beim Umbenennen, und darum dieselbe Bauart der Behauptung.
	 */
	pruefen(
		'und sonst nichts: Id, Name, Hash, is_active und created_at stehen unverändert',
		nicoNachRechten?.id === nicoVorRechten?.id &&
			nicoNachRechten?.name === nicoVorRechten?.name &&
			nicoNachRechten?.inviteTokenHash === nicoVorRechten?.inviteTokenHash &&
			nicoNachRechten?.isActive === nicoVorRechten?.isActive &&
			nicoNachRechten?.createdAt === nicoVorRechten?.createdAt,
		JSON.stringify(nicoNachRechten)
	);

	// Die eigentliche Zusage der Story.
	pruefen(
		'Nico kommt jetzt in die Verwaltung',
		(
			await routenausgang(() =>
				verwaltung.load(alsMitglied('/verwaltung', nicoLocalsFrisch()).alsRequestEvent())
			)
		).art === 'wert',
		'die load hat nicht mit einem Wert geantwortet'
	);

	/*
	 * Derselbe Klick ein zweites Mal — der veraltete Tab. Die where-Klausel
	 * trägt `is_admin = <Gegenteil>`, also trifft er keine Zeile, und die Route
	 * schickt zum Neuladen. Ein Umschalter an dieser Stelle hätte die Rechte
	 * stattdessen wieder weggenommen und das als Erfolg gemeldet.
	 */
	const nochmalGeben = await routenausgang(() =>
		verwaltung.actions.rechteSetzen(
			alsMitglied('/verwaltung', veraLocals, {
				mitgliedId: String(nico.id),
				neueRechte: 'admin',
			}).alsRequestEvent()
		)
	);
	abgewiesen(
		'derselbe Zielzustand ein zweites Mal wird abgewiesen',
		nochmalGeben,
		MITGLIED_NICHT_ANSPRECHBAR
	);
	pruefenGleich(
		'und hat die Rechte nicht etwa zurückgedreht',
		datenbank().select().from(members).where(eq(members.id, nico.id)).get()?.isAdmin,
		true
	);

	/*
	 * Nehmen gelingt, solange jemand übrig bleibt: Vera ist ebenfalls aktive
	 * Adminperson, die Zählung in der where-Klausel steht also bei zwei. Das ist
	 * die Gegenprobe zur Sperre weiter unten — ohne sie bewiese jene nur, dass
	 * die Bedingung immer blockt.
	 */
	const genommen = await routenausgang(() =>
		verwaltung.actions.rechteSetzen(
			alsMitglied('/verwaltung', veraLocals, {
				mitgliedId: String(nico.id),
				neueRechte: 'mitglied',
			}).alsRequestEvent()
		)
	);
	pruefenGleich(
		'rechteSetzen nimmt die Rechte wieder, solange eine zweite Adminperson bleibt',
		wertVon(genommen).istAdmin,
		false
	);
	wegGeleitet(
		'und Nico kommt nicht mehr in die Verwaltung',
		await routenausgang(() =>
			verwaltung.load(alsMitglied('/verwaltung', nicoLocalsFrisch()).alsRequestEvent())
		)
	);

	// Auf sich selbst: eigener Satz, weil der Zugang gerade **nicht** betroffen ist.
	for (const ziel of ['admin', 'mitglied'] as const) {
		const vorher = zeileAbdruck(vera.id);
		const ausgang = await routenausgang(() =>
			verwaltung.actions.rechteSetzen(
				alsMitglied('/verwaltung', veraLocals, {
					mitgliedId: String(vera.id),
					neueRechte: ziel,
				}).alsRequestEvent()
			)
		);
		abgewiesen(
			`rechteSetzen auf die eigene Id (${ziel}) wird abgewiesen`,
			ausgang,
			EIGENE_RECHTE_GESCHUETZT
		);
		pruefenGleich(`und ändert nichts (${ziel})`, zeileAbdruck(vera.id), vorher);
	}
	pruefen(
		'und der Satz spricht von Rechten, nicht vom Zugang',
		/verwaltungsrechte/i.test(EIGENE_RECHTE_GESCHUETZT) &&
			(EIGENE_RECHTE_GESCHUETZT as string) !== EIGENER_ZUGANG_GESCHUETZT,
		JSON.stringify(EIGENE_RECHTE_GESCHUETZT)
	);

	/*
	 * Der Zielzustand fehlt oder ist Unfug. Entsteht nur bei einem von Hand
	 * gebauten POST — die Oberfläche schickt immer einen der zwei Werte — und
	 * fällt auf denselben Satz wie eine nicht ansprechbare Zeile.
	 */
	for (const [wie, formular] of [
		['fehlend', { mitgliedId: String(nico.id) }],
		['unbekannt', { mitgliedId: String(nico.id), neueRechte: 'chef' }],
		['leer', { mitgliedId: String(nico.id), neueRechte: '' }],
		['Zeile beendet', { mitgliedId: String(emmaId), neueRechte: 'admin' }],
		['Zeile unbekannt', { mitgliedId: '999999', neueRechte: 'admin' }],
	] as const) {
		const ausgang = await routenausgang(() =>
			verwaltung.actions.rechteSetzen(
				alsMitglied('/verwaltung', veraLocals, formular).alsRequestEvent()
			)
		);
		abgewiesen(`rechteSetzen, ${wie}`, ausgang, MITGLIED_NICHT_ANSPRECHBAR);
	}

	/*
	 * Die letzte Adminperson — und zwar als der Fall, für den die Zählung in
	 * der where-Klausel überhaupt gebaut ist.
	 *
	 * Er ist mit zwei gesunden Sitzungen nicht erreichbar: wer die action ruft,
	 * ist selbst aktive Adminperson und zählt mit, also stünde die Zahl immer
	 * bei mindestens zwei. Erreichbar wird er genau dann, wenn die **Sitzung**
	 * älter ist als die Datenbank — wenn also jemand anders der rufenden Person
	 * in der Zwischenzeit die Rechte genommen hat. Genau das ist der
	 * Wettlauf, um den es geht, und genau das stellt dieser Block her: Veras
	 * locals sagen weiterhin „Adminperson", ihre Zeile nicht mehr.
	 *
	 * Die Rechtelage wird davor abgedrückt und danach wiederhergestellt — die
	 * Behauptungen hinter diesem Block sind nicht dafür gebaut, dass jemand
	 * dazwischen die Admins umgestellt hat.
	 */
	const rechtelageVorher = datenbank()
		.select({ id: members.id, isAdmin: members.isAdmin })
		.from(members)
		.all();

	const rolf = mitgliedAnlegen({
		name: 'Rolf Imhof',
		inviteTokenHash: tokenHashen(tokenErzeugen()),
		isAdmin: true,
	});
	for (const zeile of rechtelageVorher) {
		if (zeile.isAdmin) {
			datenbank().update(members).set({ isAdmin: false }).where(eq(members.id, zeile.id)).run();
		}
	}
	// Rolf ist jetzt die einzige aktive Adminperson — Vera nicht mehr, ihre
	// locals wissen es nur noch nicht.
	const rolfVorher = zeileAbdruck(rolf.id);

	abgewiesen(
		'der letzten Adminperson lassen sich die Rechte nicht nehmen',
		await routenausgang(() =>
			verwaltung.actions.rechteSetzen(
				alsMitglied('/verwaltung', veraLocals, {
					mitgliedId: String(rolf.id),
					neueRechte: 'mitglied',
				}).alsRequestEvent()
			)
		),
		LETZTE_ADMINPERSON
	);
	pruefenGleich('und ihre Zeile ist unverändert', zeileAbdruck(rolf.id), rolfVorher);

	/*
	 * Derselbe Zustand über den zweiten Weg. Vor dieser Story trug
	 * mitgliedDeaktivieren die Zählung nicht und brauchte sie nicht: es gab
	 * genau eine Adminperson, und die ist gegen sich selbst geschützt. Mit einer
	 * zweiten ist der Widerruf ein zweiter Weg in dieselbe Sackgasse.
	 */
	abgewiesen(
		'und ihr Zugang lässt sich nicht beenden',
		await routenausgang(() =>
			verwaltung.actions.widerrufen(
				alsMitglied('/verwaltung', veraLocals, {
					mitgliedId: String(rolf.id),
				}).alsRequestEvent()
			)
		),
		LETZTE_ADMINPERSON
	);
	pruefenGleich('auch danach ist ihre Zeile unverändert', zeileAbdruck(rolf.id), rolfVorher);

	/*
	 * Die Gegenprobe zur Verzweigung `is_admin = 0 ODER Zählung > 1`: ein
	 * gewöhnliches Mitglied ist auch dann zu beenden, wenn es gerade nur eine
	 * Adminperson gibt. Ohne jene Verzweigung hinge der häufige Fall am seltenen.
	 */
	const willi = mitgliedAnlegen({
		name: 'Willi Rast',
		inviteTokenHash: tokenHashen(tokenErzeugen()),
		isAdmin: false,
	});
	const williWeg = await routenausgang(() =>
		verwaltung.actions.widerrufen(
			alsMitglied('/verwaltung', veraLocals, { mitgliedId: String(willi.id) }).alsRequestEvent()
		)
	);
	pruefen(
		'ein gewöhnliches Mitglied lässt sich auch bei nur einer Adminperson beenden',
		williWeg.art === 'wert',
		`Ausgang ${williWeg.art}`
	);

	// Aufräumen: die Rechtelage von vor dem Block, und Rolf ohne Rechte.
	datenbank().update(members).set({ isAdmin: false }).where(eq(members.id, rolf.id)).run();
	for (const zeile of rechtelageVorher) {
		datenbank()
			.update(members)
			.set({ isAdmin: zeile.isAdmin })
			.where(eq(members.id, zeile.id))
			.run();
	}
	pruefenGleich(
		'nach dem Aufräumen ist Vera wieder Adminperson',
		datenbank().select().from(members).where(eq(members.id, vera.id)).get()?.isAdmin,
		true
	);

	// -----------------------------------------------------------------------
	// Ohne Mitglied in locals: derselbe Ausgang wie ohne Adminrechte
	// -----------------------------------------------------------------------
	/*
	 * Der Zweig `locals.mitglied === null` in adminOderWeg und in
	 * mehr/+page.server.ts. Er ist auf dem gewachten Pfad unerreichbar — der
	 * Wächter hat vorher mit 403 abgewiesen —, aber der Typ lässt null zu, und
	 * ein `!` an einer der beiden Stellen wäre eine Annahme über eine andere
	 * Datei. Diese zwei Behauptungen sind das Einzige, was diesen Zweig
	 * überhaupt ausführt.
	 */
	wegGeleitet(
		'die load von /verwaltung leitet ohne Mitglied in locals weiter',
		await routenausgang(() => verwaltung.load(alsMitglied('/verwaltung', null).alsRequestEvent()))
	);
	wegGeleitet(
		'die load von /mehr leitet ohne Mitglied in locals weiter',
		await routenausgang(() => mehr.load(alsMitglied('/mehr', null).alsRequestEvent()))
	);

	// -----------------------------------------------------------------------
	// Die Namensfolge: de-CH, nicht SQLites BINARY
	// -----------------------------------------------------------------------
	/*
	 * Drei Namen, die BINARY und de-CH verschieden ordnen. BINARY vergleicht
	 * UTF-8-Bytes: Grossbuchstaben (0x41…) liegen vor Kleinbuchstaben (0x61…),
	 * und ein mehrbytiges `Ä` (0xC3 0x84) hinter allem. Die drei Behauptungen
	 * darunter nennen darum konkrete Paare und nicht bloss „sortiert" — ein
	 * Vergleich der Ausgabe gegen denselben Collator wäre ein Selbstgespräch.
	 */
	const ueli = mitgliedAnlegen({
		name: 'Ueli Zwygart',
		inviteTokenHash: tokenHashen(tokenErzeugen()),
		isAdmin: true,
	});
	const ueliLocals = ohneTokenHash(ueli);
	for (const name of ['Ärni Zbinden', 'Zoe Ackermann', 'zoe Ackermann', 'oskar meier']) {
		mitgliedAnlegen({ name, inviteTokenHash: tokenHashen(tokenErzeugen()), isAdmin: false });
	}

	// -----------------------------------------------------------------------
	// Die Liste und /mehr — und in keiner von beiden ein Token-Hash
	// -----------------------------------------------------------------------
	const liste = wertVon(
		await routenausgang(() =>
			verwaltung.load(alsMitglied('/verwaltung', veraLocals).alsRequestEvent())
		)
	);
	const zeilen = (liste.mitglieder ?? []) as { id: number; isActive: boolean; name: string }[];

	/** Der Platz eines Namens in der ausgelieferten Liste, oder -1. */
	const platzVon = (name: string) => zeilen.findIndex((zeile) => zeile.name === name);

	pruefen(
		'Ärni Zbinden steht vor Zoe Ackermann — nicht nach UTF-8-Bytes sortiert',
		platzVon('Ärni Zbinden') >= 0 && platzVon('Ärni Zbinden') < platzVon('Zoe Ackermann'),
		`Ärni auf ${platzVon('Ärni Zbinden')}, Zoe auf ${platzVon('Zoe Ackermann')}`
	);
	pruefen(
		'oskar meier steht vor Ueli Zwygart — Kleinschreibung sortiert mit, nicht hinten an',
		platzVon('oskar meier') >= 0 && platzVon('oskar meier') < platzVon('Ueli Zwygart'),
		`oskar auf ${platzVon('oskar meier')}, Ueli auf ${platzVon('Ueli Zwygart')}`
	);
	/*
	 * Zwei Namen, die sich **nur** in der Grossschreibung unterscheiden.
	 *
	 * Behauptet wird ihre **Nachbarschaft** und nicht, welcher von beiden vorn
	 * steht. Die Richtung ist eine Festlegung der Kollation — de-CH stellt von
	 * sich aus klein vor gross —, und sie festzuschreiben hiesse, eine
	 * Willkürlichkeit zur Zusage zu machen. Was der Fehler war, ist die
	 * **Trennung**: unter BINARY liegen alle kleingeschriebenen Namen hinter
	 * allen grossgeschriebenen, und die zwei Zoes stehen an entgegengesetzten
	 * Enden der Liste. Zwei Zeilen, die nebeneinander gehören, sind dann nicht
	 * zusammen zu lesen.
	 *
	 * Eine erste Fassung dieser Behauptung nannte eine Richtung und war falsch
	 * — die Mutation auf caseFirst hat das gezeigt, indem sie **grün** blieb,
	 * bis die Namen sich wirklich nur in der Schreibung unterschieden, und dann
	 * die falsche Richtung offenlegte.
	 */
	pruefen(
		'Zoe Ackermann und zoe Ackermann stehen unmittelbar nebeneinander — die Grossschreibung trennt nicht',
		platzVon('Zoe Ackermann') >= 0 &&
			platzVon('zoe Ackermann') >= 0 &&
			Math.abs(platzVon('Zoe Ackermann') - platzVon('zoe Ackermann')) === 1,
		`Zoe auf ${platzVon('Zoe Ackermann')}, zoe auf ${platzVon('zoe Ackermann')}`
	);
	// Und die ganze Folge, damit eine Sortierung nach einer anderen Spalte auffällt.
	const aktiveNamen = zeilen.filter((zeile) => zeile.isActive).map((zeile) => zeile.name);
	pruefenGleich(
		'die aktive Gruppe steht vollständig in der Ordnung von de-CH',
		aktiveNamen.join(' | '),
		[...aktiveNamen].sort(new Intl.Collator('de-CH').compare).join(' | ')
	);

	/*
	 * ichId kommt aus der load und nicht aus einer Konstante.
	 *
	 * Zwei Adminpersonen rufen dieselbe load und müssen zwei verschiedene Werte
	 * bekommen. Eine einzelne Behauptung gegen eine bekannte Id liesse sich mit
	 * genau dieser Zahl als Literal erfüllen.
	 */
	const listeUeli = wertVon(
		await routenausgang(() =>
			verwaltung.load(alsMitglied('/verwaltung', ueliLocals).alsRequestEvent())
		)
	);
	pruefenGleich('die load gibt Vera ihre eigene Id als ichId', liste.ichId, vera.id);
	pruefenGleich('und Ueli seine — ichId ist keine Konstante', listeUeli.ichId, ueli.id);
	pruefen(
		'die Liste führt aktive und beendete Mitglieder',
		zeilen.some((zeile) => zeile.isActive) && zeilen.some((zeile) => !zeile.isActive),
		JSON.stringify(zeilen.map((zeile) => zeile.isActive))
	);
	pruefen(
		'die Liste stellt die aktiven vor die beendeten',
		zeilen.findIndex((zeile) => !zeile.isActive) ===
			zeilen.filter((zeile) => zeile.isActive).length,
		JSON.stringify(zeilen.map((zeile) => zeile.isActive))
	);

	const hashes = alleHashes();
	const listeAlsText = JSON.stringify(liste);
	pruefen(
		'die load von /verwaltung gibt keinen einzigen Token-Hash heraus',
		hashes.length > 0 && !hashes.some((hash) => listeAlsText.includes(hash)),
		`${hashes.length} Hashes geprüft`
	);

	/*
	 * **Die Attrappe muss mit der Datenbank übereinstimmen**, sonst liest die
	 * Behauptung darunter ihre eigene Vorbereitung.
	 *
	 * locals.mitglied ist hier ein Abzug, den der Wächter im echten Betrieb bei
	 * jedem Aufruf frisch legt — in diesem Skript aber einmal am Anfang. Benennt
	 * eine Behauptung dazwischen Vera um, führt veraLocals weiter den alten Namen,
	 * die Datenbank den neuen, und `mehrAlsAdmin.name === 'Vera'` bleibt grün,
	 * ohne noch etwas über den echten Zustand zu sagen. Genau die Reihenfolgefalle,
	 * vor der die Epic-3-Vorbereitung warnt; das Selbstumbenennen oben läuft
	 * deshalb auf einer eigenen Adminperson.
	 */
	pruefenGleich(
		'die Attrappe veraLocals führt denselben Namen wie die Datenbank',
		veraLocals.name,
		datenbank().select().from(members).where(eq(members.id, vera.id)).get()?.name
	);

	const mehrAlsAdmin = wertVon(
		await routenausgang(() => mehr.load(alsMitglied('/mehr', veraLocals).alsRequestEvent()))
	);
	const mehrAlsNicht = wertVon(
		await routenausgang(() => mehr.load(alsMitglied('/mehr', nicoLocals).alsRequestEvent()))
	);
	pruefen(
		'/mehr gibt einer Adminperson istAdmin = true samt Namen',
		mehrAlsAdmin.istAdmin === true && mehrAlsAdmin.name === 'Vera',
		JSON.stringify(mehrAlsAdmin)
	);
	pruefen(
		'/mehr gibt einem Nicht-Admin istAdmin = false samt Namen',
		mehrAlsNicht.istAdmin === false && mehrAlsNicht.name === 'Nico',
		JSON.stringify(mehrAlsNicht)
	);
	pruefen(
		'die load von /mehr gibt keinen einzigen Token-Hash heraus',
		!hashes.some((hash) =>
			`${JSON.stringify(mehrAlsAdmin)}${JSON.stringify(mehrAlsNicht)}`.includes(hash)
		)
	);

	// =======================================================================
	// / — Story 1.4: offene Aufgaben sehen und abhaken.
	//
	// Die Kernschleife, ausgeführt gegen dieselbe Datenbank. Geprüft wird die
	// Serverseite: load, beide actions und die Spalten danach. Was allein im
	// Browser lebt — die stehenbleibende Zeile, der Übergang, die Live-Region —
	// deckt keine Prüfung dieses Projekts; der Posten steht in
	// deferred-work.md. Die zwei Textprüfungen am Ende sind der schmale Ersatz
	// für die eine Zusage, die sonst nur an einem Argument hinge.
	// =======================================================================
	const startseite = await startseiteLaden();

	/*
	 * Die load von / an einer Adresse, als eine bestimmte Person.
	 *
	 * Seit Story 1.5 nimmt sie ein Ereignis, und der Pfad trägt eine Aussage:
	 * `?abgelegt` ist die Bestätigung, die eine Weiterleitung überlebt hat.
	 *
	 * **Seit Story 3.1 trägt das Ereignis ein locals.mitglied.** Bis dahin trug
	 * es ausdrücklich keines, und die Behauptung darunter belegte, dass die load
	 * es auch nicht anfasst. Der Diensthinweis ist personenbezogen und hat das
	 * gebrochen; was an seine Stelle getreten ist, steht ausführlich bei
	 * `dieselbeListeFuerAlle` weiter unten — die Aufgabenliste bleibt gemessen
	 * für alle dieselbe (AD-2), und `cookies` bleibt gemessen unberührt.
	 *
	 * Voreingestellt ist **Nico ohne Adminrechte**: die Startseite gehört allen,
	 * und eine Prüfliste, die sie gewohnheitsmässig als Adminperson lädt, prüfte
	 * den häufigen Fall nie.
	 */
	const startseiteLadenAn = (pfad: string, wer: AngemeldetesMitglied = nicoLocals) =>
		routenausgang(() => startseite.load(alsMitglied(pfad, wer).alsServerLoadEvent()));

	/*
	 * Drei Aufgaben, ausdrücklich **nicht** in der Reihenfolge ihres created_at
	 * eingefügt: die Ids laufen spaet < frueh < mittel, die Liste muss trotzdem
	 * frueh, mittel, spaet liefern. Eine Sortierung nach der Id wäre damit rot.
	 */
	const jetzt = Math.floor(Date.now() / 1000);
	const spaet = aufgabeSaen('Randen ernten, Beet 12', jetzt - 100);
	const frueh = aufgabeSaen('Beet 25 Nüsslisalat jäten', jetzt - 300);
	const mittel = aufgabeSaen('Tomaten ausgeizen, Beete 3 bis 7', jetzt - 200);
	/*
	 * Jede Reihenfolgebehauptung dieses Blocks fragt nur nach **diesen** Ids.
	 * Der Grund steht bei offeneReihenfolge: ein späterer Block mit älteren
	 * Zeitstempeln stellt sich sonst vor sie und macht sie rot, obwohl die
	 * Sortierung stimmt.
	 */
	const dreiGesaete = [frueh, mittel, spaet] as const;

	const erstesLaden = await startseiteLadenAn('/');
	pruefenGleich(
		'die load von / gibt die offenen Aufgaben, älteste zuerst',
		offeneReihenfolge(erstesLaden, dreiGesaete),
		`${frueh} | ${mittel} | ${spaet}`
	);
	/*
	 * **Die verhandelte Zusage, in zwei Hälften — und beide ausgeführt.**
	 *
	 * Bis Story 3.1 stand hier eine Behauptung: „die load von / liest aus dem
	 * Ereignis nur die Adresse — weder locals noch Cookies". Sie war ausgeführt
	 * und nicht behauptet — das Ereignis warf, sobald jemand eines der beiden
	 * Felder **anfasste** —, und sie ist mit dem Diensthinweis unhaltbar
	 * geworden: der ist personenbezogen, und die load liest locals.mitglied.
	 *
	 * Gestrichen ist sie deshalb **nicht**. Ihr Grund gilt weiter: läse die load
	 * die Identität und richtete die **Liste** danach, entstünde ein Weg, auf dem
	 * der Pool für zwei Personen verschieden aussähe — und der namenlose Pool ist
	 * genau das Gegenteil (AD-2). Was bleibt, ist die schärfere Fassung:
	 *
	 *   1. `cookies` bleibt unberührt — dasselbe werfende Feld, eine Hälfte
	 *      weniger;
	 *   2. zwei Aufrufe mit **verschiedenen** locals.mitglied geben eine
	 *      wortgleiche Aufgabenliste. Das ist mehr als die alte Behauptung sagte:
	 *      sie schloss von „liest die Identität nicht" auf „kann nicht
	 *      unterscheiden", diese misst das Ergebnis selbst.
	 */
	const abtasten = alsMitglied('/', nicoLocals);
	Object.defineProperty(abtasten, 'cookies', {
		configurable: true,
		get() {
			throw new Error('die load hat cookies gelesen');
		},
	});
	let angefasst = '';
	try {
		startseite.load(abtasten.alsServerLoadEvent());
	} catch (fehler) {
		angefasst = fehler instanceof Error ? fehler.message : String(fehler);
	}
	pruefen(
		'die load von / fasst die Cookies nicht an — die Sitzung ist Sache des Wächters',
		angefasst === '' && erstesLaden.art === 'wert',
		angefasst === '' ? `Ausgang ${erstesLaden.art}` : angefasst
	);

	/*
	 * Die zweite Hälfte. Sie steht hier und nicht erst im Tränkeplan-Block,
	 * obwohl sie dessen Zusage mitträgt: sie gehört zur load von /, und wer diese
	 * Datei nach „AD-2" durchsieht, soll beide Hälften nebeneinander finden.
	 */
	const alsNico = wertVon(await startseiteLadenAn('/', nicoLocals));
	const alsVera = wertVon(await startseiteLadenAn('/', veraLocals));
	pruefen(
		'zwei Personen bekommen von / dieselbe Aufgabenliste — der Pool bleibt namenlos',
		JSON.stringify(alsNico.aufgaben) === JSON.stringify(alsVera.aufgaben),
		`${JSON.stringify(alsNico.aufgaben).slice(0, 120)} gegen ${JSON.stringify(alsVera.aufgaben).slice(0, 120)}`
	);
	/*
	 * Und dieselbe Zusage für Block 2. Sie stand seit Story 3.2 als Prosa in der
	 * load („die freien Einzelaufgaben sind für alle dieselben"), gemessen wurde
	 * bis zum Review vom 2026-08-30 allein der Pool — die Zeile darüber. Ein
	 * `.filter(…)` über `locals.mitglied` in freieEinzelaufgabenLesen wäre grün
	 * durchgekommen, und genau diese Versuchung benennt der Docblock der load.
	 */
	pruefen(
		'zwei Personen bekommen von / dieselben freien Einzelaufgaben — Block 2 ist für alle gleich',
		JSON.stringify(alsNico.einzelaufgaben) === JSON.stringify(alsVera.einzelaufgaben),
		`${JSON.stringify(alsNico.einzelaufgaben).slice(0, 120)} gegen ${JSON.stringify(alsVera.einzelaufgaben).slice(0, 120)}`
	);
	pruefen(
		'die Seitendaten tragen weder completed_by noch completed_at',
		!nenntErledigt(wertVon(erstesLaden)),
		JSON.stringify(wertVon(erstesLaden)).slice(0, 160)
	);

	// -----------------------------------------------------------------------
	// Abhaken: jedes Mitglied darf jede Aufgabe (AD-2)
	// -----------------------------------------------------------------------
	/*
	 * Nico hakt ab, und Nico ist **kein** Admin. Das ist keine Beiläufigkeit:
	 * eine Adminschranke, die versehentlich auf dieser Seite landete, fiele in
	 * der Oberfläche nicht auf, weil dort für alle dasselbe Kästchen steht.
	 */
	const abgehakt = await routenausgang(() =>
		startseite.actions.abhaken(
			alsMitglied('/', nicoLocals, { aufgabeId: String(mittel) }).alsRequestEvent()
		)
	);
	pruefen(
		'abhaken gelingt für ein Mitglied ohne Adminrechte und nennt den Aufgabentext',
		abgehakt.art === 'wert' &&
			textFeld(wertVon(abgehakt), 'text') === 'Tomaten ausgeizen, Beete 3 bis 7',
		`Ausgang ${abgehakt.art}`
	);
	pruefen(
		'der Rückgabewert von abhaken trägt keine Erledigt-Spalte',
		!nenntErledigt(wertVon(abgehakt)),
		JSON.stringify(wertVon(abgehakt))
	);

	const mittelErledigt = aufgabeLesen(mittel);
	pruefenGleich('completed_by trägt die Id des Abhakenden', mittelErledigt?.completedBy, nico.id);
	pruefen(
		'completed_at steht in Unix-Sekunden und liegt bei jetzt',
		typeof mittelErledigt?.completedAt === 'number' &&
			mittelErledigt.completedAt >= jetzt &&
			mittelErledigt.completedAt < jetzt + 300,
		JSON.stringify(mittelErledigt?.completedAt)
	);

	const nachAbhaken = await startseiteLadenAn('/');
	pruefenGleich(
		'die abgehakte Zeile fehlt in einer frischen load — auch für alle anderen',
		offeneReihenfolge(nachAbhaken, dreiGesaete),
		`${frueh} | ${spaet}`
	);
	/*
	 * Und die Seitendaten nennen den Abhakenden auch danach nicht: weder als
	 * Feldnamen noch als Zeitstempel. Der Zeitstempel ist prüfbar, weil die drei
	 * created_at ausdrücklich in der Vergangenheit liegen und sich von
	 * completed_at unterscheiden — dasselbe Muster wie die Suche nach den
	 * Token-Hashes in der Liste von /verwaltung.
	 *
	 * **Der Zeitstempel hat seit dem 2026-09-20 genau eine erlaubte Stelle**, und
	 * diese Zeile ist enger geworden statt gefallen. `/` liefert den Rückblick
	 * mit, und eine Rückblickzeile trägt ihr `erledigtAm` — sonst wüsste die
	 * Abfrage nicht, welche zwanzig die letzten sind. Gemessen wird darum jetzt
	 * der **Rest** der Seitendaten: der Rückblick herausgeschnitten, und im
	 * Übrigen darf der Zeitstempel so wenig vorkommen wie zuvor. Eine offene
	 * Zeile, die ihn still mitbrächte, fällt weiterhin auf.
	 *
	 * **Der Name fällt dabei nirgends**, auch nicht im Rückblick: `nenntErledigt`
	 * sucht über den **ganzen** Seitendaten nach `completed`, und die Projektion
	 * der Abfrage trägt `completed_by` nicht (AD-5).
	 */
	const ohneRueckblick = JSON.stringify({ ...wertVon(nachAbhaken), zuletztErledigt: [] });
	pruefen(
		'auch nach dem Abhaken steht in den Seitendaten kein Erledigt-Wert — ausser im Rückblick',
		!nenntErledigt(wertVon(nachAbhaken)) &&
			!ohneRueckblick.includes(String(mittelErledigt?.completedAt)),
		JSON.stringify(wertVon(nachAbhaken))
	);
	/*
	 * Und die Gegenprobe dazu: der Rückblick **hat** die eben abgehakte Zeile,
	 * mit Text und Zeitpunkt. Ohne diese Zeile liesse sich die Behauptung darüber
	 * dadurch erfüllen, dass der Rückblick leer bleibt — und der Rückweg zum
	 * Fehlgriff, um dessentwillen er gebaut ist, wäre still fort.
	 */
	const rueckblick = (wertVon(nachAbhaken).zuletztErledigt ?? []) as {
		id: number;
		text: string;
		erledigtAm: number;
	}[];
	pruefen(
		'der Rückblick trägt die eben abgehakte Zeile — mit Zeitpunkt und ohne Namen',
		rueckblick.some(
			(zeile) => zeile.id === mittel && zeile.erledigtAm === mittelErledigt?.completedAt
		) && !nenntErledigt(rueckblick),
		JSON.stringify(rueckblick)
	);

	// -----------------------------------------------------------------------
	// Das Wettrennen: der erste gewinnt und bleibt gespeichert
	// -----------------------------------------------------------------------
	const aufgabenSaetze = new Set<string>();
	const mittelVorZweitem = aufgabenAbdruck(mittel);
	const zweitesAbhaken = await routenausgang(() =>
		startseite.actions.abhaken(
			alsMitglied('/', veraLocals, { aufgabeId: String(mittel) }).alsRequestEvent()
		)
	);
	abgewiesen(
		'ein zweites abhaken auf dieselbe Zeile wird abgewiesen',
		zweitesAbhaken,
		AUFGABE_NICHT_ANSPRECHBAR
	);
	aufgabenSaetze.add(textFeld(datenVon(zweitesAbhaken), 'meldung'));
	pruefenGleich(
		'und lässt den ersten Abhakenden unverändert',
		aufgabenAbdruck(mittel),
		mittelVorZweitem
	);

	// -----------------------------------------------------------------------
	// Wieder öffnen: auch eine fremde Zeile, ohne Zeitschranke
	// -----------------------------------------------------------------------
	const wiederGeoeffnet = await routenausgang(() =>
		startseite.actions.wiederOeffnen(
			alsMitglied('/', veraLocals, { aufgabeId: String(mittel) }).alsRequestEvent()
		)
	);
	pruefen(
		'wiederOeffnen gelingt — auch für jemanden, der nicht abgehakt hat',
		wiederGeoeffnet.art === 'wert',
		`Ausgang ${wiederGeoeffnet.art}`
	);
	const mittelWiederOffen = aufgabeLesen(mittel);
	pruefen(
		'completed_by und completed_at sind wieder leer',
		mittelWiederOffen?.completedBy === null && mittelWiederOffen?.completedAt === null,
		JSON.stringify(mittelWiederOffen)
	);
	pruefenGleich(
		'die Zeile steht danach wieder an ihrem Platz nach created_at',
		offeneReihenfolge(await startseiteLadenAn('/'), dreiGesaete),
		`${frueh} | ${mittel} | ${spaet}`
	);

	const fruehVorher = aufgabenAbdruck(frueh);
	const offeneGeoeffnet = await routenausgang(() =>
		startseite.actions.wiederOeffnen(
			alsMitglied('/', veraLocals, { aufgabeId: String(frueh) }).alsRequestEvent()
		)
	);
	abgewiesen(
		'wiederOeffnen auf eine offene Aufgabe wird abgewiesen',
		offeneGeoeffnet,
		AUFGABE_NICHT_ANSPRECHBAR
	);
	aufgabenSaetze.add(textFeld(datenVon(offeneGeoeffnet), 'meldung'));
	pruefenGleich('und ändert nichts', aufgabenAbdruck(frueh), fruehVorher);

	// -----------------------------------------------------------------------
	// Nicht ansprechbar: vier Zustände, ein Satz
	// -----------------------------------------------------------------------
	const aufgabenVorher = JSON.stringify(datenbank().select().from(tasks).all());
	for (const [wie, formular] of [
		['unbekannt', { aufgabeId: '999999' }],
		['fehlend', {}],
		['nicht numerisch', { aufgabeId: 'abc' }],
	] as const) {
		for (const aktion of ['abhaken', 'wiederOeffnen'] as const) {
			const ausgang = await routenausgang(() =>
				startseite.actions[aktion](alsMitglied('/', veraLocals, { ...formular }).alsRequestEvent())
			);
			abgewiesen(`${aktion}, aufgabeId ${wie}`, ausgang, AUFGABE_NICHT_ANSPRECHBAR);
			aufgabenSaetze.add(textFeld(datenVon(ausgang), 'meldung'));
		}
	}
	pruefen(
		'alle vier Zustände und beide actions tragen denselben Satz',
		aufgabenSaetze.size === 1,
		`${aufgabenSaetze.size} verschiedene Sätze: ${JSON.stringify([...aufgabenSaetze])}`
	);
	pruefenGleich(
		'und keiner von ihnen hat die Aufgabentabelle angefasst',
		JSON.stringify(datenbank().select().from(tasks).all()),
		aufgabenVorher
	);

	/*
	 * Ohne Mitglied in locals: derselbe Satz, und nichts geändert.
	 *
	 * Auf dem gewachten Pfad unerreichbar — der Wächter hat vorher mit 403
	 * abgewiesen —, aber der Typ lässt null zu, und ein `!` in der action wäre
	 * eine Annahme über eine andere Datei. Diese zwei Behauptungen sind das
	 * Einzige, was diesen Zweig überhaupt ausführt.
	 */
	const ohneMitglied = await routenausgang(() =>
		startseite.actions.abhaken(
			alsMitglied('/', null, { aufgabeId: String(frueh) }).alsRequestEvent()
		)
	);
	abgewiesen(
		'abhaken ohne Mitglied in locals wird abgewiesen',
		ohneMitglied,
		AUFGABE_NICHT_ANSPRECHBAR
	);
	pruefenGleich(
		'und hat die Aufgabentabelle nicht angefasst',
		JSON.stringify(datenbank().select().from(tasks).all()),
		aufgabenVorher
	);

	// -----------------------------------------------------------------------
	// Sortierstabilität: zwei Aufgaben mit demselben created_at
	// -----------------------------------------------------------------------
	/*
	 * Der Tiebreak asc(tasks.id) in offeneAufgabenAuflisten war bislang
	 * ungetestet: created_at hat Sekundenauflösung, und die drei Aufgaben oben
	 * liegen 100 Sekunden auseinander — nie gleich. Ohne zwei Aufgaben mit
	 * demselben Wert bewies keine Probe, dass der zweite Ordnungsschlüssel
	 * überhaupt etwas tut. Zwei Ladevorgänge hintereinander zeigen zugleich,
	 * dass die Reihenfolge stabil bleibt und nicht zwischen zwei Aufrufen
	 * wechselt.
	 */
	const geteilterZeitpunkt = jetzt - 500;
	const zwillingEins = aufgabeSaen('Kompost wenden', geteilterZeitpunkt);
	const zwillingZwei = aufgabeSaen('Laub rechen', geteilterZeitpunkt);
	const fuenfGesaete = [zwillingEins, zwillingZwei, ...dreiGesaete] as const;
	pruefenGleich(
		'zwei Aufgaben mit demselben created_at stehen nach aufsteigender Id',
		offeneReihenfolge(await startseiteLadenAn('/'), fuenfGesaete),
		`${zwillingEins} | ${zwillingZwei} | ${frueh} | ${mittel} | ${spaet}`
	);
	pruefenGleich(
		'und die Reihenfolge bleibt über einen zweiten Ladevorgang stabil',
		offeneReihenfolge(await startseiteLadenAn('/'), fuenfGesaete),
		`${zwillingEins} | ${zwillingZwei} | ${frueh} | ${mittel} | ${spaet}`
	);

	/*
	 * Zwei **Textprüfungen** an src/routes/+page.svelte — und sie sind
	 * ausdrücklich als solche benannt, nicht als ausgeführter Nachweis.
	 *
	 * Die Svelte-Schicht ist von keiner Prüfung dieses Projekts gedeckt (es gibt
	 * bewusst kein Komponenten-Testwerkzeug, siehe deferred-work.md). Zwei
	 * Zusagen dieser Story hängen aber an genau einer Textstelle und wären ohne
	 * diese zwei Zeilen still zu brechen:
	 *
	 *   - update({ reset: false, invalidateAll: false }) — beide Vorgaben von
	 *     use:enhance sind true, und beide nehmen die abgehakte Zeile weg. Wer
	 *     das Argument beim nächsten Anfassen als Rauschen entfernt, bricht das
	 *     Akzeptanzkriterium „die Zeile bleibt an ihrem Platz", und alles bleibt
	 *     grün.
	 *   - kein <label> — ein Label schaltet sein Bedienelement, und damit wäre
	 *     der Aufgabentext antippbar. Das ist im eingefrorenen Block ein Never.
	 */
	/*
	 * Beide Prüfungen laufen auf der Datei **ohne Kommentare**, und das ist
	 * keine Kosmetik: die Komponente erklärt an beiden Stellen ausführlich, was
	 * dort zu stehen hat und was nicht — sie nennt das Argument und die
	 * verbotene Label-Form wörtlich. Auf dem Rohtext hätten sich beide
	 * Behauptungen also an der eigenen Begründung erfüllt und wären grün
	 * geblieben, während der Code sie bricht. Gemessen: die Mutation
	 * `update({ reset: false })` liess einen Lauf auf dem Rohtext durchgehen.
	 */
	const startseitenCode = readFileSync(join(wurzel, 'src', 'routes', '+page.svelte'), 'utf8')
		.replace(/<!--[\s\S]*?-->/g, ' ')
		.replace(/\/\*[\s\S]*?\*\//g, ' ')
		.replace(/(^|[^:])\/\/[^\n]*/g, '$1');
	pruefen(
		'der Rückruf in +page.svelte ruft update({ reset: false, invalidateAll: false })',
		/update\(\{\s*reset:\s*false,\s*invalidateAll:\s*false\s*\}\)/.test(startseitenCode),
		'die Zusage „die Zeile bleibt stehen" hängt an diesem Argument'
	);
	/*
	 * **Die Zusage ist nicht „kein <label>", sondern „der Aufgabentext bleibt
	 * toter Text".** Bis zum 2026-09-13 fielen die beiden zusammen, weil die Seite
	 * überhaupt kein Feld hatte; seit das Ändern-Formular in der Zeile steht, hat
	 * sie eines, und ein Feld ohne Beschriftung wäre der schlechtere Tausch.
	 *
	 * Gefährlich ist die **umschliessende** Form: ein <label> ohne `for` schaltet
	 * das Bedienelement in seinem Inneren, und damit wäre der Aufgabentext
	 * antippbar — im Beet der Weg zur versehentlich erledigten Aufgabe. Ebenso ein
	 * `for`, das auf ein Kästchen zeigt. Beides ist hier abgewiesen; ein `for` auf
	 * das Textfeld der eigenen Zeile ist es nicht.
	 */
	pruefen(
		'kein umschliessendes <label> auf der Startseite — der Aufgabentext bleibt toter Text',
		!/<label(?![^>]*\bfor=)/.test(startseitenCode) &&
			!/<label[^>]*\bfor="aufgabe-/.test(startseitenCode),
		'ein <label> ohne for oder eines auf den Aufgabentext machte ihn antippbar'
	);

	// =======================================================================
	// /aufgabe — Story 1.5: eine Aufgabe vor Ort erfassen.
	//
	// Ein Feld, ein Knopf, keine Wahl. Geprüft wird die Serverseite: die eine
	// action, die Prüfkette davor, die Zeile danach und die Weiterleitung, mit
	// der die Bestätigung auf / ankommt. Die action bekommt ein Ereignis
	// **ohne** locals.mitglied — sie liest keine Identität, und es gibt keine
	// Spalte, die einen Erfassenden hielte (AD-2, AD-5).
	// =======================================================================
	const aufgabe = await aufgabeLaden();

	/*
	 * Die Matrixzeile „Ohne Cookie": /aufgabe hat **keine** eigene Schranke, und
	 * genau das ist zu belegen. Der Wächter ist pfadagnostisch — er schützt jeden
	 * Pfad ausser /i/… —, aber „pfadagnostisch" ist eine Aussage über Code, die
	 * erst dann eine Behauptung ist, wenn sie für diesen Pfad ausgeführt wurde.
	 * Eine Route, die den Wächter je umginge, fiele in der Oberfläche nicht auf.
	 */
	abweisungOderRot('ohne Zugang: /aufgabe ohne Cookie', await aufrufen('/aufgabe'));

	pruefen(
		'/aufgabe bringt keine load mit — die Seite zeigt ein leeres Feld',
		!('load' in aufgabe),
		Object.keys(aufgabe).sort().join(', ')
	);

	/** Ein Versand an ?/ablegen, ohne jede Identität im Ereignis. */
	const ablegenMit = (formular: Record<string, string | Blob>) =>
		routenausgang(() =>
			aufgabe.actions.ablegen(new Ereignis('/aufgabe', undefined, formular).alsRequestEvent())
		);

	/** Wie viele Zeilen in tasks stehen — die Zahl, die ein Fehlschlag nicht ändern darf. */
	const aufgabenZaehlen = () => datenbank().select({ id: tasks.id }).from(tasks).all().length;

	// -----------------------------------------------------------------------
	// Ablegen: eine Zeile, gefalteter Text, 303 auf /?abgelegt
	// -----------------------------------------------------------------------
	/*
	 * Der Text kommt mit Leerraum vorn, hinten und doppelt in der Mitte herein.
	 * Gespeichert werden muss die **gefaltete** Fassung — dieselbe Kette wie beim
	 * Mitgliedsnamen, und ohne diese Eingabe bewiese die Probe nur, dass ein
	 * schon sauberer Text sauber ankommt.
	 */
	const vorAblage = aufgabenZaehlen();
	const jetztAblage = Math.floor(Date.now() / 1000);
	const abgelegtAusgang = await ablegenMit({ text: '  Tunnel 2   Blattläuse nachbehandeln  ' });
	pruefen(
		'ablegen leitet mit 303 auf /?abgelegt — die Meldung reist im Parameter',
		abgelegtAusgang.art === 'weiter' &&
			abgelegtAusgang.status === 303 &&
			abgelegtAusgang.ort === '/?abgelegt',
		abgelegtAusgang.art === 'weiter'
			? `${abgelegtAusgang.status} auf ${abgelegtAusgang.ort}`
			: `Ausgang ${abgelegtAusgang.art}`
	);
	pruefenGleich('und legt genau eine Zeile an', aufgabenZaehlen(), vorAblage + 1);

	const neueAufgabe =
		datenbank()
			.select()
			.from(tasks)
			.where(eq(tasks.text, 'Tunnel 2 Blattläuse nachbehandeln'))
			.get() ?? null;
	pruefen(
		'der Text steht getrimmt und mit einfachen Leerzeichen in der Zeile',
		neueAufgabe !== null,
		JSON.stringify(datenbank().select({ text: tasks.text }).from(tasks).all())
	);
	pruefen(
		'created_at steht in Unix-Sekunden und kommt aus dem Schema, nicht aus der Route',
		typeof neueAufgabe?.createdAt === 'number' &&
			neueAufgabe.createdAt >= jetztAblage &&
			neueAufgabe.createdAt < jetztAblage + 300,
		JSON.stringify(neueAufgabe?.createdAt)
	);
	pruefen(
		'completed_by und completed_at sind leer — eine neue Aufgabe ist offen und niemandes',
		neueAufgabe?.completedBy === null && neueAufgabe?.completedAt === null,
		JSON.stringify(neueAufgabe)
	);

	/*
	 * Und sie steht in der Liste von / — als **jüngste zuletzt**, weil
	 * offeneAufgabenAuflisten nach created_at aufsteigend sortiert und ihr
	 * Zeitstempel der grösste ist.
	 */
	const nachAblage = await startseiteLadenAn('/?abgelegt');
	pruefenGleich(
		'die neue Aufgabe steht in der load von / — jüngste zuletzt',
		offeneReihenfolge(nachAblage, [...fuenfGesaete, neueAufgabe?.id]),
		`${zwillingEins} | ${zwillingZwei} | ${frueh} | ${mittel} | ${spaet} | ${neueAufgabe?.id}`
	);
	pruefen(
		'die Seitendaten der Erfassung tragen weder completed_by noch completed_at',
		!nenntErledigt(wertVon(nachAblage)),
		JSON.stringify(wertVon(nachAblage)).slice(0, 160)
	);

	// -----------------------------------------------------------------------
	// Der Parameter: eine Zahl, kein Satz
	// -----------------------------------------------------------------------
	/*
	 * Seit Story 2.1 ist `abgelegt` eine Zahl oder null. Das bare `?abgelegt`,
	 * das /aufgabe schickt, bleibt gültig und bedeutet 1 — der Satz `Abgelegt.`
	 * auf / hängt daran. Ein unlesbarer Wert fällt auf dieselbe 1: die Adresse ist
	 * von Hand veränderbar, und eine Fehlerseite für eine verunstaltete
	 * Bestätigung wäre lauter als der Anlass.
	 */
	pruefenGleich(
		'mit barem ?abgelegt gibt die load von / abgelegt: 1',
		wertVon(nachAblage).abgelegt,
		1
	);
	pruefenGleich(
		'ohne den Parameter gibt sie abgelegt: null',
		wertVon(await startseiteLadenAn('/')).abgelegt,
		null
	);
	pruefenGleich(
		'mit ?abgelegt=22 gibt sie die Zahl 22',
		wertVon(await startseiteLadenAn('/?abgelegt=22')).abgelegt,
		22
	);
	for (const [wie, adresse] of [
		['ein Wort', '/?abgelegt=viele'],
		['eine Null', '/?abgelegt=0'],
		['eine negative Zahl', '/?abgelegt=-3'],
		['eine Kommazahl', '/?abgelegt=2.5'],
	] as const) {
		pruefenGleich(
			`mit ?abgelegt als ${wie} fällt die load auf 1 zurück`,
			wertVon(await startseiteLadenAn(adresse)).abgelegt,
			1
		);
	}
	pruefen(
		'die Zahl trägt keinen Satz — der gehört zur Oberfläche',
		!/[Aa]bgelegt\./.test(JSON.stringify(wertVon(nachAblage))),
		JSON.stringify(wertVon(nachAblage)).slice(0, 160)
	);

	// -----------------------------------------------------------------------
	// Abgewiesen: sechs Eingaben, ein Satz, keine Zeile
	// -----------------------------------------------------------------------
	/*
	 * Nullbreiten-Zeichen sind für trim() kein Leerraum. Ein Aufgabentext aus
	 * ihnen legte eine Zeile an, die im Pool als leere Zeile neben einem Kästchen
	 * steht — ohne Aussage, was zu tun ist, und ohne Bearbeiten-Aktion, die das
	 * richtigstellte. Abhaken wäre das Einzige, was bliebe.
	 *
	 * Der Blob ist der Fall „das Feld ist da, ist aber kein String": ein
	 * Datei-Upload auf ein Textfeld. Er fällt auf denselben Satz wie ein leeres
	 * Feld — jede Unterscheidung wäre eine Auskunft ohne Handlung.
	 */
	const ablageSaetze = new Set<string>();
	for (const [wie, formular] of [
		['leer', { text: '' }],
		['nur Leerzeichen', { text: '   ' }],
		['nur Nullbreiten-Zeichen', { text: '\u200B\u200C\u200D\u2060\uFEFF' }],
		['aus Umbruch und Tabulator', { text: '\n\t' }],
		['ohne das Feld', {}],
		['kein String, sondern ein Blob', { text: new Blob(['Beet 25 jäten']) }],
	] as const) {
		const vorher = aufgabenZaehlen();
		const ausgang = await ablegenMit({ ...formular });
		pruefen(
			`ablegen ${wie} ergibt 400 am Feld text`,
			ausgang.art === 'fehlschlag' && ausgang.status === 400 && ausgang.daten.feld === 'text',
			`Ausgang ${ausgang.art}`
		);
		pruefenGleich(`ablegen ${wie} legt keine Zeile an`, aufgabenZaehlen(), vorher);
		ablageSaetze.add(textFeld(datenVon(ausgang), 'meldung'));
	}
	pruefen(
		'alle sechs abgewiesenen Eingaben tragen denselben Satz',
		ablageSaetze.size === 1,
		`${ablageSaetze.size} verschiedene Sätze: ${JSON.stringify([...ablageSaetze])}`
	);

	const nurLeerzeichen = await ablegenMit({ text: '   ' });
	pruefenGleich(
		'die Eingabe kommt unverändert zum Feld zurück und bleibt dort stehen',
		textFeld(datenVon(nurLeerzeichen), 'eingabe'),
		'   '
	);

	// -----------------------------------------------------------------------
	// Die Grenze: 200 Codepoints gehen durch, 201 nicht
	// -----------------------------------------------------------------------
	/*
	 * Einschliessend, und beide Seiten der Kante werden ausgeführt. Gezählt wird
	 * nach **Codepoints**: die 201 stehen als 200 Buchstaben plus ein Emoji da,
	 * das in UTF-16 zwei Einheiten belegt — mit `.length` statt [...text] wäre
	 * schon der gültige Text von 200 Zeichen plus Emoji abgewiesen worden.
	 */
	const vorGrenze = aufgabenZaehlen();
	const genauZweihundert = await ablegenMit({ text: 'A'.repeat(200) });
	pruefen(
		'genau 200 Codepoints werden angelegt — die Grenze ist einschliessend',
		genauZweihundert.art === 'weiter' && genauZweihundert.status === 303,
		`Ausgang ${genauZweihundert.art}`
	);
	pruefenGleich('und die Zeile steht in der Tabelle', aufgabenZaehlen(), vorGrenze + 1);

	const einsZuViel = await ablegenMit({ text: 'A'.repeat(201) });
	pruefen(
		'201 Codepoints werden mit 400 am Feld text abgewiesen',
		einsZuViel.art === 'fehlschlag' &&
			einsZuViel.status === 400 &&
			einsZuViel.daten.feld === 'text',
		`Ausgang ${einsZuViel.art}`
	);
	pruefenGleich('und legen keine Zeile an', aufgabenZaehlen(), vorGrenze + 1);
	pruefen(
		'der Satz zur Überlänge nennt die Grenze und ist ein anderer als der für fehlenden Text',
		textFeld(datenVon(einsZuViel), 'meldung').includes('200') &&
			!ablageSaetze.has(textFeld(datenVon(einsZuViel), 'meldung')),
		JSON.stringify(textFeld(datenVon(einsZuViel), 'meldung'))
	);

	const knappDrueber = await ablegenMit({ text: `${'A'.repeat(200)}\u{1F33F}` });
	pruefen(
		'200 Buchstaben plus ein Emoji sind 201 Codepoints und werden abgewiesen',
		knappDrueber.art === 'fehlschlag' && knappDrueber.status === 400,
		`Ausgang ${knappDrueber.art}`
	);

	/*
	 * Gegenprobe: ein Text **mit** einem Nullbreiten-Zeichen darin, der nach dem
	 * Aussieben lesbar bleibt, muss durchgehen — sonst wäre die Prüfung zu breit
	 * und wiese Texte ab, die aus einem Chat eingefügt wurden.
	 */
	const mitUnsichtbaremText = await ablegenMit({ text: 'Beet\u200B 25   jäten' });
	pruefen(
		'ein lesbarer Text mit einem Nullbreiten-Zeichen darin wird gesäubert und angenommen',
		mitUnsichtbaremText.art === 'weiter' && mitUnsichtbaremText.status === 303,
		`Ausgang ${mitUnsichtbaremText.art}`
	);
	pruefen(
		'und steht gesäubert und gefaltet in der Tabelle',
		datenbank().select().from(tasks).where(eq(tasks.text, 'Beet 25 jäten')).get() !== undefined,
		JSON.stringify(datenbank().select({ text: tasks.text }).from(tasks).all())
	);

	/*
	 * Die **Textprüfungen** dieser Story, ausdrücklich als solche benannt.
	 *
	 * Sie decken vier Zeilen der Matrix, die sonst gar nicht liefen — „Nach dem
	 * Ablegen" (die Live-Region sagt `Abgelegt.` und nimmt einmalig den Fokus),
	 * „Abhaken nach dem Ablegen" (die Rückmeldung des Abhakens ersetzt sie),
	 * „Doppeltipp auf Ablegen" (genau eine Zeile entsteht) und „Leeres Feld"
	 * insoweit, als der Satz auch **angesagt** werden muss — dazu die Zusagen des
	 * eingefrorenen Blocks, die sonst nur am Augenschein hingen.
	 *
	 * **Warum Text und nicht ausgeführt.** Diese Zusagen leben im Browser: eine
	 * Live-Region, ein Fokusgriff, eine Sperre über zwei Renderdurchgänge, die
	 * Verdrahtung eines Formularfeldes an eine action. Die Svelte-Schicht deckt in
	 * diesem Projekt kein ausgeführtes Werkzeug (es gibt bewusst keines, siehe
	 * deferred-work.md), und ein Rendern von Hand wäre eine zweite Umsetzung
	 * derselben Regel.
	 *
	 * **Warum die Vorrangregel nicht als reine Funktion herausgezogen ist.** Sie
	 * ist eine Zeile in einem $derived.by, das zwei Komponenten-Eigenschaften
	 * liest. Ein eigenes Modul dafür hätte genau einen Aufrufer — dieses Skript —
	 * und wäre damit Produktionscode, den keine Route benutzt. Dieselbe Abwägung
	 * steht in der Architektur hinter idLesen, das in zwei Routen wortgleich
	 * dasteht, statt in einem geteilten Modul zu liegen.
	 *
	 * Der Preis ist benannt: eine Textprüfung belegt, dass die Stelle **dasteht**,
	 * nicht, dass sie **wirkt**. Sie ist der Riegel gegen das stille Entfernen,
	 * nicht der Nachweis des Verhaltens.
	 *
	 * Alle laufen auf der Datei **ohne Kommentare**, aus demselben Grund wie die
	 * zwei Prüfungen der Startseite oben: die Komponenten erklären wörtlich, was
	 * dort zu stehen hat, und auf dem Rohtext erfüllten sich die Behauptungen an
	 * der eigenen Begründung.
	 *
	 * Und sie sind, wo immer es geht, gegen den **Umbruch** unempfindlich: der
	 * geprüfte Ausschnitt wird vorher auf einfache Leerzeichen geglättet. Sonst
	 * machte ein reiner Formatierungslauf von Prettier die Prüfliste rot, und die
	 * nächste Person löste das, indem sie die Behauptung abschwächt.
	 */
	const kommentarfrei = (quelle: string) =>
		quelle
			.replace(/<!--[\s\S]*?-->/g, ' ')
			.replace(/\/\*[\s\S]*?\*\//g, ' ')
			.replace(/(^|[^:])\/\/[^\n]*/g, '$1');
	const erfassenCode = kommentarfrei(
		readFileSync(join(wurzel, 'src', 'routes', 'aufgabe', '+page.svelte'), 'utf8')
	);
	const erfassenServer = kommentarfrei(
		readFileSync(join(wurzel, 'src', 'routes', 'aufgabe', '+page.server.ts'), 'utf8')
	);
	// Das geteilte Modul, in dem die Textregel seit Story 2.1 steht.
	const aufgabentextModul = kommentarfrei(
		readFileSync(join(wurzel, 'src', 'lib', 'aufgabentext.ts'), 'utf8')
	);

	/**
	 * Der klammerbalancierte Rumpf des ersten `{…}`-Blocks ab `von`, auf einfache
	 * Leerzeichen geglättet. Leer, wenn es keinen gibt.
	 *
	 * Balanciert und nicht `[^}]*`: ein Rumpf mit einer Zeichenkettenschablone
	 * darin (`${form.meldung}`) trägt selbst Klammern, und eine Suche bis zur
	 * ersten schliessenden schnitte mitten hinein.
	 */
	const glatterRumpf = (quelle: string, von: number): string => {
		const auf = von < 0 ? -1 : quelle.indexOf('{', von);
		if (auf < 0) return '';
		let tiefe = 0;
		for (let i = auf; i < quelle.length; i += 1) {
			if (quelle[i] === '{') tiefe += 1;
			else if (quelle[i] === '}') {
				tiefe -= 1;
				if (tiefe === 0)
					return quelle
						.slice(auf + 1, i)
						.replace(/\s+/g, ' ')
						.trim();
			}
		}
		return '';
	};

	/** Die Namen der fehlenden Teile einer Liste aus [Name, gefunden]. */
	const fehlendeTeile = (teile: readonly (readonly [string, boolean])[]) =>
		teile.filter(([, gefunden]) => !gefunden).map(([name]) => name);

	// -----------------------------------------------------------------------
	// /aufgabe: die Verdrahtung des Formulars
	// -----------------------------------------------------------------------
	/*
	 * Der teure Fehler, gegen den diese Behauptung steht: `name="text"` in
	 * `name="aufgabentext"` umbenannt. `formular.get('text')` gibt dann immer
	 * null, **jeder** Versand endet mit 400 „Ohne Text entsteht keine Aufgabe",
	 * und die ganze Prüfliste bleibt grün — die Behauptungen oben bauen ihr
	 * FormData selbst und kennen das Markup nicht. Dasselbe gilt für jedes andere
	 * Glied der Kette: ohne `value={eingabe}` ist die Eingabe nach einem
	 * Fehlschlag fort, ohne die id am Satz zeigt aria-describedby ins Leere, ohne
	 * use:enhance greift die Doppelsperre nie.
	 */
	const verdrahtung = [
		['name="text" am Feld', /<input\b[^>]*\bname="text"/.test(erfassenCode)],
		['value={eingabe} am Feld', /<input\b[^>]*\bvalue=\{eingabe\}/.test(erfassenCode)],
		[
			"aria-describedby auf 'text-fehler'",
			/<input\b[^>]*\baria-describedby=\{[^}]*'text-fehler'/.test(erfassenCode),
		],
		['id="text-fehler" am Fehlersatz', /<p\b[^>]*\bid="text-fehler"/.test(erfassenCode)],
		['use:enhance={versand} am Formular', /<form\b[^>]*use:enhance=\{versand\}/.test(erfassenCode)],
	] as const;
	pruefen(
		'das Formular auf /aufgabe ist vollständig verdrahtet',
		fehlendeTeile(verdrahtung).length === 0,
		`fehlt: ${fehlendeTeile(verdrahtung).join(', ')}`
	);

	// -----------------------------------------------------------------------
	// /aufgabe: die Zusagen des eingefrorenen Blocks
	// -----------------------------------------------------------------------
	const zusagen = [
		[
			'sichtbare <label for="text"> mit Text',
			/<label\b[^>]*\bfor="text"[^>]*>\s*\S[^<]*<\/label>/.test(erfassenCode),
		],
		['kein placeholder', !/\bplaceholder\b/.test(erfassenCode)],
		['kein Zurück-Knopf und kein Zurück-Link', !/(<a\b|[Zz]ur[üu]ck)/.test(erfassenCode)],
		['kein <textarea>', !/<textarea\b/.test(erfassenCode)],
		['genau ein Eingabefeld', (erfassenCode.match(/<input\b/g) ?? []).length === 1],
		['genau ein button-primary', (erfassenCode.match(/button-primary/g) ?? []).length === 1],
	] as const;
	pruefen(
		'/aufgabe hält die Never-Zusagen: ein Feld, ein Knopf, keine Wahl',
		fehlendeTeile(zusagen).length === 0,
		`verletzt: ${fehlendeTeile(zusagen).join(', ')}`
	);

	/*
	 * Der Fehlersatz steht **immer** im Markup, auch leer, und ist eine
	 * Live-Region. Bedingt gerendert wäre er ein Element, das erst mit seinem Text
	 * in den DOM kommt — und mit use:enhance gibt es keine Navigation, die den
	 * Fehlschlag ansagte. Die Zusage der README, ein abgewiesener Versand sage
	 * „zweierlei auf einmal", hängt an genau dieser Zeile.
	 */
	const fehlersatzTag = /<p\b[^>]*\bid="text-fehler"[^>]*>/.exec(erfassenCode)?.[0] ?? '';
	pruefen(
		'der Fehlersatz auf /aufgabe ist eine immer vorhandene Live-Region',
		/class="fehler live"/.test(fehlersatzTag) &&
			/aria-live=/.test(fehlersatzTag) &&
			!/\{#if fehlerAmText/.test(erfassenCode),
		fehlersatzTag === '' ? 'kein <p id="text-fehler"> gefunden' : fehlersatzTag
	);

	// -----------------------------------------------------------------------
	// /aufgabe: die Doppelsperre und das Band zur Längengrenze
	// -----------------------------------------------------------------------
	const sperre = [
		['let imFlug = $state(false)', /\blet imFlug = \$state\(false\);/.test(erfassenCode)],
		['cancel() im Rückruf', /\bcancel\(\);/.test(erfassenCode)],
		[
			'disabled={imFlug} am Knopf',
			/<button[^>]*class="button-primary"[^>]*disabled=\{imFlug\}/.test(erfassenCode),
		],
	] as const;
	pruefen(
		'/aufgabe trägt die Doppelsperre vollständig — die drei zusammen sind sie, einzeln nicht',
		fehlendeTeile(sperre).length === 0,
		`fehlt: ${fehlendeTeile(sperre).join(', ')}`
	);

	/*
	 * Die 200 steht zweimal: als Konstante und als Attribut im Markup. Ohne dieses
	 * Band bliebe das Attribut beim nächsten Ändern der Grenze stehen — ein Feld,
	 * das bei 200 Zeichen abschneidet, während die Route 300 annähme, oder
	 * umgekehrt eine Route, die abweist, was das Feld noch zulässt.
	 *
	 * Die Konstante liegt seit Story 2.1 nicht mehr in der Routendatei, sondern
	 * als AUFGABE_HOECHSTLAENGE in src/lib/aufgabentext.ts: /monatsplan wirft
	 * dieselbe Grenze für jede Zeile seines Stapels, und zwei Zahlen wären zwei
	 * Wahrheiten über dieselbe Regel. Diese Regex zeigt darum auf das geteilte
	 * Modul.
	 */
	pruefenGleich(
		'das maxlength am Feld hält die Grenze aus AUFGABE_HOECHSTLAENGE',
		/<input\b[^>]*\bmaxlength="(\d+)"/.exec(erfassenCode)?.[1] ?? '(kein maxlength)',
		/const AUFGABE_HOECHSTLAENGE = (\d+);/.exec(aufgabentextModul)?.[1] ?? '(keine Konstante)'
	);

	// -----------------------------------------------------------------------
	// /aufgabe: keine Identität
	// -----------------------------------------------------------------------
	const identitaet = /\b(locals|mitglied|zustaendig|zuständig)/i;
	const identitaetFund = [
		identitaet.exec(erfassenCode)?.[0],
		identitaet.exec(erfassenServer)?.[0],
	].filter((treffer) => treffer !== undefined);
	pruefen(
		'auf /aufgabe kommt keine Identität vor — weder locals noch ein Mitglied',
		identitaetFund.length === 0,
		`gefunden: ${identitaetFund.join(', ')}`
	);

	// -----------------------------------------------------------------------
	// /: der Erfassen-Knopf, die Meldung und der Fokusgriff
	// -----------------------------------------------------------------------
	/*
	 * Verortet und nicht nur gezählt. Schöbe man den Anker in den {:else}-Zweig,
	 * zählte weiter genau ein button-primary und die href-Regex träfe weiter —
	 * und der leere Pool stünde wieder ohne Knopf da, also genau der Zustand, den
	 * diese Story beseitigt. Der Bereich des {#if} wird klammerbalanciert
	 * geschnitten, weil im {:else}-Zweig ein zweites {#if} steckt.
	 */
	// Seit dem 2026-09-11 hängt die Liste an `> 0` statt an `=== 0`: der leere
	// Zustand steht nicht mehr als Satz im Rumpf, sondern im Griff darüber.
	/*
	 * **Der Baum ohne die Zeilenformulare.** Die zwei Behauptungen unten sind
	 * Aussagen über die **Abschnitte**: einer trägt genau eine primäre Handlung,
	 * und der Erfassen-Knopf steht in beiden Zuständen des Pools. Das Ändern-
	 * Formular in einer Zeile bringt seit dem 2026-09-13 einen eigenen
	 * button-primary (`Speichern`) und ein eigenes <details> mit — beides gehört
	 * zu einer Zeile und nicht zu einem Abschnitt, und beides liess die zwei
	 * Zeilen rot werden, ohne dass an ihrer Zusage etwas gebrochen wäre.
	 *
	 * Das <details> war dabei das Heimtückischere: der Schnitt je Abschnitt geht
	 * bis zum ersten `</details>`, und das war plötzlich das der Zeile — die
	 * Zählung je Abschnitt stimmte weiter, die Gesamtzahl nicht mehr.
	 *
	 * **Der herausgeschnittene Bereich bleibt nicht unbewacht:** die Behauptung
	 * direkt danach sagt, was in ihm stehen muss.
	 */
	const ohneZeilenformulare = startseitenCode.replace(
		/<details class="aendern"[\s\S]*?<\/details>/g,
		' '
	);
	const zeilenformulare =
		startseitenCode.match(/<details class="aendern"[\s\S]*?<\/details>/g) ?? [];
	const zeilenTeile = [
		['es gibt genau ein Zeilenformular im Markup', zeilenformulare.length === 1],
		[
			'es trägt genau einen primären Knopf — Speichern',
			(zeilenformulare[0]?.match(/class="button-primary"/g) ?? []).length === 1,
		],
		[
			'und genau einen zerstörenden — Entfernen',
			(zeilenformulare[0]?.match(/button-quiet--zerstoerend/g) ?? []).length === 1,
		],
		[
			'beide Formulare tragen ein literales action, das Gate-Regel 11 lesen kann',
			/action="\?\/aendern"/.test(zeilenformulare[0] ?? '') &&
				/action="\?\/entfernen"/.test(zeilenformulare[0] ?? ''),
		],
		[
			'und beide schicken den bekannten Text mit — sonst gewänne lautlos der zweite Versand',
			(zeilenformulare[0]?.match(/name="bekannterText"/g) ?? []).length === 2,
		],
		[
			'es steht nur an einer offenen Zeile',
			/\{#if !istErledigt\}\s*\{@const fehlerHier/.test(startseitenCode),
		],
	] as const;
	pruefen(
		'das Zeilenformular trägt Ändern und Entfernen — und nur an einer offenen Zeile',
		fehlendeTeile(zeilenTeile).length === 0,
		`fehlt: ${fehlendeTeile(zeilenTeile).join(', ')}`
	);

	const poolVon = ohneZeilenformulare.indexOf('{#if data.aufgaben.length > 0}');
	let poolBis = -1;
	for (let tiefe = 0, i = poolVon; poolVon >= 0 && i < ohneZeilenformulare.length;) {
		const auf = ohneZeilenformulare.indexOf('{#if', i);
		const zu = ohneZeilenformulare.indexOf('{/if}', i);
		if (zu < 0) break;
		if (auf >= 0 && auf < zu) {
			tiefe += 1;
			i = auf + 4;
			continue;
		}
		tiefe -= 1;
		i = zu + 5;
		if (tiefe === 0) {
			poolBis = zu;
			break;
		}
	}
	const imPool = poolVon < 0 || poolBis < 0 ? '' : ohneZeilenformulare.slice(poolVon, poolBis);
	const nachPool = poolBis < 0 ? '' : ohneZeilenformulare.slice(poolBis);
	pruefen(
		'der Erfassen-Knopf steht hinter dem {#if} des Pools und damit in beiden Zuständen',
		poolVon >= 0 &&
			poolBis > poolVon &&
			!imPool.includes('button-primary') &&
			/<a[^>]*class="button-primary"[^>]*href=\{resolve\('\/aufgabe'\)\}/.test(nachPool),
		poolBis < 0
			? 'der {#if}-Block des Pools liess sich nicht schneiden'
			: `im {#if}: ${imPool.includes('button-primary') ? 'ja' : 'nein'}, dahinter: ${
					nachPool.includes('button-primary') ? 'ja' : 'nein'
				}`
	);
	/*
	 * **Einer je Abschnitt, nicht einer je Seite.**
	 *
	 * Diese Zeile verlangte bis zum 2026-09-11 genau einen `button-primary` auf
	 * `/`, nach DESIGN.md „höchstens einer pro Seite". Das stimmte, solange die
	 * Seite eine einzige Handlung trug. Seit die zwei Abschnitte eigene Aufklapper
	 * sind, hat jeder seine eigene — `+ Einzelaufgabe` und `+ Aufgabe` —, und sie
	 * stehen nie nebeneinander.
	 *
	 * Was die Regel meinte, bleibt darum gemessen: **kein Abschnitt trägt zwei.**
	 * Wer einen dritten irgendwohin setzt oder zwei in denselben Aufklapper legt,
	 * macht diese Zeile rot.
	 */
	/*
	 * **Die zweite Hälfte dieser Regel ist am 2026-09-17 gefallen, mit Ansage.**
	 *
	 * Sie lautete: kein Abschnitt trägt zwei, **und keiner trägt keinen** — ein
	 * Abschnitt ohne primäre Handlung sei eine Liste, aus der heraus man nichts
	 * anfangen kann. Das galt, solange jeder Abschnitt einen Vorrat an Arbeit
	 * zeigte, den irgendwer aufnehmen kann; die Ernte war in ihrem ersten Entwurf
	 * genau der Fall, gegen den die Hälfte geschrieben war.
	 *
	 * Der Abschnitt mit den **eigenen Zusagen** ist der erste, für den sie nicht
	 * gilt, und er widerlegt nicht die Regel, sondern ihre Reichweite: er zeigt
	 * nicht, was jemand anfangen könnte, sondern was ich schon zugesagt habe. Die
	 * Handlung steht an **jeder Zeile** (`Erledigt`), und ein `+`-Knopf darüber
	 * müsste etwas anlegen, das es nicht gibt — eine Zusage entsteht drüben bei
	 * `Wer übernimmt`, indem man sie gibt.
	 *
	 * Gemessen wird darum jetzt: **keiner trägt zwei**, und **genau zwei tragen
	 * einen**. Die zweite Zahl hält die alte Zusage für die zwei Abschnitte, für
	 * die sie je gedacht war; ein dritter, der still seinen Knopf verlöre, fällt
	 * weiterhin auf.
	 *
	 * **Beide Zahlen stehen von Hand und brechen bei jedem Abschnitt, der dazu-
	 * oder wegkommt.** Das ist Absicht: es ist die Stelle, an der jemand den neuen
	 * Abschnitt daraufhin ansieht, ob er eine Handlung braucht.
	 *
	 * **Genau das ist am 2026-09-20 geschehen, und die Antwort war zweimal
	 * Nein.** Der Rückblick (`Zuletzt erledigt`) kam als vierter Abschnitt dazu
	 * und brauchte keine primäre Handlung — aus demselben Grund wie die eigenen
	 * Zusagen: er zeigt nicht, was jemand anfangen könnte, sondern was schon
	 * getan ist. Noch am selben Tag ist er **in** den Pool gewandert (Entscheid
	 * Manuel: vier Kacheln untereinander sind zu viele), und damit sind es wieder
	 * drei Abschnitte.
	 *
	 * **Er fällt aus dieser Zählung heraus, und das ist richtig.** Geschnitten
	 * wird an `<details class="abschnitt…">`, und er trägt `class="rueckblick"` —
	 * die leichte Bauform ohne eigenen Rahmen. Sein Inhalt zählt damit zum Pool,
	 * in dem er steht, und genau das ist er jetzt auch: dessen Rückseite und kein
	 * Nachbar. Der `+ Aufgabe`-Knopf steht **vor** ihm und bleibt darum im
	 * Schnitt, den `indexOf('</details>')` zieht.
	 */
	const abschnitte = ohneZeilenformulare.split(/<details class="abschnitt[^"]*">/).slice(1);
	const primaerJeAbschnitt = abschnitte.map(
		(teil) =>
			(teil.slice(0, teil.indexOf('</details>')).match(/class="button-primary"/g) ?? []).length
	);
	pruefen(
		`kein Aufklapper auf / trägt zwei button-primary, und zwei tragen einen (${primaerJeAbschnitt.join('/')})`,
		primaerJeAbschnitt.length === 3 &&
			primaerJeAbschnitt.every((zahl) => zahl <= 1) &&
			primaerJeAbschnitt.filter((zahl) => zahl === 1).length === 2 &&
			(ohneZeilenformulare.match(/class="button-primary"/g) ?? []).length === 2,
		`je Abschnitt: ${primaerJeAbschnitt.join('/')}, insgesamt: ${
			(ohneZeilenformulare.match(/class="button-primary"/g) ?? []).length
		}`
	);

	/*
	 * **Jede Meldungsregion des Baums, und der Baum sagt selbst, wo er sie hat.**
	 *
	 * `tabindex="-1"` sieht an einem `<p>` wie ein Versehen aus. Ohne es ist
	 * `meldungKasten.focus()` ein stiller Leerlauf: die Prüfung des $effect
	 * darunter bliebe grün, und `Abgelegt.` würde nie angesagt. Es gehört darum
	 * mit `bind:this` in **eine** Behauptung — die zwei sind zusammen der
	 * Fokusgriff.
	 *
	 * **Die Wache stand bis zum 2026-08-30 auf drei fest verdrahteten Pfaden**,
	 * während ihr Kommentar „über alle Seitenkomponenten" behauptete. Posten R2
	 * der zweiten Retrospektive zu Epic 3 hat den Widerspruch benannt, und die
	 * Lücke war beim Nachsehen nicht bloss theoretisch: Story 4.1 hatte
	 * inzwischen eine **vierte** Region auf `/wissen/[id]` gebaut, und die Zeile
	 * las sie nie. Sie trug ihren Fokusgriff — der Fehler war die blinde Wache,
	 * nicht die Seite.
	 *
	 * Gesucht wird jetzt über **jede** `+page.svelte` unter `src/routes/`,
	 * eingesammelt aus dem Verzeichnisbaum statt aus einer Liste. Eine neue Seite
	 * mit einer Region ohne `tabindex` fällt damit vom ersten Tag an auf, und
	 * niemand muss daran denken, sie irgendwo einzutragen — dieselbe Bauform wie
	 * Gate-Regel 14 und 15, und aus demselben Grund: eine gepflegte Liste
	 * vergisst genau den Fall, für den sie da wäre.
	 *
	 * Die Zahl wird mitgeprüft: fällt eine Region weg, ohne dass jemand die Zahl
	 * anfasst, wird die Zeile rot. Gelesen wird kommentarfrei — eine Region, die
	 * jemand in einem Kommentar erwähnt, ist keine.
	 */
	const seitenPfade = readdirSync(join(wurzel, 'src', 'routes'), {
		recursive: true,
		withFileTypes: true,
	})
		.filter((eintrag) => eintrag.isFile() && eintrag.name === '+page.svelte')
		.map((eintrag) => join(eintrag.parentPath, eintrag.name))
		.sort();
	const meldungsTags = seitenPfade.flatMap((pfad) =>
		[
			...kommentarfrei(readFileSync(pfad, 'utf8')).matchAll(/<p\b[^>]*class="meldung live"[^>]*>/g),
		].map((treffer) => [relative(join(wurzel, 'src', 'routes'), pfad), treffer[0]] as const)
	);
	const meldungsTeile = [
		/*
		 * **Eine exakte Zahl und keine Untergrenze.** Ein `>=` wäre hier dieselbe
		 * halbe Wache, die `deferred-work.md` an `rueckrufe.length >= 7` notiert:
		 * die Prosa sagt „alle", der Code lässt jede Zahl darüber durch, und eine
		 * gelöschte Seite fiele nicht auf. Die Reibung beim Anlegen einer neuen
		 * Seite ist Absicht — sie kostet eine Zeile und fängt dafür den stillen
		 * Verlust.
		 */
		[
			`alle achtzehn Seitenkomponenten sind eingesammelt (gefunden: ${seitenPfade.length})`,
			seitenPfade.length === 18,
		] as const,
		// Vier bis zum 2026-09-13, fünf seit /ernte, sechs seit /sitzungen, sieben
		// seit /wellness, acht seit dem Löschen auf /wissen: jede dieser Seiten
		// trägt dieselbe höfliche Region wie /, /traenkeplan und /verwaltung.
		//
		// **Die achte ist die Liste /wissen**, und sie ist der Sonderfall dieser
		// Aufzählung: die Seite meldet nicht über einen eigenen Vorgang, sondern
		// über einen fremden. Das Löschen geschieht auf /wissen/[id] und leitet
		// hierher, weil das Blatt, auf dem es sonst melden würde, gerade
		// verschwunden ist.
		//
		// **Neun und nicht achtzehn, obwohl es achtzehn Seiten sind.** /archiv,
		// /einzelaufgaben und die drei Ansichtsseiten (Protokoll, Traktandenliste,
		// Dokument) haben keine Meldungsregion, weil sie nichts zu melden
		// haben: sie lesen nur, exportieren kein `actions`, und eine Region ohne
		// Vorgang wäre eine Ansage, die nie kommt. Die zwei Zahlen dieser Wache
		// zählen darum Verschiedenes und bewegen sich nicht gemeinsam.
		//
		// **Die neunte ist /wissen/dokument/[id]**, seit dem 2026-09-20: sie meldet
		// `Abgelegt.` nach der Weiterleitung aus dem Hochladen. Dass sie den
		// Fokusgriff trägt, obwohl nach einer Weiterleitung niemand dorthin
		// springt, ist dieselbe Entscheidung wie bei der Liste /wissen — die
		// Begründung steht dort am Markup.
		['es gibt genau neun Meldungsregionen im Baum', meldungsTags.length === 9] as const,
		...meldungsTags.map(
			([name, tag]) =>
				[
					`${name} trägt tabindex="-1" und bind:this={meldungKasten}`,
					/tabindex="-1"/.test(tag) && /bind:this=\{meldungKasten\}/.test(tag),
				] as const
		),
	];
	pruefen(
		'jede Meldungsregion trägt den Fokusgriff — tabindex und bind:this zusammen',
		fehlendeTeile(meldungsTeile).length === 0,
		`verletzt: ${fehlendeTeile(meldungsTeile).join(', ')}`
	);

	/*
	 * **Und jede Live-Region des Baums gegen ihre Attribute — nicht nur die vier
	 * höflichen.**
	 *
	 * `bedienelemente.css` begründet, warum die Region eine CSS-Regel wurde und
	 * keine Svelte-Komponente, mit dem Satz: „Statt dessen prüft `smoke` **jede**
	 * Region des Baums gegen ihre Attribute. Das ist die schärfere Zusage." Befund
	 * F1 der zweiten Retrospektive zu Epic 3 hat nachgemessen, dass das nicht
	 * stimmte: geprüft waren drei von dreizehn, und genau der Handschriften-Fall,
	 * den die Zusage ausschliessen sollte, kam durch. Eine Begründung, die auf
	 * eine Behauptung verweist, die es nicht gibt, ist schlechter als gar keine.
	 *
	 * Jetzt stimmt sie. Zwei Familien, jede mit ihrem Paar:
	 *   `meldung live` → `role="status"` und `aria-live="polite"` — der geglückte
	 *   Vorgang wartet, bis die Person zu Ende gelesen hat.
	 *   `fehler live` → `role="alert"` und `aria-live="assertive"` — die
	 *   Abweisung unterbricht, weil die Eingabe sonst verloren scheint.
	 *
	 * **Eine `live` ist ausdrücklich keine Region** und trägt darum keines der
	 * zwei Attribute: der Datumshinweis auf `/monatsplan` hängt über
	 * `aria-describedby` am Feld und wird beim Fokussieren mitgelesen. Ein
	 * `aria-live` daran sagte denselben Satz ein zweites Mal an. Dort ist `live`
	 * allein die CSS-Rolle, die ein leeres Element aus dem Fluss nimmt — dieselbe
	 * Klasse, zwei Aufgaben, und das ist hier benannt statt stillschweigend.
	 * Die Zahl wird mitgeführt: wächst sie, hat jemand eine Region gebaut, die
	 * nichts ansagt.
	 */
	const liveTags = seitenPfade.flatMap((pfad) =>
		[
			...kommentarfrei(readFileSync(pfad, 'utf8')).matchAll(
				/<p\b[^>]*class="[^"]*\blive\b[^"]*"[^>]*>/g
			),
		].map((treffer) => [relative(join(wurzel, 'src', 'routes'), pfad), treffer[0]] as const)
	);
	const regionenTeile = liveTags.map(([wo, roh]) => {
		const tag = roh.replace(/\s+/g, ' ');
		const klasse = /class="([^"]*)"/.exec(tag)?.[1] ?? '';
		const art = klasse.includes('meldung')
			? (['status', 'polite'] as const)
			: klasse.includes('fehler')
				? (['alert', 'assertive'] as const)
				: null;
		if (art === null) {
			/*
			 * **`hinweis live` trägt zwei Aufgaben, und das Attributpaar sagt
			 * welche** — seit dem 2026-09-20. Bis dahin war jedes `live` ohne
			 * `meldung` und ohne `fehler` zwangsläufig eine Nicht-Region, weil es
			 * nur einen solchen Fall gab: den Datumshinweis auf /monatsplan, der
			 * über `aria-describedby` am Feld hängt.
			 *
			 * Die Trefferansage der Suche auf /archiv ist der zweite, und sie ist
			 * das Gegenteil: eine echte höfliche Region, die aber **keine**
			 * Meldungsregion ist — sie meldet keinen Vorgang, die Seite hat gar
			 * kein `actions`, und darum trägt sie auch den Fokusgriff nicht, den
			 * die Wache weiter oben von jeder `meldung live` verlangt.
			 *
			 * Die Klasse kann die zwei nicht auseinanderhalten, und eine erfundene
			 * dritte Klasse ohne eigene Gestaltung wäre ein Marker für die Wache
			 * und sonst nichts. Entschieden wird darum an dem, was wirklich zählt:
			 * **trägt das Element ein Attribut der Live-Familie, muss das Paar
			 * vollständig und in sich stimmig sein.** Eine Region mit
			 * `role="status"` und `aria-live="assertive"` fällt damit auf, eine mit
			 * nur einem der beiden auch — und das leere Element ohne beide bleibt
			 * die Nicht-Region, die es war.
			 */
			const traegtEines = /role="/.test(tag) || /aria-live="/.test(tag);
			if (!traegtEines)
				return [
					`${wo}: ${klasse} ist keine Region und trägt darum weder role noch aria-live`,
					true,
				] as const;
			return [
				`${wo}: ${klasse} ist eine Region ohne eigene Familie und trägt ein stimmiges Paar`,
				(tag.includes('role="status"') && tag.includes('aria-live="polite"')) ||
					(tag.includes('role="alert"') && tag.includes('aria-live="assertive"')),
			] as const;
		}
		return [
			`${wo}: ${klasse} trägt role="${art[0]}" und aria-live="${art[1]}"`,
			tag.includes(`role="${art[0]}"`) && tag.includes(`aria-live="${art[1]}"`),
		] as const;
	});
	pruefen(
		'jede Live-Region des Baums trägt das Attributpaar ihrer Art — und die eine, die keine ist, trägt keines',
		fehlendeTeile(regionenTeile).length === 0,
		`verletzt: ${fehlendeTeile(regionenTeile).join(', ')}`
	);
	pruefenGleich(
		'und es sind neun höfliche, siebenunddreissig unterbrechende, eine Ansage und genau eine, die nur die CSS-Rolle braucht',
		JSON.stringify(
			liveTags
				.map(([, roh]) => roh.replace(/\s+/g, ' '))
				.reduce(
					(zaehler, tag) => {
						const klasse = /class="([^"]*)"/.exec(tag)?.[1] ?? '';
						if (klasse.includes('meldung')) zaehler.hoeflich += 1;
						else if (klasse.includes('fehler')) zaehler.unterbrechend += 1;
						// Höflich, aber keine Meldung über einen Vorgang: die
						// Trefferansage der Suche auf /archiv. Siehe den Absatz an der
						// Familienbestimmung oben.
						else if (/role="/.test(tag)) zaehler.ansage += 1;
						else zaehler.keineRegion += 1;
						return zaehler;
					},
					{ hoeflich: 0, unterbrechend: 0, ansage: 0, keineRegion: 0 }
				)
		),
		// +1 höflich und +4 unterbrechend seit dem 2026-09-13: /ernte bringt eine
		// Rückmeldung, eine Fehlerregion oben und drei Feldmeldungen mit — Kultur,
		// Ort und Status.
		//
		// Noch einmal +1 höflich und +5 unterbrechend seit dem 2026-09-19:
		// /wellness ist nach derselben Bauform gebaut und hat **vier** Felder statt
		// drei — Mittel, Ort, Datum und Wiederholung.
		//
		// +1 höflich seit dem 2026-09-20, **ohne** eine unterbrechende daneben: das
		// Löschen auf /wissen/[id] meldet auf der Liste, und die hatte bis dahin
		// nur ihre Fehlerregion. Eine Abweisung des Löschens landet weiterhin auf
		// dem Blatt selbst, dessen Regionen längst gezählt sind.
		//
		// +2 unterbrechend seit dem 2026-09-20: /wellness hat ein Kulturfeld
		// bekommen, und zwar in **beiden** Formularen — einmal ausgeschrieben beim
		// Eintragen, einmal in der Schleife des Ändern-Formulars, das an jeder
		// Zeile steht. Im Markup sind das zwei Regionen, gerendert so viele wie es
		// Zeilen gibt; diese Wache liest den Quelltext und zählt darum zwei.
		//
		// +1 Ansage seit dem 2026-09-20: die Suche auf /archiv sagt ihre
		// Trefferzahl höflich an, ohne eine Meldung über einen Vorgang zu sein.
		// Sie ist die einzige ihrer Art, und die Zahl hält das fest — wächst sie,
		// hat jemand eine Meldungsregion gebaut und ihr den Fokusgriff genommen.
		//
		// +1 höflich und +3 unterbrechend seit dem 2026-09-20 und den Dokumenten:
		// /wissen hat zwei Feldmeldungen dazubekommen (Titel und Datei des
		// Ablegen-Formulars), /wissen/dokument/[id] bringt eine Meldungs- und eine
		// Fehlerregion mit.
		//
		// -1 unterbrechend seit dem 2026-10-26 (spec-ernte-notiz-nur-beim-
		// erfassen.md): das Notizfeld an der Erntekarte ist mit seiner
		// Feldmeldung weg. Die am Notizfeld des Eintragen-Formulars bleibt.
		JSON.stringify({ hoeflich: 9, unterbrechend: 37, ansage: 1, keineRegion: 1 })
	);

	const rueckmeldungRumpf = glatterRumpf(
		startseitenCode,
		startseitenCode.indexOf('const rueckmeldung')
	);
	pruefen(
		'auf / entstehen beide Sätze aus der Zahl: 1 ergibt `Abgelegt.`, sonst `N Aufgaben abgelegt.`',
		/if \(\s*data\.abgelegt === null\s*\) return '';\s*return data\.abgelegt === 1 \s*\? 'Abgelegt\.' \s*: `\$\{data\.abgelegt\} Aufgaben abgelegt\.`;/.test(
			rueckmeldungRumpf
		),
		rueckmeldungRumpf === '' ? 'rueckmeldung nicht gefunden' : rueckmeldungRumpf
	);
	pruefen(
		'und eine Rückmeldung des Abhakens gewinnt gegen den Parameter',
		/if \(\s*form === null\s*\) \{[\s\S]*?\}\s*if \(\s*form\.art === 'abgehakt'/.test(
			rueckmeldungRumpf
		),
		rueckmeldungRumpf === '' ? 'rueckmeldung nicht gefunden' : rueckmeldungRumpf
	);

	/*
	 * Am Bezeichner verankert und nicht an der Position: `$effect` kommt in dieser
	 * Datei heute einmal vor, und eine Prüfung, die den **ersten** nimmt, prüfte
	 * beim zweiten still den falschen.
	 */
	let fokusEffekt = '';
	for (const treffer of startseitenCode.matchAll(/\$effect\(/g)) {
		const rumpf = glatterRumpf(startseitenCode, treffer.index ?? 0);
		if (rumpf.includes('fokusGeholt')) {
			fokusEffekt = rumpf;
			break;
		}
	}
	/*
	 * Seit Story 3.2 fragt der Effekt nach `meldungAngekommen` und nicht mehr
	 * direkt nach dem einen Parameter: /einzelaufgabe kommt mit `?ausgeschrieben`
	 * auf demselben Weg an und braucht dieselbe Ansage. Die Behauptung folgt
	 * dorthin und wird **nicht schwächer** — die Zeile darunter hält fest, dass
	 * der geteilte Wahrheitswert wirklich beide Parameter deckt. Ohne sie liesse
	 * sich `meldungAngekommen` auf einen von beiden verengen, und die Ansage
	 * einer der zwei Seiten fiele still aus.
	 */
	const fokusTeile = [
		['nur mit einer angekommenen Meldung', /!meldungAngekommen/.test(fokusEffekt)],
		['nie nach einem Versand', /form !== null/.test(fokusEffekt)],
		['nur mit gebundenem Element', /meldungKasten === null/.test(fokusEffekt)],
		['und holt den Fokus', /meldungKasten\.focus\(\)/.test(fokusEffekt)],
	] as const;
	pruefen(
		'der fokussierende $effect hängt an demselben Wahrheitswert und verbraucht das Flag nicht ins Leere',
		fokusEffekt !== '' && fehlendeTeile(fokusTeile).length === 0,
		fokusEffekt === ''
			? 'kein $effect mit fokusGeholt gefunden'
			: `fehlt: ${fehlendeTeile(fokusTeile).join(', ')} — Rumpf: ${fokusEffekt}`
	);
	/*
	 * Der Rumpf wird über die **Klammerbalance** geschnitten und nicht mit
	 * `([^)]*)`: sobald der Ausdruck selbst eine Klammer trägt — ein Aufruf, eine
	 * Gruppierung —, schnitte das Muster mitten hinein und läse zufällig weniger.
	 */
	const angekommenAuf = startseitenCode.indexOf(
		'(',
		startseitenCode.indexOf('const meldungAngekommen')
	);
	let angekommenRumpf = '';
	if (angekommenAuf > 0) {
		let tiefe = 0;
		for (let i = angekommenAuf; i < startseitenCode.length; i += 1) {
			if (startseitenCode[i] === '(') tiefe += 1;
			else if (startseitenCode[i] === ')') {
				tiefe -= 1;
				if (tiefe === 0) {
					angekommenRumpf = startseitenCode.slice(angekommenAuf + 1, i);
					break;
				}
			}
		}
	}
	pruefen(
		'und der geteilte Wahrheitswert deckt beide Parameter — abgelegt und ausgeschrieben',
		/data\.abgelegt !== null/.test(angekommenRumpf) && /data\.ausgeschrieben/.test(angekommenRumpf),
		angekommenRumpf === '' ? 'meldungAngekommen nicht gefunden' : angekommenRumpf
	);
	// =======================================================================
	// /monatsplan — Story 2.1: den Monatsplan in einem Zug ablegen.
	//
	// Geprüft wird die Serverseite: die load mit der Vorbelegung, die eine
	// action, ihre vier Prüfungen in ihrer Reihenfolge und der Stapel danach.
	// Die action bekommt ein Ereignis **ohne** locals.mitglied — sie liest keine
	// Identität, und es gibt keine Spalte, die einen Erfassenden hielte (AD-2,
	// AD-5). Ein Monatsplan ist namenlos wie der Rest des Pools.
	// =======================================================================
	const monatsplan = await monatsplanLaden();

	/*
	 * Die Matrixzeile „Ohne Cookie": /monatsplan hat **keine** eigene Schranke,
	 * und genau das ist zu belegen. Der Wächter ist pfadagnostisch, aber
	 * „pfadagnostisch" ist eine Aussage über Code, die erst dann eine Behauptung
	 * ist, wenn sie für diesen Pfad ausgeführt wurde. Es gibt keine zentrale
	 * Liste geschützter Pfade — jede Route bringt ihre eigene Zeile mit.
	 */
	abweisungOderRot('ohne Zugang: /monatsplan ohne Cookie', await aufrufen('/monatsplan'));

	// -----------------------------------------------------------------------
	// Die load: nur die Vorbelegung, und die ist das Monatsende
	// -----------------------------------------------------------------------
	/*
	 * Das Monatsende wird hier **unabhängig** gerechnet und nicht über
	 * monatsendeAlsFeldwert: eine Behauptung, die dieselbe Funktion ruft, die sie
	 * prüft, liest nur ihre eigene Vorbereitung. Der laufende Monat kommt aus Intl
	 * mit der Zone, der letzte Tag aus dem Tag-0-Trick des Folgemonats.
	 */
	const monatsendeUnabhaengig = (unixSekunden: number): string => {
		const inZone = new Intl.DateTimeFormat('en-CA', {
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			timeZone: 'Europe/Zurich',
		}).format(new Date(unixSekunden * 1000));
		const [jahr, monat] = inZone.split('-').map(Number);
		const letzter = new Date(Date.UTC(jahr, monat, 0)).getUTCDate();
		return `${jahr}-${String(monat).padStart(2, '0')}-${String(letzter).padStart(2, '0')}`;
	};

	/*
	 * Vor **und** nach der load gemessen, und beide Werte gelten.
	 *
	 * Eine einzige Messung daneben wäre eine Behauptung mit einem Zeitfenster: am
	 * letzten Tag eines Monats um 23:59:59 kann die load noch im alten Monat
	 * laufen und die Vergleichsrechnung schon im neuen. Der Lauf wäre dann einmal
	 * im Jahr zufällig rot, und die nächste Person schwächte die Behauptung ab,
	 * statt sie zu lesen.
	 */
	const vorLoad = Math.floor(Date.now() / 1000);
	const planDaten = wertVon(await routenausgang(() => monatsplan.load()));
	const nachLoad = Math.floor(Date.now() / 1000);
	pruefenGleich(
		'die load von /monatsplan gibt genau drei Felder',
		Object.keys(planDaten).sort().join(', '),
		'faelligBisFrueheste, faelligBisSpaeteste, faelligBisVorgabe'
	);
	const erlaubteVorgaben = [monatsendeUnabhaengig(vorLoad), monatsendeUnabhaengig(nachLoad)];
	pruefen(
		'und die Vorgabe ist der letzte Tag des laufenden Monats als JJJJ-MM-TT',
		erlaubteVorgaben.includes(textFeld(planDaten, 'faelligBisVorgabe')),
		`war ${JSON.stringify(textFeld(planDaten, 'faelligBisVorgabe'))}, erwartet ${JSON.stringify(erlaubteVorgaben)}`
	);

	// -----------------------------------------------------------------------
	// Das Fenster an `Fällig bis` — Eintrag 31, entschieden am 2026-08-28
	// -----------------------------------------------------------------------
	/*
	 * Gemessen wird an **festen** Uhren und nicht an der laufenden. Das ist hier
	 * nicht Bequemlichkeit, sondern die einzige Fassung ohne Zeitfenster: eine
	 * Grenzprobe an der echten Uhr wäre einmal im Jahr rot, wenn zwischen dem
	 * Bauen des Datums und dem Aufruf Mitternacht liegt. fristfenster und
	 * istImFristfenster nehmen den Bezugszeitpunkt beide als Parameter, genau
	 * damit das geht.
	 *
	 * Die erwarteten Daten stehen **literal** und sind nicht gerechnet: eine
	 * Behauptung, die dieselbe Tagesarithmetik ruft, die sie prüft, liest nur ihre
	 * eigene Vorbereitung.
	 */
	pruefenGleich(
		'FRIST_FENSTER_TAGE ist die Zahl, die hier ausgefahren wird',
		FRIST_FENSTER_TAGE,
		365
	);

	const UHR_2026 = Math.floor(Date.UTC(2026, 8, 30, 10, 0, 0) / 1000);
	const fenster2026 = fristfenster(UHR_2026);
	pruefenGleich(
		'das Fenster um den 30. September 2026 reicht vom 30. September 2025',
		fenster2026.frueheste,
		'2025-09-30'
	);
	pruefenGleich('… bis zum 30. September 2027', fenster2026.spaeteste, '2027-09-30');

	/*
	 * Die zweite Uhr steht über einem Schalttag, und sie ist der Beleg für die
	 * Zusage „365 Tage, nicht ein Kalenderjahr": 365 Tage vor dem 1. März 2028
	 * liegt der **2.** März 2027, weil der 29. Februar 2028 dazwischenliegt. Wer
	 * FRIST_FENSTER_TAGE durch eine Jahresrechnung ersetzte, machte hier den 1.
	 * März 2027 daraus und diese Zeile rot.
	 */
	const UHR_2028 = Math.floor(Date.UTC(2028, 2, 1, 10, 0, 0) / 1000);
	pruefenGleich(
		'über einen Schalttag hinweg zählt das Fenster Tage und keine Jahre',
		fristfenster(UHR_2028).frueheste,
		'2027-03-02'
	);

	/*
	 * Und hier schliesst sich der Kreis: **dieselben** zwei Feldwerte, die als
	 * `min` und `max` an das Datumsfeld gehen, muss die action zulassen — ein
	 * Feld, dessen eigener Grenzwert abgewiesen wird, böte etwas an, was es nicht
	 * gibt. Der Tag daneben fällt heraus.
	 *
	 * Gerechnet wird über tagesendeInUnixSekunden, weil die action genau das tut;
	 * die vier Daten selbst stehen wieder literal.
	 */
	const imFenster = (feldwert: string): boolean => {
		const tagesende = tagesendeInUnixSekunden(feldwert);
		return tagesende !== null && istImFristfenster(tagesende, UHR_2026);
	};
	const fensterProben = [
		['die untere Grenze selbst', '2025-09-30', true],
		['der Tag davor', '2025-09-29', false],
		['die obere Grenze selbst', '2027-09-30', true],
		['der Tag danach', '2027-10-01', false],
		['ein vertipptes 2016', '2016-09-30', false],
		['ein vertipptes 2062', '2062-09-30', false],
	] as const;
	for (const [wie, feldwert, soll] of fensterProben) {
		pruefenGleich(`istImFristfenster: ${wie} (${feldwert})`, imFenster(feldwert), soll);
	}

	// -----------------------------------------------------------------------
	// src/lib/zeit.ts, ausgeführt an festen Zeitpunkten
	// -----------------------------------------------------------------------
	/*
	 * Die subtilste Logik dieser Story, und die einzige, die eine laufende Uhr
	 * braucht. Gemessen, nicht vermutet: ersetzt man die zweistufige
	 * Versatzrechnung durch ein hartes `annahme - 7200`, bleibt die **ganze**
	 * Prüfliste grün — jedes gefahrene Datum oben (2026-09-30) liegt in der
	 * Sommerzeit. Zwischen Ende Oktober und Ende März wiese /monatsplan dann
	 * jeden Plan mit 400 ab, und niemand merkte es vor dem Winter.
	 *
	 * Die Erwartungswerte stehen darum als `Date.UTC(…)` da und kommen nicht aus
	 * der geprüften Funktion. Gefahren werden beide Zonen, **beide**
	 * Umstellungstage (der Wechsel liegt um 02:00 beziehungsweise 03:00 Ortszeit,
	 * nie um 23:59 — genau das begründet die eine Runde), ein Schaltjahr und die
	 * Gegenprobe dazu.
	 */
	for (const [wie, feldwert, soll] of [
		['Sommerzeit', '2026-09-30', Date.UTC(2026, 8, 30, 21, 59, 59)],
		['Winterzeit', '2026-11-30', Date.UTC(2026, 10, 30, 22, 59, 59)],
		['am Tag der Umstellung auf Sommerzeit', '2026-03-29', Date.UTC(2026, 2, 29, 21, 59, 59)],
		['am Tag der Umstellung auf Winterzeit', '2026-10-25', Date.UTC(2026, 9, 25, 22, 59, 59)],
		['am Schalttag', '2028-02-29', Date.UTC(2028, 1, 29, 22, 59, 59)],
	] as const) {
		pruefenGleich(
			`tagesendeInUnixSekunden trifft das Tagesende in Europe/Zurich ${wie}`,
			tagesendeInUnixSekunden(feldwert),
			Math.floor(soll / 1000)
		);
	}
	pruefenGleich(
		'und gibt null für den 29. Februar eines Nicht-Schaltjahrs',
		tagesendeInUnixSekunden('2027-02-29'),
		null
	);

	/*
	 * monatsendeAlsFeldwert an **festen** Bezugszeitpunkten.
	 *
	 * Der dritte ist der eigentliche Prüfgegenstand: 31. August 2026, 22:30 UTC
	 * ist in Europe/Zurich schon der 1. September. Wer den laufenden Monat aus UTC
	 * läse, bekäme `2026-08-31` und damit eine Vorgabe in der Vergangenheit. Das
	 * Fenster, in dem sich Zone und UTC überhaupt unterscheiden, ist rund zwei
	 * Stunden im Monat — ohne festen Zeitpunkt liefe diese Behauptung praktisch
	 * nie in den Fall hinein, den sie prüft.
	 */
	for (const [wie, bezug, soll] of [
		['im Schaltjahr-Februar', Date.UTC(2024, 1, 10, 12), '2024-02-29'],
		['im Dezember', Date.UTC(2026, 11, 1, 12), '2026-12-31'],
		['wenn die Zone schon im Folgemonat steht', Date.UTC(2026, 7, 31, 22, 30), '2026-09-30'],
	] as const) {
		pruefenGleich(
			`monatsendeAlsFeldwert trifft das Monatsende ${wie}`,
			monatsendeAlsFeldwert(Math.floor(bezug / 1000)),
			soll
		);
	}

	/*
	 * Die Höchstzahl, die der Browser sperrt, ist **dieselbe**, die diese
	 * Prüfliste unten mit 100 und 101 Zeilen ausfährt. Ohne diese Zeile stünde die
	 * geteilte Konstante neben zwei Literalen, die zufällig übereinstimmen.
	 */
	pruefenGleich('PLAN_HOECHSTZAHL ist die Zahl, die unten ausgefahren wird', PLAN_HOECHSTZAHL, 100);

	/** Ein Versand an ?/ablegen auf /monatsplan, ohne jede Identität im Ereignis. */
	const planAblegenMit = (formular: Record<string, string | Blob>) =>
		routenausgang(() =>
			monatsplan.actions.ablegen(new Ereignis('/monatsplan', undefined, formular).alsRequestEvent())
		);

	/*
	 * Das erwartete due_at, ebenfalls **unabhängig** gerechnet: der 30. September
	 * 2026 liegt in der Sommerzeit (UTC+2), sein Tagesende 23:59:59 Ortszeit ist
	 * also 21:59:59 UTC. Über tagesendeInUnixSekunden gerechnet läse diese
	 * Behauptung nur ihre eigene Vorbereitung.
	 */
	const TAGESENDE_30_09_2026 = Math.floor(Date.UTC(2026, 8, 30, 21, 59, 59) / 1000);
	const MITTERNACHT_30_09_2026 = Math.floor(Date.UTC(2026, 8, 30, 0, 0, 0) / 1000);

	// -----------------------------------------------------------------------
	// Ein Stapel von drei Zeilen: ein due_at, gefaltete Texte, 303 mit Zahl
	// -----------------------------------------------------------------------
	/*
	 * Der Text kommt so herein, wie er beim Einfügen aus einer Notiz aussieht:
	 * Leerraum vorn und hinten, doppelte Leerzeichen in der Mitte, Leerzeilen
	 * dazwischen, eine Zeile aus reinen Nullbreiten-Zeichen und ein
	 * Nullbreiten-Zeichen mitten in einem Wort. Ohne diese Eingabe bewiese die
	 * Probe nur, dass ein schon sauberer Plan sauber ankommt.
	 */
	const vorStapel = aufgabenZaehlen();
	const jetztStapel = Math.floor(Date.now() / 1000);
	const stapel = await planAblegenMit({
		faelligBis: '2026-09-30',
		zeilen:
			'  Nüsslisalat   säen, Beete 24 und 25  \n' +
			'\n' +
			'   \n' +
			'Tomaten\u200B abräumen, Tunnel 1\n' +
			'\u200B\u200C\u200D\u2060\uFEFF\n' +
			'Wintersalat pflanzen, Beet 30\n',
	});
	pruefen(
		'ein Stapel leitet mit 303 auf /?abgelegt=3 — die Zahl reist im Parameter',
		stapel.art === 'weiter' && stapel.status === 303 && stapel.ort === '/?abgelegt=3',
		stapel.art === 'weiter' ? `${stapel.status} auf ${stapel.ort}` : `Ausgang ${stapel.art}`
	);
	pruefenGleich('und legt genau drei Zeilen an', aufgabenZaehlen(), vorStapel + 3);

	/*
	 * Gesucht wird über den **Text** und nicht über das due_at: eine Suche über
	 * die Spalte, deren Wert gleich danach behauptet wird, läse nur ihre eigene
	 * Vorbereitung — sie fände bei einem falschen due_at schlicht null Zeilen,
	 * und `every` über eine leere Menge ist wahr.
	 */
	const stapelTexte = [
		'Nüsslisalat säen, Beete 24 und 25',
		'Tomaten abräumen, Tunnel 1',
		'Wintersalat pflanzen, Beet 30',
	];
	const stapelZeilen = datenbank()
		.select()
		.from(tasks)
		.all()
		.filter((zeile) => stapelTexte.includes(zeile.text));
	pruefenGleich(
		'die drei Texte stehen gefaltet und gesäubert in der Tabelle, leere Zeilen fielen weg',
		stapelZeilen.length,
		3
	);
	pruefenGleich(
		'alle drei tragen **denselben** due_at — ein Monatsplan hat eine Frist, nicht drei',
		new Set(stapelZeilen.map((zeile) => zeile.dueAt)).size,
		1
	);
	pruefen(
		'und der liegt auf dem Tagesende in Europe/Zurich, nicht auf Mitternacht UTC',
		stapelZeilen.length === 3 &&
			stapelZeilen.every((zeile) => zeile.dueAt === TAGESENDE_30_09_2026) &&
			TAGESENDE_30_09_2026 !== MITTERNACHT_30_09_2026,
		JSON.stringify(stapelZeilen.map((zeile) => zeile.dueAt))
	);
	pruefen(
		'die Erledigt-Spalten sind leer — eine neue Aufgabe ist offen und niemandes',
		stapelZeilen.every((zeile) => zeile.completedBy === null && zeile.completedAt === null),
		JSON.stringify(stapelZeilen)
	);
	pruefen(
		'created_at kommt aus dem Schema, nicht aus dem Stapel — und ist nicht das due_at',
		stapelZeilen.every(
			(zeile) =>
				zeile.createdAt >= jetztStapel &&
				zeile.createdAt < jetztStapel + 300 &&
				zeile.createdAt !== zeile.dueAt
		),
		JSON.stringify(stapelZeilen.map((zeile) => zeile.createdAt))
	);

	/*
	 * Die eine Vorbedingung, die aufgabenStapelAnlegen **selbst** prüft, direkt
	 * gefahren — die action erreicht sie nie, weil sie den leeren Stapel schon
	 * abfängt, und genau darum hing sie an nichts.
	 *
	 * `values([])` erzeugt ein INSERT ohne VALUES-Klausel und wirft. Ein Wurf aus
	 * der Datenschicht wäre für die aufrufende Person eine Fehlerseite statt eines
	 * Satzes; nimmt jemand die Wache heraus, wird diese Zeile rot, statt dass es
	 * erst der nächste Aufrufer merkt. Gate-Regel 9 verbietet den direkten Zugriff
	 * nur unter src/routes/.
	 */
	const vorLeerstapel = aufgabenZaehlen();
	pruefenGleich(
		'aufgabenStapelAnlegen gibt für einen leeren Stapel die leere Liste zurück, statt zu werfen',
		JSON.stringify(aufgabenStapelAnlegen([], TAGESENDE_30_09_2026)),
		'[]'
	);
	pruefenGleich('und legt dabei keine Zeile an', aufgabenZaehlen(), vorLeerstapel);

	// -----------------------------------------------------------------------
	// due_at steht ab jetzt in den Seitendaten — Story 2.2 rechnet darauf
	// -----------------------------------------------------------------------
	const planaufgabeId = aufgabeSaen('Knoblauch stecken, Beet 8', jetztStapel, TAGESENDE_30_09_2026);
	const mitFrist = await startseiteLadenAn('/');
	const gesaeteZeile = (
		(wertVon(mitFrist).aufgaben ?? []) as { id: number; dueAt?: unknown }[]
	).find((zeile) => zeile.id === planaufgabeId);
	pruefenGleich(
		'die load von / reicht due_at heraus — Story 2.2 rechnet darauf',
		gesaeteZeile?.dueAt,
		TAGESENDE_30_09_2026
	);
	pruefen(
		'und trägt trotzdem weder completed_by noch completed_at',
		!nenntErledigt(wertVon(mitFrist)),
		JSON.stringify(wertVon(mitFrist)).slice(0, 160)
	);

	// -----------------------------------------------------------------------
	// Abgewiesen: zwölf Eingaben, das richtige Feld, keine einzige Zeile
	// -----------------------------------------------------------------------
	/*
	 * Die Reihenfolge der Prüfungen ist Teil der Zusage: erst das Datum, dann ob
	 * Zeilen da sind, dann die Höchstzahl, dann die Zeilenlänge. Darum steht in
	 * jeder Zeile, welches Feld die Meldung trägt — ein Vertauschen der Prüfungen
	 * macht die Zeile „ohne das Feld faelligBis" rot, obwohl der Status derselbe
	 * bliebe.
	 *
	 * Der Blob ist der Fall „das Feld ist da, ist aber kein String": ein
	 * Datei-Upload auf ein Textfeld.
	 */
	const zweiZuLang = `Beet 25 jäten\n${'A'.repeat(201)}\n${'B'.repeat(201)}`;
	const hundertEins = Array.from({ length: 101 }, (_, i) => `Aufgabe ${i + 1}`).join('\n');
	const planAbweisungen = [
		['ohne Zeilen', { faelligBis: '2026-09-30', zeilen: '' }, 'zeilen'],
		['mit reinem Leerraum', { faelligBis: '2026-09-30', zeilen: '   \n\t\n  ' }, 'zeilen'],
		[
			'mit reinen Nullbreiten-Zeichen',
			{ faelligBis: '2026-09-30', zeilen: '\u200B\u200C\u200D\u2060\uFEFF' },
			'zeilen',
		],
		['ohne das Feld zeilen', { faelligBis: '2026-09-30' }, 'zeilen'],
		[
			'mit einem Blob statt Zeilen',
			{ faelligBis: '2026-09-30', zeilen: new Blob(['Beet 25 jäten']) },
			'zeilen',
		],
		['ohne das Feld faelligBis', { zeilen: 'Beet 25 jäten' }, 'datum'],
		['mit leerem faelligBis', { faelligBis: '', zeilen: 'Beet 25 jäten' }, 'datum'],
		[
			'mit faelligBis als 30.09.2026',
			{ faelligBis: '30.09.2026', zeilen: 'Beet 25 jäten' },
			'datum',
		],
		[
			'mit dem unmöglichen 2026-02-31',
			{ faelligBis: '2026-02-31', zeilen: 'Beet 25 jäten' },
			'datum',
		],
		[
			'mit einem Blob statt eines Datums',
			{ faelligBis: new Blob(['2026-09-30']), zeilen: 'Beet 25 jäten' },
			'datum',
		],
		[
			'mit zwei Zeilen zu 201 Codepoints',
			{ faelligBis: '2026-09-30', zeilen: zweiZuLang },
			'zeilen',
		],
		['mit 101 Zeilen', { faelligBis: '2026-09-30', zeilen: hundertEins }, 'zeilen'],
	] as const;
	const planSaetze = new Map<string, string>();
	for (const [wie, formular, feld] of planAbweisungen) {
		const vorher = aufgabenZaehlen();
		const ausgang = await planAblegenMit({ ...formular });
		pruefen(
			`ablegen ${wie} ergibt 400 am Feld ${feld}`,
			ausgang.art === 'fehlschlag' && ausgang.status === 400 && ausgang.daten.feld === feld,
			ausgang.art === 'fehlschlag'
				? `${ausgang.status} am Feld ${JSON.stringify(ausgang.daten.feld)}`
				: `Ausgang ${ausgang.art}`
		);
		pruefenGleich(`ablegen ${wie} legt keine Zeile an`, aufgabenZaehlen(), vorher);
		planSaetze.set(wie, textFeld(datenVon(ausgang), 'meldung'));
	}
	pruefen(
		'alle fünf Datums-Abweisungen tragen denselben Satz — jede Unterscheidung wäre ein Kanal',
		new Set(
			planAbweisungen
				.filter(([, , feld]) => feld === 'datum')
				.map(([wie]) => planSaetze.get(wie) ?? '')
		).size === 1,
		JSON.stringify([...planSaetze])
	);
	/*
	 * Und dieser eine Satz ist der aus src/lib/texte.ts. Seit die Komponente ihn
	 * ebenfalls sagt, steht er dort und nicht mehr als Literal in der Route; ohne
	 * diese Zeile bliebe die Prüfliste grün, wenn eine der zwei Wurfstellen sich
	 * vom Modul löste — dieselbe Klammer wie bei NAME_FEHLT.
	 */
	pruefenGleich(
		'und es ist DATUM_FEHLT aus dem geteilten Modul',
		planSaetze.get('mit leerem faelligBis') ?? '',
		DATUM_FEHLT
	);
	pruefen(
		'der Satz zur Überlänge nennt die Zahl der zu langen Zeilen und die Grenze 200',
		(planSaetze.get('mit zwei Zeilen zu 201 Codepoints') ?? '').includes('2 Zeilen') &&
			(planSaetze.get('mit zwei Zeilen zu 201 Codepoints') ?? '').includes('200'),
		JSON.stringify(planSaetze.get('mit zwei Zeilen zu 201 Codepoints'))
	);
	pruefen(
		'der Satz zur Höchstzahl nennt die 100',
		(planSaetze.get('mit 101 Zeilen') ?? '').includes('100'),
		JSON.stringify(planSaetze.get('mit 101 Zeilen'))
	);

	/*
	 * Die Abweisung wegen des Fensters steht **ausserhalb** der Matrix darüber,
	 * und zwar mit Absicht: sie trägt am selben Feld einen **anderen** Satz. Die
	 * Zeile darüber behauptet, dass alle fünf Formfehler denselben Satz tragen —
	 * hier ist die Unterscheidung gerade erwünscht, weil sie zu einer anderen
	 * Handlung führt. Ein Datum, das keine Form hat, muss gewählt werden; eines
	 * mit vertippter Jahreszahl muss korrigiert werden.
	 *
	 * Die zwei Daten liegen so weit draussen, dass keine laufende Uhr sie je ins
	 * Fenster holt — die Grenze selbst ist oben an fester Uhr gemessen.
	 */
	const fensterAbweisungen = [
		['mit dem vertippten 1990-01-01', '1990-01-01'],
		['mit dem vertippten 2062-01-01', '2062-01-01'],
	] as const;
	for (const [wie, feldwert] of fensterAbweisungen) {
		const vorher = aufgabenZaehlen();
		const ausgang = await planAblegenMit({ faelligBis: feldwert, zeilen: 'Beet 25 jäten' });
		pruefen(
			`ablegen ${wie} ergibt 400 am Feld datum`,
			ausgang.art === 'fehlschlag' && ausgang.status === 400 && ausgang.daten.feld === 'datum',
			ausgang.art === 'fehlschlag'
				? `${ausgang.status} am Feld ${JSON.stringify(ausgang.daten.feld)}`
				: `Ausgang ${ausgang.art}`
		);
		pruefenGleich(`ablegen ${wie} legt keine Zeile an`, aufgabenZaehlen(), vorher);
		pruefenGleich(
			`ablegen ${wie} trägt den Satz über die Jahreszahl`,
			textFeld(datenVon(ausgang), 'meldung'),
			FRIST_AUSSERHALB
		);
	}
	pruefen(
		'und dieser Satz ist ein anderer als der der fünf Formfehler',
		FRIST_AUSSERHALB !== (planSaetze.get('mit leerem faelligBis') ?? ''),
		`Formfehler sagt ${JSON.stringify(planSaetze.get('mit leerem faelligBis'))}`
	);

	// -----------------------------------------------------------------------
	// Die zwei Grenzen sind einschliessend: 200 Codepoints und 100 Zeilen
	// -----------------------------------------------------------------------
	const vorGenau = aufgabenZaehlen();
	const genauZweihundertJeZeile = await planAblegenMit({
		faelligBis: '2026-09-30',
		zeilen: `${'A'.repeat(200)}\n${'B'.repeat(200)}`,
	});
	pruefen(
		'zwei Zeilen zu genau 200 Codepoints gehen durch — die Grenze ist einschliessend',
		genauZweihundertJeZeile.art === 'weiter' &&
			genauZweihundertJeZeile.status === 303 &&
			genauZweihundertJeZeile.ort === '/?abgelegt=2',
		genauZweihundertJeZeile.art === 'weiter'
			? `${genauZweihundertJeZeile.status} auf ${genauZweihundertJeZeile.ort}`
			: `Ausgang ${genauZweihundertJeZeile.art}`
	);
	pruefenGleich('und stehen beide in der Tabelle', aufgabenZaehlen(), vorGenau + 2);

	const vorHundert = aufgabenZaehlen();
	const genauHundert = await planAblegenMit({
		faelligBis: '2026-09-30',
		zeilen: Array.from({ length: 100 }, (_, i) => `Hundertplan ${i + 1}`).join('\n'),
	});
	pruefen(
		'genau 100 Zeilen gehen durch und melden die 100 im Parameter',
		genauHundert.art === 'weiter' &&
			genauHundert.status === 303 &&
			genauHundert.ort === '/?abgelegt=100',
		genauHundert.art === 'weiter'
			? `${genauHundert.status} auf ${genauHundert.ort}`
			: `Ausgang ${genauHundert.art}`
	);
	pruefenGleich('und alle hundert stehen in der Tabelle', aufgabenZaehlen(), vorHundert + 100);

	// -----------------------------------------------------------------------
	// Eine Zeile, und zwei gleiche Zeilen
	// -----------------------------------------------------------------------
	const vorEinzeln = aufgabenZaehlen();
	const einzeln = await planAblegenMit({ faelligBis: '2026-09-30', zeilen: 'Etiketten erneuern' });
	pruefen(
		'genau eine Zeile leitet auf /?abgelegt=1 — auf / steht dann `Abgelegt.`',
		einzeln.art === 'weiter' && einzeln.status === 303 && einzeln.ort === '/?abgelegt=1',
		einzeln.art === 'weiter' ? `${einzeln.status} auf ${einzeln.ort}` : `Ausgang ${einzeln.art}`
	);
	pruefenGleich('und legt genau eine Zeile an', aufgabenZaehlen(), vorEinzeln + 1);

	/*
	 * Zwei Mal derselbe Satz sind zwei Aufgaben: es gibt zwei Tunnel, und die
	 * planende Person meint womöglich beide. Eine Entdopplung müsste entscheiden,
	 * welche zwei Zeilen „dieselbe" sind — dieselbe Abwägung wie beim Doppeltipp
	 * auf /aufgabe, und dieselbe Antwort.
	 */
	const vorDoppelt = aufgabenZaehlen();
	const doppelt = await planAblegenMit({
		faelligBis: '2026-09-30',
		zeilen: 'Tunnel lüften\nTunnel lüften',
	});
	pruefen(
		'zwei wortgleiche Zeilen ergeben zwei Aufgaben — es wird nicht entdoppelt',
		doppelt.art === 'weiter' && doppelt.ort === '/?abgelegt=2',
		doppelt.art === 'weiter' ? `auf ${doppelt.ort}` : `Ausgang ${doppelt.art}`
	);
	pruefenGleich('und beide stehen in der Tabelle', aufgabenZaehlen(), vorDoppelt + 2);
	pruefenGleich(
		'beide tragen denselben Text',
		datenbank().select().from(tasks).where(eq(tasks.text, 'Tunnel lüften')).all().length,
		2
	);

	/*
	 * /aufgabe bleibt unangetastet: dieselbe action, dasselbe bare `?abgelegt`,
	 * und **kein** Datumsfeld. Ohne diese Zeile liesse sich das gemeinsame Modul
	 * so umbauen, dass die eine Route mitwandert und niemand es merkt.
	 */
	const aufgabeNachStory = await ablegenMit({ text: 'Giesskannen einwintern' });
	pruefen(
		'/aufgabe leitet weiterhin auf das bare /?abgelegt',
		aufgabeNachStory.art === 'weiter' && aufgabeNachStory.ort === '/?abgelegt',
		aufgabeNachStory.art === 'weiter'
			? `auf ${aufgabeNachStory.ort}`
			: `Ausgang ${aufgabeNachStory.art}`
	);
	pruefen(
		'und die so erfasste Aufgabe hat **keine** Frist',
		datenbank().select().from(tasks).where(eq(tasks.text, 'Giesskannen einwintern')).get()
			?.dueAt === null,
		JSON.stringify(
			datenbank().select().from(tasks).where(eq(tasks.text, 'Giesskannen einwintern')).get()
		)
	);

	// -----------------------------------------------------------------------
	// /monatsplan: die Textprüfungen
	// -----------------------------------------------------------------------
	/*
	 * Aus demselben Grund wie auf /aufgabe und /: die zwei Schritte, der Zähler,
	 * der Fokusgriff und die Doppelsperre leben im Browser, und die Svelte-Schicht
	 * deckt in diesem Projekt kein ausgeführtes Werkzeug. Jede dieser Zusagen
	 * hängt an genau einer Textstelle. Der Preis ist benannt: eine Textprüfung
	 * belegt, dass die Stelle **dasteht**, nicht, dass sie **wirkt**.
	 */
	const planCode = kommentarfrei(
		readFileSync(join(wurzel, 'src', 'routes', 'monatsplan', '+page.svelte'), 'utf8')
	);
	const planServer = kommentarfrei(
		readFileSync(join(wurzel, 'src', 'routes', 'monatsplan', '+page.server.ts'), 'utf8')
	);

	/*
	 * Die zwei Schritte liegen im selben {#if}. Geschnitten wird am {:else},
	 * damit „genau ein primärer Knopf" **je Schritt** prüfbar ist: über die ganze
	 * Datei gezählt sind es zwei, und eine reine Zählung liesse zwei Knöpfe in
	 * einem Schritt durchgehen.
	 */
	const schrittGrenze = planCode.indexOf('{:else}');
	const schrittEins = schrittGrenze < 0 ? '' : planCode.slice(0, schrittGrenze);
	const schrittZwei = schrittGrenze < 0 ? '' : planCode.slice(schrittGrenze);
	pruefen(
		'je Schritt genau ein button-primary — Weiter im ersten, das Verb mit der Zahl im zweiten',
		schrittGrenze > 0 &&
			(schrittEins.match(/button-primary/g) ?? []).length === 1 &&
			(schrittZwei.match(/button-primary/g) ?? []).length === 1 &&
			/>Weiter</.test(schrittEins) &&
			/\{ablegenText\}/.test(schrittZwei),
		schrittGrenze < 0
			? 'kein {:else} gefunden — die zwei Schritte liegen nicht mehr in einem {#if}'
			: `Schritt 1: ${(schrittEins.match(/button-primary/g) ?? []).length}, Schritt 2: ${
					(schrittZwei.match(/button-primary/g) ?? []).length
				}`
	);

	const planVerdrahtung = [
		[
			'literales action="?/ablegen" am Formular',
			/<form\b[^>]*action="\?\/ablegen"/.test(schrittZwei),
		],
		['use:enhance={versand} am Formular', /<form\b[^>]*use:enhance=\{versand\}/.test(schrittZwei)],
		[
			'verstecktes Feld name="faelligBis"',
			/<input\b[^>]*type="hidden"[^>]*\bname="faelligBis"[^>]*\bvalue=\{faelligBis\}/.test(
				schrittZwei
			),
		],
		[
			'verstecktes Feld name="zeilen"',
			/<input\b[^>]*type="hidden"[^>]*\bname="zeilen"[^>]*\bvalue=\{zeilenFeldwert\}/.test(
				schrittZwei
			),
		],
	] as const;
	pruefen(
		'das Formular auf /monatsplan ist vollständig verdrahtet',
		fehlendeTeile(planVerdrahtung).length === 0,
		`fehlt: ${fehlendeTeile(planVerdrahtung).join(', ')}`
	);

	const planZusagen = [
		['kein placeholder', !/\bplaceholder\b/.test(planCode)],
		[
			'sichtbare Beschriftung `Fällig bis`',
			/<label\b[^>]*\bfor="faellig-bis"[^>]*>\s*Fällig bis\s*<\/label>/.test(planCode),
		],
		[
			'sichtbare Beschriftung `Eine Aufgabe pro Zeile`',
			/<label\b[^>]*\bfor="plan-zeilen"[^>]*>\s*Eine Aufgabe pro Zeile\s*<\/label>/.test(planCode),
		],
		['genau ein Textfeld für den ganzen Plan', (planCode.match(/<textarea\b/g) ?? []).length === 1],
		['kein Eingabefeld je Zeile im Prüfschritt', !/<textarea\b/.test(schrittZwei)],
		[
			'im Prüfschritt stehen nur die zwei versteckten Felder',
			(schrittZwei.match(/<input\b/g) ?? []).length === 2,
		],
		['kein Zurück-Link und kein Anker', !/<a\b/.test(planCode)],
		['kein dynamisches action={…}', !/action=\{/.test(planCode)],
		['kein Rot', !/danger/.test(planCode)],
	] as const;
	pruefen(
		'/monatsplan hält die Never-Zusagen: ein Textfeld, kein Editor je Zeile, kein Rot',
		fehlendeTeile(planZusagen).length === 0,
		`verletzt: ${fehlendeTeile(planZusagen).join(', ')}`
	);

	/*
	 * Das `×` ist ein echtes <button type="button"> und kein <span> mit
	 * Klick-Handler: nur ein Knopf ist mit der Tastatur erreichbar und meldet sich
	 * einem Screenreader als Knopf. Sein zugänglicher Name entsteht über
	 * aria-labelledby aus dem sichtbaren Zeilentext **und** einem verborgenen
	 * Verb — dasselbe Muster wie das Kästchen auf `/`.
	 */
	const kreuzTeile = [
		[
			'<button type="button"> und kein <span>',
			/<button\b[^>]*class="entfernen"[^>]*type="button"/.test(schrittZwei),
		],
		[
			'Name aus Zeilentext plus verborgenem Verb',
			/aria-labelledby="plan-zeile-\{zeile\.id\} plan-verb-\{zeile\.id\}"/.test(schrittZwei),
		],
		[
			'das verborgene Verb heisst `, entfernen`',
			/<span class="nur-vorgelesen" id="plan-verb-\{zeile\.id\}">, entfernen<\/span>/.test(
				schrittZwei
			),
		],
		[
			'eine eigene Kennung am Knopf — daran hängt der Fokusgriff beim Entfernen',
			/<button[^>]*\bid="plan-entfernen-\{zeile\.id\}"/.test(schrittZwei),
		],
		['kein onclick an einem <span>', !/<span\b[^>]*onclick/.test(planCode)],
	] as const;
	pruefen(
		'das × ist ein echter Knopf mit zugänglichem Namen',
		fehlendeTeile(kreuzTeile).length === 0,
		`fehlt: ${fehlendeTeile(kreuzTeile).join(', ')}`
	);

	/*
	 * Der Zähler ist ausdrücklich **keine** Live-Region: er ändert sich bei jedem
	 * Tastendruck, und ein Screenreader spräche dann bei jedem Buchstaben. Der
	 * Fehlersatz dagegen **ist** eine, und er steht immer im Markup.
	 */
	/*
	 * Geschnitten wird über die **Kennung** und nicht über die Klasse: seit dem
	 * 2026-08-29 trägt der Zähler die geteilte Nebentext-Klasse aus
	 * bedienelemente.css, und seine eigene Klasse ist fort. Die Kennung ist
	 * ohnehin der bessere Anker — sie ist die Identität, an der das
	 * aria-describedby des Feldes hängt, und nicht die Gestaltung.
	 */
	const zaehlerTag = /<p\b[^>]*\bid="plan-zaehler"[^>]*>/.exec(planCode)?.[0] ?? '';
	const zaehlerTeile = [
		['ein <p> mit der Kennung plan-zaehler', zaehlerTag !== ''],
		['und der geteilten Nebentext-Klasse', /class="hinweis hinweis--am-feld"/.test(zaehlerTag)],
		['keine Live-Region', zaehlerTag !== '' && !/aria-live=/.test(zaehlerTag)],
		['keine status-Rolle', !/role="status"/.test(zaehlerTag)],
		[
			'dieselbe Zerlegung wie der Server',
			/zeilenErkennen\(planText\)/.test(planCode) && /zeilenErkennen/.test(planServer),
		],
		[
			'er sagt die Höchstzahl, statt nur den Knopf zu sperren',
			/höchstens \$\{PLAN_HOECHSTZAHL\} Aufgaben auf einmal\./.test(planCode),
		],
	] as const;
	pruefen(
		'der Zähler ist keine Live-Region, liest dieselbe Funktion wie der Server und nennt die Grenze',
		fehlendeTeile(zaehlerTeile).length === 0,
		`fehlt: ${fehlendeTeile(zaehlerTeile).join(', ')} — Tag: ${zaehlerTag}`
	);

	/*
	 * **Beide Felder sind beschrieben und markiert.**
	 *
	 * Der Zähler ist die eine Zahl, die ein Akzeptanzkriterium wörtlich nennt;
	 * ohne das aria-describedby am Textfeld begegnete ihr, wer mit einem
	 * Screenreader durch das Formular geht, nirgends. Und ohne die
	 * aria-invalid-Verdrahtung markierte eine Abweisung mit `feld: 'zeilen'`
	 * **nichts** — der Rückruf springt bei jeder Abweisung nach Schritt 1 zurück,
	 * dort ist das Feld sichtbar, und die Kante ist der Hinweis, wo.
	 *
	 * Am Datumsfeld dasselbe, plus sein eigener Satz: das `required` dort ist
	 * wirkungslos, weil Schritt 1 kein `<form>` ist (die Behauptung darüber sagt
	 * das ausdrücklich), und ohne den Satz käme ein geleertes Feld bis in den
	 * Prüfschritt.
	 */
	const feldTeile = [
		[
			'das Textfeld beschreibt sich über den Zähler',
			/<textarea[\s\S]*?aria-describedby=\{zeilenBeschreibung\}/.test(planCode) &&
				/const zeilenBeschreibung = \$derived\(\s*fehlerAnZeilen \? 'plan-zaehler plan-fehler' : 'plan-zaehler'\s*\);/.test(
					planCode
				),
		],
		[
			'und markiert sich bei einer Abweisung an den Zeilen',
			/<textarea[\s\S]*?aria-invalid=\{fehlerAnZeilen \? 'true' : undefined\}/.test(planCode),
		],
		[
			'das Datumsfeld trägt seinen eigenen Satz',
			/<p class="hinweis hinweis--am-feld live" id="plan-datum-hinweis">\{datumHinweis\}<\/p>/.test(
				planCode
			) &&
				/aria-describedby=\{datumBeschreibung === '' \? undefined : datumBeschreibung\}/.test(
					planCode
				),
		],
		[
			'und markiert sich, solange das Datum nicht taugt oder ausser Reichweite liegt',
			/aria-invalid=\{fehlerAmDatum \|\| faelligAm === null \|\| !datumImFenster\s*\?\s*'true'\s*:\s*undefined\}/.test(
				planCode
			),
		],
	] as const;
	pruefen(
		'beide Felder auf /monatsplan sind beschrieben und markieren sich bei einer Abweisung',
		fehlendeTeile(feldTeile).length === 0,
		`fehlt: ${fehlendeTeile(feldTeile).join(', ')}`
	);

	/*
	 * Und die Zahl selbst, **ausgeführt**: 27 Zeilen, davon drei leere, ergeben
	 * 24. Das ist die eine Zahl, die ein Akzeptanzkriterium wörtlich nennt, und
	 * die Behauptung darüber hing bis hierher an der Textprüfung oben — die sagt
	 * nur, dass beide Seiten dieselbe Funktion rufen, nicht was sie zählt.
	 *
	 * Die drei leeren Zeilen sind absichtlich verschieden leer: eine ganz leere,
	 * eine aus Leerraum und eine aus einem Nullbreiten-Zeichen. Mit nur einer
	 * ganz leeren bliebe die Zeile grün, wenn die Faltung aus zeilenErkennen
	 * fiele.
	 */
	const siebenundzwanzig = [
		...Array.from({ length: 12 }, (_, nummer) => `Beet ${nummer + 1} jäten`),
		'',
		...Array.from({ length: 12 }, (_, nummer) => `Tunnel ${nummer + 1} lüften`),
		'   \t ',
		'​​',
	];
	const erkannteZeilen = zeilenErkennen(siebenundzwanzig.join('\n'));
	pruefenGleich(
		'27 Zeilen, davon drei leere, ergeben 24 erkannte Aufgaben',
		String(erkannteZeilen.length),
		'24'
	);
	pruefen(
		'und die Faltung greift auch hier — kein doppelter Leerraum überlebt',
		erkannteZeilen.every((zeile) => zeile === zeile.trim() && !/\s\s/.test(zeile)),
		erkannteZeilen.find((zeile) => zeile !== zeile.trim() || /\s\s/.test(zeile)) ?? '(keine)'
	);

	const planFehlersatzTag = /<p\b[^>]*\bid="plan-fehler"[^>]*>/.exec(planCode)?.[0] ?? '';
	pruefen(
		'der Fehlersatz auf /monatsplan ist eine immer vorhandene Live-Region',
		/class="fehler live"/.test(planFehlersatzTag) &&
			/aria-live=/.test(planFehlersatzTag) &&
			!/\{#if fehler/.test(planCode),
		planFehlersatzTag === '' ? 'kein <p id="plan-fehler"> gefunden' : planFehlersatzTag
	);

	/*
	 * Der Fokusgriff auf die Überschrift. Das `tabindex="-1"` sieht an einem <h1>
	 * wie ein Versehen aus: ohne es ist focus() ein stiller Leerlauf, und der
	 * Schrittwechsel bliebe für einen Screenreader stumm. Es gehört darum mit
	 * bind:this und dem Aufruf in **eine** Behauptung.
	 */
	const planTitelTag = /<h1\b[^>]*class="seitentitel"[^>]*>/.exec(planCode)?.[0] ?? '';
	pruefen(
		'die Überschrift trägt tabindex="-1" und bind:this, und der Schrittwechsel holt den Fokus',
		/tabindex="-1"/.test(planTitelTag) &&
			/bind:this=\{titelKasten\}/.test(planTitelTag) &&
			/titelKasten\?\.focus\(\)/.test(planCode) &&
			/'Prüfen'/.test(planCode),
		planTitelTag === '' ? 'kein <h1 class="seitentitel"> gefunden' : planTitelTag
	);

	const planSperre = [
		['let imFlug = $state(false)', /\blet imFlug = \$state\(false\);/.test(planCode)],
		['cancel() im Rückruf', /\bcancel\(\);/.test(planCode)],
		[
			'disabled am primären Knopf',
			/<button[^>]*class="button-primary"[^>]*disabled=\{imFlug/.test(schrittZwei),
		],
		/*
			Die Zusage ist nicht „try steht vor update", sondern „update läuft im
			try, und das finally gibt die Sperre zurück". Die erste Fassung prüfte
			die Nachbarschaft der zwei Zeilen und wurde rot, als das Abfangen eines
			Wurfs dazwischentrat — ohne dass die Zusage gebrochen war.
		*/
		[
			'try/finally um update()',
			/try \{[\s\S]*?await update\([\s\S]*?\} finally \{\s*imFlug = false;/.test(planCode),
		],
	] as const;
	pruefen(
		'/monatsplan trägt die Doppelsperre vollständig — die drei zusammen sind sie, einzeln nicht',
		fehlendeTeile(planSperre).length === 0,
		`fehlt: ${fehlendeTeile(planSperre).join(', ')}`
	);

	/*
	 * `Weiter` ist ein type="button" ohne Formular: ohne JavaScript tut er nichts,
	 * und es entsteht **nichts** — die richtige Ausfallrichtung, benannt
	 * akzeptiert. Ein type="submit" hier wäre eine stille Teil-Anlage.
	 *
	 * Gesperrt aus **drei** Gründen, und alle drei stehen in einer Behauptung:
	 * keine Zeile, mehr Zeilen als PLAN_HOECHSTZAHL, kein brauchbares Datum.
	 * Fiele einer davon, käme die Person bis in den Prüfschritt und erst der POST
	 * wiese ab — bei den Zeilen mit einer Liste von 500 Einträgen vor sich, beim
	 * Datum mit einem Satz, der mitten in einer Präposition endet.
	 */
	const weiterTeile = [
		[
			'type="button" ohne Formular',
			/<button class="button-primary" type="button" disabled=\{weiterGesperrt\}/.test(
				schrittEins
			) && !/<form\b/.test(schrittEins),
		],
		[
			'gesperrt ohne Zeile, über der Höchstzahl, ohne Datum und ausser Reichweite',
			/const weiterGesperrt = \$derived\(\s*erkannt\.length === 0 \|\| zuVieleZeilen \|\| faelligAm === null \|\| !datumImFenster\s*\);/.test(
				planCode
			),
		],
		[
			'die Höchstzahl kommt aus dem geteilten Modul und nicht als Zahl',
			/import \{[^}]*PLAN_HOECHSTZAHL[^}]*\} from '\$lib\/aufgabentext';/.test(planCode) &&
				/erkannt\.length > PLAN_HOECHSTZAHL/.test(planCode),
		],
	] as const;
	pruefen(
		'`Weiter` steht ausserhalb jedes Formulars und sperrt aus allen drei Gründen',
		fehlendeTeile(weiterTeile).length === 0,
		`fehlt: ${fehlendeTeile(weiterTeile).join(', ')}`
	);

	/*
	 * Der primäre Knopf des Prüfschritts sperrt bei **null** verbliebenen Zeilen.
	 *
	 * Die Doppelsperre-Behauptung oben liest nur `disabled={imFlug` und bliebe
	 * grün, wenn der zweite Teil der Bedingung fiele. Dann trüge der Knopf
	 * `0 Aufgaben ablegen` und schickte einen Stapel ohne Zeilen — die action
	 * wiese ihn ab, aber die Person liefe erst in einen Fehlersatz, wo der Knopf
	 * gar nichts hätte anbieten dürfen.
	 */
	pruefen(
		'der primäre Knopf des Prüfschritts sperrt, wenn alle Zeilen entfernt sind',
		/<button[^>]*class="button-primary"[^>]*disabled=\{imFlug \|\| zeilenListe\.length === 0\}/.test(
			schrittZwei
		),
		schrittZwei.slice(Math.max(0, schrittZwei.indexOf('button-primary') - 40), 200)
	);

	/*
	 * `Zurück zum Text` und die Zusage, die daran hängt: das Textfeld bleibt
	 * unverändert, und die entfernten Zeilen sind wieder da.
	 *
	 * Getragen wird sie von zwei Stellen zugleich, darum stehen sie in **einer**
	 * Behauptung: `zurueck` wechselt nur den Schritt und rührt weder `planText`
	 * noch `zeilenListe` an, und `weiter` baut die Prüfliste bei jedem Hingang
	 * **neu** aus dem Textfeld. Fiele eine der beiden, käme die Person mit einer
	 * gestutzten Liste zurück, ohne dass ihr Text sich geändert hätte — und
	 * hätte keinen Weg mehr, die entfernte Zeile wiederzubekommen.
	 *
	 * Ein `type="button"` und `button-quiet`: der Knopf verlässt die Seite nicht
	 * und ist nicht der primäre dieses Schritts.
	 */
	const zurueckTeile = [
		[
			'der Knopf mit onclick={zurueck}',
			/<button class="button-quiet" type="button" disabled=\{imFlug\} onclick=\{zurueck\}/.test(
				schrittZwei
			) && />Zurück zum Text</.test(schrittZwei),
		],
		[
			'zurueck quittiert den alten Ausgang und wechselt sonst nur den Schritt',
			/function zurueck\(\): void \{\s*quittieren\(\);\s*void schrittWechseln\(1\);\s*\}/.test(
				planCode
			),
		],
		[
			'weiter baut die Prüfliste neu aus dem Textfeld',
			/zeilenListe = erkannt\.map\(/.test(planCode),
		],
	] as const;
	pruefen(
		'`Zurück zum Text` lässt den Text stehen und bringt die entfernten Zeilen zurück',
		fehlendeTeile(zurueckTeile).length === 0,
		`fehlt: ${fehlendeTeile(zurueckTeile).join(', ')}`
	);

	/*
	 * **Der Fehlersatz wird quittiert.**
	 *
	 * `form` ist eine Eigenschaft und lässt sich nicht zurücksetzen; ohne das Flag
	 * wäre der Satz unlöschbar und stünde als `role="alert"` über einem Inhalt,
	 * den die Person längst korrigiert hat: abweisen lassen, zurückgehen, Zeile
	 * kürzen, `Weiter` — und der alte Satz steht immer noch da.
	 *
	 * Die vier Teile tragen die Zusage zusammen: das Flag, die Ableitung durch
	 * das Flag hindurch, die zwei Felder, die bei jeder Eingabe quittieren, und
	 * das Zurücksetzen vor dem nächsten Versand. Fiele das letzte, bliebe ein
	 * wortgleicher zweiter Fehlschlag stumm.
	 */
	const quittungTeile = [
		['let quittiert = $state(false)', /\blet quittiert = \$state\(false\);/.test(planCode)],
		[
			'der Satz hängt am Flag',
			/const fehlschlag = \$derived\(\s*!quittiert && form !== null && form\.art === 'fehler' \? form : null\s*\);/.test(
				planCode
			),
		],
		[
			'beide Felder quittieren bei einer Eingabe',
			(planCode.match(/oninput=\{quittieren\}/g) ?? []).length === 2,
		],
		[
			'weiter quittiert vor dem Wechsel',
			/function weiter\(\): void \{\s*quittieren\(\);/.test(planCode),
		],
		[
			'und vor dem Versand geht das Flag zurück',
			/imFlug = true;\s*quittiert = false;/.test(planCode),
		],
	] as const;
	pruefen(
		'der Fehlersatz auf /monatsplan wird quittiert und steht nicht über korrigiertem Inhalt',
		fehlendeTeile(quittungTeile).length === 0,
		`fehlt: ${fehlendeTeile(quittungTeile).join(', ')}`
	);

	/*
	 * **Das Entfernen der letzten Zeile lässt den Fokus nicht fallen**, und der
	 * Prüfschritt hat einen leeren Zustand.
	 *
	 * Das `×` zerstört sich beim Drücken selbst; ohne den Griff fiele der Fokus
	 * auf den Seitenrumpf, und wer vier Zeilen hintereinander entfernen will,
	 * hangelt sich jedes Mal neu durch die Seite. Derselbe Stolperer, den
	 * schrittWechseln für den Schrittwechsel schon abfängt.
	 *
	 * Und bei null verbliebenen Zeilen sagt ein Satz, wo der Weg hinaus ist —
	 * sonst stünde dort ein gesperrter Knopf über einer leeren Liste.
	 */
	const entfernenTeile = [
		[
			'der Nachfolger an derselben Stelle bekommt den Fokus',
			/const nachfolger = zeilenListe\[stelle\] \?\? zeilenListe\[stelle - 1\];/.test(planCode) &&
				/document\.getElementById\(`plan-entfernen-\$\{nachfolger\.id\}`\)\?\.focus\(\)/.test(
					planCode
				),
		],
		[
			'und die Überschrift, wenn keine Zeile mehr übrig ist',
			/if \(nachfolger === undefined\) \{\s*titelKasten\?\.focus\(\);/.test(planCode),
		],
		[
			'der leere Zustand nennt den Weg hinaus',
			/\{#if zeilenListe\.length === 0\}\s*<p class="leer">[^<]*Zurück zum Text[^<]*<\/p>/.test(
				schrittZwei
			),
		],
		[
			'und der Zwischentext endet nie in einer Präposition',
			/if \(zeilenListe\.length === 0\) return 'Keine Aufgabe mehr übrig\.';/.test(planCode) &&
				/faelligLang === ''\s*\?\s*`\$\{anzahl\}, noch ohne Frist`/.test(planCode),
		],
	] as const;
	pruefen(
		'das Entfernen lässt den Fokus nicht fallen, und der leere Prüfschritt sagt, wie es weitergeht',
		fehlendeTeile(entfernenTeile).length === 0,
		`fehlt: ${fehlendeTeile(entfernenTeile).join(', ')}`
	);

	/*
	 * **Die Seite sagt, dass sie JavaScript braucht.**
	 *
	 * Die sichere Hälfte der Zusage ist gebaut — `Weiter` ist ein `type="button"`
	 * ohne Formular, es entsteht **nichts** —, aber /mehr bietet den Eintrag seit
	 * dieser Story allen an. Ohne diesen Satz tippte jemand vierzig Zeilen und
	 * drückte einen Knopf, der nichts tut. Das `<noscript>` ist das einzige im
	 * ganzen Baum; die Behauptung nagelt es an dieser Seite fest.
	 */
	const noscriptTeile = [
		['ein <noscript> auf dieser Seite', /<noscript>/.test(planCode)],
		['es sagt, dass JavaScript fehlt', /Diese Seite braucht JavaScript\./.test(planCode)],
		['und nennt den Weg, der ohne geht', /\+ Aufgabe/.test(planCode)],
	] as const;
	pruefen(
		'/monatsplan sagt ohne JavaScript, was gilt und was stattdessen geht',
		fehlendeTeile(noscriptTeile).length === 0,
		`fehlt: ${fehlendeTeile(noscriptTeile).join(', ')}`
	);

	// -----------------------------------------------------------------------
	// /monatsplan: keine Identität, keine Zuständigkeit
	// -----------------------------------------------------------------------
	const planIdentitaet = /\b(locals|mitglied|zustaendig|zuständig)/i;
	const planIdentitaetFund = [
		planIdentitaet.exec(planCode)?.[0],
		planIdentitaet.exec(planServer)?.[0],
	].filter((treffer) => treffer !== undefined);
	pruefen(
		'auf /monatsplan kommt keine Identität vor — ein Monatsplan ist namenlos',
		planIdentitaetFund.length === 0,
		`gefunden: ${planIdentitaetFund.join(', ')}`
	);

	// -----------------------------------------------------------------------
	// /mehr: der Eintrag gilt allen, und der leere Zustand ist fort
	// -----------------------------------------------------------------------
	const mehrCode = kommentarfrei(
		readFileSync(join(wurzel, 'src', 'routes', 'mehr', '+page.svelte'), 'utf8')
	);
	const verwaltungsVon = mehrCode.indexOf('{#if data.istAdmin}');
	/*
	 * **Gelesen wird das Ziel und nicht der Zeileninhalt** — nachgezogen am
	 * 2026-09-17, als die fünf Einträge ein Zeichen bekamen.
	 *
	 * Die Zeile stand auf `>Monatsplan ablegen</a>` und wurde rot, weil zwischen
	 * `>` und dem Wort jetzt ein `{@render …}` steht. Ihre Zusage hat das nie
	 * berührt: sie sagt, **wo** der Eintrag steht — vor der Adminschranke, also
	 * für alle —, und nicht, was in ihm gemalt wird. Das Muster hing damit an
	 * einer Eigenschaft, über die es gar nichts behaupten wollte.
	 *
	 * Das `\s*` vor dem `>` kam eine Stunde später dazu, aus demselben Grund
	 * eine Stufe tiefer: mit dem Winkel wurde die Zeile lang genug, dass Prettier
	 * das schliessende `>` auf die nächste Zeile setzt. Wie der Übersetzer den
	 * Quelltext umbricht, ist keine Zusage dieser Seite.
	 */
	pruefen(
		'`Monatsplan ablegen` steht auf /mehr vor dem {#if data.istAdmin} und gilt damit allen',
		verwaltungsVon > 0 &&
			/<a class="eintrag" href=\{resolve\('\/monatsplan'\)\}\s*>/.test(
				mehrCode.slice(0, verwaltungsVon)
			) &&
			/<a class="eintrag" href=\{resolve\('\/verwaltung'\)\}\s*>/.test(
				mehrCode.slice(verwaltungsVon)
			),
		verwaltungsVon < 0 ? 'kein {#if data.istAdmin} gefunden' : mehrCode.slice(0, verwaltungsVon)
	);
	/*
	 * Festgenagelt wird der **leere Zustand**, nicht die Syntax. Eine frühere
	 * Fassung verbot zusätzlich jeden `{:else}`-Zweig auf /mehr — auch einen, der
	 * mit dem leeren Zustand nichts zu tun hätte. Eine Behauptung, die mehr
	 * verbietet, als sie zusagt, wird beim nächsten roten Lauf abgeschwächt statt
	 * gelesen.
	 */
	pruefen(
		'und `Nichts zu verwalten.` ist fort — die Liste ist nie mehr leer',
		!/Nichts zu verwalten/.test(mehrCode) && !/class="leer"/.test(mehrCode),
		mehrCode.slice(verwaltungsVon < 0 ? 0 : verwaltungsVon, 400)
	);

	// =======================================================================
	// / — Story 2.2: überfällige Aufgaben erkennen.
	//
	// Jede Zeile der I/O-Matrix ausgeführt. Der Block sät Aufgaben mit
	// Zeitstempeln von bis zu 60 Tagen; die stehen nach created_at **vor** allen
	// bisher gesäten. Bis zur Triage vom 2026-08-28 hing daran seine Position:
	// weiter oben eingefügt machte er die Sortierbehauptungen der Stories 1.4
	// und 1.5 rot, ohne dass an der Sortierung etwas falsch wäre. Seither
	// fragen jene Ketten über `dreiGesaete`/`fuenfGesaete` nur noch nach ihren
	// eigenen Zeilen — dieselbe Vorkehrung, die dieser Block mit `gesaeteIds`
	// schon traf. **Der Block darf jetzt überall stehen, und der nächste, der
	// alte Zeitstempel sät, ebenfalls.**
	//
	// Gemessen wird zweimal, und die zwei Messungen haben verschiedene Aufgaben:
	//
	//   - **gegen offeneAufgabenAuflisten mit fester Uhr**: dort ist jede Zeile
	//     der Matrix auf die Sekunde genau prüfbar, insbesondere die Schwelle
	//     selbst. Es ist derselbe Codeweg, den die load nimmt — sie gibt nichts
	//     hinein als diese eine Zahl.
	//   - **gegen die load von /**: dort läuft die echte Uhr. Ihre Sekunde lässt
	//     sich nicht festhalten, und tickt sie zwischen dem Säen und dem Laden
	//     über die Grenze, wäre eine Behauptung „genau an der Schwelle → null"
	//     gelegentlich rot, ohne dass etwas kaputt ist. Alle Zeilen hier liegen
	//     darum fern jeder Wochengrenze; die eine, die es nicht kann, trägt eine
	//     ausdrücklich benannte Toleranz.
	//
	// Zwei Zeilen der Matrix — „in dieser Sitzung abgehakt" und „in derselben
	// Sitzung wieder geöffnet" — sind Verhalten im Browser und von keinem
	// ausgeführten Werkzeug dieses Projekts gedeckt (deferred-work.md). Sie
	// hängen an genau einer Textstelle und stehen darum als **Textprüfung** am
	// Ende dieses Blocks, ausdrücklich als solche benannt.
	// =======================================================================
	/*
	 * Der Tag wird aus der **importierten** Woche abgeleitet und nicht als
	 * `24 * 60 * 60` daneben geschrieben. Der Grund ist derselbe, den der
	 * Importkommentar oben für die Schwelle nennt: eine Grösse, die in zeit.ts
	 * schon steht, ein zweites Mal hier zu deklarieren, ist eine zweite Wahrheit.
	 * Die Matrixzeilen sind darum in Wochen und in daraus gerechneten Tagen gesät.
	 */
	const TAG_SEKUNDEN = WOCHE_SEKUNDEN / 7;

	/*
	 * wochenOffenSeit an **festen** Zeitpunkten — der einzige Ort, an dem die
	 * strikte Grenze auf die Sekunde prüfbar ist.
	 *
	 * Die Erwartungswerte stehen als Literale da und kommen nicht aus der
	 * geprüften Funktion. Die 3 in der zweiten Zeile ist zugleich die Begründung
	 * dafür, dass `seit N Wochen überfällig` keine Beugungsregel braucht: sie ist der
	 * **kleinste** mögliche Rückgabewert, ein Singular kann nicht auftreten.
	 * Gemessen, nicht vermutet: ersetzt man das `<=` in wochenOffenSeit durch ein
	 * `<`, wird die erste Zeile rot — genau an der Schwelle ist eine Aufgabe noch
	 * nicht überfällig.
	 */
	const PROBE_JETZT = Math.floor(Date.UTC(2026, 7, 28, 12) / 1000);
	for (const [wie, bezug, soll] of [
		['genau an der Schwelle mit null', PROBE_JETZT - UEBERFAELLIG_SEKUNDEN, null],
		['eine Sekunde darüber mit 3', PROBE_JETZT - UEBERFAELLIG_SEKUNDEN - 1, 3],
		['bei negativer Differenz mit null', PROBE_JETZT + 5 * TAG_SEKUNDEN, null],
	] as const) {
		pruefenGleich(`wochenOffenSeit antwortet ${wie}`, wochenOffenSeit(bezug, PROBE_JETZT), soll);
	}

	/*
	 * Die Saat: sieben offene Aufgaben, eine erledigte.
	 *
	 * Der Bezug ist einmal created_at und einmal due_at, und zwei Zeilen fahren
	 * beide gegeneinander aus: `planVorFrist` liegt 29 Tage, ist aber erst in
	 * fünf Tagen fällig (die Monatsplan-Ausnahme), und `planNachFrist` liegt 60
	 * Tage bei einer Fälligkeit vor 25 — dort muss 3 herauskommen und nicht 8,
	 * sonst gewinnt created_at über due_at.
	 *
	 * `BEZUG_1990` ist **unabhängig** gerechnet und kommt nicht aus
	 * tagesendeInUnixSekunden: der 1. Januar 1990 liegt in der Winterzeit
	 * (UTC+1), sein Tagesende 23:59:59 Ortszeit ist also 22:59:59 UTC. Über die
	 * Funktion gerechnet läse diese Behauptung nur ihre eigene Vorbereitung.
	 */
	const jetztFest = Math.floor(Date.now() / 1000);
	const BEZUG_1990 = Math.floor(Date.UTC(1990, 0, 1, 22, 59, 59) / 1000);
	const wochen1990 = Math.floor((jetztFest - BEZUG_1990) / WOCHE_SEKUNDEN);

	const anSchwelle = aufgabeSaen('Beet 4 hacken', jetztFest - UEBERFAELLIG_SEKUNDEN);
	const knappDarueber = aufgabeSaen('Beet 5 hacken', jetztFest - UEBERFAELLIG_SEKUNDEN - 1);
	const vierteWoche = aufgabeSaen('Himbeeren aufbinden', jetztFest - 4 * WOCHE_SEKUNDEN);
	const ohneFrist = aufgabeSaen('Schnecken sammeln', jetztFest - 30 * TAG_SEKUNDEN);
	const planVorFrist = aufgabeSaen(
		'Zwiebeln stecken',
		jetztFest - 29 * TAG_SEKUNDEN,
		jetztFest + 5 * TAG_SEKUNDEN
	);
	const planNachFrist = aufgabeSaen(
		'Hecke schneiden',
		jetztFest - 60 * TAG_SEKUNDEN,
		jetztFest - 25 * TAG_SEKUNDEN
	);
	const vertipptesJahr = aufgabeSaen('Rasen mähen', jetztFest - 5 * TAG_SEKUNDEN, BEZUG_1990);
	const laengstErledigt = aufgabeSaen('Kürbis ernten, Beet 1', jetztFest - 40 * TAG_SEKUNDEN);
	/*
	 * Die erledigte Zeile bekommt ihre zwei Spalten direkt und nicht über
	 * aufgabeAbhaken: die action setzte den Zeitstempel auf **jetzt**, und die
	 * Zeile wäre dann eine gerade erledigte statt einer, die seit 40 Tagen läge.
	 * Gate-Regel 9 verbietet den direkten Zugriff nur unter src/routes/.
	 *
	 * **Beide** Spalten, und das ist keine Sorgfaltsübung: aufgabeAbhaken setzt in
	 * Produktion immer completed_by **und** completed_at, ein Zustand mit nur
	 * einem der beiden kommt in der Anwendung nicht vor. Mit leerem completed_by
	 * wäre die Behauptung „eine erledigte Aufgabe steht gar nicht in der Liste"
	 * auch gegen eine Abfrage grün, die versehentlich auf completed_by filtert —
	 * sie prüfte dann einen Zustand, den es nicht gibt.
	 */
	datenbank()
		.update(tasks)
		.set({ completedBy: nico.id, completedAt: jetztFest - 30 * TAG_SEKUNDEN })
		.where(eq(tasks.id, laengstErledigt))
		.run();

	const mitFesterUhr = new Map(
		offeneAufgabenAuflisten(jetztFest).map((zeile) => [zeile.id, zeile.wochenOffen])
	);
	for (const [wie, id, soll] of [
		['genau an der Schwelle keine Zahl trägt', anSchwelle, null],
		['eine Sekunde darüber bei 3 anfängt', knappDarueber, 3],
		['in der vollen vierten Woche 4 sagt', vierteWoche, 4],
		['ohne Frist ab created_at zählt', ohneFrist, 4],
		['mit Fälligkeit in der Zukunft keine Zahl trägt', planVorFrist, null],
		['nach der Fälligkeit ab due_at zählt und nicht ab created_at', planNachFrist, 3],
		['ein vertipptes Jahr ungekappt durchreicht', vertipptesJahr, wochen1990],
	] as const) {
		pruefenGleich(`offeneAufgabenAuflisten ${wie}`, mitFesterUhr.get(id), soll);
	}
	/*
	 * Der erste Konjunkt von AD-8, und die Behauptung prüft **auch ihre eigene
	 * Vorbereitung**: dass die Zeile wirklich in dem Zustand steht, den
	 * aufgabeAbhaken in Produktion herstellt. Ohne diesen ersten Punkt liesse sich
	 * die Saat still auf einen unmöglichen Zustand verkürzen (nur completed_at),
	 * und die Zeile behauptete etwas über eine Zeile, die es so nie gibt.
	 */
	const erledigteZeile = aufgabeLesen(laengstErledigt);
	const erledigtTeile = [
		[
			'die Saat trägt beide Erledigt-Spalten, wie aufgabeAbhaken sie setzt',
			erledigteZeile?.completedBy === nico.id &&
				erledigteZeile?.completedAt === jetztFest - 30 * TAG_SEKUNDEN,
		],
		['und die Zeile steht nicht in der Liste', !mitFesterUhr.has(laengstErledigt)],
	] as const;
	pruefen(
		'eine erledigte Aufgabe steht gar nicht in der Liste — der erste Konjunkt von AD-8',
		fehlendeTeile(erledigtTeile).length === 0,
		`verletzt: ${fehlendeTeile(erledigtTeile).join(', ')}`
	);
	/*
	 * Die Kappung, die es nicht gibt. Ohne diese Zeile wäre ein
	 * `Math.min(wochen, 52)` in wochenOffenSeit grün, solange die Tabelle oben nur
	 * gegen `wochen1990` vergleicht — die absurde Zahl **ist** das Diagnosesignal
	 * für ein vertipptes Jahresfeld, und eine Obergrenze liesse einen Stapel von
	 * 1990 aussehen wie einen, der 14 Monate liegt.
	 */
	pruefen(
		'und die Zahl aus dem vertippten Jahr liegt über 1800 Wochen',
		wochen1990 > 1800,
		`${wochen1990} Wochen`
	);

	/*
	 * **Ändern und Entfernen — und die zwei Vorbedingungen, die sie tragen.**
	 *
	 * Beide Funktionen schreiben mit einer where-Klausel, in der `completed_at IS
	 * NULL` und der bekannte Text stehen, also **im selben Statement** wie das
	 * Schreiben. Die Behauptungen hier messen genau das und nicht die Route: eine
	 * Prüfung als Select davor liesse jede dieser Zeilen grün und hätte trotzdem
	 * ein Fenster zwischen Lesen und Schreiben.
	 *
	 * Die dritte Zeile ist die wichtigste des Blocks. Hart gelöscht wird nur, was
	 * offen ist — eine abgehakte Zeile trägt completed_by und damit die Historie,
	 * die FR14 einer ausgetretenen Person zusagt. Ginge sie fort, wäre jene Zusage
	 * ein Satz ohne Deckung.
	 */
	const zumAendern = aufgabeAnlegen('Gurkenhaus lüften');
	const zumEntfernen = aufgabeAnlegen('Doppelt erfasst, Beet 9');
	const abgehakteZeile = aufgabeAnlegen('Schon erledigt, Beet 3');
	aufgabeAbhaken(abgehakteZeile.id, nico.id);

	const poolGeaendert = aufgabeAendern(
		zumAendern.id,
		'Gurkenhaus morgens lüften',
		'Gurkenhaus lüften'
	);
	const veraltet = aufgabeAendern(zumAendern.id, 'Noch einmal anders', 'Gurkenhaus lüften');
	const poolAendernTeile = [
		['der erste Versuch trifft die Zeile', poolGeaendert?.text === 'Gurkenhaus morgens lüften'],
		['der zweite mit demselben bekannten Text trifft keine — er ist veraltet', veraltet === null],
		[
			'und die Zeile trägt weiterhin, was der erste geschrieben hat',
			offeneAufgabenAuflisten(jetztFest).find((zeile) => zeile.id === zumAendern.id)?.text ===
				'Gurkenhaus morgens lüften',
		],
		[
			'eine abgehakte Zeile lässt sich nicht ändern — sie ist Historie',
			aufgabeAendern(abgehakteZeile.id, 'Umgeschrieben', 'Schon erledigt, Beet 3') === null,
		],
	] as const;
	pruefen(
		'Ändern trifft nur die offene Zeile mit dem bekannten Text',
		fehlendeTeile(poolAendernTeile).length === 0,
		`fehlt: ${fehlendeTeile(poolAendernTeile).join(', ')}`
	);

	const entferntFalsch = aufgabeEntfernen(zumEntfernen.id, 'Ein anderer Text');
	const poolEntfernt = aufgabeEntfernen(zumEntfernen.id, 'Doppelt erfasst, Beet 9');
	const poolEntfernenTeile = [
		['ein falscher bekannter Text trifft keine Zeile', entferntFalsch === null],
		['der richtige entfernt sie und gibt sie zurück', poolEntfernt?.id === zumEntfernen.id],
		[
			'und sie steht danach in keiner Liste mehr',
			!offeneAufgabenAuflisten(jetztFest).some((zeile) => zeile.id === zumEntfernen.id),
		],
		[
			'eine abgehakte Zeile geht nicht fort — FR14 sagt ihre Historie zu',
			aufgabeEntfernen(abgehakteZeile.id, 'Schon erledigt, Beet 3') === null,
		],
		[
			'ein zweites Entfernen derselben Zeile trifft nichts mehr',
			aufgabeEntfernen(zumEntfernen.id, 'Doppelt erfasst, Beet 9') === null,
		],
	] as const;
	pruefen(
		'Entfernen nimmt nur die offene Zeile mit dem bekannten Text — und endgültig',
		fehlendeTeile(poolEntfernenTeile).length === 0,
		`fehlt: ${fehlendeTeile(poolEntfernenTeile).join(', ')}`
	);

	/*
	 * **Die Sortierung reagiert nicht auf Überfälligkeit.** Die sieben Ids laufen
	 * in der Einfügereihenfolge aufsteigend, ihre created_at aber in einer ganz
	 * anderen — und die zwei Zeilen ohne Zahl (anSchwelle, planVorFrist) stehen
	 * mitten drin. „Überfällige zuerst" und „nach Id" sind damit beide rot.
	 * Geprüft wird nur die relative Reihenfolge der hier gesäten Zeilen; die
	 * älteren aus den Blöcken davor stehen dahinter und gehören nicht zur Zusage.
	 */
	const gesaeteIds = new Set([
		anSchwelle,
		knappDarueber,
		vierteWoche,
		ohneFrist,
		planVorFrist,
		planNachFrist,
		vertipptesJahr,
	]);
	pruefenGleich(
		'überfällige Zeilen stehen an ihrem nach created_at sortierten Platz, nicht oben',
		offeneAufgabenAuflisten(jetztFest)
			.map((zeile) => zeile.id)
			.filter((id) => gesaeteIds.has(id))
			.join(' | '),
		`${planNachFrist} | ${ohneFrist} | ${planVorFrist} | ${vierteWoche} | ${knappDarueber} | ${anSchwelle} | ${vertipptesJahr}`
	);

	// -----------------------------------------------------------------------
	// Dieselben Zeilen, gemessen an der echten Uhr der load
	// -----------------------------------------------------------------------
	const ueberfaelligLaden = await startseiteLadenAn('/');
	const nachUeberfaelligLoad = Math.floor(Date.now() / 1000);
	const ausLoad = new Map(
		((wertVon(ueberfaelligLaden).aufgaben ?? []) as { id: number; wochenOffen?: unknown }[]).map(
			(zeile) => [zeile.id, zeile.wochenOffen]
		)
	);
	pruefenGleich(
		'die load von / reicht wochenOffen heraus — dieselben Zahlen an der echten Uhr',
		[knappDarueber, vierteWoche, ohneFrist, planVorFrist, planNachFrist]
			.map((id) => `${id}:${JSON.stringify(ausLoad.get(id))}`)
			.join(' | '),
		[
			`${knappDarueber}:3`,
			`${vierteWoche}:4`,
			`${ohneFrist}:4`,
			`${planVorFrist}:null`,
			`${planNachFrist}:3`,
		].join(' | ')
	);
	/*
	 * Die eine Zeile mit einer **benannten** Toleranz, und sie ist so schmal wie
	 * möglich: steht die Uhr der load noch auf derselben Sekunde wie die Saat, ist
	 * `null` die einzige zugelassene Antwort. Erst wenn nachweislich eine Sekunde
	 * getickt ist, kommt die 3 dazu — dann ist sie richtig. Die exakte Grenze
	 * belegen die drei Aufrufe von wochenOffenSeit oben und die feste Uhr darüber;
	 * hier soll sie nur nicht als Zufallsprobe stehen.
	 */
	const erlaubtSchwelle: unknown[] = nachUeberfaelligLoad === jetztFest ? [null] : [null, 3];
	pruefen(
		'und die Zeile an der Schwelle trägt auch dort keine Zahl',
		erlaubtSchwelle.includes(ausLoad.get(anSchwelle)),
		`war ${JSON.stringify(ausLoad.get(anSchwelle))}, erlaubt ${JSON.stringify(erlaubtSchwelle)} — gesät bei ${jetztFest}, geladen bis ${nachUeberfaelligLoad}`
	);
	pruefen(
		'und die Seitendaten tragen weiterhin weder completed_by noch completed_at',
		!nenntErledigt(wertVon(ueberfaelligLaden)),
		JSON.stringify(wertVon(ueberfaelligLaden)).slice(0, 160)
	);

	// =======================================================================
	// /traenkeplan und der Diensthinweis auf / — Story 3.1.
	//
	// Drei Schichten, jede eigens: die ISO-Wochenrechnung als reine Funktion,
	// die Abfrageschicht gegen dieselbe Datenbank, und die zwei Routen darüber.
	//
	// Die Wochenrechnung steht zuerst und ohne Datenbank, weil alles darunter
	// auf ihr steht: wäre sie am Jahreswechsel um eine Woche daneben, würden die
	// Behauptungen über Besetzen und Diensthinweis **trotzdem grün** — sie
	// besetzten und läsen dann eben einträchtig die falsche Woche. Ein
	// Prüfblock, dessen Fehler sich selbst deckt, prüft nichts.
	// =======================================================================
	const traenkeplan = await traenkeplanLaden();

	/*
	 * Feste Zeitpunkte statt `Date.now()`.
	 *
	 * Die Wochenrechnung ist die eine Stelle dieses Projekts, an der ein Lauf am
	 * falschen Tag ein anderes Ergebnis gäbe — und der interessante Fall, der
	 * Jahreswechsel, tritt an genau vier Tagen im Jahr ein. Eine Prüfliste, die
	 * ihn nur dann sieht, sieht ihn nie.
	 *
	 * Die Werte sind Mittagszeitpunkte in UTC: in Europe/Zurich ist das derselbe
	 * Kalendertag, im Sommer wie im Winter, und die Zeile sagt damit genau das,
	 * was sie behauptet.
	 */
	const mittagsAm = (iso: string) => Math.floor(Date.parse(`${iso}T12:00:00Z`) / 1000);

	const wochenTeile = [
		/*
		 * Der Jahreswechsel, in beide Richtungen. ISO-Woche 1 ist die Woche mit
		 * dem ersten Donnerstag; daraus folgen die zwei Fälle, an denen eine naive
		 * Rechnung scheitert: ein Januartag, der noch zum Vorjahr zählt, und ein
		 * Dezembertag, der schon zum Folgejahr zählt.
		 */
		[
			'1.1.2027 (Freitag) gehört zur Woche 53 des ISO-Jahres 2026',
			JSON.stringify(isoWocheVon(mittagsAm('2027-01-01'))) === '{"jahr":2026,"woche":53}',
		],
		[
			'30.12.2019 (Montag) gehört schon zur Woche 1 von 2020',
			JSON.stringify(isoWocheVon(mittagsAm('2019-12-30'))) === '{"jahr":2020,"woche":1}',
		],
		[
			'1.1.2023 (Sonntag) gehört noch zur Woche 52 von 2022',
			JSON.stringify(isoWocheVon(mittagsAm('2023-01-01'))) === '{"jahr":2022,"woche":52}',
		],
		/*
		 * **Die Zone entscheidet, nicht UTC.** Montag 00:30 Ortszeit ist in UTC
		 * noch Sonntag 22:30. Ohne Zonenrechnung zeigte der Diensthinweis in der
		 * Nacht zum Montag noch die Woche davor — und niemand bemerkte es, weil
		 * um halb eins nachts niemand den Tränkeplan öffnet. Die Gegenprobe eine
		 * Stunde davor gehört dazu: eine Rechnung, die **immer** die neue Woche
		 * nennt, erfüllte die erste Zeile allein.
		 */
		[
			'Montag 00:30 Ortszeit zählt schon zur neuen Woche',
			isoWocheVon(Math.floor(Date.parse('2026-08-30T22:30:00Z') / 1000)).woche === 36,
		],
		[
			'Sonntag 23:30 Ortszeit zählt noch zur alten — die Gegenprobe',
			isoWocheVon(Math.floor(Date.parse('2026-08-30T21:30:00Z') / 1000)).woche === 35,
		],
		/* 2026 ist ein 53-Wochen-Jahr, 2025 keines. */
		['2026 hat 53 Wochen', wochenImJahr(2026) === 53],
		['2025 hat 52 — die Gegenprobe', wochenImJahr(2025) === 52],
		/*
		 * istWoche ist die Formschranke der action. Woche 53 gibt es in 2026 und
		 * nicht in 2025; wer nur `woche <= 53` prüfte, liesse die zweite durch.
		 */
		['Woche 53/2026 gibt es', istWoche({ jahr: 2026, woche: 53 })],
		['Woche 53/2025 gibt es nicht', !istWoche({ jahr: 2025, woche: 53 })],
		['Woche 0 gibt es nirgends', !istWoche({ jahr: 2026, woche: 0 })],
		/*
		 * Die Faltung. Sie steht in zeit.ts, weil Server und Komponente denselben
		 * Schlüssel bilden müssen — die abgewiesene Zeile reist als **eine** Zahl.
		 */
		[
			'der Wochenschlüssel faltet Jahr und Woche',
			wochenSchluessel({ jahr: 2026, woche: 36 }) === 202636,
		],
		[
			'und er ist über den Jahreswechsel hinweg monoton',
			wochenSchluessel({ jahr: 2026, woche: 53 }) < wochenSchluessel({ jahr: 2027, woche: 1 }),
		],
		[
			'das Wochendatum nennt Montag und Sonntag',
			wochendatum({ jahr: 2026, woche: 36 }) === '31. Aug. bis 6. Sept.',
		],
		[
			'und es reicht über den Jahreswechsel',
			wochendatum({ jahr: 2026, woche: 53 }) === '28. Dez. bis 3. Jan.',
		],
	] as const;
	pruefen(
		'die ISO-Wochenrechnung hält am Jahreswechsel und an der Zonengrenze',
		fehlendeTeile(wochenTeile).length === 0,
		`falsch: ${fehlendeTeile(wochenTeile).join(', ')}`
	);

	/*
	 * Das Fenster. Geprüft wird **die Form der Folge**, nicht eine feste Zahl:
	 * drei Monate sind je nach Startpunkt 13 oder 14 Wochen, und eine
	 * festgenagelte 13 hier wäre eine zweite Wahrheit über eine Rechnung, die
	 * bewusst kalenderverankert ist. (Der Kommentar sagte bis zur Review von
	 * Story 3.1 „12 bis 14" und widersprach damit der Behauptung zwei Zeilen
	 * darunter, die 13 als Untergrenze führt.)
	 *
	 * Der Startpunkt liegt im November, damit die Folge **über den Jahreswechsel**
	 * läuft — dort scheitert eine Rechnung, die einfach die Wochennummer
	 * hochzählt, statt in Tagen zu gehen.
	 */
	const fensterAm = mittagsAm('2026-11-15');
	const fenster = wochenfenster(fensterAm);
	/*
	 * Die Montage in Tagen. Sie kommen aus montagDerWoche in zeit.ts und werden
	 * hier **nicht** nachgerechnet: eine zweite Wochenrechnung im Prüfskript wäre
	 * genau die zweite Wahrheit, gegen die das Modul steht — und sie könnte
	 * denselben Fehler machen wie die geprüfte und ihn damit decken.
	 */
	const montage = fenster.map((eintrag) => montagDerWoche(eintrag) / TAG_SEKUNDEN);
	/*
	 * Dasselbe Fenster, vom **Montag** derselben Woche aus gefragt. Der
	 * Bezugszeitpunkt kommt aus montagDerWoche und nicht aus einer eigenen
	 * Rechnung — dieselbe Regel wie bei den Montagen darüber.
	 */
	const fensterVomMontag = wochenfenster(montagDerWoche(isoWocheVon(fensterAm)) + 12 * 60 * 60);
	const fensterTeile = [
		[
			'es beginnt mit der laufenden Woche',
			wochenSchluessel(fenster[0] ?? { jahr: 0, woche: 0 }) ===
				wochenSchluessel(isoWocheVon(fensterAm)),
		],
		['drei Monate ergeben 13 oder 14 Wochen', fenster.length >= 13 && fenster.length <= 14],
		/*
		 * **Keine Lücke und keine Dublette — die Zeile, die den Jahreswechsel
		 * wirklich prüft.** Die Wochennummer springt dort von 53 auf 1; ein
		 * Vergleich der Nummern fiele darauf herein, ein Vergleich der Montage in
		 * Tagen nicht.
		 */
		[
			'zwischen zwei aufeinanderfolgenden Wochen liegen genau sieben Tage',
			montage.every((tag, i) => i === 0 || tag - (montage[i - 1] ?? tag) === 7),
		],
		['es läuft über den Jahreswechsel', fenster.some((eintrag) => eintrag.jahr === 2027)],
		/*
		 * **Die Verankerung am Montag, gemessen statt begründet.** Der 15.11.2026
		 * ist ein Sonntag; `fensterVomMontag` fragt vom Montag derselben Woche.
		 * Beide Aufrufe müssen dieselbe Folge geben — sonst hängt die Grenze am
		 * Wochentag des Aufrufs, und der Plan würde im Lauf einer Woche kürzer,
		 * ohne dass jemand etwas getan hätte.
		 *
		 * Die benannte Mutation (Fenster wieder an heute verankert) fiel schon
		 * über die 13-oder-14-Zeile. Diese hier fängt die Nachbarin, die dort
		 * durchkam: nur die **Grenze** vom Aufruftag statt vom Montag zu rechnen
		 * gab an diesem Sonntag 14 statt 13 Wochen und blieb grün.
		 */
		[
			'vom Montag derselben Woche aus gefragt kommt dieselbe Folge',
			fensterVomMontag.length === fenster.length &&
				fensterVomMontag.every(
					(eintrag, i) => wochenSchluessel(eintrag) === wochenSchluessel(fenster[i] ?? eintrag)
				),
		],
	] as const;
	pruefen(
		'das Wochenfenster ist lückenlos und reicht über den Jahreswechsel',
		fehlendeTeile(fensterTeile).length === 0,
		`falsch: ${fehlendeTeile(fensterTeile).join(', ')} (${fenster.length} Wochen)`
	);

	// -----------------------------------------------------------------------
	// Die Abfrageschicht: besetzen, ersetzen, und was ein beendeter Zugang tut
	// -----------------------------------------------------------------------
	/*
	 * Gesät wird **relativ zum Fenster**, das die Abfrage selbst nennt, und nicht
	 * auf feste Wochennummern. Eine Prüfliste mit `{ jahr: 2026, woche: 40 }`
	 * darin wäre im Oktober 2026 grün und danach für immer rot — nicht, weil
	 * etwas kaputt ginge, sondern weil das Fenster weitergewandert ist.
	 */
	const jetztFuerDienst = Math.floor(Date.now() / 1000);
	const planFenster = wochenfenster(jetztFuerDienst);
	const laufende = planFenster[0] ?? isoWocheVon(jetztFuerDienst);
	const naechste = planFenster[1] ?? laufende;
	const spaetere = planFenster[2] ?? laufende;

	/*
	 * Eine **eigene** Adminperson und eine eigene zu beendende Person für diesen
	 * Block.
	 *
	 * Der Grund ist die Reihenfolgefalle, die die Triage vom 2026-08-28 als G2
	 * benannt hat und die Story 3.0.1 schon einmal getroffen hat: Vera und Nico
	 * tragen die Behauptungen der Stories 1.3 und 1.4, und dieser Block **beendet
	 * einen Zugang** — täte er das an Nico, fielen weiter unten Behauptungen über
	 * eine aktive Mitgliederliste um, ohne dass an ihnen etwas falsch wäre.
	 */
	const tilde = mitgliedAnlegen({
		name: 'Tilde',
		inviteTokenHash: tokenHashen(tokenErzeugen()),
		isAdmin: true,
	});
	const rasmus = mitgliedAnlegen({
		name: 'Rasmus',
		inviteTokenHash: tokenHashen(tokenErzeugen()),
		isAdmin: false,
	});
	const gehende = mitgliedAnlegen({
		name: 'Gehende',
		inviteTokenHash: tokenHashen(tokenErzeugen()),
		isAdmin: false,
	});
	/*
	 * Von `gehende` gibt es bewusst **keine** locals-Attrappe: ihr Zugang wird in
	 * diesem Block beendet, und danach kommt sie am Wächter in
	 * src/hooks.server.ts gar nicht mehr vorbei. Eine Attrappe, die sie trotzdem
	 * durch eine load trüge, prüfte einen Weg, den es nicht gibt.
	 */
	const tildeLocals = ohneTokenHash(tilde);
	const rasmusLocals = ohneTokenHash(rasmus);

	/** Die Zeilen von duty_weeks zu einer Woche — für Behauptungen über die Zahl. */
	const dienstZeilen = (woche: { jahr: number; woche: number }) =>
		datenbank()
			.select()
			.from(dutyWeeks)
			.all()
			.filter(
				(zeile) =>
					zeile.art === DIENSTART_TRAENKEN &&
					zeile.isoJahr === woche.jahr &&
					zeile.isoWoche === woche.woche
			);

	/** Der Name, den der Plan für eine Woche nennt — oder null. */
	const nameInWoche = (woche: { jahr: number; woche: number }) =>
		dienstwochenLesen([woche])[0]?.name ?? null;

	pruefen(
		'der Plan gibt für jede Woche des Fensters einen Eintrag, auch die unbesetzten',
		dienstwochenLesen(planFenster).length === planFenster.length,
		`${dienstwochenLesen(planFenster).length} Einträge auf ${planFenster.length} Wochen`
	);
	pruefen(
		'und in genau der Reihenfolge, in der das Fenster sie nennt',
		dienstwochenLesen(planFenster)
			.map((eintrag) => wochenSchluessel(eintrag))
			.join('|') === planFenster.map((eintrag) => wochenSchluessel(eintrag)).join('|')
	);
	pruefenGleich('eine Woche ohne Zeile heisst niemand', nameInWoche(naechste), null);

	pruefenGleich(
		'besetzen gibt den Namen zurück',
		dienstwocheBesetzen(naechste, rasmus.id)?.name,
		'Rasmus'
	);
	pruefenGleich('und der Plan nennt ihn', nameInWoche(naechste), 'Rasmus');
	pruefenGleich('genau eine Zeile ist entstanden', dienstZeilen(naechste).length, 1);

	/*
	 * **Neu besetzen ist Ersetzen, nicht Anlegen.** Die Zahl darunter ist die
	 * eigentliche Behauptung: ohne die Eindeutigkeit über (Art, Jahr, Woche)
	 * stünden hier zwei Zeilen, der Plan zeigte eine davon, und die andere bliebe
	 * unsichtbar liegen.
	 */
	const zeileVorher = dienstZeilen(naechste)[0];
	pruefenGleich(
		'neu besetzen gibt den neuen Namen zurück',
		dienstwocheBesetzen(naechste, gehende.id)?.name,
		'Gehende'
	);
	pruefenGleich('der Plan nennt jetzt die andere Person', nameInWoche(naechste), 'Gehende');
	pruefenGleich('und es ist immer noch genau eine Zeile', dienstZeilen(naechste).length, 1);
	pruefenGleich(
		'dieselbe Zeile — kein neuer Datensatz',
		dienstZeilen(naechste)[0]?.id,
		zeileVorher?.id
	);
	pruefenGleich(
		'und ihr created_at ist unberührt geblieben',
		dienstZeilen(naechste)[0]?.createdAt,
		zeileVorher?.createdAt
	);

	pruefenGleich(
		'dieselbe Person noch einmal einzutragen gelingt und weist nicht ab',
		dienstwocheBesetzen(naechste, gehende.id)?.name,
		'Gehende'
	);

	/*
	 * **Zugang beenden macht die Woche unbesetzt — und löscht nichts.**
	 *
	 * Die zwei Behauptungen gehören zusammen und sind einzeln nichts wert: dass
	 * der Plan `null` sagt, wäre auch bei einem DELETE wahr, und dass die Zeile
	 * steht, wäre auch bei einer Anzeige des toten Namens wahr. Erst beide
	 * zusammen sind die Zusage aus den Akzeptanzkriterien.
	 */
	/*
	 * **Vor dem Beenden**: die laufende Woche geht auf dieselbe Person. Sie
	 * trägt gleich die Behauptung über eigeneDienstwoche, und die muss an einer
	 * Zeile hängen, die auf die beendete Person **zeigt** — sonst misst sie
	 * nichts. Genau das war der Fehler, den die Review von Story 3.1 gefunden
	 * hat: das Besetzen stand hinter dem Deaktivieren, war damit ein No-op, und
	 * `eigeneDienstwoche` gab null zurück, weil die Person dort nie eingetragen
	 * war — nicht, weil unbesetzt niemandes Dienst ist.
	 */
	pruefenGleich(
		'die laufende Woche geht auf dieselbe Person, solange ihr Zugang lebt',
		dienstwocheBesetzen(laufende, gehende.id)?.name,
		'Gehende'
	);

	mitgliedDeaktivieren(gehende.id);
	pruefenGleich(
		'nach dem Beenden des Zugangs steht die Woche als unbesetzt',
		nameInWoche(naechste),
		null
	);
	pruefenGleich(
		'der Datensatz bleibt aber stehen — nichts wird gelöscht',
		dienstZeilen(naechste).length,
		1
	);
	pruefenGleich(
		'und er zeigt weiterhin auf dieselbe Person',
		dienstZeilen(naechste)[0]?.memberId,
		gehende.id
	);
	pruefenGleich(
		'eine beendete Person lässt sich nicht neu eintragen',
		dienstwocheBesetzen(spaetere, gehende.id),
		null
	);
	pruefenGleich('und es entsteht dabei keine Zeile', dienstZeilen(spaetere).length, 0);
	pruefenGleich('eine unbekannte Id ebenso wenig', dienstwocheBesetzen(spaetere, 9_999_999), null);

	/*
	 * Die schmale Auskunft für den Diensthinweis. Sie geht über dieselbe Abfrage
	 * — und die Reihenfolge hier ist die Behauptung.
	 *
	 * **Zuerst die beendete Person.** Die laufende Woche zeigt in diesem
	 * Augenblick auf `gehende`: die Zeile steht, der Fremdschlüssel stimmt, allein
	 * `is_active` ist 0. Gäbe eigeneDienstwoche hier etwas zurück, bekäme jemand
	 * ohne Zugang einen Diensthinweis auf der Startseite. Diese Zeile ist die
	 * einzige der Kette, die eine zweite Abfrage mit eigener — oder fehlender —
	 * Aktiv-Prüfung auffliegen lässt; sie wird rot, wenn man `is_active` aus
	 * dienstwochenLesen nimmt.
	 */
	pruefenGleich(
		'eigeneDienstwoche gibt der beendeten Person nichts — unbesetzt ist niemandes Dienst',
		eigeneDienstwoche(gehende.id, jetztFuerDienst),
		null
	);
	pruefenGleich(
		'und die Zeile, an der das gemessen wurde, zeigt weiterhin auf sie',
		dienstZeilen(laufende)[0]?.memberId,
		gehende.id
	);

	// Danach übernimmt eine aktive Person dieselbe Woche — dasselbe UPDATE wie
	// jeder Tausch, hier zugleich der Aufbau für die zwei Zeilen darunter.
	dienstwocheBesetzen(laufende, rasmus.id);
	pruefen(
		'eigeneDienstwoche nennt die laufende Woche der zuständigen Person',
		wochenSchluessel(
			eigeneDienstwoche(rasmus.id, jetztFuerDienst)?.woche ?? { jahr: 0, woche: 0 }
		) === wochenSchluessel(laufende)
	);
	pruefenGleich('und gibt jedem anderen null', eigeneDienstwoche(tilde.id, jetztFuerDienst), null);

	// -----------------------------------------------------------------------
	// Die Route /traenkeplan: load für alle, action hinter der Adminschranke
	// -----------------------------------------------------------------------
	const planAlsAdmin = wertVon(
		await routenausgang(() =>
			traenkeplan.load(alsMitglied('/traenkeplan', tildeLocals).alsServerLoadEvent())
		)
	);
	const planAlsMitglied = wertVon(
		await routenausgang(() =>
			traenkeplan.load(alsMitglied('/traenkeplan', rasmusLocals).alsServerLoadEvent())
		)
	);

	/*
	 * **Der Plan gehört allen, die Auswahl nicht.**
	 *
	 * Die Namensliste des Vereins geht nicht in das ausgelieferte HTML von
	 * jemandem, der sie nicht braucht — und die zwei Behauptungen darüber sind
	 * bewusst getrennt: dass beide **denselben Plan** sehen, ist der Zweck der
	 * Seite, und dass nur eine die Auswahl bekommt, ist die Schranke. Eine load,
	 * die einem Nicht-Admin gar nichts gäbe, erfüllte die zweite und verletzte
	 * die erste.
	 */
	pruefen(
		'beide sehen denselben Plan — der Tränkeplan gehört allen',
		JSON.stringify(planAlsAdmin.wochen) === JSON.stringify(planAlsMitglied.wochen),
		`${JSON.stringify(planAlsAdmin.wochen).slice(0, 120)}`
	);
	pruefen(
		'die Adminperson bekommt die Auswahl der aktiven Mitglieder',
		Array.isArray(planAlsAdmin.mitglieder) &&
			planAlsAdmin.mitglieder.length > 0 &&
			planAlsAdmin.istAdmin === true
	);
	pruefen(
		'ein Mitglied ohne Adminrechte bekommt sie nicht — kein Name reist mit',
		Array.isArray(planAlsMitglied.mitglieder) &&
			planAlsMitglied.mitglieder.length === 0 &&
			planAlsMitglied.istAdmin === false,
		JSON.stringify(planAlsMitglied.mitglieder).slice(0, 160)
	);
	pruefen(
		'die Auswahl führt keine beendeten Zugänge',
		!JSON.stringify(planAlsAdmin.mitglieder).includes('Gehende'),
		JSON.stringify(planAlsAdmin.mitglieder).slice(0, 200)
	);
	pruefen(
		'die load von /traenkeplan gibt keinen einzigen Token-Hash heraus',
		!hashes.some((hash) => JSON.stringify(planAlsAdmin).includes(hash))
	);
	pruefen(
		'sie nennt die laufende Woche als denselben gefalteten Schlüssel wie zeit.ts',
		planAlsAdmin.laufendeWoche === wochenSchluessel(isoWocheVon(Math.floor(Date.now() / 1000)))
	);

	/*
	 * Die Adminschranke der action. Sie steht in der action und nicht in der
	 * load: lesen darf jede, besetzen nicht — und ein POST braucht keinen Knopf,
	 * also genügt es nicht, das Formular wegzulassen.
	 */
	const besetzenAls = (wer: AngemeldetesMitglied | null, formular: Record<string, string>) =>
		routenausgang(() =>
			traenkeplan.actions.besetzen?.(alsMitglied('/traenkeplan', wer, formular).alsRequestEvent())
		);
	const wocheFormular = (woche: { jahr: number; woche: number }, mitgliedId: string) => ({
		jahr: String(woche.jahr),
		woche: String(woche.woche),
		mitgliedId,
	});

	/*
	 * **Eintragen und Austragen — die zwei Handlungen, die seit dem 2026-09-11
	 * jedem Mitglied offenstehen, und ihre zwei Schranken.**
	 *
	 * Die Schranken stehen **nicht** in der Route: bei `eintragen` entscheidet die
	 * Eindeutigkeit über (Art, Jahr, Woche), ob die Woche frei war; bei
	 * `austragen` steht `member_id` in der where-Klausel des DELETE. Beides ist
	 * hier ausgeführt gemessen und nicht am Quelltext gelesen — eine Textprüfung
	 * über eine where-Klausel ist genau die schwache Schicht, gegen die dieses
	 * Skript gebaut wurde.
	 *
	 * Gemessen wird an der **Zeilenzahl in der Datenbank**, nicht am Rückgabewert:
	 * eine action, die abweist und trotzdem schriebe, käme sonst durch.
	 */
	const einAusFormular = (woche: { jahr: number; woche: number }) => ({
		jahr: String(woche.jahr),
		woche: String(woche.woche),
	});
	const eintragenAls = (wer: AngemeldetesMitglied | null, woche: { jahr: number; woche: number }) =>
		routenausgang(() =>
			traenkeplan.actions.eintragen?.(
				alsMitglied('/traenkeplan', wer, einAusFormular(woche)).alsRequestEvent()
			)
		);
	const austragenAls = (
		wer: AngemeldetesMitglied | null,
		woche: { jahr: number; woche: number },
		bestaetigt: boolean
	) =>
		routenausgang(() =>
			traenkeplan.actions.austragen?.(
				alsMitglied(
					'/traenkeplan',
					wer,
					bestaetigt ? { ...einAusFormular(woche), bestaetigt: '1' } : einAusFormular(woche)
				).alsRequestEvent()
			)
		);

	const einAusWoche = planFenster[3] ?? spaetere;
	pruefenGleich('die Probewoche ist zu Beginn frei', dienstZeilen(einAusWoche).length, 0);
	await eintragenAls(rasmusLocals, einAusWoche);
	pruefenGleich(
		'ein Mitglied ohne Adminrechte trägt sich selbst ein',
		dienstZeilen(einAusWoche).length,
		1
	);
	pruefenGleich(
		'und zwar auf die eigene Id — nicht auf eine aus dem Formular',
		dienstZeilen(einAusWoche)[0]?.memberId,
		rasmus.id
	);

	/*
	 * **Die Woche muss frei sein.** Ohne diese Schranke könnte jede Person jede
	 * andere aus dem Plan werfen, und die Verbindlichkeit des Plans wäre dahin.
	 */
	await eintragenAls(tildeLocals, einAusWoche);
	pruefenGleich(
		'eine zweite Person überschreibt die besetzte Woche nicht',
		dienstZeilen(einAusWoche)[0]?.memberId,
		rasmus.id
	);

	/*
	 * **Austragen gilt nur der eigenen Woche.** Gemessen mit einer zweiten, ganz
	 * gewöhnlichen Person: die Schranke hängt an der Id und nicht an Rechten.
	 */
	await austragenAls(tildeLocals, einAusWoche, true);
	pruefenGleich(
		'eine fremde Person trägt die Woche nicht aus',
		dienstZeilen(einAusWoche).length,
		1
	);

	await austragenAls(rasmusLocals, einAusWoche, false);
	pruefenGleich(
		'der erste Versand ohne Bestätigung ändert nichts',
		dienstZeilen(einAusWoche).length,
		1
	);

	await austragenAls(rasmusLocals, einAusWoche, true);
	pruefenGleich(
		'erst der bestätigte Versand gibt die eigene Woche frei',
		dienstZeilen(einAusWoche).length,
		0
	);

	const vorDemVersuch = dienstZeilen(spaetere).length;
	wegGeleitet(
		'besetzen weist ein Mitglied ohne Adminrechte mit 303 weg',
		await besetzenAls(rasmusLocals, wocheFormular(spaetere, String(rasmus.id)))
	);
	wegGeleitet(
		'und ohne Mitglied in locals ebenso',
		await besetzenAls(null, wocheFormular(spaetere, String(rasmus.id)))
	);
	pruefenGleich(
		'beide Versuche haben nichts angelegt',
		dienstZeilen(spaetere).length,
		vorDemVersuch
	);

	/*
	 * **Die Woche wird vor dem Mitglied geprüft.** Die Behauptung darunter ist
	 * die einzige, die das misst: beide Angaben sind zugleich untauglich, und
	 * genau dann entscheidet die Reihenfolge, welchen Satz die Person liest.
	 * Stünde die Namensprüfung vorn, trüge die Antwort ein Feld und einen
	 * Wochenschlüssel, den die Liste nicht enthält — und die Oberfläche fände
	 * keine Stelle für den Satz.
	 */
	abgewiesen(
		'eine Woche ausserhalb des Fensters wird abgewiesen',
		await besetzenAls(tildeLocals, wocheFormular({ jahr: 2043, woche: 5 }, String(rasmus.id))),
		WOCHE_NICHT_ANSPRECHBAR
	);
	abgewiesen(
		'eine Woche in der Vergangenheit ebenso — das Fenster beginnt heute',
		await besetzenAls(
			tildeLocals,
			wocheFormular({ jahr: laufende.jahr - 1, woche: 1 }, String(rasmus.id))
		),
		WOCHE_NICHT_ANSPRECHBAR
	);
	abgewiesen(
		'eine fehlende Woche fällt auf denselben Satz',
		await besetzenAls(tildeLocals, { jahr: String(laufende.jahr), mitgliedId: String(rasmus.id) }),
		WOCHE_NICHT_ANSPRECHBAR
	);
	abgewiesen(
		'eine nicht numerische ebenso',
		await besetzenAls(tildeLocals, {
			jahr: String(laufende.jahr),
			woche: 'zwölf',
			mitgliedId: String(rasmus.id),
		}),
		WOCHE_NICHT_ANSPRECHBAR
	);
	abgewiesen(
		'Woche und Mitglied zugleich untauglich: es antwortet die Woche',
		await besetzenAls(tildeLocals, { jahr: '2043', woche: '5', mitgliedId: 'nein' }),
		WOCHE_NICHT_ANSPRECHBAR
	);

	const ohneFeld = datenVon(
		await besetzenAls(tildeLocals, wocheFormular({ jahr: 2043, woche: 5 }, String(rasmus.id)))
	);
	pruefen(
		'der Satz über die Woche trägt weder Feld noch Zeile — er gehört nach oben',
		ohneFeld.feld === null && ohneFeld.zeile === null,
		JSON.stringify(ohneFeld)
	);

	/*
	 * Das nicht ansprechbare Mitglied. Anders als die Woche trägt es **Feld und
	 * Zeile**: der Satz gehört an die Auswahl genau dieser Wochenzeile, und ohne
	 * den Wochenschlüssel in der Antwort fände die Oberfläche sie ohne JavaScript
	 * nicht.
	 */
	const beendeterVersuch = await besetzenAls(
		tildeLocals,
		wocheFormular(spaetere, String(gehende.id))
	);
	abgewiesen(
		'ein beendeter Zugang lässt sich nicht eintragen',
		beendeterVersuch,
		MITGLIED_NICHT_ANSPRECHBAR
	);
	const beendeteDaten = datenVon(beendeterVersuch);
	pruefen(
		'und der Satz nennt Feld und Woche, damit er an der Zeile stehen kann',
		beendeteDaten.feld === 'mitgliedId' && beendeteDaten.zeile === wochenSchluessel(spaetere),
		JSON.stringify(beendeteDaten)
	);
	abgewiesen(
		'eine unbekannte Mitglieds-Id fällt auf denselben Satz',
		await besetzenAls(tildeLocals, wocheFormular(spaetere, '9999999')),
		MITGLIED_NICHT_ANSPRECHBAR
	);
	abgewiesen(
		'eine fehlende ebenso',
		await besetzenAls(tildeLocals, {
			jahr: String(spaetere.jahr),
			woche: String(spaetere.woche),
		}),
		MITGLIED_NICHT_ANSPRECHBAR
	);
	pruefenGleich(
		'keiner dieser vier Versuche hat eine Zeile angelegt',
		dienstZeilen(spaetere).length,
		vorDemVersuch
	);

	const gelungen = await besetzenAls(tildeLocals, wocheFormular(spaetere, String(rasmus.id)));
	pruefen(
		'die Adminperson besetzt die Woche und bekommt den Namen zurück',
		gelungen.art === 'wert' && gelungen.wert.art === 'besetzt' && gelungen.wert.name === 'Rasmus',
		gelungen.art === 'wert' ? JSON.stringify(gelungen.wert) : `Ausgang ${gelungen.art}`
	);
	pruefen('und die Antwort trägt keinen Token', !traegtToken(wertVon(gelungen)));

	/*
	 * **Die eigene Zeile ist hier kein Sonderfall.** Anders als bei Widerruf und
	 * Neuausstellen auf /verwaltung gibt es keinen Selbstschutz: eine Adminperson
	 * darf sich selbst zum Tränken eintragen, und EIGENER_ZUGANG_GESCHUETZT kommt
	 * in dieser action nicht vor. Ein Dienst ist kein Zugang.
	 */
	const selbstEingetragen = await besetzenAls(
		tildeLocals,
		wocheFormular(spaetere, String(tilde.id))
	);
	pruefen(
		'die Adminperson darf sich selbst eintragen — ein Dienst ist kein Zugang',
		selbstEingetragen.art === 'wert' && selbstEingetragen.wert.name === 'Tilde',
		selbstEingetragen.art === 'wert'
			? JSON.stringify(selbstEingetragen.wert)
			: `Ausgang ${selbstEingetragen.art}`
	);

	// -----------------------------------------------------------------------
	// Der Diensthinweis auf /
	// -----------------------------------------------------------------------
	/*
	 * Drei Zeilen der Matrix, ausgeführt an derselben load: eigener Dienst, kein
	 * eigener Dienst, und der eigene Dienst nach dem Beenden des Zugangs.
	 *
	 * **`null` und nicht ein leerer Text** ist die Zusage: der Block fehlt ganz,
	 * er ist nicht leer. Ein `dienst: { datum: '' }` sähe in der Komponente wie
	 * ein Block ohne Datum aus, und die Akzeptanzkriterien sagen ausdrücklich
	 * „nicht leer, sondern nicht vorhanden".
	 */
	const startseiteAls = async (wer: AngemeldetesMitglied) =>
		wertVon(await startseiteLadenAn('/', wer));
	const mitDienst = await startseiteAls(rasmusLocals);
	const ohneDienst = await startseiteAls(tildeLocals);
	pruefen(
		'wer diese Woche Dienst hat, bekommt den Block samt Wochendatum',
		mitDienst.dienst !== null &&
			typeof (mitDienst.dienst as { datum?: unknown }).datum === 'string' &&
			(mitDienst.dienst as { datum: string }).datum === wochendatum(laufende),
		JSON.stringify(mitDienst.dienst)
	);
	pruefenGleich(
		'wer keinen hat, bekommt null — der Block fehlt ganz, er ist nicht leer',
		ohneDienst.dienst,
		null
	);
	pruefen(
		'und die Aufgabenliste ist für beide dieselbe',
		JSON.stringify(mitDienst.aufgaben) === JSON.stringify(ohneDienst.aufgaben)
	);

	// -----------------------------------------------------------------------
	// Fünf Textprüfungen an src/routes/+page.svelte — als solche benannt
	// -----------------------------------------------------------------------
	/*
	 * Sie laufen auf `startseitenCode`, also auf der Datei **ohne** Kommentare:
	 * die Komponente erklärt an jeder dieser Stellen ausführlich, was dort zu
	 * stehen hat — sie nennt `!istErledigt`, `seit 4 Wochen überfällig`, das
	 * abhaken-Kästchen und die verbotene Verschachtelung wörtlich. Auf dem Rohtext
	 * hätten sich die Behauptungen an der eigenen Begründung erfüllt.
	 *
	 * Drei von ihnen greifen ausdrücklich **nicht** über die ganze Datei, sondern
	 * über einen geschnittenen Bereich — ein Formular, den Spaltencontainer, einen
	 * Regelrumpf. Der Grund ist gemessen und nicht vermutet: eine Suche über die
	 * ganze Datei sagt nichts über Elementzugehörigkeit und nichts über
	 * Reihenfolge, und zwei Mutationen liefen damit grün durch die ganze Kette.
	 * Sie stehen unten an ihrer jeweiligen Behauptung.
	 */

	/** Der Rumpf des ersten `<form>`-Elements mit dieser literalen action, oder ''. */
	const formularMit = (quelle: string, aktion: string): string => {
		const stelle = quelle.indexOf(`action="?/${aktion}"`);
		if (stelle < 0) return '';
		const auf = quelle.lastIndexOf('<form', stelle);
		const zu = quelle.indexOf('</form>', stelle);
		return auf < 0 || zu < 0 ? '' : quelle.slice(auf, zu);
	};

	/** Der geglättete Rumpf einer CSS-Regel, oder '' — kein irreführendes -1. */
	/*
	 * **Der Selektor wird am Regelanfang gesucht, nicht irgendwo im Text.**
	 *
	 * Das `indexOf` allein fand am 2026-09-14 die falsche Regel: neben
	 * `.zeile__spalte` steht seither `.zeile > .zeile__spalte`, und weil jene
	 * weiter oben im Blatt liegt, las diese Hilfsfunktion deren Rumpf und meldete
	 * die Spalte als kaputt. Ein Zeichen vor dem Selektor entscheidet — ein
	 * Zeilenumbruch oder ein Komma beginnt eine Regel, ein Leerzeichen oder ein
	 * `>` setzt einen Selektor fort.
	 */
	const regelRumpf = (quelle: string, selektor: string): string => {
		const muster = new RegExp(
			`(^|[\n,])\\s*${selektor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{`,
			'm'
		);
		const treffer = muster.exec(quelle);
		if (treffer === null) return '';
		return glatterRumpf(quelle, treffer.index + treffer[0].length - 1);
	};

	/*
	 * Die Bedingung. Sie deckt die zwei Matrixzeilen ab, die eine Sitzung
	 * brauchen: abgehakt (die zweite Zeile verschwindet) und in derselben Sitzung
	 * wieder geöffnet (sie kommt mit unveränderter Zahl zurück, weil `data` nie neu
	 * geladen wird).
	 */
	const fristTeile = [
		[
			'die Bedingung hängt an !istErledigt und an wochenOffen',
			/\{@const istUeberfaellig = !istErledigt && aufgabe\.wochenOffen !== null\}/.test(
				startseitenCode
			),
		],
		[
			'die zweite Zeile hängt an derselben Bedingung',
			/\{#if istUeberfaellig\}/.test(startseitenCode),
		],
	] as const;
	pruefen(
		'die Überfälligkeitszeile hängt an !istErledigt und verschwindet beim Abhaken',
		fehlendeTeile(fristTeile).length === 0,
		`fehlt: ${fehlendeTeile(fristTeile).join(', ')}`
	);

	/*
	 * **Die Zahl steht im Griff des Abschnitts — es gibt kein Band mehr.**
	 *
	 * Bis zum 2026-09-11 trug ein Überblicksband drei Kacheln, und darunter
	 * wiederholten zwei Marken dieselben Abschnitte mit anderen Worten. Diese Zeile
	 * belegte damals, dass eine Kachel mit der Zahl 0 verschwindet. Jetzt belegt sie
	 * das Gegenteil und mehr: der Griff steht **immer**, und bei null trägt er einen
	 * Satz statt einer Zahl.
	 *
	 * **Warum das die stärkere Zusage ist:** ein zugeklappter Abschnitt verbirgt
	 * damit seinen Inhalt, nicht mehr seine Lage. `1 Einzelaufgabe offen` steht auch
	 * im geschlossenen Griff, und AD-14 hält unabhängig davon, ob jemand den
	 * Abschnitt offen lässt. Vorher hing es allein am `open`.
	 *
	 * Die Überfälligkeit hat **keine** eigene Schranke am Abschnitt und darf keine
	 * bekommen: sie ist ein Zusatz im Griff des Pools und kann ohne offene Aufgaben
	 * nicht vorkommen.
	 */
	/*
	 * **Die Klasse heisst seit dem 2026-09-17 wieder `kopfzahl`**, und die Zusage
	 * dieser Zeilen ist von beiden Umbenennungen unberührt: die Zahl steht im
	 * Griff. Sie hiess vom 2026-09-15 an `zaehler` und stand klein hinter dem
	 * Titel; jetzt steht sie wieder vor ihm und in seiner Grösse, weil alle fünf
	 * Zahlen der Seite gleich aussehen sollen (Entscheid Manuel).
	 *
	 * AD-14 verlangt, dass ein zugeklappter Abschnitt seine Lage nicht verbirgt —
	 * nicht, wie gross die Zahl ist und wo sie steht. Genau darum haben diese
	 * Zeilen beide Umbauten ohne Änderung ihrer Aussage überstanden.
	 */
	const griffTeile = [
		['es gibt kein Überblicksband mehr', !/ueberblick__|class="ueberblick"/.test(startseitenCode)],
		[
			'der Griff der Termine trägt die Zahl',
			/<span class="kopfzahl">\{data\.ueberblick\.frei\}<\/span>/.test(startseitenCode),
		],
		[
			'der Griff des Pools trägt die Zahl',
			/<span class="kopfzahl">\{data\.ueberblick\.offen\}<\/span>/.test(startseitenCode),
		],
		[
			'beide Griffe tragen bei null einen Satz statt einer Zahl',
			/\{#if data\.ueberblick\.frei === 0\}/.test(startseitenCode) &&
				/\{#if data\.ueberblick\.offen === 0\}/.test(startseitenCode),
		],
		[
			'die Überfälligkeit ist ein Zusatz im Griff, kein eigener Abschnitt',
			/<span class="kopffrist">/.test(startseitenCode) &&
				!/\{#if data\.ueberblick\.ueberfaellig > 0\}\s*<details/.test(startseitenCode),
		],
		[
			// Seit dem 2026-09-17: der Abschnitt mit den eigenen Zusagen ist selbst
			// ein Aufklapper, und ein zugeklappter darf seine Lage nicht verbergen —
			// also trägt auch sein Griff eine Zahl.
			'der Griff der eigenen Zusagen trägt die Zahl',
			/<span class="kopfzahl">\{data\.zusagen\.length\}<\/span>/.test(startseitenCode),
		],
		[
			'die Zeile zum Tränkeplan ist ein Verweis und kein Aufklapper',
			/<a class="plan-zeile" href=\{resolve\('\/traenkeplan'\)\}>/.test(startseitenCode) &&
				/\{#if data\.ueberblick\.unbesetzt > 0\}/.test(startseitenCode),
		],
	] as const;
	pruefen(
		'die Zahlen stehen in den Griffen der Abschnitte — kein Band, keine zweite Überschrift',
		fehlendeTeile(griffTeile).length === 0,
		`fehlt: ${fehlendeTeile(griffTeile).join(', ')}`
	);

	/*
	 * **Die Warnung an der Tränkeplan-Zeile.**
	 *
	 * Sie hängt an einer **eigenen** Zahl und nicht an einer Schwelle über
	 * `unbesetzt`: eine Lücke in vier Wochen ist Planung, eine diese Woche ist ein
	 * Loch, und die Zeile braucht beide Zahlen nebeneinander.
	 *
	 * Und sie trägt **Wort und Farbe**, nicht Farbe allein — DESIGN.md verbietet
	 * Farbe als einzigen Träger eines Zustands. Wer den Satz streicht und die
	 * Farbe behält, macht diese Zeile rot.
	 */
	const warnTeile = [
		[
			'die Warnung hängt an unbesetztBald',
			/\{#if data\.ueberblick\.unbesetztBald > 0\}/.test(startseitenCode),
		],
		[
			'sie trägt einen Satz und nicht nur eine Farbe',
			/<span class="plan-zeile__bald">\{zeileBald\(data\.ueberblick\.unbesetztBald\)\}<\/span>/.test(
				startseitenCode
			),
		],
		[
			// Seit dem 2026-09-17 `--overdue` und nicht mehr `--warn`: das Gold las
			// sich als Beige (Befund Manuel). Damit tragen die zwei dringenden
			// Zustände auf `/` dieselbe Farbe; unterschieden werden sie von ihren
			// Wörtern und ihren Blöcken, wie der Tokenblock es ohnehin sagt.
			'und steht in --overdue, dem Token des Dringenden',
			/\.plan-zeile__bald \{[^}]*color: var\(--overdue\);[^}]*\}/.test(startseitenCode),
		],
		[
			'die Gesamtzahl bleibt daneben stehen',
			/<span class="kopfzahl">\{data\.ueberblick\.unbesetzt\}<\/span>/.test(startseitenCode),
		],
	] as const;
	pruefen(
		'die Tränkeplan-Zeile warnt vor einer Lücke in den nächsten zwei Wochen',
		fehlendeTeile(warnTeile).length === 0,
		`fehlt: ${fehlendeTeile(warnTeile).join(', ')}`
	);

	/*
	 * **Die Beschreibung hängt am richtigen Kästchen**, und geprüft wird das je
	 * Formular und nicht über die Datei.
	 *
	 * Gemessen: schiebt man das `aria-describedby` vom abhaken- auf das
	 * wiederOeffnen-Kästchen, bleibt eine Suche über die ganze Datei grün — dort
	 * ist `istUeberfaellig` aber konstruktionsbedingt immer false (es enthält
	 * `!istErledigt`, und das Formular rendert nur bei `istErledigt`), das Attribut
	 * wird nie ausgegeben, und eine überfällige Aufgabe verliert ihre Beschreibung
	 * vollständig. Darum: im abhaken-Formular muss es stehen, im
	 * wiederOeffnen-Formular darf es nicht vorkommen.
	 */
	const abhakenFormular = formularMit(startseitenCode, 'abhaken');
	const wiederOeffnenFormular = formularMit(startseitenCode, 'wiederOeffnen');
	const beschreibungTeile = [
		[
			'beide Formularbereiche sind geschnitten',
			abhakenFormular !== '' && wiederOeffnenFormular !== '',
		],
		[
			'aria-describedby steht im Formular mit action="?/abhaken"',
			/aria-describedby=\{istUeberfaellig \? `frist-\$\{aufgabe\.id\}` : undefined\}/.test(
				abhakenFormular
			),
		],
		[
			'und kommt im wiederOeffnen-Formular nicht vor',
			wiederOeffnenFormular !== '' && !/aria-describedby/.test(wiederOeffnenFormular),
		],
	] as const;
	pruefen(
		'aria-describedby sitzt am abhaken-Kästchen und nirgends sonst',
		fehlendeTeile(beschreibungTeile).length === 0,
		`fehlt: ${fehlendeTeile(beschreibungTeile).join(', ')}`
	);

	/*
	 * **Die zweite Zeile steht unter dem Text, nicht über ihm** — und sie steht im
	 * Spaltencontainer.
	 *
	 * Gemessen: stellt man den `{#if istUeberfaellig}`-Block **vor** den
	 * Aufgabentext, bleibt jede Suche über die ganze Datei grün, und
	 * `seit N Wochen überfällig` steht über der Aufgabe. Behauptet wird darum die
	 * Reihenfolge **innerhalb** des geschnittenen Containers. Der erste `</div>`
	 * nach dem Container schliesst ihn auch: darin liegen nur ein <span> und ein
	 * <p>, kein weiteres <div>.
	 */
	/*
	 * **Gesucht wird ab der Poolzeile, nicht ab dem Dateianfang.** Seit dem
	 * Durchgang durch die Duplikate teilen sich die Zeile des Pools und die Zeile
	 * einer freien Einzelaufgabe denselben Spaltencontainer — dieselbe Rolle,
	 * dieselbe Klasse. Block 2 steht im Markup **vor** dem Pool, und eine Suche
	 * nach dem ersten Vorkommen fand darum den falschen: gemessen, die Behauptung
	 * wurde rot. Der Anker ist jetzt der each-Block des Pools, und damit sagt die
	 * Zeile, was sie meint.
	 */
	const poolAnker = startseitenCode.indexOf('{#each data.aufgaben as aufgabe');
	const spalteVon =
		poolAnker < 0 ? -1 : startseitenCode.indexOf('<div class="zeile__spalte">', poolAnker);
	const spalteBis = spalteVon < 0 ? -1 : startseitenCode.indexOf('</div>', spalteVon);
	const spaltenRumpf =
		spalteVon < 0 || spalteBis < 0 ? '' : startseitenCode.slice(spalteVon, spalteBis);
	const textStelle = spaltenRumpf.indexOf('<span class="zeile__aufgabe zeile__text"');
	const fristStelle = spaltenRumpf.indexOf('<p class="zeile__frist"');
	const reihenfolgeTeile = [
		['der each-Block des Pools ist gefunden', poolAnker >= 0],
		['der Spaltencontainer ist geschnitten', spaltenRumpf !== ''],
		['der Aufgabentext liegt darin', textStelle >= 0],
		['das <p> liegt darin und nicht daneben', fristStelle >= 0],
		[
			'und der Aufgabentext kommt vor dem <p>',
			textStelle >= 0 && fristStelle >= 0 && textStelle < fristStelle,
		],
	] as const;
	pruefen(
		'die Überfälligkeitszeile steht im Spaltencontainer unter dem Aufgabentext',
		fehlendeTeile(reihenfolgeTeile).length === 0,
		`fehlt: ${fehlendeTeile(reihenfolgeTeile).join(', ')}`
	);

	/*
	 * **Die Regel, die das „unter" überhaupt herstellt.** Ohne sie war der
	 * Spaltencontainer von keiner Behauptung berührt: nimmt man
	 * `flex-direction: column` heraus, steht die zweite Zeile wieder **neben** dem
	 * Text, und die Reihenfolgeprüfung darüber bleibt grün, weil sie den DOM und
	 * nicht das Layout liest.
	 */
	const spaltenRegel = regelRumpf(startseitenCode, '.zeile__spalte');
	const spaltenRegelTeile = [
		['die Regel .zeile__spalte steht im <style>', spaltenRegel !== ''],
		['sie ist ein Flexcontainer', /display: flex;/.test(spaltenRegel)],
		['in Spaltenrichtung', /flex-direction: column;/.test(spaltenRegel)],
		['mit gap aus --space-1', /gap: var\(--space-1\);/.test(spaltenRegel)],
		['und sie darf schrumpfen', /min-width: 0;/.test(spaltenRegel)],
	] as const;
	pruefen(
		'.zeile__spalte stellt die Spalte her — column, gap und min-width',
		fehlendeTeile(spaltenRegelTeile).length === 0,
		`fehlt: ${fehlendeTeile(spaltenRegelTeile).join(', ')}`
	);

	/*
	 * Die Gestaltung der zweiten Zeile. Der Fund der Regel ist der **erste**
	 * Punkt der Liste und nicht bloss eine Wache am Abzeichen-Punkt: bei
	 * umbenannter Klasse ist der Rumpf leer, jeder Regex darauf falsch, und die
	 * Meldung sagte sonst „die Farbe kommt aus --overdue fehlt", obwohl die Regel
	 * schlicht nicht gefunden wurde.
	 */
	const fristRegel = regelRumpf(startseitenCode, '.zeile__frist');
	const gestaltungsTeile = [
		['die Regel .zeile__frist steht im <style>', fristRegel !== ''],
		[
			'ein <p> mit Klasse und Id',
			/<p class="zeile__frist" id="frist-\{aufgabe\.id\}">/.test(startseitenCode),
		],
		[
			'der Satz steht wörtlich im Markup',
			/seit \{aufgabe\.wochenOffen\} Wochen überfällig/.test(startseitenCode),
		],
		['die Farbe kommt aus --overdue', /color: var\(--overdue\);/.test(fristRegel)],
		['die Grösse aus der meta-Rolle', /font-size: var\(--meta-size\);/.test(fristRegel)],
		[
			'kein Abzeichen: keine Fläche, kein Rahmen, kein Radius, kein Innenabstand',
			fristRegel !== '' && !/background|border|radius|padding/.test(fristRegel),
		],
		[
			// Über Zeilenumbrüche hinweg gelesen: seit die Blöcke in Aufklappern
			// stehen, ist das Markup eine Ebene tiefer, und Prettier bricht den
			// <span> samt seiner spitzen Klammern um. Eine Wache, die an der
			// Formatierung hängt, misst die falsche Sache.
			'und der Aufgabentext bleibt allein in #aufgabe-{id}',
			/<span class="zeile__aufgabe zeile__text" id="aufgabe-\{aufgabe\.id\}"\s*>\s*\{aufgabe\.text\}<\/span\s*>/.test(
				startseitenCode
			),
		],
	] as const;
	pruefen(
		'die zweite Zeile ist ein <p> in Lehmbraun, trägt den Text und liegt nicht im Namen des Kästchens',
		fehlendeTeile(gestaltungsTeile).length === 0,
		`fehlt: ${fehlendeTeile(gestaltungsTeile).join(', ')}`
	);

	// -----------------------------------------------------------------------
	// Die unsichtbaren Zeichen — Einträge 23 und 24, gelöst am 2026-08-29
	// -----------------------------------------------------------------------
	/*
	 * Zwei Lücken derselben Kette, über zwei Stories hinweg zurückgestellt und
	 * beide mit derselben Auflage: „gehört an beide Stellen zugleich."
	 *
	 * Eintrag 23: das Sieb entfernte U+200D bedingungslos und zerlegte damit jede
	 * Emoji-ZWJ-Folge — `👨‍🌾` wurde zu zwei Figuren. Die Zusage „unsichtbare
	 * Zeichen weg" traf ein sichtbares.
	 * Eintrag 24: ausser den fünf Nullbreiten-Zeichen kam **kein** weiteres
	 * unsichtbares Zeichen durch das Sieb.
	 *
	 * Gemessen wird an **beiden** Lesern zugleich: aufgabentextFalten und
	 * namePruefen. Das ist die eigentliche Zusage der zwei Einträge — eine Probe
	 * an nur einem der beiden bliebe grün, wenn das geteilte Modul wieder
	 * auseinanderfiele.
	 *
	 * Die Zeichen stehen als Escape-Folgen und nicht literal: ein unsichtbares
	 * Zeichen im Quelltext ist genau das Problem, um das es hier geht.
	 */
	const zeichenProben = [
		['U+00AD SOFT HYPHEN', 'Sil\u00ADbe', 'Silbe'],
		['U+180E MONGOLIAN VOWEL SEPARATOR', 'Beet\u180E25', 'Beet25'],
		['U+200B ZERO WIDTH SPACE', 'Beet\u200B25', 'Beet25'],
		['U+200C ZERO WIDTH NON-JOINER', 'Beet\u200C25', 'Beet25'],
		['U+200D allein zwischen Buchstaben', 'Beet\u200D25', 'Beet25'],
		['U+2060 WORD JOINER', 'Beet\u206025', 'Beet25'],
		['U+202E RIGHT-TO-LEFT OVERRIDE', '\u202EBeet 25', 'Beet 25'],
		['U+2066/U+2069 die Bidi-Isolate', '\u2066Beet 25\u2069', 'Beet 25'],
		['U+2800 BRAILLE PATTERN BLANK', 'Beet\u280025', 'Beet25'],
		['U+3164 HANGUL FILLER', 'Beet\u316425', 'Beet25'],
		['U+FFA0 HALFWIDTH HANGUL FILLER', 'Beet\uFFA025', 'Beet25'],
		['U+FEFF die Byte-Order-Mark', '\uFEFFBeet 25', 'Beet 25'],
		// Und die andere Richtung: ein Verbinder **innerhalb** einer Emoji-Folge
		// bleibt stehen, sonst zerfiele ein Glyph in zwei.
		['die ZWJ-Folge 👨‍🌾', '\u{1F468}\u200D\u{1F33E} giessen', '\u{1F468}\u200D\u{1F33E} giessen'],
		[
			'dieselbe Folge mit Hautton',
			'\u{1F469}\u{1F3FD}\u200D\u{1F33E} giessen',
			'\u{1F469}\u{1F3FD}\u200D\u{1F33E} giessen',
		],
		[
			'und eine mit Variationsselektor',
			'\u2764\uFE0F\u200D\u{1F525} Tunnel',
			'\u2764\uFE0F\u200D\u{1F525} Tunnel',
		],
	] as const;
	for (const [wie, eingabe, soll] of zeichenProben) {
		pruefenGleich(`aufgabentextFalten: ${wie}`, aufgabentextFalten(eingabe), soll);
		const geprueft = namePruefen(eingabe);
		pruefenGleich(
			`namePruefen: ${wie}`,
			'name' in geprueft ? geprueft.name : `abgewiesen: ${geprueft.fehler}`,
			soll
		);
	}

	/*
	 * Und der Fall, um den es beiden Einträgen wirklich ging: ein Text, der **nur**
	 * aus solchen Zeichen besteht, legt nichts an. Er sähe in der Liste aus wie
	 * eine leere Zeile mit einem Kästchen daneben, und es gibt keine Löschen- und
	 * keine Bearbeiten-Aktion, die ihn richtigstellte.
	 *
	 * U+2800 steht extra dabei: es ist ein **sichtbares** Zeichen ohne Punkte, und
	 * `trim()` sieht es nicht als Leerraum. Genau daran fiel die alte Kette.
	 */
	const nurUnsichtbar = '\u00AD\u2800\u3164\u200B\uFEFF\u2060\u202A\u2066\u2069';
	pruefenGleich(
		'ein Text aus lauter unsichtbaren Zeichen faltet auf leer',
		aufgabentextFalten(nurUnsichtbar),
		''
	);
	pruefenGleich(
		'zeilenErkennen wirft eine solche Zeile weg',
		zeilenErkennen(`Beet 25 jäten\n${nurUnsichtbar}\nTunnel lüften`).length,
		2
	);
	const nurUnsichtbarName = namePruefen(nurUnsichtbar);
	pruefenGleich(
		'und namePruefen weist einen solchen Namen ab',
		'fehler' in nurUnsichtbarName
			? nurUnsichtbarName.fehler
			: `angenommen als ${nurUnsichtbarName.name}`,
		NAME_FEHLT
	);

	// -----------------------------------------------------------------------
	// Drei Behauptungen über den Baum
	// -----------------------------------------------------------------------
	/*
	 * Alle drei laufen auf dem **kommentarfreien** Text. Der Grund steht in
	 * queries/tasks.ts und in schema.ts: die Docblocks dort nennen `is_overdue`,
	 * Cron und Hintergrundjob wörtlich, weil sie begründen, warum es sie nicht
	 * gibt — auf dem Rohtext wären die Behauptungen an dieser Begründung rot
	 * geworden.
	 *
	 * Gelesen wird src/, drizzle/ **und scripts/**. Das dritte ist keine
	 * Vollständigkeitsübung: der Importkommentar oben nennt genau dieses Skript
	 * als den Ort, an dem eine zweite 21 am leichtesten entsteht, und eine
	 * Baumsuche, die es auslässt, prüfte alles ausser der eigentlichen Gefahr.
	 */
	const baumdateien = (verzeichnis: string) =>
		existsSync(verzeichnis)
			? readdirSync(verzeichnis, { recursive: true, withFileTypes: true })
					.filter((eintrag) => eintrag.isFile())
					.map((eintrag) => join(eintrag.parentPath, eintrag.name))
			: [];
	const baum = [
		...baumdateien(join(wurzel, 'src')),
		...baumdateien(join(wurzel, 'drizzle')),
		...baumdateien(join(wurzel, 'scripts')),
	].map((datei) => ({
		pfad: datei.slice(wurzel.length),
		text: kommentarfrei(readFileSync(datei, 'utf8')),
	}));
	const ZEIT_MODUL = join('src', 'lib', 'zeit.ts');

	/*
	 * **Die Schwelle steht genau einmal**, und die Behauptung deckt beide Formen
	 * ab, in denen eine zweite entstehen könnte: eine zweite Deklaration der
	 * Konstante und ein nackter Ausdruck daneben. Die Spec-Zusage lautet „keine
	 * zweite 21 irgendwo", und ein `21 * 24 * 60 * 60` oder ein ausgerechnetes
	 * 1814400 in einer Route wäre genau das — von der Deklarationssuche allein
	 * aber unbemerkt. Beide Muster sind ausserhalb von zeit.ts verboten; in
	 * zeit.ts kommt seit dem Umschreiben auf `3 * WOCHE_SEKUNDEN` selbst keines
	 * davon mehr vor.
	 */
	const SCHWELLE_ROH = /21\s*\*\s*24\s*\*\s*60\s*\*\s*60|\b1814400\b|3\s*\*\s*WOCHE_SEKUNDEN/;
	const schwelleTeile = [
		[
			'genau eine Deklaration, und zwar in src/lib/zeit.ts',
			baum
				.filter((datei) => /UEBERFAELLIG_SEKUNDEN\s*=/.test(datei.text))
				.map((datei) => datei.pfad)
				.join(', ') === ZEIT_MODUL,
		],
		[
			'kein nackter 21-Tage-Ausdruck ausserhalb von zeit.ts',
			!baum.some((datei) => datei.pfad !== ZEIT_MODUL && SCHWELLE_ROH.test(datei.text)),
		],
		['und der Baum wurde wirklich gelesen', baum.length > 30],
	] as const;
	pruefen(
		'die Schwelle steht in src/, drizzle/ und scripts/ genau einmal — als Konstante und als Zahl',
		fehlendeTeile(schwelleTeile).length === 0,
		`verletzt: ${fehlendeTeile(schwelleTeile).join(', ')}`
	);

	/*
	 * **Keine Überfälligkeitsspalte** — und die Behauptung ist genau so weit
	 * gefasst, wie sie tragen kann. Gesucht wird in der Schemadatei und in der
	 * Migrationskette, nicht im ganzen Baum: `--overdue` ist ein Farbtoken in
	 * src/app.html und `var(--overdue)` steht in der Komponente, eine Suche nach
	 * `overdue` über src/ wäre also von der richtigen Lösung rot. Mitgesucht wird
	 * die deutsche Benennung, weil eine Spalte `ueberfaellig_seit` dieselbe zweite
	 * Wahrheit wäre wie ein englisches is_overdue.
	 */
	const SPALTENVERBOT = /is_?overdue|overdue|ueberfaellig|überfällig/i;
	const schemadateien = baum.filter(
		(datei) =>
			datei.pfad === join('src', 'lib', 'server', 'db', 'schema.ts') || datei.pfad.endsWith('.sql')
	);
	const spaltenTeile = [
		['Schema und Migrationen sind gelesen', schemadateien.length >= 4],
		[
			'keine Spalte, die Überfälligkeit speichert',
			!schemadateien.some((datei) => SPALTENVERBOT.test(datei.text)),
		],
	] as const;
	pruefen(
		'weder das Schema noch die Migrationskette kennt eine Überfälligkeitsspalte',
		fehlendeTeile(spaltenTeile).length === 0,
		`verletzt: ${fehlendeTeile(spaltenTeile).join(', ')}`
	);

	/*
	 * **Kein Timer zieht die Zahl nach.** Die Zusage nennt keinen bestimmten
	 * Aufruf, sondern jeden Weg, auf dem die Wochenzahl sich ohne Ladevorgang
	 * ändern könnte — `setInterval` ist nur der naheliegendste. Gesucht wird
	 * darum in src/ nach allen fünf Terminplanern, die eine Browser- oder
	 * Node-Umgebung anbietet; scripts/ ist ausgenommen, weil ein Prüfskript
	 * legitim warten dürfte und die Zusage über die Anwendung spricht.
	 */
	const TERMINPLANER = /setInterval|setTimeout|setImmediate|requestAnimationFrame|queueMicrotask/;
	const anwendung = baum.filter((datei) => datei.pfad.startsWith(join('src', '')));
	const timerTeile = [
		['src/ ist gelesen', anwendung.length > 20],
		[
			'kein Terminplaner in der Anwendung',
			!anwendung.some((datei) => TERMINPLANER.test(datei.text)),
		],
	] as const;
	pruefen(
		'kein Timer in src/ zieht die Wochenzahl nach — sie entsteht allein in der load',
		fehlendeTeile(timerTeile).length === 0,
		`verletzt: ${fehlendeTeile(timerTeile).join(', ')}`
	);
	// -----------------------------------------------------------------------
	// Die Nacharbeit aus den Retrospektiven zu Epic 1 und 2
	// -----------------------------------------------------------------------
	/*
	 * Vier Behauptungen über Zusammengelegtes.
	 *
	 * Sie prüfen kein Verhalten, sondern eine **Zahl**: wie oft dieselbe Sache im
	 * Baum steht. Das ist ungewöhnlich für dieses Skript und hier der Punkt. Die
	 * Retrospektive zu Epic 2 hat die Drift nicht gefunden, weil etwas kaputt war,
	 * sondern weil jemand zwei Seiten nebeneinandergelegt und gezählt hat — und
	 * genau deshalb ist sie zwei Epics lang gewachsen: von drei Kopien auf vier,
	 * von drei abweisen-Formen auf vier. Epic 3 bringt zwei weitere Seiten mit;
	 * ohne eine Zahl, die rot wird, stünden dort acht und sechs.
	 *
	 * Gelesen wird kommentarfrei. Die Begründungen zu dieser Nacharbeit nennen die
	 * alten Formen wörtlich — auf dem Rohtext wären die Behauptungen an ihrer
	 * eigenen Begründung rot geworden.
	 */
	const quelltext = (...teile: string[]) =>
		kommentarfrei(readFileSync(join(wurzel, ...teile), 'utf8'));
	/*
	 * Die Seite `/traenkeplan` steht **hinten** und nicht in alphabetischer
	 * Ordnung, und das
	 * ist kein Versehen: die Behauptungen darunter greifen /verwaltung über den
	 * Index `[3]`. Eine neue Seite vorn hinein zu schieben verschöbe jene
	 * stillschweigend auf /monatsplan, und sie blieben grün, während sie die
	 * falsche Datei läsen. Anhängen ist die einzige Reihenfolge, die das nicht
	 * kann. Story 3.2 hängt /einzelaufgaben ebenso hinten an.
	 */
	const seitenServer = [
		['/', quelltext('src', 'routes', '+page.server.ts')],
		['/aufgabe', quelltext('src', 'routes', 'aufgabe', '+page.server.ts')],
		['/monatsplan', quelltext('src', 'routes', 'monatsplan', '+page.server.ts')],
		['/verwaltung', quelltext('src', 'routes', 'verwaltung', '+page.server.ts')],
		['/traenkeplan', quelltext('src', 'routes', 'traenkeplan', '+page.server.ts')],
		['/einzelaufgabe', quelltext('src', 'routes', 'einzelaufgabe', '+page.server.ts')],
		['/wissen', quelltext('src', 'routes', 'wissen', '+page.server.ts')],
		['/wissen/[id]', quelltext('src', 'routes', 'wissen', '[id]', '+page.server.ts')],
	] as const;
	/*
	 * **Die Seite /einzelaufgaben steht in keiner der zwei Listen**, und das ist
	 * keine Auslassung: die Listen führen die Seiten mit einem Formular. Jene Seite hat
	 * keines — sie liest nur —, und die zwei Behauptungen darüber (jede Seite
	 * zieht `abweisen` aus dem Modul, jeder Rückruf fängt einen Wurf ab) hätten
	 * dort nichts zu greifen. Dass sie wirklich keines hat, hält der Story-3.2-
	 * Block weiter unten fest.
	 *
	 * Die zwei Wissen-Seiten stehen seit Story 4.1 drin, und der Review
	 * dieser Story hat sie gefunden: sie waren zuerst nicht eingetragen. Beide
	 * haben ein Formular und beide rufen `abweisen` — sie fielen damit aus genau
	 * den zwei geteilten Behauptungen heraus, die für Seiten dieser Art da sind,
	 * und ihr eigener Prüfblock weiter unten hätte das nicht bemerkt. Das ist die
	 * Klasse, gegen die diese Listen stehen: eine Story prüft, was sie gebaut hat,
	 * und übersieht, wovon sie Teil geworden ist. Angehängt und nicht einsortiert,
	 * aus dem Grund im Block darüber.
	 */
	const seitenKomponenten = [
		['/', quelltext('src', 'routes', '+page.svelte')],
		['/aufgabe', quelltext('src', 'routes', 'aufgabe', '+page.svelte')],
		['/monatsplan', quelltext('src', 'routes', 'monatsplan', '+page.svelte')],
		['/verwaltung', quelltext('src', 'routes', 'verwaltung', '+page.svelte')],
		['/traenkeplan', quelltext('src', 'routes', 'traenkeplan', '+page.svelte')],
		['/einzelaufgabe', quelltext('src', 'routes', 'einzelaufgabe', '+page.svelte')],
		['/wissen', quelltext('src', 'routes', 'wissen', '+page.svelte')],
		['/wissen/[id]', quelltext('src', 'routes', 'wissen', '[id]', '+page.svelte')],
	] as const;

	/*
	 * **`abweisen` hat eine Form — das prüft seit dem 2026-08-30 Gate-Regel 16.**
	 *
	 * Hier standen drei Behauptungen: das Modul trägt die Form, keine Seite
	 * erklärt eine eigene, alle ziehen sie aus dem Modul. Die zweite und dritte
	 * liefen über die von Hand geführte Liste `seitenServer`, und genau daran
	 * sind sie einmal gescheitert: Story 4.1 baute `/wissen` und `/wissen/[id]`
	 * mit je einem Formular, trug sie nicht ein, und beide fielen aus der Prüfung
	 * heraus. Der Review der Story hat es gefunden, die Story nicht. Die
	 * Beschriftung sagte dazu „alle acht" — eine Zahl von Hand über einer Liste
	 * von Hand.
	 *
	 * Umgezogen nach dem Entscheid A3 der Retrospektive Epic 3: Regeln über den
	 * Quelltext sind Lint und gehören ins Tor, wo sie nummeriert sind und jede
	 * eine Fehlerprobe trägt; Verhalten bleibt hier. Regel 16 leitet die Seiten
	 * aus dem Verzeichnisbaum ab — eine neue Seite mit Formular ist vom ersten
	 * Tag an gedeckt, ohne dass jemand eine Liste pflegt. Vier Fehlerproben,
	 * drei davon einzeln rot gesehen (eigenes `abweisen`, fehlender Import,
	 * umbenannter Export im Modul).
	 *
	 * `seitenServer` bleibt bestehen: die Liste trägt weiter die Behauptungen,
	 * die eine **bestimmte** Seite meinen und über ihren Index greifen.
	 */

	/*
	 * **Die Namensregel hat eine Wurfstelle und drei Leser.**
	 *
	 * Der Nachweis, dass eine Mutation an der Regel alle drei zugleich rot macht,
	 * liegt in den ausgeführten Behauptungen: aufnehmen, umbenennen und
	 * create-admin werfen dieselben zwei Sätze und dieselbe Grenze. Diese Zeile
	 * hält die Bedingung fest, unter der das so bleibt — dass keiner der drei sich
	 * eine eigene Kopie zurückholt. Ohne sie liefe die Drift zurück, die
	 * scripts/create-admin.ts bis Story 3.0.1 vorgeführt hat: eine zweite Kette,
	 * die einen Namen durchliess, den die Oberfläche abwies.
	 *
	 * Gelesen wird kommentarfrei — die drei Dateien erklären an genau diesen
	 * Stellen wörtlich, was dort früher stand.
	 */
	const NAMENSMODUL = /import \{[^}]*namePruefen[^}]*\} from '[^']*\/mitgliedsname\.ts';/;
	const verwaltungServer = seitenServer[3][1];
	const adminSkript = quelltext('scripts', 'create-admin.ts');
	const namensregelTeile = [
		[
			'die Regel steht in src/lib/mitgliedsname.ts',
			/export function namePruefen\(/.test(quelltext('src', 'lib', 'mitgliedsname.ts')),
		],
		[
			/*
			 * Deklaration in **beiden** Formen. `function namePruefen` allein liesse
			 * eine Kopie als Pfeilfunktion durch — `const namePruefen = (…) => …` —,
			 * und genau die schriebe jemand hin, der sich die Regel „schnell nach
			 * nebenan holt". Gezählt wird auf dem kommentarfreien Baum: die
			 * Begründungen in mitgliedsname.ts, in der Route und im Admin-Skript
			 * nennen den alten Zustand wörtlich.
			 */
			'genau eine Deklaration im ganzen Baum, als Funktion wie als Pfeil',
			baum.filter((datei) => /(?:function|const)\s+namePruefen\s*[(=<]/.test(datei.text)).length ===
				1,
		],
		[
			'/verwaltung zieht sie aus dem Modul und ruft sie in beiden actions',
			NAMENSMODUL.test(verwaltungServer) &&
				// `\b`, seit es kurznamePruefen gibt (2026-10-26): ohne die Wortgrenze
				// zählte der Ausdruck dessen zwei Aufrufe als Namensprüfungen mit.
				(verwaltungServer.match(/\bnamePruefen\(/g) ?? []).length === 2,
		],
		[
			'scripts/create-admin.ts zieht sie aus dem Modul, statt selbst zu falten',
			NAMENSMODUL.test(adminSkript) && !/\.replace\(/.test(adminSkript),
		],
		[
			'und die Grenze steht nur dort — keine zweite Deklaration',
			baum.filter((datei) => /NAME_HOECHSTLAENGE = \d+/.test(datei.text)).length === 1,
		],
		[
			/*
			 * **Keine nackte 80 im Markup.** Das maxlength beider Namensfelder auf
			 * /verwaltung kommt über data.namensgrenze aus derselben Konstante. Ein
			 * Literal dort wäre dieselbe Driftklasse, gegen die dieses Modul gebaut
			 * wurde, nur eine Schicht höher: ein Feld, das bei 80 abschneidet,
			 * während die Regel 100 zuliesse — oder umgekehrt eine Regel, die
			 * abweist, was das Feld noch zulässt.
			 */
			'und kein Namensfeld trägt sie als Literal',
			!/maxlength="\d+"/.test(seitenKomponenten[3][1]) &&
				(seitenKomponenten[3][1].match(/maxlength=\{data\.namensgrenze\}/g) ?? []).length === 2,
		],
	] as const;
	pruefen(
		'die Namensregel hat eine Wurfstelle und drei Leser, nicht drei Kopien',
		fehlendeTeile(namensregelTeile).length === 0,
		`verletzt: ${fehlendeTeile(namensregelTeile).join(', ')}`
	);

	/*
	 * **Die Wache über die geteilten Gestaltungsrollen ist am 2026-08-30 nach
	 * `gate.mjs` gezogen — Regel 14.**
	 *
	 * Hier stand bis dahin eine von Hand geführte Liste von zwanzig Rollennamen,
	 * jede mit ihrem Regex. Die Liste war das Problem: sie musste kuratiert
	 * werden, und `.hinweis--ziffern` fehlte darin von seiner Entstehung bis zu
	 * dem Review, der es fand. Sie prüfte ausserdem **Namen** und nicht
	 * **Regeln** — eine Seite, die dieselbe Rolle unter neuem Namen zurück in
	 * ihren Style-Block schreibt, kam grün durch (Retro-Befund R4).
	 *
	 * Regel 14 führt keine Liste. Sie leitet aus dem Stilblatt selbst ab, prüft
	 * Regelkörper statt Namen und deckt zusätzlich den Zwilling **innerhalb** des
	 * Blatts, den eine Wache, die Dateien zählt, prinzipiell nicht sehen kann.
	 * Vier Fehlerproben belegen, dass sie beisst.
	 *
	 * Der Entscheid dahinter steht in ARCHITECTURE-SPINE.md unter *Prüfwerkzeug*:
	 * Regeln über den Quelltext sind Lint und gehören ins Tor; was hier bleibt,
	 * prüft Verhalten.
	 */
	const unterSrc = baum.filter((datei) => datei.pfad.startsWith(join('src', '')));

	/*
	 * **Die zwei Zeilenformulare sind dieselbe Form — behauptet, nicht gehofft.**
	 *
	 * Story 3.0.1 baute das Umbenennen je Mitgliedszeile, Story 3.1 das Besetzen
	 * je Wochenzeile, nach derselben Vorlage. Die Retrospektive Epic 3 fand die
	 * Kopie an dieser Nahtstelle: drei byte-gleiche Regelpaare und dieselbe
	 * Logik, ohne dass irgendetwas die zwei zusammenhielt.
	 *
	 * Die Hülle ist seither geteilt (`.zeilenform`, im geteilten Stilblatt und
	 * dort bewacht). Das `<form>` **darin** kann es nicht sein: es trägt ein
	 * literales `action="?/name"`, und Gate-Regel 11 leitet die Route aus dem
	 * Verzeichnis der Datei ab — eine Komponente hätte keins. Was die zwei
	 * darum zusammenhält, ist diese Zeile: beide tragen dieselben fünf
	 * Eigenschaften, und eine dritte Zeilenart, die eine davon vergisst, wird rot.
	 */
	const zeilenformSeiten = [
		['/verwaltung', quelltext('src', 'routes', 'verwaltung', '+page.svelte')],
		['/traenkeplan', quelltext('src', 'routes', 'traenkeplan', '+page.svelte')],
	] as const;
	const zeilenformTeile = zeilenformSeiten.flatMap(([name, text]) => {
		const rumpf = /<details class="zeilenform"[\s\S]*?<\/details>/.exec(text)?.[0] ?? '';
		return [
			[`${name}: die Hülle ist geschnitten`, rumpf !== ''],
			[
				`${name}: sie klappt bei einem Fehler dieser Zeile auf`,
				/<details class="zeilenform" open=\{fehlerHier\}>/.test(rumpf),
			],
			[
				`${name}: der Griff nennt sich selbst und dann die Zeile`,
				/<summary[\s\S]*?aria-labelledby="[a-z-]+-griff-\{[a-zA-Z.]+\} [a-z-]+-\{[a-zA-Z.]+\}"/.test(
					rumpf
				),
			],
			[
				`${name}: das Formular ist ein POST mit literalem action`,
				/method="POST"/.test(rumpf) && /action="\?\/[a-zA-Z]+"/.test(rumpf),
			],
			[`${name}: und es fährt über use:enhance`, /use:enhance=\{versand\}/.test(rumpf)],
			/*
			 * **Und beide benutzen die geteilten Klassen wirklich.** Ohne diese zwei
			 * Zeilen liesse sich eine Seite still wieder eigene Namen zulegen: die
			 * Wache über das Stilblatt zählt nur, dass `.zeilenform__griff` dort
			 * genau einmal steht — nicht, dass jemand sie anfasst. Gemessen: eine
			 * zurückgedrehte Klasse in `/traenkeplan` kam grün durch.
			 */
			[`${name}: der Griff trägt die geteilte Klasse`, /class="zeilenform__griff"/.test(rumpf)],
			[`${name}: der Rumpf trägt die geteilte Klasse`, /class="zeilenform__formular"/.test(rumpf)],
		] as const;
	});
	pruefen(
		'die zwei aufklappbaren Zeilenformulare tragen dieselbe Form',
		fehlendeTeile(zeilenformTeile).length === 0,
		`verletzt: ${fehlendeTeile(zeilenformTeile).join(', ')}`
	);

	/*
	 * Die Zeichenklasse steht **genau einmal** im Baum. Ohne diese Zeile könnte
	 * eine der zwei Regeln sich wieder eine eigene Kopie zulegen, und die Proben
	 * oben blieben grün, bis jemand die eine Kopie anfasst und die andere nicht —
	 * genau die Drift, gegen die die Einträge 23 und 24 zwei Stories lang
	 * anschrieben.
	 */
	const ZEICHEN_MODUL = join('src', 'lib', 'unsichtbar.ts');
	/*
	 * Gesucht wird **nur unter src/**, anders als bei der Überfälligkeitsschwelle
	 * weiter unten. Der Unterschied ist keine Nachlässigkeit: dieses Skript trägt
	 * dieselben Escape-Folgen als **Eingaben** seiner Proben oben, und das ist
	 * genau richtig so. Eine Suche über scripts/ fände die Proben und wäre damit
	 * eine Behauptung, die sich an der eigenen Vorbereitung stösst.
	 */
	const zeichenTraeger = baum
		.filter((datei) => datei.pfad.startsWith(join('src', '')))
		.filter((datei) => /\\u200B|\\u2800|\\u3164/.test(datei.text))
		.map((datei) => datei.pfad);
	pruefen(
		'die Liste der unsichtbaren Zeichen steht genau einmal — im geteilten Modul',
		zeichenTraeger.length === 1 && zeichenTraeger[0].endsWith(ZEICHEN_MODUL),
		`gefunden in: ${zeichenTraeger.join(', ') || 'nirgends'}`
	);

	// -----------------------------------------------------------------------
	// Jede gerenderte Route gehört zu einem Eintrag der Navigationsleiste
	// -----------------------------------------------------------------------
	/*
	 * Eintrag 28 der zurückgestellten Arbeit, gelöst am 2026-08-29: /aufgabe,
	 * /monatsplan und /verwaltung gehören zu einem Ziel, ohne unter dessen Pfad
	 * zu liegen, und trugen darum **keine** Markierung.
	 *
	 * Diese Behauptung prüft nicht die Zuordnung — die ist eine
	 * Gestaltungsentscheidung und steht begründet in der Komponente. Sie prüft
	 * die **Vollständigkeit**: dass keine gerenderte Route durch das Raster
	 * fällt. Genau das ist die Klasse des Fehlers, den es zu wiederholen gäbe —
	 * Story 3.2 legt zwei neue Routen an, und ohne diese Zeile fiele erst in der
	 * Handprüfung auf, dass die Leiste dort wieder schweigt.
	 *
	 * Die Routen kommen aus dem **Baum** und nicht aus einer Liste im Skript: ein
	 * zweites Verzeichnis der Routen wäre die zweite Wahrheit, die still
	 * veraltet. Gesucht wird nach +page.svelte, also nach dem, was jemand
	 * wirklich zu sehen bekommt; /i/[token] ist ein +server.ts und rendert
	 * nichts.
	 */
	const ROUTEN_WURZEL = join(wurzel, 'src', 'routes');
	const gerenderteRouten = baumdateien(ROUTEN_WURZEL)
		.filter((datei) => datei.endsWith('+page.svelte'))
		.map((datei) => {
			const rest = datei.slice(ROUTEN_WURZEL.length).replace(/\+page\.svelte$/, '');
			const pfad = rest.replace(/\/$/, '');
			return pfad === '' ? '/' : pfad;
		})
		.sort();

	const navCode = readFileSync(join(wurzel, 'src', 'lib', 'components', 'NavBar.svelte'), 'utf8');
	/*
	 * Gelesen wird der **Rumpf des ziele-Arrays** und nicht die ganze Datei: der
	 * Docblock darüber nennt /aufgabe, /monatsplan und /verwaltung wörtlich, und
	 * eine Suche über den Rohtext erfüllte sich an der eigenen Begründung.
	 */
	const zieleVon = navCode.indexOf('const ziele = [');
	const zieleBis = zieleVon < 0 ? -1 : navCode.indexOf('];', zieleVon);
	const zieleRumpf = zieleVon < 0 || zieleBis < 0 ? '' : navCode.slice(zieleVon, zieleBis);
	const genannteRouten = [...zieleRumpf.matchAll(/'(\/[^']*)'/g)].map((treffer) => treffer[1]);

	const navTeile = [
		['der Rumpf des ziele-Arrays ist geschnitten', zieleRumpf !== ''],
		['die Leiste kennt vier Ziele', (zieleRumpf.match(/beschriftung:/g) ?? []).length === 4],
	] as const;
	/*
	 * **Diese eine Zeile trägt jetzt beide Aussagen** — genau einer, und
	 * mindestens einer.
	 *
	 * Bis Story 4.1 stand daneben eine zweite, schärfere und darum falsche: jede
	 * gerenderte Route musste im `ziele`-Literal **wörtlich** vorkommen. Das ging
	 * gut, solange jede Route entweder selbst ein Ziel war oder aus einem anderen
	 * Zweig des Baums kam. Story 4.1 legt mit der Einzelansicht eines Blatts die
	 * erste Route an, die **unter** dem Pfad ihres Ziels liegt — die Leiste
	 * markiert sie über die Segmentgrenze und braucht keinen Eintrag. Jene Fassung
	 * hätte sie als Waise gemeldet und einen Eintrag verlangt, der die Zuordnung
	 * verdoppelt hätte.
	 *
	 * Der erste Ersatz war eine eigene Waisen-Behauptung daneben. Der Review zu
	 * Story 4.1 hat sie als **überflüssig** entlarvt, und zwar zu Recht: `zahl !==
	 * 1` fängt die Null schon mit, und zwei Zeilen für dieselbe Aussage sind eine
	 * Wache, die man beim nächsten Umbau halb stehen lässt. Der Fall aus Eintrag
	 * 28 der zurückgestellten Arbeit — eine neue Formularroute in einem eigenen
	 * Zweig, die niemand einträgt — fällt hier weiterhin, mit `zahl === 0`.
	 *
	 * **Genau ein** Eintrag je Route und nicht bloss mindestens einer. Story 3.2
	 * legt mit /einzelaufgabe und /einzelaufgaben zwei Pfade an, die sich um
	 * einen Buchstaben unterscheiden; griffe der Vergleich an der Segmentgrenze
	 * daneben, gehörte einer von beiden zu zwei Einträgen, und die Leiste
	 * markierte zwei Ziele zugleich. Die Zuordnung ist eine
	 * Gestaltungsentscheidung — dass sie **eindeutig** ist, ist es nicht.
	 *
	 * **Die Regel wird ausgeführt und nicht gezählt.** Eine erste Fassung suchte
	 * bloss nach zweimal derselben Zeichenkette im `ziele`-Literal; das hätte
	 * einen Tippfehler gefunden, aber nie eine Segmentgrenzen-Verwechslung — und
	 * genau die nennt der Kommentar in der Komponente als ihren Zweck. Der
	 * Vergleich steht hier darum nachgebildet, und die Einträge werden einzeln
	 * geschnitten: ein Ziel beansprucht eine Route, wenn sein eigener Pfad oder
	 * einer seiner zugehörigen sie trifft.
	 *
	 * Die Nachbildung ist der Preis: sie kann von der Komponente abdriften. Die
	 * Zeile darunter hält beide Fassungen zusammen, indem sie den Ausdruck dort
	 * festnagelt.
	 */
	const trifftHier = (pfad: string, href: string): boolean =>
		pfad === href || (href !== '/' && pfad.startsWith(`${href}/`));
	const eintraege = zieleRumpf
		.split(/\bhref:/)
		.slice(1)
		.map((teil) => [...teil.matchAll(/'(\/[^']*)'/g)].map((treffer) => treffer[1] ?? ''));
	const mehrdeutig = gerenderteRouten
		.map((route) => ({
			route,
			zahl: eintraege.filter((pfade) => pfade.some((pfad) => trifftHier(route, pfad))).length,
		}))
		.filter(({ zahl }) => zahl !== 1);
	pruefen(
		'jede gerenderte Route wird von genau einem Eintrag beansprucht — nicht von zweien und nicht von keinem',
		eintraege.length === 4 && mehrdeutig.length === 0,
		`${eintraege.length} Einträge geschnitten; mehrdeutig: ${mehrdeutig
			.map(({ route, zahl }) => `${route} von ${zahl}`)
			.join(', ')}`
	);
	pruefen(
		'und der Vergleich in der Komponente ist der hier nachgebildete',
		/pfad === href \|\| \(href !== '\/' && pfad\.startsWith\(`\$\{href\}\/`\)\)/.test(navCode),
		(/const trifft =[\s\S]{0,200}/.exec(navCode) ?? [''])[0]
	);
	pruefen(
		'der Rumpf des ziele-Arrays ist geschnitten und trägt vier Ziele',
		fehlendeTeile(navTeile).length === 0,
		`verletzt: ${fehlendeTeile(navTeile).join(', ')} — genannt: ${genannteRouten.join(', ')}`
	);

	/*
	 * Und die zwei Aussagen, die aria-current trägt. `page` heisst „das hier ist
	 * die angezeigte Seite", `true` heisst „das hier ist der laufende Eintrag" —
	 * auf /aufgabe wäre ein `page` am Eintrag `Aufgaben` eine Falschaussage.
	 * Ohne diese Zeile bliebe die Prüfliste grün, wenn jemand beide Fälle auf
	 * `page` zusammenzöge, und die Unterscheidung wäre still weg.
	 */
	const ariaTeile = [
		[
			'die Marke kommt aus einer Funktion und nicht aus einem Ausdruck im Markup',
			/aria-current=\{aktivMarke\(ziel\)\}/.test(navCode),
		],
		['die eigene Seite trägt page', /return 'page';/.test(navCode)],
		['der Abschnitt trägt true', /\? 'true' : undefined/.test(navCode)],
	] as const;
	pruefen(
		'aria-current unterscheidet die angezeigte Seite vom laufenden Abschnitt',
		fehlendeTeile(ariaTeile).length === 0,
		`fehlt: ${fehlendeTeile(ariaTeile).join(', ')}`
	);

	/*
	 * **Jeder use:enhance-Rückruf fängt einen Wurf ab — das prüft seit dem
	 * 2026-08-30 Gate-Regel 17.**
	 *
	 * Hier stand die Wache über die von Hand geführte Liste `seitenKomponenten`,
	 * davor ein `rueckrufe.length >= 10`: eine **Untergrenze**, während die
	 * Beschriftung „alle" sagte. Ein gelöschter Rückruf wäre nicht aufgefallen,
	 * und eine neue Seite mit Formular fiel aus der Liste heraus — Story 4.1 hat
	 * das mit beiden Wissen-Seiten vorgeführt.
	 *
	 * Umgezogen nach dem Entscheid A3 der Retrospektive Epic 3, zusammen mit
	 * Regel 16 (Aktionspunkt 57). Regel 17 leitet die Seiten aus dem
	 * Verzeichnisbaum ab und führt gar keine Zahl: was gefunden wird, wird
	 * geprüft. Beim Umzug ist dabei ein offener Posten aus `deferred-work.md`
	 * mit erledigt worden — der Parameterkopf wird jetzt **geklammert** gelesen
	 * statt mit `[^)]*`, das an der ersten schliessenden Klammer im Kopf abbrach
	 * und den Rückruf still aus der Zählung fallen liess. Gemessen: am selben
	 * Kopf findet das alte Muster null Rückrufe und die neue Lesung einen.
	 *
	 * Vier Fehlerproben, drei davon einzeln rot gesehen; dazu am echten Baum der
	 * dritte Rückruf auf `/`, den die zwei anderen früher gedeckt haben.
	 */

	/*
	 * Der Feldfehler auf /verwaltung, wortgleich zur Behauptung über
	 * /monatsplan weiter oben — das war der Sinn des Retro-Postens: dieselbe
	 * Bauform an beiden Stellen, und beide gemessen.
	 */
	const verwaltungCode = seitenKomponenten[3][1];

	/*
	 * **Die Verdrahtung des Umbenennen-Formulars**, aus demselben Grund wie die
	 * gleichnamige Behauptung über /aufgabe: die ausgeführten Behauptungen bauen
	 * ihr FormData selbst und blieben grün, wenn das Feld im Markup anders hiesse
	 * oder das versteckte mitgliedId fehlte. Im Browser endete dann jedes
	 * Umbenennen mit „Ohne Namen geht es nicht" beziehungsweise mit dem Satz über
	 * das nicht ansprechbare Mitglied — und keine Zeile dieser Liste würde rot.
	 *
	 * `action` steht als **Literal** und nicht in einer Variablen (AD-9); dass
	 * der Name auf eine wirklich vorhandene action zeigt, prüft Regel 11 von
	 * scripts/gate.mjs.
	 *
	 * Der geschnittene Bereich ist das Formular selbst und nicht die ganze Datei:
	 * `name="mitgliedId"` steht auch in den zwei anderen Formularen der Seite,
	 * und eine Suche über alles bliebe grün, wenn ausgerechnet hier das
	 * versteckte Feld fehlte.
	 */
	/*
	 * Der geschnittene Bereich beginnt am **<details>** und nicht am `<form>` oder
	 * gar am `action`-Attribut. Zwei Zusagen stehen vor dem Attribut, und beide
	 * gehören zur Bedienbarkeit ohne JavaScript: `method="POST"` — ohne es fiele
	 * das Formular still auf GET zurück, die Umbenennung liefe ins Leere und die
	 * abgeschickten Werte stünden in der Adresszeile — und das `open` am
	 * <details>, das die abgewiesene Zeile aufgeklappt lässt.
	 */
	const verwaltungGlatt = verwaltungCode.replace(/\s+/g, ' ');
	const umbenennenVon = verwaltungCode.indexOf('<details class="zeilenform"');
	const umbenennenBis = verwaltungCode.indexOf('</form>', umbenennenVon);
	const umbenennenFormular =
		umbenennenVon < 0 || umbenennenBis < 0
			? ''
			: verwaltungCode.slice(umbenennenVon, umbenennenBis).replace(/\s+/g, ' ');
	const umbenennenTeile = [
		['das Formular ist da', umbenennenFormular !== ''],
		[
			/*
			 * **Das <details> klappt am Fehlschlag dieser Zeile auf.** Ohne `open`
			 * liefert der Server nach einer Abweisung ein zugeklapptes Formular: die
			 * verworfene Eingabe, die Kante am Feld und das Ziel des Fokusgriffs sind
			 * im Dokument, aber verborgen — und ohne JavaScript gibt es nichts, was
			 * es nachträglich aufklappte. Gemessen: diese Mutation lief zuerst grün
			 * durch die ganze Kette, weil der Schnitt am <form> begann. Am
			 * **ausgelieferten** HTML misst sie scripts/smoke-http.ts.
			 */
			'open={fehlerHier} — die abgewiesene Zeile bleibt offen',
			/<details class="zeilenform" open=\{fehlerHier\}>/.test(umbenennenFormular),
		],
		['method="POST"', /<form\b[^>]*\bmethod="POST"/.test(umbenennenFormular)],
		['action="?/umbenennen" als Literal', /action="\?\/umbenennen"/.test(umbenennenFormular)],
		['use:enhance={versand}', /use:enhance=\{versand\}/.test(umbenennenFormular)],
		[
			'das versteckte mitgliedId trägt die Id der Zeile',
			/<input type="hidden" name="mitgliedId" value=\{mitglied\.id\} \/>/.test(umbenennenFormular),
		],
		['das Feld heisst neuerName', /<input\b[^>]*\bname="neuerName"/.test(umbenennenFormular)],
		[
			/*
			 * Die value-Bindung, Vorbild `value={eingabe}` auf /aufgabe. Ohne sie ist
			 * die verworfene Eingabe nach einem Fehlschlag fort und das Feld zeigt
			 * wieder den alten Namen — wer sich vertippt hat, tippt alles neu.
			 */
			'value hängt am Fehlschlag und fällt sonst auf den Namen der Zeile',
			/value=\{fehlerHier \? neuerNameEingabe : mitglied\.name\}/.test(umbenennenFormular),
		],
		[
			/*
			 * Seit dem 2026-10-26 trägt die Zeile zwei Felder (Name, Kurzname), und
			 * die Kante gehört an das Feld, das nicht trägt — Zeile **und** Marke.
			 */
			'aria-invalid hängt am Fehlschlag dieser Zeile und dieses Feldes',
			/aria-invalid=\{fehlerHier && zeilenFeld === 'neuerName' \? 'true' : undefined\}/.test(
				umbenennenFormular
			) &&
				/aria-invalid=\{fehlerHier && zeilenFeld === 'neuerKurzname' \? 'true' : undefined\}/.test(
					umbenennenFormular
				),
		],
		[
			'und das Feld zeigt im Fehlerfall auf den Satz dieser Zeile',
			/aria-describedby=\{fehlerHier && zeilenFeld === 'neuerName' \? `neuer-name-fehler-\$\{mitglied\.id\}` : undefined\}/.test(
				umbenennenFormular
			) &&
				/aria-describedby=\{fehlerHier && zeilenFeld === 'neuerKurzname' \? `neuer-kurzname-hinweis-\$\{mitglied\.id\} neuer-kurzname-fehler-\$\{mitglied\.id\}`/.test(
					umbenennenFormular
				),
		],
		[
			// Ohne den Knopf gibt es ohne JavaScript keinen Weg abzuschicken, und
			// ohne disabled greift die seitenweite Doppelsperre hier nicht.
			// Der Knopf steht seit dem Zeilenbezug für Screenreader über mehrere
			// Zeilen. Gesucht werden darum die drei Merkmale einzeln und nicht die
			// Form der Zeile: geprüft wird, was der Knopf **ist**, nicht wie
			// Prettier ihn umbricht.
			'ein Absendeknopf, gesperrt solange ein Versand unterwegs ist',
			/<button\b[\s\S]*?type="submit"[\s\S]*?disabled=\{imFlug\}[\s\S]*?>/.test(umbenennenFormular),
		],
	] as const;
	pruefen(
		'das Umbenennen-Formular auf /verwaltung ist vollständig verdrahtet',
		fehlendeTeile(umbenennenTeile).length === 0,
		`fehlt: ${fehlendeTeile(umbenennenTeile).join(', ')}`
	);

	/*
	 * Der Satz zur Zeile: immer im Markup, nie hinter einem {#if}.
	 *
	 * Gelesen wird der **Tag** über ein umbruch- und reihenfolgeunabhängiges
	 * Muster — `[^>]*` frisst auch Zeilenumbrüche. Eine frühere Fassung endete auf
	 * `aria-live="assertive" >` und traf nur wegen des Leerzeichens, das Prettiers
	 * Faltung dort hinterlässt: ein Umformatieren hätte sie rot gemacht, und die
	 * nächste Person hätte sie abgeschwächt statt gelesen.
	 *
	 * Die zweite Hälfte ist die eigentliche Zusage und war die Lücke: der Tag
	 * allein sagt nichts darüber, ob er **bedingt** gerendert wird. In ein {#if}
	 * gewickelt kommt das Element erst mit seinem Text in den DOM, und ein
	 * Screenreader liest es dann in der Regel nicht vor — genau der Rückfall, den
	 * Retro-Posten B2 aufgelöst hat.
	 */
	const zeilenFehlerTag =
		/<p\b[^>]*\bid="neuer-name-fehler-\{mitglied\.id\}"[^>]*>/.exec(verwaltungCode)?.[0] ?? '';
	const zeilenSatzTeile = [
		['der Tag ist da', zeilenFehlerTag !== ''],
		['class="fehler live"', /class="fehler live"/.test(zeilenFehlerTag)],
		['role="alert"', /role="alert"/.test(zeilenFehlerTag)],
		['aria-live="assertive"', /aria-live="assertive"/.test(zeilenFehlerTag)],
		[
			'nicht hinter einem {#if}',
			!/\{#if fehlerHier/.test(verwaltungCode) && !/\{#if fehlerAmNeuenNamen/.test(verwaltungCode),
		],
		[
			/*
			 * Und der **Rumpf** gilt nur der abgewiesenen Zeile. `{fehlerAmNeuenNamen}`
			 * allein stünde in jeder aktiven Zeile: zwanzig assertive Regionen, die im
			 * selben Augenblick denselben Satz ansagen, und keine von ihnen sagt, um
			 * wessen Namen es geht — der Zeilenbezug, für den `abweisen` sein viertes
			 * Argument bekommen hat, wäre damit im Markup wieder verspielt. Gemessen:
			 * die Mutation lief grün, weil hier nur der Tag gelesen wurde.
			 *
			 * Gelesen auf dem geglätteten Text und mit `\s*` hinter dem `>`: ob
			 * Prettier den Tag faltet oder auf eine Zeile zieht, ist keine gebrochene
			 * Zusage.
			 */
			/*
			 * Seit dem 2026-10-26 zwei Sätze je Zeile, einer je Feld (Review zu
			 * spec-notiz-und-kurzname.md): jeder gilt der abgewiesenen Zeile **und**
			 * seinem Feld.
			 */
			'und der Satz gilt nur der abgewiesenen Zeile und seinem Feld',
			/id="neuer-name-fehler-\{mitglied\.id\}"[^>]*>\s*\{fehlerHier && zeilenFeld === 'neuerName' \? fehlerAmNeuenNamen : ''\}/.test(
				verwaltungGlatt
			) &&
				/id="neuer-kurzname-fehler-\{mitglied\.id\}"[^>]*>\s*\{fehlerHier && zeilenFeld === 'neuerKurzname' \? fehlerAmNeuenNamen : ''\}/.test(
					verwaltungGlatt
				),
		],
	] as const;
	pruefen(
		'der Satz zur Zeile auf /verwaltung ist eine immer vorhandene Live-Region',
		fehlendeTeile(zeilenSatzTeile).length === 0,
		`fehlt: ${fehlendeTeile(zeilenSatzTeile).join(', ')} (Tag: ${zeilenFehlerTag || 'keiner'})`
	);

	/*
	 * Die drei Zusagen der Komponente, die sonst an genau einer Zeile hängen und
	 * still zu brechen wären. Alle drei waren einmal grün zu mutieren.
	 */
	const verwaltungRueckmeldung = glatterRumpf(
		verwaltungCode,
		verwaltungCode.indexOf('const rueckmeldung')
	);
	const beendetVon = verwaltungCode.indexOf('{#if !mitglied.isActive}');
	const beendetBis = verwaltungCode.indexOf('{:else}', beendetVon);
	const aktivWieder = verwaltungCode.indexOf('{#if mitglied.isActive', beendetBis);
	const details = verwaltungCode.indexOf('<details class="zeilenform"');
	const fokusRumpf = glatterRumpf(verwaltungCode, verwaltungCode.indexOf('function fokusNach'));
	const zusagenTeile = [
		[
			/*
			 * Die Marke `feld === 'name'` an nameEingabe. Ohne sie trägt ein
			 * abgewiesenes Umbenennen seinen verworfenen Namen ins **Aufnahmefeld**,
			 * und wer danach aufnimmt, nimmt jemanden unter dem Namen auf, den er
			 * eben zu ändern versucht hat.
			 */
			/*
			 * Seit dem 2026-10-26 über `aufnahmeAbgewiesen`: auch eine Abweisung am
			 * Kurznamen der Aufnahme trägt den Namen zurück — aber weiterhin nur
			 * die zwei Marken der Aufnahme, keine einer Zeile.
			 */
			"nameEingabe liest nur Fehlschläge mit den Marken 'name' und 'kurzname'",
			/const nameEingabe = \$derived\( form !== null && form\.art === 'fehler' && aufnahmeAbgewiesen \?/.test(
				verwaltungGlatt
			) &&
				/const aufnahmeAbgewiesen = \$derived\( form !== null && form\.art === 'fehler' && \(form\.feld === 'name' \|\| form\.feld === 'kurzname'\) \);/.test(
					verwaltungGlatt
				),
		],
		[
			// Ohne diesen Zweig sagt ein geglücktes Umbenennen gar nichts an, während
			// fokusNach den Fokus trotzdem in die dann leere Meldungsregion schickt.
			"rueckmeldung kennt den Zweig 'umbenannt'",
			/form\.art === 'umbenannt'/.test(verwaltungRueckmeldung),
		],
		[
			/*
			 * **Der Fokus nach einer Abweisung geht an das Feld dieser Zeile.**
			 *
			 * Nicht in die obere Region: die ist in diesem Fall leer und über
			 * `.live:empty` aus dem Fluss genommen — der Fokus landete im Nichts,
			 * während der Satz, der ihn erklärt, weit weg am Feld steht. Umgekehrt
			 * als nach einem geglückten Umbenennen, das die Zeile an ihre neue
			 * alphabetische Stelle verschiebt; dort bliebe der Fokus auf einer
			 * fremden Zeile stehen. Beides sind benannte Festlegungen der Story und
			 * hängen an je einer Zeile in fokusNach.
			 */
			'fokusNach springt bei einer abgewiesenen Zeile an deren Feld',
			/const feld = daten\?\.feld === 'neuerKurzname' \? 'neuer-kurzname' : 'neuer-name';/.test(
				fokusRumpf
			) &&
				/document\.getElementById\(`\$\{feld\}-\$\{zeile\}`\)\?\.focus\(\)/.test(fokusRumpf) &&
				/meldungKasten\?\.focus\(\)/.test(fokusRumpf),
		],
		[
			// Eine Abweisung am Kurznamen der Aufnahme: an dessen Feld (Review vom
			// 2026-10-26) — nicht in die leere obere Region.
			'fokusNach springt bei einer Abweisung am Kurznamen der Aufnahme an dessen Feld',
			/if \(daten\?\.feld === 'kurzname'\) \{ document\.getElementById\('kurzname'\)\?\.focus\(\); return; \}/.test(
				fokusRumpf
			),
		],
		[
			/*
			 * Eine beendete Zeile trägt kein Umbenennen-Formular. Serverseitig hält
			 * das die Bedingung is_active = 1 in der Query; im Markup hängt es allein
			 * daran, dass das <details> im {:else}-Zweig steht und nicht daneben.
			 */
			'eine beendete Zeile trägt kein Umbenennen-Formular',
			beendetVon >= 0 &&
				beendetBis > beendetVon &&
				aktivWieder > beendetBis &&
				details > beendetBis &&
				details < aktivWieder &&
				(verwaltungCode.match(/<details class="zeilenform"/g) ?? []).length === 1,
		],
	] as const;
	pruefen(
		'die fünf Einzelzusagen der Verwaltungskomponente stehen',
		fehlendeTeile(zusagenTeile).length === 0,
		`fehlt: ${fehlendeTeile(zusagenTeile).join(', ')}`
	);

	const nameFehlerTag = /<p\b[^>]*\bid="name-fehler"[^>]*>/.exec(verwaltungCode)?.[0] ?? '';
	pruefen(
		'der Satz am Namensfeld auf /verwaltung ist eine immer vorhandene Live-Region',
		/class="fehler live"/.test(nameFehlerTag) &&
			/aria-live=/.test(nameFehlerTag) &&
			!/\{#if fehlerAmNamen/.test(verwaltungCode),
		nameFehlerTag === '' ? 'kein <p id="name-fehler"> gefunden' : nameFehlerTag
	);

	/*
	 * **Der Kopierstand trägt die geteilte Nebentext-Rolle.**
	 *
	 * Die Retrospektive vom 2026-08-30 fand hier eine **ausgelieferte**
	 * Regression (Befund R1). Beim Ziehen der Kopien in `2ee5b03` wurde
	 * `.einmal__warnung` durch `.hinweis` ersetzt und ihr Regelkörper entfernt —
	 * der Selektor davor, `.einmal__stand,`, blieb als Waise stehen und klebte
	 * über zwei Commits am Flex-Rumpf von `.aufnahme`. Der Satz verlor `margin: 0`
	 * und die ganze meta-Rampe und wurde selbst zum Flexcontainer; die
	 * UA-Vorgabe `margin: 1em 0` kam zurück, weil app.html nur `body` zurücksetzt.
	 * Ausgeliefert war das in dem einen Kasten, in dem der Klartext-Link genau
	 * einmal steht.
	 *
	 * **Keine der 755 Behauptungen sah es.** Die damalige Wache über die
	 * Gestaltungsrollen las Regelköpfe und kannte `.einmal__stand` nicht;
	 * `svelte-check` schwieg, weil der Selektor benutzt wurde; `gate` hatte keine
	 * Regel über Selektor-zu-Rumpf. Diese Zeile ist die Wache, die gefehlt hat.
	 *
	 * Gemessen wird die **Rolle** und nicht der Regelkörper: `.hinweis` steht im
	 * geteilten Stilblatt und wird dort von Gate-Regel 14 gehalten. Wer
	 * die Klasse hier zurück auf eine lokale nimmt, wird rot — und das ist die
	 * Bewegung, die die Regression überhaupt erzeugt hat.
	 *
	 * `role="status"` gehört dazu: die Rolle sagt, wie der Satz gesetzt wird, das
	 * Attribut, dass er angesagt gehört. Die zwei zusammen sind die Zusage.
	 *
	 * **Die schärfere Fassung ist heute nicht zu haben** und gehört zu Posten R4:
	 * „die meta-Rampe steht nur im geteilten Blatt" wäre die Behauptung, die
	 * diese ganze Klasse deckte. Gemessen am 2026-08-30 tragen `+page.svelte`,
	 * `NavBar.svelte` und `traenkeplan/+page.svelte` zusammen noch vier lokale
	 * Regeln mit `--meta-font`. Die Behauptung wäre heute rot, und zwar zu Recht.
	 */
	const standTag =
		/<p\b[^>]*\brole="status"[^>]*>\{kopierstand\.satz\}/.exec(verwaltungCode)?.[0] ?? '';
	const standTeile = [
		['die Zeile ist überhaupt gefunden', standTag !== ''],
		['sie trägt die geteilte Rolle `hinweis`', /class="hinweis"/.test(standTag)],
		['und keine eigene Klasse daneben', !/class="[^"]*einmal__stand/.test(verwaltungCode)],
		[
			'die Waise ist fort — kein Selektor ohne eigenen Rumpf',
			!/\.einmal__stand\s*,/.test(verwaltungCode),
		],
	] as const;
	pruefen(
		'die Rückmeldung des Kopierens trägt die geteilte Nebentext-Rolle, nicht den nächstbesten Rumpf',
		fehlendeTeile(standTeile).length === 0,
		`fehlt: ${fehlendeTeile(standTeile).join(', ')} (${standTag || 'kein Treffer'})`
	);

	// -----------------------------------------------------------------------
	// Textprüfungen an den zwei Komponenten von Story 3.1
	// -----------------------------------------------------------------------
	/*
	 * Sie laufen auf dem **kommentarfreien** Text: beide Dateien erklären an
	 * genau diesen Stellen wörtlich, was dort steht und warum — auf dem Rohtext
	 * wären die Behauptungen an ihrer eigenen Begründung grün geworden.
	 *
	 * Was sie **nicht** sind: ein Ersatz für den ausgeführten Nachweis. Das
	 * ausgelieferte HTML misst scripts/smoke-http.ts an einem echten Server; hier
	 * steht, was ohne einen Browser überhaupt prüfbar ist — die Verdrahtung.
	 */
	const traenkeplanCode = seitenKomponenten[4][1];
	const startseiteCodeDienst = seitenKomponenten[0][1];

	const besetzenVon = traenkeplanCode.indexOf('<details class="zeilenform"');
	const besetzenBis = traenkeplanCode.indexOf('</form>', besetzenVon);
	const besetzenFormular =
		besetzenVon < 0 || besetzenBis < 0
			? ''
			: traenkeplanCode.slice(besetzenVon, besetzenBis).replace(/\s+/g, ' ');
	const besetzenTeile = [
		['das Formular ist da', besetzenFormular !== ''],
		['method="POST"', /<form\b[^>]*\bmethod="POST"/.test(besetzenFormular)],
		/*
		 * Literal und nicht `action={…}`: ein dynamisches action machte
		 * Gate-Regel 11 blind, und ohne JavaScript fiele das Formular auf die
		 * Standard-action der Seite zurück.
		 */
		['action="?/besetzen" als Literal', /action="\?\/besetzen"/.test(besetzenFormular)],
		['use:enhance={versand}', /use:enhance=\{versand\}/.test(besetzenFormular)],
		/*
		 * **Beide** versteckten Felder. Eine Woche braucht zwei Zahlen; fehlte
		 * eines, endete jeder Versand im Satz über die nicht ansprechbare Woche.
		 */
		[
			'das versteckte jahr aus der Zeile',
			/<input type="hidden" name="jahr" value=\{eintrag\.jahr\} \/>/.test(besetzenFormular),
		],
		[
			'das versteckte woche aus der Zeile',
			/<input type="hidden" name="woche" value=\{eintrag\.woche\} \/>/.test(besetzenFormular),
		],
		['die Auswahl heisst mitgliedId', /<select\b[^>]*\bname="mitgliedId"/.test(besetzenFormular)],
		['sie ist required', /<select\b[^>]*\brequired/.test(besetzenFormular)],
		/*
		 * Die Kante am Feld und der Verweis auf den Satz hängen an **dieser**
		 * Zeile, nicht am blossen Vorhandensein eines Fehlers.
		 */
		[
			'aria-invalid hängt an fehlerHier',
			/aria-invalid=\{fehlerHier \? 'true' : undefined\}/.test(besetzenFormular),
		],
		[
			'aria-describedby zeigt auf den Satz dieser Woche',
			/aria-describedby=\{fehlerHier \? `besetzen-fehler-\$\{dieseWoche\}` : undefined\}/.test(
				besetzenFormular
			),
		],
		[
			'die schon zuständige Person steht vorgewählt',
			/selected=\{mitglied\.id === eintrag\.mitgliedId\}/.test(besetzenFormular),
		],
		[
			'der Knopf sperrt während des Versands',
			/<button\b[\s\S]*?type="submit"[\s\S]*?disabled=\{imFlug\}[\s\S]*?>/.test(besetzenFormular),
		],
		/*
		 * `open` hängt am Fehlschlag und nicht an einem eigenen Zustand: nur so
		 * steht das Formular nach einer Abweisung noch offen — und zwar auch ohne
		 * JavaScript, weil die Zeile vom Server kommt.
		 */
		[
			'<details open={fehlerHier}> — ohne JavaScript aufgeklappt',
			/<details class="zeilenform" open=\{fehlerHier\}>/.test(besetzenFormular),
		],
	] as const;
	pruefen(
		'das Besetzen-Formular auf /traenkeplan ist vollständig verdrahtet',
		fehlendeTeile(besetzenTeile).length === 0,
		`fehlt: ${fehlendeTeile(besetzenTeile).join(', ')}`
	);

	/*
	 * **Das Formular steht hinter der Adminmarke, und die Auswahl mit ihm.**
	 *
	 * Geprüft wird die Verschachtelung und nicht bloss das Vorkommen von
	 * `data.istAdmin`: ein `{#if}` irgendwo in der Datei erfüllte eine
	 * Vorkommensprüfung, ohne das Formular zu decken.
	 */
	const adminMarke = traenkeplanCode.indexOf('{#if data.istAdmin}');
	pruefen(
		'das Besetzen-Formular liegt hinter {#if data.istAdmin}',
		adminMarke >= 0 && besetzenVon > adminMarke,
		`Marke bei ${adminMarke}, Formular bei ${besetzenVon}`
	);
	pruefen(
		'/traenkeplan erklärt genau ein Besetzen-Formular — je Zeile eines aus einem Block',
		(traenkeplanCode.match(/<details class="zeilenform"/g) ?? []).length === 1
	);

	const planTeile = [
		/*
		 * Unbesetzt trägt **das Wort**. Ohne diese Zeile bliebe die Zusage an der
		 * Farbe allein hängen, und ein Screenreader läse eine leere Zelle.
		 */
		["das Wort '— unbesetzt —' steht im Markup", /— unbesetzt —/.test(traenkeplanCode)],
		[
			'und es hängt am fehlenden Namen, nicht an einer Farbe',
			/\{eintrag\.name \?\? '— unbesetzt —'\}/.test(traenkeplanCode),
		],
		[
			// Seit dem 2026-09-17 `--overdue` und nicht mehr `--warn`: das Gold las
			// sich als Beige (Befund Manuel), und mit diesem Wechsel hat `--warn`
			// seinen letzten Leser verloren und ist aus src/app.html verschwunden.
			// Die Zusage dieser Zeile ist davon unberührt — sie sagt, dass die Farbe
			// **zusätzlich** zum Wort kommt, nicht welche.
			'die Farbe kommt zusätzlich, über eine eigene Klasse',
			/class:woche__name--unbesetzt=\{eintrag\.name === null\}/.test(traenkeplanCode) &&
				/\.woche__name--unbesetzt \{[^}]*color: var\(--overdue\)/.test(traenkeplanCode),
		],
		/*
		 * Ziffern in Tabellenstellung — UX-DR: eine Wochenliste, deren Zahlen
		 * springen, liest sich schlecht. An **beiden** Zahlenzeilen, Nummer und
		 * Datum.
		 */
		[
			'die Wochennummer steht in Tabellenstellung',
			/\.woche__nummer \{[^}]*font-variant-numeric: tabular-nums/.test(traenkeplanCode),
		],
		/*
		 * Das Wochendatum trägt sie seit dem Review vom 2026-08-30 über die
		 * **geteilte** Rolle: `.woche__datum` war byte-gleich mit
		 * `.hinweis hinweis--ziffern`, und die Regel dafür liegt jetzt an einer
		 * Stelle (Gate-Regel 14 hält sie dort). Gemessen wird darum das
		 * Markup und nicht mehr ein lokaler Regelkörper, den es nicht mehr gibt.
		 */
		[
			'das Wochendatum ebenso, über die geteilte Rolle',
			/<p class="hinweis hinweis--ziffern">\{wochendatum\(eintrag\)\}<\/p>/.test(traenkeplanCode),
		],
		/*
		 * Die Wochenrechnung wird **importiert** und nicht nachgebaut. Ein
		 * `jahr * 100 + woche` in der Komponente wäre die zweite Faltung, und der
		 * Fehlersatz landete an keiner Zeile.
		 */
		[
			'die Komponente zieht Datum und Schlüssel aus zeit.ts',
			/import \{ wochendatum, wochenSchluessel \} from '\$lib\/zeit';/.test(traenkeplanCode),
		],
		[
			'und faltet den Schlüssel nicht selbst',
			!/jahr \* 100/.test(traenkeplanCode) && !/\$\{[^}]*jahr[^}]*\}-\$\{/.test(traenkeplanCode),
		],
		/* Die Liste ist keyed — sonst zeigte ein offenes <details> nach dem
		   Neubesetzen auf eine andere Woche. */
		[
			'der each-Block ist über den Wochenschlüssel keyed',
			/\{#each data\.wochen as eintrag \(schluessel\(eintrag\)\)\}/.test(traenkeplanCode),
		],
	] as const;
	pruefen(
		'/traenkeplan trägt das Wort, die Tabellenstellung und die eine Wochenrechnung',
		fehlendeTeile(planTeile).length === 0,
		`fehlt: ${fehlendeTeile(planTeile).join(', ')}`
	);

	/*
	 * Der Satz zur Zeile — dieselbe Bauform wie auf /verwaltung: **ausserhalb**
	 * des <details>, weil ein geschlossenes seinen Inhalt vor dem Screenreader
	 * verbirgt, und **immer** im Markup, weil eine Region, die im selben
	 * Augenblick sichtbar wird und ihren Text bekommt, nicht verlässlich
	 * vorgelesen wird (Retro-Posten B2).
	 */
	/*
	 * Über den Attributnamen geschnitten und nicht über eine feste Reihenfolge:
	 * Prettier bricht ein <p> mit vier Attributen auf mehrere Zeilen um, und ein
	 * Muster, das die Reihenfolge festschreibt, wäre beim nächsten Formatierlauf
	 * rot, ohne dass eine Zusage gebrochen wäre.
	 */
	const planFehlerTreffer = /<p\b[^>]*id="besetzen-fehler-\{dieseWoche\}"[\s\S]*?<\/p>/.exec(
		traenkeplanCode
	);
	const planFehlerTag = (planFehlerTreffer?.[0] ?? '').replace(/\s+/g, ' ');
	pruefen(
		'der Satz zur Woche auf /traenkeplan ist eine immer vorhandene Live-Region',
		planFehlerTag !== '' &&
			/role="alert"/.test(planFehlerTag) &&
			/aria-live=/.test(planFehlerTag) &&
			/\{fehlerHier \? fehlerAnDerAuswahl : ''\}/.test(planFehlerTag) &&
			(planFehlerTreffer?.index ?? -1) > traenkeplanCode.indexOf('</details>'),
		planFehlerTag === '' ? 'kein <p id="besetzen-fehler-…"> gefunden' : planFehlerTag
	);

	/*
	 * **Der Diensthinweis auf / fehlt ganz oder gar nicht.**
	 *
	 * Die zweite Zeile ist die eigentliche: ein `{:else}` an diesem `{#if}` wäre
	 * genau der leere Block, den die Akzeptanzkriterien ausschliessen — „nicht
	 * leer, sondern nicht vorhanden".
	 */
	const dienstBlock =
		/\{#if data\.dienst !== null\}[\s\S]*?\{\/if\}/.exec(startseiteCodeDienst)?.[0] ?? '';
	const hinweisTeile = [
		['der Block hängt an {#if data.dienst !== null}', dienstBlock !== ''],
		['und hat kein {:else} — er fehlt ganz oder gar nicht', !/\{:else\}/.test(dienstBlock)],
		[
			'er trägt den Satz aus den Akzeptanzkriterien',
			/Diese Woche bist du am Tränken/.test(dienstBlock),
		],
		['und das Wochendatum daneben', /\{data\.dienst\.datum\}/.test(dienstBlock)],
		/*
		 * Der ganze Block ist ein Link auf den Tränkeplan — und **kein** Formular
		 * und kein Knopf: ein Dienst ist keine Aufgabe, er ist nicht abhakbar und
		 * nicht wegklickbar.
		 */
		[
			'er ist als Ganzes ein Link auf /traenkeplan',
			/<a class="dienst" href=\{resolve\('\/traenkeplan'\)\}>/.test(dienstBlock),
		],
		[
			'und trägt weder Knopf noch Kästchen noch Formular',
			!/<button/.test(dienstBlock) && !/<input/.test(dienstBlock) && !/<form/.test(dienstBlock),
		],
		/*
		 * **Die Fläche trägt die Aussage, seit dem 2026-09-13.** Bis dahin stand
		 * hier die 3px-Kante in der Akzentfarbe aus UX-DR9; sie stellte den Block
		 * in eine Reihe mit jeder anderen Karte der Seite, und genau das hat
		 * Manuel bemängelt — wer ihn überblättert, verpasst seinen Dienst.
		 *
		 * --border-marker steht deshalb nicht mehr ohne Leser da: es trägt
		 * weiterhin die laufende Woche im Tränkeplan und die drei Stufen der
		 * Ernte.
		 */
		[
			'die Fläche ist in der Akzentfarbe gefüllt und schreibt in --accent-ink',
			/\.dienst \{[\s\S]*?background-color: var\(--accent\);[\s\S]*?color: var\(--accent-ink\);/.test(
				startseiteCodeDienst
			),
		],
		/*
		 * Und das Wort dazu. DESIGN.md verbietet Farbe als einzigen Träger eines
		 * Zustands: ohne diese Marke unterschiede sich der Block in Graustufen
		 * allein durch seine Füllung von einem Knopf.
		 */
		[
			'und eine Marke sagt in Worten, was die Farbe sagt',
			/<span class="dienst__marke">[^<]+<\/span>/.test(dienstBlock),
		],
		/*
		 * Er steht **vor** dem Pool — Block 1 vor Block 3 aus AD-14. Der
		 * Diensthinweis ist die Aussage, die beim Öffnen zuerst zählt.
		 */
		[
			'und er steht vor der Marke des Aufgaben-Pools',
			startseiteCodeDienst.indexOf('{#if data.dienst !== null}') > 0 &&
				startseiteCodeDienst.indexOf('{#if data.dienst !== null}') <
					// Auf die Kennung und nicht auf das ganze Tag: die Marke trägt seit dem
					// Aufklapper eine zweite Klasse, und ein Tag-Vergleich wäre bei jeder
					// künftigen Klasse rot, ohne dass sich die Reihenfolge geändert hätte.
					startseiteCodeDienst.indexOf('id="offen-marke"'),
		],
	] as const;
	pruefen(
		'der Diensthinweis auf / fehlt ganz oder gar nicht — und ist kein Bedienelement',
		fehlendeTeile(hinweisTeile).length === 0,
		`fehlt: ${fehlendeTeile(hinweisTeile).join(', ')}`
	);

	/*
	 * **Das Wort neben dem Streifen — und warum das hier eine eigene Wache ist.**
	 *
	 * Seit dem 2026-09-13 trägt eine Erntestufe ein kräftiges Gelb, das die 3:1
	 * aus NFR9 nicht hält (1.57:1 auf der Karte) — bis zum 2026-10-26 die
	 * langsame Stufe, seither `sofort` (spec-ernte-nach-beet.md). Der Sichtlauf
	 * lässt diese Kante als `zustandsmarke` durch, und die Begründung dafür steht
	 * am Tokenblock: Kontrast verlangt WCAG 1.4.11 für das, was zum Erkennen
	 * **nötig** ist, und nötig ist hier nichts an der Farbe — die Stufe steht
	 * daneben als Wort.
	 *
	 * **Genau dieses Wort ist damit tragend geworden.** Fiele es weg, trüge die
	 * Farbe den Zustand allein, und die Ausnahme im Sichtlauf verlöre still ihren
	 * Grund — ohne dass dort etwas rot würde, denn er misst Farben und liest
	 * keine Sätze. Diese Zeile ist die andere Hälfte.
	 *
	 * Jeder Träger von `data-stufe` wird nachgesehen: die Karte in der Liste
	 * (ihr Wort steht seit dem 2026-10-26 im Zwischentitel `<h4>` ihres Beets, an
	 * den ihre Liste über aria-labelledby gebunden ist), die Zeile der
	 * Stufenwahl, die Zeile der Legende und der Knopf `Sofort` (sein Wort ist
	 * seine Beschriftung).
	 *
	 * **Die Startseite ist seit dem 2026-09-17 keiner mehr.** Sie trug je reifer
	 * Kultur eine Zeile mit Stufenfarbe und Stufenwort; jetzt steht dort eine
	 * Zeile mit Zahl und Pfeil, und keine Stufe.
	 *
	 * **Die letzte Zeile zählt nicht ab, sondern liest jeden Träger.** Bis zum
	 * 2026-10-26 verglich sie die Zahl der `class:stufe--sofort=` mit der Zahl
	 * der `data-stufe={stufe}` — eine Gleichung über zwei Schreibweisen, die der
	 * Knopf `Sofort` (eine feste Klasse, ein festes `data-stufe="sofort"`) auf
	 * beiden Seiten verfehlt hätte. Jetzt wird **jedes** öffnende Tag gelesen,
	 * das eine Stufenklasse trägt, in welcher Schreibweise auch immer, und jedes
	 * muss `data-stufe` tragen. Ein vergessenes `data-stufe` an einem fünften
	 * Träger fällt damit vom ersten Tag an auf.
	 *
	 * Vorgeführt am 2026-10-26: `data-stufe="sofort"` am Knopf `Sofort`
	 * entfernt — die letzte Zeile wurde rot, mit dem Tag in der Meldung. Und
	 * nach dem Review: an der Karte in der Liste ein `ontoggle={(e) => e}` vor
	 * die Stufenklassen gesetzt und `data-stufe` entfernt — die letzte Zeile
	 * wurde rot (4 Träger, einer ohne). Das alte Muster `[^<>]*>` zählte am
	 * selben Quelltext nur 3 Träger und keinen ohne: das Tag endete am `>` von
	 * `=>`, die Karte fiel aus dem Abgleich, die Zeile wäre grün geblieben.
	 */
	const ernteCode = readFileSync(join(wurzel, 'src', 'routes', 'ernte', '+page.svelte'), 'utf8');
	const ernteMarkup = ernteCode.slice(ernteCode.indexOf('</script>'), ernteCode.indexOf('<style>'));
	/*
	 * **Die öffnenden Tags des Markups, mit den Klammern gelesen.** Ein Tag endet
	 * am ersten `>` **ausserhalb** eines `{…}`-Ausdrucks: `ontoggle={(e) =>
	 * merken(…)}` trägt ein `>` mitten im Tag, und ein Muster wie `[^<>]*>`
	 * schnitte das Tag dort ab — alles dahinter, ein `data-stufe` oder ein
	 * `open`, fiele aus dem Abgleich (Befund aus dem Review vom 2026-10-26).
	 * Kommentare gehen vorher weg: sie nennen Tags in Backticks, ohne welche zu
	 * sein. Die Grenze, ausgeschrieben: ein `{` oder `}` in einer Zeichenkette
	 * innerhalb eines Ausdrucks brächte die Zählung durcheinander; in
	 * src/routes/ernte/+page.svelte steht keines in einem Tag.
	 */
	const ernteTags: string[] = [];
	{
		const ohneKommentare = ernteMarkup.replace(/<!--[\s\S]*?-->/g, '');
		for (const anfang of ohneKommentare.matchAll(/<[a-z]/g)) {
			let tiefe = 0;
			let stelle = anfang.index;
			for (; stelle < ohneKommentare.length; stelle += 1) {
				const zeichen = ohneKommentare[stelle];
				if (zeichen === '{') tiefe += 1;
				else if (zeichen === '}') tiefe -= 1;
				else if (zeichen === '>' && tiefe === 0) break;
			}
			ernteTags.push(ohneKommentare.slice(anfang.index, stelle + 1));
		}
	}
	const stufenTraeger = ernteTags.filter((tag) => /\bstufe--/.test(tag));
	const traegerOhneMarke = stufenTraeger.filter((tag) => !/\bdata-stufe=/.test(tag));
	const stufenTeile = [
		[
			// Die Gegenprobe zur Umstellung vom 2026-09-17: auf `/` steht keine Stufe
			// mehr, und darum darf dort auch keine Stufenfarbe liegen. Ohne diese
			// Zeile käme eine Stufenklasse still zurück, ohne ihr Wort daneben.
			'die Startseite trägt gar keine Stufe mehr — weder Wort noch Kante',
			!startseiteCodeDienst.includes('data-stufe') && !startseiteCodeDienst.includes('ERNTETEXT'),
		],
		[
			'im Beet auf /ernte steht die Stufe als Zwischentitel',
			/<h4 class="marke" id=\{marke\}>\{ERNTETEXT\[gruppe\.stufe\]\.kurz\}<\/h4>/.test(ernteCode),
		],
		[
			'und die Liste der Karten hängt über aria-labelledby daran',
			/<ul class="liste liste--getrennt" aria-labelledby=\{marke\}>/.test(ernteCode),
		],
		[
			'die Karte trägt die Stufe des Zwischentitels, unter dem sie steht',
			/data-stufe=\{gruppe\.stufe\}/.test(ernteCode),
		],
		[
			'der Knopf Sofort trägt sein Wort als Beschriftung',
			/data-stufe="sofort"[\s\S]*?>\s*\{SOFORT_KNOPF\}\s*<\/button>/.test(ernteCode),
		],
		[
			'die Zeile der Stufenwahl trägt die Stufe als Text',
			/<span class="zeile__text">\{ERNTETEXT\[stufe\]\.titel\}<\/span>/.test(ernteCode),
		],
		[
			'die Legende auf /ernte nennt jede Stufe mit ihrem Wort',
			/<p class="zeile__text">\{ERNTETEXT\[stufe\]\.titel\}<\/p>/.test(ernteCode),
		],
		[
			`und jede Stelle mit einer Stufenklasse weist ihre Kante als data-stufe aus (${stufenTraeger.length} Träger${traegerOhneMarke.length > 0 ? `, ohne: ${traegerOhneMarke.map((tag) => JSON.stringify(tag.replace(/\s+/g, ' '))).join(' ')}` : ''})`,
			stufenTraeger.length > 0 && traegerOhneMarke.length === 0,
		],
	] as const;
	pruefen(
		'jede Erntestufe steht als Wort neben ihrer Kante — die Farbe trägt sie nie allein',
		fehlendeTeile(stufenTeile).length === 0,
		`fehlt: ${fehlendeTeile(stufenTeile).join(', ')}`
	);

	/*
	 * **Die Legende auf /ernte — sie erklärt Stufen und Zeichen an einer Stelle.**
	 *
	 * Sie entstand am 2026-09-16 als Gegenseite zu einem Zeichen, das auf `/`
	 * ohne gemaltes Wort stand. Diesen Ort gibt es seit dem 2026-09-17 nicht
	 * mehr — **seit dem 2026-10-26 gibt es ihn auf /ernte selbst**: an der Karte
	 * steht das Kreiszeichen ohne gemaltes Wort (es wird vorgelesen), und das
	 * Abernten ist ein X, dessen Wort nur der Name des Knopfs trägt
	 * (spec-ernte-nach-beet.md). Beide Zeichen sind darum hier erklärt, je mit
	 * ihrem Wort, dazu die zwei Stufenfarben Gelb und Grün.
	 *
	 * **Die Stufen kommen aus SICHTBARE_ERNTESTATUS und aus nichts sonst.** Bis
	 * zum 2026-10-26 kam jede Stufe dazu, für die Zeilen dastanden, damit das
	 * Grün von `Noch wachsen lassen` erklärt war; seit jene Zeilen unter
	 * `Langsam ernten` erscheinen, gibt es auf der Seite keine dritte Stufe mehr
	 * — und die Zeile `keine dritte Stufe` hält das für das ganze Markup.
	 *
	 * Zugeklappt ausgeliefert ist Teil der Zusage: eine aufgeklappte Legende
	 * schöbe die Liste, um die es geht, aus dem Bild.
	 *
	 * Vorgeführt am 2026-10-26: die Legendenzeile zum X gestrichen — `und das X
	 * mit dem Wort, das es an der Karte vorliest` wurde rot.
	 */
	// Das `[^>]*` ist Absicht: fände die Suche den Aufklapper nur ohne `open`,
	// meldete ein aufgeklappt ausgeliefertes `<details>` **jeden** Teil als fehlend
	// statt des einen, der es ist. Eine Wache, die falsch zeigt, kostet die Zeit,
	// die sie sparen soll.
	const legendeBlock =
		/<details class="abschnitt"[^>]*>[\s\S]*?<\/details>/.exec(ernteCode)?.[0] ?? '';
	const legendeTeile = [
		['die Legende ist als Aufklapper zu finden', legendeBlock !== ''],
		[
			'sie steht vor dem Formular zum Eintragen',
			legendeBlock !== '' &&
				ernteCode.indexOf(legendeBlock) < ernteCode.indexOf('<details class="zeilenform"'),
		],
		// Am **Block** gemessen und nicht an der Datei: die Beete der Liste sind seit
		// dem 2026-10-26 weitere `details.abschnitt`, und eines davon kommt offen,
		// wenn die letzte Antwort an einer seiner Zeilen hängt. Eine Suche über den
		// ganzen Quelltext machte diese Zeile an ihrem `open={…}` rot. (Bis dahin
		// war es die offen ausgelieferte Ernteliste — derselbe Grund, ein anderer
		// Nachbar.)
		[
			'und sie kommt zugeklappt',
			legendeBlock !== '' && !/^<details[^>]*\bopen\b/.test(legendeBlock),
		],
		[
			'ihre Stufen sind die angebotenen und nicht aufgezählt',
			legendeBlock.includes('{#each SICHTBARE_ERNTESTATUS as stufe (stufe)}'),
		],
		[
			// `Noch wachsen lassen` verschwindet aus Legende und Oberfläche (Entscheid
			// 6 der Spec). Gelesen am Markup der ganzen Seite: keine Schleife über
			// alle drei Stufen, keine dritte Stufenklasse.
			'und auf der ganzen Seite gibt es keine dritte Stufe',
			!/\{#each ERNTESTATUS\b/.test(ernteMarkup) && !/stufe--wachsen/.test(ernteCode),
		],
		[
			'sie zeigt das Zeichen der Dauerernte mit seinem Wort',
			/<p class="zeile__text zeichenwort"><ZeichenKreis \/>\{DAUERERNTE_WORT\}<\/p>/.test(
				legendeBlock
			),
		],
		[
			'und das X mit dem Wort, das es an der Karte vorliest',
			/<p class="zeile__text zeichenwort">\s*<span class="legende__kreuz"><ZeichenKreuz \/><\/span>\{ABERNTEN_WORT\}\s*<\/p>/.test(
				legendeBlock
			) && /aria-label="\{ABERNTEN_WORT\} \{bezeichnung\(eintrag\)\}"/.test(ernteCode),
		],
		[
			// Die Gegenprobe zur Umstellung vom 2026-09-17: das Zeichen steht auf `/`
			// nicht mehr. Käme es dorthin zurück, gehörte sein Wort mit — und diese
			// Zeile fiele, bis jemand beides bedacht hat.
			'und auf / steht es nicht mehr — dort gibt es keine Erntezeilen',
			!startseiteCodeDienst.includes('ZeichenKreis'),
		],
	] as const;
	pruefen(
		'die Legende auf /ernte erklärt die Stufen, das Zeichen der Dauerernte und das X',
		fehlendeTeile(legendeTeile).length === 0,
		`fehlt: ${fehlendeTeile(legendeTeile).join(', ')}`
	);

	/*
	 * **Die Ernteliste nach Beet — und die Beete kommen zugeklappt.**
	 *
	 * Bis zum 2026-10-26 stand hier das Gegenteil: die Liste in einem
	 * Aufklapper, **offen** ausgeliefert, weil ein zugeklappt geliefertes
	 * Verzeichnis dessen, was reif ist, AD-14 bricht. Mit der Gliederung nach
	 * Beet hat Manuel entschieden, dass alle Beete zugeklappt kommen
	 * (spec-ernte-nach-beet.md, Spec Change Log). Was AD-14 schützt — man sieht
	 * beim Öffnen, wo etwas sofort zu ernten ist —, trägt jetzt der **Zähler im
	 * Kopf** jedes Beets. Die Wache ist darum umgestellt und nicht gestrichen:
	 * sie hält, dass der Zähler im Griff steht, also im zugeklappten Zustand zu
	 * sehen ist, und dass offen nur kommt, was die letzte Antwort betrifft.
	 *
	 * Die Gliederung steht mit in derselben Zeile: `<h1>` Seite, `<h2>` Liste,
	 * `<h3>` Beet, `<h4>` Stufe. Eine Ebene, die eine andere überspringt, ist für
	 * Vorleseprogramme eine falsche Auskunft — und sie entsteht genau dann, wenn
	 * jemand eine Überschrift dazwischenschiebt und die darunter vergisst.
	 *
	 * Vorgeführt am 2026-10-26: `open={istOffen(…)}` durch `open` ersetzt — `die
	 * Beete kommen zugeklappt` wurde rot; den Zähler aus dem `<summary>` in den
	 * Inhalt verschoben — `im Kopf jedes Beets steht der Zähler` wurde rot.
	 * Nach dem Review: ein zusätzliches `open` vor `class` und `open={true}`
	 * statt des Ausdrucks — beide Male wurde die Zeile rot, mit dem Tag in der
	 * Meldung; das alte Muster `open\s*>` hätte beide durchgelassen.
	 */
	const beetGriff =
		/<summary class="abschnitt__griff">\s*<h3 class="abschnittstitel beet__name" id="beet-\{beetstelle\}">[\s\S]*?<\/summary>/.exec(
			ernteCode
		)?.[0] ?? '';
	/*
	 * **Jedes `open` an einem `<details>` dieser Seite ist eines von zweien**:
	 * das des Formulars (`formularOffen`, offen nur nach einer Abweisung) und das
	 * der Beete (`istOffen` mit `enthaeltZiel`). Gelesen an den Tags mit ihren
	 * Klammern, damit `<details open class=…>`, `open={true}` und ein `open` vor
	 * einem `ontoggle={(e) => …}` genauso rot werden wie ein `open>` am Ende.
	 * Die zwei erlaubten Ausdrücke stehen hier von Hand, und das ist die Zusage
	 * selbst und keine Liste von Fundstellen: ein drittes `open` ist genau der
	 * Fall, über den jemand entscheiden muss.
	 */
	const BEET_OFFEN = 'open={istOffen(beet.schluessel, () => enthaeltZiel(beet))}';
	const offenGesetzt = ernteTags
		.filter((tag) => tag.startsWith('<details'))
		.filter((tag) =>
			/\bopen\b/.test(tag.replace(BEET_OFFEN, '').replace('open={formularOffen}', ''))
		);
	const listenTeile = [
		[
			'die Ernteliste ist ein Abschnitt mit eigener Überschrift',
			/<section class="beetliste" aria-labelledby="ernteliste-marke">\s*<h2 class="abschnittstitel" id="ernteliste-marke">/.test(
				ernteCode
			),
		],
		[
			'je Beet ein Aufklapper mit seinem Namen als h3, ohne Ort `Ohne Beet`',
			/\{beet\.ort \?\? 'Ohne Beet'\}\s*<\/h3>/.test(beetGriff),
		],
		[
			'im Kopf jedes Beets steht der Zähler als gewöhnlicher Nebentext',
			/<span class="hinweis beet__zaehler">\{beet\.zaehler\}<\/span>/.test(beetGriff),
		],
		[
			'die Stufen darin sind eine Ebene tiefer',
			/<h4 class="marke" id=\{marke\}>/.test(ernteCode) && !/<h3 class="marke"/.test(ernteCode),
		],
		[
			`die Beete kommen zugeklappt — offen nur das der letzten Antwort${offenGesetzt.length > 0 ? ` (sonst offen: ${offenGesetzt.map((tag) => JSON.stringify(tag.replace(/\s+/g, ' '))).join(' ')})` : ''}`,
			ernteTags.some((tag) => tag.startsWith('<details') && tag.includes(BEET_OFFEN)) &&
				offenGesetzt.length === 0,
		],
	] as const;
	pruefen(
		'die Ernteliste ist nach Beet gegliedert, die Beete kommen zugeklappt mit Zähler im Kopf',
		fehlendeTeile(listenTeile).length === 0,
		`fehlt: ${fehlendeTeile(listenTeile).join(', ')}`
	);

	// =======================================================================
	// /einzelaufgabe, /einzelaufgaben und Block 2 auf / — Story 3.2.
	//
	// Drei Schichten, jede eigens: die Abfrageschicht gegen dieselbe Datenbank,
	// die zwei neuen Routen darüber und die zweischrittige Übernahme auf `/`.
	//
	// Die Abfrageschicht steht zuerst und ohne Route, weil alles darüber auf ihr
	// steht: gälte eine Zeile auf ein beendetes Mitglied als besetzt, blieben die
	// Behauptungen über Block 2 und über das Übernehmen **trotzdem grün** — sie
	// zeigten und bestätigten dann eben einträchtig die falsche Menge.
	// =======================================================================
	const einzelaufgabe = await einzelaufgabeLaden();
	const einzelaufgabenSeite = await einzelaufgabenLaden();

	/** Die vollständige Zeile einer Einzelaufgabe, oder null. */
	const einzelZeile = (id: number) =>
		datenbank().select().from(signupTasks).where(eq(signupTasks.id, id)).get() ?? null;

	/** Ein Termin als Feldwert, N Tage von heute entfernt. */
	const terminFeldwert = (tageVoraus: number) => {
		const tag = new Date((Math.floor(Date.now() / 1000) + tageVoraus * 24 * 60 * 60) * 1000);
		return new Intl.DateTimeFormat('en-CA', {
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			timeZone: 'Europe/Zurich',
		}).format(tag);
	};

	// -----------------------------------------------------------------------
	// Die Abfrageschicht
	// -----------------------------------------------------------------------
	/*
	 * Drei Zeilen, ausdrücklich **nicht** in der Reihenfolge ihrer Termine
	 * angelegt: die Ids laufen spaeterTermin < frueherTermin < mittlererTermin,
	 * die Liste muss trotzdem nach dem Termin ordnen. Eine Sortierung nach der Id
	 * oder nach created_at wäre damit rot — genau die zwei Ordnungen, die der
	 * Pool nebenan benutzt und aus denen hier versehentlich eine abgeschrieben
	 * werden könnte.
	 */
	const spaeterTermin = einzelaufgabeAusschreiben(
		'Anhänger zur Kompostannahme fahren',
		tagesendeInUnixSekunden(terminFeldwert(30)) ?? 0
	);
	const frueherTermin = einzelaufgabeAusschreiben(
		'Setzlinge bei der Gärtnerei abholen',
		tagesendeInUnixSekunden(terminFeldwert(3)) ?? 0
	);
	const mittlererTermin = einzelaufgabeAusschreiben(
		'Wasserschlauch flicken',
		tagesendeInUnixSekunden(terminFeldwert(12)) ?? 0
	);
	const dreiEinzelIds = new Set([spaeterTermin.id, frueherTermin.id, mittlererTermin.id]);

	pruefen(
		'eine frisch ausgeschriebene Einzelaufgabe hat keinen Übernehmer — die Spalte ist leer',
		(einzelZeile(frueherTermin.id) as { memberId?: unknown } | null)?.memberId === null &&
			frueherTermin.uebernehmer === null,
		JSON.stringify(einzelZeile(frueherTermin.id))
	);
	pruefenGleich(
		'die Liste ordnet nach dem Termin, nicht nach Id und nicht nach Anlage',
		einzelaufgabenLesen()
			.filter((zeile) => dreiEinzelIds.has(zeile.id))
			.map((zeile) => zeile.id)
			.join(' | '),
		`${frueherTermin.id} | ${mittlererTermin.id} | ${spaeterTermin.id}`
	);
	pruefen(
		'und sie reicht weder member_id noch completed_at noch created_at heraus — nur was die Seite zeigt',
		einzelaufgabenLesen().every(
			(zeile) => Object.keys(zeile).sort().join(',') === 'erledigt,id,terminAt,titel,uebernehmer'
		),
		JSON.stringify(einzelaufgabenLesen()[0] ?? null)
	);

	/*
	 * **Die Lage eines Termins — und die Reihenfolge der zwei Fragen.**
	 *
	 * `fristlage` rechnet über ISO-Wochen und nicht über Zeitstempel; geprüft
	 * wird darum mit festen UTC-Zeitpunkten, die dieses Skript selbst rechnet und
	 * nicht aus dem Modul holt. Der 16. September 2026 ist ein Mittwoch.
	 *
	 * **Die vierte Zeile ist die eigentliche.** Ein Termin, der am Dienstag
	 * derselben Woche ablief, ist `verstrichen` und nicht `dieseWoche` — beides
	 * ist wahr, nur verlangt das erste etwas. Wer die Zweige tauscht, bekommt
	 * eine Oberfläche, die bis Sonntag `diese Woche` sagt und erst am Montag
	 * `überfällig`, also genau dann laut wird, wenn es zu spät ist.
	 *
	 * **Vorgeführt am 2026-09-14, und das Ergebnis stellt eine Annahme richtig:**
	 * beim Tausch fallen **zwei** Zeilen, die erste und die vierte — nicht nur
	 * die vierte, wie hier zuerst stand. Die erste fällt allerdings aus einem
	 * Zufall der Saat: ihr `gestern` liegt in derselben ISO-Woche wie `jetzt`.
	 * Läge es eine Woche zurück, bliebe sie grün, und die vierte wäre die
	 * einzige. Sie ist die Zeile, die den Tausch **von der Konstruktion her**
	 * fängt, und darum steht sie da.
	 */
	const mittwoch = Math.floor(Date.UTC(2026, 8, 16, 12) / 1000);
	const lagen = [
		[
			'gestern ist verstrichen',
			fristlage(Math.floor(Date.UTC(2026, 8, 15, 12) / 1000), mittwoch),
			'verstrichen',
		],
		[
			'übermorgen in derselben Woche ist diese Woche',
			fristlage(Math.floor(Date.UTC(2026, 8, 18, 12) / 1000), mittwoch),
			'dieseWoche',
		],
		[
			'der Montag darauf ist später',
			fristlage(Math.floor(Date.UTC(2026, 8, 21, 12) / 1000), mittwoch),
			'spaeter',
		],
		[
			'und der Dienstag derselben Woche ist verstrichen, nicht diese Woche',
			fristlage(Math.floor(Date.UTC(2026, 8, 15, 23) / 1000), mittwoch),
			'verstrichen',
		],
	] as const;
	pruefen(
		'fristlage trennt verstrichen, diese Woche und später — und verstrichen gewinnt',
		lagen.every(([, ist, soll]) => ist === soll),
		lagen.map(([was, ist, soll]) => `${was}: ${ist} statt ${soll}`).join(' | ')
	);

	/*
	 * **Die eigenen Zusagen — was die Startseite seit dem 2026-09-14 zeigt.**
	 *
	 * Die Abfrage nimmt eine Grenze von aussen und vergleicht zwei Zahlen; sie
	 * kennt weder Woche noch Zeitzone. Geprüft wird darum genau das: meine
	 * Zeilen vor der Grenze, fremde nie, spätere nicht — und die überfällige
	 * ausdrücklich **mit**, weil eine abgelaufene Zusage der dringendere Fall ist
	 * und nicht der erledigte.
	 */
	const meinAbgelaufen = einzelaufgabeAusschreiben(
		'Zaun am Nordrand nachspannen',
		jetztFest - 2 * TAG_SEKUNDEN
	);
	const meinBald = einzelaufgabeAusschreiben(
		'Setzlinge bei Rita abholen',
		jetztFest + 2 * TAG_SEKUNDEN
	);
	const meinSpaeter = einzelaufgabeAusschreiben(
		'Laub am Kompost rechen',
		jetztFest + 40 * TAG_SEKUNDEN
	);
	const fremdBald = einzelaufgabeAusschreiben(
		'Gartentor am Nordeingang ölen',
		jetztFest + 2 * TAG_SEKUNDEN
	);
	for (const zeile of [meinAbgelaufen, meinBald, meinSpaeter]) {
		einzelaufgabeUebernehmen(zeile.id, nico);
	}
	einzelaufgabeUebernehmen(fremdBald.id, vera);

	/*
	 * **Abschliessen — die zwei Vorbedingungen und die Zusage der Historie.**
	 *
	 * Beide stehen in der where-Klausel von einzelaufgabeAbschliessen, also im
	 * selben Statement wie das Schreiben: die Zeile gehoert mir, und sie ist noch
	 * offen.
	 *
	 * **Die Zusage der Historie ist am 2026-09-17 umgezogen** (Entscheid Manuel).
	 * Bis dahin galt: ein abgeschlossener Termin faellt aus der freien Liste, aber
	 * nicht aus der Gesamtliste — und eine Zeile unten mass genau das. Jetzt
	 * faellt er aus **jeder** Liste der offenen und steht im Archiv, mit Namen und
	 * mit dem Zeitpunkt. FR14 hat damit an den Terminen weiter ein Gegenstueck; es
	 * liegt nur woanders. Die zwei Zeilen unten messen beide Haelften: dass er
	 * geht, und dass er ankommt — eine allein liesse offen, ob er unterwegs
	 * verlorengeht.
	 */
	const meinerZumSchliessen = einzelaufgabeAusschreiben(
		'Schneckenzaun kontrollieren',
		jetztFest + 3 * TAG_SEKUNDEN
	);
	einzelaufgabeUebernehmen(meinerZumSchliessen.id, nico);

	const fremderVersuch = einzelaufgabeAbschliessen(meinerZumSchliessen.id, vera.id);
	const eigenerVersuch = einzelaufgabeAbschliessen(meinerZumSchliessen.id, nico.id);
	const zweiterVersuch = einzelaufgabeAbschliessen(meinerZumSchliessen.id, nico.id);
	const imArchiv = abgeschlosseneEinzelaufgabenLesen().find(
		(zeile) => zeile.id === meinerZumSchliessen.id
	);
	const schliessenTeile = [
		['wer nicht uebernommen hat, trifft keine Zeile', fremderVersuch === null],
		['wer uebernommen hat, schliesst ab', eigenerVersuch?.erledigt === true],
		['ein zweites Abschliessen trifft nichts mehr', zweiterVersuch === null],
		[
			'die Zeile verlaesst die Liste der offenen Termine',
			!einzelaufgabenLesen().some((zeile) => zeile.id === meinerZumSchliessen.id),
		],
		[
			'und steht im Archiv, mit Namen und mit dem Zeitpunkt',
			imArchiv?.uebernehmer === nico.name && Number.isInteger(imArchiv?.erledigtAm),
		],
		[
			'aber in keiner freien Liste mehr',
			!freieEinzelaufgabenLesen().some((zeile) => zeile.id === meinerZumSchliessen.id),
		],
		[
			'und in keiner eigenen Zusage mehr',
			!eigeneEinzelaufgabenLesen(nico.id, jetztFest + 7 * TAG_SEKUNDEN).some(
				(zeile) => zeile.id === meinerZumSchliessen.id
			),
		],
	] as const;
	pruefen(
		'Abschliessen trifft nur die eigene, offene Zeile — und die Historie bleibt',
		fehlendeTeile(schliessenTeile).length === 0,
		`fehlt: ${fehlendeTeile(schliessenTeile).join(', ')}`
	);

	/*
	 * **Erledigt schlaegt frei.** Endet der Zugang der Person, die einen Termin
	 * abgeschlossen hat, faellt die Zeile ueber den zweiten Zweig von `frei()`
	 * zurueck in die freie Liste — als waere sie nie gemacht worden. Genau davor
	 * steht `completed_at IS NULL` in jener Bedingung, und genau das misst diese
	 * Zeile. Ohne sie waere die neue Spalte eine stille Luecke.
	 */
	const abtretende = mitgliedAnlegen({
		name: 'Abtretende',
		inviteTokenHash: tokenHashen(tokenErzeugen()),
		isAdmin: false,
	});
	const vonAbtretender = einzelaufgabeAusschreiben(
		'Rankgitter abbauen',
		jetztFest + 5 * TAG_SEKUNDEN
	);
	einzelaufgabeUebernehmen(vonAbtretender.id, abtretende);
	einzelaufgabeAbschliessen(vonAbtretender.id, abtretende.id);
	mitgliedDeaktivieren(abtretende.id);
	pruefen(
		'ein abgeschlossener Termin faellt nicht in die freie Liste zurueck, wenn der Zugang endet',
		!freieEinzelaufgabenLesen().some((zeile) => zeile.id === vonAbtretender.id),
		JSON.stringify(freieEinzelaufgabenLesen().map((zeile) => zeile.id))
	);

	const meine = eigeneEinzelaufgabenLesen(nico.id, jetztFest + 7 * TAG_SEKUNDEN);
	const meineIds = meine.map((zeile) => zeile.id);
	const zusageTeile = [
		[
			'die abgelaufene und die baldige stehen drin, in dieser Reihenfolge',
			meineIds.join(' | ') === `${meinAbgelaufen.id} | ${meinBald.id}`,
		],
		['die spätere nicht — sie liegt hinter der Grenze', !meineIds.includes(meinSpaeter.id)],
		['die fremde nicht, obwohl sie vor der Grenze liegt', !meineIds.includes(fremdBald.id)],
		['und eine freie Zeile auch nicht — sie hat niemanden', !meineIds.includes(frueherTermin.id)],
	] as const;
	pruefen(
		'eigeneEinzelaufgabenLesen gibt meine Zusagen vor der Grenze — und nur die',
		fehlendeTeile(zusageTeile).length === 0,
		`fehlt: ${fehlendeTeile(zusageTeile).join(', ')} — gelesen: ${JSON.stringify(meineIds)}`
	);

	/*
	 * **Zwei Zusagen auf dieselbe Zeile, hintereinander.** Was hier gemessen wird,
	 * ist nicht Nebenläufigkeit — dieses Skript ist einfädig, und SQLite schreibt
	 * ohnehin serialisiert. Gemessen wird die Eigenschaft, auf der der Ausgang
	 * eines echten Wettrennens beruht: die Vorbedingung steht in der
	 * where-Klausel des UPDATE, also **im selben Statement** wie das Schreiben.
	 * Der zweite Aufruf trifft darum keine Zeile und bekommt null, statt die
	 * erste zu überschreiben.
	 *
	 * Wäre die Prüfung ein Select in der Route, bliebe diese Zeile grün und der
	 * Fehler bestünde trotzdem: zwischen Lesen und Schreiben läge ein Fenster.
	 * Genau darum steht daneben die Behauptung über den Namen — sie zeigt, dass
	 * die **erste** Zusage die ist, die stehenbleibt.
	 */
	const ersteZusage = einzelaufgabeUebernehmen(mittlererTermin.id, nico);
	const zweiteZusage = einzelaufgabeUebernehmen(mittlererTermin.id, vera);
	pruefen(
		'die erste Zusage trifft die Zeile, die zweite keine',
		ersteZusage?.uebernehmer === nico.name && zweiteZusage === null,
		`erste: ${JSON.stringify(ersteZusage)}, zweite: ${JSON.stringify(zweiteZusage)}`
	);
	pruefenGleich(
		'und die Zeile trägt weiterhin den Namen der ersten',
		einzelaufgabenLesen().find((zeile) => zeile.id === mittlererTermin.id)?.uebernehmer ?? null,
		nico.name
	);
	pruefen(
		'die übernommene verlässt die freie Liste, die zwei anderen bleiben',
		freieEinzelaufgabenLesen()
			.filter((zeile) => dreiEinzelIds.has(zeile.id))
			.map((zeile) => zeile.id)
			.join(' | ') === `${frueherTermin.id} | ${spaeterTermin.id}`,
		JSON.stringify(freieEinzelaufgabenLesen().map((zeile) => zeile.id))
	);
	pruefen(
		'und freieEinzelaufgabeLesen gibt für sie null — sie ist nicht mehr ansprechbar',
		freieEinzelaufgabeLesen(mittlererTermin.id) === null,
		JSON.stringify(freieEinzelaufgabeLesen(mittlererTermin.id))
	);

	/*
	 * **Ein beendeter Zugang gibt die Einzelaufgabe frei.** Dieselbe Lage wie im
	 * Tränkeplan, mit der anderen Folge: dort fällt die Woche auf `— unbesetzt —`
	 * und wartet auf die Verwaltung, hier fällt die Aufgabe zurück in Block 2 und
	 * wartet auf die Nächste. Der Datensatz bleibt in beiden Fällen stehen.
	 */
	const scheidende = mitgliedAnlegen({
		name: 'Scheidende',
		inviteTokenHash: tokenHashen(tokenErzeugen()),
		isAdmin: false,
	});
	einzelaufgabeUebernehmen(spaeterTermin.id, scheidende);
	pruefenGleich(
		'vor dem Beenden trägt die Einzelaufgabe den Namen der scheidenden Person',
		einzelaufgabenLesen().find((zeile) => zeile.id === spaeterTermin.id)?.uebernehmer ?? null,
		'Scheidende'
	);
	mitgliedDeaktivieren(scheidende.id);
	const nachBeenden = einzelaufgabenLesen().find((zeile) => zeile.id === spaeterTermin.id);
	pruefen(
		'nach dem Beenden gilt sie wieder als frei — und die Zeile steht weiterhin da',
		nachBeenden?.uebernehmer === null &&
			(einzelZeile(spaeterTermin.id) as { memberId?: unknown } | null)?.memberId === scheidende.id,
		`Anzeige: ${JSON.stringify(nachBeenden)}, Zeile: ${JSON.stringify(einzelZeile(spaeterTermin.id))}`
	);
	pruefen(
		'sie steht wieder in der freien Liste und lässt sich neu übernehmen',
		freieEinzelaufgabenLesen().some((zeile) => zeile.id === spaeterTermin.id) &&
			einzelaufgabeUebernehmen(spaeterTermin.id, vera)?.uebernehmer === vera.name,
		JSON.stringify(einzelZeile(spaeterTermin.id))
	);

	// -----------------------------------------------------------------------
	// /einzelaufgabe — ausschreiben
	// -----------------------------------------------------------------------
	/*
	 * Die load fährt **ohne Argument**: sie liest weder locals noch cookies noch
	 * die Adresse. Fordert sie je ein Ereignis, greift sie auf `undefined` zu und
	 * wirft — der Rahmen macht daraus eine benannte Verletzung.
	 */
	const ausschreibeLoad = wertVon(await routenausgang(() => einzelaufgabe.load()));
	const erwartetesFenster = fristfenster(Math.floor(Date.now() / 1000));
	pruefen(
		'die load von /einzelaufgabe gibt dasselbe Fenster wie `Fällig bis` — ein Jahr in jede Richtung',
		ausschreibeLoad.terminFrueheste === erwartetesFenster.frueheste &&
			ausschreibeLoad.terminSpaeteste === erwartetesFenster.spaeteste,
		JSON.stringify(ausschreibeLoad)
	);
	pruefen(
		'und keine Vorgabe — der Termin ist der Kern der Zusage und wird nicht vorbelegt',
		!('terminVorgabe' in ausschreibeLoad) && Object.keys(ausschreibeLoad).length === 3,
		JSON.stringify(Object.keys(ausschreibeLoad))
	);
	/*
	 * Die Längengrenze kommt **aus der load** und nicht als Literal aus dem
	 * Markup. Das ist eine Ableitung und keine Prüfung: wer AUFGABE_HOECHSTLAENGE
	 * verschiebt, bekommt ein Feld, das mitgeht, statt einen roten Lauf.
	 */
	pruefenGleich(
		'die Längengrenze des Titelfelds kommt aus der geteilten Konstante',
		ausschreibeLoad.titelGrenze,
		AUFGABE_HOECHSTLAENGE
	);

	const ausschreibenMit = (formular: Record<string, string>) =>
		routenausgang(() =>
			einzelaufgabe.actions.ausschreiben(
				alsMitglied('/einzelaufgabe', nicoLocals, formular).alsRequestEvent()
			)
		);

	const vorAusschreiben = einzelaufgabenLesen().length;
	/*
	 * Ein Titel aus lauter unsichtbaren Zeichen: er passiert `required` im
	 * Browser und muss am Server fallen. Genau die dritte Wurfstelle der Faltung
	 * aus Posten B5 der Triage — U+2800 ist das Braille-Leerzeichen, das `trim()`
	 * nicht als Leerraum sieht.
	 */
	const unsichtbarerTitel = await ausschreibenMit({
		titel: '⠀​ㅤ',
		termin: terminFeldwert(7),
	});
	pruefen(
		'ein Titel aus lauter unsichtbaren Zeichen wird abgewiesen, am Feld titel',
		unsichtbarerTitel.art === 'fehlschlag' &&
			unsichtbarerTitel.status === 400 &&
			unsichtbarerTitel.daten.feld === 'titel',
		unsichtbarerTitel.art === 'fehlschlag'
			? JSON.stringify(unsichtbarerTitel.daten)
			: `Ausgang ${unsichtbarerTitel.art}`
	);
	const ohneTitelfeld = await ausschreibenMit({ termin: terminFeldwert(7) });
	pruefen(
		'ein ganz fehlendes Titelfeld fällt auf denselben Satz wie ein leeres',
		ohneTitelfeld.art === 'fehlschlag' &&
			ohneTitelfeld.daten.feld === 'titel' &&
			ohneTitelfeld.daten.meldung ===
				(unsichtbarerTitel.art === 'fehlschlag' ? unsichtbarerTitel.daten.meldung : ''),
		ohneTitelfeld.art === 'fehlschlag'
			? JSON.stringify(ohneTitelfeld.daten)
			: `Ausgang ${ohneTitelfeld.art}`
	);
	const titelZuLang = await ausschreibenMit({
		titel: 'x'.repeat(AUFGABE_HOECHSTLAENGE + 1),
		termin: terminFeldwert(7),
	});
	pruefen(
		'ein Titel über der geteilten Längengrenze ebenso — und die Eingabe reist zurück',
		titelZuLang.art === 'fehlschlag' &&
			titelZuLang.daten.feld === 'titel' &&
			titelZuLang.daten.eingabe === 'x'.repeat(AUFGABE_HOECHSTLAENGE + 1),
		titelZuLang.art === 'fehlschlag'
			? JSON.stringify(titelZuLang.daten.feld)
			: `Ausgang ${titelZuLang.art}`
	);
	pruefen(
		'ein Titel genau auf der Grenze geht durch — die Grenze ist ein Höchstwert, kein Verbot',
		(await ausschreibenMit({ titel: 'y'.repeat(AUFGABE_HOECHSTLAENGE), termin: terminFeldwert(7) }))
			.art === 'weiter',
		'—'
	);

	const ohneTermin = await ausschreibenMit({ titel: 'Laubrechen bringen' });
	pruefen(
		'ein fehlender Termin wird abgewiesen, am Feld termin',
		ohneTermin.art === 'fehlschlag' && ohneTermin.daten.feld === 'termin',
		ohneTermin.art === 'fehlschlag' ? JSON.stringify(ohneTermin.daten) : `Ausgang ${ohneTermin.art}`
	);
	/*
	 * **Und der Titel reist mit zurück.** Das ist die eine Zusage, die diese Story
	 * für den Weg ohne JavaScript gibt: wer einen Titel getippt und dann ein
	 * Datum ausserhalb des Fensters gewählt hat, findet den Titel wieder. Sie hing
	 * an nichts — `abweisen` hat `eingabe = ''` als Vorgabe, das dritte Argument
	 * wegzulassen ist also kein Typfehler, und keine der vier Termin-Zeilen las
	 * `daten.eingabe`.
	 */
	const ausserhalb = await ausschreibenMit({
		titel: 'Laubrechen bringen',
		termin: terminFeldwert(FRIST_FENSTER_TAGE + 2),
	});
	const rueckwegTeile = [
		[
			'aus der Formprüfung des Termins',
			ohneTermin.art === 'fehlschlag' && ohneTermin.daten.eingabe === 'Laubrechen bringen',
		],
		[
			'und aus der Fensterschranke',
			ausserhalb.art === 'fehlschlag' && ausserhalb.daten.eingabe === 'Laubrechen bringen',
		],
	] as const;
	pruefen(
		'der getippte Titel reist auch aus einer Termin-Abweisung zurück ins Feld',
		fehlendeTeile(rueckwegTeile).length === 0,
		`fehlt: ${fehlendeTeile(rueckwegTeile).join(', ')}`
	);
	abgewiesen(
		'ein unmöglicher Tag ebenso, mit demselben Satz',
		await ausschreibenMit({ titel: 'Laubrechen bringen', termin: '2026-02-31' }),
		(ohneTermin.art === 'fehlschlag' ? String(ohneTermin.daten.meldung) : '') || 'kein Satz'
	);
	pruefen(
		'und der Satz ist **nicht** DATUM_FEHLT — ein Termin ist kein Fälligkeitsdatum eines Stapels',
		ohneTermin.art === 'fehlschlag' && ohneTermin.daten.meldung !== DATUM_FEHLT,
		ohneTermin.art === 'fehlschlag' ? String(ohneTermin.daten.meldung) : `Ausgang ${ohneTermin.art}`
	);
	abgewiesen(
		'ein Termin jenseits des Fensters wird mit dem geteilten Satz abgewiesen',
		await ausschreibenMit({
			titel: 'Laubrechen bringen',
			termin: terminFeldwert(FRIST_FENSTER_TAGE + 2),
		}),
		FRIST_AUSSERHALB
	);
	abgewiesen(
		'und einer weit in der Vergangenheit ebenso',
		await ausschreibenMit({
			titel: 'Laubrechen bringen',
			termin: terminFeldwert(-(FRIST_FENSTER_TAGE + 2)),
		}),
		FRIST_AUSSERHALB
	);
	pruefenGleich(
		'keiner dieser acht abgewiesenen Versuche hat eine Zeile angelegt',
		einzelaufgabenLesen().length,
		vorAusschreiben + 1
	);

	const ausgeschrieben = await ausschreibenMit({
		titel: '  Setzlinge   abholen  ',
		termin: terminFeldwert(9),
	});
	pruefen(
		'ein gültiges Paar legt ab und leitet mit 303 auf /?ausgeschrieben',
		ausgeschrieben.art === 'weiter' &&
			ausgeschrieben.status === 303 &&
			ausgeschrieben.ort === '/?ausgeschrieben',
		ausgeschrieben.art === 'weiter'
			? `${ausgeschrieben.status} auf ${ausgeschrieben.ort}`
			: `Ausgang ${ausgeschrieben.art}`
	);
	/*
	 * **Der Parameter ausgeführt, nicht behauptet.** Die Zeile darüber misst den
	 * `location`-Kopf der Weiterleitung; ob die load von `/` daraus etwas macht,
	 * sagt sie nicht. Ein Tippfehler im Parameternamen liesse sie grün, und wer
	 * ausschreibt, landete auf einer Startseite ohne jede Bestätigung — und ohne
	 * den einmaligen Fokusgriff, der an demselben Wahrheitswert hängt. Dieselbe
	 * Form wie die vier Zeilen über `?abgelegt` weiter oben.
	 */
	const ausgeschriebenTeile = [
		[
			'mit dem Parameter ist er wahr',
			wertVon(await startseiteLadenAn('/?ausgeschrieben')).ausgeschrieben === true,
		],
		['ohne ihn falsch', wertVon(await startseiteLadenAn('/')).ausgeschrieben === false],
		[
			'und er ist von `?abgelegt` unabhängig',
			wertVon(await startseiteLadenAn('/?abgelegt')).ausgeschrieben === false &&
				wertVon(await startseiteLadenAn('/?ausgeschrieben')).abgelegt === null,
		],
	] as const;
	pruefen(
		'die load von / liest `?ausgeschrieben` als eigenen Wahrheitswert',
		fehlendeTeile(ausgeschriebenTeile).length === 0,
		`fehlt: ${fehlendeTeile(ausgeschriebenTeile).join(', ')}`
	);
	pruefen(
		'und die Oberfläche macht daraus den Satz `Ausgeschrieben.`',
		/if \(data\.ausgeschrieben\) return 'Ausgeschrieben\.';/.test(rueckmeldungRumpf),
		rueckmeldungRumpf === '' ? 'rueckmeldung nicht gefunden' : rueckmeldungRumpf
	);
	/*
	 * **Die Bedingung wird nicht mehr wörtlich gelesen.** Sie stand hier als
	 * ganzer Quelltextausdruck und wurde am 2026-09-15 rot, als `abgeschlossen`
	 * als zweite Art in denselben Zweig kam — obwohl die Zusage („eine
	 * beantwortete Übernahme ergibt den Satz mit dem Titel") unverändert hielt.
	 *
	 * Geprüft wird jetzt, dass die Art in einem Zweig vorkommt, der Meldung und
	 * Titel zusammensetzt. Das ist die Aussage; der Ausdruck drumherum ist es
	 * nicht. Siebte Fundstelle desselben Musters in zwei Tagen.
	 */
	pruefen(
		'und aus einer beantworteten Übernahme den Satz mit dem Titel',
		/form\.art === 'uebernommen'[^\n]*\{ return `\$\{form\.meldung\} \$\{form\.titel\}`; \}/.test(
			rueckmeldungRumpf
		),
		rueckmeldungRumpf === '' ? 'rueckmeldung nicht gefunden' : rueckmeldungRumpf
	);

	const gefalteteZeile = einzelaufgabenLesen().find((zeile) => zeile.titel === 'Setzlinge abholen');
	pruefen(
		'gespeichert ist die **gefaltete** Fassung, und sie hat keinen Übernehmer',
		gefalteteZeile !== undefined && gefalteteZeile.uebernehmer === null,
		JSON.stringify(gefalteteZeile ?? null)
	);
	pruefenGleich(
		'der Termin ist das Tagesende in der Zone — dieselbe Rechnung wie an `Fällig bis`',
		gefalteteZeile?.terminAt ?? 0,
		tagesendeInUnixSekunden(terminFeldwert(9)) ?? -1
	);

	// -----------------------------------------------------------------------
	// /einzelaufgaben — lesen, und sonst nichts
	// -----------------------------------------------------------------------
	const einzelListe = wertVon(await routenausgang(() => einzelaufgabenSeite.load()));
	pruefenGleich(
		'die load von /einzelaufgaben gibt alle — freie wie übernommene',
		JSON.stringify(einzelListe.einzelaufgaben),
		JSON.stringify(einzelaufgabenLesen())
	);
	pruefen(
		'und /einzelaufgaben hat keine action — übernommen wird auf /, an einer Stelle',
		!('actions' in (einzelaufgabenSeite as Record<string, unknown>)) &&
			!/export const actions/.test(quelltext('src', 'routes', 'einzelaufgaben', '+page.server.ts')),
		Object.keys(einzelaufgabenSeite).join(', ')
	);

	/*
	 * **Derselbe Titel steht auf zwei Seiten und muss dieselbe Form tragen.**
	 *
	 * Der Titel einer Einzelaufgabe erscheint zweimal: im Pool-Block auf / und in
	 * der Liste auf /einzelaufgaben. Bis zum 2026-08-30 stand er auf / in der
	 * task-Rampe und hier in der body-Rampe — `line-height: 1.45` gegen `1.55`,
	 * weil eine lokale Regel `.zeile__text` auf / das globale `.fliesstext` per
	 * Bereichshash schlug. Posten R3 der zweiten Retrospektive zu Epic 3.
	 *
	 * Gefunden hat das ein Mensch, der zwei Dateien nebeneinander gelegt hat.
	 * Keine Behauptung sah es: die eine Seite prüfte ihre Klassen, die andere
	 * ihre, und dass die zwei **dieselben** sein müssen, stand nirgends. Diese
	 * Zeile sagt es. Sie hält die Klassenliste beider Stellen gegeneinander,
	 * nicht gegen ein Literal — wer die Rolle beider Seiten zugleich ändert,
	 * darf das, wer nur eine ändert, wird rot.
	 */
	const titelKlassen = (text: string, muster: RegExp) => muster.exec(text)?.[1] ?? '';
	const titelAufStart = titelKlassen(
		startseitenCode,
		/<p class="([^"]*)" id="einzel-titel-\{aufgabe\.id\}">/
	);
	const titelAufListe = titelKlassen(
		quelltext('src', 'routes', 'einzelaufgaben', '+page.svelte'),
		/<p class="([^"]*)">\{aufgabe\.titel\}<\/p>/
	);
	pruefenGleich(
		'der Titel einer Einzelaufgabe trägt auf / dieselben Klassen wie auf /einzelaufgaben',
		titelAufStart === '' ? '(auf / nicht gefunden)' : titelAufStart,
		titelAufListe === '' ? '(auf /einzelaufgaben nicht gefunden)' : titelAufListe
	);
	pruefen(
		'und die Rampe des Aufgabentexts trägt einen eigenen Namen, damit sie ihn nicht mitnimmt',
		/\.zeile__aufgabe \{/.test(startseitenCode) && !/\n\t\.zeile__text \{/.test(startseitenCode),
		'auf / steht wieder eine lokale Regel .zeile__text — sie schlägt das geteilte .fliesstext'
	);

	// -----------------------------------------------------------------------
	// Übernehmen auf / — zwei Schritte an einer action
	// -----------------------------------------------------------------------
	const uebernehmenMit = (wer: AngemeldetesMitglied, formular: Record<string, string>) =>
		routenausgang(() =>
			startseite.actions.uebernehmen(alsMitglied('/', wer, formular).alsRequestEvent())
		);

	const zuNehmen = freieEinzelaufgabenLesen().find((zeile) => zeile.id === frueherTermin.id);
	const abdruckVorFrage = JSON.stringify(einzelZeile(frueherTermin.id));
	const gefragt = await uebernehmenMit(nicoLocals, { einzelaufgabeId: String(frueherTermin.id) });
	pruefen(
		'ein POST ohne `bestaetigt` fragt nur — mit Titel und Termin aus der Datenbank',
		gefragt.art === 'wert' &&
			gefragt.wert.art === 'fragen' &&
			gefragt.wert.einzelaufgabeId === frueherTermin.id &&
			gefragt.wert.titel === zuNehmen?.titel &&
			gefragt.wert.terminAt === zuNehmen?.terminAt,
		gefragt.art === 'wert' ? JSON.stringify(gefragt.wert) : `Ausgang ${gefragt.art}`
	);
	pruefenGleich(
		'und er ändert **nichts** — die Bestätigung ist eine Frage, keine Zusage',
		JSON.stringify(einzelZeile(frueherTermin.id)),
		abdruckVorFrage
	);

	const bestaetigt = await uebernehmenMit(nicoLocals, {
		einzelaufgabeId: String(frueherTermin.id),
		bestaetigt: '1',
	});
	pruefen(
		'erst der POST **mit** `bestaetigt` schreibt und meldet Satz und Titel zurück',
		bestaetigt.art === 'wert' &&
			bestaetigt.wert.art === 'uebernommen' &&
			bestaetigt.wert.meldung === 'Übernommen.' &&
			bestaetigt.wert.titel === zuNehmen?.titel,
		bestaetigt.art === 'wert' ? JSON.stringify(bestaetigt.wert) : `Ausgang ${bestaetigt.art}`
	);
	pruefenGleich(
		'die Zeile trägt jetzt den Namen der zusagenden Person',
		einzelaufgabenLesen().find((zeile) => zeile.id === frueherTermin.id)?.uebernehmer ?? null,
		nico.name
	);
	pruefen(
		'und die Antwort trägt weder Mitglieds-Id noch Token',
		bestaetigt.art === 'wert' &&
			!('mitgliedId' in bestaetigt.wert) &&
			!traegtToken(wertVon(bestaetigt)),
		JSON.stringify(wertVon(bestaetigt))
	);
	pruefen(
		'sie ist damit aus Block 2 auf / verschwunden',
		!((wertVon(await startseiteLadenAn('/')).einzelaufgaben as { id: number }[]) ?? []).some(
			(zeile) => zeile.id === frueherTermin.id
		),
		JSON.stringify(wertVon(await startseiteLadenAn('/')).einzelaufgaben)
	);

	/*
	 * Vier nicht ansprechbare Zustände, **ein** Satz — und der zweite Schritt
	 * verhält sich wie der erste. Eine Verzweigung im Wortlaut wäre ein
	 * Aufzählungskanal, an dem sich ablesen liesse, welche Einzelaufgaben es gibt
	 * und in welchem Zustand sie sind.
	 */
	abgewiesen(
		'eine schon übernommene Einzelaufgabe lässt sich nicht ansprechen',
		await uebernehmenMit(veraLocals, {
			einzelaufgabeId: String(frueherTermin.id),
			bestaetigt: '1',
		}),
		EINZELAUFGABE_NICHT_ANSPRECHBAR
	);
	abgewiesen(
		'und auch nicht befragen',
		await uebernehmenMit(veraLocals, { einzelaufgabeId: String(frueherTermin.id) }),
		EINZELAUFGABE_NICHT_ANSPRECHBAR
	);
	abgewiesen(
		'eine fehlende Id ebenso',
		await uebernehmenMit(nicoLocals, {}),
		EINZELAUFGABE_NICHT_ANSPRECHBAR
	);
	abgewiesen(
		'eine nicht numerische ebenso',
		await uebernehmenMit(nicoLocals, { einzelaufgabeId: 'sieben' }),
		EINZELAUFGABE_NICHT_ANSPRECHBAR
	);
	abgewiesen(
		'eine unbekannte ebenso',
		await uebernehmenMit(nicoLocals, { einzelaufgabeId: '999999', bestaetigt: '1' }),
		EINZELAUFGABE_NICHT_ANSPRECHBAR
	);

	// -----------------------------------------------------------------------
	// Block 2 auf / und die eine Bestätigung, am Quelltext
	// -----------------------------------------------------------------------
	const startseiteCodeEinzel = seitenKomponenten[0][1];
	/*
	 * **Der Schnitt geht seit dem 2026-09-11 am Aufklapper entlang, nicht an einer
	 * Bedingung.**
	 *
	 * Bis dahin hing der ganze Block an `{#if data.einzelaufgaben.length > 0}` und
	 * fiel ohne freie Einzelaufgabe weg. Seit die zwei Wege — Ausschreiben und Alle
	 * — im selben Aufklapper liegen, steht der Abschnitt **immer**: verschwände er,
	 * verschwänden sie mit, und das war die Sackgasse, gegen die sie dort liegen.
	 * Die Liste hat die Bedingung geerbt und hat jetzt ein {:else} mit einem Satz —
	 * dieselbe Bauform wie der Pool seit Story 1.4.
	 */
	const einzelBlock =
		/<details class="abschnitt">\s*<summary class="abschnitt__griff">\s*<h2[^>]*id="einzel-marke"[\s\S]*?<\/details>/.exec(
			startseiteCodeEinzel
		)?.[0] ?? '';
	const blockTeile = [
		['der Abschnitt ist als Aufklapper zu finden', einzelBlock !== ''],
		[
			'die Liste hängt an der Zahl der freien Einzelaufgaben',
			/\{#if data\.einzelaufgaben\.length > 0\}/.test(einzelBlock),
		],
		[
			// Der Satz steht seit dem 2026-09-11 im **Griff** und nicht mehr im Rumpf:
			// eine zweite Kopie im Rumpf wäre dieselbe Aussage zweimal, und der Griff
			// trägt sie auch im zugeklappten Zustand.
			'und der leere Zustand steht im Griff, nicht im Rumpf',
			/GRIFF_FREI_LEER/.test(einzelBlock) && !/<p class="leer">/.test(einzelBlock),
		],
		['er trägt den Wortlaut `noch niemand`', /noch niemand/.test(einzelBlock)],
		/*
		 * Der Knopftext kommt aus der Konstante und steht nicht noch einmal hier
		 * — sonst bricht diese Zeile bei der nächsten Umbenennung, ohne dass ihre
		 * Zusage („die Zeile trägt den Zusage-Knopf") verletzt wäre. Genau das ist
		 * am 2026-09-15 passiert.
		 */
		['und den Zusage-Knopf', einzelBlock.includes(`{UEBERNEHMEN_KNOPF}`)],
		[
			'der Knopf nennt seine Zeile über aria-labelledby',
			/aria-labelledby="uebernehmen-\{aufgabe\.id\} einzel-titel-\{aufgabe\.id\}"/.test(
				einzelBlock
			),
		],
		/*
		 * **Die zwei Wege liegen im Abschnitt — und der Abschnitt hängt an nichts.**
		 *
		 * Diese Zusage hat sich zweimal gedreht und trägt darum beide Lehren: erst
		 * belegte sie einen Fusslink **innerhalb** der Bedingung und damit die
		 * Sackgasse selbst; dann verlangte sie die Wege **ausserhalb** des bedingten
		 * Blocks. Jetzt gibt es keinen bedingten Block mehr, und die Zusage ist die
		 * einfachste von allen: beide Ziele stehen im Abschnitt, und der Abschnitt
		 * steht unbedingt.
		 */
		[
			'beide Wege liegen im Abschnitt',
			/href=\{resolve\('\/einzelaufgabe'\)\}/.test(einzelBlock) &&
				/href=\{resolve\('\/einzelaufgaben'\)\}/.test(einzelBlock),
		],
		[
			// Der Aufklapper geht **vor** der Bedingung auf, also liegt die Bedingung in
			// ihm und nicht umgekehrt. Ein einfaches „kommt nicht vor" ginge nicht mehr:
			// die Liste im Rumpf hängt seit dem 2026-09-11 selbst an dieser Zahl.
			'und der Abschnitt umschliesst die Bedingung, statt in ihr zu liegen',
			startseiteCodeEinzel.indexOf('id="einzel-marke"') <
				startseiteCodeEinzel.indexOf('{#if data.einzelaufgaben.length > 0}'),
		],
		[
			// Das SVG steht seit dem 2026-09-15 als Schnipsel am Anfang der Datei
			// und nicht mehr im Block — der Knopf ruft es nur noch auf.
			'der Knopf ruft das geteilte Personenzeichen auf',
			einzelBlock.includes('{@render zeichenPerson('),
		],
		[
			/*
			 * **Baumweit statt blocklokal**, und das ist die stärkere Aussage: nicht
			 * „dieses eine Zeichen ist verborgen", sondern „keines ist es nicht".
			 * Die alte Fassung las das SVG im Block; seit es als Schnipsel oben
			 * steht, hätte sie es dort gesucht und nicht gefunden, obwohl die Zusage
			 * unverändert hielt.
			 */
			'jedes Zeichen der Startseite ist für Vorlesende verborgen',
			(startseiteCodeEinzel.match(/<svg\b/g) ?? []).length > 0 &&
				(startseiteCodeEinzel.match(/<svg\b/g) ?? []).length ===
					(startseiteCodeEinzel.match(/<svg\b[\s\S]{0,400}?aria-hidden="true"/g) ?? []).length,
		],
		/*
		 * Block 1 vor Block 3 vor Block 2, gemessen an den drei Marken statt
		 * behauptet.
		 *
		 * **Die zwei letzten stehen seit dem 2026-09-15 getauscht** und weichen
		 * damit von der Reihenfolge in AD-14 ab: der Pool `Zum Erledigen` steht vor
		 * `Wer übernimmt`. Entscheid Manuel — wer auf die Seite kommt, um etwas zu
		 * tun, findet den Vorrat zuerst, die Zusage auf einen Termin danach. Die
		 * Begründung steht bei den Blöcken in `+page.svelte`.
		 *
		 * Was die Wache trägt, ist unverändert: dass der Diensthinweis oben bleibt
		 * und die zwei Abschnitte in **einer** festgelegten Reihenfolge stehen. Ein
		 * Tausch aus Versehen fällt hier weiterhin auf.
		 */
		[
			'er steht nach dem Diensthinweis und nach der Marke des Pools',
			startseiteCodeEinzel.indexOf('{#if data.dienst !== null}') <
				startseiteCodeEinzel.indexOf('id="offen-marke"') &&
				startseiteCodeEinzel.indexOf('id="offen-marke"') <
					startseiteCodeEinzel.indexOf('id="einzel-marke"'),
		],
	] as const;
	pruefen(
		'Block 2 auf / steht unbedingt, die Liste darin bedingt — und nach Dienst und Pool',
		fehlendeTeile(blockTeile).length === 0,
		`fehlt: ${fehlendeTeile(blockTeile).join(', ')}`
	);

	/*
	 * **Die zwei Abschnitte sind zuklappbar — und werden offen geliefert.**
	 *
	 * **Drei, und die Besetzung hat an einem Tag zweimal gewechselt.** Vom
	 * 2026-09-13 an war die Ernte der dritte; sie steht seit dem 2026-09-17 als
	 * Zeile mit Zahl und Pfeil da und klappt nichts mehr auf. Am selben Tag ist
	 * der Abschnitt mit den eigenen Zusagen an ihre Stelle getreten — er war
	 * vorher eine Kachel ohne Griff. Die Zahl steht hier von Hand und bricht bei
	 * jedem Abschnitt, der dazu- oder wegkommt; das ist Absicht und die Stelle, an
	 * der jemand den neuen Abschnitt auf `open`, Griff und Kennung ansieht.
	 *
	 * Das `open` ist hier die eigentliche Behauptung und nicht der Aufklapper.
	 * AD-14 verlangt, dass man beim Öffnen der Seite sieht, was zu tun ist; ein
	 * Abschnitt, der zugeklappt ausgeliefert wird, bricht das, ohne dass jemand
	 * eine Regel verletzt hätte — er hält jede andere Zusage ein und verbirgt
	 * trotzdem, dass Setzlinge abzuholen sind. Genau der Fall, gegen den die
	 * Prevents-Klausel von AD-14 geschrieben ist.
	 *
	 * Der Zustand wird nirgends gespeichert: es gibt keinen Speicher und keinen
	 * Cookie dafür, und damit stellt jedes Laden wieder den offenen Zustand her.
	 *
	 * Der primäre Knopf steht **ausserhalb** des zweiten Aufklappers: er legt etwas
	 * an, statt etwas anzuzeigen, und muss auch bei weggeklappter Liste erreichbar
	 * bleiben.
	 */
	const aufklappTeile = [
		[
			// Das Muster liest die Klassenliste tolerant: der Abschnitt mit den
			// eigenen Zusagen trägt seit dem 2026-09-17 zusätzlich `meine` für seine
			// Kante links. Ein Vergleich auf die genaue Zeichenkette hätte ihn beim
			// Umbau still aus der Zählung fallen lassen.
			// **Drei, und der Rückblick ist der vierte Aufklapper, der keiner ist.**
			// Er kam am 2026-09-20 als eigener Abschnitt dazu und ist am selben Tag
			// in den Pool gewandert (Entscheid Manuel: vier Kacheln sind zu viele);
			// seither trägt er `class="rueckblick"` und keine Abschnittsklasse. Die
			// Zahl steht weiter von Hand — sie ist die Stelle, an der ein vierter
			// Abschnitt auffällt, statt still danebenzustehen.
			'es sind genau drei Abschnitts-Aufklapper',
			(startseiteCodeEinzel.match(/<details class="abschnitt[^"]*">/g) ?? []).length === 3,
		],
		[
			// **Vier Griffe auf drei Abschnitte**: der Rückblick trägt denselben
			// Griff, weil er dieselbe Rolle hat — die Form hängt an der Rolle und
			// nicht an der Ebene. Die zwei Zahlen zählen darum Verschiedenes und
			// bewegen sich nicht gemeinsam.
			'alle vier Aufklapper tragen einen Griff',
			(startseiteCodeEinzel.match(/<summary class="abschnitt__griff">/g) ?? []).length === 4,
		],
		[
			/*
			 * **Umgekehrt seit dem 2026-09-17** (Entscheid Manuel): die drei
			 * Abschnitte kommen **zugeklappt**. Bis dahin stand hier das Gegenteil,
			 * mit AD-14 als Begründung — man soll beim Öffnen sehen, was ansteht.
			 *
			 * Die Begründung ist nicht gefallen, ihre Voraussetzung ist es. Sie
			 * trug, solange der Griff nur einen Titel hatte; seit er Zeichen, **Zahl**
			 * und Titel trägt, steht die Lage im Griff, und zugeklappt verbirgt er
			 * den Inhalt und nicht die Lage. Genau diese Unterscheidung verlangt
			 * AD-14.
			 *
			 * Das `open` wird **irgendwo** im Tag gesucht und nicht direkt hinter
			 * `<details`: davor steht eine Klasse, und das Muster darf nicht an der
			 * Reihenfolge der Attribute hängen. Genau daran ist es am 2026-09-13
			 * schon einmal still falsch geworden.
			 */
			'keiner wird offen ausgeliefert',
			!/<details[^>]*\sopen[\s>][^>]*>\s*<summary class="abschnitt__griff">/.test(
				startseiteCodeEinzel
			),
		],
		[
			// Der Griff trägt seit dem 2026-09-11 die Zahl statt eines Titels — die
			// Zahl **ist** die Überschrift. Was er sagt, prüft die Griff-Wache weiter
			// oben; hier steht nur, dass er da ist.
			/*
			 * **Drei `h2` und ein `h3`**, seit der Rückblick im Pool steht: er ist
			 * dem Abschnitt darüber untergeordnet, und die Überschriftenliste eines
			 * Screenreaders bildet genau diese Ordnung ab. Gemessen werden beide
			 * Ebenen zusammen — und die Aufteilung darunter, damit ein `h2` an
			 * dieser Stelle auffällt statt still die Gliederung zu ebnen.
			 */
			'alle vier Griffe tragen einen Satz mit Kennung',
			(startseiteCodeEinzel.match(/<h[23] class="griff__satz" id="[a-z-]+">/g) ?? []).length === 4,
		],
		[
			'und der Rückblick im Pool steht eine Ebene tiefer',
			(startseiteCodeEinzel.match(/<h2 class="griff__satz" id="[a-z-]+">/g) ?? []).length === 3 &&
				/<h3 class="griff__satz" id="zuletzt-marke">/.test(startseiteCodeEinzel),
		],
		/*
		 * **Und er liegt wirklich im Pool** — die Anordnung, um die es bei diesem
		 * Umbau ging (Entscheid Manuel, 2026-09-20: vier Kacheln untereinander
		 * sind zu viele).
		 *
		 * Gemessen wird an den Stellen im Quelltext, und drei Vergleiche sagen
		 * zusammen, was ein einzelner nicht sagt:
		 *
		 *   nach `offen-marke`   er steht **im** Pool und nicht davor.
		 *   vor `einzel-marke`   er verlässt ihn nicht wieder nach unten — sonst
		 *                        stünde er zwischen den zwei Abschnitten und wäre
		 *                        genau die vierte Kachel von vorher.
		 *   nach `+ Aufgabe`     er steht **zuunterst**, hinter dem Erfassen-Knopf.
		 *                        Der Knopf ist die Handlung, die man im Beet sucht;
		 *                        der Rückblick ist die Ausnahme. Die Reihenfolge
		 *                        ist die Häufigkeit.
		 *
		 * Ein Umzug nach oben, nach unten oder aus dem Pool heraus macht diese
		 * Zeile rot — und das ist die Stelle, an der jemand die Begründung am
		 * Markup noch einmal liest, bevor er sie umkehrt.
		 */
		[
			'und er liegt im Pool, hinter dem Erfassen-Knopf und vor Block 2',
			(() => {
				const pool = startseiteCodeEinzel.indexOf('id="offen-marke"');
				const knopf = startseiteCodeEinzel.indexOf('+ Aufgabe');
				const rueckblick = startseiteCodeEinzel.indexOf('class="rueckblick"');
				const block2 = startseiteCodeEinzel.indexOf('id="einzel-marke"');
				return (
					pool !== -1 &&
					knopf !== -1 &&
					rueckblick !== -1 &&
					block2 !== -1 &&
					pool < knopf &&
					knopf < rueckblick &&
					rueckblick < block2
				);
			})(),
		],
		[
			// Seit dem 2026-09-11 umgekehrt: die primären Knöpfe liegen **in** ihren
			// Abschnitten. Der Preis — zugeklappt kein Erfassen — ist am Knopf
			// ausgeschrieben; getragen wird er davon, dass der Zustand nirgends
			// gespeichert ist.
			'und die primären Knöpfe liegen in ihren Abschnitten',
			startseiteCodeEinzel.lastIndexOf('class="button-primary"') <
				startseiteCodeEinzel.lastIndexOf('</details>'),
		],
	] as const;
	pruefen(
		'alle Aufklapper auf / sind aufklappbar und werden zugeklappt ausgeliefert',
		fehlendeTeile(aufklappTeile).length === 0,
		`fehlt: ${fehlendeTeile(aufklappTeile).join(', ')}`
	);

	/*
	 * **Der Weg ohne JavaScript, am Markup festgenagelt.** Die action beantwortet
	 * den ersten POST mit `art: 'fragen'` — das ist oben ausgeführt belegt. Was
	 * hier fehlen könnte, ohne dass jene Behauptung rot würde, ist die Stelle,
	 * die diese Antwort **anzeigt**: ohne sie bekäme ein Browser ohne JavaScript
	 * ein Dokument, in dem nichts von der Frage steht, und der Knopf sähe wirkungslos
	 * aus.
	 */
	const jsFreiTeile = [
		['die Antwort `fragen` wird gerendert', /form\.art === 'fragen'/.test(startseiteCodeEinzel)],
		['der Bestätigungssatz steht im Markup', /uebernahmeSatz\(frage\)/.test(einzelBlock)],
		[
			'und trägt die Marke bestaetigt in einem versteckten Feld',
			/<input type="hidden" name="bestaetigt" value="1" \/>/.test(einzelBlock),
		],
		[
			'das Formular der Zeile ist ein echtes POST-Formular auf ?/uebernehmen',
			/<form[\s\S]{0,200}?method="POST"[\s\S]{0,80}?action="\?\/uebernehmen"/.test(einzelBlock),
		],
		[
			'und `Abbrechen` steht vor dem Zusage-Knopf',
			einzelBlock.indexOf('>Abbrechen<') > 0 &&
				einzelBlock.indexOf('>Abbrechen<') < einzelBlock.lastIndexOf('{UEBERNEHMEN_KNOPF}'),
		],
	] as const;
	pruefen(
		'die Bestätigung trägt auch ohne JavaScript — sie wird als Dokument gerendert',
		fehlendeTeile(jsFreiTeile).length === 0,
		`fehlt: ${fehlendeTeile(jsFreiTeile).join(', ')}`
	);

	/*
	 * **Die Zeile trägt entweder ihren Knopf oder ihre Frage, nie beides.**
	 * Befund aus dem Review zu dieser Story: ohne die Bedingung stünde unter der
	 * offenen Frage noch der Knopf, der dieselbe action ein zweites Mal abschickt
	 * und damit nur dieselbe Frage noch einmal stellt — und nach dem Hydrieren
	 * eines Frage-Dokuments öffnete er den Dialog **über** der sichtbaren Frage.
	 * Zwei gleich beschriftete Knöpfe in einer Zeile sind ausserdem für jede
	 * Person ununterscheidbar, die sie einzeln vorgelesen bekommt.
	 */
	const knopfBlock = /\{#if !frageHier\}[\s\S]*?\{\/if\}/.exec(einzelBlock)?.[0] ?? '';
	const zweiKnoepfeTeile = [
		['der Knopf der Zeile hängt an {#if !frageHier}', knopfBlock !== ''],
		['und das ist wirklich sein Formular', /action="\?\/uebernehmen"/.test(knopfBlock)],
		[
			'die Frage hängt an derselben Bedingung, nur umgekehrt',
			/\{#if frageHier && frage !== null\}/.test(einzelBlock),
		],
	] as const;
	pruefen(
		'eine Zeile mit offener Frage zeigt ihren Übernehmen-Knopf nicht mehr',
		fehlendeTeile(zweiKnoepfeTeile).length === 0,
		`fehlt: ${fehlendeTeile(zweiKnoepfeTeile).join(', ')}`
	);

	/*
	 * **Die Frage kann ihre Zeile verlieren, und dann sagt es jemand.** Zwischen
	 * der Antwort der action und dem Rendern läuft die load erneut; hat in diesem
	 * Fenster jemand anders zugesagt, steht die Aufgabe nicht mehr in
	 * `data.einzelaufgaben`, und die Frage hätte keine Zeile mehr, an der sie
	 * erscheinen könnte. Ohne diesen Zweig fiele sie lautlos aus — der Knopf sähe
	 * aus, als hätte er nichts getan. Ebenfalls ein Befund aus dem Review.
	 */
	const verlusteTeile = [
		[
			'die Zeile zur Frage wird gesucht',
			/const frageZeile = \$derived\(/.test(startseiteCodeEinzel) &&
				/data\.einzelaufgaben\.find\(\(zeile\) => zeile\.id === frage\.id\)/.test(
					startseiteCodeEinzel
				),
		],
		[
			'fehlt sie, sagt die Fehlerregion den geteilten Satz',
			/frage !== null && frageZeile === undefined\s*\? EINZELAUFGABE_NICHT_ANSPRECHBAR/.test(
				startseiteCodeEinzel
			),
		],
		[
			'und der Satz kommt aus dem geteilten Modul',
			/import \{[^}]*\bEINZELAUFGABE_NICHT_ANSPRECHBAR\b[^}]*\} from '\$lib\/texte';/.test(
				startseiteCodeEinzel
			),
		],
		[
			'die Ansage oben nennt die Frage nur, solange ihre Zeile steht',
			/form\.art === 'fragen' && frageZeile !== undefined/.test(startseiteCodeEinzel),
		],
	] as const;
	pruefen(
		'verliert die Frage ihre Zeile, fällt sie nicht lautlos aus',
		fehlendeTeile(verlusteTeile).length === 0,
		`fehlt: ${fehlendeTeile(verlusteTeile).join(', ')}`
	);

	/*
	 * **Abbrechen ändert nichts, und das steht in der Form der zwei Wege.**
	 * Im Dokument ist `Abbrechen` ein Link auf `/` — ein GET, das die Antwort der
	 * action verwirft. Im Dialog ist es ein `type="button"`, das nur schliesst.
	 * Wäre einer der beiden ein `submit`, verwandelte sich das Verwerfen in eine
	 * Zusage, und keine Behauptung über einen Rückgabewert sähe es.
	 */
	const abbrechenTeile = [
		[
			'im Dokument ist Abbrechen ein Link auf /',
			/<a class="button-quiet" href=\{resolve\('\/'\)\}>Abbrechen<\/a>/.test(einzelBlock),
		],
		[
			'im Dialog ist es ein type="button", das nur schliesst',
			/<button[^>]*type="button"[\s\S]{0,200}?onclick=\{\(\) => dialog\?\.close\(\)\}/.test(
				startseiteCodeEinzel
			),
		],
		[
			'und keiner der beiden trägt die Marke bestaetigt',
			!/Abbrechen[\s\S]{0,120}?name="bestaetigt"/.test(startseiteCodeEinzel),
		],
	] as const;
	pruefen(
		'Abbrechen verwirft — auf beiden Wegen, und keiner davon schickt ab',
		fehlendeTeile(abbrechenTeile).length === 0,
		`fehlt: ${fehlendeTeile(abbrechenTeile).join(', ')}`
	);

	/*
	 * **Der Weg mit JavaScript, ausgeführt statt behauptet.**
	 *
	 * Bis zum Review vom 2026-08-30 war der ganze abgesicherte Bereich dieser
	 * Story der Ausfallweg: `smoke:http` kennt kein JavaScript, und die
	 * Rückruf-Schleife weiter oben schneidet nur `return async (…) => {` — den
	 * synchronen Pfeil von `versandFragen` sah sie nie. Die Probe darauf war eine
	 * ausgeführte Mutation: `cancel()` gestrichen, und der ganze Lauf blieb grün,
	 * während die Person den Dialog **und** den ins Dokument gerenderten
	 * Frageblock nebeneinander gesehen hätte. Genau der Zustand, gegen den
	 * `zweiKnoepfeTeile` gebaut wurde.
	 *
	 * Gemessen wird der geschnittene Rumpf und nicht die Datei: `cancel()` kommt
	 * auf dieser Seite dreimal vor, und eine Suche über das Ganze bliebe grün,
	 * wenn ausgerechnet dieser eine Aufruf verschwände.
	 */
	/*
	 * Geschnitten wird am **Körper** und nicht am Fund. `function versandFragen(
	 * aufgabe: { id: number; … })` trägt seine eigene geschweifte Klammer für den
	 * Typ, und glatterRumpf nähme die — es käme `id: number; titel: string; …`
	 * heraus statt des Rumpfs. Dieselbe Falle wie beim Pfeil in der Rückruf-
	 * Schleife weiter oben, und sie ist hier zweimal gemessen: die erste Fassung
	 * schnitt drei Typannotationen und machte drei Zeilen rot.
	 *
	 * `koerperRumpf` sucht darum die erste `{` auf **Klammertiefe null** — also
	 * die, die nach der schliessenden Parameterklammer kommt.
	 */
	const koerperRumpf = (quelle: string, name: string): string => {
		const start = quelle.indexOf(name);
		if (start < 0) return '';
		let tiefe = 0;
		for (let i = start; i < quelle.length; i += 1) {
			const z = quelle[i];
			if (z === '(') tiefe += 1;
			else if (z === ')') tiefe -= 1;
			else if (z === '{' && tiefe === 0) return glatterRumpf(quelle, i);
		}
		return '';
	};

	const fragenRumpf = koerperRumpf(startseiteCodeEinzel, 'function versandFragen');
	const fragenTeile = [
		['der Rumpf ist überhaupt geschnitten', fragenRumpf !== ''],
		['er bricht den Versand ab', /cancel\(\);/.test(fragenRumpf)],
		[
			'der Ausstieg ohne Dialog steht **vor** dem Abbruch',
			fragenRumpf.indexOf('dialog === null') >= 0 &&
				fragenRumpf.indexOf('dialog === null') < fragenRumpf.indexOf('cancel();'),
		],
		[
			'und dieser Ausstieg fängt den Wurf ab, statt gar nichts zurückzugeben',
			/dialog === null[\s\S]*?result\.type === 'error'[\s\S]*?VERSAND_FEHLGESCHLAGEN[\s\S]*?cancel\(\);/.test(
				fragenRumpf
			),
		],
		['ein laufender Versand öffnet nichts', /if \(imFlug\) return;/.test(fragenRumpf)],
		['und sonst wird gefragt', /uebernahmeFragen\(aufgabe\)/.test(fragenRumpf)],
	] as const;
	pruefen(
		'der Knopf in der Zeile schickt nie ab — und sein Ausfallweg fängt den Wurf trotzdem',
		fehlendeTeile(fragenTeile).length === 0,
		`fehlt: ${fehlendeTeile(fragenTeile).join(', ')}`
	);

	/*
	 * **Das Öffnen des Dialogs, in der Reihenfolge, auf die es ankommt.**
	 *
	 * `tick()` vor dem Zugriff auf den Abbrechen-Knopf: der Inhalt des Dialogs
	 * hängt an `zuUebernehmen`, und Svelte baut den DOM erst nach der Zuweisung.
	 * Und `focus()` **nach** `showModal()`: ohne den Griff fokussierte der Dialog
	 * sein erstes fokussierbares Element — den Übernehmen-Knopf —, und ein Enter
	 * direkt nach dem Öffnen wäre eine Zusage, die niemand gelesen hat. Beide
	 * Zeilen liessen sich vor diesem Review streichen, ohne dass ein Lauf rot wurde.
	 */
	const oeffnenRumpf = koerperRumpf(startseiteCodeEinzel, 'async function uebernahmeFragen');
	const oeffnenTeile = [
		['der Rumpf ist überhaupt geschnitten', oeffnenRumpf !== ''],
		[
			'ohne gebundenen Dialog geschieht nichts',
			/if \(dialog === null\) return;/.test(oeffnenRumpf),
		],
		[
			'der Inhalt entsteht vor dem Warten',
			/zuUebernehmen = aufgabe;[\s\S]*?await tick\(\);/.test(oeffnenRumpf),
		],
		[
			'ohne Abbrechen-Knopf wird nicht geöffnet, sondern ein Satz gesagt',
			/abbrechenKnopf === null[\s\S]*?VERSAND_FEHLGESCHLAGEN[\s\S]*?return;/.test(oeffnenRumpf),
		],
		[
			'und der Fokus geht **nach** dem Öffnen auf Abbrechen',
			oeffnenRumpf.indexOf('dialog.showModal();') >= 0 &&
				oeffnenRumpf.indexOf('dialog.showModal();') <
					oeffnenRumpf.indexOf('abbrechenKnopf.focus();'),
		],
	] as const;
	pruefen(
		'der Dialog geht erst auf, wenn sein Inhalt steht — und der Daumen landet auf Abbrechen',
		fehlendeTeile(oeffnenTeile).length === 0,
		`fehlt: ${fehlendeTeile(oeffnenTeile).join(', ')}`
	);

	/*
	 * **Der zweite Schritt: schliessen, bevor irgendetwas anderes geschieht.**
	 * `close()` gibt den Fokus an das Element zurück, das ihn vor `showModal()`
	 * hatte; eine danach gesetzte Position überschriebe es wieder. Das Gegenstück
	 * auf /verwaltung trägt diese Behauptung seit Story 1.3, das hiesige fehlte.
	 */
	const bestaetigenRumpf = koerperRumpf(startseiteCodeEinzel, 'const versandBestaetigen');
	const bestaetigenTeile = [
		['der Rumpf ist überhaupt geschnitten', bestaetigenRumpf !== ''],
		[
			'der Dialog schliesst **vor** dem Aktualisieren',
			bestaetigenRumpf.indexOf('dialog?.close();') >= 0 &&
				bestaetigenRumpf.indexOf('dialog?.close();') < bestaetigenRumpf.indexOf('await update()'),
		],
		[
			'und nach einer geglückten Übernahme holt die Meldung den Fokus',
			/artVon\(result\) === 'uebernommen'[\s\S]*?meldungKasten\?\.focus\(\)/.test(bestaetigenRumpf),
		],
	] as const;
	pruefen(
		'der Dialog gibt den Fokus zurück, bevor die Meldung ihn holt',
		fehlendeTeile(bestaetigenTeile).length === 0,
		`fehlt: ${fehlendeTeile(bestaetigenTeile).join(', ')}`
	);

	/*
	 * **Beide Bestätigungswege tragen denselben Text.** Der Satz aus
	 * `uebernahmeSatz` stand schon auf beiden; die **Folge** — der Grund, warum
	 * diese eine Handlung überhaupt bestätigt wird — trug bis zum Review vom
	 * 2026-08-30 allein der Dialog. Entschieden: sie ist Substanz und keine
	 * Aufwertung, und darum steht sie jetzt auf beiden Wegen und als Konstante an
	 * einer Stelle.
	 */
	const folgeTeile = [
		[
			'der Dialog nennt die Folge',
			/id="uebernahme-text"[\s\S]{0,200}?\{UEBERNAHME_FOLGE\}/.test(startseiteCodeEinzel),
		],
		[
			'das Dokument ohne JavaScript nennt sie auch',
			/id="einzel-frage-\{aufgabe\.id\}"[\s\S]{0,200}?\{UEBERNAHME_FOLGE\}/.test(einzelBlock),
		],
		/*
		 * **Auf einer nichtleeren Trefferliste bestehen.** Diese Zeile stand bis
		 * zum 2026-08-30 als `filter(…).every(…)` da und war damit über einer
		 * leeren Liste vakuant wahr: wer `UEBERNAHME_FOLGE` auf `''` setzte, bekam
		 * null Treffer, `.every()` über `[]` ist `true`, und die zwei
		 * Geschwisterteile darüber lesen `{UEBERNAHME_FOLGE}` im Markup und nicht
		 * seinen Wert. Die Zusage „die zwei Bestätigungswege sagen dasselbe" hätte
		 * dann gehalten, indem beide **nichts** sagen. Posten S2 der zweiten
		 * Retrospektive zu Epic 3, ein eigener Fund des Laufs.
		 *
		 * Geprüft wird darum die Trefferzahl und nicht nur die Herkunft: genau
		 * eine Datei trägt den Wortlaut, und es ist `texte.ts`. Gelesen wird
		 * kommentarfrei — eine Erwähnung in einem Kommentar ist kein Literal.
		 */
		[
			'der Wortlaut steht genau einmal im Baum, und zwar in texte.ts',
			(() => {
				const treffer = unterSrc.filter((datei) =>
					datei.text.includes('steht danach für alle daneben')
				);
				return treffer.length === 1 && treffer[0].pfad === join('src', 'lib', 'texte.ts');
			})(),
		],
		/*
		 * Und der Wert selbst, aus der Quelle gelesen statt importiert: dieses
		 * Skript lädt die Routenmodule mit nacktem Node, ein `$lib/texte` löste
		 * sich hier nicht auf. Ohne diese Zeile bliebe die Lücke halb offen — die
		 * Trefferzahl oben fiele bei `''` zwar, aber erst, weil die Zeichenkette
		 * dann nirgends mehr steht. Diese sagt es direkt: der Satz ist ein Satz.
		 */
		[
			'und die Konstante trägt wirklich einen Satz, keinen leeren String',
			(
				/export const UEBERNAHME_FOLGE = '([^']*)';/.exec(
					quelltext('src', 'lib', 'texte.ts')
				)?.[1] ?? ''
			).trim().length > 10,
		],
	] as const;
	pruefen(
		'die zwei Bestätigungswege sagen dasselbe — auch die Folge, nicht nur die Sache',
		fehlendeTeile(folgeTeile).length === 0,
		`fehlt: ${fehlendeTeile(folgeTeile).join(', ')}`
	);

	/*
	 * **Der Satz steht an einer Stelle.** Dialog und Dokument zeigen denselben
	 * Wortlaut, weil beide dieselbe Funktion rufen. Zwei Literale wären zwei
	 * Sätze, sobald jemand einen davon anfasst — und die Person, die ohne
	 * JavaScript zusagt, läse dann etwas anderes als die daneben.
	 */
	pruefenGleich(
		'`Du übernimmst:` steht genau einmal unter src/ — in uebernahmeSatz',
		unterSrc
			.filter((datei) => datei.text.includes('Du übernimmst:'))
			.map((datei) => datei.pfad)
			.join(', '),
		join('src', 'routes', '+page.svelte')
	);

	/*
	 * **Zwei Bestätigungen im ganzen Produkt und keine mehr.** Das Abhaken im
	 * Pool bleibt eine einzige Interaktion ohne Rückfrage; diese Ausnahme darf
	 * nicht dorthin ausstrahlen. Gezählt werden die <dialog>-Elemente im Baum.
	 */
	const dialogSeiten = unterSrc
		.filter((datei) => datei.pfad.endsWith('.svelte') && /<dialog\b/.test(datei.text))
		.map((datei) => datei.pfad)
		.sort();
	pruefenGleich(
		'genau zwei Bestätigungen im Produkt: der Widerruf und die Übernahme',
		dialogSeiten.join(', '),
		[join('src', 'routes', '+page.svelte'), join('src', 'routes', 'verwaltung', '+page.svelte')]
			.sort()
			.join(', ')
	);
	pruefen(
		'und der Aufgaben-Pool auf / trägt keine — kein Dialog, keine Marke bestaetigt',
		!imPool.includes('<dialog') && !imPool.includes('bestaetigt'),
		imPool === '' ? 'der {#if}-Block des Pools liess sich nicht schneiden' : '—'
	);

	/*
	 * Das `maxlength` am Titelfeld gegen die Konstante im geteilten Modul, und
	 * das Fenster am Terminfeld gegen die load. Ein Feld, das mehr zulässt als
	 * der Server annimmt, verspricht eine Eingabe, die abgewiesen wird.
	 */
	const ausschreibeKomponente = quelltext('src', 'routes', 'einzelaufgabe', '+page.svelte');
	/** Nur das Markup, ohne <script> und ohne HTML-Kommentare. */
	const ausschreibeMarkup = ausschreibeKomponente
		.slice(ausschreibeKomponente.indexOf('</script>'))
		.replace(/<!--[\s\S]*?-->/g, '');
	const feldTeileEinzel = [
		[
			// Abgeleitet und nicht abgeschrieben: das Attribut liest den Wert aus der
			// load, und die load gibt die Konstante — belegt eine Zeile weiter oben.
			'maxlength kommt aus der load und nicht als Literal',
			/maxlength=\{data\.titelGrenze\}/.test(ausschreibeKomponente) &&
				!/maxlength="[0-9]/.test(ausschreibeKomponente),
		],
		['min kommt aus der load', /min=\{data\.terminFrueheste\}/.test(ausschreibeKomponente)],
		['max ebenso', /max=\{data\.terminSpaeteste\}/.test(ausschreibeKomponente)],
		[
			// Nur im Markup gezählt und ohne Kommentare: das Wort steht sonst auch in
			// der Begründung darüber, und die Zahl zählte dann Prosa.
			'beide Felder sind Pflicht',
			(ausschreibeMarkup.match(/\brequired\b/g) ?? []).length === 2,
		],
	] as const;
	pruefen(
		'die Felder auf /einzelaufgabe tragen dieselben Grenzen wie die action',
		fehlendeTeile(feldTeileEinzel).length === 0,
		`fehlt: ${fehlendeTeile(feldTeileEinzel).join(', ')}`
	);

	// -----------------------------------------------------------------------
	// Story 4.1 — Referenz-Sheets lesen und schreiben
	// -----------------------------------------------------------------------
	/*
	 * Die Faltung des Freitexts, ausgeführt und nicht beschrieben.
	 *
	 * Sie ist der Kern der Story: „Absätze und Zeilenumbrüche bleiben beim
	 * Anzeigen erhalten" ist die einzige Formatierungszusage eines Blatts, und
	 * sie steht und fällt mit dieser Funktion. Ein Blatt-Freitext, der durch
	 * `aufgabentextFalten` liefe, wäre eine Textwand — die Gegenprobe darunter
	 * belegt genau das und ist der Grund, warum es ein zweites Modul gibt.
	 */
	const absatzText = 'Gute Nachbarn\n\nKohl und Sellerie.';
	const faltungTeile = [
		['der Absatz bleibt stehen', blatttextFalten(absatzText) === absatzText],
		['ein einzelner Umbruch bleibt', blatttextFalten('eins\nzwei') === 'eins\nzwei'],
		['\\r\\n wird zu \\n', blatttextFalten('eins\r\nzwei') === 'eins\nzwei'],
		['ein einzelnes \\r ebenso', blatttextFalten('eins\rzwei') === 'eins\nzwei'],
		[
			'Leerraum am Zeilenende fällt, die Leerzeile bleibt',
			blatttextFalten('eins   \n   \nzwei') === 'eins\n\nzwei',
		],
		['drei und mehr Umbrüche werden zu zweien', blatttextFalten('a\n\n\n\n\nb') === 'a\n\nb'],
		['aussen wird getrimmt', blatttextFalten('\n\n  a  \n\n') === 'a'],
		['ein Text aus lauter unsichtbaren Zeichen faltet auf leer', blatttextFalten('​ ​\n​') === ''],
		[
			'Leerraum **innerhalb** einer Zeile bleibt unangetastet',
			blatttextFalten('a    b') === 'a    b',
		],
	] as const;
	pruefen(
		'blatttextFalten lässt Absätze stehen und räumt alles andere auf',
		fehlendeTeile(faltungTeile).length === 0,
		`fehlt: ${fehlendeTeile(faltungTeile).join(', ')}`
	);
	/*
	 * Die Gegenprobe, und sie ist die Begründung des Moduls in ausführbarer Form:
	 * derselbe Text durch den Aufgabenfalter verliert seine Absätze. Wer die zwei
	 * je zusammenlegt, macht diese Zeile rot.
	 */
	pruefen(
		'und aufgabentextFalten frässe sie — darum zwei Module und nicht eines',
		aufgabentextFalten(absatzText) === 'Gute Nachbarn Kohl und Sellerie.',
		JSON.stringify(aufgabentextFalten(absatzText))
	);

	/*
	 * Die Deutung. Die Sätze kommen als **Wert** aus dem geteilten Modul und
	 * nicht als abgeschriebenes Literal — dieselbe Begründung wie bei NAME_FEHLT:
	 * die Zusage lautet nicht „dieser Wortlaut", sondern „beide Routen werfen
	 * dieselbe Regel".
	 */
	const grenzTitel = 'a'.repeat(AUFGABE_HOECHSTLAENGE);
	const grenzText = 'b'.repeat(BLATT_HOECHSTLAENGE);
	const pruefungTeile = [
		[
			'der leere Titel fällt mit BLATT_TITEL_FEHLT',
			JSON.stringify(blattTitelPruefen('  ​ ')) === JSON.stringify({ fehler: BLATT_TITEL_FEHLT }),
		],
		[
			'genau auf der Grenze geht der Titel durch',
			JSON.stringify(blattTitelPruefen(grenzTitel)) === JSON.stringify({ titel: grenzTitel }),
		],
		[
			'ein Zeichen darüber fällt er',
			JSON.stringify(blattTitelPruefen(`${grenzTitel}a`)) ===
				JSON.stringify({ fehler: BLATT_TITEL_ZU_LANG }),
		],
		[
			'ein Emoji zählt als **ein** Codepoint und nicht als zwei',
			'titel' in blattTitelPruefen(`${'a'.repeat(AUFGABE_HOECHSTLAENGE - 1)}🥕`),
		],
		[
			'der leere Text fällt mit BLATT_TEXT_FEHLT',
			JSON.stringify(blattTextPruefen('\n\n \n')) === JSON.stringify({ fehler: BLATT_TEXT_FEHLT }),
		],
		[
			'genau auf der Grenze geht der Text durch',
			JSON.stringify(blattTextPruefen(grenzText)) === JSON.stringify({ text: grenzText }),
		],
		[
			'ein Zeichen darüber fällt er',
			JSON.stringify(blattTextPruefen(`${grenzText}b`)) ===
				JSON.stringify({ fehler: BLATT_TEXT_ZU_LANG }),
		],
	] as const;
	pruefen(
		'die zwei Blatt-Prüfungen werfen die Sätze des geteilten Moduls',
		fehlendeTeile(pruefungTeile).length === 0,
		`fehlt: ${fehlendeTeile(pruefungTeile).join(', ')}`
	);

	const wissen = await wissenLaden();
	const blatt = await blattseiteLaden();

	/*
	 * **Die load von /wissen nimmt seit dem 2026-09-20 ein Ereignis** — der
	 * Absatz sagte bis dahin das Gegenteil: „Die load von /wissen nimmt kein
	 * Ereignis: alle sehen dieselbe Liste. Der Aufruf ohne Argument ist die
	 * Behauptung." Der erste Satz stimmt weiter, der zweite nicht mehr: sie liest
	 * `?geloescht` aus der Adresse, seit das Löschen auf /wissen/[id] hierher
	 * weiterleitet. **Alle sehen weiterhin dieselbe Liste** — locals liest sie
	 * nach wie vor nicht, und die Blätter hängen an keiner Person.
	 */
	const leereListe = await routenausgang(() =>
		wissen.load(alsMitglied('/wissen', null).alsRequestEvent())
	);
	pruefen(
		'die load von /wissen läuft ohne Ereignis und zeigt anfangs nichts',
		Array.isArray(wertVon(leereListe).blaetter) &&
			(wertVon(leereListe).blaetter as unknown[]).length === 0,
		JSON.stringify(wertVon(leereListe).blaetter ?? null)
	);
	pruefen(
		'und sie gibt die zwei Grenzen aus den Konstanten weiter',
		wertVon(leereListe).titelGrenze === AUFGABE_HOECHSTLAENGE &&
			wertVon(leereListe).textGrenze === BLATT_HOECHSTLAENGE,
		JSON.stringify(wertVon(leereListe))
	);

	/*
	 * Anlegen. Weitergeleitet wird auf **das Blatt** und nicht auf die Liste: wer
	 * gerade zwei Absätze getippt hat, sähe dort nur eine Zeile mehr.
	 */
	const angelegt = await routenausgang(() =>
		wissen.actions.anlegen(
			alsMitglied('/wissen', null, {
				titel: '  Gute   Nachbarn  ',
				text: absatzText,
			}).alsRequestEvent()
		)
	);
	pruefen(
		'anlegen leitet mit 303 auf das frische Blatt weiter',
		angelegt.art === 'weiter' &&
			angelegt.status === 303 &&
			/^\/wissen\/[0-9]+\?angelegt$/.test(angelegt.ort),
		angelegt.art === 'weiter' ? `${angelegt.status} auf ${angelegt.ort}` : `Ausgang ${angelegt.art}`
	);
	const ersteId = Number(
		(/^\/wissen\/([0-9]+)/.exec(angelegt.art === 'weiter' ? angelegt.ort : '') ?? ['', '0'])[1]
	);

	/*
	 * Gespeichert wird die **gefaltete** Fassung — der Titel einzeilig und
	 * zusammengezogen, der Freitext mit seinen Absätzen.
	 */
	const ersteZeile = datenbank().select().from(sheets).where(eq(sheets.id, ersteId)).get();
	pruefen(
		'gespeichert ist die gefaltete Fassung: Titel einzeilig, Absätze im Text',
		ersteZeile?.titel === 'Gute Nachbarn' && ersteZeile?.text === absatzText,
		JSON.stringify(ersteZeile ?? null)
	);
	/*
	 * **Keine Autorenspalte, keine Version, kein updated_at** — die Zusage der
	 * Story, gelesen an der Zeile selbst und nicht am Schema-Quelltext: eine
	 * Spalte, die eine spätere Migration nachträgt, fällt hier auf.
	 */
	pruefenGleich(
		'die Zeile trägt genau vier Spalten — ohne Autor, ohne Version, ohne updated_at',
		Object.keys(ersteZeile ?? {})
			.sort()
			.join(', '),
		'createdAt, id, text, titel'
	);

	/*
	 * Die Liste. Sie trägt **nur** Kennung und Titel: der Freitext eines Blatts
	 * kann achttausend Zeichen tragen, und ihn für eine Titelliste mitzuliefern
	 * hiesse, ihn ins ausgelieferte HTML jeder Listenansicht zu legen.
	 */
	await routenausgang(() =>
		wissen.actions.anlegen(
			alsMitglied('/wissen', null, {
				titel: 'Anbau im Tunnel',
				text: 'Früh und warm.',
			}).alsRequestEvent()
		)
	);
	const zweiBlaetter = wertVon(
		await routenausgang(() => wissen.load(alsMitglied('/wissen', null).alsRequestEvent()))
	).blaetter as {
		id: number;
		titel: string;
		fundstelle: string | null;
	}[];
	pruefenGleich(
		'die Liste ordnet nach dem Titel und nicht nach der Zeit',
		zweiBlaetter.map((zeile) => zeile.titel).join(' | '),
		'Anbau im Tunnel | Gute Nachbarn'
	);
	/*
	 * **Und sie ordnet ohne Rücksicht auf die Grossschreibung.** Ohne
	 * `COLLATE NOCASE` gilt SQLites Byte-Ordnung, und die stellt alle
	 * Grossbuchstaben vor alle kleinen: `zucchini` stünde dann hinter beiden
	 * grossgeschriebenen statt zwischen ihnen. Ein einziges klein angefangenes
	 * Blatt genügt, damit die Liste kaputt aussieht — Review-Befund zu Story 4.1,
	 * und die Zeile hier ist der Beleg, dass die Sortierregel wirklich greift.
	 */
	await routenausgang(() =>
		wissen.actions.anlegen(
			alsMitglied('/wissen', null, { titel: 'zucchini', text: 'Viel Platz.' }).alsRequestEvent()
		)
	);
	pruefenGleich(
		'und die Grossschreibung entscheidet dabei nicht mit',
		(
			wertVon(
				await routenausgang(() => wissen.load(alsMitglied('/wissen', null).alsRequestEvent()))
			).blaetter as { titel: string }[]
		)
			.map((zeile) => zeile.titel)
			.join(' | '),
		'Anbau im Tunnel | Gute Nachbarn | zucchini'
	);
	/*
	 * **Die Felder sind drei seit dem 2026-09-20, und die Zusage ist dieselbe
	 * geblieben.** Bis dahin hiess sie „nur Kennung und Titel"; mit der Suche
	 * kommt `fundstelle` dazu — ein Ausschnitt von höchstens
	 * FUNDSTELLE_LAENGE Zeichen, und **nur** an einer Trefferzeile, deren Titel
	 * den Begriff nicht schon trägt.
	 *
	 * Die Feldliste allein sagte das nicht mehr. Die zweite Zeile darunter
	 * misst darum, was die erste meinte: der **volle** Freitext steht nicht in
	 * den Seitendaten. Das ist die schärfere Behauptung — sie hielte auch dann,
	 * wenn jemand den Text unter einem dritten Namen mitgäbe.
	 */
	pruefenGleich(
		'und sie trägt Kennung, Titel und die Fundstelle — mehr nicht',
		[...new Set(zweiBlaetter.flatMap((zeile) => Object.keys(zeile)))].sort().join(', '),
		'fundstelle, id, titel'
	);
	pruefen(
		'ohne Suche ist keine Fundstelle gesetzt, und der Freitext steht nirgends',
		zweiBlaetter.every((zeile) => zeile.fundstelle === null) &&
			!JSON.stringify(zweiBlaetter).includes('Kohl und Sellerie'),
		JSON.stringify(zweiBlaetter)
	);

	/*
	 * Das einzelne Blatt. `createdAt` reist nicht mit — ein Zeitpunkt in den
	 * Seitendaten wäre der erste Schritt zu einem „zuletzt geändert", das diese
	 * Story ausdrücklich nicht baut.
	 */
	const gelesen = await routenausgang(() =>
		blatt.load(alsMitglied(`/wissen/${ersteId}`, null).alsServerLoadEvent())
	);
	pruefenGleich(
		'das Blatt kommt mit Titel und Text und ohne Zeitstempel',
		JSON.stringify(wertVon(gelesen).blatt ?? null),
		JSON.stringify({ id: ersteId, titel: 'Gute Nachbarn', text: absatzText })
	);
	pruefen(
		'und die Meldung eines Anlegens überlebt die Weiterleitung',
		wertVon(
			await routenausgang(() =>
				blatt.load(alsMitglied(`/wissen/${ersteId}?angelegt`, null).alsServerLoadEvent())
			)
		).angelegt === true,
		'?angelegt wurde nicht gelesen'
	);

	/*
	 * Ändern. Wer ändert, ändert für alle — es entsteht **keine** zweite Zeile,
	 * und der vorige Stand ist fort. Genau das heisst „keine Versionen".
	 */
	const geaendert = await routenausgang(() =>
		blatt.actions.aendern(
			alsMitglied(`/wissen/${ersteId}`, null, {
				titel: 'Gute Nachbarn',
				text: 'Kohl mag Sellerie.\n\nZwiebel mag Karotte.',
			}).alsRequestEvent()
		)
	);
	pruefen(
		'aendern leitet mit 303 auf dasselbe Blatt zurück',
		geaendert.art === 'weiter' &&
			geaendert.status === 303 &&
			geaendert.ort === `/wissen/${ersteId}?geaendert`,
		geaendert.art === 'weiter'
			? `${geaendert.status} auf ${geaendert.ort}`
			: `Ausgang ${geaendert.art}`
	);
	pruefen(
		'die Änderung gilt für alle — dieselbe Zeile, kein zweiter Datensatz',
		datenbank().select().from(sheets).all().length === 3 &&
			datenbank().select().from(sheets).where(eq(sheets.id, ersteId)).get()?.text ===
				'Kohl mag Sellerie.\n\nZwiebel mag Karotte.',
		JSON.stringify(datenbank().select().from(sheets).all())
	);

	/*
	 * Die Abweisungen. Jede legt **nichts** an und ändert **nichts**, und jede
	 * trägt **beide** Eingaben zurück — der Titel über `eingabe`, der Freitext
	 * über `zweiteEingabe`. Der zweite Rückweg in abweisen.ts ist für genau
	 * diesen Fall entstanden: ein Blatt-Freitext kann achttausend Zeichen tragen,
	 * und ohne JavaScript ist fort, was nicht zurückreist.
	 */
	const vorAbweisungen = JSON.stringify(datenbank().select().from(sheets).all());
	const langerText = 'Ein langer Text mit Absatz.\n\nUnd noch einer.';
	/*
	 * **Der Rückweg trägt die Zeilenenden des Formulars und nicht die des
	 * Modells** — und das ist keine Nachlässigkeit, sondern die Zeile, die
	 * belegt, warum `blatttextFalten` seinen zweiten Schritt hat.
	 *
	 * Ein mehrzeiliges Feld reist als multipart-Rumpf, und dort sind die
	 * Zeilenenden CRLF: was der Browser sendet, ist `\r\n`, egal was jemand
	 * getippt hat. Gemessen an dieser Attrappe, die einen echten FormData-Rumpf
	 * baut und parst — nicht vermutet.
	 *
	 * Der Wert geht unverändert zurück ins Feld, und das ist richtig: er hat den
	 * Falter nie durchlaufen, denn ein abgewiesener Versand speichert nichts.
	 * Gefaltet wird erst der Versand, der durchkommt.
	 */
	const langerTextImFormular = langerText.replace(/\n/g, '\r\n');
	const ohneTitel = await routenausgang(() =>
		wissen.actions.anlegen(
			alsMitglied('/wissen', null, { titel: '   ', text: langerText }).alsRequestEvent()
		)
	);
	abgewiesen('ein Blatt ohne Titel entsteht nicht', ohneTitel, BLATT_TITEL_FEHLT);
	pruefenGleich(
		'und der lange Text reist trotzdem zurück — das ist der zweite Rückweg',
		textFeld(datenVon(ohneTitel), 'zweiteEingabe'),
		langerTextImFormular
	);
	const ohneText = await routenausgang(() =>
		wissen.actions.anlegen(
			alsMitglied('/wissen', null, { titel: 'Ein Titel', text: '  \n  ' }).alsRequestEvent()
		)
	);
	abgewiesen('ein Blatt ohne Text ebenso wenig', ohneText, BLATT_TEXT_FEHLT);
	pruefenGleich(
		'und der getippte Titel reist über den ersten zurück',
		textFeld(datenVon(ohneText), 'eingabe'),
		'Ein Titel'
	);
	pruefen(
		'die Meldung des Textfehlers hängt am Textfeld, nicht am Titel',
		datenVon(ohneText).feld === 'text' && datenVon(ohneTitel).feld === 'titel',
		`${JSON.stringify(datenVon(ohneText).feld)} / ${JSON.stringify(datenVon(ohneTitel).feld)}`
	);
	/*
	 * Die zwei Längengrenzen **durch die action**, nicht nur an der Prüffunktion.
	 *
	 * Die Zeilen darüber belegen, dass `blattTitelPruefen` und `blattTextPruefen`
	 * an der richtigen Stelle umschlagen. Sie belegen nicht, dass die actions sie
	 * überhaupt rufen — eine Route, die eine eigene Zahl mitbrächte, bliebe dort
	 * grün. Die zwei Zeilen hier schliessen genau diese Lücke, und sie rechnen die
	 * Überlänge aus den Konstanten statt sie hinzuschreiben.
	 */
	abgewiesen(
		'ein zu langer Titel fällt in der action, nicht erst in der Datenbank',
		await routenausgang(() =>
			wissen.actions.anlegen(
				alsMitglied('/wissen', null, {
					titel: 'a'.repeat(AUFGABE_HOECHSTLAENGE + 1),
					text: langerText,
				}).alsRequestEvent()
			)
		),
		BLATT_TITEL_ZU_LANG
	);
	abgewiesen(
		'und ein zu langer Freitext ebenso',
		await routenausgang(() =>
			wissen.actions.anlegen(
				alsMitglied('/wissen', null, {
					titel: 'Ein Titel',
					text: 'b'.repeat(BLATT_HOECHSTLAENGE + 1),
				}).alsRequestEvent()
			)
		),
		BLATT_TEXT_ZU_LANG
	);

	const aendernOhneTitel = await routenausgang(() =>
		blatt.actions.aendern(
			alsMitglied(`/wissen/${ersteId}`, null, { titel: '', text: langerText }).alsRequestEvent()
		)
	);
	abgewiesen('dieselbe Regel wirft beim Ändern', aendernOhneTitel, BLATT_TITEL_FEHLT);
	pruefenGleich(
		'und keine der sechs Abweisungen hat etwas angelegt oder geändert',
		JSON.stringify(datenbank().select().from(sheets).all()),
		vorAbweisungen
	);

	/*
	 * Ein Datei-Upload auf ein Textfeld fällt auf dieselbe leere Eingabe wie ein
	 * leeres Feld — und damit auf denselben Satz. Jede Unterscheidung wäre eine
	 * Auskunft ohne Handlung.
	 */
	abgewiesen(
		'ein Datei-Upload auf das Titelfeld ist eine leere Eingabe',
		await routenausgang(() =>
			wissen.actions.anlegen(
				alsMitglied('/wissen', null, {
					titel: new Blob(['x'], { type: 'text/plain' }),
					text: langerText,
				}).alsRequestEvent()
			)
		),
		BLATT_TITEL_FEHLT
	);

	/*
	 * Eine Kennung, die es nicht gibt, ist ein 404 und keine leere Seite. Die
	 * nicht numerische und die unbekannte fallen auf denselben Satz — jede
	 * Unterscheidung wäre ein Kanal, an dem sich ablesen liesse, welche Blätter
	 * es gibt.
	 */
	const nichtGefunden = (name: string, pfad: string) => {
		let status = 0;
		let meldung = '';
		try {
			blatt.load(alsMitglied(pfad, null).alsServerLoadEvent());
		} catch (fehler) {
			if (isHttpError(fehler)) {
				status = fehler.status;
				meldung = fehler.body.message;
			} else {
				throw fehler;
			}
		}
		pruefen(name, status === 404 && meldung === NICHT_GEFUNDEN, `${status}: ${meldung}`);
	};
	nichtGefunden('eine unbekannte Kennung ist ein 404', '/wissen/999999');
	nichtGefunden('eine nicht numerische ebenso', '/wissen/abc');
	nichtGefunden('eine negative ebenso', '/wissen/-1');
	/*
	 * Der Dezimalfall ist der einzige, in dem `Number()` gelingt — `1.5` ist eine
	 * Zahl, nur keine ganze. Die Ziffernprüfung fängt ihn schon am Punkt ab, und
	 * `Number.isSafeInteger` ist die zweite Schranke dahinter. Der Docblock von
	 * idLesen nennt ihn seit dem ersten Entwurf; belegt war er bis zum Review
	 * dieser Story nicht.
	 */
	nichtGefunden('und eine mit Nachkommastelle ebenso', '/wissen/1.5');
	nichtGefunden('und eine leere ebenso', '/wissen/');

	/*
	 * Ein Blatt, das zwischen dem Öffnen und dem Absenden fortgekommen ist, gibt
	 * einen **Satz** und keinen 404: die Person hat gerade getippt, und ihr Text
	 * soll im Formular stehen bleiben.
	 */
	const fortgekommen = await routenausgang(() =>
		blatt.actions.aendern(
			alsMitglied('/wissen/999999', null, { titel: 'Titel', text: langerText }).alsRequestEvent()
		)
	);
	pruefen(
		'ein fortgekommenes Blatt gibt einen Satz und keinen 404 — der Text bleibt',
		fortgekommen.art === 'fehlschlag' &&
			fortgekommen.status === 400 &&
			textFeld(fortgekommen.daten, 'zweiteEingabe') === langerTextImFormular &&
			fortgekommen.daten.feld === null,
		JSON.stringify(datenVon(fortgekommen))
	);

	// =======================================================================
	// Die Suche auf /wissen
	// =======================================================================
	/*
	 * **Die zweite Suche dieses Produkts, und die einzige auf dem Server.**
	 *
	 * /archiv filtert im Browser, /wissen über die Adresse — der Unterschied
	 * liegt in den Daten und ist am Kopf von ../src/lib/suche.ts ausgeschrieben:
	 * dort sind die Zeilen ohnehin geladen, hier ist der Freitext ausdrücklich
	 * nicht geladen.
	 *
	 * Geprüft wird in zwei Lagen: die **Regeln** an Beispielen, die keine
	 * Datenbank brauchen, und der **Weg durch die load**, weil erst dort
	 * zusammenkommt, was einzeln richtig sein kann und zusammen trotzdem nichts
	 * findet.
	 */
	const sucheTeile = [
		[
			'der Begriff wird gefaltet wie jeder andere Text',
			suchbegriffFalten('  Kohl   und  Sellerie ') === 'Kohl und Sellerie',
		],
		[
			'und auf die Grenze geschnitten, nach Codepoints',
			[...suchbegriffFalten('a'.repeat(SUCHE_HOECHSTLAENGE + 50))].length === SUCHE_HOECHSTLAENGE &&
				[...suchbegriffFalten('🥕'.repeat(SUCHE_HOECHSTLAENGE + 5))].length === SUCHE_HOECHSTLAENGE,
		],
		/*
		 * **Die drei Sonderzeichen von `LIKE`.** Ohne diesen Schritt fände die
		 * Eingabe `_` jedes Blatt und die Eingabe `%` ebenso — eine Suche, die
		 * bei einem einzelnen Zeichen die ganze Liste zeigt, sieht kaputt aus.
		 */
		[
			'%, _ und der Backslash verlieren ihre Sonderbedeutung',
			alsLikeMuster('100%') === '%100\\%%' &&
				alsLikeMuster('a_b') === '%a\\_b%' &&
				alsLikeMuster('a\\b') === '%a\\\\b%',
		],
		['ein gewöhnlicher Begriff wird beidseitig eingefasst', alsLikeMuster('Kohl') === '%Kohl%'],
		[
			'die Fundstelle schneidet um den Treffer und markiert, was fehlt',
			fundstelleSchneiden('Vorn. Brennnessel in der Mitte. Hinten.', 'Brennnessel') ===
				'Vorn. Brennnessel in der Mitte. Hinten.',
		],
		[
			'ein Treffer am Anfang bekommt keine führende Ellipse',
			(fundstelleSchneiden(`Brennnessel ${'x'.repeat(300)}`, 'Brennnessel') ?? '').startsWith(
				'Brennnessel'
			),
		],
		[
			'und ein Treffer weit hinten bekommt eine',
			(fundstelleSchneiden(`${'x '.repeat(200)}Brennnessel`, 'Brennnessel') ?? '').startsWith('…'),
		],
		[
			'die Gross- und Kleinschreibung entscheidet nicht mit',
			fundstelleSchneiden('Die BRENNNESSEL steht hinten.', 'brennnessel') !== null,
		],
		[
			'und was nicht vorkommt, gibt keine Fundstelle',
			fundstelleSchneiden('Kohl und Sellerie.', 'Brennnessel') === null,
		],
	] as const;
	pruefen(
		'die Suchregeln falten, entschärfen und schneiden',
		fehlendeTeile(sucheTeile).length === 0,
		`fehlt: ${fehlendeTeile(sucheTeile).join(', ')}`
	);

	/*
	 * Und der Weg durch die load. Gesucht wird gegen den Bestand, den die
	 * Blöcke oben angelegt haben: `Gute Nachbarn` mit dem Text
	 * `Gute Nachbarn\n\nKohl und Sellerie.`, `Anbau im Tunnel` mit
	 * `Früh und warm.` und `zucchini` mit `Viel Platz.`.
	 */
	// Ein Ereignis mit Abfrageteil: die load liest ihn aus `url`, und genau das
	// ist die Zusage — die Suche steht in der Adresse und nirgends sonst.
	const gesucht = async (begriff: string) =>
		wertVon(
			await routenausgang(() =>
				wissen.load(
					alsMitglied(`/wissen?suche=${encodeURIComponent(begriff)}`, null).alsRequestEvent()
				)
			)
		);

	const trefferTitel = async (begriff: string) =>
		(((await gesucht(begriff)).blaetter ?? []) as { titel: string }[])
			.map((zeile) => zeile.titel)
			.join(' | ');

	const nachSellerie = await gesucht('Sellerie');
	const nachTunnel = await gesucht('Tunnel');
	const nachKohlMitLeerraum = await gesucht('  Kohl  ');
	const ohneSuche = wertVon(
		await routenausgang(() => wissen.load(alsMitglied('/wissen', null).alsRequestEvent()))
	);

	const findenTeile = [
		['ein Titeltreffer findet sein Blatt', (await trefferTitel('Tunnel')) === 'Anbau im Tunnel'],
		/*
		 * **Der Fall, für den diese Suche auf dem Server steht.** `Sellerie`
		 * kommt in keinem Titel vor, nur im Text von `Gute Nachbarn`. Eine Suche
		 * im Browser über die Listendaten fände ihn nicht — und genau deshalb
		 * liegt sie hier.
		 */
		['ein Texttreffer ebenso', (await trefferTitel('Sellerie')) === 'Gute Nachbarn'],
		[
			'die Gross- und Kleinschreibung entscheidet nicht mit',
			(await trefferTitel('SELLERIE')) === 'Gute Nachbarn' &&
				(await trefferTitel('tunnel')) === 'Anbau im Tunnel',
		],
		['was es nicht gibt, findet nichts', (await trefferTitel('Ananas')) === ''],
		/*
		 * **Die Gegenprobe zur Entschärfung.** Fände `_` alles, stünden hier drei
		 * Titel — das ist der Fehler, den alsLikeMuster verhindert, und er ist am
		 * echten Weg gemessen und nicht nur an der reinen Funktion.
		 */
		['ein einzelnes _ findet nicht alles', (await trefferTitel('_')) === ''],
		['und ein einzelnes % ebenso wenig', (await trefferTitel('%')) === ''],
		/*
		 * Die Fundstelle steht **nur** an einem Texttreffer. Bei `Tunnel` trägt
		 * der Titel den Begriff, und der Ausschnitt wiederholte ihn nur.
		 */
		[
			'ein Texttreffer trägt seine Fundstelle',
			(
				((nachSellerie.blaetter ?? []) as { fundstelle: string | null }[])[0]?.fundstelle ?? ''
			).includes('Sellerie'),
		],
		[
			'ein Titeltreffer trägt keine',
			((nachTunnel.blaetter ?? []) as { fundstelle: string | null }[])[0]?.fundstelle === null,
		],
		[
			'der gefaltete Begriff reist ans Feld zurück',
			textFeld(nachKohlMitLeerraum, 'suche') === 'Kohl',
		],
		['und ohne Abfrageteil ist er leer — das ist keine Suche', textFeld(ohneSuche, 'suche') === ''],
	] as const;
	pruefen(
		'die Suche auf /wissen findet über Titel und Freitext',
		fehlendeTeile(findenTeile).length === 0,
		`fehlt: ${fehlendeTeile(findenTeile).join(', ')}`
	);

	// =======================================================================
	// Die Dokumente auf /wissen — ablegen, ausliefern, wegnehmen
	// =======================================================================
	/*
	 * **Die zweite Art auf /wissen, seit dem 2026-09-20** (Entscheid Manuel:
	 * gleichberechtigt neben den Blättern).
	 *
	 * Was hier geprüft wird, teilt sich in drei Lagen, und jede hat ihren
	 * eigenen Grund, nicht bloss die nächste Zeile in einer Liste zu sein:
	 *
	 *   **Die Regeln** (dateinamenFalten, istPdfAnfang) an Beispielen, die keine
	 *   Datei brauchen. Sie sind der Grund, warum das Modul ../src/lib/dokument.ts
	 *   ohne `node:fs` auskommt: so lassen sie sich hier prüfen wie jede andere
	 *   reine Funktion.
	 *
	 *   **Der Weg durch die action**, mit einer echten `File`. Fünf Abweisungen
	 *   und ein Durchlauf — und der Durchlauf prüft das, was keine Route allein
	 *   sagt: dass Datei und Zeile zusammen entstehen.
	 *
	 *   **Die Auslieferung**, weil eine Datei hinter einem Wächter nur dann
	 *   etwas wert ist, wenn sie auch ankommt — mit dem richtigen Typ und ohne
	 *   dass der Ablagename dabei nach draussen gerät.
	 */
	const pdfBytes = (rest = '% Prüfsaat\n') => new TextEncoder().encode(`%PDF-1.4\n${rest}`);
	const alsDatei = (inhalt: Uint8Array, name: string, typ = PDF_TYP) =>
		new File([inhalt], name, { type: typ });

	const dokRegelTeile = [
		[
			'ein mitgeschickter Pfad fällt bis auf den Dateinamen weg',
			dateinamenFalten('C:\\Ablage\\Unterordner\\merkblatt.pdf') === 'merkblatt.pdf' &&
				dateinamenFalten('/tmp/../etc/passwd') === 'passwd',
		],
		[
			'ein Steuerzeichen im Namen fällt weg — keine eingeschleuste Kopfzeile',
			dateinamenFalten('merk\r\nblatt.pdf') === 'merkblatt.pdf',
		],
		[
			'ein Name, von dem nichts übrig bleibt, bekommt einen',
			dateinamenFalten('   ') === 'dokument.pdf' && dateinamenFalten('/') === 'dokument.pdf',
		],
		['der Umlaut bleibt, wie er war', dateinamenFalten('Blattläuse.pdf') === 'Blattläuse.pdf'],
		['die PDF-Kennung wird erkannt', istPdfAnfang(pdfBytes())],
		[
			'und alles andere nicht — auch das, was nur fast passt',
			!istPdfAnfang(new TextEncoder().encode('%PDF')) &&
				!istPdfAnfang(new TextEncoder().encode('<html>')) &&
				!istPdfAnfang(new Uint8Array(0)),
		],
		[
			'die Grösse wird als Satz gesetzt, mit einer Nachkommastelle erst ab MB',
			groesseAlsSatz(512) === '512 Bytes' &&
				groesseAlsSatz(2048) === '2 KB' &&
				groesseAlsSatz(1_500_000) === '1.4 MB',
		],
	] as const;
	pruefen(
		'die Dokumentregeln falten den Namen und erkennen das Format',
		fehlendeTeile(dokRegelTeile).length === 0,
		`fehlt: ${fehlendeTeile(dokRegelTeile).join(', ')}`
	);

	/*
	 * Die fünf Abweisungen. Jede prüft **einen** Satz, und jede wird mit einer
	 * Eingabe erzeugt, die nur an dieser einen Stelle falsch ist — sonst sagte
	 * ein grüner Lauf nicht, welche Prüfung gegriffen hat.
	 */
	abgewiesen(
		'hochladen ohne Titel fällt mit DOKUMENT_TITEL_FEHLT',
		await routenausgang(() =>
			wissen.actions.hochladen(
				alsMitglied('/wissen', null, {
					dokumenttitel: '   ',
					datei: alsDatei(pdfBytes(), 'merkblatt.pdf'),
				}).alsRequestEvent()
			)
		),
		DOKUMENT_TITEL_FEHLT
	);
	abgewiesen(
		'hochladen ohne Datei fällt mit DOKUMENT_DATEI_FEHLT',
		await routenausgang(() =>
			wissen.actions.hochladen(
				alsMitglied('/wissen', null, { dokumenttitel: 'Merkblatt' }).alsRequestEvent()
			)
		),
		DOKUMENT_DATEI_FEHLT
	);
	abgewiesen(
		'eine leere Datei fällt auf denselben Satz wie gar keine',
		await routenausgang(() =>
			wissen.actions.hochladen(
				alsMitglied('/wissen', null, {
					dokumenttitel: 'Merkblatt',
					datei: alsDatei(new Uint8Array(0), 'leer.pdf'),
				}).alsRequestEvent()
			)
		),
		DOKUMENT_DATEI_FEHLT
	);
	abgewiesen(
		'ein fremder Medientyp fällt mit DOKUMENT_KEIN_PDF',
		await routenausgang(() =>
			wissen.actions.hochladen(
				alsMitglied('/wissen', null, {
					dokumenttitel: 'Tabelle',
					datei: alsDatei(pdfBytes(), 'tabelle.csv', 'text/csv'),
				}).alsRequestEvent()
			)
		),
		DOKUMENT_KEIN_PDF
	);
	/*
	 * **Die schärfste der fünf**: der gemeldete Typ stimmt, der Inhalt nicht.
	 * Genau so reist eine umbenannte Datei an, und ohne die Byteprüfung läge sie
	 * danach als `application/pdf` in der Ablage. Die Wache ist damit der Beleg
	 * für den Absatz an PDF_ANFANG — nicht bloss seine Wiederholung.
	 */
	abgewiesen(
		'ein falscher Inhalt unter richtigem Typ fällt ebenso',
		await routenausgang(() =>
			wissen.actions.hochladen(
				alsMitglied('/wissen', null, {
					dokumenttitel: 'Angeblich ein PDF',
					datei: alsDatei(new TextEncoder().encode('<html>Hallo</html>'), 'merkblatt.pdf'),
				}).alsRequestEvent()
			)
		),
		DOKUMENT_KEIN_PDF
	);
	abgewiesen(
		'und eine zu grosse Datei fällt mit DOKUMENT_ZU_GROSS',
		await routenausgang(() =>
			wissen.actions.hochladen(
				alsMitglied('/wissen', null, {
					dokumenttitel: 'Fotoalbum',
					datei: alsDatei(new Uint8Array(DOKUMENT_HOECHSTGROESSE + 1), 'gross.pdf'),
				}).alsRequestEvent()
			)
		),
		DOKUMENT_ZU_GROSS
	);

	/*
	 * Und keiner der sechs hat etwas dokAbgelegt. Das ist die Zusage, die die
	 * einzelnen Sätze **nicht** machen: ein Fehlschlag, der die Datei trotzdem
	 * schreibt, füllte das Verzeichnis mit Unrat, den keine Zeile mehr findet.
	 */
	pruefenGleich('keine der sechs Abweisungen hat eine Zeile angelegt', dokumenteLesen().length, 0);

	const dokAbgelegt = await routenausgang(() =>
		wissen.actions.hochladen(
			alsMitglied('/wissen', null, {
				dokumenttitel: '  Merkblatt   Brennnesseljauche  ',
				datei: alsDatei(pdfBytes('% Inhalt des Merkblatts\n'), 'bj-2024-final.pdf'),
			}).alsRequestEvent()
		)
	);
	pruefen(
		'hochladen leitet mit 303 auf das frische Dokument weiter',
		dokAbgelegt.art === 'weiter' &&
			dokAbgelegt.status === 303 &&
			/^\/wissen\/dokument\/[0-9]+\?angelegt$/.test(dokAbgelegt.ort),
		dokAbgelegt.art === 'weiter'
			? `${dokAbgelegt.status} auf ${dokAbgelegt.ort}`
			: `Ausgang ${dokAbgelegt.art}`
	);

	const dokumentzeilen = dokumenteLesen();
	const abgelegteId = dokumentzeilen[0]?.id ?? 0;
	const dokAblageTeile = [
		['genau eine Zeile ist entstanden', dokumentzeilen.length === 1],
		[
			'der Titel ist gefaltet — wie bei einem Blatt',
			dokumentzeilen[0]?.titel === 'Merkblatt Brennnesseljauche',
		],
		[
			'die Grösse steht an der Zeile',
			dokumentzeilen[0]?.groesse === pdfBytes('% Inhalt des Merkblatts\n').byteLength,
		],
		/*
		 * **Der Ablagename verlässt die Abfrageschicht nicht.** Er ist der
		 * Schlüssel zur Datei und hat in keinem ausgelieferten HTML etwas zu
		 * suchen — dieselbe Kette wie bei `completed_by` (AD-5), mit einem anderen
		 * Grund. Gemessen am JSON der ganzen Liste, nicht an einem Feldnamen: so
		 * fällt auch auf, wenn er eines Tages unter anderem Namen mitreist.
		 */
		[
			'und der Ablagename ist nirgends in der Liste',
			!/[0-9a-f]{32}\.pdf/.test(JSON.stringify(dokumentzeilen)),
		],
		[
			'die Datei liegt wirklich da, mit genau diesem Inhalt',
			(() => {
				const ablage = dokumentAblageLesen(abgelegteId);
				if (ablage === null) return false;
				const inhalt = dateiLesen(ablage.ablage);
				return (
					inhalt !== null &&
					new TextDecoder().decode(inhalt) ===
						new TextDecoder().decode(pdfBytes('% Inhalt des Merkblatts\n'))
				);
			})(),
		],
		[
			'und sie liegt unter einem Zufallsnamen, nicht unter dem hochgeladenen',
			/^[0-9a-f]{32}\.pdf$/.test(dokumentAblageLesen(abgelegteId)?.ablage ?? ''),
		],
		[
			'der hochgeladene Name bleibt trotzdem erhalten — für den Download',
			dokumentAblageLesen(abgelegteId)?.dateiname === 'bj-2024-final.pdf',
		],
	] as const;
	pruefen(
		'das Abgelegte steht als Zeile da, und die Datei liegt daneben',
		fehlendeTeile(dokAblageTeile).length === 0,
		`fehlt: ${fehlendeTeile(dokAblageTeile).join(', ')}`
	);

	/*
	 * Die Auslieferung. Sie ist die eine Route dieses Produkts, deren Antwort
	 * kein HTML ist — und darum die eine, deren Kopfzeilen selbst der Gegenstand
	 * sind.
	 */
	const dateiroute = await dateirouteLaden();
	const dokAntwort = dateiroute.GET({ params: { id: String(abgelegteId) } });
	const dokGeliefert = new Uint8Array(await dokAntwort.arrayBuffer());
	const dokKopfTeile = [
		['sie antwortet mit 200', dokAntwort.status === 200],
		[
			'und mit genau den Bytes der Datei',
			istPdfAnfang(dokGeliefert) && dokGeliefert.byteLength > 0,
		],
		['als application/pdf', dokAntwort.headers.get('content-type') === PDF_TYP],
		[
			'inline und mit dem hochgeladenen Namen, zweimal geschrieben',
			(dokAntwort.headers.get('content-disposition') ?? '').startsWith(
				'inline; filename="bj-2024-final.pdf"'
			) && (dokAntwort.headers.get('content-disposition') ?? '').includes("filename*=UTF-8''"),
		],
		/*
		 * Die zwei Schutzkopfzeilen. `nosniff` verbietet dem Browser, den Typ zu
		 * erraten, `sandbox` nimmt dem Dokument Skripte und Formulare — beides
		 * gehört zu einem Format mit eigener Ausführungsschicht, und beides fiele
		 * still weg, wenn niemand danach sähe.
		 */
		[
			'mit nosniff und sandbox',
			dokAntwort.headers.get('x-content-type-options') === 'nosniff' &&
				dokAntwort.headers.get('content-security-policy') === 'sandbox',
		],
		[
			'und als private, damit kein Zwischenspeicher sie weitergibt',
			(dokAntwort.headers.get('cache-control') ?? '').includes('private'),
		],
	] as const;
	pruefen(
		'die Dateiroute liefert das PDF mit den Kopfzeilen, die es braucht',
		fehlendeTeile(dokKopfTeile).length === 0,
		`fehlt: ${fehlendeTeile(dokKopfTeile).join(', ')}`
	);

	/*
	 * Und die zwei Wege ins Leere. Eine erfundene Kennung und eine nicht
	 * numerische fallen auf denselben 404 — jede Unterscheidung wäre ein Kanal,
	 * an dem sich ablesen liesse, welche Dokumente es gibt.
	 */
	const dateiNichtGefunden = (name: string, id: string) => {
		let status = 0;
		try {
			dateiroute.GET({ params: { id } });
		} catch (fehler) {
			if (isHttpError(fehler)) status = fehler.status;
			else throw fehler;
		}
		pruefen(name, status === 404, `Status ${status}`);
	};
	dateiNichtGefunden('eine erfundene Kennung gibt einen 404', String(abgelegteId + 999));
	dateiNichtGefunden('eine nicht numerische ebenso', 'abc');

	/*
	 * Das Löschen. Dieselbe dreiteilige Zusage wie beim Blatt — die Schranke,
	 * die Rückfrage, der Vollzug —, und eine vierte, die es beim Blatt nicht
	 * gibt: die **Datei** muss mit verschwinden.
	 */
	const dokumentseite = await dokumentseiteLaden();
	const dokumentPfad = `/wissen/dokument/${abgelegteId}`;
	const ablageVorDemLoeschen = dokumentAblageLesen(abgelegteId)?.ablage ?? '';

	wegGeleitet(
		'löschen ohne Adminrechte führt auf / — ohne zu verraten, ob es die Kennung gibt',
		await routenausgang(() =>
			dokumentseite.actions.loeschen(
				alsMitglied(dokumentPfad, nico, { bestaetigt: '1' }).alsRequestEvent()
			)
		)
	);
	pruefen(
		'und das Dokument steht noch da',
		dokumenteLesen().length === 1 && dateiLesen(ablageVorDemLoeschen) !== null,
		`${dokumenteLesen().length} Zeile(n)`
	);

	const dokGefragt = await routenausgang(() =>
		dokumentseite.actions.loeschen(alsMitglied(dokumentPfad, vera, {}).alsRequestEvent())
	);
	pruefen(
		'der erste POST fragt zurück und nennt Titel und Dateinamen',
		dokGefragt.art === 'wert' &&
			textFeld(wertVon(dokGefragt), 'art') === 'fragenLoeschen' &&
			textFeld(wertVon(dokGefragt), 'titel') === 'Merkblatt Brennnesseljauche' &&
			textFeld(wertVon(dokGefragt), 'dateiname') === 'bj-2024-final.pdf',
		JSON.stringify(wertVon(dokGefragt))
	);
	pruefen(
		'und er hat nichts weggenommen',
		dokumenteLesen().length === 1 && dateiLesen(ablageVorDemLoeschen) !== null,
		`${dokumenteLesen().length} Zeile(n)`
	);

	const dokGeloescht = await routenausgang(() =>
		dokumentseite.actions.loeschen(
			alsMitglied(dokumentPfad, vera, { bestaetigt: '1' }).alsRequestEvent()
		)
	);
	pruefen(
		'der zweite POST löscht und leitet auf die Liste mit ?geloescht',
		dokGeloescht.art === 'weiter' &&
			dokGeloescht.status === 303 &&
			dokGeloescht.ort === '/wissen?geloescht',
		dokGeloescht.art === 'weiter'
			? `${dokGeloescht.status} auf ${dokGeloescht.ort}`
			: `Ausgang ${dokGeloescht.art}`
	);
	/*
	 * **Die Zeile und die Datei, beide.** Das ist die Zusage, die diese Wache
	 * hat und keine andere haben kann: eine gelöschte Zeile über einer
	 * liegengebliebenen Datei sähe in jeder Oberfläche richtig aus, und das
	 * Verzeichnis füllte sich über Jahre mit Inhalten, die niemand mehr
	 * zuordnen kann.
	 */
	pruefen(
		'die Zeile ist fort — und die Datei mit ihr',
		dokumenteLesen().length === 0 && dateiLesen(ablageVorDemLoeschen) === null,
		`${dokumenteLesen().length} Zeile(n), Datei ${dateiLesen(ablageVorDemLoeschen) === null ? 'fort' : 'noch da'}`
	);

	/*
	 * Und die zwei Seiten selbst: die Grenzen kommen aus der load und nicht als
	 * Literal ins Markup, beide Felder sind Pflicht, und der Freitext wird als
	 * Ausdruck gesetzt und nie über Sveltes rohe HTML-Direktive — sonst wäre ein
	 * Blatt eine Stelle, an der jedes Mitglied Markup in die Seite jedes anderen
	 * schreibt.
	 */
	const nurMarkup = (quelle: string) =>
		quelle.slice(quelle.indexOf('</script>')).replace(/<!--[\s\S]*?-->/g, '');
	const wissenKomponente = quelltext('src', 'routes', 'wissen', '+page.svelte');
	const blattKomponente = quelltext('src', 'routes', 'wissen', '[id]', '+page.svelte');
	const feldTeileBlatt = [
		[
			'maxlength kommt auf /wissen aus der load',
			/maxlength=\{data\.titelGrenze\}/.test(wissenKomponente) &&
				/maxlength=\{data\.textGrenze\}/.test(wissenKomponente) &&
				!/maxlength="[0-9]/.test(wissenKomponente),
		],
		[
			'und am Blatt ebenso',
			/maxlength=\{data\.titelGrenze\}/.test(blattKomponente) &&
				/maxlength=\{data\.textGrenze\}/.test(blattKomponente) &&
				!/maxlength="[0-9]/.test(blattKomponente),
		],
		[
			// **Vier seit dem 2026-09-20**: die Seite trägt zwei Formulare, und das
			// zweite hat ebenfalls zwei Pflichtfelder — Titel und Datei. Die Zahl
			// steht weiter von Hand: sie ist die Stelle, an der ein fünftes Feld
			// auffällt, statt still ohne `required` danebenzustehen.
			'alle vier Felder sind Pflicht — auf /wissen',
			(nurMarkup(wissenKomponente).match(/\brequired\b/g) ?? []).length === 4,
		],
		['und am Blatt', (nurMarkup(blattKomponente).match(/\brequired\b/g) ?? []).length === 2],
		[
			'der Freitext steht als Ausdruck, nie als rohes HTML',
			!/\{@html/.test(wissenKomponente) && !/\{@html/.test(blattKomponente),
		],
		[
			'die Absätze trägt white-space: pre-wrap und kein Zerlegen im Markup',
			/white-space:\s*pre-wrap/.test(blattKomponente),
		],
		[
			'beide Formulare tragen ein literales action="?/…"',
			/action="\?\/anlegen"/.test(wissenKomponente) && /action="\?\/aendern"/.test(blattKomponente),
		],
		/*
		 * **Das Ablegen-Formular, seit dem 2026-09-20.** Die vier Teile sind
		 * einzeln klein und zusammen die Zusage, dass ein Upload überhaupt
		 * ankommt:
		 *
		 *   enctype   ohne ihn schickt der Browser vom Dateifeld nur den **Namen**
		 *             als Text. Der Fehlschlag sähe aus wie „keine Datei gewählt",
		 *             obwohl eine gewählt war — die Sorte Fehler, die man an der
		 *             Oberfläche sucht und im Markup findet.
		 *   action    literal, wie überall, wegen Gate-Regel 11.
		 *   accept    filtert den Dateidialog. Es prüft nichts — geprüft wird auf
		 *             dem Server —, aber es ist der Unterschied zwischen einem
		 *             Griff und einer Suche durch den ganzen Speicher des Telefons.
		 *   Grenze    kommt aus der load und steht nicht als Literal im Markup,
		 *             wie die zwei Längengrenzen darüber und aus demselben Grund.
		 */
		[
			'das Ablegen-Formular trägt enctype, literales action und accept',
			/enctype="multipart\/form-data"/.test(wissenKomponente) &&
				/action="\?\/hochladen"/.test(wissenKomponente) &&
				/accept="application\/pdf"/.test(wissenKomponente),
		],
		/*
		 * **Das Suchformular, seit dem 2026-09-20.** Es ist das einzige Formular
		 * dieser Anwendung mit `method="GET"`, und die vier Teile sind die
		 * Zusage, dass es das auch bleibt:
		 *
		 *   GET        eine Suche ändert nichts. Ein POST machte aus jedem
		 *              Zurück-Knopf eine Nachfrage des Browsers, ob das Formular
		 *              erneut geschickt werden soll.
		 *   kein action ein GET-Formular ohne Ziel schickt an die eigene Adresse,
		 *              und genau das ist gewollt. Ein `action="?/…"` hier wäre
		 *              eine form action, die es nicht gibt.
		 *   name       der Parameter heisst `suche`, und die load liest genau
		 *              diesen Namen. Zwei Schreibweisen wären eine Suche, die
		 *              stumm nichts filtert.
		 *   kein enhance  `use:enhance` gehört zu einem POST. Am GET-Formular
		 *              wäre es ein Versand, der die Adresse nicht ändert — und
		 *              damit fiele die Zusage, dass die Suche teilbar ist.
		 */
		[
			'die Suche ist ein GET-Formular mit dem Feld `suche` und ohne action',
			/<form[^>]*\bclass="suche"[^>]*\bmethod="GET"/.test(nurMarkup(wissenKomponente)) &&
				/name="suche"/.test(wissenKomponente) &&
				!/<form[^>]*\bclass="suche"[^>]*\baction=/.test(nurMarkup(wissenKomponente)) &&
				!/<form[^>]*\bclass="suche"[^>]*use:enhance/.test(nurMarkup(wissenKomponente)),
		],
		[
			'und ihre Grenze kommt aus der load wie die drei anderen',
			/maxlength=\{data\.suchgrenze\}/.test(wissenKomponente),
		],
		[
			'und die Dateigrenze kommt aus der load, nicht als Literal ins Markup',
			/\{data\.dateigrenzeMb\} MB/.test(wissenKomponente) &&
				!/[0-9]+ MB\b/.test(nurMarkup(wissenKomponente)),
		],
		[
			'und beide benutzen die geteilte Zeilenform statt einer eigenen Hülle',
			/class="zeilenform"/.test(wissenKomponente) && /class="zeilenform"/.test(blattKomponente),
		],
	] as const;
	pruefen(
		'die zwei Wissen-Seiten tragen dieselben Grenzen wie ihre actions',
		fehlendeTeile(feldTeileBlatt).length === 0,
		`fehlt: ${fehlendeTeile(feldTeileBlatt).join(', ')}`
	);

	/*
	 * **Die Verdrahtung beider Formulare**, in der Bauform der Behauptung über
	 * /aufgabe weiter oben und aus demselben Grund.
	 *
	 * Der teure Fehler, gegen den sie steht: `name="text"` in `name="freitext"`
	 * umbenannt. `formular.get('text')` gibt dann immer null, **jeder** Versand
	 * endet mit `Ein Blatt ohne Text steht leer in der Liste`, und die ganze
	 * Prüfliste bliebe grün — die Behauptungen oben bauen ihr FormData selbst und
	 * kennen das Markup nicht, und smoke:http baut seine URLSearchParams ebenso.
	 * Gate-Regel 11 hält nur den **Aktionsnamen** gegen die Nachbardatei, nie die
	 * Feldnamen. Der Review zu Story 4.1 hat die Lücke gefunden; die Behauptung
	 * gab es für /aufgabe, /monatsplan und /verwaltung schon.
	 *
	 * Die zwei Wertbindungen stehen mit drin, und die eine am Textfeld ist die
	 * schärfste Zeile des Blocks: `zweiteEingabe` gegen `eingabe` zu vertauschen
	 * ist der wahrscheinlichste Griff daneben — zwei Zeichenketten in derselben
	 * Nutzlast —, und die Folge wäre, dass nach einer Abweisung der **Titel** im
	 * Textfeld stünde und der getippte Freitext fort wäre. Genau der Verlust, für
	 * den der zweite Rückweg gebaut wurde.
	 */
	const verdrahtungBlatt = [
		['/wissen: name="titel" am Feld', /<input\b[^>]*\bname="titel"/.test(wissenKomponente)],
		['/wissen: name="text" am Feld', /<textarea\b[^>]*\bname="text"/.test(wissenKomponente)],
		[
			'/wissen: der Titel kommt aus titelWert',
			/<input\b[^>]*\bvalue=\{titelWert\}/.test(wissenKomponente),
		],
		[
			'/wissen: der Freitext aus textWert — und der liest zweiteEingabe',
			/>\{'\\n' \+ textWert\}<\/textarea/.test(wissenKomponente) &&
				/const textWert = \$derived\([^;]*form\.zweiteEingabe/.test(wissenKomponente),
		],
		[
			'/wissen: use:enhance={versand} am Formular',
			/<form\b[^>]*use:enhance=\{versand\}/.test(wissenKomponente),
		],
		['/wissen/[id]: name="titel" am Feld', /<input\b[^>]*\bname="titel"/.test(blattKomponente)],
		['/wissen/[id]: name="text" am Feld', /<textarea\b[^>]*\bname="text"/.test(blattKomponente)],
		[
			'/wissen/[id]: der Titel kommt aus titelWert',
			/<input\b[^>]*\bvalue=\{titelWert\}/.test(blattKomponente),
		],
		[
			'/wissen/[id]: der Freitext aus textWert — und der liest zweiteEingabe',
			/>\{'\\n' \+ textWert\}<\/textarea/.test(blattKomponente) &&
				/const textWert = \$derived\([\s\S]*?form\.zweiteEingabe/.test(blattKomponente),
		],
		[
			'/wissen/[id]: use:enhance={versand} am Formular',
			/<form\b[^>]*use:enhance=\{versand\}/.test(blattKomponente),
		],
		[
			'beide klappen nach einer Abweisung vom Server aus auf',
			/<details class="zeilenform" open=\{abgewiesen\}>/.test(wissenKomponente) &&
				/<details class="zeilenform" open=\{abgewiesen\}>/.test(blattKomponente),
		],
		[
			// Die zwei Fehlersätze hängen über aria-describedby an ihren Feldern, und
			// die Ziel-Ids müssen es geben — sonst zeigt das Attribut ins Leere.
			'die vier Fehlersätze tragen die Ids, auf die aria-describedby zeigt',
			/<p\b[^>]*\bid="neu-titel-fehler"/.test(wissenKomponente) &&
				/<p\b[^>]*\bid="neu-text-fehler"/.test(wissenKomponente) &&
				/<p\b[^>]*\bid="aendern-titel-fehler"/.test(blattKomponente) &&
				/<p\b[^>]*\bid="aendern-text-fehler"/.test(blattKomponente),
		],
		[
			// Der Erfolgssatz weicht dem Fehlersatz — sonst stünde `Angelegt.` neben
			// einer Abweisung des Änderns. Review-Befund zu Story 4.1.
			'die Rückmeldung am Blatt schweigt, solange eine Abweisung ansteht',
			/const rueckmeldung = \$derived\(\s*form !== null \? ''/.test(blattKomponente),
		],
	] as const;
	pruefen(
		'beide Wissen-Formulare sind vollständig verdrahtet',
		fehlendeTeile(verdrahtungBlatt).length === 0,
		`fehlt: ${fehlendeTeile(verdrahtungBlatt).join(', ')}`
	);

	// -----------------------------------------------------------------------
	// Die Ordnung der Wellnessbehandlung und die Fälligkeit darin
	// -----------------------------------------------------------------------
	/*
	 * **Die zwei Regeln hängen zusammen, und genau das ist die Gefahr.**
	 *
	 * Bis zum 2026-09-20 nahm `letzteJeStelle` je Stelle die **erste** Zeile und
	 * verliess sich darauf, dass die Abfrage jüngste zuerst liefert. An dem Tag
	 * bekam die Seite eine Ordnung nach Beet — und damit wäre die Fälligkeit
	 * still falsch geworden: sie hätte die **älteste** Anwendung je Stelle für
	 * die jüngste gehalten, und zwar ohne eine einzige rote Zeile. Die Startseite
	 * hätte weiterhin eine Zahl gezeigt, nur die falsche.
	 *
	 * Diese Behauptungen sind die Antwort darauf. Die erste misst die Ordnung,
	 * die zweite, dass die Fälligkeit **nicht mehr** an ihr hängt — dieselbe
	 * Auswahl aus beiden Richtungen.
	 */
	const proben = [
		{
			id: 1,
			mittel: 'Schachtelhalm',
			kultur: 'Tomaten',
			ort: 'Beet 12',
			angewendetAm: 300,
			intervallTage: 14,
		},
		{
			id: 2,
			mittel: 'Brennnessel',
			kultur: 'Kohl',
			ort: 'Beet 3',
			angewendetAm: 100,
			intervallTage: 21,
		},
		{
			id: 3,
			mittel: 'Gesteinsmehl',
			kultur: null,
			ort: 'Beet 3',
			angewendetAm: 200,
			intervallTage: null,
		},
		{ id: 4, mittel: 'Kompost', kultur: null, ort: null, angewendetAm: 400, intervallTage: null },
		{
			id: 5,
			mittel: 'Brennnessel',
			kultur: 'Kohl',
			ort: 'Beet 3',
			angewendetAm: 500,
			intervallTage: 21,
		},
	];
	pruefenGleich(
		'nachBeet ordnet natürlich — Beet 3 vor Beet 12 —, Kultur vor Ohne, und Ortlose zuunterst',
		JSON.stringify(nachBeet(proben).map((zeile) => zeile.id)),
		JSON.stringify([5, 2, 3, 1, 4])
	);
	/*
	 * **Die Mutation, gegen die das steht**, ist eine Zeichenkettensortierung:
	 * `'Beet 3'.localeCompare('Beet 12')` ergibt 1, und damit stünde Beet 12
	 * zuerst. Bei vierzig durchnummerierten Beeten ist das keine Marotte, sondern
	 * eine Liste, in der man sein Beet nicht findet.
	 */
	const ausBeetordnung = letzteJeStelle(nachBeet(proben)).map((zeile) => zeile.id);
	const ausGegenrichtung = letzteJeStelle([...nachBeet(proben)].reverse()).map((zeile) => zeile.id);
	pruefen(
		'letzteJeStelle wählt dieselben Zeilen, aus welcher Richtung sie auch kommen — id 2 fällt gegen die jüngere 5',
		JSON.stringify([...ausBeetordnung].sort()) === JSON.stringify([...ausGegenrichtung].sort()) &&
			!ausBeetordnung.includes(2) &&
			ausBeetordnung.includes(5),
		`${JSON.stringify(ausBeetordnung)} gegen ${JSON.stringify(ausGegenrichtung)}`
	);

	/*
	 * **Die Bündelung des Tagebuchs: Beet > Kultur > Mittel** (Entscheid Manuel,
	 * 2026-10-12, spec-wellness-tagebuch-gebuendelt.md). Je Zeile der I/O-Matrix
	 * eine Behauptung an der reinen Funktion, dazu drei Ränder: verschränkte
	 * Beete, der Gleichstand am selben Tag und die leere Eingabe.
	 *
	 * **Was hier nicht steht:** die Abweisung hängt am Rendern und steht in
	 * `smoke:sicht`. Der **gerenderte** Leerzustand (`Noch nichts eingetragen.`)
	 * steht in keinem Lauf — die Saat des Sichtlaufs trägt immer Behandlungen,
	 * und das Markup jenes Zweigs ist mit dieser Änderung unberührt geblieben.
	 * Hier belegt ist nur, dass `buendeln` aus nichts nichts macht.
	 *
	 * Die Proben sind so gelegt, dass jede Zeile an einer eigenen Stelle bricht:
	 * vier Mal Schachtelhalm an den Tomaten in Beet 3 (die Wiederholung), einmal
	 * am Kohl daneben (zwei Kulturen), einmal `schachtelhalm` klein an den
	 * Tomaten, zeitlich **zwischen** die grossgeschriebenen gelegt — damit steht
	 * auch die Reihenfolge der Mittel nach ihrer jüngsten Anwendung auf dem Spiel
	 * (die Schreibweise), Kompost ganz ohne Angabe (ohne Kultur und Ort)
	 * und ein Beet 12, das natürlich hinter Beet 3 stehen muss.
	 *
	 * Gelesen wird eine Kurzform: je Mittel `[Mittel, Kennung der letzten,
	 * Anzahl, Wiederholung der letzten, Kennungen der Einträge]`. Fehlt die
	 * gesuchte Gruppe, ist die Kurzform `null` — die Behauptung wird rot, und der
	 * Lauf geht weiter, statt an einem TypeError abzubrechen.
	 */
	const buendelProben = [
		{
			id: 1,
			mittel: 'Schachtelhalm',
			kultur: 'Tomaten',
			ort: 'Beet 3',
			angewendetAm: 100,
			intervallTage: 14,
		},
		{
			id: 2,
			mittel: 'Schachtelhalm',
			kultur: 'Tomaten',
			ort: 'Beet 3',
			angewendetAm: 200,
			intervallTage: 14,
		},
		{
			id: 3,
			mittel: 'Schachtelhalm',
			kultur: 'Tomaten',
			ort: 'Beet 3',
			angewendetAm: 300,
			intervallTage: null,
		},
		{
			id: 4,
			mittel: 'Schachtelhalm',
			kultur: 'Tomaten',
			ort: 'Beet 3',
			angewendetAm: 400,
			intervallTage: 14,
		},
		{
			id: 5,
			mittel: 'Schachtelhalm',
			kultur: 'Kohl',
			ort: 'Beet 3',
			angewendetAm: 250,
			intervallTage: 14,
		},
		{ id: 6, mittel: 'Kompost', kultur: null, ort: null, angewendetAm: 50, intervallTage: null },
		{
			id: 7,
			mittel: 'schachtelhalm',
			kultur: 'Tomaten',
			ort: 'Beet 3',
			angewendetAm: 350,
			intervallTage: null,
		},
		{
			id: 8,
			mittel: 'Brennnessel',
			kultur: 'Tomaten',
			ort: 'Beet 12',
			angewendetAm: 10,
			intervallTage: 21,
		},
	];
	const gebuendelt = buendeln(buendelProben);
	type Kurzform = [string, number, number, number | null, number[]][] | null;
	const kurzformAus = (
		buendel: ReturnType<typeof buendeln>,
		ort: string | null,
		kultur: string | null
	): Kurzform =>
		buendel
			.find((beet) => beet.ort === ort)
			?.kulturen.find((eintrag) => eintrag.kultur === kultur)
			?.mittel.map((mittel) => [
				mittel.mittel,
				mittel.letzte.id,
				mittel.eintraege.length,
				mittel.letzte.intervallTage,
				mittel.eintraege.map((zeile) => zeile.id),
			]) ?? null;
	const kurzform = (ort: string | null, kultur: string | null): string =>
		JSON.stringify(kurzformAus(gebuendelt, ort, kultur));
	pruefenGleich(
		'buendeln: vier Mal dasselbe Mittel an derselben Kultur im selben Beet ist eine Karte — letzte zuerst, Anzahl 4, Wiederholung der jüngsten',
		JSON.stringify(kurzformAus(gebuendelt, 'Beet 3', 'Tomaten')?.[0] ?? null),
		JSON.stringify(['Schachtelhalm', 4, 4, 14, [4, 3, 2, 1]])
	);
	pruefenGleich(
		'buendeln: dasselbe Mittel an zwei Kulturen eines Beets ergibt ein Beet mit zwei Kulturtiteln, je mit eigener Karte',
		JSON.stringify(
			gebuendelt
				.filter((beet) => beet.ort === 'Beet 3')
				.map((beet) => beet.kulturen.map((eintrag) => eintrag.kultur))
		) +
			' ' +
			kurzform('Beet 3', 'Kohl'),
		JSON.stringify([['Kohl', 'Tomaten']]) + ' ' + JSON.stringify([['Schachtelhalm', 5, 1, 14, [5]]])
	);
	pruefenGleich(
		'buendeln: Beete natürlich geordnet, das ohne Ort zuunterst und darin die Kultur null',
		JSON.stringify(
			gebuendelt.map((beet) => [beet.ort, beet.kulturen.map((eintrag) => eintrag.kultur)])
		) +
			' ' +
			kurzform(null, null),
		JSON.stringify([
			['Beet 3', ['Kohl', 'Tomaten']],
			['Beet 12', ['Tomaten']],
			[null, [null]],
		]) +
			' ' +
			JSON.stringify([['Kompost', 6, 1, null, [6]]])
	);
	/*
	 * **Die Mutation, gegen die das steht**, vorgeführt am 2026-10-12: der
	 * Mittelschlüssel in `buendeln` über `zeile.mittel.toLowerCase()` gebildet
	 * statt über `stelle`. Dann fallen `Schachtelhalm` und `schachtelhalm` in eine
	 * Karte mit fünf Einträgen, und diese Zeile wird rot — mit ihr die erste,
	 * deren Anzahl auf 5 springt. Eine zweite Mutation, ebenfalls vorgeführt:
	 * `buendeln` ohne `nachBeet` über die Zeilen in Eingabereihenfolge — alle
	 * vier Zeilen werden rot (Beet ohne Ort mitten zwischen den Beeten, Kohl
	 * hinter Tomaten, letzte Anwendung 1 statt 4).
	 */
	pruefenGleich(
		'buendeln: `Schachtelhalm` und `schachtelhalm` sind zwei Karten, die jüngere Anwendung zuerst',
		kurzform('Beet 3', 'Tomaten'),
		JSON.stringify([
			['Schachtelhalm', 4, 4, 14, [4, 3, 2, 1]],
			['schachtelhalm', 7, 1, null, [7]],
		])
	);

	/*
	 * **Verschränkte Beete.** `natuerlich` hält `Beet 03` und `Beet 3` für
	 * gleich (die Ziffern vergleichen sich als Zahlen), `nachBeet` ordnet ihre
	 * Zeilen darum nur nach dem Tag — und sie liegen ineinander. Gebündelt wird
	 * trotzdem Zeichen für Zeichen: zwei Beete, nicht drei. Die erste Hälfte der
	 * Behauptung hält fest, dass die Probe wirklich verschränkt ist; ohne sie
	 * prüfte die zweite nach einer Änderung an `natuerlich` nichts mehr.
	 *
	 * Vorgeführt am 2026-10-12: `buendeln` mit einem Vergleich gegen die
	 * Vorgängerzeile statt der Zuordnung ergibt drei Beete, und die Zeile wird
	 * rot.
	 */
	const verschraenkt = [
		{
			id: 11,
			mittel: 'Kompost',
			kultur: null,
			ort: 'Beet 03',
			angewendetAm: 100,
			intervallTage: null,
		},
		{
			id: 12,
			mittel: 'Kompost',
			kultur: null,
			ort: 'Beet 3',
			angewendetAm: 200,
			intervallTage: null,
		},
		{
			id: 13,
			mittel: 'Kompost',
			kultur: null,
			ort: 'Beet 03',
			angewendetAm: 300,
			intervallTage: null,
		},
	];
	pruefenGleich(
		'buendeln: `Beet 03` und `Beet 3` liegen in nachBeet verschränkt und ergeben trotzdem genau zwei Beete',
		JSON.stringify([
			nachBeet(verschraenkt).map((zeile) => zeile.ort),
			buendeln(verschraenkt).map((beet) => [
				beet.ort,
				beet.kulturen.flatMap((kultur) =>
					kultur.mittel.flatMap((mittel) => mittel.eintraege.map((zeile) => zeile.id))
				),
			]),
		]),
		JSON.stringify([
			['Beet 03', 'Beet 3', 'Beet 03'],
			[
				['Beet 03', [13, 11]],
				['Beet 3', [12]],
			],
		])
	);

	/*
	 * **Der Gleichstand am selben Tag.** `angewendet_am` ist ein Tagesende und
	 * für alle Zeilen eines Tages derselbe Wert; dann gewinnt die höhere
	 * Kennung als `letzte` — dieselbe Wahl wie in `letzteJeStelle`, sonst
	 * stünde auf der Karte eine andere Wiederholung, als `Steht wieder an`
	 * rechnet. Die zwei Zeilen tragen darum verschiedene Wiederholungen.
	 *
	 * Vorgeführt am 2026-10-12: `letzte` bei jeder weiteren Zeile überschrieben
	 * (also die zuletzt gelesene statt der ersten) macht diese Zeile rot.
	 */
	const gleicherTag = [
		{
			id: 20,
			mittel: 'Jauche',
			kultur: 'Kohl',
			ort: 'Beet 5',
			angewendetAm: 500,
			intervallTage: 14,
		},
		{
			id: 21,
			mittel: 'Jauche',
			kultur: 'Kohl',
			ort: 'Beet 5',
			angewendetAm: 500,
			intervallTage: 7,
		},
	];
	pruefenGleich(
		'buendeln: zwei Anwendungen am selben Tag — die höhere Kennung ist die letzte, mit ihrer Wiederholung',
		JSON.stringify(kurzformAus(buendeln(gleicherTag), 'Beet 5', 'Kohl')),
		JSON.stringify([['Jauche', 21, 2, 7, [21, 20]]])
	);

	pruefenGleich('buendeln: aus keiner Zeile wird kein Beet', JSON.stringify(buendeln([])), '[]');

	// -----------------------------------------------------------------------
	// /ernte nach Beet — die Gliederung als reine Funktion
	// -----------------------------------------------------------------------
	/*
	 * **Die I/O-Matrix aus spec-ernte-nach-beet.md, Zeile für Zeile, an
	 * `nachBeetGliedern` selbst.** Was gerendert zu sehen ist — zugeklappt,
	 * Trefferfelder, die offene Rückfrage ohne JavaScript —, misst `smoke:sicht`;
	 * hier steht, welche Zeile in welches Beet und unter welche Stufe fällt.
	 *
	 * Die Zeilen tragen nur, was die Funktion liest (`id`, `ort`, `status`), und
	 * kommen in der Ordnung, in der die Abfrage sie liefert: nach Rang, also
	 * `sofort` vor `stehen` vor `wachsen`.
	 *
	 * Vorgeführt am 2026-10-26, je eine Mutation:
	 *   - `anzeigestufe` gibt `status` unverändert zurück: die Zeile zu
	 *     `wachsen` wurde rot (die Zeile fiel aus jeder Stufe heraus);
	 *   - `leerZuletzt` gegen einen Zeichenvergleich getauscht: die natürliche
	 *     Ordnung wurde rot (`12` vor `16/17` vor `3`);
	 *   - der Schlüssel mit weggeschnittenen führenden Nullen gebildet (wie eine
	 *     Gruppierung über die Ordnung, die `Beet 03` und `Beet 3` für gleich
	 *     hält): `Zeichen für Zeichen` wurde rot;
	 *   - die Stufen im Beet in umgekehrter Reihenfolge: das gemischte Beet
	 *     wurde rot (`1 langsam · 1 sofort`).
	 * Die Zeile zum leeren Stand ist keine Wache gegen einen Fehler, den eine
	 * Mutation zeigen könnte, sondern die Zeile `Leer` der Matrix.
	 */
	const ernteprobe = (id: number, ort: string | null, status: Erntestatus) => ({
		id,
		ort,
		status,
	});
	const erntekurzform = (
		beete: ReturnType<typeof nachBeetGliedern<ReturnType<typeof ernteprobe>>>
	) =>
		beete.map((beet) => [
			beet.ort,
			beet.zaehler,
			beet.stufen.map((gruppe) => [gruppe.stufe, gruppe.zeilen.map((zeile) => zeile.id)]),
		]);
	pruefenGleich(
		'nachBeetGliedern: ein gemischtes Beet trägt beide Stufen, sofort zuerst, und zählt `1 sofort · 1 langsam`',
		JSON.stringify(
			erntekurzform(
				nachBeetGliedern([ernteprobe(1, 'Beet 42', 'sofort'), ernteprobe(2, 'Beet 42', 'stehen')])
			)
		),
		JSON.stringify([
			[
				'Beet 42',
				'1 sofort · 1 langsam',
				[
					['sofort', [1]],
					['stehen', [2]],
				],
			],
		])
	);
	pruefenGleich(
		'nachBeetGliedern: Orte natürlich geordnet — 3, 12, 16/17 —, ohne Ort zuunterst, und der Zähler nennt nur, was da ist',
		JSON.stringify(
			erntekurzform(
				nachBeetGliedern([
					ernteprobe(1, null, 'sofort'),
					ernteprobe(2, '12', 'sofort'),
					ernteprobe(3, '16/17', 'stehen'),
					ernteprobe(4, '3', 'stehen'),
				])
			).map(([ort, zaehler]) => [ort, zaehler])
		),
		JSON.stringify([
			['3', '1 langsam'],
			['12', '1 sofort'],
			['16/17', '1 langsam'],
			[null, '1 sofort'],
		])
	);
	pruefenGleich(
		'nachBeetGliedern: eine Zeile auf `wachsen` steht unter `stehen`, nach den Zeilen, die wirklich dort stehen',
		JSON.stringify(
			erntekurzform(
				nachBeetGliedern([ernteprobe(1, 'Beet 3', 'stehen'), ernteprobe(2, 'Beet 3', 'wachsen')])
			)
		),
		JSON.stringify([['Beet 3', '2 langsam', [['stehen', [1, 2]]]]])
	);
	pruefenGleich(
		'nachBeetGliedern: Zeichen für Zeichen — `42`, `Beet 42`, `Beet 03` und `Beet 3` sind vier Beete',
		JSON.stringify(
			nachBeetGliedern([
				ernteprobe(1, 'Beet 3', 'sofort'),
				ernteprobe(2, '42', 'sofort'),
				ernteprobe(3, 'Beet 03', 'sofort'),
				ernteprobe(4, 'Beet 42', 'sofort'),
				ernteprobe(5, 'Beet 3', 'stehen'),
			]).map((beet) => [beet.ort, beet.stufen.flatMap((gruppe) => gruppe.zeilen.map((z) => z.id))])
		),
		JSON.stringify([
			['42', [2]],
			['Beet 03', [3]],
			['Beet 3', [1, 5]],
			['Beet 42', [4]],
		])
	);
	pruefenGleich(
		'nachBeetGliedern: aus keiner Zeile wird kein Beet',
		JSON.stringify(nachBeetGliedern([])),
		'[]'
	);

	/*
	 * **Die Startseite zählt jede Zeile, auch eine alte auf `wachsen`** — das
	 * erste Abnahmekriterium der Spec, zweite Hälfte. Bis zum 2026-10-26
	 * filterte sie auf SICHTBARE_ERNTESTATUS; seit /ernte jene Zeilen grün unter
	 * `Langsam ernten` zeigt, verschwiege die Zahl eine Zeile, die einen Griff
	 * weiter dasteht.
	 *
	 * Gesät über die echte Abfrageschicht, gezählt vor und nach, und die Zeile
	 * danach wieder abgeerntet, damit spätere Blöcke den Stand vorfinden, den
	 * sie erwarten.
	 *
	 * Vorgeführt am 2026-10-26: den alten Filter in src/routes/+page.server.ts
	 * zurückgesetzt — diese Zeile wurde rot (`+0` statt `+1`).
	 */
	const reifAuf = async () =>
		((wertVon(await startseiteLadenAn('/')).ueberblick ?? {}) as { reif?: number }).reif ?? -1;
	const reifVorher = await reifAuf();
	// try/finally: wirft das Laden der Startseite, ist die gesäte Zeile trotzdem
	// wieder weg — sonst zählten spätere Blöcke eine Zeile mit, die sie nie gesät
	// haben, und wären aus einem fremden Grund rot.
	const wachsZeile = ernteEintragen(
		{ kultur: 'Kürbis', ort: 'Beet 9', status: 'wachsen', laufend: false, notiz: null },
		nicoLocals
	);
	let reifNachher = -1;
	try {
		reifNachher = await reifAuf();
	} finally {
		ernteAbernten(wachsZeile.id);
	}
	pruefenGleich(
		'die Startseite zählt eine Erntezeile auf `wachsen` mit — dieselbe Menge wie die Liste auf /ernte',
		`+${reifNachher - reifVorher}`,
		'+1'
	);

	// -----------------------------------------------------------------------
	// Das Löschen eines Blatts — nur mit Adminrecht, Entscheid Manuel 2026-09-20
	// -----------------------------------------------------------------------
	/*
	 * **Die einzige zerstörende Handlung des Produkts mit einer Schranke davor**,
	 * und darum die einzige, deren Schranke hier ausgeführt und nicht bloss
	 * gelesen wird.
	 *
	 * Die Reihenfolge der vier Zeilen ist Absicht: erst wird belegt, dass ein
	 * Nicht-Admin **nichts** ausrichtet, dann dass ein Admin erst fragt und dann
	 * schreibt. Wer sie umdreht, prüft die Schranke an einem Blatt, das schon
	 * weg ist, und bekommt eine grüne Zeile geschenkt.
	 *
	 * Die zwei Mitglieder sind **Attrappen und keine gesäten Zeilen**: was
	 * `adminOderWeg` liest, ist `mitglied === null || !mitglied.isAdmin`, und
	 * mehr braucht die Schranke nicht. Ein echtes Mitglied dafür anzulegen
	 * verknüpfte diese Behauptung mit der Aufnahme auf /verwaltung, und die hat
	 * mit dem Löschen eines Blatts nichts zu tun.
	 */
	const alsAdmin = (id: number): AngemeldetesMitglied =>
		({
			id,
			name: `Admin ${id}`,
			isAdmin: true,
			isActive: true,
			createdAt: 0,
		}) as AngemeldetesMitglied;
	const ohneAdmin = (id: number): AngemeldetesMitglied =>
		({
			id,
			name: `Mitglied ${id}`,
			isAdmin: false,
			isActive: true,
			createdAt: 0,
		}) as AngemeldetesMitglied;

	const zuLoeschen = blattAnlegen('Ein Blatt zum Löschen', 'Es wird gleich weggenommen.');
	wegGeleitet(
		'ein Nicht-Admin kommt beim Löschen eines Blatts nicht durch die Schranke',
		await routenausgang(() =>
			blatt.actions.loeschen(
				alsMitglied(`/wissen/${zuLoeschen}`, ohneAdmin(1), { bestaetigt: '1' }).alsRequestEvent()
			)
		)
	);
	pruefen(
		'und das Blatt steht noch — die Schranke greift vor dem DELETE',
		blattLesen(zuLoeschen) !== null
	);
	const blattGefragt = await routenausgang(() =>
		/*
		 * Ein **leeres** Formular und kein fehlendes: ohne den dritten Parameter
		 * baut die Attrappe ein GET, und `request.formData()` wirft dann
		 * `Content-Type was not one of …`. Der erste Schritt des Löschens ist ein
		 * POST ohne `bestaetigt` — genau das, was ein Formular ohne verstecktes
		 * Feld sendet.
		 */
		blatt.actions.loeschen(alsMitglied(`/wissen/${zuLoeschen}`, alsAdmin(2), {}).alsRequestEvent())
	);
	pruefen(
		'eine Adminperson ohne `bestaetigt` bekommt die Rückfrage samt Titel, und nichts ist weg',
		wertVon(blattGefragt).art === 'fragenLoeschen' &&
			wertVon(blattGefragt).titel === 'Ein Blatt zum Löschen' &&
			blattLesen(zuLoeschen) !== null,
		JSON.stringify(wertVon(blattGefragt))
	);
	const blattWeg = await routenausgang(() =>
		blatt.actions.loeschen(
			alsMitglied(`/wissen/${zuLoeschen}`, alsAdmin(2), { bestaetigt: '1' }).alsRequestEvent()
		)
	);
	pruefen(
		'erst der zweite Versand nimmt es weg und führt auf die Liste, wo die Meldung steht',
		blattWeg.art === 'weiter' &&
			blattWeg.status === 303 &&
			blattWeg.ort === '/wissen?geloescht' &&
			blattLesen(zuLoeschen) === null,
		blattWeg.art === 'weiter' ? `${blattWeg.status} auf ${blattWeg.ort}` : `Ausgang ${blattWeg.art}`
	);
	/*
	 * Das Textfeld-Mass steht seit dieser Story im geteilten Stilblatt und nicht
	 * mehr lokal in /monatsplan: drei Kopien derselben zwei Zeilen sind das
	 * Muster, aus dem der Retro-Posten D1 nachwächst, und Gate-Regel 14 sähe sie
	 * nicht — sie vergleicht Komponentenregeln gegen das Blatt, nicht
	 * gegeneinander.
	 */
	const stilblatt = quelltext('src', 'lib', 'styles', 'bedienelemente.css');
	pruefen(
		'.textfeld steht genau einmal — im geteilten Stilblatt',
		/^\.textfeld \{/m.test(stilblatt) &&
			!/^\s*\.textfeld \{/m.test(quelltext('src', 'routes', 'monatsplan', '+page.svelte')) &&
			!/^\s*\.textfeld \{/m.test(wissenKomponente) &&
			!/^\s*\.textfeld \{/m.test(blattKomponente),
		'eine Seite trägt die Regel wieder lokal'
	);

	// -----------------------------------------------------------------------
	// /archiv — was schon getan ist (2026-09-17)
	// -----------------------------------------------------------------------
	/*
	 * **Die erste Ansicht, die `completed_at` überhaupt liest.** Bis zu diesem Tag
	 * schrieb das Abhaken zwei Spalten, die keine Abfrage je zurückgelesen hat;
	 * die Zeile verschwand beim nächsten Laden und war fort. Was hier geprüft
	 * wird, ist darum nicht bloss eine weitere Liste, sondern die Grenze, an der
	 * diese Seite entlangläuft: **der Zeitpunkt darf heraus, die Person nicht** —
	 * jedenfalls aus dem Pool. Beim Termin darf sie, weil dort jemand vor allen
	 * zugesagt hat, und genau diesen Unterschied messen zwei Zeilen am Ende des
	 * Blocks.
	 *
	 * **Seit dem 2026-09-17 mischt die load zwei Quellen** (Entscheid Manuel), und
	 * das verschiebt, was hier zu prüfen ist: nicht mehr „die Seite gibt weiter,
	 * was die Abfrage liefert" — sie gibt zwei Abfragen zusammengefasst —,
	 * sondern dass die Zusammenfassung **durchgehend** nach dem Zeitpunkt ordnet.
	 * Eine Liste, die erst alle Aufgaben und dann alle Termine zeigte, wäre in
	 * jeder Hälfte für sich richtig sortiert und als Ganzes falsch, und die
	 * Monatsgruppen der Komponente zerfielen in Dubletten.
	 *
	 * Der Block sät sein eigenes Mitglied und seine eigenen Zeilen. Die Blöcke
	 * davor haken selbst ab — das Archiv ist an dieser Stelle also längst nicht
	 * leer —, und jede Behauptung über die Reihenfolge filtert darum auf die
	 * eigenen Ids. Dieselbe Begründung wie an `offeneReihenfolge`: eine
	 * Reihenfolgebehauptung über den ganzen Tabelleninhalt sagt mehr zu, als sie
	 * meint.
	 */
	const archiv = await archivLaden();
	/*
	 * Mit Kurznamen seit dem 2026-10-26 (spec-notiz-und-kurzname.md): das
	 * Archiv nennt `Tami N.` und nicht `Tamara Nüesch`.
	 */
	const archivMitglied = mitgliedAnlegen({
		name: 'Tamara Nüesch',
		kurzname: 'Tami N.',
		inviteTokenHash: tokenHashen(tokenErzeugen()),
		isAdmin: false,
	});
	const archivLocals = ohneTokenHash(archivMitglied);

	const archivJetzt = Math.floor(Date.now() / 1000);
	const archivFrueh = aufgabeSaen('Reisig bündeln und zum Häcksler fahren', archivJetzt - 300);
	const archivSpaet = aufgabeSaen('Wege im Nordteil abziehen', archivJetzt - 200);
	const archivOffen = aufgabeSaen('Kompost umsetzen, zweite Miete', archivJetzt - 100);

	for (const id of [archivFrueh, archivSpaet]) {
		await routenausgang(() =>
			startseite.actions.abhaken(
				alsMitglied('/', archivLocals, { aufgabeId: String(id) }).alsRequestEvent()
			)
		);
	}
	/*
	 * Der frühere der zwei bekommt einen Zeitpunkt aus dem Vormonat, direkt in
	 * die Spalte. Beide sind in derselben Sekunde abgehakt worden, und dann
	 * entschiede allein die Id — die zweite Stufe der Ordnung. Geprüft werden
	 * soll aber die **erste**, und die braucht zwei verschiedene Zeitpunkte.
	 * Nebenbei liegen die zwei Zeilen damit in verschiedenen Monaten, was die
	 * Gruppierung der Komponente überhaupt erst zu tun bekommt.
	 */
	datenbank()
		.update(tasks)
		.set({ completedAt: archivJetzt - 40 * 24 * 60 * 60 })
		.where(eq(tasks.id, archivFrueh))
		.run();

	/*
	 * Ein Termin dazu: übernommen und abgeschlossen von derselben Person, dazu
	 * einer, der offen bleibt. Sein Abschluss liegt zwangsläufig **nach** den zwei
	 * Aufgaben oben — er passiert jetzt, und die frühere trägt einen Zeitpunkt aus
	 * dem Vormonat. Damit ist die gemischte Ordnung überhaupt prüfbar: die zwei
	 * Arten müssen einander durchdringen und nicht blockweise hintereinanderstehen.
	 */
	const archivTermin = einzelaufgabeAusschreiben(
		'Schattennetz über dem Frühbeet spannen',
		archivJetzt + 3 * TAG_SEKUNDEN
	);
	const archivTerminOffen = einzelaufgabeAusschreiben(
		'Regentonne am Geräteschuppen entleeren',
		archivJetzt + 4 * TAG_SEKUNDEN
	);
	einzelaufgabeUebernehmen(archivTermin.id, archivMitglied);
	einzelaufgabeUebernehmen(archivTerminOffen.id, archivMitglied);
	einzelaufgabeAbschliessen(archivTermin.id, archivMitglied.id);

	/*
	 * **Die dritte Quelle: das Wellnesstagebuch** — seit dem 2026-10-11 je
	 * Behandlung eine Zeile, seit dem 2026-10-12 je **Abschluss** eine
	 * (spec-wellness-abschliessen-ins-archiv.md). Hier gesät wird die Zeile der
	 * Matrix ohne Kultur und Ort — Kompost, null, null — und über die echte
	 * action abgeschlossen, damit die load schon eine Wellnesszeile mischt. Die
	 * übrigen Zeilen der Matrix stehen im eigenen Block weiter unten.
	 *
	 * **`angewendetAm` ist ein Tagesende, wie es /wellness schreibt**, und nicht
	 * `jetzt - n * TAG`: eine Uhrzeit in der Spalte wäre eine Datenlage, die die
	 * Anwendung nie herstellt. Dieselbe Rechnung wie die Saat in
	 * scripts/pruefserver.ts.
	 *
	 * **Eingetragen von einem eigenen Mitglied, das keinen Termin hält.** Die
	 * Behauptung, der Name komme in den Seitendaten nicht vor, wäre mit Tami
	 * wertlos: ihr Name steht über die Terminzeile ohnehin drin. `Wanda` kommt
	 * sonst in keinem Block dieses Skripts vor (gemessen mit grep).
	 */
	const wellness = await wellnessLaden();
	const wellnessMitglied = mitgliedAnlegen({
		name: 'Wanda',
		inviteTokenHash: tokenHashen(tokenErzeugen()),
		isAdmin: false,
	});
	const wanda = wellnessMitglied;
	const tagesendeVorTagen = (tage: number): number => {
		const tagesende = tagesendeInUnixSekunden(heuteAlsFeldwert(archivJetzt - tage * TAG_SEKUNDEN));
		if (tagesende === null) throw new Error(`Saatdatum nicht lesbar: vor ${tage} Tagen`);
		return tagesende;
	};
	const behandlungSaen = (
		mittel: string,
		kultur: string | null,
		ort: string | null,
		tage: number,
		intervallTage: number | null
	): number =>
		behandlungEintragen(
			{ mittel, kultur, ort, angewendetAm: tagesendeVorTagen(tage), intervallTage },
			wanda
		).id;
	const wellnessAktion = (aktion: string, felder: Record<string, string | Blob>) =>
		routenausgang(() =>
			wellness.actions[aktion](
				alsMitglied('/wellness', ohneTokenHash(wellnessMitglied), felder).alsRequestEvent()
			)
		);
	const kompostId = behandlungSaen('Kompost', null, null, 20, null);
	const kompostAbschluss = await wellnessAktion('abschliessen', {
		bestaetigt: '1',
		ort: '',
		kultur: '',
	});

	type Archivzeile = {
		schluessel: string;
		art: string;
		text: string;
		zusatz: string | null;
		erledigtAm: number;
		uebernehmer: string | null;
		uebernehmerVoll: string | null;
	};
	const archivStand = await routenausgang(() => archiv.load());
	const archivListe = (wertVon(archivStand).erledigte ?? []) as Archivzeile[];
	const archivSchluessel = archivListe.map((zeile) => zeile.schluessel);
	pruefen(
		'die load von /archiv läuft ohne Ereignis und ordnet alle drei Quellen durchgehend nach dem Zeitpunkt',
		archivStand.art === 'wert' &&
			archivListe.length ===
				erledigteAufgabenAuflisten().length +
					abgeschlosseneEinzelaufgabenLesen().length +
					abschluesseBuendeln(abgeschlosseneBehandlungenLesen()).length &&
			archivListe.some((zeile) => zeile.art === 'wellness') &&
			archivListe.every(
				(zeile, stelle) =>
					stelle === 0 || (archivListe[stelle - 1]?.erledigtAm ?? 0) >= zeile.erledigtAm
			),
		`Ausgang ${archivStand.art}, ${archivListe.length} Zeilen`
	);
	pruefen(
		'eine abgehakte Aufgabe steht im Archiv, eine offene nicht',
		archivSchluessel.includes(`aufgabe-${archivFrueh}`) &&
			archivSchluessel.includes(`aufgabe-${archivSpaet}`) &&
			!archivSchluessel.includes(`aufgabe-${archivOffen}`),
		`Archiv: ${archivSchluessel.join(' | ')}, offen gesät: ${archivOffen}`
	);
	pruefenGleich(
		'das zuletzt Abgehakte steht vorn — die Ordnung ist die umgekehrte der offenen Liste',
		archivSchluessel
			.filter((schluessel) =>
				[`aufgabe-${archivFrueh}`, `aufgabe-${archivSpaet}`].includes(schluessel)
			)
			.join(' | '),
		`aufgabe-${archivSpaet} | aufgabe-${archivFrueh}`
	);
	/*
	 * **Der Termin und sein Name — die Zeilen, an denen der Unterschied der Arten
	 * sichtbar wird.** Eine Poolzeile ist namenlos (AD-5), eine Terminzeile trägt
	 * ihren Übernehmer; beides steht in derselben Liste nebeneinander, und beides
	 * soll so sein. Die zweite Zeile ist die Gegenprobe zur ersten: ohne sie
	 * bewiese der Block nur, dass irgendwo ein Name steht, nicht dass er an der
	 * **richtigen** Zeile steht.
	 */
	const archivTerminZeile = archivListe.find(
		(zeile) => zeile.schluessel === `termin-${archivTermin.id}`
	);
	pruefen(
		'ein abgeschlossener Termin steht mit seinem Übernehmer im Archiv, ein offener gar nicht',
		archivTerminZeile?.uebernehmer === 'Tami N.' &&
			// Der volle Name reist für die Suche mit (Review vom 2026-10-26).
			archivTerminZeile?.uebernehmerVoll === 'Tamara Nüesch' &&
			!archivSchluessel.includes(`termin-${archivTerminOffen.id}`),
		`Terminzeile: ${JSON.stringify(archivTerminZeile ?? null)}`
	);
	pruefen(
		'und die Poolzeilen daneben bleiben namenlos',
		archivListe
			.filter((zeile) => zeile.schluessel.startsWith('aufgabe-'))
			.every((zeile) => zeile.uebernehmer === null && zeile.uebernehmerVoll === null),
		JSON.stringify(archivListe.filter((zeile) => zeile.uebernehmer !== null).slice(0, 3))
	);
	pruefen(
		'derselbe Termin ist damit aus `Alle Termine` verschwunden, der offene steht dort',
		!einzelaufgabenLesen().some((zeile) => zeile.id === archivTermin.id) &&
			einzelaufgabenLesen().some((zeile) => zeile.id === archivTerminOffen.id),
		JSON.stringify(einzelaufgabenLesen().map((zeile) => zeile.id))
	);
	/*
	 * **Die zwei Behauptungen, die zusammengehören.** Die erste allein erfüllte
	 * sich an einer leeren Projektion: eine load, die gar nichts zurückgibt,
	 * nennt auch kein completed_by. Die zweite ist die Gegenprobe — der Zeitpunkt
	 * ist wirklich da, unter seinem deutschen Namen, und er steht auf der Sekunde,
	 * die in der Spalte steht.
	 */
	pruefen(
		'die Seitendaten von /archiv tragen weder completed_by noch completed_at',
		!nenntErledigt(wertVon(archivStand)),
		JSON.stringify(wertVon(archivStand)).slice(0, 160)
	);
	const archivZeileSpaet = archivListe.find(
		(zeile) => zeile.schluessel === `aufgabe-${archivSpaet}`
	);
	pruefenGleich(
		'und der Zeitpunkt reist trotzdem mit — als erledigtAm, nicht als completedAt',
		archivZeileSpaet?.erledigtAm ?? -1,
		aufgabeLesen(archivSpaet)?.completedAt ?? -2
	);
	/*
	 * Die Person steht in der Datenbank und nirgends sonst. Ohne diese Zeile
	 * bewiese der Block nur, dass die Projektion schweigt — nicht, dass es etwas
	 * zu verschweigen gäbe.
	 */
	pruefenGleich(
		'abgehakt hat ein Mensch, und die Spalte trägt ihn — nur reicht sie ihn nicht heraus',
		aufgabeLesen(archivSpaet)?.completedBy ?? -1,
		archivMitglied.id
	);
	pruefen(
		'und /archiv hat keine action — eine abgehakte Aufgabe ist Historie (FR14)',
		!('actions' in (archiv as Record<string, unknown>)) &&
			!/export const actions/.test(quelltext('src', 'routes', 'archiv', '+page.server.ts')),
		Object.keys(archiv).join(', ')
	);
	/*
	 * Der Weg zurück führt über `/` und nimmt die Zeile aus dem Archiv — die
	 * andere Hälfte der Zusage, die der Hinweissatz auf der Seite gibt. Ohne
	 * diese Behauptung bliebe offen, ob das Archiv den Zustand liest oder eine
	 * Kopie führt, die beim Wiederöffnen stehen bleibt.
	 */
	await routenausgang(() =>
		startseite.actions.wiederOeffnen(
			alsMitglied('/', archivLocals, { aufgabeId: String(archivSpaet) }).alsRequestEvent()
		)
	);
	const archivNachRueckgabe = (
		(wertVon(await routenausgang(() => archiv.load())).erledigte ?? []) as Archivzeile[]
	).map((zeile) => zeile.schluessel);
	pruefen(
		'wer eine Aufgabe wieder öffnet, nimmt sie aus dem Archiv',
		!archivNachRueckgabe.includes(`aufgabe-${archivSpaet}`) &&
			archivNachRueckgabe.includes(`aufgabe-${archivFrueh}`),
		`Archiv danach: ${archivNachRueckgabe.join(' | ')}`
	);

	/*
	 * -----------------------------------------------------------------------
	 * /wellness → /archiv: eine Kultur abschliessen, erst dann ins Archiv
	 * -----------------------------------------------------------------------
	 *
	 * **Je Zeile der Matrix in spec-wellness-abschliessen-ins-archiv.md
	 * mindestens eine Behauptung**, über die echten actions und die echte load.
	 * Die Zeile „Ohne Kultur/Ort" ist oben gesät und abgeschlossen worden.
	 *
	 * Tomaten in Beet 3: Schachtelhalm viermal (alle 7 Tage, zuletzt vor 10
	 * Tagen — damit **fällig**), Brennnesseljauche zweimal, die jüngste vor 15
	 * Tagen. Das Schachtelhalm ist damit das Mittel mit der jüngsten Anwendung
	 * und steht vorn. Daneben Kohl in Beet 3, nicht fällig, der offen bleiben
	 * muss.
	 */
	const kompostZeile = (
		(wertVon(await routenausgang(() => archiv.load())).erledigte ?? []) as Archivzeile[]
	).find((zeile) => zeile.schluessel === `wellness-${kompostId}`);
	pruefenGleich(
		'ohne Kultur und Ort: die Meldung nennt die Ersatzwörter, und die Archivzeile heisst `Ohne Beet · Ohne Kultur`',
		JSON.stringify({
			meldung: wertVon(kompostAbschluss).meldung,
			text: kompostZeile?.text,
			zusatz: kompostZeile?.zusatz,
			erledigtAm: kompostZeile?.erledigtAm,
		}),
		JSON.stringify({
			meldung: 'Abgeschlossen: Ohne Kultur, Ohne Beet.',
			text: 'Ohne Beet · Ohne Kultur',
			zusatz: 'Kompost 1×',
			erledigtAm: wertVon(kompostAbschluss).abgeschlossenAm,
		})
	);

	const tomatenIds = [
		behandlungSaen('Schachtelhalm', 'Tomaten', 'Beet 3', 52, 7),
		behandlungSaen('Brennnesseljauche', 'Tomaten', 'Beet 3', 36, 21),
		behandlungSaen('Schachtelhalm', 'Tomaten', 'Beet 3', 38, 7),
		behandlungSaen('Schachtelhalm', 'Tomaten', 'Beet 3', 24, 7),
		behandlungSaen('Brennnesseljauche', 'Tomaten', 'Beet 3', 15, 21),
		behandlungSaen('Schachtelhalm', 'Tomaten', 'Beet 3', 10, 7),
	];
	const kohlId = behandlungSaen('Schachtelhalm', 'Kohl', 'Beet 3', 10, 14);
	const offeneIds = () => new Set(behandlungenLesen().map((zeile) => zeile.id));
	const faelligAuf = async () => {
		const ueberblick = wertVon(await startseiteLadenAn('/')).ueberblick as
			{ faellig?: number } | undefined;
		return ueberblick?.faellig ?? -1;
	};
	const wellnessImArchiv = async () =>
		((wertVon(await routenausgang(() => archiv.load())).erledigte ?? []) as Archivzeile[]).filter(
			(zeile) => zeile.art === 'wellness'
		);
	const archivzeileVon = (zeile: Archivzeile | undefined) =>
		zeile === undefined
			? null
			: {
					schluessel: zeile.schluessel,
					text: zeile.text,
					zusatz: zeile.zusatz,
					erledigtAm: zeile.erledigtAm,
					uebernehmer: zeile.uebernehmer,
				};
	const tomatenSchluessel = `wellness-${Math.min(...tomatenIds)}`;

	/*
	 * **Die Rückfrage vor dem Abschliessen** (nachverhandelt am 12.10.2026,
	 * Manuel). Ein POST ohne `bestaetigt` fragt nur: er trägt Ort und Kultur
	 * zurück, damit die Seite die Frage an die richtige Kultur stellt, und er
	 * ändert die Datenbank nicht — gemessen an beiden Lesern, offen wie
	 * abgeschlossen. Ist nichts Offenes da, gibt es nichts zu fragen.
	 */
	const vorFrage = JSON.stringify([behandlungenLesen(), abgeschlosseneBehandlungenLesen()]);
	const frageTomaten = await wellnessAktion('abschliessen', { ort: 'Beet 3', kultur: 'Tomaten' });
	pruefenGleich(
		'abschliessen ohne bestaetigt fragt nur zurück, mit Ort und Kultur',
		JSON.stringify(wertVon(frageTomaten)),
		JSON.stringify({ art: 'fragenAbschliessen', ort: 'Beet 3', kultur: 'Tomaten' })
	);
	pruefen(
		'und ein POST ohne bestaetigt lässt die Datenbank unverändert',
		JSON.stringify([behandlungenLesen(), abgeschlosseneBehandlungenLesen()]) === vorFrage,
		'offene oder abgeschlossene Zeilen haben sich verändert'
	);
	abgewiesen(
		'die Rückfrage nach einer Kultur ohne offene Zeile wird mit dem Satz der veralteten Seite abgewiesen',
		await wellnessAktion('abschliessen', { ort: 'Beet 3', kultur: 'Kürbis' }),
		BEHANDLUNG_NICHT_ANSPRECHBAR
	);

	const faelligVorher = await faelligAuf();
	const tomatenAbschluss = await wellnessAktion('abschliessen', {
		bestaetigt: '1',
		ort: 'Beet 3',
		kultur: 'Tomaten',
	});
	const tomatenZeitpunkt = wertVon(tomatenAbschluss).abgeschlossenAm as number;
	const nachAbschluss = offeneIds();
	pruefen(
		'Abschluss: alle sechs Zeilen von Tomaten in Beet 3 sind nicht mehr offen — und keine ist gelöscht, alle tragen denselben Zeitpunkt',
		wertVon(tomatenAbschluss).meldung === 'Abgeschlossen: Tomaten, Beet 3.' &&
			tomatenIds.every((id) => !nachAbschluss.has(id)) &&
			abgeschlosseneBehandlungenLesen().filter(
				(zeile) => tomatenIds.includes(zeile.id) && zeile.abgeschlossenAm === tomatenZeitpunkt
			).length === tomatenIds.length,
		JSON.stringify({ ausgang: tomatenAbschluss, offen: [...nachAbschluss] })
	);
	pruefenGleich(
		'und die Planzeile auf `/` zählt eine fällige Wellnessbehandlung weniger — die Tomaten stehen nicht mehr unter `Steht wieder an`',
		`${await faelligAuf()} / ${letzteJeStelle(behandlungenLesen()).some((zeile) => zeile.kultur === 'Tomaten')}`,
		`${faelligVorher - 1} / false`
	);
	pruefen(
		'eine andere Kultur im selben Beet bleibt offen',
		nachAbschluss.has(kohlId),
		JSON.stringify([...nachAbschluss])
	);
	pruefenGleich(
		'im Archiv steht der Abschluss als eine Zeile: Beet · Kultur, die Mittel mit Anzahl (jüngste Anwendung zuerst), der Abschluss als Zeitpunkt, kein Name',
		JSON.stringify(
			archivzeileVon(
				(await wellnessImArchiv()).find((zeile) => zeile.schluessel === tomatenSchluessel)
			)
		),
		JSON.stringify({
			schluessel: tomatenSchluessel,
			text: 'Beet 3 · Tomaten',
			zusatz: 'Schachtelhalm 4×, Brennnesseljauche 2×',
			erledigtAm: tomatenZeitpunkt,
			uebernehmer: null,
		})
	);

	/*
	 * **Abgeschlossene Zeilen werden weder gelöscht noch kopiert** (Spec,
	 * _Never_). Auf /wellness stehen sie nicht mehr; eine Kennung dazu kann nur
	 * aus einer veralteten Seite kommen. Wegnehmen löschte sie, Wiederholen
	 * kopierte sie — beides wird abgewiesen, und die Zeilen bleiben gezählt.
	 * Ändern ebenso: es schriebe an einer Zeile, die im Archiv schon steht.
	 */
	const vorFremdgriff = abgeschlosseneBehandlungenLesen().length;
	const wegnehmenAbgeschlossen = await wellnessAktion('wegnehmen', {
		id: String(tomatenIds[0]),
		bestaetigt: '1',
	});
	const wiederholenAbgeschlossen = await wellnessAktion('wiederholen', {
		id: String(tomatenIds[0]),
	});
	const aendernAbgeschlossen = await wellnessAktion('aendern', {
		id: String(tomatenIds[0]),
		mittel: 'Umgeschrieben',
		kultur: 'Tomaten',
		ort: 'Beet 3',
		datum: heuteAlsFeldwert(archivJetzt),
		intervall: '',
	});
	pruefen(
		'eine abgeschlossene Zeile lässt sich weder wegnehmen noch wiederholen noch ändern — sie bleibt, wie sie war, und nichts kommt dazu',
		wegnehmenAbgeschlossen.art === 'fehlschlag' &&
			datenVon(aendernAbgeschlossen).meldung === BEHANDLUNG_NICHT_ANSPRECHBAR &&
			!abgeschlosseneBehandlungenLesen().some((zeile) => zeile.mittel === 'Umgeschrieben') &&
			datenVon(wegnehmenAbgeschlossen).meldung === BEHANDLUNG_NICHT_ANSPRECHBAR &&
			wiederholenAbgeschlossen.art === 'fehlschlag' &&
			datenVon(wiederholenAbgeschlossen).meldung === BEHANDLUNG_NICHT_ANSPRECHBAR &&
			abgeschlosseneBehandlungenLesen().length === vorFremdgriff &&
			!behandlungenLesen().some((zeile) => zeile.kultur === 'Tomaten'),
		JSON.stringify({ wegnehmenAbgeschlossen, wiederholenAbgeschlossen, aendernAbgeschlossen })
	);

	/*
	 * **Veraltet**: ein zweites Gerät schliesst dieselbe Kultur noch einmal ab.
	 * Nichts ist mehr offen — es ändert sich nichts, und der Satz ist der für
	 * die veraltete Seite.
	 */
	const vorVeraltetemAbschluss = JSON.stringify(abgeschlosseneBehandlungenLesen());
	abgewiesen(
		'Veraltet: Abschliessen ohne offene Zeile wird mit dem Satz der veralteten Seite abgewiesen',
		await wellnessAktion('abschliessen', { bestaetigt: '1', ort: 'Beet 3', kultur: 'Tomaten' }),
		BEHANDLUNG_NICHT_ANSPRECHBAR
	);
	pruefen(
		'und ändert dabei nichts',
		JSON.stringify(abgeschlosseneBehandlungenLesen()) === vorVeraltetemAbschluss,
		'die abgeschlossenen Zeilen haben sich verändert'
	);

	/*
	 * **Rückgängig**: genau die Zeilen dieses Abschlusses werden wieder offen,
	 * und die Archivzeile ist fort. Der Abschluss ohne Kultur und Ort bleibt,
	 * wo er ist.
	 */
	const zurueck = await wellnessAktion('zuruecknehmen', {
		ort: 'Beet 3',
		kultur: 'Tomaten',
		abgeschlossenAm: String(tomatenZeitpunkt),
	});
	const nachRueckgaengig = offeneIds();
	const archivNachRueckgaengig = (await wellnessImArchiv()).map((zeile) => zeile.schluessel);
	pruefen(
		'Rückgängig: alle sechs Tomatenzeilen sind wieder offen, die Archivzeile ist fort, der andere Abschluss bleibt',
		wertVon(zurueck).meldung === 'Wieder offen: Tomaten, Beet 3.' &&
			tomatenIds.every((id) => nachRueckgaengig.has(id)) &&
			!archivNachRueckgaengig.includes(tomatenSchluessel) &&
			archivNachRueckgaengig.includes(`wellness-${kompostId}`),
		JSON.stringify({ zurueck, archiv: archivNachRueckgaengig })
	);
	abgewiesen(
		'und ein zweites Rückgängig desselben Abschlusses findet nichts mehr',
		await wellnessAktion('zuruecknehmen', {
			ort: 'Beet 3',
			kultur: 'Tomaten',
			abgeschlossenAm: String(tomatenZeitpunkt),
		}),
		BEHANDLUNG_NICHT_ANSPRECHBAR
	);

	/*
	 * **Neue Reihe**: abschliessen, danach neu eintragen, wieder abschliessen —
	 * zwei Abschlüsse derselben Kultur, zwei Archivzeilen. Alles in derselben
	 * Sekunde, und das ist der Fall, gegen den `kulturAbschliessen` den
	 * Zeitpunkt eindeutig macht: ohne das flössen beide Abschlüsse zu einem
	 * zusammen, und das Rückgängig des zweiten öffnete auch den ersten.
	 */
	const ersterAbschluss = wertVon(
		await wellnessAktion('abschliessen', { bestaetigt: '1', ort: 'Beet 3', kultur: 'Tomaten' })
	).abgeschlossenAm as number;
	const neueReiheId = behandlungSaen('Schachtelhalm', 'Tomaten', 'Beet 3', 0, 7);
	pruefen(
		'Neue Reihe: nach dem Abschluss steht ein neuer Eintrag derselben Kultur als neue offene Gruppe da',
		[...offeneIds()].filter((id) => [...tomatenIds, neueReiheId].includes(id)).join() ===
			String(neueReiheId) &&
			buendeln(behandlungenLesen()).some((beet) =>
				beet.kulturen.some(
					(kultur) =>
						kultur.kultur === 'Tomaten' &&
						kultur.mittel.length === 1 &&
						kultur.mittel[0].eintraege.length === 1
				)
			),
		JSON.stringify([...offeneIds()])
	);
	const zweiterAbschluss = wertVon(
		await wellnessAktion('abschliessen', { bestaetigt: '1', ort: 'Beet 3', kultur: 'Tomaten' })
	).abgeschlossenAm as number;
	const tomatenImArchiv = (await wellnessImArchiv())
		.filter((zeile) => zeile.text === 'Beet 3 · Tomaten')
		.map((zeile) => `${zeile.zusatz} @${zeile.erledigtAm === zweiterAbschluss ? 'zwei' : 'eins'}`);
	pruefenGleich(
		'und ihr späterer Abschluss gibt eine zweite Archivzeile, mit eigenem Zeitpunkt',
		`${zweiterAbschluss > ersterAbschluss} / ${tomatenImArchiv.sort().join(' | ')}`,
		'true / Schachtelhalm 1× @zwei | Schachtelhalm 4×, Brennnesseljauche 2× @eins'
	);
	await wellnessAktion('zuruecknehmen', {
		ort: 'Beet 3',
		kultur: 'Tomaten',
		abgeschlossenAm: String(zweiterAbschluss),
	});
	pruefen(
		'Rückgängig des zweiten Abschlusses öffnet nur dessen Zeile — der erste bleibt abgeschlossen',
		[...offeneIds()].filter((id) => [...tomatenIds, neueReiheId].includes(id)).join() ===
			String(neueReiheId),
		JSON.stringify([...offeneIds()])
	);

	/*
	 * **Die Fehlerpfade von `zuruecknehmen`**, gegen den ersten Abschluss, der
	 * jetzt noch steht. Fehlt der Zeitpunkt oder ist er keine Zahl, wird
	 * abgewiesen; stimmt er, aber Ort oder Kultur nicht — auch nur in der
	 * Schreibweise —, gibt es keinen solchen Abschluss. Keiner der Versuche
	 * ändert etwas.
	 */
	const vorFehlerpfaden = JSON.stringify(abgeschlosseneBehandlungenLesen());
	const fehlerpfade: [string, Record<string, string>][] = [
		['ohne Zeitpunkt', { ort: 'Beet 3', kultur: 'Tomaten' }],
		[
			'mit Zeitpunkt, der keine Zahl ist',
			{ ort: 'Beet 3', kultur: 'Tomaten', abgeschlossenAm: 'gestern' },
		],
		[
			'mit richtigem Zeitpunkt, aber anderem Ort',
			{ ort: 'Beet 4', kultur: 'Tomaten', abgeschlossenAm: String(ersterAbschluss) },
		],
		[
			'mit richtigem Zeitpunkt, aber anderer Schreibweise der Kultur',
			{ ort: 'Beet 3', kultur: 'tomaten', abgeschlossenAm: String(ersterAbschluss) },
		],
	];
	for (const [wie, felder] of fehlerpfade) {
		abgewiesen(
			`zuruecknehmen ${wie} wird abgewiesen`,
			await wellnessAktion('zuruecknehmen', felder),
			BEHANDLUNG_NICHT_ANSPRECHBAR
		);
	}
	pruefen(
		'und keiner dieser Versuche ändert einen Abschluss',
		JSON.stringify(abgeschlosseneBehandlungenLesen()) === vorFehlerpfaden,
		'die abgeschlossenen Zeilen haben sich verändert'
	);

	/*
	 * **Rückgängig des ersten Abschlusses, während schon eine neue offene Reihe
	 * steht**: die sechs Zeilen werden wieder offen und fliessen mit der neuen
	 * zu **einer** Gruppe zusammen — eine Kultur, Schachtelhalm 5×,
	 * Brennnesseljauche 2×. Gewollt (siehe `zuruecknehmen`): offen ist offen,
	 * das Tagebuch kennt keine Reihen.
	 */
	await wellnessAktion('zuruecknehmen', {
		ort: 'Beet 3',
		kultur: 'Tomaten',
		abgeschlossenAm: String(ersterAbschluss),
	});
	const tomatenGruppen = buendeln(behandlungenLesen())
		.flatMap((beet) => beet.kulturen.map((kultur) => ({ ort: beet.ort, ...kultur })))
		.filter((kultur) => kultur.ort === 'Beet 3' && kultur.kultur === 'Tomaten')
		.map((kultur) =>
			kultur.mittel.map((buendel) => `${buendel.mittel} ${buendel.eintraege.length}×`).join(', ')
		);
	pruefenGleich(
		'Rückgängig neben einer neuen offenen Reihe: beide fliessen zu einer Gruppe zusammen',
		tomatenGruppen.join(' | '),
		'Schachtelhalm 5×, Brennnesseljauche 2×'
	);

	/*
	 * **Fehlende Felder** (Review, 2026-10-12). Ohne `ort` oder `kultur` — oder
	 * mit einer Datei darin — galt ein POST früher als null und schloss die
	 * echte Gruppe `Ohne Beet`/`Ohne Kultur` ab. Dafür steht hier eine offene
	 * Zeile ohne Ort und Kultur, die jeden dieser Versuche überleben muss.
	 */
	const fehlendeFelder: [string, string, Record<string, string | Blob>][] = [
		['abschliessen', 'ohne Ort', { kultur: '', bestaetigt: '1' }],
		['abschliessen', 'ohne Kultur', { ort: '', bestaetigt: '1' }],
		[
			'abschliessen',
			'mit einer Datei als Ort',
			{ ort: new Blob(['']), kultur: '', bestaetigt: '1' },
		],
		['abschliessen', 'ohne Ort und Kultur', { bestaetigt: '1' }],
		[
			'zuruecknehmen',
			'ohne Ort',
			{ kultur: '', abgeschlossenAm: String(wertVon(kompostAbschluss).abgeschlossenAm) },
		],
	];
	/*
	 * **Je Versuch eine frische offene Zeile ohne Ort und Kultur**, damit jede
	 * Probe für sich beisst: mit einer einzigen Zeile schlösse der erste
	 * fehlerhafte Versuch sie ab, und alle weiteren fänden nichts Offenes mehr
	 * und wären auch ohne die Regel abgewiesen.
	 */
	const offenOhneAlles: number[] = [];
	for (const [aktion, wie, felder] of fehlendeFelder) {
		offenOhneAlles.push(behandlungSaen('Kompost', null, null, 3, null));
		abgewiesen(
			`${aktion} ${wie} wird abgewiesen`,
			await wellnessAktion(aktion, felder),
			BEHANDLUNG_NICHT_ANSPRECHBAR
		);
	}
	pruefen(
		'und die offenen Zeilen ohne Ort und Kultur stehen danach noch offen, der Kompost-Abschluss steht noch',
		offenOhneAlles.every((id) => offeneIds().has(id)) &&
			abgeschlosseneBehandlungenLesen().some((zeile) => zeile.id === kompostId),
		JSON.stringify([...offeneIds()])
	);

	/*
	 * **Mischfälle von null gleich null**: Ort gesetzt mit Kultur null, und Ort
	 * null mit Kultur gesetzt. Daneben je eine Zeile, die nur in der anderen
	 * Angabe abweicht und offen bleiben muss — mit Lauch im selben Beet und
	 * die Zeile ohne Ort und Kultur von eben.
	 */
	const beet9OhneKultur = behandlungSaen('Mulch', null, 'Beet 9', 4, null);
	const beet9Lauch = behandlungSaen('Mulch', 'Lauch', 'Beet 9', 4, null);
	const erdbeerenOhneOrt = behandlungSaen('Mulch', 'Erdbeeren', null, 4, null);
	const beet9Abschluss = await wellnessAktion('abschliessen', {
		bestaetigt: '1',
		ort: 'Beet 9',
		kultur: '',
	});
	const erdbeerenAbschluss = await wellnessAktion('abschliessen', {
		bestaetigt: '1',
		ort: '',
		kultur: 'Erdbeeren',
	});
	const nachMischfaellen = offeneIds();
	const mischArchiv = (await wellnessImArchiv())
		.filter((zeile) =>
			[`wellness-${beet9OhneKultur}`, `wellness-${erdbeerenOhneOrt}`].includes(zeile.schluessel)
		)
		.map((zeile) => `${zeile.text}: ${zeile.zusatz}`)
		.sort();
	pruefenGleich(
		'Mischfälle: Ort mit Kultur null und Ort null mit Kultur treffen nur ihre eigene Zeile',
		JSON.stringify({
			meldungen: [wertVon(beet9Abschluss).meldung, wertVon(erdbeerenAbschluss).meldung],
			offen: [beet9OhneKultur, beet9Lauch, erdbeerenOhneOrt, offenOhneAlles[0]].map((id) =>
				nachMischfaellen.has(id)
			),
			archiv: mischArchiv,
		}),
		JSON.stringify({
			meldungen: ['Abgeschlossen: Ohne Kultur, Beet 9.', 'Abgeschlossen: Erdbeeren, Ohne Beet.'],
			offen: [false, true, false, true],
			archiv: ['Beet 9 · Ohne Kultur: Mulch 1×', 'Ohne Beet · Erdbeeren: Mulch 1×'],
		})
	);

	/*
	 * **Die Eindeutigkeit des Zeitpunkts, deterministisch** (Review,
	 * 2026-10-12). Die Probe über die actions oben hängt an der Uhr: fallen die
	 * zwei Abschlüsse in verschiedene Sekunden, ist sie auch ohne die Regel
	 * grün. Hier wird `kulturAbschliessen` direkt zweimal mit **demselben**
	 * festen Zeitpunkt aufgerufen, dazwischen ein neuer Eintrag: erwartet sind
	 * T und T + 1 und zwei Abschlüsse.
	 */
	const festesT = archivJetzt - 5 * TAG_SEKUNDEN;
	behandlungSaen('Schachtelhalm', 'Erbsen', 'Beet 5', 8, null);
	const erbsenEins = kulturAbschliessen('Beet 5', 'Erbsen', festesT);
	behandlungSaen('Schachtelhalm', 'Erbsen', 'Beet 5', 2, null);
	const erbsenZwei = kulturAbschliessen('Beet 5', 'Erbsen', festesT);
	const erbsenAbschluesse = abschluesseBuendeln(abgeschlosseneBehandlungenLesen()).filter(
		(abschluss) => abschluss.ort === 'Beet 5' && abschluss.kultur === 'Erbsen'
	);
	pruefenGleich(
		'derselbe feste Zeitpunkt zweimal: der zweite Abschluss bekommt T + 1, und es sind zwei Abschlüsse',
		`${(erbsenEins?.abgeschlossenAm ?? 0) - festesT} / ${(erbsenZwei?.abgeschlossenAm ?? 0) - festesT} / ${erbsenAbschluesse.length}`,
		'0 / 1 / 2'
	);

	/*
	 * **Die Schlüsselmenge jeder Wellnesszeile**, und zwar die ganze: was hier
	 * nicht steht, verlässt die load nicht. Das deckt die Never-Klauseln der
	 * Spec zu `intervallTage`, `createdAt` und dem Namen auf einmal. Leer wäre
	 * die Menge kein Beweis; darum steht die Zahl der Zeilen im Vergleich mit —
	 * an dieser Stelle fünf: der Kompost, Beet 9 ohne Kultur, die Erdbeeren
	 * ohne Ort und die zwei Erbsenabschlüsse. Die Tomaten sind wieder offen.
	 */
	const archivAmEnde = wertVon(await routenausgang(() => archiv.load()));
	const wellnessAmEnde = ((archivAmEnde.erledigte ?? []) as Archivzeile[]).filter(
		(zeile) => zeile.art === 'wellness'
	);
	pruefenGleich(
		'jede Wellnesszeile trägt genau art, erledigtAm, schluessel, text, uebernehmer, uebernehmerVoll und zusatz',
		`${wellnessAmEnde.length} / ${[
			...new Set(wellnessAmEnde.map((zeile) => Object.keys(zeile).sort().join(','))),
		].join(' | ')}`,
		'5 / art,erledigtAm,schluessel,text,uebernehmer,uebernehmerVoll,zusatz'
	);
	/*
	 * Der Name der eintragenden Person — und die Gegenprobe, dass es ihn zu
	 * verschweigen gibt: das Tagebuch trägt ihn an den offenen Zeilen.
	 */
	pruefen(
		'der Name der eintragenden Person kommt in den Seitendaten von /archiv nicht vor, obwohl das Tagebuch ihn trägt',
		!JSON.stringify(archivAmEnde).includes(wellnessMitglied.name) &&
			behandlungenLesen().some((zeile) => zeile.name === wellnessMitglied.name),
		JSON.stringify(wellnessAmEnde)
	);

	/*
	 * -----------------------------------------------------------------------
	 * /sitzungen — was ein Traktandum und was ein Protokoll passieren lässt
	 * -----------------------------------------------------------------------
	 *
	 * **Gemessen werden die zwei Stellen, an denen eine Eingabe von aussen auf
	 * den Server trifft**, und nicht die Oberfläche: die Prüfung des
	 * Traktandumtexts und die der hochgeladenen Bytes. Für die Ablage kommt die
	 * Namensdisziplin dazu — sie ist die Schranke, die verhindert, dass ein
	 * Lesevorgang das Verzeichnis verlässt, und sie ist damit die einzige Stelle
	 * dieses Features, an der ein Fehler mehr kostet als eine krumme Zeile.
	 */
	const traktandumTeile = [
		['ein gewöhnlicher Satz kommt gefaltet durch', 'text' in traktandumPruefen(' Zaun  flicken ')],
		[
			'und zwar wirklich gefaltet — doppelter Leerraum zusammengezogen, Rand getrimmt',
			(traktandumPruefen(' Zaun  flicken ') as { text: string }).text === 'Zaun flicken',
		],
		['leer fällt', 'fehler' in traktandumPruefen('')],
		[
			'nur Leerraum fällt ebenso — sonst wäre ein Leerschlag ein Traktandum',
			'fehler' in traktandumPruefen('   '),
		],
		[
			'und die Grenze zählt Codepoints, nicht UTF-16-Einheiten',
			'text' in traktandumPruefen('🌱'.repeat(TRAKTANDUM_HOECHSTLAENGE)) &&
				'fehler' in traktandumPruefen('🌱'.repeat(TRAKTANDUM_HOECHSTLAENGE + 1)),
		],
	] as const;
	pruefen(
		'ein Traktandum wird gefaltet, nicht leer und nach Codepoints begrenzt angenommen',
		fehlendeTeile(traktandumTeile).length === 0,
		`fehlt: ${fehlendeTeile(traktandumTeile).join(', ')}`
	);

	const alsBytes = (text: string): Uint8Array => new TextEncoder().encode(text);
	const pdfTeile = [
		['eine Datei mit der PDF-Kennung kommt durch', istPdf(alsBytes('%PDF-1.7\nirgendwas'))],
		['ein Word-Dokument nicht', istPdf(alsBytes('PK\u0003\u0004irgendwas')) === false],
		[
			// Die Kennung steht am **Anfang** und nicht irgendwo: sonst käme jede
			// Datei durch, die das Wort später einmal enthält.
			'und auch keine, die die Kennung erst weiter hinten trägt',
			istPdf(alsBytes('  %PDF-1.7')) === false,
		],
		['eine leere Datei ebenso wenig', istPdf(new Uint8Array(0)) === false],
		[
			// Ohne die Längenprüfung läse die Schleife über das Ende hinaus und
			// vergliche undefined — was für jedes Zeichen falsch ist, aber erst nach
			// dem Zugriff feststeht.
			'und eine, die kürzer ist als die Kennung selbst, fällt ohne Zugriff daneben',
			istPdf(alsBytes('%PD')) === false,
		],
	] as const;
	pruefen(
		'ein Protokoll wird an seinen ersten Bytes erkannt und nicht am gemeldeten Typ',
		fehlendeTeile(pdfTeile).length === 0,
		`fehlt: ${fehlendeTeile(pdfTeile).join(', ')}`
	);

	/*
	 * Die Ablage, ausgeführt statt beschrieben: ablegen, zurücklesen, und die
	 * Namen, die sie **nicht** annimmt.
	 *
	 * Die drei Ablehnungen sind der Kern. Sie messen nicht, dass ein Angriff
	 * scheitert — dazu müsste ausserhalb des Verzeichnisses etwas liegen —,
	 * sondern dass der Name gegen die **erzeugte Form** geprüft wird und nicht
	 * bloss gegen eine Liste verbotener Zeichen. Wer die Prüfung später gegen ein
	 * `!datei.includes('..')` tauscht, macht diese Zeilen rot.
	 */
	const abgelegteDatei = protokollAblegen(alsBytes('%PDF-1.7 Protokoll'));
	const ablageTeile = [
		[
			'der Name ist erzeugt und nicht übernommen — UUID plus .pdf',
			/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/.test(abgelegteDatei),
		],
		[
			'und die Bytes kommen unverändert zurück',
			new TextDecoder().decode(protokollLesen(abgelegteDatei) ?? new Uint8Array(0)) ===
				'%PDF-1.7 Protokoll',
		],
		/*
		 * **Die entscheidende Zeile, und sie zeigt auf eine Datei, die es gibt.**
		 *
		 * `./<name>` bezeichnet nach `join` genau die eben abgelegte Datei. Eine
		 * Prüfung, die bloss verbotene Zeichenfolgen suchte — `!datei.includes('..')`
		 * ist der naheliegende Griff —, liesse sie durch und läse die Bytes. Die
		 * Prüfung gegen die erzeugte Form lässt sie nicht durch, weil ein
		 * Schrägstrich in einer UUID nicht vorkommt.
		 *
		 * Gemessen: mit `includes('..')` an Stelle des Musters wird diese Zeile rot,
		 * die drei anderen bleiben grün. Genau darum steht sie hier — die anderen
		 * fallen auf `existsSync` zurück und wären für sich vakuant wahr.
		 */
		[
			'ein Name mit Pfadanteil wird nicht gelesen, auch wenn er auf eine echte Datei zeigt',
			protokollLesen(`./${abgelegteDatei}`) === null,
		],
		[
			'und einer, der aus dem Verzeichnis führt, ebenso wenig',
			protokollLesen('../db.sqlite') === null,
		],
		[
			'eine Kennung, die es nicht gibt, ist null und kein Wurf',
			protokollLesen('00000000-0000-0000-0000-000000000000.pdf') === null,
		],
	] as const;
	pruefen(
		'die Protokollablage vergibt ihre Namen selbst und liest nur solche zurück',
		fehlendeTeile(ablageTeile).length === 0,
		`fehlt: ${fehlendeTeile(ablageTeile).join(', ')}`
	);

	// -----------------------------------------------------------------------
	// Eine Schreibweise je Beet — spec-beet-schreibweise.md (2026-10-26)
	// -----------------------------------------------------------------------
	/*
	 * **Die I/O-Matrix der Spec, Zeile für Zeile, an beiden Stellen**: an der
	 * Regel selbst (`ortVereinheitlichen`, src/lib/beet.ts) und an `ortPruefen`
	 * (src/lib/ernte.ts), über die Ernte und Wellness speichern. Jede Probe
	 * trägt je Eingabe das Paar [vereinheitlicht, geprüft]. Danach die
	 * Entscheide aus dem Spec Change Log, je eine Zeile.
	 *
	 * Die Regel erwartet gefaltete Eingaben, wie `ortFassen` sie ihr gibt. Wo
	 * eine Eingabe Leerraum am Rand trägt (`Beet `, ` 42 `), zählt darum nur die
	 * geprüfte Hälfte; die vereinheitlichte gibt sie unverändert zurück.
	 *
	 * Vorgeführt am 2026-10-26, jede einzeln und zurückgesetzt:
	 *   - `^tu$` ohne `i` → `Tunnel` und `Gross/Klein des Präfixes` rot.
	 *   - führende Nullen nicht gekürzt → `Führende Nullen` rot, dazu unten
	 *     die abgeschlossene Zeile auf `042`.
	 *   - Präfix ohne `b` (nur `beet`) → `Kürzel`, `Gross/Klein`, `Führende
	 *     Nullen` (`B007`) und das Eintragen von `b 2` rot.
	 *   - `\s*` um den Schrägstrich entfernt → `Leerzeichen um den Schrägstrich`
	 *     rot.
	 *   - `ortPruefen` prüft die Länge vor dem Vereinheitlichen → `Länge` rot.
	 *   - `ortPruefen` ohne `ortVereinheitlichen` → jede Zeile mit Nummer und
	 *     `TU` rot, dazu die zwei action-Proben unten.
	 * Nach dem Review (2026-10-26), ebenso:
	 *   - Buchstabe an der Nummer nicht zugelassen → `Nummer mit Buchstabe` rot.
	 *   - Buchstabe nicht klein gesetzt → `Nummer mit Buchstabe` rot.
	 *   - nur `TU` statt `TU`/`Tunnel` am Anfang → `Tunnel in fester
	 *     Schreibung` rot.
	 *   - Vorgabe exakt statt ohne Gross/Klein verglichen → `Vorgabe allein`
	 *     rot.
	 */
	const ortProbe = (eingaben: string[]) =>
		JSON.stringify(eingaben.map((eingabe) => [ortVereinheitlichen(eingabe), ortPruefen(eingabe)]));
	const ortSoll = (paare: [string, { ort: string | null } | { fehler: string }][]) =>
		JSON.stringify(paare);
	const nummerLang = '1'.repeat(ERNTE_HOECHSTLAENGE - 'Beet '.length);
	for (const [zeile, eingaben, soll] of [
		['Nur Nummer', ['42'], [['Beet 42', { ort: 'Beet 42' }]]],
		['Schon richtig', ['Beet 42'], [['Beet 42', { ort: 'Beet 42' }]]],
		[
			'Kürzel',
			['B2', 'B42', 'B 42'],
			[
				['Beet 2', { ort: 'Beet 2' }],
				['Beet 42', { ort: 'Beet 42' }],
				['Beet 42', { ort: 'Beet 42' }],
			],
		],
		[
			'Doppelbeet',
			['33/34', '16/17'],
			[
				['Beet 33/34', { ort: 'Beet 33/34' }],
				['Beet 16/17', { ort: 'Beet 16/17' }],
			],
		],
		[
			'Tunnel',
			['TU', 'Tunnel 2'],
			[
				['Tunnel', { ort: 'Tunnel' }],
				['Tunnel 2', { ort: 'Tunnel 2' }],
			],
		],
		[
			'Ohne Nummer',
			['Sector C', 'XY'],
			[
				['Sector C', { ort: 'Sector C' }],
				['XY', { ort: 'XY' }],
			],
		],
		[
			'Leer',
			['Beet ', ''],
			[
				['Beet ', { ort: null }],
				['', { ort: null }],
			],
		],
		[
			'Gross/Klein des Präfixes (Change Log)',
			['beet 2', 'BEET 2', 'b2', 'b 2', 'Beet2', 'tu', 'Tu', 'sector c'],
			[
				['Beet 2', { ort: 'Beet 2' }],
				['Beet 2', { ort: 'Beet 2' }],
				['Beet 2', { ort: 'Beet 2' }],
				['Beet 2', { ort: 'Beet 2' }],
				['Beet 2', { ort: 'Beet 2' }],
				['Tunnel', { ort: 'Tunnel' }],
				['Tunnel', { ort: 'Tunnel' }],
				['sector c', { ort: 'sector c' }],
			],
		],
		[
			'Führende Nullen (Change Log)',
			['03', 'Beet 03', 'B007', '0', '00', '03/04'],
			[
				['Beet 3', { ort: 'Beet 3' }],
				['Beet 3', { ort: 'Beet 3' }],
				['Beet 7', { ort: 'Beet 7' }],
				['Beet 0', { ort: 'Beet 0' }],
				['Beet 0', { ort: 'Beet 0' }],
				['Beet 3/4', { ort: 'Beet 3/4' }],
			],
		],
		[
			'Leerzeichen um den Schrägstrich (Change Log); drei Teile sind kein Doppelbeet',
			['16 / 17', '1/2/3', ' 42 '],
			[
				['Beet 16/17', { ort: 'Beet 16/17' }],
				['1/2/3', { ort: '1/2/3' }],
				[' 42 ', { ort: 'Beet 42' }],
			],
		],
		[
			'Länge nach dem Vereinheitlichen (Change Log)',
			[nummerLang, `${nummerLang}1`],
			[
				[`Beet ${nummerLang}`, { ort: `Beet ${nummerLang}` }],
				[`Beet ${nummerLang}1`, { fehler: ORT_ZU_LANG }],
			],
		],
		[
			'Nummer mit Buchstabe (Review)',
			['2a', 'B2a', 'beet 2A', '02a', '16a/17'],
			[
				['Beet 2a', { ort: 'Beet 2a' }],
				['Beet 2a', { ort: 'Beet 2a' }],
				['Beet 2a', { ort: 'Beet 2a' }],
				['Beet 2a', { ort: 'Beet 2a' }],
				['Beet 16a/17', { ort: 'Beet 16a/17' }],
			],
		],
		[
			'Tunnel in fester Schreibung (Review); `Tunnelbeet` und `TU2` sind kein Wort Tunnel',
			['tunnel', 'TUNNEL 2', 'TU 2', 'tunnel Nord', 'Tunnelbeet', 'TU2'],
			[
				['Tunnel', { ort: 'Tunnel' }],
				['Tunnel 2', { ort: 'Tunnel 2' }],
				['Tunnel 2', { ort: 'Tunnel 2' }],
				['Tunnel Nord', { ort: 'Tunnel Nord' }],
				['Tunnelbeet', { ort: 'Tunnelbeet' }],
				['TU2', { ort: 'TU2' }],
			],
		],
		[
			'Vorgabe allein, ohne Gross/Klein (Review)',
			['beet', 'BEET', ' Beet '],
			[
				['beet', { ort: null }],
				['BEET', { ort: null }],
				[' Beet ', { ort: null }],
			],
		],
	] as [string, string[], [string, { ort: string | null } | { fehler: string }][]][]) {
		pruefenGleich(`Ort ${zeile}: ${eingaben.join(' | ')}`, ortProbe(eingaben), ortSoll(soll));
	}

	/*
	 * **Beim Speichern, über die actions** (Abnahmekriterium `b 2` → `Beet 2`):
	 * Eintragen und Ändern auf /wellness laufen durch `felderPruefen` und damit
	 * durch `ortPruefen`, Eintragen auf /ernte ruft `ortPruefen` selbst.
	 *
	 * Vorgeführt am 2026-10-26: `felderPruefen` trimmt den Ort nur, statt ihn
	 * durch `ortPruefen` zu geben → beide Wellness-Zeilen rot (`b 2`, `42`);
	 * dasselbe in `eintragen` auf /ernte → die Ernte-Zeile rot.
	 */
	const ortEingetragen = await wellnessAktion('eintragen', {
		mittel: 'Ortsprobe',
		kultur: '',
		ort: 'b 2',
		datum: heuteAlsFeldwert(archivJetzt),
		intervall: '',
	});
	const ortZeile = Number(wertVon(ortEingetragen).zeile);
	pruefenGleich(
		'Eintragen auf /wellness speichert `b 2` als `Beet 2`',
		behandlungLesen(ortZeile)?.ort ?? JSON.stringify(ortEingetragen),
		'Beet 2'
	);
	const ortGeaendert = await wellnessAktion('aendern', {
		id: String(ortZeile),
		mittel: 'Ortsprobe',
		kultur: '',
		ort: '42',
		datum: heuteAlsFeldwert(archivJetzt),
		intervall: '',
	});
	pruefenGleich(
		'Ändern auf /wellness speichert `42` als `Beet 42`',
		behandlungLesen(ortZeile)?.ort ?? JSON.stringify(ortGeaendert),
		'Beet 42'
	);
	behandlungWegnehmen(ortZeile);

	const ernteRoute = await ernteLaden();
	const ernteEingetragen = await routenausgang(() =>
		ernteRoute.actions.eintragen(
			alsMitglied('/ernte', ohneTokenHash(wellnessMitglied), {
				kultur: 'Ortsprobe',
				ort: 'b 2',
				status: 'sofort',
			}).alsRequestEvent()
		)
	);
	const ernteOrtZeile = Number(wertVon(ernteEingetragen).zeile);
	pruefenGleich(
		'Eintragen auf /ernte speichert `b 2` als `Beet 2`',
		erntezeileLesen(ernteOrtZeile)?.ort ?? JSON.stringify(ernteEingetragen),
		'Beet 2'
	);
	ernteAbernten(ernteOrtZeile);

	/*
	 * **Suchen aus einer Seite von vor dem Neustart:** ihr verstecktes Feld trägt
	 * noch `42`, die Zeilen stehen nach der Umschreibung unter `Beet 42`.
	 * `stelleLesen` gibt den Ort durch `ortFassen`, und Abschliessen wie
	 * Zurücknehmen treffen damit beide Zeilen.
	 *
	 * Vorgeführt am 2026-10-26: `stelleLesen` ohne `ortFassen` (wie vorher,
	 * nur leer als null) → diese Zeile rot (Abschliessen wird mit dem Satz der
	 * veralteten Seite abgewiesen).
	 */
	const altOrtIds = [1, 2].map(
		(tage) =>
			behandlungEintragen(
				{
					mittel: 'Altseite',
					kultur: 'Altkultur',
					ort: 'Beet 42',
					angewendetAm: tagesendeVorTagen(tage),
					intervallTage: null,
				},
				wanda
			).id
	);
	const altAbschluss = await wellnessAktion('abschliessen', {
		bestaetigt: '1',
		ort: '42',
		kultur: 'Altkultur',
	});
	const altOffenNachAbschluss = altOrtIds.filter((id) => behandlungLesen(id) !== null).length;
	const altZurueck = await wellnessAktion('zuruecknehmen', {
		ort: '42',
		kultur: 'Altkultur',
		abgeschlossenAm: String(wertVon(altAbschluss).abgeschlossenAm),
	});
	const altOffenNachZurueck = altOrtIds.filter((id) => behandlungLesen(id) !== null).length;
	pruefen(
		'Abschliessen und Zurücknehmen mit `42` aus einer alten Seite treffen beide Zeilen unter `Beet 42`',
		wertVon(altAbschluss).art === 'abgeschlossen' &&
			altOffenNachAbschluss === 0 &&
			wertVon(altZurueck).art === 'zurueckgenommen' &&
			altOffenNachZurueck === 2,
		JSON.stringify({ altAbschluss, altOffenNachAbschluss, altZurueck, altOffenNachZurueck })
	);
	for (const id of altOrtIds) behandlungWegnehmen(id);

	/*
	 * **Die Umschreibung beim Start**, an einer eigenen Datei in zwei
	 * Unterprozessen — die Datenschicht dieses Prozesses ist längst gestartet
	 * und merkt sich ihre Verbindung, ein zweiter `datenschichtStarten()` täte
	 * hier nichts.
	 *
	 * Der erste Prozess sät über die Abfrageschicht, die den Ort ungeprüft
	 * schreibt, die alten Schreibweisen: Ernte `42`, `Beet 42`, ungefaltet
	 * ` 42` und `Beet  42`, `Sector C` und `Beet` allein; Behandlungen `42` und
	 * `Beet 42` derselben Kultur (offen) und eine auf `042`, die er
	 * abschliesst. Der zweite Prozess startet die Datenschicht neu, liest, was
	 * die Abnahmekriterien verlangen, und ruft die Umschreibung **erst danach**
	 * ein zweites Mal — davor gerufen, hätte sie die Arbeit des Starts
	 * nachgeholt, und die Proben davor wären grün, auch wenn
	 * `datenschichtStarten` sie nicht ruft (so beim ersten Vorführen gefunden).
	 *
	 * Vorgeführt am 2026-10-26 (nach dem Review an der neuen Fassung
	 * wiederholt), jede einzeln und zurückgesetzt:
	 *   - Aufruf in `datenschichtStarten` entfernt → Ernte (eigene Beete je
	 *     Schreibweise), Wellness, die abgeschlossene Zeile, der zweite Lauf und
	 *     die Meldung des Fehlerpfads rot.
	 *   - nur offene Behandlungen ausgewählt → die abgeschlossene Zeile bleibt
	 *     auf `042`, `Rückgängig` trifft 0 statt 1.
	 *   - die Bedingung `ort === zeile.ort` entfernt (jede Zeile wird
	 *     geschrieben) → der zweite Lauf meldet 8 statt 0.
	 * Nach dem Review, ebenso:
	 *   - `ortVereinheitlichen` statt `ortFassen` im Startschritt → Ernte rot
	 *     (`Beet` allein bleibt ein eigenes Beet).
	 *   - `tabellenMitOrt` auf `harvests` beschränkt → Wellness, die
	 *     abgeschlossene Zeile, der Abgleich mit der Datei und beide Zeilen des
	 *     Fehlerpfads rot.
	 *   - ein eindeutiger Index auf `harvests(ort)` in der Saat → der Lauf
	 *     selbst bricht (Neustart mit Exit 1, dazu jede Probe, die von ihm
	 *     liest), und die Index-Probe nennt `harvests.probe_eindeutig`.
	 */
	const ortsprobe = join(arbeit, 'orte-probe.sqlite');
	const ortsprobeUmgebung = { ...process.env, DATABASE_PATH: ortsprobe };
	const modul = (pfad: string) => JSON.stringify(pathToFileURL(join(wurzel, pfad)).href);
	/** Sät die alten Schreibweisen über die Abfrageschicht in eine frische Datei. */
	const orteSaeen = (umgebung: Record<string, string | undefined>) =>
		starten(
			[
				'--input-type=module',
				'-e',
				`const db = await import(${modul('src/lib/server/db/index.ts')});` +
					`const mitglieder = await import(${modul('src/lib/server/db/queries/members.ts')});` +
					`const ernte = await import(${modul('src/lib/server/db/queries/harvests.ts')});` +
					`const wellness = await import(${modul('src/lib/server/db/queries/treatments.ts')});` +
					'db.datenschichtStarten();' +
					"const m = mitglieder.mitgliedAnlegen({ name: 'Orla', inviteTokenHash: 'x', isAdmin: false });" +
					'for (const [kultur, ort] of [["Kohl", "42"], ["Lauch", "Beet 42"], ["Mais", " 42"], ["Rüebli", "Beet  42"], ["Salat", "Sector C"], ["Kresse", "Beet"]])' +
					'  ernte.ernteEintragen({ kultur, ort, status: "sofort", laufend: false }, m);' +
					'for (const [kultur, ort] of [["Tomaten", "42"], ["Tomaten", "Beet 42"], ["Bohnen", "042"]])' +
					'  wellness.behandlungEintragen({ mittel: "Jauche", kultur, ort, angewendetAm: 1000, intervallTage: null }, m);' +
					'wellness.kulturAbschliessen("042", "Bohnen", 5000);',
			],
			umgebung
		);
	const saat = orteSaeen(ortsprobeUmgebung);
	pruefenGleich('die Saat der alten Schreibweisen läuft durch', saat.status, 0);
	const neustart = starten(
		[
			'--input-type=module',
			'-e',
			`const db = await import(${modul('src/lib/server/db/index.ts')});` +
				`const ernte = await import(${modul('src/lib/server/db/queries/harvests.ts')});` +
				`const wellness = await import(${modul('src/lib/server/db/queries/treatments.ts')});` +
				`const liste = await import(${modul('src/lib/ernte.ts')});` +
				"const { getTableName } = await import('drizzle-orm');" +
				'db.datenschichtStarten();' +
				'const beete = liste.nachBeetGliedern(ernte.erntestandLesen()).map((b) => [b.ort, b.stufen.flatMap((s) => s.zeilen.map((z) => z.kultur)).sort()]);' +
				'const abschluss = wellness.kulturAbschliessen("Beet 42", "Tomaten", 9000);' +
				'const zurueck = wellness.abschlussZuruecknehmen("Beet 42", "Bohnen", 5000);' +
				'const zweiterLauf = db.orteVereinheitlichen(db.datenbank());' +
				'const tabellen = db.tabellenMitOrt().map((t) => getTableName(t)).sort();' +
				'console.log(JSON.stringify({ zweiterLauf, beete, abschluss: abschluss?.anzahl ?? 0, zurueck, tabellen }));',
		],
		ortsprobeUmgebung
	);
	const startBefund = `${neustart.stdout}${neustart.stderr}`.slice(0, 600);
	pruefenGleich('der Neustart über der alten Saat endet mit Exit 0', neustart.status, 0);
	const nachStart = ((): {
		zweiterLauf?: number;
		beete?: unknown;
		abschluss?: number;
		zurueck?: number;
		tabellen?: string[];
	} => {
		try {
			return JSON.parse(neustart.stdout.trim().split('\n').at(-1) ?? '{}');
		} catch {
			return {};
		}
	})();
	pruefen(
		'Ernte `42`, `Beet 42`, ` 42`, `Beet  42`: nach dem Start ein Beet `Beet 42` auf /ernte, `Sector C` bleibt, `Beet` allein ist ohne Ort',
		JSON.stringify(nachStart.beete) ===
			JSON.stringify([
				['Beet 42', ['Kohl', 'Lauch', 'Mais', 'Rüebli']],
				['Sector C', ['Salat']],
				[null, ['Kresse']],
			]),
		startBefund
	);
	pruefen(
		'Wellness `42` und `Beet 42` derselben Kultur: ein Abschliessen schliesst beide ab',
		nachStart.abschluss === 2,
		startBefund
	);
	pruefen(
		'auch die abgeschlossene Zeile auf `042` ist umgeschrieben: `Rückgängig` unter `Beet 42` trifft sie',
		nachStart.zurueck === 1,
		startBefund
	);
	pruefen(
		'die Umschreibung ist idempotent: ein zweiter Lauf nach dem Start ändert keine Zeile',
		nachStart.zweiterLauf === 0,
		startBefund
	);

	/*
	 * **Welche Tabellen die Umschreibung erfasst, gegen die Datei gehalten.**
	 * `tabellenMitOrt` liest das Schema; hier steht daneben, welche Tabellen der
	 * migrierten Datei eine Spalte `ort` tragen (`PRAGMA table_info` über jede
	 * Tabelle aus `sqlite_master`). Keine Seite ist von Hand aufgezählt. Dazu:
	 * kein eindeutiger Index einer dieser Tabellen enthält `ort` — mit einem
	 * solchen bräche das Zusammenfallen von `42` und `Beet 42` den Start.
	 */
	const probeDatei = new Database(ortsprobe, { readonly: true });
	const dateiTabellenMitOrt = (
		probeDatei
			.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
			.all() as { name: string }[]
	)
		.map((tabelle) => tabelle.name)
		.filter((name) =>
			(probeDatei.pragma(`table_info("${name}")`) as { name: string }[]).some(
				(spalte) => spalte.name === 'ort'
			)
		)
		.sort();
	const eindeutigMitOrt = dateiTabellenMitOrt.flatMap((tabelle) =>
		(probeDatei.pragma(`index_list("${tabelle}")`) as { name: string; unique: number }[])
			.filter((index) => index.unique === 1)
			.filter((index) =>
				(probeDatei.pragma(`index_info("${index.name}")`) as { name: string }[]).some(
					(spalte) => spalte.name === 'ort'
				)
			)
			.map((index) => `${tabelle}.${index.name}`)
	);
	probeDatei.close();
	pruefen(
		'die Umschreibung erfasst genau die Tabellen der Datei mit einer Spalte `ort`',
		dateiTabellenMitOrt.length > 0 &&
			JSON.stringify(nachStart.tabellen) === JSON.stringify(dateiTabellenMitOrt),
		`Schema ${JSON.stringify(nachStart.tabellen)}, Datei ${JSON.stringify(dateiTabellenMitOrt)}`
	);
	pruefen(
		'kein eindeutiger Index einer Tabelle mit Ort enthält `ort`',
		dateiTabellenMitOrt.length > 0 && eindeutigMitOrt.length === 0,
		`eindeutig mit ort: ${eindeutigMitOrt.join(', ')}`
	);

	/*
	 * **Der Fehlerpfad.** Eine frische Datei mit derselben Saat und einem
	 * Auslöser, der jedes Umschreiben eines Orts in `treatments` abbricht. Die
	 * Tabellen werden in der Reihenfolge des Schemas gelesen, `harvests` vor
	 * `treatments`: die Ernte ist schon umgeschrieben, wenn der Abbruch kommt.
	 * Erwartet: der Start wirft mit der benannten Meldung, und **beide**
	 * Tabellen tragen danach ihre alten Orte — die Transaktion hat auch die
	 * Ernte zurückgerollt.
	 *
	 * Vorgeführt am 2026-10-26: die Umschreibung ohne Transaktion (der Rumpf
	 * direkt auf dem Handle) → die zweite Zeile rot, die Ernte steht auf
	 * `Beet 42`; das `try` um den Aufruf in `datenschichtStarten` entfernt →
	 * die erste Zeile rot (die Meldung ist die rohe des Auslösers).
	 */
	const fehlerprobe = join(arbeit, 'orte-fehler.sqlite');
	const fehlerUmgebung = { ...process.env, DATABASE_PATH: fehlerprobe };
	orteSaeen(fehlerUmgebung);
	const orteLesen = () => {
		const datei = new Database(fehlerprobe, { readonly: true });
		const orte = JSON.stringify([
			datei.prepare('SELECT ort FROM harvests ORDER BY id').all(),
			datei.prepare('SELECT ort FROM treatments ORDER BY id').all(),
		]);
		datei.close();
		return orte;
	};
	{
		const datei = new Database(fehlerprobe);
		datei.exec(
			"CREATE TRIGGER ortsprobe_abbruch BEFORE UPDATE OF ort ON treatments BEGIN SELECT RAISE(ABORT, 'Ortsprobe bricht ab'); END;"
		);
		datei.close();
	}
	const orteVorher = orteLesen();
	const fehlstart = starten(
		[
			'--input-type=module',
			'-e',
			`const db = await import(${modul('src/lib/server/db/index.ts')});` +
				'try { db.datenschichtStarten(); console.log("kein Wurf"); }' +
				'catch (fehler) { console.log(fehler.message); }',
		],
		fehlerUmgebung
	);
	pruefen(
		'scheitert die Umschreibung, wirft der Start mit benannter Meldung und dem Grund',
		fehlstart.stdout.includes('liessen sich nicht in die eine Schreibweise bringen') &&
			fehlstart.stdout.includes('Ortsprobe bricht ab'),
		`${fehlstart.stdout}${fehlstart.stderr}`.slice(0, 400)
	);
	const orteNachher = orteLesen();
	pruefen(
		'und lässt die Orte in beiden Tabellen unverändert, auch die schon umgeschriebene Ernte',
		orteNachher === orteVorher && orteVorher.includes('"42"'),
		`vorher ${orteVorher}, nachher ${orteNachher}`
	);

	// -----------------------------------------------------------------------
	// /sitzungen — die Sammlung, der Stift und die gezogene Liste (2026-09-17)
	// -----------------------------------------------------------------------
	/*
	 * **Drei Änderungen an einer Sache** (Entscheid Manuel): ein Traktandum geht
	 * an die nächste Sitzung und trägt darum kein Datum mehr; jedes Mitglied darf
	 * jeden Punkt ergänzen; und aus der Sammlung lässt sich eine Liste ziehen,
	 * die als Datei bleibt, während die Punkte verschwinden.
	 *
	 * **Der Block liest nach dem Ziehen beide Hälften**: die Sammlung ist leer,
	 * **und** die Datei trägt, was darin stand. Eine allein liesse offen, ob der
	 * Inhalt unterwegs verlorengeht. Was er **nicht** misst, ist die Reihenfolge
	 * der drei Schritte in der action — die Grenze steht ausgeschrieben an der
	 * Behauptung selbst.
	 */
	const sitzungenSeite = await sitzungenLaden();
	/*
	 * Ruth trägt seit dem 2026-10-26 einen Nachnamen **und** einen Kurznamen
	 * (spec-notiz-und-kurzname.md): die Seite nennt sie `Ruthli`, die abgelegte
	 * Datei `Ruth Gerber`. Mit einem einzigen Wort als Namen wären Anzeigename
	 * und voller Name gleich, und keine Behauptung unten unterschiede sie.
	 */
	const traktandenMitglied = mitgliedAnlegen({
		name: 'Ruth Gerber',
		kurzname: 'Ruthli',
		inviteTokenHash: tokenHashen(tokenErzeugen()),
		isAdmin: false,
	});
	const traktandenZweite = mitgliedAnlegen({
		name: 'Pia',
		inviteTokenHash: tokenHashen(tokenErzeugen()),
		isAdmin: false,
	});
	const traktandenLocals = ohneTokenHash(traktandenMitglied);
	const zweiteLocals = ohneTokenHash(traktandenZweite);

	/*
	 * Aufschreiben **ohne Datumsfeld**: das Formular trägt nur noch `text`. Vor
	 * dem 2026-09-17 hätte derselbe Versand an SITZUNGSDATUM_FEHLT scheitern
	 * müssen — genau darum steht hier kein `sitzungAm`.
	 */
	const erstesTraktandum = await routenausgang(() =>
		sitzungenSeite.actions.aufschreiben(
			alsMitglied('/sitzungen', traktandenLocals, {
				text: '  Wasseranschluss  beim oberen Beet  reparieren lassen ',
			}).alsRequestEvent()
		)
	);
	pruefen(
		'ein Traktandum entsteht aus einem Satz allein — ohne Datum der Sitzung',
		erstesTraktandum.art === 'wert' && traktandenLesen().length === 1,
		`Ausgang ${erstesTraktandum.art}, ${traktandenLesen().length} in der Sammlung`
	);
	const gesaet = traktandenLesen()[0];
	pruefen(
		'gespeichert ist die gefaltete Fassung, mit Name und Zeitpunkt als Herkunft',
		gesaet?.text === 'Wasseranschluss beim oberen Beet reparieren lassen' &&
			gesaet?.name === 'Ruthli' &&
			Number.isInteger(gesaet?.createdAt),
		JSON.stringify(gesaet ?? null)
	);

	/*
	 * **Ergänzen darf jede, auch an einer fremden Zeile** — der Kern der zweiten
	 * Änderung. Pia hat den Punkt nicht aufgeschrieben und zieht ihn trotzdem
	 * gerade; der Name daran bleibt Ruths, denn er sagt, wer ihn aufgebracht hat.
	 */
	const fremdErgaenzt = await routenausgang(() =>
		sitzungenSeite.actions.aendern(
			alsMitglied('/sitzungen', zweiteLocals, {
				traktandumId: String(gesaet?.id ?? 0),
				text: 'Wasseranschluss beim oberen Beet reparieren lassen, Offerte liegt vor',
			}).alsRequestEvent()
		)
	);
	const ergaenzt = traktandenLesen()[0];
	pruefen(
		'jedes Mitglied ergänzt jedes Traktandum — und der Name daran bleibt der erste',
		fremdErgaenzt.art === 'wert' &&
			ergaenzt?.text === 'Wasseranschluss beim oberen Beet reparieren lassen, Offerte liegt vor' &&
			ergaenzt?.name === 'Ruthli',
		JSON.stringify(ergaenzt ?? null)
	);
	abgewiesen(
		'ein Traktandum, das es nicht gibt, fällt mit einem Satz und ohne Auskunft',
		await routenausgang(() =>
			sitzungenSeite.actions.aendern(
				alsMitglied('/sitzungen', traktandenLocals, {
					traktandumId: '999999',
					text: 'Etwas, das nirgends steht',
				}).alsRequestEvent()
			)
		),
		TRAKTANDUM_NICHT_ANSPRECHBAR
	);

	/*
	 * Ein zweiter Punkt, damit die gezogene Liste zwei Zeilen trägt und die
	 * Nummerierung überhaupt etwas zu zählen hat.
	 */
	await routenausgang(() =>
		sitzungenSeite.actions.aufschreiben(
			alsMitglied('/sitzungen', zweiteLocals, {
				text: 'Termin für den Herbstbummel festlegen',
			}).alsRequestEvent()
		)
	);

	const vorDemZiehen = traktandenLesen();
	const gezogen = await routenausgang(() =>
		sitzungenSeite.actions.ziehen(alsMitglied('/sitzungen', traktandenLocals).alsRequestEvent())
	);
	const listen = traktandenlistenLesen();
	/*
	 * Der Inhalt über **beide** Schichten gelesen: die Zeile nennt die Datei, die
	 * Ablage gibt die Bytes. Ein Blick allein in die Ablage sagte nichts darüber,
	 * ob die Zeile auf dieselbe Datei zeigt.
	 */
	const listendatei = listen[0] === undefined ? null : traktandenlistedateiLesen(listen[0].id);
	const listeninhalt = new TextDecoder().decode(
		(listendatei === null ? null : traktandenlisteLesen(listendatei)) ?? new Uint8Array(0)
	);
	const ziehenTeile = [
		['die action meldet, wie viele Punkte gewandert sind', gezogen.art === 'wert'],
		['die Sammlung ist danach leer', traktandenLesen().length === 0],
		['und es steht genau eine gezogene Liste da', listen.length === 1],
		['sie trägt den Anzeigenamen dessen, der gezogen hat', listen[0]?.name === 'Ruthli'],
		[
			'die Datei trägt beide Punkte, nummeriert',
			listeninhalt.includes(
				'1. Wasseranschluss beim oberen Beet reparieren lassen, Offerte liegt vor'
			) && listeninhalt.includes('2. Termin für den Herbstbummel festlegen'),
		],
		[
			/*
			 * Mit dem **vollen** Namen, nicht dem Anzeigenamen der Seite: die Datei
			 * liegt ausserhalb der Anwendung (traktandenMitVollemNamenLesen,
			 * Spec Change Log vom 2026-10-26).
			 */
			'und die Herkunft jedes Punktes steht darunter, mit dem vollen Namen',
			listeninhalt.includes('\n   Ruth Gerber · ') &&
				!listeninhalt.includes('Ruthli') &&
				listeninhalt.includes(traktandenZweite.name),
		],
		[
			'der Text der Datei ist der, den traktandenlisteSchreiben baut — nicht ein zweiter daneben',
			listeninhalt.startsWith('Traktanden\nGezogen am '),
		],
	] as const;
	/*
	 * **Die Reihenfolge der drei Schritte misst diese Zeile ausdrücklich nicht**,
	 * und das steht hier, weil der Name sie beinahe behauptet hätte. Vorgeführt am
	 * 2026-09-17: das Abräumen an den Anfang der action gestellt — also vor das
	 * Schreiben der Datei — lässt den ganzen Block **grün**. Der Grund ist, dass
	 * `punkte` schon gelesen ist, bevor einer der drei Schritte läuft; im
	 * geglückten Fall kommt dasselbe heraus. Die Reihenfolge trägt allein im
	 * Fehlerfall, und den stellt dieses Skript nicht her: dafür müsste ein
	 * Schreibfehler in der Ablage erzwungen werden.
	 *
	 * Was hier steht, ist darum das **Ergebnis**: die Datei liegt, die Zeile zeigt
	 * darauf, die Sammlung ist leer. Die Begründung der Reihenfolge steht an der
	 * action, und sie ist eine Vorsichtsmassnahme ohne Wache — wer sie umstellt,
	 * merkt es hier nicht.
	 */
	pruefen(
		'Ziehen legt die Liste ab, die Zeile zeigt darauf, und die Sammlung ist leer',
		fehlendeTeile(ziehenTeile).length === 0,
		`fehlt: ${fehlendeTeile(ziehenTeile).join(', ')}, Datei: ${JSON.stringify(listeninhalt.slice(0, 120))}`
	);
	/*
	 * **Die leere Sammlung fällt, und sie legt nichts ab.** Ohne die zweite Hälfte
	 * bliebe offen, ob der Abbruch vor oder nach dem Schreiben der Datei kommt —
	 * eine Ablage, die sich mit leeren Listen füllt, wäre der stille Schaden.
	 */
	abgewiesen(
		'aus einer leeren Sammlung lässt sich keine Liste ziehen',
		await routenausgang(() =>
			sitzungenSeite.actions.ziehen(alsMitglied('/sitzungen', traktandenLocals).alsRequestEvent())
		),
		TRAKTANDEN_LEER
	);
	pruefenGleich(
		'und die Ablage hat dabei keine zweite Datei bekommen',
		traktandenlistenLesen().length,
		1
	);

	/*
	 * Die Textfassung gegen dieselben Eingaben, mit denen die action sie füttert —
	 * hier ohne Datenbank und darum mit festen Werten. Geprüft wird die **Form**:
	 * Kopf, Nummerierung, Herkunft, Schlussumbruch.
	 */
	const probeText = traktandenlisteSchreiben(
		[
			{ text: 'Erster Punkt', name: 'Ruth', createdAt: 1_757_000_000 },
			{ text: 'Zweiter Punkt', name: null, createdAt: 1_757_100_000 },
		],
		1_757_200_000
	);
	const textTeile = [
		['der Kopf nennt die Sache und den Tag', probeText.startsWith('Traktanden\nGezogen am ')],
		[
			'die Punkte sind nummeriert',
			probeText.includes('1. Erster Punkt') && probeText.includes('2. Zweiter Punkt'),
		],
		['die Herkunft steht eingerückt darunter', probeText.includes('\n   Ruth · ')],
		['ein fehlender Name wird zu `unbekannt`', probeText.includes('\n   unbekannt · ')],
		['die Datei endet mit einem Umbruch', probeText.endsWith('\n')],
		[
			'und sie sortiert nicht um — die Ordnung kommt von der Abfrage',
			probeText.indexOf('1. Erster Punkt') < probeText.indexOf('2. Zweiter Punkt'),
		],
	] as const;
	pruefen(
		'die Traktandenliste hat eine Form, und sie steht an einer Stelle',
		fehlendeTeile(textTeile).length === 0,
		`fehlt: ${fehlendeTeile(textTeile).join(', ')}`
	);
	// Die zwei gesäten Punkte sind damit verbraucht; der Zähler oben hält fest,
	// dass sie es waren.
	void vorDemZiehen;

	// -----------------------------------------------------------------------
	// Notiz an der Erntezeile und Kurzname je Person (spec-notiz-und-kurzname.md,
	// 2026-10-26). Erst die reinen Regeln je Zeile der I/O-Matrix, dann die
	// actions auf /verwaltung und /ernte, dann jede Seite, die eine Person nennt.
	// -----------------------------------------------------------------------
	pruefenGleich(
		'Matrix „Kein Kurzname": Manuel Agner heisst ausserhalb der Verwaltung Manuel',
		anzeigename('Manuel Agner', null),
		'Manuel'
	);
	pruefenGleich(
		'Matrix „Kurzname gesetzt": Nici Müller mit Kurzname Nici Mü heisst Nici Mü',
		anzeigename('Nici Müller', 'Nici Mü'),
		'Nici Mü'
	);
	const kurzGrenze = 'k'.repeat(KURZNAME_HOECHSTLAENGE);
	const kurznameTeile = [
		[
			'gefaltet wie ein Name',
			JSON.stringify(kurznamePruefen('  Nici ​  Mü ')) === JSON.stringify({ kurzname: 'Nici Mü' }),
		],
		['leer wird null', JSON.stringify(kurznamePruefen('')) === JSON.stringify({ kurzname: null })],
		[
			'lauter unsichtbare Zeichen werden null',
			JSON.stringify(kurznamePruefen('​ ​')) === JSON.stringify({ kurzname: null }),
		],
		[
			'die Grenze selbst trägt',
			JSON.stringify(kurznamePruefen(kurzGrenze)) === JSON.stringify({ kurzname: kurzGrenze }),
		],
		[
			'ein Zeichen darüber fällt mit dem Satz aus dem Modul',
			JSON.stringify(kurznamePruefen(`${kurzGrenze}k`)) ===
				JSON.stringify({ fehler: KURZNAME_ZU_LANG }),
		],
		/*
		 * **Eine Faltung für Name und Kurzname** (Review vom 2026-10-26): beide
		 * Prüfungen rufen nameFalten, und im Modul steht die Leerraum-Faltung genau
		 * einmal. Eine zweite Fassung liefe beim ersten Unterschied auseinander.
		 */
		[
			'Name und Kurzname falten über dieselbe Funktion',
			(() => {
				const quelle = quelltext('src', 'lib', 'mitgliedsname.ts');
				const rumpf = (name: string) => {
					const von = quelle.indexOf(`export function ${name}(`);
					return von < 0 ? '' : quelle.slice(von, quelle.indexOf('\n}\n', von));
				};
				return (
					(quelle.match(/\.replace\(\/\\s\+\/g, ' '\)/g) ?? []).length === 1 &&
					/\bnameFalten\(eingabe\)/.test(rumpf('namePruefen')) &&
					/\bnameFalten\(eingabe\)/.test(rumpf('kurznamePruefen'))
				);
			})(),
		],
	] as const;
	const anzeigeRandTeile = [
		['ein leerer Kurzname zählt wie keiner', anzeigename('Pia Roth', '') === 'Pia'],
		['ein Kurzname aus Leerraum zählt wie keiner', anzeigename('Pia Roth', '   ') === 'Pia'],
		['ein Name aus einem Wort bleibt ganz', anzeigename('Pia', null) === 'Pia'],
		[
			'ein leerer Name ohne Kurzname heisst unbekannt, nicht leer',
			anzeigename('', null) === 'unbekannt' && anzeigename('   ', null) === 'unbekannt',
		],
	] as const;
	pruefen(
		'anzeigename an den Rändern: leerer Kurzname, ein Wort, leerer Name',
		fehlendeTeile(anzeigeRandTeile).length === 0,
		`fehlt: ${fehlendeTeile(anzeigeRandTeile).join(', ')}`
	);
	pruefen(
		'kurznamePruefen faltet, macht leer zu null und hält die Grenze',
		fehlendeTeile(kurznameTeile).length === 0,
		`fehlt: ${fehlendeTeile(kurznameTeile).join(', ')}`
	);
	const gleichTeile = [
		[
			'Matrix „Doppelt": zwei aktive Nici ohne Kurzname ergeben eine Warnung mit beiden Namen',
			JSON.stringify(
				gleicheAnzeigenamen([
					{ name: 'Nici Meier', kurzname: null, isActive: true },
					{ name: 'Nici Müller', kurzname: null, isActive: true },
				])
			) === JSON.stringify([{ anzeigename: 'Nici', namen: ['Nici Meier', 'Nici Müller'] }]),
		],
		[
			'ein beendeter Zugang zählt nicht',
			gleicheAnzeigenamen([
				{ name: 'Nici Meier', kurzname: null, isActive: true },
				{ name: 'Nici Müller', kurzname: null, isActive: false },
			]).length === 0,
		],
		[
			'ein Kurzname löst die Gleichheit auf',
			gleicheAnzeigenamen([
				{ name: 'Nici Meier', kurzname: null, isActive: true },
				{ name: 'Nici Müller', kurzname: 'Nici Mü', isActive: true },
			]).length === 0,
		],
		[
			// `Mü` einmal als ein Zeichen, einmal als u plus Trema.
			'NFC-normalisiert verglichen',
			gleicheAnzeigenamen([
				{ name: 'Nici Müller', kurzname: 'Nici M\u00fc', isActive: true },
				{ name: 'Nici Mühle', kurzname: 'Nici Mu\u0308', isActive: true },
			]).length === 1,
		],
		[
			'ohne Gross und Klein verglichen',
			gleicheAnzeigenamen([
				{ name: 'Nici Meier', kurzname: null, isActive: true },
				{ name: 'Anna Müller', kurzname: 'nici', isActive: true },
			]).length === 1,
		],
	] as const;
	pruefen(
		'gleicheAnzeigenamen findet genau die aktiven Personen, die gleich heissen',
		fehlendeTeile(gleichTeile).length === 0,
		`fehlt: ${fehlendeTeile(gleichTeile).join(', ')}`
	);
	const notizGrenze = 'n'.repeat(NOTIZ_HOECHSTLAENGE);
	const notizTeile = [
		['leer wird null', JSON.stringify(notizPruefen('')) === JSON.stringify({ notiz: null })],
		[
			'Leerraum allein wird null',
			JSON.stringify(notizPruefen('   ')) === JSON.stringify({ notiz: null }),
		],
		[
			'gefaltet',
			JSON.stringify(notizPruefen('  frühe Sorte,\n sehr gross ')) ===
				JSON.stringify({ notiz: 'frühe Sorte, sehr gross' }),
		],
		[
			'die Grenze selbst trägt',
			JSON.stringify(notizPruefen(notizGrenze)) === JSON.stringify({ notiz: notizGrenze }),
		],
		[
			'ein Zeichen darüber fällt mit dem Satz aus dem Modul',
			JSON.stringify(notizPruefen(`${notizGrenze}n`)) === JSON.stringify({ fehler: NOTIZ_ZU_LANG }),
		],
	] as const;
	pruefen(
		'notizPruefen ist freiwillig, gefaltet und begrenzt',
		fehlendeTeile(notizTeile).length === 0,
		`fehlt: ${fehlendeTeile(notizTeile).join(', ')}`
	);

	/*
	 * /verwaltung: der Kurzname beim Aufnehmen und Umbenennen, und die Warnung.
	 * Eine eigene Adminperson, damit der Block von keiner Saat weiter oben
	 * abhängt.
	 */
	const kurzVerwaltung = await verwaltungLaden();
	const kurzAdmin = mitgliedAnlegen({
		name: 'Kora Kurz',
		inviteTokenHash: tokenHashen(tokenErzeugen()),
		isAdmin: true,
	});
	const kurzAdminLocals = ohneTokenHash(kurzAdmin);
	const aufnehmenMitKurz = async (name: string, kurzname: string): Promise<Routenausgang> =>
		routenausgang(() =>
			kurzVerwaltung.actions.aufnehmen(
				alsMitglied('/verwaltung', kurzAdminLocals, { name, kurzname }).alsRequestEvent()
			)
		);
	const mitgliedNachName = (name: string) =>
		datenbank().select().from(members).where(eq(members.name, name)).get();

	const niciAufgenommen = await aufnehmenMitKurz('Nici Müller', '  Nici   Mü ');
	const nici = mitgliedNachName('Nici Müller');
	pruefen(
		'aufnehmen speichert den Kurznamen gefaltet',
		niciAufgenommen.art === 'wert' && nici?.kurzname === 'Nici Mü',
		JSON.stringify(nici ?? null)
	);
	const zuLangAufgenommen = await aufnehmenMitKurz('Lena Lang', `${kurzGrenze}k`);
	const zuLangDaten = datenVon(zuLangAufgenommen);
	pruefen(
		'ein zu langer Kurzname weist die Aufnahme ab, am Kurznamenfeld, und beide Eingaben reisen zurück',
		zuLangAufgenommen.art === 'fehlschlag' &&
			zuLangDaten.meldung === KURZNAME_ZU_LANG &&
			zuLangDaten.feld === 'kurzname' &&
			zuLangDaten.eingabe === 'Lena Lang' &&
			zuLangDaten.zweiteEingabe === `${kurzGrenze}k` &&
			mitgliedNachName('Lena Lang') === undefined,
		JSON.stringify(zuLangDaten)
	);

	const gleicheNamenLaden = async (): Promise<{ anzeigename: string; namen: string[] }[]> =>
		(wertVon(
			await routenausgang(() =>
				kurzVerwaltung.load(alsMitglied('/verwaltung', kurzAdminLocals).alsRequestEvent())
			)
		).gleicheNamen ?? []) as { anzeigename: string; namen: string[] }[];
	const ersteGleiche = await aufnehmenMitKurz('Nico Weber', '');
	const zweiteGleiche = await aufnehmenMitKurz('Nico Brunner', '');
	const nicoBrunner = mitgliedNachName('Nico Brunner');
	const warnungNico = (await gleicheNamenLaden()).find((gruppe) =>
		gruppe.namen.includes('Nico Brunner')
	);
	pruefen(
		'zwei aktive Personen mit gleichem Anzeigenamen: aufgenommen wird trotzdem, und die load warnt mit beiden Namen',
		ersteGleiche.art === 'wert' &&
			zweiteGleiche.art === 'wert' &&
			warnungNico !== undefined &&
			warnungNico.namen.includes('Nico Weber'),
		JSON.stringify(warnungNico ?? null)
	);

	const umbenennenMitKurz = async (felder: Record<string, string>): Promise<Routenausgang> =>
		routenausgang(() =>
			kurzVerwaltung.actions.umbenennen(
				alsMitglied('/verwaltung', kurzAdminLocals, felder).alsRequestEvent()
			)
		);
	const nicoId = String(nicoBrunner?.id ?? 0);
	const kurzVeraltet = await umbenennenMitKurz({
		mitgliedId: nicoId,
		bekannterName: 'Nico Brunner',
		bekannterKurzname: 'Nico X',
		neuerName: 'Nico Brunner',
		neuerKurzname: 'Nico B.',
	});
	pruefen(
		'ein veralteter bekannter Kurzname schreibt nicht — derselbe Satz wie ein veralteter Name',
		kurzVeraltet.art === 'fehlschlag' &&
			datenVon(kurzVeraltet).meldung === MITGLIED_NICHT_ANSPRECHBAR &&
			mitgliedNachName('Nico Brunner')?.kurzname === null,
		JSON.stringify(datenVon(kurzVeraltet))
	);
	const kurzGesetzt = await umbenennenMitKurz({
		mitgliedId: nicoId,
		bekannterName: 'Nico Brunner',
		bekannterKurzname: '',
		neuerName: 'Nico Brunner',
		neuerKurzname: 'Nico B.',
	});
	pruefen(
		'umbenennen setzt den Kurznamen, und die Warnung für diese Person ist fort',
		kurzGesetzt.art === 'wert' &&
			mitgliedNachName('Nico Brunner')?.kurzname === 'Nico B.' &&
			!(await gleicheNamenLaden()).some((gruppe) => gruppe.namen.includes('Nico Brunner')),
		JSON.stringify(datenVon(kurzGesetzt))
	);
	const kurzZuLang = await umbenennenMitKurz({
		mitgliedId: nicoId,
		bekannterName: 'Nico Brunner',
		bekannterKurzname: 'Nico B.',
		neuerName: 'Nico Brunner',
		neuerKurzname: `${kurzGrenze}k`,
	});
	const kurzZuLangDaten = datenVon(kurzZuLang);
	pruefen(
		'ein zu langer Kurzname beim Umbenennen fällt am Feld dieser Zeile, mit beiden Eingaben',
		kurzZuLang.art === 'fehlschlag' &&
			kurzZuLangDaten.meldung === KURZNAME_ZU_LANG &&
			kurzZuLangDaten.feld === 'neuerKurzname' &&
			kurzZuLangDaten.zeile === nicoBrunner?.id &&
			kurzZuLangDaten.eingabe === 'Nico Brunner' &&
			kurzZuLangDaten.zweiteEingabe === `${kurzGrenze}k` &&
			mitgliedNachName('Nico Brunner')?.kurzname === 'Nico B.',
		JSON.stringify(kurzZuLangDaten)
	);
	const kurzGeleert = await umbenennenMitKurz({
		mitgliedId: nicoId,
		bekannterName: 'Nico Brunner',
		bekannterKurzname: 'Nico B.',
		neuerName: 'Nico Brunner',
		neuerKurzname: '  ',
	});
	pruefen(
		'ein leerer Kurzname beim Umbenennen entfernt ihn — dann gilt wieder das erste Wort des Namens',
		kurzGeleert.art === 'wert' && mitgliedNachName('Nico Brunner')?.kurzname === null,
		JSON.stringify(datenVon(kurzGeleert))
	);

	/*
	 * Ein Kurzname aus lauter Leerzeichen, von Hand in die Spalte gesetzt (Review
	 * vom 2026-10-26): die Seite schickt ihn als Abdruck zurück, und das muss
	 * treffen — sonst wäre die Zeile für immer gegen Umbenennen gesperrt.
	 */
	datenbank()
		.update(members)
		.set({ kurzname: '  ' })
		.where(eq(members.id, nicoBrunner?.id ?? 0))
		.run();
	const kurzAusLeerraum = await umbenennenMitKurz({
		mitgliedId: nicoId,
		bekannterName: 'Nico Brunner',
		bekannterKurzname: '  ',
		neuerName: 'Nico Brunner',
		neuerKurzname: 'Nico B.',
	});
	pruefen(
		'ein Kurzname aus lauter Leerzeichen in der Spalte sperrt das Umbenennen nicht',
		kurzAusLeerraum.art === 'wert' && mitgliedNachName('Nico Brunner')?.kurzname === 'Nico B.',
		JSON.stringify(datenVon(kurzAusLeerraum))
	);

	/*
	 * /ernte: die Notiz beim Eintragen und der Name an der Karte — eingetragen
	 * von Nici Mü.
	 */
	if (nici === undefined) throw new Error('Nici Müller fehlt — die Aufnahme oben ist gescheitert');
	const niciLocals = ohneTokenHash(nici);
	const ernteKurz = await ernteLaden();
	const ernteAktion = (aktion: string, felder: Record<string, string>) =>
		routenausgang(() =>
			ernteKurz.actions[aktion](alsMitglied('/ernte', niciLocals, felder).alsRequestEvent())
		);
	const mitNotiz = await ernteAktion('eintragen', {
		kultur: 'Bohnen',
		ort: 'Beet 77',
		status: 'sofort',
		notiz: '  frühe Sorte,  sehr gross ',
	});
	const notizZeileId = Number(wertVon(mitNotiz).zeile);
	const notizZeile = erntezeileLesen(notizZeileId);
	pruefen(
		'eintragen speichert die Notiz gefaltet, und die Karte nennt den Anzeigenamen — Nici Mü, nicht Nici Müller',
		mitNotiz.art === 'wert' &&
			notizZeile?.notiz === 'frühe Sorte, sehr gross' &&
			notizZeile?.name === 'Nici Mü' &&
			erntestandLesen().find((zeile) => zeile.id === notizZeileId)?.name === 'Nici Mü',
		JSON.stringify(notizZeile)
	);
	const ohneNotiz = await ernteAktion('eintragen', {
		kultur: 'Mangold',
		ort: 'Beet 77',
		status: 'stehen',
		notiz: '',
	});
	const ohneNotizZeile = erntezeileLesen(Number(wertVon(ohneNotiz).zeile));
	pruefen(
		'Matrix „Notiz leer": eine leere Notiz wird null — die Karte zeigt dann keine Notizzeile',
		ohneNotiz.art === 'wert' && ohneNotizZeile !== null && ohneNotizZeile.notiz === null,
		JSON.stringify(ohneNotizZeile)
	);
	const vorZuLang = erntestandLesen().length;
	const notizZuLang = await ernteAktion('eintragen', {
		kultur: 'Erbsen',
		ort: 'Beet 77',
		status: 'sofort',
		notiz: `${notizGrenze}n`,
	});
	pruefen(
		'eine zu lange Notiz weist das Eintragen ab, an ihrem Feld, und legt nichts an',
		notizZuLang.art === 'fehlschlag' &&
			datenVon(notizZuLang).meldung === NOTIZ_ZU_LANG &&
			datenVon(notizZuLang).feld === 'notiz' &&
			erntestandLesen().length === vorZuLang,
		JSON.stringify(datenVon(notizZuLang))
	);

	/*
	 * **Die Notiz wird nur beim Eintragen gesetzt** (spec-ernte-notiz-nur-
	 * beim-erfassen.md, 2026-10-26): /ernte trägt genau die drei actions
	 * Eintragen, Umstufen und Abernten, und keine ändert eine Notiz. Dass ein
	 * gebauter POST auf `?/notizAendern` am laufenden Server ins Leere geht und
	 * die Zeile stehen lässt, misst smoke:sicht; hier steht die Menge der
	 * actions selbst.
	 *
	 * Vorgeführt am 2026-10-26: die alte action `notizAendern` samt
	 * `ernteNotizSetzen` wieder eingesetzt — die Zeile wurde rot.
	 */
	pruefenGleich(
		'/ernte trägt genau die actions eintragen, umstufen und abernten — keine ändert eine Notiz',
		Object.keys(ernteKurz.actions).sort().join(', '),
		'abernten, eintragen, umstufen'
	);

	/*
	 * **Matrix „Datum": `datumOhneJahr` liefert Tag und Monat, ohne Jahr**
	 * (spec-ernte-notiz-nur-beim-erfassen.md) — auch um 00:30 in der Zone des
	 * Gartens, wo eine Rechnung in UTC den Vortag ergäbe —, und `datumKurz`
	 * daneben behält sein Jahr. **Strukturell geprüft**, nicht gegen `26. Okt.`:
	 * das Monatskürzel kommt aus der ICU-Fassung der Laufzeit (unter Node 25.8
	 * `Okt.`, und für September `Sept.` statt eines älteren `Sep`), und die
	 * Probe soll an der Gestalt hängen, nicht an einer Kürzelliste. Dass die
	 * Karte auf /ernte diese Funktion zeigt, misst smoke:sicht am gerenderten
	 * Dokument; eine Quelltextprobe hier hinge an Umbruch und Kommentaren. Dass
	 * die anderen Seiten das Jahr behalten, prüft keine Wache (deferred-work.md).
	 *
	 * Vorgeführt am 2026-10-26: der Formatierer mit `timeZone: 'UTC'` statt der
	 * Zone des Gartens — rot an `um 00:30`; mit `year: 'numeric'` — rot an allen
	 * drei Teilen zu `datumOhneJahr`. Ohne `timeZone` bliebe die Zeile auf einer
	 * Maschine in Europe/Zurich grün; die Probe misst das Ergebnis, nicht ob
	 * die Zone ausgeschrieben ist.
	 */
	const amTag = Date.UTC(2026, 9, 26, 10, 0) / 1000;
	// Seit dem 25.10.2026 gilt in Zürich wieder MEZ (UTC+1): 23:30 UTC am 25.
	// ist 00:30 am 26.
	const kurzNachMitternacht = Date.UTC(2026, 9, 25, 23, 30) / 1000;
	const tagUndMonat = /^26\. \p{L}+\.?$/u;
	const datumTeile = [
		['26.10.2026 hat die Gestalt `Tag. Monat`', tagUndMonat.test(datumOhneJahr(amTag))],
		['um 00:30 in Zürich schon der 26.', tagUndMonat.test(datumOhneJahr(kurzNachMitternacht))],
		['ohne Jahr', !/\d{4}/.test(datumOhneJahr(amTag))],
		['datumKurz behält das Jahr', datumKurz(amTag).includes('2026')],
	] as const;
	pruefen(
		'Matrix „Datum": datumOhneJahr gibt Tag und Monat ohne Jahr, in der Zone des Gartens',
		fehlendeTeile(datumTeile).length === 0,
		`fehlt: ${fehlendeTeile(datumTeile).join(', ')} (${datumOhneJahr(amTag)} / ${datumOhneJahr(kurzNachMitternacht)})`
	);

	/*
	 * **Eingaben reisen nur aus einer Abweisung des Eintragen-Formulars zurück
	 * in dessen Felder** (Review zu spec-ernte-notiz-nur-beim-erfassen.md).
	 * Zwei Hälften: `kulturWert` und `ortWert` lesen `eintragenAbgewiesen`, und
	 * `EINTRAGEN_FELDER` in der Komponente ist genau die Menge der Marken, die
	 * `+page.server.ts` beim Abweisen vergibt — eine neue Marke an einer Zeile
	 * fiele sonst unbemerkt in die Felder des Formulars oder aus ihnen heraus.
	 * Gelesen über Leerraum-gefalteten Quelltext ohne Kommentare; die Grenze:
	 * eine Marke, die nicht als Literal an `abweisen(` steht, sähe die Probe
	 * nicht.
	 *
	 * Vorgeführt am 2026-10-26: `&& eintragenAbgewiesen` aus `kulturWert`
	 * gestrichen — rot am ersten Teil; `'notiz'` aus `EINTRAGEN_FELDER`
	 * gestrichen — rot am zweiten.
	 */
	const ernteOhneKommentare = (quelle: string) =>
		quelle
			.replace(/<!--[\s\S]*?-->/g, '')
			.replace(/\/\*[\s\S]*?\*\//g, '')
			.replace(/^\s*\/\/.*$/gm, '')
			.replace(/\s+/g, ' ');
	const ernteKomponente = ernteOhneKommentare(
		readFileSync(join(wurzel, 'src', 'routes', 'ernte', '+page.svelte'), 'utf8')
	);
	const ernteServer = ernteOhneKommentare(
		readFileSync(join(wurzel, 'src', 'routes', 'ernte', '+page.server.ts'), 'utf8')
	);
	const felderListe =
		/const EINTRAGEN_FELDER = \[([^\]]*)\] as const/.exec(ernteKomponente)?.[1] ?? '';
	const felderKomponente = [...felderListe.matchAll(/'(\w+)'/g)].map((m) => m[1]).sort();
	const felderServer = [
		...new Set([...ernteServer.matchAll(/abweisen\([^,()]+, '(\w+)'/g)].map((m) => m[1])),
	].sort();
	const ernteRueckwegTeile = [
		[
			'kulturWert und ortWert lesen eintragenAbgewiesen',
			/const kulturWert = \$derived\( form !== null && form\.art === 'fehler' && eintragenAbgewiesen \?/.test(
				ernteKomponente
			) &&
				/const ortWert = \$derived\( form !== null && form\.art === 'fehler' && eintragenAbgewiesen \?/.test(
					ernteKomponente
				),
		],
		[
			`EINTRAGEN_FELDER (${felderKomponente.join(', ')}) ist die Menge der Marken des Servers (${felderServer.join(', ')})`,
			felderKomponente.length > 0 && felderKomponente.join(',') === felderServer.join(','),
		],
	] as const;
	pruefen(
		'/ernte: abgewiesene Eingaben reisen nur aus dem Eintragen-Formular in dessen Felder zurück',
		fehlendeTeile(ernteRueckwegTeile).length === 0,
		`fehlt: ${fehlendeTeile(ernteRueckwegTeile).join(', ')}`
	);
	ernteAbernten(notizZeileId);
	if (ohneNotizZeile !== null) ernteAbernten(ohneNotizZeile.id);

	/*
	 * Der Anzeigename auf jeder übrigen Seite, die eine Person nennt — und die
	 * eine Auswahl, die beim vollen Namen bleibt.
	 */
	const kurzWoche = { jahr: 2099, woche: 10 };
	const besetzt = dienstwocheBesetzen(kurzWoche, nici.id);
	const kurzPlan = dienstwochenLesen([kurzWoche])[0];
	dienstwocheAustragen(kurzWoche, nici.id);
	const kurzSelbstEingetragen = dienstwocheEintragen(kurzWoche, nici.id);
	dienstwocheAustragen(kurzWoche, nici.id);
	protokollVermerken({
		sitzungAm: Math.floor(Date.now() / 1000),
		datei: `kurzname-probe-${nici.id}.pdf`,
		memberId: nici.id,
	});
	const kurzProtokoll = protokolleLesen().find(
		(protokoll) => protokoll.name === 'Nici Mü' || protokoll.name === 'Nici Müller'
	);
	const kurzTermin = einzelaufgabeAusschreiben(
		'Kurzname am Termin prüfen',
		Math.floor(Date.now() / 1000) + 5 * TAG_SEKUNDEN
	);
	const kurzUebernommen = einzelaufgabeUebernehmen(kurzTermin.id, nici);
	const kurzBehandlung = behandlungEintragen(
		{ mittel: 'Brennnesseljauche', kultur: null, ort: null, angewendetAm: 0, intervallTage: null },
		nici
	);
	const kurzMehr = wertVon(
		await routenausgang(async () =>
			(await mehrLaden()).load(alsMitglied('/mehr', niciLocals).alsRequestEvent())
		)
	);
	const anzeigeTeile = [
		[
			'im Tränkeplan, beim Besetzen, beim Selbst-Eintragen und in der Liste',
			besetzt?.name === 'Nici Mü' &&
				kurzPlan?.name === 'Nici Mü' &&
				kurzSelbstEingetragen?.name === 'Nici Mü',
		],
		['an einem abgelegten Protokoll', kurzProtokoll?.name === 'Nici Mü'],
		[
			/*
			 * Die Suche auf /archiv liest den vollen Namen mit (Entscheid unter
			 * Manuels Übertragung, Review vom 2026-10-26). Am Quelltext geprüft:
			 * die Suche läuft im Browser, und die Daten dafür prüft der
			 * Archivblock weiter oben (`uebernehmerVoll`).
			 */
			'und die Archivsuche findet weiter über den vollen Namen',
			/const durchsuchbar = [\s\S]*?zeile\.uebernehmerVoll \?\? ''[\s\S]*?\.join\(' '\)/.test(
				quelltext('src', 'routes', 'archiv', '+page.svelte')
			),
		],
		[
			'an einem übernommenen Termin',
			kurzUebernommen?.uebernehmer === 'Nici Mü' &&
				einzelaufgabenLesen().find((zeile) => zeile.id === kurzTermin.id)?.uebernehmer ===
					'Nici Mü',
		],
		[
			'im Wellness-Tagebuch',
			kurzBehandlung.name === 'Nici Mü' && behandlungLesen(kurzBehandlung.id)?.name === 'Nici Mü',
		],
		['auf /mehr', kurzMehr.name === 'Nici Mü'],
		[
			'und die Auswahl, mit der die Verwaltung eine Woche besetzt, bleibt beim vollen Namen',
			aktiveMitgliederAuflisten().some((mitglied) => mitglied.name === 'Nici Müller'),
		],
	] as const;
	pruefen(
		'Nici Mü steht überall, wo die Oberfläche eine Person nennt',
		fehlendeTeile(anzeigeTeile).length === 0,
		`fehlt: ${fehlendeTeile(anzeigeTeile).join(', ')}`
	);
	behandlungWegnehmen(kurzBehandlung.id);
} catch (fehler) {
	unerwarteterWurf('smoke', fehler);
} finally {
	aufraeumen();
}

// Eine Behauptung, die in einem if stillschweigend ausfällt, fällt hier auf.
// Der Stand wird **vor** der Schlussbehauptung gelesen: sie zählt sich selbst
// nicht mit, sonst wäre die Zahl immer um eins daneben.
const abgelegt = zaehlerstand().gelaufen;
pruefen(
	`alle ${ERWARTETE_BEHAUPTUNGEN} Behauptungen sind gelaufen`,
	abgelegt === ERWARTETE_BEHAUPTUNGEN,
	`es liefen ${abgelegt}`
);

const stand = zaehlerstand();
if (stand.gescheitert > 0) {
	console.error(
		`\nsmoke: ${stand.gescheitert} von ${stand.gelaufen} Behauptung(en) nicht erfüllt.`
	);
	process.exit(1);
}
console.log(
	`\nsmoke: ${stand.gelaufen} Behauptungen der Zugangs- und Aufgabenschicht ausgeführt belegt.`
);
