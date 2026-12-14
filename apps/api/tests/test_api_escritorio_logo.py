"""Logo do Escritório (spec escritorio-logo-e-textos-de-relatorio, ticket 05).

Seam 1 (HTTP) com o armazenamento de objetos trocado por um fake em memória
(Seam 2) via `app.dependency_overrides`: nenhum SeaweedFS é necessário.
Usuários logados de verdade (cookies), vínculos persistidos (ADR-0008).
"""
import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlmodel import Session

from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.models.auth import Role
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.auth import create_user
from apps.api.src.services.object_storage import InMemoryObjectStore, get_object_store

PW = "Adv#2026aa"


def _image(fmt: str, size=(8, 8)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, (200, 30, 30)).save(buf, format=fmt)
    return buf.getvalue()


def _login(client, login):
    r = client.post("/auth/login", json={"login": login, "password": PW})
    assert r.status_code == 200
    return {"access_token": r.cookies.get("access_token")}


@pytest.fixture()
def store():
    fake = InMemoryObjectStore()
    app.dependency_overrides[get_object_store] = lambda: fake
    return fake


@pytest.fixture()
def env(store):
    with Session(database.engine) as s:
        adm = create_user(s, "admin@test", "Administrador", Role.ADMIN, PW)
        adv_a = create_user(s, "adv-a@test", "Advogado A", Role.ADVOGADO, PW)
        ass_a = create_user(s, "ass-a@test", "Assistente A", Role.ASSISTENTE, PW)
        adv_b = create_user(s, "adv-b@test", "Advogado B", Role.ADVOGADO, PW)
        e_a = Escritorio(
            razao_social="Escritório A Ltda", nome_fantasia="Escritório A",
            cnpj="11.111.111/0001-11", endereco="Rua A, 100", responsavel_id=adm.user_id,
        )
        e_b = Escritorio(
            razao_social="Escritório B Ltda", nome_fantasia="Escritório B",
            cnpj="22.222.222/0001-22", endereco="Rua B, 200", responsavel_id=adm.user_id,
        )
        s.add_all([e_a, e_b])
        s.flush()
        for u, e, papel in ((adv_a, e_a, "advogado"), (ass_a, e_a, "assistente"), (adv_b, e_b, "advogado")):
            s.add(VinculoEscritorio(user_id=u.user_id, escritorio_id=e.escritorio_id, role=papel))
        s.commit()
        ids = {"e_a": str(e_a.escritorio_id), "e_b": str(e_b.escritorio_id), "adm": str(adm.user_id)}
    return TestClient(app), ids


def _upload(client, escritorio_id, data, cookies, filename="logo.png", content_type="image/png"):
    return client.put(
        f"/escritorios/{escritorio_id}/logo",
        files={"arquivo": (filename, data, content_type)},
        cookies=cookies,
    )


def test_admin_envia_png_e_membro_le_os_mesmos_bytes(env):
    client, ids = env
    png = _image("PNG")
    r = _upload(client, ids["e_a"], png, _login(client, "admin@test"))
    assert r.status_code == 200
    assert r.json()["escritorio"]["logo_url"] == f"/escritorios/{ids['e_a']}/logo"

    g = client.get(f"/escritorios/{ids['e_a']}/logo", cookies=_login(client, "adv-a@test"))
    assert g.status_code == 200
    assert g.content == png
    assert g.headers["content-type"] == "image/png"
    assert g.headers["cache-control"] == "private, no-cache"
