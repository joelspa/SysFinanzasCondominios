import Pestanas from '../components/Pestanas';
import { navegar } from '../ruta';

// Cuentas por cobrar reúne tres pantallas en pestañas (una sola opción en el menú):
// los cargos de cada mes, las cuotas extraordinarias y los planes de pago.
const PESTANAS = [
    { clave: '/cargo', texto: 'Cargos' },
    { clave: '/cuota', texto: 'Cuotas extraordinarias' },
    { clave: '/plan-pago', texto: 'Planes de pago' }
];

//   activa: la ruta de la pantalla en la que se está ('/cargo', '/cuota' o '/plan-pago')
export default function PestanasCobro({ activa }) {
    return <Pestanas pestanas={PESTANAS} activa={activa} onCambiar={(ruta) => ruta !== activa && navegar(ruta)} />;
}
