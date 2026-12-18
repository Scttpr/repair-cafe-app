/**
 * Logger minimal de l'application (côté serveur).
 * Émet des lignes JSON sur stdout/stderr, exploitables par journald,
 * `docker logs` ou un collecteur de logs. Les erreurs sont sérialisées
 * avec leur stack.
 *
 * Les scripts CLI (seed, import-data) continuent d'utiliser console
 * directement : leur sortie est faite pour être lue par un humain.
 */

function serialize(context: unknown): unknown {
	if (context instanceof Error) {
		return { name: context.name, message: context.message, stack: context.stack };
	}
	return context;
}

function emit(level: 'info' | 'warn' | 'error', message: string, context?: unknown): void {
	const line = JSON.stringify({
		level,
		message,
		at: new Date().toISOString(),
		...(context !== undefined ? { context: serialize(context) } : {})
	});
	if (level === 'error') console.error(line);
	else if (level === 'warn') console.warn(line);
	else console.log(line);
}

export const logger = {
	info: (message: string, context?: unknown) => emit('info', message, context),
	warn: (message: string, context?: unknown) => emit('warn', message, context),
	error: (message: string, context?: unknown) => emit('error', message, context)
};
