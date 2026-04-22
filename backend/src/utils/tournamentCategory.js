function parseTournamentCategories(categoryString) {
    const raw = String(categoryString || '').trim();
    if (!raw) return [];

    // En móvil hoy se crea como array y el backend lo persiste como "A - B - C".
    // Usamos ese separador para obtener opciones de un desplegable.
    return raw
        .split(' - ')
        .map((s) => String(s || '').trim())
        .filter(Boolean);
}

function resolveTournamentCategory(tournament, requestedCategory) {
    const allowed = parseTournamentCategories(tournament?.category);
    const defaultCategory = allowed[0] || '';

    const normalizedRequested = requestedCategory === undefined || requestedCategory === null
        ? ''
        : String(requestedCategory || '').trim();

    if (allowed.length > 1 && !normalizedRequested) {
        return { ok: false, message: 'La categoría es requerida', value: null, allowed, defaultCategory, includeLegacyNull: false };
    }

    const value = normalizedRequested || defaultCategory;

    if (!value) {
        return { ok: false, message: 'La categoría es requerida', value: null, allowed, defaultCategory, includeLegacyNull: true };
    }

    if (allowed.length > 0 && !allowed.includes(value)) {
        return { ok: false, message: 'Categoría inválida para este torneo', value, allowed, defaultCategory, includeLegacyNull: false };
    }

    // Compatibilidad: registros viejos (category NULL) los tratamos como la primera categoría.
    const includeLegacyNull = value === defaultCategory;

    return { ok: true, value, allowed, defaultCategory, includeLegacyNull };
}

module.exports = {
    parseTournamentCategories,
    resolveTournamentCategory,
};
