import os
import sys
import tempfile
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
_tmp = tempfile.mkdtemp(prefix="infrapath-test-")
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_tmp, 'test.db').as_posix()}"
# Stories are asserted from the dry-weather baseline; demo mode (rain on at reset) has its own test.
os.environ["INFRAPATH_DEMO"] = "0"


@pytest.fixture(scope="session")
def engine():
    from app.core import Engine

    e = Engine()
    e.reset()
    return e


@pytest.fixture()
def fresh(engine):
    engine.reset()
    return engine
