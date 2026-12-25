# Samples one process's memory every 50 ms until it ends: seconds,MB per line.
# On a Mac its physical footprint, as Activity Monitor shows it; on Linux its resident memory.
import ctypes, sys, time
pid = int(sys.argv[1]); out = open(sys.argv[2], "w", buffering=1)
if sys.platform == "darwin":
    lib = ctypes.CDLL("/usr/lib/libproc.dylib"); Q = ctypes.c_uint64
    class Usage(ctypes.Structure):
        _fields_ = [("uuid", ctypes.c_uint8 * 16)] + [(n, Q) for n in "user sys pkgidle intr pageins wired resident footprint start exitt".split()] + [("pad", Q * 60)]
    def read():
        r = Usage()
        return r.footprint if lib.proc_pid_rusage(pid, 4, ctypes.byref(r)) == 0 else None
else:
    def read():
        try:
            for line in open(f"/proc/{pid}/status"):
                if line.startswith("VmRSS"): return int(line.split()[1]) * 1024
        except OSError: pass
while (now := read()) is not None:
    out.write(f"{time.time():.2f},{now / 1e6:.0f}\n"); time.sleep(0.05)
