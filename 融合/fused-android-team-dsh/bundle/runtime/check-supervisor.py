"""Trusted single-threaded owner of exactly one kernel-confined check leaf.

Control arrives on stdin; authenticated stop receipts leave on fd 3, which is
closed in the leaf before exec. The owner alone calls waitpid and never signals
an already reaped PID. No PID/PGID signalling is delegated to Node timers.
"""
import errno
import json
import os
import select
import signal
import sys
import time


requested_stop = False


def request_stop(_signal, _frame):
    global requested_stop
    requested_stop = True


def emit(value):
    try:
        os.write(3, (json.dumps(value, separators=(",", ":")) + "\n").encode())
    except OSError:
        # The Host may have gone away. Cleanup still owns the unreaped leaf.
        pass


def main():
    timeout = float(sys.argv[1]) / 1000
    argv = sys.argv[2:]
    if not argv or not 0 < timeout <= 300:
        return 70
    signal.signal(signal.SIGPIPE, signal.SIG_IGN)
    signal.signal(signal.SIGTERM, request_stop)
    signal.signal(signal.SIGINT, request_stop)
    os.set_inheritable(3, False)
    started_at = time.monotonic()
    try:
        child = os.fork()
    except OSError as error:
        emit({"event": "result", "code": None, "termination": "start-failed", "descendantsStopped": True,
              "stopProof": "not-started", "cleanupError": str(error)})
        return 0
    if child == 0:
        os.close(3)
        os.close(0)
        fd = os.open(os.devnull, os.O_RDONLY)
        if fd != 0:
            os.dup2(fd, 0)
            os.close(fd)
        # os.open() uses close-on-exec even when it reuses fd 0.
        os.set_inheritable(0, True)
        signal.signal(signal.SIGTERM, signal.SIG_DFL)
        signal.signal(signal.SIGINT, signal.SIG_DFL)
        try:
            os.execvpe(argv[0], argv, os.environ)
        except OSError as error:
            os.write(2, ("Check exec failed: " + str(error) + "\n").encode())
            os._exit(71)
    emit({"event": "started", "pid": child})
    os.set_blocking(0, False)
    reason = None
    stop_at = None
    kill_sent = False
    reported_failure = False
    cleanup_error = None
    last_retry = 0
    input_open = True
    while True:
        # If this returns zero, an exiting child stays a zombie until OUR next
        # waitpid: its PID cannot be reused between this test and os.kill below.
        waited, status = os.waitpid(child, os.WNOHANG)
        if waited == child:
            result = {"event": "result", "code": os.WEXITSTATUS(status) if os.WIFEXITED(status) else None,
                      "descendantsStopped": True, "stopProof": "supervisor-waitpid"}
            if reason:
                result["termination"] = reason
            elif os.WIFSIGNALED(status):
                result["termination"] = signal.Signals(os.WTERMSIG(status)).name
            if cleanup_error:
                result["cleanupError"] = cleanup_error
            emit(result)
            return 0
        now = time.monotonic()
        if reason is None:
            if requested_stop or not input_open:
                reason = "cancelled"
            elif now - started_at >= timeout:
                reason = "timeout"
            if reason:
                stop_at = now
                try:
                    os.kill(child, signal.SIGTERM)
                except OSError as error:
                    cleanup_error = str(error)
        if stop_at is not None:
            if now - stop_at >= 1 and not kill_sent:
                kill_sent = True
                try:
                    os.kill(child, signal.SIGKILL)
                except OSError as error:
                    cleanup_error = str(error)
            if now - stop_at >= 3 and not reported_failure:
                reported_failure = True
                emit({"event": "result", "code": None, "termination": reason, "descendantsStopped": False,
                      "stopProof": "unverified", "cleanupError": cleanup_error or "waitpid did not confirm exit before the cleanup deadline"})
            if reported_failure and now - last_retry >= 1:
                # Keep ownership after reporting quarantine; a late exit is
                # reaped here. Only a trusted Host recovery can release state.
                last_retry = now
                try:
                    os.kill(child, signal.SIGKILL)
                except OSError:
                    pass
        if input_open:
            readable, _, _ = select.select([0], [], [], 0.05)
            if readable:
                try:
                    data = os.read(0, 4096)
                except BlockingIOError:
                    continue
                if not data:
                    input_open = False
                else:
                    # This channel has no launch/reconfiguration operations.
                    # Any input means cancel, so framing cannot extend a run.
                    request_stop(0, None)
        else:
            time.sleep(0.05)


if __name__ == "__main__":
    raise SystemExit(main())
