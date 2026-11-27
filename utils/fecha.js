// "Hoy" siempre es el día en Bolivia, aunque el servidor esté en otra zona horaria (por ejemplo, en UTC
// después de las 20:00 de Bolivia ya sería mañana).
const ZONA_HORARIA = 'America/La_Paz';

// Fecha de hoy en Bolivia: 'YYYY-MM-DD'
function hoy() {
    return new Date().toLocaleDateString('en-CA', { timeZone: ZONA_HORARIA });
}

module.exports = { ZONA_HORARIA, hoy };
