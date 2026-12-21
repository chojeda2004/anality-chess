import logging
import os
import queue
import re
import subprocess
import sys
import tempfile
import threading
import time

import webview


def resource_path(rel_path: str) -> str:
    """Resolve resources in development and inside a PyInstaller one-file bundle."""
    base = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base, rel_path)


def configure_logging() -> str:
    """Write startup diagnostics somewhere the user can find after a GUI crash."""
    root = os.environ.get("LOCALAPPDATA") or tempfile.gettempdir()
    log_dir = os.path.join(root, "ChessDB Studio")
    os.makedirs(log_dir, exist_ok=True)
    log_path = os.path.join(log_dir, "startup.log")

    logging.basicConfig(
        filename=log_path,
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(threadName)s: %(message)s",
        encoding="utf-8",
        force=True,
    )

    def handle_exception(exc_type, exc_value, exc_traceback):
        if issubclass(exc_type, KeyboardInterrupt):
            sys.__excepthook__(exc_type, exc_value, exc_traceback)
            return
        logging.critical("Unhandled application exception", exc_info=(exc_type, exc_value, exc_traceback))

    sys.excepthook = handle_exception
    return log_path


class EngineAPI:
    """Thread-safe UCI bridge between the HTML UI and a native Windows chess engine."""

    def __init__(self):
        self.proc = None
        self.stdout_queue = None
        self.reader_thread = None
        self.lock = threading.RLock()
        self.engine_path = None
        self.engine_name = "Stockfish 19"
        self.supports_wdl = False
        self.window = None
        self.autoload_thread = None

    def start_engine_autoload(self):
        """Start Stockfish after the GUI window is created; never block application startup."""
        if self.autoload_thread and self.autoload_thread.is_alive():
            return
        self.autoload_thread = threading.Thread(
            target=self._autoload_default,
            name="Stockfish-autoload",
            daemon=True,
        )
        self.autoload_thread.start()

    def _autoload_default(self):
        candidates = [
            resource_path("stockfish.exe"),
            os.path.join(os.path.dirname(os.path.abspath(sys.argv[0])), "stockfish.exe"),
        ]
        for path in candidates:
            if not os.path.isfile(path):
                continue
            logging.info("Found bundled UCI engine at %s", path)
            result = self.load_engine(path)
            if result.get("ok"):
                logging.info("UCI engine ready: %s", result.get("engine_name"))
            else:
                logging.error("Bundled UCI engine could not be loaded: %s", result.get("error"))
            return
        logging.warning("No bundled stockfish.exe was found.")

    def _start_stdout_reader(self, proc):
        output = queue.Queue()
        self.stdout_queue = output

        def pump():
            try:
                for line in proc.stdout:
                    output.put(line)
            except Exception:
                logging.exception("Error reading Stockfish stdout")
            finally:
                output.put(None)

        self.reader_thread = threading.Thread(
            target=pump,
            name="Stockfish-stdout",
            daemon=True,
        )
        self.reader_thread.start()

    def _readline(self, timeout: float = 30.0) -> str:
        if self.stdout_queue is None:
            raise RuntimeError("La salida del motor UCI no está inicializada.")
        try:
            line = self.stdout_queue.get(timeout=timeout)
        except queue.Empty as exc:
            raise TimeoutError(f"Stockfish no respondió en {timeout:.0f} segundos.") from exc
        if line is None:
            raise RuntimeError("Stockfish cerró la salida estándar.")
        return line.rstrip("\r\n")

    def _write(self, command: str):
        if not self.proc or self.proc.poll() is not None or not self.proc.stdin:
            raise RuntimeError("El motor Stockfish no está ejecutándose.")
        self.proc.stdin.write(command + "\n")
        self.proc.stdin.flush()

    def _wait_ready(self, timeout: float = 15.0):
        deadline = time.monotonic() + timeout
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError("Stockfish no respondió a isready.")
            line = self._readline(remaining)
            if line.strip() == "readyok":
                return

    def _close_proc(self):
        proc = self.proc
        self.proc = None
        self.stdout_queue = None
        if proc:
            try:
                if proc.poll() is None and proc.stdin:
                    proc.stdin.write("quit\n")
                    proc.stdin.flush()
            except Exception:
                pass
            try:
                proc.wait(timeout=2)
            except Exception:
                try:
                    proc.terminate()
                    proc.wait(timeout=2)
                except Exception:
                    try:
                        proc.kill()
                    except Exception:
                        pass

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
                    encoding="utf-8",
                    errors="replace",
                    bufsize=1,
                    creationflags=flags,
                )
                self.engine_path = exe_path
                self.engine_name = os.path.basename(exe_path)
                self._start_stdout_reader(self.proc)

                self._write("uci")
                deadline = time.monotonic() + 15
                self.supports_wdl = False
                while True:
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        raise TimeoutError("Stockfish no respondió al protocolo UCI.")
                    line = self._readline(remaining)
                    if line.startswith("id name "):
                        self.engine_name = line[len("id name "):].strip()
                    elif line.startswith("option name UCI_ShowWDL"):
                        self.supports_wdl = True
                    elif line.strip() == "uciok":
                        break

                self._write("setoption name Threads value 2")
                self._write("setoption name Hash value 64")
                if self.supports_wdl:
                    self._write("setoption name UCI_ShowWDL value true")
                self._write("isready")
                self._wait_ready(15)

                return {"ok": True, "engine_name": self.engine_name, "path": exe_path}
            except Exception as exc:
                logging.exception("Could not initialize UCI engine at %s", exe_path)
                self._close_proc()
                return {"ok": False, "error": f"Error al iniciar el motor: {exc}"}

    def get_engine_info(self):
        return {
            "ready": self.proc is not None and self.proc.poll() is None,
            "engine_name": self.engine_name,
            "engine_path": self.engine_path or "",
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

    def analyze(self, fen: str, depth: int = 14):
        with self.lock:
            if not self.proc or self.proc.poll() is not None:
                return {"error": "Motor no cargado."}
            try:
                depth = max(4, min(24, int(depth)))
                self._write("stop")
                self._write("isready")
                self._wait_ready(15)
                self._write(f"position fen {fen}")
                self._write(f"go depth {depth}")

                last_info = {
                    "depth": 0,
                    "nodes": 0,
                    "time_ms": 0,
                    "score_cp": None,
                    "mate_in": None,
                    "wdl": None,
                    "pv": [],
                    "bestmove": None,
                    "engine_name": self.engine_name,
                }

                while True:
                    line = self._readline(180)
                    if line.startswith("info ") and " pv " in line:
                        dm = re.search(r"\bdepth (\d+)", line)
                        nm = re.search(r"\bnodes (\d+)", line)
                        tm = re.search(r"\btime (\d+)", line)
                        cp = re.search(r"\bscore cp (-?\d+)", line)
                        mt = re.search(r"\bscore mate (-?\d+)", line)
                        wdl = re.search(r"\bwdl (\d+) (\d+) (\d+)", line)
                        pv = re.search(r"\bpv (.+)$", line)
                        if dm:
                            last_info["depth"] = int(dm.group(1))
                        if nm:
                            last_info["nodes"] = int(nm.group(1))
                        if tm:
                            last_info["time_ms"] = int(tm.group(1))
                        if mt:
                            last_info["mate_in"] = int(mt.group(1))
                            last_info["score_cp"] = None
                        elif cp:
                            last_info["score_cp"] = int(cp.group(1))
                            last_info["mate_in"] = None
                        if wdl:
                            last_info["wdl"] = {
                                "win": int(wdl.group(1)),
                                "draw": int(wdl.group(2)),
                                "loss": int(wdl.group(3)),
                                "scale": 1000,
                            }
                        if pv:
                            last_info["pv"] = pv.group(1).strip().split()
                    elif line.startswith("bestmove "):
                        parts = line.split()
                        last_info["bestmove"] = parts[1] if len(parts) > 1 else None
                        break

                return last_info
            except Exception as exc:
                logging.exception("Single-position Stockfish analysis failed")
                return {"error": str(exc)}

    def analyze_positions(self, fens, depth: int = 12):
        """Analyze a batch of FEN positions. UCI scores are side-to-move POV."""
        if not isinstance(fens, list) or not fens:
            return {"ok": False, "error": "No hay posiciones para analizar.", "results": []}
        if len(fens) > 500:
            return {"ok": False, "error": "El lote supera el límite de 500 posiciones.", "results": []}

        depth = max(8, min(22, int(depth)))
        results = []

        def valid_fen(value):
            if not isinstance(value, str):
                return False
            fields = value.strip().split()
            if len(fields) != 6:
                return False
            board, turn, castling, ep, halfmove, fullmove = fields
            if not re.fullmatch(r"[rnbqkpRNBQKP1-8/]+", board):
                return False
            if turn not in ("w", "b"):
                return False
            if castling != "-" and not re.fullmatch(r"K?Q?k?q?", castling):
                return False
            if ep != "-" and not re.fullmatch(r"[a-h][36]", ep):
                return False
            return halfmove.isdigit() and fullmove.isdigit()

        with self.lock:
            if not self.proc or self.proc.poll() is not None:
                return {"ok": False, "error": "Motor UCI no cargado.", "results": []}

            try:
                self._write("stop")
                self._write("setoption name MultiPV value 2")
                self._write("isready")
                self._wait_ready(15)

                for index, fen in enumerate(fens):
                    if not valid_fen(fen):
                        results.append({"index": index, "error": "FEN no válida."})
                        continue

                    self._write(f"position fen {fen.strip()}")
                    self._write(f"go depth {depth}")

                    info = {
                        "index": index,
                        "depth": 0,
                        "nodes": 0,
                        "time_ms": 0,
                        "score_cp": None,
                        "mate_in": None,
                        "wdl": None,
                        "pv": [],
                        "bestmove": None,
                        "second_best": {"score_cp": None, "mate_in": None, "wdl": None, "pv": [], "depth": 0},
                    }

                    while True:
                        line = self._readline(180)
                        if line.startswith("info "):
                            mp = re.search(r"\bmultipv (\d+)", line)
                            lane = int(mp.group(1)) if mp else 1
                            target = info if lane == 1 else info["second_best"]
                            dm = re.search(r"\bdepth (\d+)", line)
                            nm = re.search(r"\bnodes (\d+)", line)
                            tm = re.search(r"\btime (\d+)", line)
                            cp = re.search(r"\bscore cp (-?\d+)", line)
                            mt = re.search(r"\bscore mate (-?\d+)", line)
                            wdl = re.search(r"\bwdl (\d+) (\d+) (\d+)", line)
                            pv = re.search(r"\bpv (.+)$", line)
                            if dm:
                                target["depth"] = int(dm.group(1))
                                if lane == 1:
                                    info["depth"] = int(dm.group(1))
                            if nm and lane == 1:
                                info["nodes"] = int(nm.group(1))
                            if tm and lane == 1:
                                info["time_ms"] = int(tm.group(1))
                            if mt:
                                target["mate_in"] = int(mt.group(1))
                                target["score_cp"] = None
                            elif cp:
                                target["score_cp"] = int(cp.group(1))
                                target["mate_in"] = None
                            if wdl:
                                target["wdl"] = {
                                    "win": int(wdl.group(1)),
                                    "draw": int(wdl.group(2)),
                                    "loss": int(wdl.group(3)),
                                    "scale": 1000,
                                }
                            if pv:
                                target["pv"] = pv.group(1).split()
                        elif line.startswith("bestmove "):
                            parts = line.split()
                            info["bestmove"] = parts[1] if len(parts) > 1 else None
                            break

                    if info["bestmove"] is None:
                        info["error"] = "El motor no devolvió una mejor jugada."
                    results.append(info)

            except Exception as exc:
                logging.exception("Batch Stockfish analysis failed")
                return {"ok": False, "error": str(exc), "results": results}
            finally:
                try:
                    self._write("setoption name MultiPV value 1")
                    self._write("isready")
                    self._wait_ready(15)
                except Exception:
                    logging.exception("Could not restore Stockfish MultiPV after review batch")

        return {
            "ok": True,
            "engine_name": self.engine_name,
            "depth": depth,
            "results": results,
        }

    def analyze_variations(self, fen: str, depth: int = 16, multipv: int = 3):
        """Return several candidate lines for one position using UCI MultiPV."""
        fields = str(fen or "").strip().split()
        if len(fields) != 6:
            return {"ok": False, "error": "FEN no válida.", "variations": []}
        board, turn, castling, ep, halfmove, fullmove = fields
        if not re.fullmatch(r"[rnbqkpRNBQKP1-8/]+", board) or turn not in ("w", "b"):
            return {"ok": False, "error": "FEN no válida.", "variations": []}
        if castling != "-" and not re.fullmatch(r"K?Q?k?q?", castling):
            return {"ok": False, "error": "Derechos de enroque no válidos.", "variations": []}
        if ep != "-" and not re.fullmatch(r"[a-h][36]", ep):
            return {"ok": False, "error": "Casilla de captura al paso no válida.", "variations": []}
        if not halfmove.isdigit() or not fullmove.isdigit():
            return {"ok": False, "error": "Contadores FEN no válidos.", "variations": []}

        depth = max(8, min(22, int(depth)))
        multipv = max(1, min(5, int(multipv)))
        variations = {}

        with self.lock:
            if not self.proc or self.proc.poll() is not None:
                return {"ok": False, "error": "Motor UCI no cargado.", "variations": []}
            try:
                self._write("stop")
                self._write(f"setoption name MultiPV value {multipv}")
                self._write("isready")
                self._wait_ready(15)

                self._write(f"position fen {fen.strip()}")
                self._write(f"go depth {depth}")

                while True:
                    line = self._readline(180)
                    if line.startswith("info "):
                        mp = re.search(r"\bmultipv (\d+)", line)
                        cp = re.search(r"\bscore cp (-?\d+)", line)
                        mt = re.search(r"\bscore mate (-?\d+)", line)
                        wdl = re.search(r"\bwdl (\d+) (\d+) (\d+)", line)
                        pv = re.search(r"\bpv (.+)$", line)
                        dm = re.search(r"\bdepth (\d+)", line)
                        idx = int(mp.group(1)) if mp else 1
                        item = variations.setdefault(idx, {
                            "multipv": idx, "score_cp": None, "mate_in": None, "pv": [], "depth": 0
                        })
                        if cp:
                            item["score_cp"] = int(cp.group(1))
                            item["mate_in"] = None
                        elif mt:
                            item["mate_in"] = int(mt.group(1))
                            item["score_cp"] = None
                        if wdl:
                            item["wdl"] = {
                                "win": int(wdl.group(1)),
                                "draw": int(wdl.group(2)),
                                "loss": int(wdl.group(3)),
                                "scale": 1000,
                            }
                        if pv:
                            item["pv"] = pv.group(1).split()
                        if dm:
                            item["depth"] = int(dm.group(1))
                    elif line.startswith("bestmove "):
                        break

                return {
                    "ok": True,
                    "engine_name": self.engine_name,
                    "depth": depth,
                    "variations": [variations[key] for key in sorted(variations)],
                }
            except Exception as exc:
                logging.exception("MultiPV Stockfish analysis failed")
                return {"ok": False, "error": str(exc), "variations": []}
            finally:
                try:
                    self._write("setoption name MultiPV value 1")
                    self._write("isready")
                    self._wait_ready(15)
                except Exception:
                    logging.exception("Could not restore Stockfish MultiPV option")

    def stop_analysis(self):
        try:
            if self.proc and self.proc.poll() is None:
                self._write("stop")
        except Exception:
            logging.exception("Could not stop Stockfish analysis")

    def shutdown(self):
        with self.lock:
            self._close_proc()


def main():
    log_path = configure_logging()
    logging.info("Starting ChessDB Studio")
    logging.info("Python executable: %s", sys.executable)
    logging.info("Frozen build: %s", bool(getattr(sys, "frozen", False)))

    try:
        api = EngineAPI()
        html_file = resource_path("chess_db_prototype.html")
        if not os.path.isfile(html_file):
            raise FileNotFoundError(f"No se encontró la interfaz: {html_file}")
        analysis_file = resource_path("analysis_core.js")
        if not os.path.isfile(analysis_file):
            raise FileNotFoundError(f"No se encontró el módulo de análisis: {analysis_file}")

        logging.info("HTML interface found: %s", html_file)
        logging.info("Analysis module found: %s", analysis_file)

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

        # Let WebView2 finish painting the first screen before launching Stockfish.
        # Engine startup runs on a daemon thread and is not required to open the UI.
        engine_timer = threading.Timer(3.0, api.start_engine_autoload)
        engine_timer.daemon = True
        engine_timer.start()

        logging.info("Starting pywebview event loop")
        webview.start(debug=False)
        logging.info("pywebview event loop ended normally")
    except Exception:
        logging.exception("Fatal startup error. Diagnostic log: %s", log_path)
        raise


if __name__ == "__main__":
    main()
