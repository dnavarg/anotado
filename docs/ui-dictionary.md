# Diccionario de Arquitectura y Etiquetas UI — Anotado

Este documento mapea la estructura de archivos, el flujo entre módulos y las etiquetas exactas (`#id` y `[data-*]`) de cada pantalla, botón, sección y modal de la aplicación. Sirve como referencia directa para solicitar cambios precisos sin ambigüedades.

---

## 1. Diagrama de Arquitectura

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#E8EAF6', 'primaryTextColor': '#1A237E', 'primaryBorderColor': '#6366F1', 'lineColor': '#7C8DA4', 'edgeLabelBackground': '#F1F5F9', 'tertiaryColor': '#F1F5F9', 'tertiaryTextColor': '#0F172A', 'clusterBkg': '#F8FAFC', 'clusterBorder': '#94A3B8', 'titleColor': '#0F172A', 'fontSize': '14px'}}}%%
flowchart TD
    classDef entrypoint   fill:#ECEFF1,stroke:#455A64,stroke-width:1.5px,color:#263238,font-weight:bold
    classDef orchestrator fill:#E3F2FD,stroke:#1565C0,stroke-width:2px,color:#0D47A1,font-weight:bold
    classDef core         fill:#EDE7F6,stroke:#5E35B1,stroke-width:1px,color:#311B92
    classDef module       fill:#E8EAF6,stroke:#3949AB,stroke-width:1.5px,color:#1A237E

    HTML["index.html (Cascarón fijo)"]:::entrypoint -->|"carga módulo"| APP["js/app.js (Router y Orquestador)"]:::orchestrator

    subgraph Core["Capa Core (Servicios compartidos)"]
        DB["db.js (IndexedDB: AnotadoDB)"]:::core
        I18N["i18n.js (ES / EN)"]:::core
        CURR["currency.js (CLP, USD, EUR, ARS, MXN)"]:::core
        THEME["theme.js (Sistema / Claro / Oscuro)"]:::core
        UI["ui.js (Modales, Confirmaciones, Toasts)"]:::core
        ICONS["icons.js (Catálogo de 12 SVGs)"]:::core
        QR["qr.js (Generador QR SVG offline)"]:::core
    end

    subgraph Modules["Capa Módulos (Pantallas)"]
        HOME["home.js - Menú Principal"]:::module
        MKT["market.js - Mis Listas y Góndola"]:::module
        REP["reports.js - Reportes de Compras"]:::module
        REM["reminders.js - Recordatorios y .ics"]:::module
        NOTE["notes.js - Notas y Checklists"]:::module
    end

    APP -->|"renderHome()"| HOME
    APP -->|"renderMarket()"| MKT
    APP -->|"renderReports()"| REP
    APP -->|"renderReminders()"| REM
    APP -->|"renderNotes()"| NOTE

    HOME -->|"usa servicios"| Core
    MKT -->|"usa servicios"| Core
    REP -->|"usa servicios"| Core
    REM -->|"usa servicios"| Core
    NOTE -->|"usa servicios"| Core

    NOTE -.->|"Botón Crear Alarma"| REM
    REM -.->|"Abrir Lista vinculada"| MKT

    linkStyle default stroke:#7C8DA4,stroke-width:2px
    linkStyle 11,12 stroke:#6366F1,stroke-width:2px,stroke-dasharray:4 2
```

---

## 2. Marco Global (`index.html` + `js/app.js`)

| Etiqueta / ID | Tipo | Ubicación y función |
| :--- | :--- | :--- |
| `#sidebar` | Sección | Barra lateral izquierda (solo Tablet/PC $\ge 768\text{px}$). |
| `[data-side-nav]` | Botones | Navegación lateral: `home`, `market`, `reports`, `reminders`, `notes`. |
| `#side-settings-btn` | Botón | Abre el modal de Configuración desde `#sidebar`. |
| `#topbar` | Sección | Barra superior fija en todas las pantallas. |
| `#top-back-btn` | Botón | `◀ Menú` (solo móvil, visible fuera de Home; vuelve a `home`). |
| `#topbar-list-select` | Selector | Desplegable centrado en `#topbar` (solo visible dentro de una lista activa) para cambiar de lista. |
| `#top-theme-btn` | Botón | Alterna rápido entre tema Claro (`☀️`) y Oscuro (`🌙`). |
| `#top-settings-btn` | Botón | `⚙️` Abre el modal de Configuración (`.mobile-only`, visible únicamente en smartphones `< 768px`). |
| `#content` | Sección | Área central donde se dibuja la pantalla activa. |
| `#sticky-bar` | Sección | Barra inferior fija (solo visible dentro de una lista activa; muestra totales y `<progress class="budget-progress">`). |
| `#modal-root` | `<dialog>` | Diálogo modal nativo (`closedby="any"`, `aria-labelledby="modal-title"`, `#modal-close-btn` cierra). |
| `#toast-root` | Popover | Contenedor Top-Layer (`popover="manual"`, `role="region"`) con avisos (`.toast`), botón cerrar (`.toast-close`) y acción (`.toast-action`). |

---

## 3. Pantalla 1: Menú Principal (`js/modules/home.js`)

| Etiqueta / ID | Tipo | Función |
| :--- | :--- | :--- |
| `[data-nav="market"]` | Tarjeta botón | **"Ir de compras"** ➔ abre el Administrador de Listas (`renderListsManager`). |
| `[data-nav="reminders"]` | Tarjeta botón | **"Mis Recordatorios"** ➔ abre Recordatorios. |
| `[data-nav="notes"]` | Tarjeta botón | **"Notas y Apuntes"** ➔ abre Notas. |

---

## 4. Pantalla 2A: Administrador de Listas (`js/modules/market.js` — `renderListsManager`)

| Etiqueta / ID | Tipo | Función |
| :--- | :--- | :--- |
| `#btn-mgr-new-list` | Botón | **"+ Nueva Lista"** (abre `#list-form` y al guardar entra directo a esa lista). |
| `#btn-mgr-transfer` | Botón | **"⇄ Importar / Exportar"** (abre el modal unificado `openTransferListsModal` para exportar 1 o varias listas por enlace/QR/archivo e importar 1 o varias listas). |
| `#btn-mgr-reports` | Botón | **"📊 Reportes"** (abre `renderReports`). |
| `[data-open-market-list]` | Botón | **"Abrir Lista ➔"** en cada tarjeta (entra al Modo Compras de esa lista). En listas archivadas muestra fecha de compra y monto gastado. |
| `[data-edit-market-list]` | Botón | **"✏️ Editar"** en cada tarjeta (abre `#list-form` con sus datos). |
| `[data-del-market-list]` | Botón | **"🗑️ Eliminar"** en cada tarjeta (pide confirmación y borra la lista y sus productos). |

### Modal Unificado de Importar / Exportar Listas (`openTransferListsModal`)
* **Pestaña Exportar (`#tab-transfer-export`):** Selector múltiple (`#transfer-select-all`, `[data-export-check]`), vista previa automática con código QR SVG offline (`qr.js`), `#btn-export-share-link` (enlace comprimido `deflate-raw` `#import/z_<token>`) y `#btn-export-download-file` (descarga `.anotado.json` simple o multi-lista).
* **Pestaña Importar (`#tab-transfer-import`):** `#import-link-form` (`#import-link-input`, `#btn-import-from-link`) y `#btn-import-from-file` (`#import-list-file`) con soporte para 1 o varias listas sin borrar las existentes.
* **Ruta directa (`js/app.js`):** Abrir `#import/<token>` en otro dispositivo dispara `handleImportToken()` con confirmación antes de agregar la(s) lista(s) en IndexedDB.

---

## 5. Pantalla 2B: Lista Activa / Modo Compras (`js/modules/market.js` — `renderMarket`)

### Barra de acciones (`.toolbar`)
| Etiqueta / ID | Tipo | Función |
| :--- | :--- | :--- |
| `#btn-back-to-lists` | Botón | **"◀ Mis Listas"** (regresa al Administrador de Listas). |
| `#btn-add-product` | Botón | **"+ Agregar Producto"** (abre `#product-form`). |
| `#btn-archive-list` | Botón | **"✓ Finalizar compra"** (abre `#finish-purchase-form` para registrar fecha y resumen) / **"↩️ Reabrir lista"**. |
| `#btn-clear-cart` | Botón | **"🗑️ Vaciar marcados"** (visible cuando hay ítems en el carro; pide confirmación). |
| `#btn-share-list` | Botón | **"💬 Compartir"** (copia o comparte texto formateado). |

### Filtros (`.chip-row`)
| Etiqueta / ID | Tipo | Función |
| :--- | :--- | :--- |
| `[data-cat="ALL"]` | Chip | Muestra todos los productos de la lista. |
| `[data-cat="<Categoría>"]` | Chips | Filtra los productos por rubro (`Abarrotes`, `Lácteos`, etc.). |

### Fila de producto (`.product-row`)
| Etiqueta / ID | Tipo | Función |
| :--- | :--- | :--- |
| `[data-toggle-cart]` | Botón circular | Círculo `✓` izquierdo (marca/desmarca "En el Carro" y recalcula `#sticky-bar`). |
| `[data-edit-prod]` | Área clicable | Nombre, cantidad y rubro (al tocar o pulsar Enter/Espacio abre `#product-form` para editar). |
| `[data-qty-minus]` | Botón | `-` Resta cantidad según unidad (`un`, `kg`, `g`, `L`). |
| `[data-qty-plus]` | Botón | `+` Suma cantidad según unidad (`un`, `kg`, `g`, `L`). |
| `[data-del-prod]` | Botón | `✕` Elimina el producto con toast **"Deshacer"** (5 seg). |

### Modales de Compras
* **Modal Lista (`#list-form`):** `#list-title`, `#list-currency`, `#list-budget`, `#list-cancel`.
* **Modal Producto (`#product-form`):** `#prod-name`, `#price-suggestion-box` (`#apply-suggested-price`), `#prod-cat`, `#prod-qty`, `#prod-unit`, `#prod-price`, `#prod-live-sub`, `#prod-cancel`.
* **Modal Finalizar Compra (`#finish-purchase-form`):** `#finish-date` (`type="date"`), `#finish-only-checked`, `#finish-preview-box`, `#finish-cancel`.

---

## 5B. Pantalla 2C: Reportes de Compras (`js/modules/reports.js`)

| Etiqueta / ID | Tipo | Función |
| :--- | :--- | :--- |
| `#btn-reports-back` | Botón | **"◀ Mis Listas"** (vuelve al Administrador de Listas). |
| `#btn-annual-summary` | Botón | **"📆 Resumen anual"** (abre modal con comparativo mes a mes, `#btn-annual-copy` y `#btn-annual-csv`). |
| `#btn-reports-share` | Botón | **"💬 Compartir reporte"** (comparte o copia el reporte del período). |
| `#rep-year` / `#rep-month` / `#rep-currency` | Selectores | Filtran por año, mes (`Todo el año` o mes específico) y moneda. |
| `#btn-back-to-annual` | Botón | **"📆 Ver resumen anual"** (visible al estar dentro de un mes). |
| `[data-rep-month]` | Botones | Filas del comparativo mensual; al tocar un mes abre su detalle. |
| `[data-rep-open]` | Botones | Abre la lista cerrada correspondiente en Modo Compras. |

---

## 6. Pantalla 3: Recordatorios (`js/modules/reminders.js`)

| Etiqueta / ID | Tipo | Función |
| :--- | :--- | :--- |
| `#btn-new-reminder` | Botón | **"+ Nuevo Recordatorio"** (abre `#reminder-form`). |
| `[data-open-list]` | Botón | **"Abrir Lista ➔"** (solo visible si tiene lista de compras vinculada). |
| `[data-toggle-done]` | Botón | **"Listo"** / **"Completado"**. |
| `[data-ics-rem]` | Botón | **"📅 Calendario (.ics)"** (descarga evento para alarma nativa con la app cerrada). |
| `[data-edit-rem]` | Botón | **"✏️ Editar"** (abre `#reminder-form`). |
| `[data-del-rem]` | Botón | **"🗑️ Eliminar"** (pide confirmación y limpia enlaces en notas). |

* **Modal Recordatorio (`#reminder-form`):** `#rem-title`, `#rem-datetime`, `#rem-cat` (con `#rem-cat-icon-preview` reactivo), `#smart-link-section` (visible solo en categoría Compras), `#rem-link-list`, `#rem-budget-wrap` (`#rem-budget`), `#rem-cancel`.

---

## 7. Pantalla 4: Notas (`js/modules/notes.js`)

| Etiqueta / ID | Tipo | Función |
| :--- | :--- | :--- |
| `#btn-new-note` | Botón | **"+ Nueva Nota"** (abre `#note-form`). |
| `#notes-search` | Input | Buscador en memoria con *debounce* (filtra por título, texto, etiqueta e ítems de checklist). |
| `#notes-list-container` | Sección | Contenedor de las tarjetas de notas filtradas. |
| `[data-alarm-note]` | Botón | **"🔔 Crear Alarma"** (abre `#reminder-form` prellenado y enlazado). |
| `[data-check-note]` | Checkbox | Casillas interactivas en notas tipo checklist. |
| `[data-edit-note]` | Botón | **"✏️ Editar"** (abre `#note-form`). |
| `[data-del-note]` | Botón | **"🗑️ Eliminar"** (pide confirmación). |

* **Modal Nota (`#note-form`):** `#note-title`, `#note-type` (`text` / `checklist`), `#note-tag`, `#note-content`, `#note-pin`, `#note-cancel`.

---

## 8. Modal de Configuración (`js/app.js`)

| Etiqueta / ID | Tipo | Función |
| :--- | :--- | :--- |
| `#set-theme` | Selector | Tema (`system`, `light`, `dark`). |
| `#set-lang` | Selector | Idioma (`es`, `en`). |
| `#set-curr` | Selector | Moneda principal (`CLP`, `USD`, `EUR`, `ARS`, `MXN`). |
| `#btn-req-notif` | Botón | Solicita permiso de notificaciones al navegador. |
| `#btn-install-app` | Botón | Instala la PWA mediante `navigator.install()` o `beforeinstallprompt` (visible si aplica). |
| `#btn-export-backup` | Botón | Descarga respaldo completo de IndexedDB en JSON (Compras, Notas, Recordatorios, Historial y Preferencias). |
| `#btn-import-backup` | Botón | Dispara `#input-import-file` y abre el selector de 3 opciones (`#btn-backup-merge`, `#btn-backup-replace`, `#btn-backup-keep`). |

---

## 9. Mejoras UX, QR e Importación/Exportación (Implementadas)

1. [x] **Botón Configuración único según dispositivo (`js/app.js`):** `.mobile-only` en `#top-settings-btn` para mostrarlo arriba a la derecha en smartphones (`< 768px`) y solo `#side-settings-btn` en tablet/escritorio (`>= 768px`).
2. [x] **Reparación definitiva del Código QR (`js/core/qr.js` + `.github/workflows/ci.yml`):** corregido el solapamiento de patrones de alineamiento en versiones `>= 7`, evaluadas las 8 máscaras ISO/IEC 18004 (`0..7`) con su BCH correspondiente, ampliada la vista previa (`max-width: 260px`) y verificada la decodificación real con `jsQR` en CI.
3. [x] **Importación de respaldo completo con 3 opciones (`js/app.js` + `js/core/db.js`):** **Mantener lo actual y agregar lo nuevo (`merge`)**, **Mantener solo lo nuevo (`replace`)** y **Mantener lo actual (cancelar)**.
4. [x] **Centralización de Importar / Exportar en "Ir de compras" (`js/modules/market.js`):** botón único **`⇄ Importar / Exportar`** (`#btn-mgr-transfer`) con soporte para 1 o varias listas; Configuración queda exclusiva para el respaldo integral de toda la app.
| `#set-done` | Botón | Cierra el modal de configuración. |
