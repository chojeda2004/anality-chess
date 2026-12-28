import os
import re
import sys
import threading
import subprocess
import logging
import webview


def resource_path(rel_path: str) -> str:
    """Resolve resources in development and inside the PyInstaller bundle."""
    base = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base, rel_path)


def configure_app_logging():
    try:
        root = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
        log_dir = os.path.join(root, "ChessDB Studio", "logs")
        os.makedirs(log_dir, exist_ok=True)
        log_path = os.path.join(log_dir, "app.log")
        logging.basicConfig(
            filename=log_path,
            level=logging.INFO,
            format="%(asctime)s %(levelname)s %(message)s",
            encoding="utf-8",
            force=True,
        )
        logging.info("ChessDB Studio starting")
        return log_path
    except Exception:
        logging.basicConfig(level=logging.INFO, force=True)
        logging.exception("Could not initialize file logging")
        return "registro del sistema"


class EngineAPI:
    """Thread-safe UCI bridge between the HTML UI and a native Windows chess engine (.exe)."""

    def __init__(self):
        self.proc = None
        self.lock = threading.Lock()
        self.engine_path = None
        self.engine_name = "Stockfish 19"
        self.window = None
        self.loading = False
        self.ready = False
        self.engine_error = ""
        self._autoload_default()

    def _autoload_default(self):
        candidates = [
            resource_path("stockfish.exe"),
            os.path.join(os.path.dirname(os.path.abspath(sys.argv[0])), "stockfish.exe"),
        ]
        for path in candidates:
            if os.path.isfile(path):
                self.loading = True
                threading.Thread(
                    target=self._load_default_engine,
                    args=(path,),
                    name="ChessDB-Stockfish-Loader",
                    daemon=True,
                ).start()
                return
        self.engine_error = "No se encontró stockfish.exe integrado."

    def _load_default_engine(self, path: str):
        try:
            result = self.load_engine(path)
            if not result.get("ok"):
                self.engine_error = result.get("error", "No se pudo iniciar Stockfish.")
        except Exception as exc:
            self.engine_error = f"No se pudo iniciar Stockfish: {exc}"
        finally:
            self.loading = False

    def _close_proc(self):
        self.ready = False
        if self.proc:
            try:
                self.proc.stdin.write("quit\n")
                self.proc.stdin.flush()
            except Exception:
                pass
            try:
                self.proc.terminate()
            except Exception:
                pass
            self.proc = None

    def load_engine(self, exe_path: str):
        with self.lock:
            if not exe_path or not os.path.isfile(exe_path):
                return {"ok": False, "error": "Archivo de motor no encontrado."}
            self._close_proc()
            try:
                flags = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
                self.proc = subprocess.Popen(
                    [exe_path],
                    stdin=subprocess.PIPE,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.DEVNULL,
                    text=True,
                    bufsize=1,
                    creationflags=flags,
                )
                self.engine_path = exe_path
                self.engine_name = os.path.basename(exe_path)
                self.proc.stdin.write("uci\n")
                self.proc.stdin.flush()
                while True:
                    line = self.proc.stdout.readline()
                    if not line:
                        break
                    line = line.strip()
                    if line.startswith("id name "):
                        self.engine_name = line[len("id name "):].strip()
                    elif line == "uciok":
                        break
                self.proc.stdin.write("setoption name Threads value 1\n")
                self.proc.stdin.write("setoption name Hash value 32\n")
                self.proc.stdin.write("isready\n")
                self.proc.stdin.flush()
                ready_signal = False
                while True:
                    line = self.proc.stdout.readline()
                    if not line:
                        break
                    if line.strip() == "readyok":
                        ready_signal = True
                        break
                if not ready_signal:
                    raise RuntimeError("Stockfish no respondió a la inicialización UCI.")
                self.ready = True
                self.engine_error = ""
                return {"ok": True, "engine_name": self.engine_name, "path": exe_path}
            except Exception as exc:
                self._close_proc()
                return {"ok": False, "error": f"Error al iniciar el motor: {exc}"}

    def report_frontend_error(self, message: str, source: str = "", line: int = 0, column: int = 0, stack: str = ""):
        logging.error(
            "Frontend error: %s | source=%s | line=%s | column=%s | stack=%s",
            message, source, line, column, stack,
        )
        return {"ok": True}

    def get_engine_info(self):
        return {
            "ready": self.ready and self.proc is not None and self.proc.poll() is None,
            "engine_name": self.engine_name,
            "engine_path": self.engine_path or "",
            "loading": self.loading,
            "error": self.engine_error,
        }

    def pick_and_load_engine(self):
        if not self.window:
            return {"ok": False, "error": "Ventana no inicializada."}
        result = self.window.create_file_dialog(
            webview.OPEN_DIALOG,
            allow_multiple=False,
            file_types=("Motores UCI (*.exe)", "Todos los archivos (*.*)"),
        )
        if not result:
            return {"ok": False, "error": ""}
        chosen = result[0] if isinstance(result, (list, tuple)) else result
        return self.load_engine(chosen)

    def analyze(self, fen: str, depth: int = 14, multipv: int = 1):
        """
        Analiza una posición UCI. Devuelve la línea principal y hasta 5 variantes.
        Las puntuaciones UCI se conservan desde la perspectiva del jugador al turno.
        """
        with self.lock:
            if not self.proc or self.proc.poll() is not None:
                return {"error": "Motor no cargado."}
            try:
                if not isinstance(fen, str) or len(fen.split()) != 6:
                    return {"error": "FEN no válida."}

                depth = max(4, min(24, int(depth)))
                multipv = max(1, min(5, int(multipv)))

                # Detiene cualquier búsqueda anterior y espera a que el motor quede libre.
                self.proc.stdin.write("stop\n")
                self.proc.stdin.write("isready\n")
                self.proc.stdin.flush()
                while True:
                    line = self.proc.stdout.readline()
                    if not line or line.strip() == "readyok":
                        break

                self.proc.stdin.write(f"setoption name MultiPV value {multipv}\n")
                self.proc.stdin.write(f"position fen {fen}\n")
                self.proc.stdin.write(f"go depth {depth}\n")
                self.proc.stdin.flush()

                variations = {}
                bestmove = None
                total_nodes = 0
                total_time = 0

                while True:
                    line = self.proc.stdout.readline()
                    if not line:
                        break
                    line = line.strip()

                    if line.startswith("info ") and " pv " in line:
                        dm = re.search(r"\bdepth (\d+)", line)
                        nm = re.search(r"\bnodes (\d+)", line)
                        tm = re.search(r"\btime (\d+)", line)
                        mp = re.search(r"\bmultipv (\d+)", line)
                        cp = re.search(r"\bscore cp (-?\d+)", line)
                        mt = re.search(r"\bscore mate (-?\d+)", line)
                        pv = re.search(r"\bpv (.+)$", line)

                        if nm:
                            total_nodes = max(total_nodes, int(nm.group(1)))
                        if tm:
                            total_time = max(total_time, int(tm.group(1)))
                        if not pv:
                            continue

                        index = int(mp.group(1)) if mp else 1
                        current = variations.get(index, {"depth": 0})
                        line_depth = int(dm.group(1)) if dm else 0
                        # Sólo se conserva la información de mayor profundidad para cada PV.
                        if line_depth < current.get("depth", 0):
                            continue

                        item = {
                            "multipv": index,
                            "depth": line_depth,
                            "nodes": int(nm.group(1)) if nm else 0,
                            "time_ms": int(tm.group(1)) if tm else 0,
                            "score_cp": int(cp.group(1)) if cp else None,
                            "mate_in": int(mt.group(1)) if mt else None,
                            "pv": pv.group(1).strip().split(),
                        }
                        variations[index] = item

                    elif line.startswith("bestmove "):
                        parts = line.split()
                        bestmove = parts[1] if len(parts) > 1 else None
                        break

                # Restablece el modo de una sola línea para consultas normales.
                try:
                    self.proc.stdin.write("setoption name MultiPV value 1\n")
                    self.proc.stdin.flush()
                except Exception:
                    pass

                ordered = [variations[k] for k in sorted(variations)]
                primary = variations.get(1, {})
                return {
                    "depth": primary.get("depth", depth),
                    "nodes": total_nodes,
                    "time_ms": total_time,
                    "score_cp": primary.get("score_cp"),
                    "mate_in": primary.get("mate_in"),
                    "pv": primary.get("pv", []),
                    "bestmove": bestmove or (primary.get("pv") or [None])[0],
                    "variations": ordered,
                    "engine_name": self.engine_name,
                }
            except Exception as exc:
                return {"error": str(exc)}
    def stop_analysis(self):
        if self.proc and self.proc.poll() is None:
            try:
                self.proc.stdin.write("stop\n")
                self.proc.stdin.flush()
            except Exception:
                pass

    def shutdown(self):
        with self.lock:
            self._close_proc()


_SINGLE_INSTANCE_HANDLE = None


def main():
    global _SINGLE_INSTANCE_HANDLE
    log_path = configure_app_logging()

    # Evita que dobles clics o accesos directos duplicados abran dos ventanas.
    if os.name == "nt":
        try:
            import ctypes
            kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
            kernel32.CreateMutexW.argtypes = [ctypes.c_void_p, ctypes.c_bool, ctypes.c_wchar_p]
            kernel32.CreateMutexW.restype = ctypes.c_void_p
            mutex = kernel32.CreateMutexW(None, False, "Local\\ChessDBStudio_Stockfish19_SingleInstance")
            if mutex and ctypes.get_last_error() == 183:  # ERROR_ALREADY_EXISTS
                kernel32.CloseHandle(mutex)
                return
            _SINGLE_INSTANCE_HANDLE = mutex
        except Exception:
            # No bloquea la apertura si Windows no permite crear el mutex.
            pass

    api = EngineAPI()
    html_file = resource_path("chess_db_prototype.html")
    window = webview.create_window(
        "ChessDB Studio — Stockfish 19",
        url=html_file,
        js_api=api,
        width=1380,
        height=860,
        min_size=(960, 640),
        background_color="#070709",
    )
    api.window = window
    window.events.closed += api.shutdown
    try:
        # Use the Chromium renderer required by the bundled local HTML interface.
        webview.start(gui="edgechromium", debug=False)
    except Exception as exc:
        logging.exception("WebView2 initialization failed")
        if os.name == "nt":
            try:
                import ctypes
                ctypes.windll.user32.MessageBoxW(
                    0,
                    "ChessDB Studio no pudo iniciar Microsoft Edge WebView2.\n\n"
                    f"Detalle: {exc}\n\nRegistro: {log_path}",
                    "Error al iniciar ChessDB Studio",
                    0x10,
                )
            except Exception:
                pass
        raise


if __name__ == "__main__":
    main()
