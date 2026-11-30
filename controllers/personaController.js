const personaModel = require('../models/personaModel');
const { responder, leerCampos } = require('./respuesta');
const objPersonaModel = new personaModel();

const CAMPOS = ['nombre', 'documento', 'telefono', 'correo'];

// El administrador ve y cambia a todas las personas; el tesorero, solo las de su condominio
const todas = (req) => req.usuario.rol === 'admin';

module.exports = {
    obtenerPersonas: (req, res) => {
        responder(res, objPersonaModel.ObtenerPersonas(req.idCondominio, todas(req)));
    },
    guardarPersona: (req, res) => {
        let data = { id_persona: req.body.id_persona, ...leerCampos(req.body, CAMPOS) };
        if (data.id_persona == 0) {
            responder(res, objPersonaModel.GuardarPersona(data).then((nuevo) => nuevo.id_persona));
        } else {
            responder(res, objPersonaModel.ActualizarPersona(req.idCondominio, todas(req), data));
        }
    },
    eliminarPersona: (req, res) => {
        responder(res, objPersonaModel.EliminarPersona(req.idCondominio, todas(req), { id_persona: req.body.id_persona }));
    }
};
