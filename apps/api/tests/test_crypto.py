"""Issue 03 — helper único de cifra/decifra AES-256-GCM (ADR-0009)."""
import base64
import os

import pytest

TEST_KEY = base64.b64encode(b"k" * 32).decode()


@pytest.fixture()
def crypto(monkeypatch):
    monkeypatch.setenv("APP_CRYPTO_KEY", TEST_KEY)
    import importlib
    import apps.api.src.services.crypto as mod
    importlib.reload(mod)
    return mod


class TestCrypto:
    def test_roundtrip(self, crypto):
        token = crypto.encrypt("411.133.456-70")
        assert token != "411.133.456-70"
        assert crypto.decrypt(token) == "411.133.456-70"

    def test_ciphertexts_are_random(self, crypto):
        a, b = crypto.encrypt("x"), crypto.encrypt("x")
        assert a != b

    def test_is_encrypted(self, crypto):
        assert crypto.is_encrypted(crypto.encrypt("abc"))
        assert not crypto.is_encrypted("411.133.456-70")

    def test_decrypt_plaintext_raises(self, crypto):
        with pytest.raises(Exception):
            crypto.decrypt("411.133.456-70")

    def test_missing_key_fails_fast(self, monkeypatch):
        monkeypatch.delenv("APP_CRYPTO_KEY", raising=False)
        import importlib
        import apps.api.src.services.crypto as mod
        importlib.reload(mod)
        with pytest.raises(RuntimeError):
            mod.encrypt("x")
        # restaurar módulo com chave para não vazar estado entre testes
        monkeypatch.setenv("APP_CRYPTO_KEY", TEST_KEY)
        importlib.reload(mod)
