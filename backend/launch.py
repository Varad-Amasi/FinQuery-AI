import subprocess
import sys
import time
import urllib.request
import webbrowser


def open_when_ready(url):
    subprocess.Popen(
        [sys.executable, "-m", "backend.launch", url], creationflags=subprocess.CREATE_NO_WINDOW
    )


if __name__ == "__main__":
    for _ in range(60):
        try:
            with urllib.request.urlopen(sys.argv[1] + "/api/health", timeout=1) as res:
                if b"max_mb" in res.read():
                    webbrowser.open(sys.argv[1])
                    break
        except OSError:
            pass
        time.sleep(0.5)
