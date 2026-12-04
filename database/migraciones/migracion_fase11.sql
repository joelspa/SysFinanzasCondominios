-- database/migracion_fase11.sql
-- Fase 11: correcciones de la revisión de código (grupo 4). El correo de un usuario no distingue mayúsculas:
-- Ana@x.com y ana@x.com son el mismo correo y no pueden ser de dos usuarios.
-- Se ejecuta UNA sola vez sobre una base que ya tiene la fase 10. Dos formas (las dos son atómicas:
-- si algo falla no queda ningún cambio a medias):
--   npm run migrar -- database/migraciones/migracion_fase11.sql
--   DBeaver: abrir este archivo y ejecutarlo como script (Alt+X)
-- (las instalaciones nuevas no la necesitan: schema.sql ya incluye estos cambios)
--
-- Antes de ejecutarla, revise que no haya correos repetidos sin contar mayúsculas (debe dar 0 filas;
-- si da alguna, el índice no se puede crear y la migración no aplica nada):
--   SELECT LOWER(correo), COUNT(*) FROM final.usuario GROUP BY LOWER(correo) HAVING COUNT(*) > 1;

BEGIN;

SET search_path TO final;

-- Los correos se guardan en minúsculas (la aplicación ya lo hace al guardar un usuario)
UPDATE usuario SET correo = LOWER(correo) WHERE correo <> LOWER(correo);

-- No puede haber dos usuarios con el mismo correo aunque cambien las mayúsculas.
-- (El UNIQUE de la columna correo se deja como está: no se cambia ninguna columna existente)
CREATE UNIQUE INDEX usuario_correo_minusculas ON usuario (LOWER(correo));

COMMIT;
