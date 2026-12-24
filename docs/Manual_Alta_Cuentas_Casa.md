# Manual — Alta de cuentas casa

Guía operativa para dar de alta los emails de práctica en casa.

Las cuentas casa sirven para que un niño practique en casa las actividades de la **Pizarra digital** que el colegio le abra. La cuenta va ligada a un **email de adulto**. En la base de datos no se guardan datos del menor ni progreso.

## Resumen

- El alta la hace el **owner** o un **profesor** del colegio.
- Las familias **no** se registran solas.
- La app **no** envía invitaciones ni correo de confirmación de Supabase.
- El botón **Crear cuenta** sí da de alta el usuario en Supabase, pero el navegador no escribe las tablas a mano: llama a una función del servidor, y esa función crea el usuario y la membresía.
- Crear la cuenta no basta para practicar: después hay que **asignar ejercicios**.

## Quién puede hacerlo

Solo una sesión de **owner** o **profesor** de ese colegio.

Una cuenta casa no puede entrar a esta pantalla. Si no hay sesión de staff, la app muestra: _Solo el profesorado del colegio puede gestionar estas cuentas._

## Dónde está la pantalla

1. Entra con la cuenta del colegio (**Entrar al Colegio**).
2. Abre **Configuración**.
3. Pulsa la tarjeta **Cuentas casa**.

La pantalla tiene tres bloques:

1. **Alta manual** — crear el email.
2. **Asignar ejercicios** — autorizar qué puede practicar.
3. **Cuentas del colegio** — listado, activar, desactivar o eliminar.

## Datos que hay que pedir al colegio

Para cada niño hace falta:

| Dato            | Uso                                                                                  |
| --------------- | ------------------------------------------------------------------------------------ |
| Email de adulto | Será el usuario de acceso. Puede ser el del padre/madre o uno creado solo para esto. |
| Contraseña      | La proporciona el propio usuario del email al colegio.                               |
| Iniciales       | Exactamente 2 letras. Sirven de referencia interna en el chip, por ejemplo `SG`.     |
| Curso           | `1º Primaria` o `2º Primaria`.                                                       |

Reglas del email:

- Un email = una sola cuenta en toda la app.
- No puede repetirse entre cuentas casa, ni entre cursos, ni con un owner o un profesor.

Reglas de la contraseña:

- Entre 8 y 24 caracteres.
- Al menos una mayúscula, una minúscula, un número y un símbolo.
- Si es demasiado común o ha aparecido en filtraciones, el alta se rechaza y hay que elegir otra.

## Procedimiento de alta

1. En **Cuentas casa**, ve al bloque **Alta manual**.
2. Escribe el **Email**.
3. Escribe la **Contraseña**.
4. Escribe las **Iniciales chip** (2 letras).
5. Elige el **Curso**.
6. Pulsa **Crear cuenta**.

Si el alta sale bien, la pantalla muestra un aviso parecido a:

> Cuenta creada: `email` · chip `SG` (1º Primaria). Envía tú el correo de “clave activada”.

La cuenta aparece en **Cuentas del colegio** con estado **Activa**.

## Qué hace realmente el botón Crear cuenta

Sí: al pulsar **Crear cuenta**, ese usuario queda dado de alta en Supabase y puede iniciar sesión. No hace falta confirmar el email ni entrar al panel de Supabase.

El navegador **no** inserta el usuario directamente en las tablas. El flujo es este:

```text
Pantalla Cuentas casa
  → botón Crear cuenta
    → función manage-family (servidor)
      → crea el usuario en Supabase Auth
      → el trigger de Auth crea la fila en profiles
      → registra la membresía family en el colegio
```

Paso a paso:

1. La pantalla valida email, contraseña, iniciales y curso.
2. Llama a la función Edge `manage-family` con la acción `create`.
3. El servidor comprueba que quien pide el alta es staff de ese colegio.
4. Crea el usuario en **Supabase Auth** con:
   - el email indicado
   - la contraseña indicada
   - el email **ya confirmado**
   - rol interno `family`
5. Al crearse el usuario Auth, un trigger inserta su fila en `public.profiles`.
6. La función llama a `staff_register_family_member`, que inserta en `public.school_memberships`:
   - colegio
   - usuario
   - rol `family`
   - cuenta activa
   - curso
   - iniciales
   - color de chip único en ese colegio

Si el paso de la membresía falla, el servidor borra el usuario Auth recién creado para no dejar una cuenta a medias.

La contraseña queda en Auth, no en las tablas públicas del colegio. En el listado de la app se ve el email, el chip, el curso y el estado, no la contraseña.

## Qué no ocurre al crear la cuenta

- No se envía correo de Supabase.
- No se genera enlace de invitación.
- No se asignan ejercicios automáticamente.
- La familia todavía no ha recibido los datos de acceso, salvo que el colegio se los envíe por su cuenta.

## Después del alta: avisar al hogar

La app no avisa a la familia. Hay que enviar un correo propio.

Asunto sugerido: `EduColor — acceso casa activado`

Cuerpo mínimo:

1. URL de la PWA.
2. Email de la cuenta.
3. Contraseña (la misma que se escribió en el alta).
4. Curso (1º o 2º).
5. Nota: solo sirve para practicar la Pizarra. Si alguien entra en otro dispositivo con la misma cuenta, la sesión anterior se cierra.
6. Entrar por **Entrar al Colegio**.

No uses las plantillas de correo de Auth de Supabase para este aviso.

## Asignar ejercicios

Sin ejercicios asignados, la familia puede entrar, pero en la Pizarra no verá actividades.

1. En **Asignar ejercicios**, elige el mismo curso del alta.
2. En **1. Tema y ejercicios**, abre un tema y marca los ejercicios. Puedes usar **Seleccionar todos** dentro del tema.
3. En **2. Emails**, marca uno, varios o **Seleccionar todos**. Solo aparecen cuentas **activas** de ese curso.
4. Pulsa **Asignar selección**.

Para quitar permisos, marca los mismos ejercicios y emails y pulsa **Revocar selección**.

También puedes abrir una cuenta del listado para ver sus asignaciones y revocarlas desde el detalle.

## Cómo entra la familia

1. Abre la app.
2. Pulsa **Entrar al Colegio**.
3. Escribe el email y la contraseña del alta.

En casa:

- Ve el Home recortado: puede practicar la Pizarra.
- No ve Configuración, Generador de fichas ni Profesorado.
- El catálogo queda limitado al curso del alta y a los ejercicios autorizados.
- Solo puede haber **una sesión** a la vez. Si entra en otro dispositivo, la app avisa y la sesión anterior se cierra.

## Gestión posterior

En **Cuentas del colegio**:

| Acción         | Efecto                                                                                    |
| -------------- | ----------------------------------------------------------------------------------------- |
| **Desactivar** | El login de esa cuenta deja de funcionar. Las asignaciones se conservan.                  |
| **Activar**    | La cuenta vuelve a poder entrar, con las asignaciones que tenía.                          |
| **Eliminar**   | Se quita del colegio y se borra el usuario Auth. El email queda libre para un alta nueva. |

Desactivar o eliminar pide confirmación.

## Si el alta falla

| Mensaje                                                                                  | Qué significa                                               |
| ---------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `Email no válido.`                                                                       | El email no tiene un formato aceptado.                      |
| `La contraseña debe tener 8–24 caracteres, mayúscula, minúscula, número y un símbolo.`   | La contraseña no cumple las reglas.                         |
| `Iniciales: exactamente 2 letras (A–Z).`                                                 | Faltan iniciales o no son exactamente 2 letras.             |
| `Ese email ya está en uso.`                                                              | Ese email ya existe en Auth o ya tiene membresía en la app. |
| `Esa contraseña es demasiado común o ha aparecido en filtraciones. Elige otra distinta.` | Auth rechazó la contraseña.                                 |
| `Solo el profesorado del colegio puede gestionar cuentas casa.`                          | La sesión no es owner ni profesor de ese colegio.           |
| `No se pudo crear la cuenta. Revisa los datos.`                                          | Falló el alta. Revisa los datos y vuelve a intentarlo.      |

## Comprobación rápida

1. La cuenta aparece en el listado como **Activa**.
2. Tiene al menos un ejercicio asignado.
3. El correo al hogar incluye URL, email, contraseña y curso.
4. En casa, **Entrar al Colegio** abre el Home de práctica.
5. En la Pizarra solo se ven los ejercicios asignados de ese curso.

## Referencia técnica

| Pieza               | Dónde                                       |
| ------------------- | ------------------------------------------- |
| Pantalla            | `src/features/familias/FamiliasScreen.tsx`  |
| Cliente             | `src/platform/supabase/familyAccounts.ts`   |
| Servidor del alta   | `supabase/functions/manage-family/index.ts` |
| Membresía           | `staff_register_family_member`              |
| Alcance de producto | `docs/ops/PLAN_ACCESO_FAMILIA.md` (D-041)   |
