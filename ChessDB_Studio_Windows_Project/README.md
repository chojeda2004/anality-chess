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
