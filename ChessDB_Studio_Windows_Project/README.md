# ChessDB Studio (Windows .exe + Stockfish 19)

Aplicación de escritorio para Windows con interfaz rojo/negro, gestor de bases de datos PGN, análisis con precisión (%), iconos estilo Chess.com, Academia de Aperturas y Finales (Sistema Londres, Caro-Kann, Italiana, Española, Siciliana, Gambito de Dama, Oposición, Lucena y Philidor) y **Stockfish 19 nativo** por protocolo UCI.

## Cómo generar tu archivo `ChessDB_Studio.exe` en GitHub Actions (sin instalar nada)

1. Crea un repositorio nuevo en GitHub (por ejemplo `chessdb-studio`).
2. Sube **todo el contenido** de esta carpeta al repositorio (incluye la carpeta oculta `.github/workflows/main.yml`).
3. Ve a la pestaña **Actions** en GitHub. El workflow **Build ChessDB Studio EXE (Windows + Stockfish 19)** se ejecutará automáticamente (o puedes lanzarlo manualmente con **Run workflow**).
4. El workflow descarga automáticamente el binario oficial universal de **Stockfish 19 para Windows**, empaqueta todo con PyInstaller y genera un único archivo `ChessDB_Studio.exe`.
5. Al terminar (~2 minutos), entra a la ejecución en **Actions**, baja a **Artifacts** y descarga **ChessDB_Studio-Windows-EXE**.

## Cómo cargar otro motor UCI (`.exe`)
Dentro de la aplicación abierta en Windows, entra a la pestaña **SF 19** y pulsa **Cargar otro motor UCI (.exe)** para seleccionar cualquier otro ejecutable compatible con UCI (como otra versión de Stockfish o Leela Chess Zero).

## Analizador de partidas v2

La revisión de partidas utiliza Stockfish para evaluar la posición inicial y cada posición posterior a una jugada. En el panel **Análisis de motor** puedes elegir profundidad 10 (rápido), 14 (equilibrado) o 18 (profundo) y pulsar **Analizar**.

El informe presenta precisión total por color, precisión estimada por apertura/medio juego/final, pérdida de centipeones, clasificación por jugada, curva de ventaja, apertura/ECO cuando se reconoce, momentos críticos, línea principal del motor y un modo de práctica desde la posición previa al error. Algunas detecciones tácticas y la división de fases son heurísticas; no sustituyen un análisis humano ni una base de aperturas completa.

La precisión se calcula a partir de cambios de probabilidad de victoria derivados de evaluaciones Stockfish, con un promedio ponderado por volatilidad y una media armónica inspirado en la metodología pública de Lichess. No es una reproducción del algoritmo privado CAPS2 de Chess.com ni una certificación de equivalencia exacta con Lichess.

Los análisis quedan guardados en el almacenamiento local de la aplicación. Los resultados de partidas guardadas con la versión anterior no se presentan como análisis Stockfish nuevo: deben volver a analizarse.

## Pruebas

El workflow `.github/workflows/analysis-tests.yml` ejecuta pruebas del cálculo de precisión, verifica la sintaxis JavaScript de la interfaz y compila los archivos Python.

## Instalación en Windows

El workflow de GitHub Actions genera dos descargas:

- `ChessDB_Studio-Windows-EXE`: versión portable para ejecutar manualmente.
- `ChessDB_Studio-Windows-Installer`: instalador `ChessDBStudio-Setup.exe`.

Se recomienda el instalador. Se instala para el usuario actual en `%LOCALAPPDATA%\\Programs\\ChessDB Studio`, crea un acceso en el menú Inicio, permite crear un acceso directo en el escritorio y añade una opción normal de desinstalación desde Configuración de Windows. No requiere privilegios de administrador.

La aplicación inicia con el motor pausado para no saturar la interfaz durante la carga. Stockfish se activa desde la pestaña de motor cuando se necesita analizar.


## Revisión de partidas v4 — precisión y clasificación por puntos esperados

La revisión de partidas usa el resultado WDL de Stockfish (victoria, tablas y derrota) cuando el motor lo ofrece mediante `UCI_ShowWDL`. Los puntos esperados se calculan desde el bando al que le toca jugar: `PE = (victorias + 0.5 × tablas) / total`. La pérdida de PE se calcula comparando los puntos esperados antes de la jugada con los puntos esperados del mismo jugador después de ella.

Las categorías normales siguen los umbrales públicos de Chess.com Classification V2:
- Mejor: 0.00 PE y es la primera jugada del motor.
- Excelente: hasta 0.02 PE.
- Bueno: más de 0.02 y hasta 0.05 PE.
- Imprecisión: más de 0.05 y hasta 0.10 PE.
- Error: más de 0.10 y hasta 0.20 PE.
- Error grave: más de 0.20 PE.
- Libro: jugada reconocida dentro de la teoría de aperturas local.
- Brillante: sacrificio legal de pieza menor/mayor, casi óptimo, que deja una posición jugable y no parte de una posición ya ganada.
- Genial: mejor jugada de una posición crítica, con una diferencia importante respecto a la segunda línea.
- Astuta: jugada buena/imprecisa que crea una amenaza táctica inusual, no es una simple captura/retirada y la mejor línea del motor no plantea la misma amenaza.
- Omisión: tras un error del rival, se deja pasar una continuación táctica que alcanzaba una posición ganadora.

**Transparencia:** Stockfish WDL no tiene ajuste por Elo. Por ello, estos PE son una estimación basada en la evaluación del motor y no una réplica exacta de los PE privados de Chess.com, que consideran la fuerza/rating y su modelo de conversión. Si se usa un motor que no informa WDL, el programa utiliza una aproximación basada en Win%; ese modo no modela explícitamente las tablas.

Las categorías Brillante, Genial, Astuta y Omisión incorporan verificaciones tácticas heurísticas y se deben interpretar como ayudas de entrenamiento, no como una equivalencia exacta de los juicios privados de Chess.com. El informe registra los PE antes/después y su pérdida para que el usuario pueda auditar cada etiqueta.

### Línea de prueba y PGN original

El tablero permite probar jugadas alternativas sobre una rama temporal. Si se intenta una jugada distinta a la registrada en un PGN importado, el analizador crea automáticamente una línea de prueba separada. El botón **Volver al PGN** descarta esa rama y recupera la partida original sin truncarla ni sobrescribirla. Se puede recorrer la rama, retroceder, avanzar y editarla con movimientos legales.

Las precisiones por apertura, medio juego y final siguen siendo estimaciones: se delimitan por material, desarrollo y derechos de enroque. La precisión total Win% mantiene un método inspirado en Lichess.

### Inicio automático y visualización de evaluación

Al importar un PGN o seleccionar una partida guardada, el programa programa automáticamente su análisis. Si Stockfish todavía está iniciando, la partida queda en espera y el análisis comienza en cuanto el motor esté listo. El resultado actualiza el informe, la gráfica de ventaja, las estadísticas por fase y la barra vertical de evaluación, incluso cuando el motor de análisis está pausado.

Las tarjetas de apertura, medio juego y final muestran por separado el porcentaje de precisión de blancas y negras con sus nombres. Los marcadores de la gráfica de ventaja son interactivos: al seleccionarlos, el tablero salta a esa jugada.


## Separación entre Analizador y Academia

### Base & Análisis
El panel de revisión PGN conserva las categorías de jugada (Brillante, Genial, Astuta, Libro, Mejor, Excelente, Bueno, Imprecisión, Error, Omisión y Error grave), los resúmenes de precisión y las estadísticas por jugador. Las insignias no se muestran en la notación ni en el tablero de la Academia.

Las jugadas alternativas del Analizador se guardan en una línea temporal separada del PGN. El botón **Volver al PGN** restaura la partida seleccionada y la jugada exacta donde se inició la variante, y recupera el estado previo del motor.

### Academia de Aperturas y Finales
El panel del Tutor incluye un laboratorio de Stockfish 19 con estado del motor, evaluación, mejor jugada y variante principal. Se puede activar o pausar Stockfish sin salir de la lección.

Al completar la línea teórica o práctica, se habilita **Explorar continuación**. En esa posición el usuario puede mover piezas de ambos bandos mediante movimientos legales, recorrer la variante y pedir al motor una respuesta para cada posición. Si se intenta una jugada distinta después de completar la línea, la exploración libre se inicia automáticamente.

**Volver a la línea de apertura** descarta la variante temporal y regresa a la posición final de la línea estudiada. Cambiar de lección o regresar a Base & Análisis también cierra la rama de exploración de Academia.
