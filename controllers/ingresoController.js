const ingresoModel = require('../models/ingresoModel');
const { MAX_MESES_ADELANTO, METODOS_PAGO } = require('../config/config');
const { responder, rechazar, leerCampos, leerMotivo, esMonto, esFecha, esFechaFutura } = require('./respuesta');
const objIngresoModel = new ingresoModel();

const CAMPOS = ['id_departamento', 'id_tipo_ingreso', 'concepto', 'monto', 'fecha', 'metodo_pago', 'aplica_deuda',
    'pagador', 'pagador_documento', 'referencia'];

module.exports = {
    obtenerIngresos: (req, res) => {
        responder(res, objIngresoModel.ObtenerIngresos(req.idCondominio));
    },
    obtenerComprobante: (req, res) => {
        responder(res, objIngresoModel.ObtenerComprobante(req.idCondominio, req.query.id_ingreso));
    },
    guardarIngreso: (req, res) => {
        let data = { id_ingreso: req.body.id_ingreso, ...leerCampos(req.body, CAMPOS) };
        // Al editar solo se guardan los datos que no mueven dinero (el modelo ignora el resto)
        if (data.id_ingreso != 0) {
            return responder(res, objIngresoModel.ActualizarIngreso(req.idCondominio, data));
        }
        // Sin departamento es un ingreso del condominio: no hay deuda a la que aplicarlo
        if (!data.id_departamento && data.aplica_deuda) {
            return rechazar(res, 'Un ingreso sin departamento no puede aplicarse a una deuda');
        }
        if (!esMonto(data.monto)) {
            return rechazar(res, 'El monto debe ser mayor que 0 y con a lo sumo 2 decimales');
        }
        if (!METODOS_PAGO.includes(data.metodo_pago)) {
            return rechazar(res, 'Elija el método de pago');
        }
        if (data.fecha && !esFecha(data.fecha)) {
            return rechazar(res, 'La fecha del pago debe tener el formato AAAA-MM-DD');
        }
        if (data.fecha && esFechaFutura(data.fecha)) {
            return rechazar(res, 'La fecha del pago no puede ser posterior a hoy');
        }
        let meses = Number(req.body.meses_adelantados || 0);
        if (!Number.isInteger(meses) || meses < 0 || meses > MAX_MESES_ADELANTO) {
            return rechazar(res, 'Los meses adelantados deben estar entre 0 y ' + MAX_MESES_ADELANTO);
        }
        if (meses > 0 && !data.aplica_deuda) {
            return rechazar(res, 'Para adelantar meses el pago debe aplicarse a la deuda del departamento');
        }
        // Qué hacer si sobra dinero: saldo a favor (por defecto) o aporte voluntario a una cuota en curso.
        // Un pago que no se aplica a la deuda no tiene excedente: lo elegido antes en el formulario no cuenta.
        let destino = req.body.destino_excedente === 'aporte_voluntario' && data.aplica_deuda ? 'aporte_voluntario' : 'saldo_favor';
        let idCuotaAporte = Number(req.body.id_cuota_aporte) || null;
        if (destino === 'aporte_voluntario' && !idCuotaAporte) {
            return rechazar(res, 'Para donar el excedente como aporte voluntario, elija la cuota extraordinaria');
        }
        let nuevo = {
            ...data, meses_adelantados: meses, id_usuario: req.usuario.id_usuario,
            destino_excedente: destino, id_cuota_aporte: idCuotaAporte
        };
        responder(res, objIngresoModel.GuardarIngreso(req.idCondominio, nuevo).then((ingreso) => ingreso.id_ingreso));
    },
    anularIngreso: (req, res) => {
        let motivo = leerMotivo(req.body);
        if (motivo === '') {
            return rechazar(res, 'Indique el motivo de la anulación');
        }
        let data = { id_ingreso: req.body.id_ingreso, motivo, id_usuario: req.usuario.id_usuario };
        responder(res, objIngresoModel.AnularIngreso(req.idCondominio, data));
    }
};
