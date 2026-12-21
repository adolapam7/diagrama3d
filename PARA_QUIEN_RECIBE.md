# Cómo ver el diagrama 3D del Excel que te compartieron

El archivo trae, en cada columna (C-1, C-2…), el diagrama de interacción P–Mx–My según la NTC. Hay tres formas de verlo. Elige una.

## 1. Sin instalar nada: visor web (la más fácil)

1. Abre este enlace en Chrome o Edge: **https://adolapam7.github.io/diagrama3d/**
2. Pulsa **Abrir Excel…** o arrastra el archivo .xlsx a la página.
3. Elige la columna en la lista (C-1, C-2…).

Cómo funciona:

- El archivo se lee en tu propia computadora. **No se sube a ningún servidor.**
- Se muestran los valores tal como se guardaron en Excel. Si cambias datos en el Excel, guárdalo y vuelve a abrirlo en el visor.

## 2. Dentro de Excel: panel lateral (se actualiza solo)

Esto se hace una sola vez por computadora:

1. Descarga el archivo **manifest.xml** desde: **https://adolapam7.github.io/diagrama3d/manifest.xml**
2. En Excel ve a **Inicio → Complementos → Más complementos → Mis complementos → Cargar mi complemento** y elige ese `manifest.xml`.

Después de eso, cada vez que abras el Excel compartido, **el panel Diagrama 3D se abre solo** a la derecha:

- Haz clic en cualquier celda de una columna para ver su diagrama.
- Si cambias datos, el diagrama se actualiza.
- También está el botón **Inicio → Diagrama 3D**.

Requisitos: Excel de Microsoft 365 (Windows, Mac o Excel en la web) e internet.

## 3. Sin internet: gráfico nativo de Excel

Cada columna también trae un gráfico 3D normal de Excel, junto a su panel de control (Vista, Giro, Inclinación):

- Se gira cambiando las celdas **Giro** e **Inclinación**.
- Funciona en cualquier Excel, sin instalar nada.
