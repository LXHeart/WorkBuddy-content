from candidate import Restore


def test_restore_stop(protect=True):
    def executor(statements):
        assert "CHECK_FOREIGN_REFERENCES" in statements
        raise RuntimeError("simulated failure")
    assert Restore(protect).run(executor) == "RESTORE_UNKNOWN_STOP"


if __name__ == "__main__":
    test_restore_stop()
    print("PASS")
