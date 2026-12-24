import { format } from 'node:util';

/*
  Protokoll für die Einstellungen: fängt alle Ausgaben von console.log/info/warn/error ab und
  hält die letzten 2.000 Einträge im Arbeitsspeicher. Die Ausgabe ins Docker-Log bleibt unverändert.
  Nach einem Neustart ist der Speicher leer; das vollständige Log zeigt „docker compose logs traintracking“.
  Dieses Modul muss als Erstes geladen werden (erste Zeile in hooks.server.ts), damit auch Startmeldungen ankommen.
*/

export type LogLevel = 'info' | 'warn' | 'error';
export type LogEntry = { id: number; t: number; level: LogLevel; source: string; msg: string };

const MAX = 2000;
const buf: LogEntry[] = [];
let seq = 0;
export const startedAt = Date.now();

function push(level: LogLevel, args: unknown[]) {
	let msg = format(...args).slice(0, 8000);
	// „[quelle] Text“ → Quelle getrennt anzeigen
	const m = /^\[([a-zäöüß-]+)\]\s*/i.exec(msg);
	const source = m ? m[1].toLowerCase() : 'app';
	if (m) msg = msg.slice(m[0].length);
	buf.push({ id: ++seq, t: Date.now(), level, source, msg });
	if (buf.length > MAX) buf.splice(0, buf.length - MAX);
}

const g = globalThis as { __ttLogInstalled?: boolean };
if (!g.__ttLogInstalled) {
	g.__ttLogInstalled = true;
	for (const [name, level] of [['log', 'info'], ['info', 'info'], ['warn', 'warn'], ['error', 'error']] as const) {
		const orig = console[name].bind(console);
		console[name] = (...args: unknown[]) => {
			try {
				push(level, args);
			} catch {
				/* Protokoll darf nie die App stören */
			}
			orig(...args);
		};
	}
}

/** Neueste zuerst */
export function getLogs(): LogEntry[] {
	return buf.slice().reverse();
}
