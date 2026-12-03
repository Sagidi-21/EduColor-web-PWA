# Plan — Acceso familia / casa (práctica en casa)

Documento dueño del alcance y el orden de construcción. Decisiones formales: **D-041**.

**Estado:** aprobado (producto). **F1–F4 implementadas.** F3 verificada (sesión única OK).

## Objetivo

Que cada niño pueda **practicar en casa** las actividades de la Pizarra digital que el colegio le abra, con una cuenta ligada a un **email de adulto** (padre/madre o un correo gratuito creado para esto), **sin** datos de menores en BD, **sin** progreso en nube y **sin** herramientas de docente.

## Reglas cerradas (sin pendientes)

| Tema                  | Acuerdo                                                                                                                                                                                                                                                   |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cuenta                | **1 email por niño** (email padre/madre, o uno gratis solo para esto)                                                                                                                                                                                     |
| Unicidad de email     | El email **no puede repetirse**: ni entre cuentas familia, ni entre cursos, ni con otro usuario del sistema (owner/profesor/familia). Un email = una sola cuenta en toda la app                                                                           |
| Quién da de alta      | Owner y profesor **indican email + contraseña**; **EduColor las introduce en BD/Auth**                                                                                                                                                                    |
| Correos Auth Supabase | **No** se usan invites ni mails de alta de Supabase para familia                                                                                                                                                                                          |
| Aviso al hogar        | **Salvador** envía por su cuenta un correo: “ya tenéis la clave activada” (+ datos de acceso)                                                                                                                                                             |
| Rol                   | Nuevo rol **familia** (`family`). **Nunca** reutilizar `teacher` / `owner`                                                                                                                                                                                |
| Visuales              | **Exactamente las mismas** que la app actual (Home, catálogo, ejercicios, transiciones). Sin skin ni layout nuevos                                                                                                                                        |
| Home familia          | Misma pantalla de inicio; **solo se ocultan** Configuración, Generador de fichas, Profesorado y cualquier otra entrada de staff/admin. Queda la entrada a **Pizarra digital** (y lo imprescindible de sesión: p. ej. cerrar sesión / avatar si ya existe) |
| Curso al alta         | Cada email familia se da de alta **ya ligado a un curso** (1.º o 2.º). Ese curso es el **primer filtro** del catálogo                                                                                                                                     |
| Catálogo en casa      | Misma pizarra/catálogo visual; solo se ven ejercicios **autorizados** para ese email por owner/profesor (dentro de su curso)                                                                                                                              |
| Asignación            | Feature principal. Flujo staff: (1) **seleccionar ejercicios** a mostrar (concretos, por lección) → (2) **seleccionar emails** a los que asignarlos, con opción **Seleccionar todos**                                                                     |
| Quién autoriza        | Owner y profesor                                                                                                                                                                                                                                          |
| Uso                   | **Solo practicar**; no se guarda progreso / notas / resultados en nube                                                                                                                                                                                    |
| Sesiones              | Familia: **una sola sesión activa desde el día 1**, con aviso al entrar si hay otra (“se cerrará… ¿continuar?”). Owner y profesor: **varias sesiones**                                                                                                    |
| Plan Supabase         | **Free**; sesión única a medida (sin interruptor Pro)                                                                                                                                                                                                     |
| Seguridad             | Home recortado + rol/RLS/login que impiden config/fichas aunque se fuerce la ruta                                                                                                                                                                         |

## Fuera de alcance (explícito)

- Invite por enlace / plantillas Auth de Supabase para familia
- Autoregistro de familias
- Progreso, ranking, tareas entregables, chat con familias
- Identidad o ficha del menor en BD
- Sesión única para owner/profesor
- Pagar Supabase Pro por “single session”

## Alta operativa (día a día)

1. El colegio comunica **email + contraseña + curso** (1.º o 2.º) para ese niño.
2. Se crea en Auth + membresía `family` del colegio **ya asociada a ese curso** (sin invite). Si el email ya existe en cualquier curso o rol → **rechazar alta**.

3. Salvador envía el correo externo de “clave activada”.
4. Owner/profesor abren la asignación: eligen **ejercicios** (de las lecciones de ese curso) → eligen **emails** (uno, varios o **todos**) → quedan autorizados.
5. En casa: Entrar al Colegio → Home familia → Pizarra filtrada a curso + ejercicios autorizados → practicar.

## Modelo de filtros (casa)

```text
Email familia
  └─ Curso fijado al alta          → 1.er filtro (solo lecciones/actividades de ese curso)
       └─ Ejercicios asignados     → 2.º filtro (solo los que owner/profesor hayan autorizado)
```

Sin asignación de ejercicios → en casa no hay actividades que lanzar (aunque el curso esté fijado).

## UI de asignación (staff)

1. Selección de **ejercicios a mostrar** (granular, por lección).
2. Selección de **emails destino** de ese colegio/curso, con **Seleccionar todos**.
3. Confirmar → esos emails quedan autorizados para esos ejercicios.

## Orden de construcción

Orden acordado (menor roce al implementar y probar):

### Fase F1 — Alta + rol + curso ✅ completa

- Rol `family` en membresías / Auth
- Crear email+clave+colegio+rol familia+**curso** (sin invites ni mails Auth)
- Email **único global** (rechazar si ya existe en cualquier curso o rol)
- `school-login` reconoce familia
- UI staff: Configuración → **Cuentas casa** (owner y teacher)
- En Home familia: sin engranaje de config ni Generador (mínimo de seguridad; filtro catálogo y sesión única → F3)
- Checklist del correo externo que envía Salvador

#### Checklist correo ops (Salvador) — tras crear cuenta en la app

Asunto sugerido: `EduColor — acceso casa activado`  
Cuerpo mínimo:

1. URL de la PWA (prod Netlify).
2. Email de la cuenta.
3. Contraseña acordada (la misma que se metió en el alta).
4. Curso (1º o 2º).
5. Nota: “solo para practicar la Pizarra; si alguien entra en otro dispositivo con la misma cuenta, la sesión anterior se cerrará”.
6. No usar plantillas Auth de Supabase.

### Fase F2 — Asignar ejercicios (feature principal) ✅ completa

- Modelo de autorizaciones (ejercicio ↔ emails) — `family_activity_authorizations`
- UI staff: seleccionar ejercicios (por lección) → seleccionar emails (uno/varios/**todos**)
- Persistencia de lo asignado (+ revocar selección)
- Lista de emails alimentada por las cuentas creadas en F1

### Fase F3 — Home familia + sesión única ✅ verificada

- Mismas pantallas; en Home **ocultar** config / generador / profesorado
- Catálogo en casa = curso del alta ∩ ejercicios autorizados (desplegable bloque solo con temas con ≥1 ejercicio)
- Sin autorización = ejercicio no visible / no lanzable
- Sesión única solo para `family` + aviso al entrar
- Expulsión amable en el otro dispositivo (popup a pantalla completa)
- Prueba: 2 navegadores con la misma cuenta — **OK**

### Fase F4 — Pulido ✅ implementada

- Baja / desactivar / reactivar cuenta familia (staff; ban Auth + `is_active`; eliminar libera email)
- Mensajes claros de sesión única (aviso al entrar + popup de expulsión)
- E2E mínimos del camino casa (checklist manual abajo + tests cliente `familyAccounts.test.ts`)

#### Checklist camino casa (manual / prod)

1. Staff: crear cuenta casa (email+clave+curso) → aparece en listado **Activa**.
2. Staff: asignar ≥1 ejercicio → en casa el catálogo solo muestra esos (y solo bloques con alguno).
3. Casa: Home sin Configuración / Generador / Profesorado; curso fijado.
4. Casa: login en 2 navegadores → segundo ve «Solo una sesión a la vez» → Continuar aquí → el primero recibe popup «Sesión cerrada».
5. Staff: **Desactivar** → login casa falla (credenciales inválidas); asignaciones se conservan.
6. Staff: **Activar** → login casa vuelve a funcionar.
7. Staff: **Eliminar** → desaparece del listado; el email se puede volver a dar de alta.

## Relación con decisiones previas

- Amplía lo aplazado en **D-003** / acotado en **D-028**: entra práctica en casa con cuentas adultas, **sin** datos de menores ni progreso remoto.
- Formalizado en **D-041**.
