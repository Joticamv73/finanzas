# Finanzas personales — guía de instalación

El sistema tiene dos partes:

- **`apps-script/Code.gs`**: el backend. Vive en tu Google Sheet y guarda todo ahí.
- **`web/`**: la app del celular. Se publica gratis en GitHub Pages y funciona sin conexión.

## 1. La hoja y el Apps Script (≈ 10 min)

1. Abre **sheets.new** y ponle de nombre *Finanzas*.
2. Ve a **Extensiones → Apps Script**. Borra lo que haya, pega todo el contenido de `Code.gs` y guarda (Ctrl/Cmd + S).
3. Abre **Configuración del proyecto** (el engranaje) y verifica que la zona horaria sea **(GMT-05:00) Bogotá**.
4. Arriba, en el selector de funciones, elige **`instalar`** y pulsa **Ejecutar**.
   - Google te pedirá permisos. Entra a **Revisar permisos**, elige tu cuenta y luego **Configuración avanzada → Ir a … (no seguro)** → **Permitir**. Sale el aviso de "no seguro" porque es un script tuyo que Google no ha verificado.
   - Este paso crea las pestañas, carga las categorías y los medios de pago, crea el calendario *Finanzas* y programa los avisos diarios.
5. Ve a **Implementar → Nueva implementación**, elige el tipo **Aplicación web** y configura:
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier persona**
   - Pulsa **Implementar** y copia la URL que termina en **`/exec`**.
6. Los **PIN** de cada perfil (J, Oscar, Ceci, Mi) están en la pestaña **Perfiles**. Cada persona entra a la app con el suyo y el celular lo recuerda.

> Si algún día cambias el código: **Implementar → Gestionar implementaciones → ✏️ → Versión: Nueva versión → Implementar**. Así la URL sigue siendo la misma.

## 2. Llena tus datos en la hoja

| Pestaña | Qué llenar |
|---|---|
| **Ingresos** | El monto neto de cada pago. Salario 1 se paga los días 15 y 30, Salario 2 el 27. |
| **Fijos** | El monto y el día de pago de cada uno. *Variable* significa que la app te pedirá el valor al pagar. |
| **Medios** | La tasa mensual de cada tarjeta (opcional). Puedes cambiar el corte y el día de pago. *Pago en el mes siguiente* = SI para Cencosud. |
| **Cuotas** | Las compras a cuotas que ya tienes: tarjeta, valor total, número de cuotas y el mes de la 1ª cuota (AAAA-MM). |
| **Metas** | Para el apartamento: valor inicial del crédito, saldo actual y cuánto quieres aportar al mes. |
| **Categorias** | Agrega, quita o desactiva categorías y subcategorías. En *Presupuesto manual* puedes fijar un tope para una categoría. |

## 3. La app en GitHub Pages

1. Crea un repositorio **público** llamado `finanzas` en github.com.
2. **Add file → Upload files** y arrastra *todo el contenido* de la carpeta `web/` (no la carpeta, sus archivos).
3. **Settings → Pages → Branch: main / (root) → Save**. En un minuto la app queda en `https://TU-USUARIO.github.io/finanzas/`.

El repositorio solo tiene la pantalla de la app. Tus datos quedan en tu hoja y el token protege el acceso.

## 4. En el celular

1. Abre la URL de GitHub Pages.
   - **Android (Chrome):** menú ⋮ → **Agregar a la pantalla principal**.
   - **iPhone (Safari):** botón compartir → **Agregar a inicio**.
2. Abre la app desde el ícono y escribe tu **PIN**.
3. Para los avisos: en la app de **Google Calendar**, deja visible y con notificaciones el calendario **Finanzas**. Los avisos llegan los días que configures en Config (3 por defecto), a la hora definida en `HORA_AVISO`, y otra vez el día del pago.

## Cómo funciona

- **Gasto con tarjeta a cuotas:** cada mes solo cuenta la cuota (valor ÷ cuotas). Esto aplica en el mes del extracto donde cae cada cuota.
- **Pagar una tarjeta** (pestaña Pagos → *Registrar pago*) no cuenta como gasto, porque las compras ya se contaron cuando las hiciste.
- **Meta:** los aportes y abonos a capital no cuentan como gasto. El abono al crédito baja el *Saldo actual* de la meta.
- **Presupuesto:** ingreso esperado − fijos − cuotas del mes − aportes a metas = lo que queda para gasto variable. Cada categoría recibe su promedio de los últimos 3 meses. Lo que sobra se muestra como sugerencia para abonar al apartamento.
- **Sin conexión:** lo que registres queda en cola en el celular y se envía solo cuando vuelve la señal.
- **Dólares:** se convierten con la tasa de Google Finance del día del registro.

## Versión 2: perfiles, presupuesto y compras

- **Perfiles:** J, Oscar, Ceci y Mi tienen sus propios gastos, ingresos, cuentas, tarjetas, fijos, metas, categorías y presupuesto. Todo se configura desde la app, en **Ajustes** (el engranaje).
- **Permisos:** J decide quién ve a quién en Ajustes → *Perfiles y permisos*. Los demás perfiles solo ven, no editan, y no se enteran de los perfiles que no tienen habilitados.
- **Presupuesto:** en *Mes*, toca **Presupuesto** para ponerle un monto a cada categoría. Cada mes nuevo arranca con una copia del anterior.
- **Compras:** son listas compartidas y J define quién está en cada una. Al comprar puedes poner el precio producto por producto o el valor total, y se crea un gasto de *Mercado* en el perfil de quien compró.
- **Inglés:** usa el botón ES/EN, arriba o en Ajustes.
- **Avisos en Calendar:** solo para J.

## Versión 3

- **Monedas:** cada perfil elige en Ajustes las dos monedas que aparecen en Registrar (COP, USD, THB o EUR). Todo se convierte a pesos con la tasa del día de Google Finance.
- **Avisos del carrito:** en Ajustes → *Avisos del carrito*, activa el interruptor, instala la app gratuita **ntfy** y suscríbete al tema que aparece. Te llega una notificación cuando alguien de tus listas agrega algo.
- **Gasto diario:** en *Mes* hay una gráfica de barras y una lista con lo que se gastó cada día.
- La pestaña *Metas* está oculta por ahora.
