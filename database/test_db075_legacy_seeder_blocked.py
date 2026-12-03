"""DB075: legacy direct-write seeders must be hard-blocked."""
import importlib
import os
import sys
import types

import pytest

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

def _stub_firebase(monkeypatch):
    fake_retry = types.ModuleType("google.api_core.retry")

    class _Retry:
        def __init__(self, *a, **k):
            pass

        def __call__(self, fn):
            return fn

    fake_retry.Retry = _Retry
    fake_retry.if_exception_type = lambda *a, **k: None
    fake_api_core = types.ModuleType("google.api_core")
    fake_api_core.retry = fake_retry
    fake_google = types.ModuleType("google")
    fake_google.api_core = fake_api_core

    fake_admin = types.ModuleType("firebase_admin")
    fake_admin._apps = {}
    fake_admin.initialize_app = lambda *a, **k: None
    fake_credentials = types.ModuleType("firebase_admin.credentials")
    fake_credentials.Certificate = lambda *a, **k: object()
    fake_firestore = types.ModuleType("firebase_admin.firestore")
    fake_firestore.client = lambda *a, **k: object()
    fake_admin.credentials = fake_credentials
    fake_admin.firestore = fake_firestore

    for name, mod in {
        "google": fake_google,
        "google.api_core": fake_api_core,
        "google.api_core.retry": fake_retry,
        "firebase_admin": fake_admin,
        "firebase_admin.credentials": fake_credentials,
        "firebase_admin.firestore": fake_firestore,
    }.items():
        monkeypatch.setitem(sys.modules, name, mod)

def test_batch_seeder_is_blocked(monkeypatch, tmp_path):
    _stub_firebase(monkeypatch)
    module = importlib.import_module("database.seeding.batch_seeder")
    payload = tmp_path / "data.json"
    payload.write_text('[{"barcode": "123"}]', encoding="utf-8")
    with pytest.raises(RuntimeError, match="DB075"):
        module.BatchSeeder().seed_data(str(payload))

def test_seed_engine_is_blocked(monkeypatch, tmp_path):
    _stub_firebase(monkeypatch)
    module = importlib.import_module("database.seeding.seed_engine")
    payload = tmp_path / "data.json"
    payload.write_text('[{"barcode": "123"}]', encoding="utf-8")
    with pytest.raises(RuntimeError, match="DB075"):
        module.seed_batch(str(payload), dry_run=True)

@pytest.mark.parametrize(
    "relative",
    ["database/seeding/batch_seeder.py", "database/seeding/seed_engine.py"],
)
def test_legacy_scripts_keep_release_gate_tokens(relative):
    with open(os.path.join(REPO_ROOT, relative), encoding="utf-8") as f:
        source = f.read()
    assert "from database.seeding.data_contract import PRODUCTS_COLLECTION" in source
    assert ".collection(PRODUCTS_COLLECTION)" in source
    assert "seed_firestore.run" in source