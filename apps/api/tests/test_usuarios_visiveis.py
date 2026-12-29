"""O admin só vê e altera os Usuários dos Escritórios que administra (ADR-0008 §5).

Spec: docs/specs/usuarios-e-escritorios-do-admin.md (Testing Decisions → Backend).
Visível: User com Vínculo num Escritório que o admin administra (responsável ou
Vínculo), mais o próprio admin. Os outros respondem como inexistentes (404).
"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlmodel import Session

from apps.api.src.main import app
from apps.api.src.models.auth import Role, User
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.auth import create_user

PW = "Adv#2026aa"
INEXISTENTE = "00000000-0000-0000-0000-0000000000ff"
FORA_DE_A = ["so_b", "solto", "admin_b", "membro_b"]
ACOES = [("PATCH", "desativar"), ("POST", "resetar-senha")]


def _escritorio(nome, cnpj, responsavel_id):
    return Escritorio(
        razao_social=f"{nome} Ltda", nome_fantasia=nome, cnpj=cnpj,
        endereco="Rua A, 100", telefone="(85) 3333-0001", email="a@a.com",
        responsavel_id=responsavel_id,
    )


@pytest.fixture()
def env(_isolated_db):
    """admin_a é o responsável de A1 e A2; admin_b, de B. Nenhum dos dois tem Vínculo:
    só ser o responsável já basta. membro_b é um admin com Vínculo em B."""
    engine = _isolated_db
    with Session(engine) as s:
        users = {
            nome: create_user(s, nome, f"Nome {nome}", role, PW)
            for nome, role in [
                ("so_a1", Role.ASSISTENTE), ("so_a2", Role.ASSISTENTE), ("dos_dois", Role.ASSISTENTE),
                ("so_b", Role.ASSISTENTE), ("solto", Role.ASSISTENTE),
                ("admin_a", Role.ADMIN), ("admin_b", Role.ADMIN), ("membro_b", Role.ADMIN),
            ]
        }
        ids = {nome: u.user_id for nome, u in users.items()}
        a1 = _escritorio("A1", "11.111.111/0001-11", ids["admin_a"])
        a2 = _escritorio("A2", "22.222.222/0001-22", ids["admin_a"])
        b = _escritorio("B", "33.333.333/0001-33", ids["admin_b"])
        s.add_all([a1, a2, b])
        s.flush()
        for nome, esc in [("so_a1", a1), ("so_a2", a2), ("dos_dois", a1), ("dos_dois", a2),
                          ("dos_dois", b), ("so_b", b), ("membro_b", b)]:
            s.add(VinculoEscritorio(user_id=ids[nome], escritorio_id=esc.escritorio_id, role="assistente"))
        ids["a1"] = a1.escritorio_id
        s.commit()
    try:
        yield TestClient(app), engine, ids
    finally:
        app.dependency_overrides.clear()


def _login(client, login):
    r = client.post("/auth/login", json={"login": login, "password": PW})
    assert r.status_code == 200
    return {"access_token": r.cookies.get("access_token")}


def _logins(client, como):
    r = client.get("/users", cookies=_login(client, como))
    assert r.status_code == 200
    return [u["login"] for u in r.json()["users"]]


def _vincular(engine, user_id, escritorio_id):
    with Session(engine) as s:
        s.add(VinculoEscritorio(user_id=user_id, escritorio_id=escritorio_id, role="assistente"))
        s.commit()


def _estado(engine, user_id):
    with Session(engine) as s:
        u = s.get(User, user_id)
        return u.ativo, u.senha_hash


# --- GET /users -----------------------------------------------------------

def test_responsavel_ve_os_seus_os_compartilhados_e_a_si_mesmo_por_login(env):
    client, _, _ = env
    assert _logins(client, "admin_a") == ["admin_a", "dos_dois", "so_a1", "so_a2"]


def test_admin_com_vinculo_sem_ser_responsavel_ve_os_usuarios_do_escritorio(env):
    client, _, _ = env
    assert _logins(client, "membro_b") == ["dos_dois", "membro_b", "so_b"]


def test_outro_admin_aparece_quando_vinculado_a_um_escritorio_meu(env):
    client, engine, ids = env
    _vincular(engine, ids["admin_b"], ids["a1"])
    assert "admin_b" in _logins(client, "admin_a")


def test_admin_sem_escritorio_ve_so_a_si_mesmo(env):
    client, engine, _ = env
    with Session(engine) as s:
        create_user(s, "admin_novo", "Admin Novo", Role.ADMIN, PW)
    assert _logins(client, "admin_novo") == ["admin_novo"]


def test_a_lista_nao_faz_uma_consulta_por_escritorio(env):
    client, engine, ids = env
    cookies = _login(client, "admin_a")
    consultas = []
    event.listen(engine, "before_cursor_execute", lambda *args: consultas.append(args[2]))

    client.get("/users", cookies=cookies)
    com_dois = len(consultas)
    with Session(engine) as s:
        s.add_all([_escritorio(f"X{i}", f"44.444.444/000{i}-44", ids["admin_a"]) for i in range(5)])
        s.commit()
    consultas.clear()
    client.get("/users", cookies=cookies)

    assert len(consultas) == com_dois


# --- PATCH /users/{id}/desativar e POST /users/{id}/resetar-senha ---------

@pytest.mark.parametrize("alvo", ["so_a2", "dos_dois"])
@pytest.mark.parametrize("metodo,acao", ACOES)
def test_acao_em_usuario_visivel_ou_compartilhado(env, metodo, acao, alvo):
    client, engine, ids = env
    antes = _estado(engine, ids[alvo])
    r = client.request(metodo, f"/users/{ids[alvo]}/{acao}", cookies=_login(client, "admin_a"))
    assert r.status_code == 200
    assert _estado(engine, ids[alvo]) != antes


@pytest.mark.parametrize("alvo", FORA_DE_A)
@pytest.mark.parametrize("metodo,acao", ACOES)
def test_acao_em_usuario_de_fora_responde_como_inexistente(env, metodo, acao, alvo):
    client, engine, ids = env
    cookies = _login(client, "admin_a")
    antes = _estado(engine, ids[alvo])
    r = client.request(metodo, f"/users/{ids[alvo]}/{acao}", cookies=cookies)
    inexistente = client.request(metodo, f"/users/{INEXISTENTE}/{acao}", cookies=cookies)
    assert (r.status_code, r.json()) == (404, {"detail": "usuario nao encontrado"})
    assert (inexistente.status_code, inexistente.json()) == (r.status_code, r.json())
    assert _estado(engine, ids[alvo]) == antes


@pytest.mark.parametrize("metodo,acao", ACOES)
def test_acao_com_id_malformado_responde_404(env, metodo, acao):
    client, _, _ = env
    r = client.request(metodo, f"/users/nao-e-uuid/{acao}", cookies=_login(client, "admin_a"))
    assert (r.status_code, r.json()) == (404, {"detail": "usuario nao encontrado"})


def test_ultimo_admin_ativo_continua_409(env):
    client, engine, ids = env
    with Session(engine) as s:
        for nome in ("admin_b", "membro_b"):
            s.get(User, ids[nome]).ativo = False
        s.commit()
    r = client.patch(f"/users/{ids['admin_a']}/desativar", cookies=_login(client, "admin_a"))
    assert (r.status_code, r.json()["detail"]) == (409, "ultimo admin ativo nao pode ser desativado")
    assert _estado(engine, ids["admin_a"])[0] is True
