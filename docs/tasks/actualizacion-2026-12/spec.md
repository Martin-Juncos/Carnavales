# Validar y sincronizar la versión actual

## Objetivo
Actualizar main y la copia local con los cambios ya integrados en developer, sin nuevas funciones ni despliegue.

## Aprobación
Plan elegido: validar y sincronizar. Autorización del mantenedor: «Please implement the plan.»

## Alcance
- Base remota developer: 251c742; main anterior: d87be57.
- Reconciliar docs/general-project-guides (c9c5028) con los contratos actuales, sin restaurar configuración obsoleta.
- Instalar lockfiles, auditar dependencias y ejecutar API con PostgreSQL descartable, cliente y build.
- Comprobar instalación limpia y transición 0034→0035 con datos de ejemplo; emisión, descarga y SHA-256 cubiertos por pruebas de actas.
- PR hacia developer y promoción a main; sincronizar ambas ramas y actualizar copia local.
- Eliminar solo ramas comprobadas como integradas y sin nuevas aportaciones.

## Límites
No aplicar migraciones a bases existentes, no desplegar, no alterar secretos ni contratos. Preservar el package-lock.json raíz sin seguimiento. Un defecto funcional debe reproducirse y probarse; una regla pendiente no se resuelve por inferencia.

## Verificación
El estado y la evidencia se registran en [el ticket](issues/01-validar-y-sincronizar.md).
