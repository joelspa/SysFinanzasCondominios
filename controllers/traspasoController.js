const traspasoModel = require('../models/traspasoModel');
const { responder, rechazar, leerCampos, leerPersonaNueva, esFecha, esFechaFutura } = require('./respuesta');
const objTraspasoModel = new traspasoModel();

const CAMPOS = ['id_departamento', 'id_propietario_nuevo', 'fecha', 'observacion'];

module.exports = {
    obtenerTraspasos: (req, res) => {
        responder(res, objTraspasoModel.ObtenerTraspasos(req.idCondominio, req.usuario.rol === 'admin'));
    },
    // El nuevo propietario es una persona registrada (id_propietario_nuevo) o una nueva (persona_nueva)
    realizarTraspaso: (req, res) => {
        let data = {
            ...leerCampos(req.body, CAMPOS), confirmar_deuda: req.body.confirmar_deuda === true,
            persona_nueva: leerPersonaNueva(req.body), id_usuario: req.usuario.id_usuario, todas: req.usuario.rol === 'admin'
        };
        if (!data.id_departamento || !(data.id_propietario_nuevo || data.persona_nueva) || !data.fecha) {
            return rechazar(res, 'Complete todos los campos obligatorios');
        }
        if (!esFecha(data.fecha)) {
            return rechazar(res, 'La fecha del traspaso debe tener el formato AAAA-MM-DD');
        }
        if (esFechaFutura(data.fecha)) {
            return rechazar(res, 'La fecha del traspaso no puede ser posterior a hoy');
        }
        responder(res, objTraspasoModel.RealizarTraspaso(req.idCondominio, data).then((nuevo) => nuevo.id_traspaso));
    }
};
