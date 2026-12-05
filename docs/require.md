# Especificación de Requisitos de Software (SRS / PRD)
**Nombre Oficial del Proyecto:** Anotado  
**Identidad Visual / Isotipo:** Check verde estilizado (✓) sobre fondo limpio  
**Slogan / Descriptor:** "Anotado: Notas, Recordatorios y Súper"  
**Versión:** 1.3 (Branding Oficial "Anotado", Menú Principal, Temas Claro/Oscuro/Sistema, Reminders Enlazables)  
**Fecha:** 22 de noviembre de 2026  

---

## 1. Visión y Principios del Producto

### 1.1. Propósito y Perfil de Usuario
Aplicación móvil ligera (PWA), 100% *Offline-First*, diseñada con foco especial en la **facilidad de uso para público adulto / personas que buscan practicidad sin complicaciones**:
* **Interfaz Limpia y Despejada:** Fuentes grandes y legibles (mínimo 16-18px), botones táctiles amplios (mínimo 48-52px de alto), contrastes nítidos.
* **Menú Principal Directo (Home Hub):** Al abrir la app, el usuario no se pierde en pantallas confusas: ve de inmediato las 3 acciones principales claramente identificadas con iconos y textos en lenguaje cotidiano.
* **Flujo Natural de Compras:** Posibilidad de crear un recordatorio anticipado (ej. *"Ir al súper el domingo con presupuesto de $40.000"*), ir agregando productos durante la semana, y al llegar al supermercado abrir la lista directamente para ir sumando los precios reales mientras compra.

### 1.2. Principios Arquitectónicos
1. **Módulos Desacoplados pero Enlazables (Smart Linking):** Recordatorios y Notas son entidades completamente independientes, pero un Recordatorio con categoría *"Compras / Supermercado"* puede enlazar y dar origen a una Lista de Compras con presupuesto asignado.
2. **Motor de Personalización de Temas:**
   * Detección automática del tema del sistema (`prefers-color-scheme`).
   * Selector manual del usuario: **Sistema (Automático)** | **Modo Claro (Light)** | **Modo Oscuro (Dark)**.
3. **Internacionalización (i18n) & Multimoneda:** Bilingüe (Español / Inglés) y soporte para divisas globales y regionales (`CLP`, `USD`, `EUR`, `ARS`, `MXN`).
4. **Local-First (Offline Real) sin dependencias externas:** Toda la información se guarda en IndexedDB nativo (`js/core/db.js`) con respaldo/importación JSON, usando JavaScript modular ES6 sin build step. Para alarmas con la app cerrada, los recordatorios se exportan como eventos `.ics` al calendario nativo del dispositivo.

---

## 2. Diagramas de Flujos y Arquitectura (Mermaid)

### 2.1. Navegación Principal desde el Home Hub (Menú Principal)

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#E8EAF6', 'primaryTextColor': '#1A237E', 'primaryBorderColor': '#6366F1', 'lineColor': '#7C8DA4', 'edgeLabelBackground': '#F1F5F9', 'tertiaryColor': '#F1F5F9', 'tertiaryTextColor': '#0F172A', 'clusterBkg': '#F8FAFC', 'clusterBorder': '#94A3B8', 'titleColor': '#0F172A', 'fontSize': '14px'}}}%%
flowchart TD
    classDef terminal     fill:#E8F5E9,stroke:#2E7D32,stroke-width:1.5px,color:#1B5E20,font-weight:bold
    classDef orchestrator fill:#E3F2FD,stroke:#1565C0,stroke-width:2px,color:#0D47A1,font-weight:bold
    classDef module       fill:#E8EAF6,stroke:#3949AB,stroke-width:1.5px,color:#1A237E
    classDef core         fill:#EDE7F6,stroke:#5E35B1,stroke-width:1px,color:#311B92

    AppOpen(["Abrir App en el Celular"]):::terminal --> Home["🏠 MENÚ PRINCIPAL (Home Hub)"]:::orchestrator

    Home -->|"navega"| ActionMarket["🛒 Ir de compras"]:::module
    Home -->|"navega"| ActionReminders["⏰ Recordatorios y Alarmas"]:::module
    Home -->|"navega"| ActionNotes["📝 Notas Rápidas y Apuntes"]:::module
    Home -->|"abre modal"| ActionSettings["⚙️ Configuración (Tema, Moneda, Idioma)"]:::core

    ActionReminders -.->|"Vincular Lista"| ActionMarket
    ActionNotes -.->|"Crear Alarma"| ActionReminders

    linkStyle default stroke:#7C8DA4,stroke-width:2px
    linkStyle 5,6 stroke:#6366F1,stroke-width:2px,stroke-dasharray:4 2
```

---

### 2.2. Flujo Integrado: Recordatorio de Compras con Presupuesto ➡️ Modo Góndola

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#E8EAF6', 'primaryTextColor': '#1A237E', 'primaryBorderColor': '#6366F1', 'lineColor': '#7C8DA4', 'edgeLabelBackground': '#F1F5F9', 'tertiaryColor': '#F1F5F9', 'tertiaryTextColor': '#0F172A', 'clusterBkg': '#F8FAFC', 'clusterBorder': '#94A3B8', 'titleColor': '#0F172A', 'fontSize': '14px'}}}%%
flowchart TD
    classDef terminal fill:#E8F5E9,stroke:#2E7D32,stroke-width:1.5px,color:#1B5E20,font-weight:bold
    classDef step     fill:#E8EAF6,stroke:#3949AB,stroke-width:1.5px,color:#1A237E
    classDef decision fill:#FFF8E1,stroke:#F57F17,stroke-width:1.5px,color:#E65100

    Start(["Planificar una compra"]):::terminal --> CreateReminder["Crear Recordatorio (Súper Domingo 10:00)"]:::step
    CreateReminder --> SelectCat{"Seleccionar Categoría"}:::decision

    SelectCat -->|"Compras / Súper"| PromptLink{"¿Armar Lista y Presupuesto?"}:::decision
    SelectCat -->|"Otra (Médico, Trámite)"| SaveSimpleReminder["Guardar Recordatorio Estándar"]:::terminal

    PromptLink -->|"Sí"| SetBudget["Fijar Presupuesto (ej: 40.000)"]:::step
    SetBudget --> DraftList["Agregar productos en la semana"]:::step
    DraftList --> SaveLinked["Guardar Recordatorio Enlazado"]:::step

    SaveLinked --> SundayTrigger{"Domingo 10:00 (Alarma)"}:::decision
    SundayTrigger --> OpenDirect["Abre Lista en Modo Compras"]:::step

    OpenDirect --> InStore["Cargar precios y cantidades"]:::step
    InStore --> LiveCalc["Cálculo en vivo vs Presupuesto"]:::step
    LiveCalc --> FinishStore(["Fin de compra / Caja"]):::terminal

    linkStyle default stroke:#7C8DA4,stroke-width:2px
```

---

### 2.3. Diagrama de Relación de Datos (ERD Modular y Desacoplado)

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#E8EAF6', 'primaryTextColor': '#1A237E', 'primaryBorderColor': '#6366F1', 'lineColor': '#7C8DA4', 'edgeLabelBackground': '#F1F5F9', 'tertiaryTextColor': '#0F172A', 'attributeBackgroundColorOdd': '#F8FAFC', 'attributeBackgroundColorEven': '#FFFFFF'}}}%%
erDiagram
    SETTINGS {
        string id PK
        string themeMode "system / light / dark"
        string language "es / en"
        string defaultCurrency "ARS / USD / EUR / MXN / CLP"
    }

    REMINDER {
        uuid id PK
        string title
        datetime scheduledTime
        string category "Supermercado / Medico / Pagos / General"
        boolean isCompleted
        uuid linkedShoppingListId FK "Opcional"
        uuid linkedNoteId FK "Opcional"
    }

    SHOPPING_LIST {
        uuid id PK
        string title
        string currency
        decimal budgetLimit
        datetime targetDate
        boolean isArchived
    }

    PRODUCT_ITEM {
        uuid id PK
        uuid listId FK
        string name
        string category
        decimal quantity
        decimal unitPrice
        decimal subtotal
        boolean inCart
    }

    PRICE_HISTORY {
        string nameKey PK
        string name
        string category
        decimal lastPrice
        decimal prevPrice
    }

    NOTE {
        uuid id PK
        string title
        string content
        string type "text / checklist"
        string tags
        boolean isPinned
    }

    REMINDER ||--o| SHOPPING_LIST : "puede enlazar"
    REMINDER ||--o| NOTE : "puede enlazar"
    SHOPPING_LIST ||--|{ PRODUCT_ITEM : "contiene"
    PRODUCT_ITEM }o--o| PRICE_HISTORY : "registra ultimo precio"
```

---

## 3. Especificación Detallada de Módulos (Scopes de Depuración)

### 🔹 MÓDULO 0: Core Engine (Temas, i18n, Monedas & Persistencia)
* **Gestor de Temas (Theme Engine):**
  * Modos soportados:
    1. `system`: Escucha `window.matchMedia('(prefers-color-scheme: dark)')` y aplica la clase `.dark` reactivamente.
    2. `light`: Forzado de fondo blanco/marfil (`#F8FAFC` o `#FFFFFF`) con texto negro azabache de máximo contraste (`#0F172A`).
    3. `dark`: Fondo carbón profundo (`#090D16` o `#1E293B`) con texto blanco brillante para evitar fatiga visual nocturna.
* **i18n & Multimoneda:**
  * Diccionarios completos ES / EN.
  * Formateo nativo de monedas con símbolos y separadores regionales (`ARS`, `USD`, `EUR`, `MXN`, `CLP`).
* **Storage Engine:** Base de datos IndexedDB nativa (`js/core/db.js`) con tablas `settings`, `reminders`, `shopping_lists`, `products`, `notes` y `price_history`.

---

### 🔹 MÓDULO 1: Menú Principal (Home Hub) & Experiencia Adulta
* **Pantalla de Inicio Despejada (Dashboard):**
  * Tres accesos principales en tarjetas de gran tamaño con colores diferenciados:
    * 🟢 **Ir de compras:** Con badge si hay una compra en curso o pendiente.
    * 🔵 **Mis Recordatorios:** Con vista previa de la próxima alarma programada.
    * 🟡 **Mis Notas y Apuntes:** Con contador de notas rápidas.
  * Botón accesible para **Configuración** (Temas, Moneda, Idioma): arriba a la derecha en smartphones (`< 768px`) y en el sidebar izquierdo en tablet/escritorio (`>= 768px`).
* **Parámetros de Accesibilidad para Adultos:**
  * Tamaños mínimos de tipografía: Títulos 20-24px, Botones 16-18px, Textos secundarios 14px.
  * Espaciado amplio entre botones para evitar toques accidentales (*fat-finger friendly*).

---

### 🔹 MÓDULO 2: Recordatorios Independientes & Enlace Inteligente a Compras
* **Creación de Recordatorio:**
  * Campos: Título, Fecha y Hora, Categoría con selector visual:
    * 🛒 *Supermercado / Compras*
    * 🏥 *Salud / Médico*
    * 💳 *Pagos / Servicios*
    * 📌 *General / Personal*
* **Lógica de Enlace a Compras (Smart Link):**
  * Si selecciona *Supermercado / Compras*, la interfaz despliega una opción:
    > *"¿Deseas armar la lista de compras y definir un presupuesto estimado?"*
  * Al activarlo, permite ingresar el **Presupuesto Límite** (ej: `$ 40.000`) y crea de forma automática una `ShoppingList` vinculada.
  * Al llegar el día y hora del recordatorio, la notificación del celular incluye una acción directa: **"Abrir Lista de Compras"**, llevando al usuario directo al "Modo Góndola".

---

### 🔹 MÓDULO 3: Notas Rápidas & Apuntes (Desacoplado)
* **Entidad Independiente de Notas:**
  * No exige fecha ni hora de vencimiento obligatoria.
  * Formato de texto simple o lista de tareas con casillas de verificación.
  * Opción de enlazar a un recordatorio si el usuario luego decide que una nota debe avisarle en un momento específico.

---

### 🔹 MÓDULO 4: Compras, Calculadora en Vivo y Reportes (`market.js` + `reports.js`)
* **Cálculo de Precios en Vivo (Modo Compras):**
  * Ingreso ágil de precio unitario $\times$ cantidad = subtotal automático.
  * Checkbox grande para marcar productos ya cargados al carro.
  * **Barra de Totales Flotante:**
    * *En el Carro (Confirmado):* Lo que llevas en el carro hasta el momento.
    * *Total Proyectado:* Todo lo planificado.
    * *Estado del Presupuesto:*
      * Si está dentro del presupuesto: Indicador verde (ej. *"Tienes $ 8.500 disponibles"*).
      * Si supera el límite: Alerta en rojo con texto claro (ej. *"Atención: Has superado el presupuesto por $ 3.200"*).
* **Cierre de Compra, Reportes y Transferencia entre Dispositivos:**
  * Al finalizar, registra la **fecha de compra**, congela el resumen (`completedSummary`) y guarda los precios unitarios en `price_history`.
  * En **Reportes (`reports.js`)** compara **gastado vs. presupuestado** por año y por mes, muestra el **Resumen Anual** (promedio, mes mayor/menor, variación mes a mes, exportación en texto o `.csv`) y desglosa lo comprado por categoría.
  * Desde **"Mis Listas de Compras"**, permite compartir/exportar e importar listas entre dispositivos sin servidor (QR offline, enlace comprimido `deflate-raw` `#import/z_...` o archivo `.anotado.json`).

---

## 4. Matriz de Entrega y Depuración Modular (Testing Gates)

1. **Gate 0 (Core & Temas):**
   - [x] Switch entre tema Claro, Oscuro y Sistema cambia los colores instantáneamente.
   - [x] Persistencia de idioma y moneda en IndexedDB.
2. **Gate 1 (Home Hub & Navegación):**
   - [x] Navegación fluida desde el Menú Principal a cada una de las 3 áreas.
   - [x] Botones accesibles probados en pantallas táctiles pequeñas y grandes.
3. **Gate 2 (Recordatorios & Enlace):**
   - [x] Crear recordatorio común (ej. Médico) y verificar disparo de alerta.
   - [x] Crear recordatorio de Compras con presupuesto y comprobar que crea y enlaza la lista de compras.
4. **Gate 3 (Compras & Calculadora en Vivo):**
   - [x] Cálculos en vivo de subtotales, totales y comparativa contra el presupuesto asignado.
   - [x] Marcar ítems en el carro y verificar actualización del acumulado.
5. **Gate 4 (Notas Rápidas):**
   - [x] CRUD de notas independientes y opción de vincular a recordatorio.
6. **Gate 5 (Reportes Anuales, Mensuales y por Categoría):**
   - [x] Registro de fecha de compra, comparativo mes a mes, resumen anual (texto/CSV) y desglose por categoría.

---

## 5. Iteración UX, QR y Gestión de Datos (Implementado)

1. [x] **Paso 1 — Botón de Configuración único por viewport (`js/app.js`):** `.mobile-only` en `#top-settings-btn` (solo smartphones `< 768px`; en tablet/escritorio queda únicamente `#side-settings-btn`).
2. [x] **Paso 2 — Reparación definitiva del Código QR (`js/core/qr.js` + `.github/workflows/ci.yml`):** corregido el solapamiento de patrones de alineamiento en versiones `>= 7`, implementadas las 8 máscaras ISO/IEC 18004 con selección por menor penalización y validada la decodificación real con `jsQR` en CI.
3. [x] **Paso 3 — Importación de respaldo completo con 3 opciones (`js/app.js` + `js/core/db.js`):** **Mantener lo actual y agregar lo nuevo (`merge`)**, **Mantener solo lo nuevo (`replace`)** y **Mantener lo actual (cancelar)**.
4. [x] **Paso 4 — Centralizar Importar / Exportar en "Ir de compras" (`js/modules/market.js` + `js/core/i18n.js`):** botón único **`⇄ Importar / Exportar`** para 1 o varias listas; Configuración queda exclusiva para el respaldo integral de toda la app.
