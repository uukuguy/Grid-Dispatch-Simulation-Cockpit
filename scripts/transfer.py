"""An aggregate response-body speed budget for loopback browser tests."""

from threading import Lock
from time import monotonic, sleep


class SharedLink:
    def __init__(self, mbps=0.0, latency_ms=0.0):
        self.mbps = mbps
        self.latency_ms = latency_ms
        self.lock = Lock()
        self.slot = 0.0
        self.active = 0

    def start(self):
        if self.latency_ms:
            sleep(self.latency_ms / 1000)

    def send(self, stream, body):
        if not self.mbps:
            stream.write(body)
            return
        # Each connection may reserve only one chunk. The entire page, including
        # fonts and worker scripts, consumes a single shared line rate.
        # Keep one absolute deadline while the link is busy. Restarting a timer for
        # each chunk also bills the OS scheduling delay, especially on faster links.
        with self.lock:
            if not self.active:
                self.slot = monotonic()
            self.active += 1
        try:
            for i in range(0, len(body), 8192):
                chunk = body[i : i + 8192]
                with self.lock:
                    self.slot += len(chunk) * 8 / (self.mbps * 1e6)
                    deadline = self.slot
                remaining = deadline - monotonic()
                if remaining > 0:
                    sleep(remaining)
                stream.write(chunk)
        finally:
            with self.lock:
                self.active -= 1
