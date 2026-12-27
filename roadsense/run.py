"""Rebuild every result, table, figure and document: python run.py   (python run.py docs: only figures and documents)"""
import os
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "src"))
# steps in one row do not need each other and run at the same time
STAGES = (("gate",), ("quality", "curve"), ("prevalence", "costs"), ("decision",))


def stage(names: tuple[str, ...]) -> None:
    env = {**os.environ, "PYTHONPATH": str(HERE / "src")}
    jobs = [(n, subprocess.Popen([sys.executable, "-m", f"rslabels.{n}"], env=env, cwd=HERE)) for n in names]
    failed = [n for n, job in jobs if job.wait()]
    if failed:
        raise SystemExit(f"failed: {', '.join(failed)}")


def main() -> None:
    start = time.time()
    if sys.argv[1:] != ["docs"]:
        for names in STAGES:
            stage(names)
            print(f"{time.time() - start:6.1f}s  {', '.join(names)}", flush=True)
    from rslabels import figures, render
    figures.draw_all()
    render.render_all()
    if sys.argv[1:] != ["docs"]:
        import build_notebook
        build_notebook.main()
    print(f"{time.time() - start:6.1f}s  figures and documents", flush=True)


if __name__ == "__main__":
    main()
