const db = require('../config/db');

// Acceso a datos: todos los modelos ejecutan sus consultas a través de esta clase
class dao {
    constructor() { }
    async consultar(sql, params = []) {
        let data = await db.any(sql, params);
        return data;
    }
    // Devuelve un solo registro o null si no existe
    async obtenerUno(sql, params = []) {
        let data = await db.oneOrNone(sql, params);
        return data;
    }
    async insertar(sql, params = []) {
        let data = await db.one(sql, params);
        return data;
    }
    async ejecutar(sql, params = []) {
        let data = await db.none(sql, params);
        return data;
    }
    // ACID1 (Atomicidad): ejecuta varias consultas como una sola transacción con db.tx de pg-promise.
    // pg-promise envía BEGIN, ejecuta la función con su conexión (t) y al final envía COMMIT si terminó bien
    // o ROLLBACK si lanzó un error: se guardan todas las consultas o ninguna.
    async transaccion(operaciones) {
        let data = await db.tx(operaciones);
        return data;
    }
}

module.exports = dao;
