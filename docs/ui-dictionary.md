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
| `[data-side-nav]` | Botones | Navegación lateral: `home`, `market`, `reminders`, `notes`. |
| `#side-settings-btn` | Botón | Abre el modal de Configuración desde `#sidebar`. |
| `#topbar` | Sección | Barra superior fija en todas las pantallas. |
| `#top-back-btn` | Botón | `◀ Menú` (solo móvil, visible fuera de Home; vuelve a `home`). |
| `#topbar-list-select` | Selector | Desplegable centrado en `#topbar` (solo visible dentro de una lista activa) para cambiar de lista. |
| `#top-theme-btn` | Botón | Alterna rápido entre tema Claro (`☀️`) y Oscuro (`🌙`). |
| `#top-settings-btn` | Botón | `⚙️` Abre el modal de Configuración. |
| `#content` | Sección | Área central donde se dibuja la pantalla activa. |
| `#sticky-bar` | Sección | Barra inferior fija (solo visible dentro de una lista activa; muestra totales y `<progress class="budget-progress">`). |
| `#modal-root` | `<dialog>` | Diálogo modal nativo (`closedby="any"`, `aria-labelledby="modal-title"`, `#modal-close-btn` cierra). |
| `#toast-root` | Popover | Contenedor Top-Layer (`popover="manual"`, `role="region"`) con avisos (`.toast`), botón cerrar (`.toast-close`) y acción (`.toast-action`). |

---

## 3. Pantalla 1: Menú Principal (`js/modules/home.js`)

| Etiqueta / ID | Tipo | Función |
| :--- | :--- | :--- |
| `[data-nav="market"]` | Tarjeta botón | **"Ir al Supermercado"** ➔ abre el Administrador de Listas (`renderListsManager`). |
| `[data-nav="reminders"]` | Tarjeta botón | **"Mis Recordatorios"** ➔ abre Recordatorios. |
| `[data-nav="notes"]` | Tarjeta botón | **"Notas y Apuntes"** ➔ abre Notas. |

---

## 4. Pantalla 2A: Administrador de Listas (`js/modules/market.js` — `renderListsManager`)

| Etiqueta / ID | Tipo | Función |
| :--- | :--- | :--- |
| `#btn-mgr-new-list` | Botón | **"+ Nueva Lista"** (abre `#list-form` y al guardar entra directo a esa lista). |
| `#btn-mgr-import-list` | Botón | **"📥 Importar"** (abre modal para pegar enlace `#import/...` o subir archivo `.anotado.json`). |
| `[data-open-market-list]` | Botón | **"Abrir Lista ➔"** en cada tarjeta (entra al Modo Góndola de esa lista). |
| `[data-export-market-list]` | Botón | **"📤 Enviar / Exportar"** en cada tarjeta (abre modal con enlace directo o descarga `.anotado.json`). |
| `[data-edit-market-list]` | Botón | **"✏️ Editar"** en cada tarjeta (abre `#list-form` con sus datos). |
| `[data-del-market-list]` | Botón | **"🗑️ Eliminar"** en cada tarjeta (pide confirmación y borra la lista y sus productos). |

### Modales de Compartir / Importar Listas
* **Modal Enviar / Exportar (`openExportListModal`):** Código QR SVG offline (`qr.js`), `#btn-export-share-link` (genera enlace comprimido `deflate-raw` `#import/z_<token>`), `#btn-export-download-file` (descarga `<nombre>.anotado.json`).
* **Modal Importar (`openImportListModal`):** `#import-link-form`, `#import-link-input`, `#btn-import-from-link`, `#btn-import-from-file`, `#import-list-file`.
* **Ruta directa (`js/app.js`):** Abrir `#import/<token>` en otro dispositivo dispara `handleImportToken()` con confirmación antes de guardar la lista en IndexedDB.

---

## 5. Pantalla 2B: Lista Activa / Modo Góndola (`js/modules/market.js` — `renderMarket`)

### Barra de acciones (`.toolbar`)
| Etiqueta / ID | Tipo | Función |
| :--- | :--- | :--- |
| `#btn-add-product` | Botón | **"+ Agregar Producto"** (primera opción; abre `#product-form`). |
| `#btn-archive-list` | Botón | **"✓ Finalizar compra"** / **"↩️ Reabrir lista"**. |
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

### Modales de Supermercado
* **Modal Lista (`#list-form`):** `#list-title`, `#list-currency`, `#list-budget`, `#list-cancel`.
* **Modal Producto (`#product-form`):** `#prod-name`, `#price-suggestion-box` (`#apply-suggested-price`), `#prod-cat`, `#prod-qty`, `#prod-unit`, `#prod-price`, `#prod-live-sub`, `#prod-cancel`.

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

* **Modal Recordatorio (`#reminder-form`):** `#rem-title`, `#rem-datetime`, `#rem-cat`, `#smart-link-section` (visible solo en categoría Compras), `#rem-link-list`, `#rem-budget-wrap` (`#rem-budget`), `#rem-cancel`.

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
| `#btn-export-backup` | Botón | Descarga respaldo completo de IndexedDB en JSON. |
| `#btn-import-backup` | Botón | Dispara `#input-import-file` para restaurar un respaldo JSON. |
| `#set-done` | Botón | Cierra el modal de configuración. |
