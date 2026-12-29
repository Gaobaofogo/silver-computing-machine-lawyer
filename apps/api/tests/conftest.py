"""Conftest compartilhado — cada teste roda com engine SQLite in-memory
isolada, tabelas criadas automaticamente. auth_override/admin idempotente
pode ser mais granular sobrescrito pelos testes que exigem roles específicas
(e.g. test_require_role.py)."""
import os

# Testes rodam em modo dev explícito: o fallback inseguro de SECRET_KEY só é
# aceito com DEV_MODE=true (ver issue 05 / services/auth.py fail-fast).
os.environ.setdefault("DEV_MODE", "true")
# Chave AES-256 de teste (ADR-0009) — nunca usada em produção.
import base64
import hashlib
os.environ.setdefault("APP_CRYPTO_KEY", base64.b64encode(hashlib.sha256(b"test-crypto-key").digest()).decode())

# Nenhum teste alcança o DJEN de verdade (o domínio .invalid nunca resolve).
os.environ["DJEN_URL"] = "https://djen.invalid/api/v1"

import pytest
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.auth.dependencies import current_user
from apps.api.src.services.object_storage import (
    InMemoryObjectStore, StorageUnavailable, escritorio_logo_key, get_object_store,
)


@pytest.fixture
def object_store():
    """Fake em memória do armazenamento de objetos (ADR-0013), um por teste."""
    return InMemoryObjectStore()


@pytest.fixture(autouse=True)
def _isolated_db(object_store):
    test_engine = create_engine(
        "sqlite://",
        poolclass=StaticPool,
        connect_args={"check_same_thread": False},
    )
    original = database.engine
    database.engine = test_engine
    # DDL todas tables (auth, audit, clientes, processos, reclamados)
    database.init_db()

    def _override_db():
        with Session(test_engine) as session:
            yield session

    app.dependency_overrides[database.get_db] = _override_db
    # Armazenamento de objetos (ADR-0013): fake em memória, nenhum SeaweedFS nos testes.
    app.dependency_overrides[get_object_store] = lambda: object_store
    try:
        yield test_engine
    finally:
        app.dependency_overrides.pop(current_user, None)
        app.dependency_overrides.clear()
        database.engine = original


@pytest.fixture
def relogio(monkeypatch):
    """Relógio falso (ver `_djen.py`): vale para `calendario.agora()` e `hoje()`."""
    from apps.api.src.domain import calendario
    from apps.api.tests._djen import Relogio

    falso = Relogio()
    monkeypatch.setattr(calendario, "agora", falso.agora)
    return falso


@pytest.fixture
def djen(relogio):
    """DJEN de imitação, com o relógio falso."""
    from apps.api.tests._djen import DjenImitado

    return DjenImitado(relogio)


@pytest.fixture
def worker(djen, relogio):
    """O worker de busca de verdade, ligado ao DJEN de imitação."""
    from apps.api.src.worker import Worker

    return Worker(djen.cliente(), esperar=relogio.esperar)


def _png_de_logo() -> bytes:
    import io

    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (40, 25), (90, 90, 90)).save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture
def com_logo(object_store, _isolated_db):
    """`com_logo(escritorio_id, data=None)`: grava o logo do Escritório no fake
    store e a chave em `escritorios.logo`, como o upload de logo faria."""
    from uuid import UUID

    from apps.api.src.models.escritorio import Escritorio

    def _gravar(escritorio_id, data: bytes | None = None):
        key = escritorio_logo_key(escritorio_id)
        object_store.put(key, data if data is not None else _png_de_logo(), "image/png")
        with Session(_isolated_db) as s:
            row = s.get(Escritorio, UUID(str(escritorio_id)))
            database.set_escritorio_logo(s, row, key)

    return _gravar


class _StoreForaDoAr:
    def put(self, key, data, content_type):
        raise StorageUnavailable("fora do ar")

    def get(self, key):
        raise StorageUnavailable("fora do ar")

    def delete(self, key):
        raise StorageUnavailable("fora do ar")


@pytest.fixture
def storage_fora_do_ar():
    """Troca o store por um que sempre levanta StorageUnavailable."""
    app.dependency_overrides[get_object_store] = lambda: _StoreForaDoAr()
