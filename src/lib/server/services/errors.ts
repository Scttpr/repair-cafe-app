/**
 * Erreur métier levée à l'intérieur d'une transaction pour provoquer
 * un rollback. Sans cette exception, un `return { ok: false }` dans le
 * callback de transaction laisserait la transaction committer les
 * écritures déjà effectuées.
 *
 * Usage :
 *   try {
 *     return await withTransaction(db, async (tx) => {
 *       // ... écritures ...
 *       if (conditionInvalide) throw new BusinessRuleError('message');
 *     });
 *   } catch (e) {
 *     if (e instanceof BusinessRuleError) return { ok: false, error: e.message };
 *     throw e;
 *   }
 */
export class BusinessRuleError extends Error {
	readonly status: number;

	constructor(message: string, status = 400) {
		super(message);
		this.name = 'BusinessRuleError';
		this.status = status;
	}
}

/**
 * Détecte une violation de contrainte d'unicité PostgreSQL (code 23505),
 * que l'erreur du driver soit levée telle quelle ou enveloppée par Drizzle.
 */
export function isUniqueViolation(err: unknown): boolean {
	let current: unknown = err;
	for (let depth = 0; current && typeof current === 'object' && depth < 3; depth++) {
		if ('code' in current && (current as { code?: unknown }).code === '23505') return true;
		current = (current as { cause?: unknown }).cause;
	}
	return false;
}
