const cuotaModel = require('../models/cuotaModel');
const { responder, rechazar, leerMotivo, esMonto, esFechaFutura } = require('./respuesta');
const objCuotaModel = new cuotaModel();

const FORMAS_REPARTO = ['iguales', 'm2', 'fijo'];
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

// Lista de ids de departamento sin repetidos; null si no es válida
function leerDepartamentos(lista) {
    if (!Array.isArray(lista) || lista.length === 0) {
        return null;
    }
    let ids = lista.map(Number);
    if (ids.some((id) => !Number.isInteger(id) || id <= 0) || new Set(ids).size !== ids.length) {
        return null;
    }
    return ids;
}

module.exports = {
    obtenerCuotas: (req, res) => {
        responder(res, objCuotaModel.ObtenerCuotas(req.idCondominio));
    },
    obtenerDetalle: (req, res) => {
        responder(res, objCuotaModel.ObtenerDetalle(req.idCondominio, Number(req.query.id) || 0));
    },
    previsualizar: (req, res) => {
        let forma = req.body.forma_reparto;
        let departamentos = leerDepartamentos(req.body.departamentos);
        if (!FORMAS_REPARTO.includes(forma)) {
            return rechazar(res, 'Elija la forma de reparto');
        }
        if (!esMonto(req.body.monto)) {
            return rechazar(res, 'El monto debe ser mayor a 0, con hasta 2 decimales');
        }
        if (!departamentos) {
            return rechazar(res, 'Elija al menos un departamento');
        }
        responder(res, objCuotaModel.Previsualizar(req.idCondominio, { forma_reparto: forma, monto: req.body.monto, departamentos }));
    },
    emitirCuota: (req, res) => {
        let b = req.body;
        let motivo = String(b.motivo || '').trim();
        let cargos = Array.isArray(b.cargos) ? b.cargos : [];
        if (motivo === '' || motivo.length > 150) {
            return rechazar(res, 'Escriba el motivo de la cuota (hasta 150 caracteres)');
        }
        if (!FORMAS_REPARTO.includes(b.forma_reparto)) {
            return rechazar(res, 'Elija la forma de reparto');
        }
        if (!FECHA.test(b.fecha_emision || '') || !FECHA.test(b.fecha_limite || '')) {
            return rechazar(res, 'Indique la fecha de emisión y la fecha límite');
        }
        if (esFechaFutura(b.fecha_emision)) {
            return rechazar(res, 'La fecha de emisión no puede ser posterior a hoy');
        }
        if (b.fecha_limite < b.fecha_emision) {
            return rechazar(res, 'La fecha límite no puede ser anterior a la fecha de emisión');
        }
        if (!esMonto(b.monto_total)) {
            return rechazar(res, 'El total de la cuota debe ser mayor a 0, con hasta 2 decimales');
        }
        if (!leerDepartamentos(cargos.map((c) => c.id_departamento))) {
            return rechazar(res, 'Elija al menos un departamento (sin repetir)');
        }
        if (cargos.some((c) => !esMonto(c.monto))) {
            return rechazar(res, 'Cada departamento debe tener un monto mayor a 0, con hasta 2 decimales');
        }
        let data = {
            motivo, descripcion: String(b.descripcion || '').trim().slice(0, 500) || null, forma_reparto: b.forma_reparto,
            monto_total: b.monto_total, fecha_emision: b.fecha_emision, fecha_limite: b.fecha_limite, id_usuario: req.usuario.id_usuario,
            cargos: cargos.map((c) => ({ id_departamento: Number(c.id_departamento), monto: c.monto }))
        };
        responder(res, objCuotaModel.Emitir(req.idCondominio, data));
    },
    anularCuota: (req, res) => {
        let motivo = leerMotivo(req.body);
        if (motivo === '') {
            return rechazar(res, 'Indique el motivo de la anulación');
        }
        responder(res, objCuotaModel.Anular(req.idCondominio, {
            id_cuota_extraordinaria: req.body.id_cuota_extraordinaria, motivo: motivo.slice(0, 200), id_usuario: req.usuario.id_usuario
        }));
    },
    cerrarCuota: (req, res) => {
        responder(res, objCuotaModel.Cerrar(req.idCondominio, {
            id_cuota_extraordinaria: req.body.id_cuota_extraordinaria, id_usuario: req.usuario.id_usuario
        }));
    }
};
