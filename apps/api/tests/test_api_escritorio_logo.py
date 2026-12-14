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
from apps.api.src.services.object_storage import InMemoryObjectStore, StorageUnavailable, get_object_store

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


def test_jpeg_e_aceito_e_servido_como_image_jpeg(env):
    client, ids = env
    jpg = _image("JPEG")
    adm = _login(client, "admin@test")
    r = _upload(client, ids["e_a"], jpg, adm, filename="logo.jpg", content_type="image/jpeg")
    assert r.status_code == 200
    g = client.get(f"/escritorios/{ids['e_a']}/logo", cookies=adm)
    assert g.content == jpg
    assert g.headers["content-type"] == "image/jpeg"


def test_enviar_de_novo_substitui_o_logo(env):
    client, ids = env
    adm = _login(client, "admin@test")
    _upload(client, ids["e_a"], _image("PNG"), adm)
    novo = _image("PNG", size=(16, 4))
    _upload(client, ids["e_a"], novo, adm)
    assert client.get(f"/escritorios/{ids['e_a']}/logo", cookies=adm).content == novo


def test_arquivo_renomeado_que_nao_e_imagem_e_recusado_com_422(env):
    client, ids = env
    adm = _login(client, "admin@test")
    r = _upload(client, ids["e_a"], b"MZ\x90\x00 isto e um executavel", adm)
    assert r.status_code == 422
    assert r.json()["detail"] == "logo deve ser PNG ou JPEG"
    assert client.get(f"/escritorios/{ids['e_a']}", cookies=adm).json()["escritorio"]["logo_url"] is None


def test_imagem_que_nao_e_png_nem_jpeg_e_recusada_com_422(env):
    client, ids = env
    r = _upload(client, ids["e_a"], _image("GIF"), _login(client, "admin@test"), filename="logo.png")
    assert r.status_code == 422


def test_logo_acima_de_2_mb_e_recusado_com_413(env):
    client, ids = env
    grande = _image("PNG") + b"\x00" * (2 * 1024 * 1024)
    r = _upload(client, ids["e_a"], grande, _login(client, "admin@test"))
    assert r.status_code == 413
    assert r.json()["detail"] == "logo excede 2 MB"


def test_envio_para_escritorio_inexistente_responde_404(env):
    client, _ = env
    r = _upload(client, "00000000-0000-0000-0000-00000000dead", _image("PNG"), _login(client, "admin@test"))
    assert r.status_code == 404


@pytest.mark.parametrize("login", ["adv-a@test", "ass-a@test"])
def test_so_admin_envia_ou_remove_logo(env, login):
    client, ids = env
    cookies = _login(client, login)
    assert _upload(client, ids["e_a"], _image("PNG"), cookies).status_code == 403
    assert client.delete(f"/escritorios/{ids['e_a']}/logo", cookies=cookies).status_code == 403


def test_assistente_membro_le_o_logo(env):
    client, ids = env
    png = _image("PNG")
    _upload(client, ids["e_a"], png, _login(client, "admin@test"))
    g = client.get(f"/escritorios/{ids['e_a']}/logo", cookies=_login(client, "ass-a@test"))
    assert g.status_code == 200
    assert g.content == png


def test_membro_de_outro_escritorio_recebe_404(env):
    client, ids = env
    _upload(client, ids["e_a"], _image("PNG"), _login(client, "admin@test"))
    g = client.get(f"/escritorios/{ids['e_a']}/logo", cookies=_login(client, "adv-b@test"))
    assert g.status_code == 404


def test_escritorio_sem_logo_responde_404_e_logo_url_nulo(env):
    client, ids = env
    adm = _login(client, "admin@test")
    assert client.get(f"/escritorios/{ids['e_a']}/logo", cookies=adm).status_code == 404
    assert client.get(f"/escritorios/{ids['e_a']}", cookies=adm).json()["escritorio"]["logo_url"] is None


def test_logo_de_um_escritorio_nao_muda_o_de_outro(env):
    client, ids = env
    adm = _login(client, "admin@test")
    png_a, png_b = _image("PNG", size=(3, 3)), _image("PNG", size=(5, 5))
    _upload(client, ids["e_a"], png_a, adm)
    _upload(client, ids["e_b"], png_b, adm)
    assert client.get(f"/escritorios/{ids['e_a']}/logo", cookies=adm).content == png_a
    assert client.get(f"/escritorios/{ids['e_b']}/logo", cookies=adm).content == png_b


def test_remover_logo_e_idempotente(env):
    client, ids = env
    adm = _login(client, "admin@test")
    _upload(client, ids["e_a"], _image("PNG"), adm)
    r = client.delete(f"/escritorios/{ids['e_a']}/logo", cookies=adm)
    assert r.status_code == 200
    assert r.json()["escritorio"]["logo_url"] is None
    assert client.get(f"/escritorios/{ids['e_a']}/logo", cookies=adm).status_code == 404
    assert client.delete(f"/escritorios/{ids['e_a']}/logo", cookies=adm).status_code == 200


def test_remover_logo_de_escritorio_inexistente_responde_404(env):
    client, _ = env
    r = client.delete("/escritorios/00000000-0000-0000-0000-00000000dead/logo", cookies=_login(client, "admin@test"))
    assert r.status_code == 404


def test_resposta_nunca_expoe_a_chave_do_objeto(env):
    client, ids = env
    r = _upload(client, ids["e_a"], _image("PNG"), _login(client, "admin@test"))
    assert "logo" not in r.json()["escritorio"]


def _payload_json(ids):
    return {
        "razao_social": "Escritório A Ltda", "nome_fantasia": "Escritório A Novo",
        "cnpj": "11.111.111/0001-11", "endereco": "Rua A, 100", "responsavel_id": ids["adm"],
    }


def test_put_json_mantem_o_logo(env):
    client, ids = env
    adm = _login(client, "admin@test")
    png = _image("PNG")
    _upload(client, ids["e_a"], png, adm)
    r = client.put(f"/escritorios/{ids['e_a']}", json=_payload_json(ids), cookies=adm)
    assert r.status_code == 200
    assert r.json()["escritorio"]["logo_url"] == f"/escritorios/{ids['e_a']}/logo"
    assert client.get(f"/escritorios/{ids['e_a']}/logo", cookies=adm).content == png


def test_logo_no_corpo_json_e_rejeitado(env):
    client, ids = env
    payload = {**_payload_json(ids), "logo": "escritorios/x/logo"}
    r = client.put(f"/escritorios/{ids['e_a']}", json=payload, cookies=_login(client, "admin@test"))
    assert r.status_code == 422


def test_apagar_escritorio_apaga_o_logo_do_armazenamento(env, store):
    client, ids = env
    adm = _login(client, "admin@test")
    _upload(client, ids["e_a"], _image("PNG"), adm)
    assert client.delete(f"/escritorios/{ids['e_a']}", cookies=adm).status_code == 200
    assert store.objects == {}


class _StoreForaDoAr:
    def put(self, key, data, content_type):
        raise StorageUnavailable("fora do ar")

    def get(self, key):
        raise StorageUnavailable("fora do ar")

    def delete(self, key):
        raise StorageUnavailable("fora do ar")


@pytest.fixture()
def storage_down(env, store):
    client, ids = env
    adm = _login(client, "admin@test")
    _upload(client, ids["e_a"], _image("PNG"), adm)
    app.dependency_overrides[get_object_store] = lambda: _StoreForaDoAr()
    return client, ids, adm


def test_storage_fora_do_ar_logo_responde_503(storage_down):
    client, ids, adm = storage_down
    for r in (
        _upload(client, ids["e_a"], _image("PNG"), adm),
        client.get(f"/escritorios/{ids['e_a']}/logo", cookies=adm),
        client.delete(f"/escritorios/{ids['e_a']}/logo", cookies=adm),
    ):
        assert r.status_code == 503
        assert r.json()["detail"] == "armazenamento indisponivel"


def test_storage_fora_do_ar_escritorio_ainda_e_apagado(storage_down):
    client, ids, adm = storage_down
    assert client.delete(f"/escritorios/{ids['e_a']}", cookies=adm).status_code == 200
    assert client.get(f"/escritorios/{ids['e_a']}", cookies=adm).status_code == 404


def test_api_sem_storage_configurado_responde_503(env, monkeypatch):
    from apps.api.src.services import object_storage

    client, ids = env
    monkeypatch.delenv("S3_ENDPOINT_URL", raising=False)
    monkeypatch.setattr(object_storage, "_store", None)
    app.dependency_overrides.pop(get_object_store)
    r = _upload(client, ids["e_a"], _image("PNG"), _login(client, "admin@test"))
    assert r.status_code == 503
