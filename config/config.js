// Valores generales del sistema
module.exports = {
    CONCEPTO_EXPENSAS: 'Expensas',
    MAX_MESES_ADELANTO: 24,      // meses que se pueden pagar por adelantado en un solo pago
    // Métodos de pago de ingresos y gastos (igual que views/opciones.js y los CHECK de la base).
    // El efectivo está en la caja; los demás, en el banco (services/caja.js)
    METODOS_PAGO: ['efectivo', 'transferencia', 'QR', 'tarjeta']
};
