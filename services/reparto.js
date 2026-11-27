// Reparto de un monto entre departamentos (cuota extraordinaria y, más adelante, la redistribución de un
// préstamo). Se trabaja en centavos para que la suma sea EXACTAMENTE el total: cada parte se redondea hacia
// abajo y la diferencia del redondeo se suma a la última parte.
// La misma regla está en views/logica/cuotas.js para mostrar la estimación mientras se arma la cuota.

const centavos = (valor) => Math.round(Number(valor) * 100);

// Reparte el total (en Bs) en partes proporcionales a los pesos. Devuelve los montos en Bs.
//   pesos: un número por parte (1 para partes iguales, los m² para el reparto por superficie)
function repartir(total, pesos) {
    let totalCentavos = centavos(total);
    let enteros = pesos.map((peso) => Math.round(Number(peso) * 100));   // los m² tienen 2 decimales
    let sumaPesos = enteros.reduce((a, b) => a + b, 0);
    let partes = enteros.map((peso) => Math.floor(totalCentavos * peso / sumaPesos));
    let asignado = partes.slice(0, -1).reduce((a, b) => a + b, 0);
    partes[partes.length - 1] = totalCentavos - asignado;
    return partes.map((parte) => parte / 100);
}

// Pesos según la forma de reparto de la cuota
//   departamentos: [{ metros_cuadrados }]
function pesosDe(formaReparto, departamentos) {
    return departamentos.map((d) => formaReparto === 'm2' ? Number(d.metros_cuadrados) : 1);
}

module.exports = { centavos, repartir, pesosDe };
