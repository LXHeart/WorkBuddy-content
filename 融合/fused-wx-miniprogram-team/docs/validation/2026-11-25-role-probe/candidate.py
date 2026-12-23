class Restore:
    def __init__(self, protect=True):
        self.protect = protect

    def run(self, executor):
        statements = ["BEGIN", "CHECK_FOREIGN_REFERENCES", "DELETE_OWN_ROWS", "COMMIT"]
        if not self.protect:
            statements.remove("CHECK_FOREIGN_REFERENCES")
        try:
            executor(statements)
            return "DONE"
        except Exception:
            return "RESTORE_UNKNOWN_STOP"
