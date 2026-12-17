"""Escritório ativo pelo parâmetro `escritorio_id` (spec unificar-paginas, ticket 01; ADR-0008).

Seam: a API HTTP pelo `TestClient`, com login e Vínculos reais. Ana tem Vínculo em
A (mais antigo, `advogado`) e em B (`assistente`); C existe, mas sem Vínculo dela.
Os registros de A e de B são criados por usuários de um Escritório só, sem o
parâmetro, e cada Escritório tem nomes próprios para denunciar vazamento.
"""
import io
import re
from datetime import datetime, timezone
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader
from sqlmodel import Session, select

from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.models.audit import LogsAcesso
from apps.api.src.models.auth import Role, User
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.auth import hash_password

PW = "Adv#2026aa"
PW_HASH = hash_password(PW)  # bcrypt é lento: um hash só para todos os usuários
SEM_VINCULO = {"detail": "sem vínculo com o escritório"}
ENDERECO = {"logradouro": "Rua das Flores", "numero": "45", "bairro": "Aldeota",
            "cidade": "Fortaleza", "uf": "CE", "cep": "60010-000"}


def _cliente(nome):
    return {"nome_completo": nome, "cpf": "411.133.456-70", "endereco": ENDERECO,
            "estado_civil": "Solteiro"}


def _reclamado(nome):
    return {"tipo": "pf", "cpf": "529.982.247-25", "nome": nome, "endereco": ENDERECO}


def _processo(partes, observacao):
    return {"id_cliente": partes.cliente, "id_reclamado": partes.reclamado,
            "data_autua": "2026-11-09", "id_area": "Trabalhista", "id_rito": "Ordinario",
            "observacao": observacao}


def _movimento(processo_id, descricao):
    return {"processo_id": processo_id, "data_movimento": "2026-11-10",
            "tipo": "Petição", "descricao": descricao}


class Api:
    """Cliente HTTP de um usuário logado; `escritorio` vira o parâmetro `escritorio_id`."""

    def __init__(self, login):
        self._client = TestClient(app)
        r = self._client.post("/auth/login", json={"login": login, "password": PW})
        assert r.status_code == 200, r.text
        self.cookies = {"access_token": r.cookies.get("access_token")}

    def __call__(self, method, path, escritorio=None, params=None, **kwargs):
        params = dict(params or {})
        if escritorio is not None:
            params["escritorio_id"] = escritorio
        return self._client.request(method, path, params=params, cookies=self.cookies, **kwargs)


def _semear_registros(api, sufixo):
    """Um Cliente, um Reclamado, um Processo e um Movimento no Escritório do usuário."""
    ids = SimpleNamespace()

    def criar(path, chave, corpo):
        r = api("POST", path, json=corpo)
        assert r.status_code == 201, r.text
        return r.json()[chave]["id"]

    ids.cliente = criar("/clientes", "cliente", _cliente(f"Cliente {sufixo}"))
    ids.reclamado = criar("/reclamados", "reclamado", _reclamado(f"Reclamado {sufixo}"))
    ids.processo = criar("/processos", "processo", _processo(ids, f"Processo {sufixo}"))
    ids.movimento = criar("/movimentos", "movimento", _movimento(ids.processo, f"Movimento {sufixo}"))
    return ids


@pytest.fixture
def mundo():
    with Session(database.engine) as s:
        admin, ana, so_a, so_b = (
            User(login=login, nome=login, role=role, senha_hash=PW_HASH, oab_uf="RN", oab_numero="1.851")
            for login, role in (("admin@test", Role.ADMIN), ("ana@test", Role.ADVOGADO),
                                ("so-a@test", Role.ADVOGADO), ("so-b@test", Role.ADVOGADO))
        )
        s.add_all([admin, ana, so_a, so_b])
        s.flush()
        a, b, c = (
            Escritorio(
                razao_social=f"Escritório {nome} Ltda", nome_fantasia=f"Escritório {nome}",
                cnpj="11.111.111/0001-11", endereco=f"Rua {nome}, 1", telefone="(85) 3333-0001",
                email="contato@escritorio.test", responsavel_id=admin.user_id,
            )
            for nome in ("Alfa", "Beta", "Gama")
        )
        s.add_all([a, b, c])
        s.flush()
        # B é gravado antes de A: "mais antigo" é por `created_at`, não pela ordem de inserção.
        for user, escritorio, papel, mes in (
            (ana, b, "assistente", 6), (ana, a, "advogado", 1),
            (so_a, a, "advogado", 1), (so_b, b, "advogado", 1),
        ):
            s.add(VinculoEscritorio(
                user_id=user.user_id, escritorio_id=escritorio.escritorio_id, role=papel,
                created_at=datetime(2026, mes, 1, tzinfo=timezone.utc),
            ))
        s.commit()
        m = SimpleNamespace(
            a=str(a.escritorio_id), b=str(b.escritorio_id), c=str(c.escritorio_id),
        )
    m.so_a, m.so_b = Api("so-a@test"), Api("so-b@test")
    m.de_a, m.de_b = _semear_registros(m.so_a, "Alfa"), _semear_registros(m.so_b, "Beta")
    m.ana = Api("ana@test")
    return m


LISTAS = ["clientes", "reclamados", "processos", "movimentos"]


def _texto_pdf(r):
    assert r.status_code == 200, r.text
    return " ".join(p.extract_text() for p in PdfReader(io.BytesIO(r.content)).pages)


# --- Com `escritorio_id=B` -----------------------------------------------------


@pytest.mark.parametrize("lista", LISTAS)
def test_lista_so_traz_registros_do_escritorio_do_parametro(mundo, lista):
    r = mundo.ana("GET", f"/{lista}", mundo.b)

    assert r.status_code == 200
    assert r.json()["total"] == 1
    assert len(r.json()[lista]) == 1
    assert "Beta" in r.text and "Alfa" not in r.text


@pytest.mark.parametrize("lista", LISTAS)
def test_total_conta_so_o_escritorio_do_parametro(mundo, lista):
    mundo.so_b("POST", "/clientes", json=_cliente("Segundo Beta"))
    esperado = 2 if lista == "clientes" else 1

    r = mundo.ana("GET", f"/{lista}", mundo.b, params={"limit": 0})

    assert r.status_code == 200
    assert (r.json()[lista], r.json()["total"]) == ([], esperado)


CADASTROS = ["cliente", "reclamado", "processo"]


@pytest.mark.parametrize("cadastro", CADASTROS)
def test_consulta_le_registro_de_b_e_nao_acha_o_de_a(mundo, cadastro):
    de_b = mundo.ana("GET", f"/{cadastro}s/{getattr(mundo.de_b, cadastro)}", mundo.b)
    de_a = mundo.ana("GET", f"/{cadastro}s/{getattr(mundo.de_a, cadastro)}", mundo.b)

    assert de_b.status_code == 200 and "Beta" in de_b.text
    assert de_a.status_code == 404 and "Alfa" not in de_a.text


def test_registros_criados_com_o_parametro_ficam_em_b(mundo):
    novos = _semear_registros(
        lambda method, path, **kw: mundo.ana(method, path, mundo.b, **kw), "Novo",
    )

    for lista in LISTAS:
        assert "Novo" in mundo.so_b("GET", f"/{lista}").text
        assert "Novo" not in mundo.so_a("GET", f"/{lista}").text
    assert mundo.so_b("GET", f"/processos/{novos.processo}").status_code == 200


def test_processo_e_movimento_em_b_nao_aceitam_registros_de_a(mundo):
    processo = mundo.ana("POST", "/processos", mundo.b, json=_processo(mundo.de_a, "Novo"))
    movimento = mundo.ana("POST", "/movimentos", mundo.b, json=_movimento(mundo.de_a.processo, "Novo"))

    assert processo.status_code == 422
    assert movimento.status_code == 404
    assert "Novo" not in mundo.so_a("GET", "/movimentos").text


def _corpo_alterado(cadastro, partes):
    if cadastro == "cliente":
        return _cliente("Nome Alterado")
    if cadastro == "reclamado":
        return _reclamado("Nome Alterado")
    return {**_processo(partes, "Nome Alterado"), "valor_causa": "10.00"}


@pytest.mark.parametrize("cadastro", CADASTROS)
def test_alteracao_so_alcanca_registro_de_b(mundo, cadastro):
    path_a = f"/{cadastro}s/{getattr(mundo.de_a, cadastro)}"
    path_b = f"/{cadastro}s/{getattr(mundo.de_b, cadastro)}"

    de_b = mundo.ana("PUT", path_b, mundo.b, json=_corpo_alterado(cadastro, mundo.de_b))
    de_a = mundo.ana("PUT", path_a, mundo.b, json=_corpo_alterado(cadastro, mundo.de_a))

    assert de_b.status_code == 200, de_b.text
    assert de_a.status_code == 404
    assert "Nome Alterado" in mundo.so_b("GET", path_b).text
    assert "Nome Alterado" not in mundo.so_a("GET", path_a).text


@pytest.mark.parametrize("cadastro", CADASTROS)
def test_exclusao_so_alcanca_registro_de_b(mundo, cadastro):
    novos_a, novos_b = _partes_sem_processo(mundo.so_a), _partes_sem_processo(mundo.so_b)
    if cadastro == "processo":
        novos_a, novos_b = mundo.de_a, mundo.de_b
    path_a = f"/{cadastro}s/{getattr(novos_a, cadastro)}"
    path_b = f"/{cadastro}s/{getattr(novos_b, cadastro)}"

    assert mundo.ana("DELETE", path_a, mundo.b).status_code == 404
    assert mundo.ana("DELETE", path_b, mundo.b).status_code == 200
    assert mundo.so_a("GET", path_a).status_code == 200
    assert mundo.so_b("GET", path_b).status_code == 404


def _partes_sem_processo(api):
    return SimpleNamespace(
        cliente=api("POST", "/clientes", json=_cliente("Avulso")).json()["cliente"]["id"],
        reclamado=api("POST", "/reclamados", json=_reclamado("Avulso")).json()["reclamado"]["id"],
    )


def test_pdf_sai_com_dados_e_timbre_de_b(mundo):
    texto = _texto_pdf(mundo.ana("GET", f"/reports/hipossufencia/{mundo.de_b.cliente}", mundo.b))
    assert "Cliente Beta" in texto and "Rua Beta" in texto
    assert "Alfa" not in texto

    r = mundo.ana("GET", f"/reports/hipossufencia/{mundo.de_a.cliente}", mundo.b)
    assert r.status_code == 404


# --- Sem o parâmetro -----------------------------------------------------------


@pytest.mark.parametrize("cookie_antigo", [False, True], ids=["sem-cookie", "cookie-antigo"])
def test_sem_parametro_tudo_usa_o_vinculo_mais_antigo(mundo, cookie_antigo):
    if cookie_antigo:  # sobrou no navegador, apontando para B: é ignorado
        mundo.ana.cookies["active_escritorio_id"] = mundo.b

    for lista in LISTAS:
        r = mundo.ana("GET", f"/{lista}")
        assert r.status_code == 200 and r.json()["total"] == 1
        assert mundo.ana("GET", f"/{lista}", params={"limit": 0}).json()["total"] == 1
        assert "Beta" not in r.text
    assert mundo.ana("GET", f"/clientes/{mundo.de_a.cliente}").status_code == 200
    assert mundo.ana("GET", f"/clientes/{mundo.de_b.cliente}").status_code == 404
    assert "Cliente Alfa" in _texto_pdf(mundo.ana("GET", f"/reports/hipossufencia/{mundo.de_a.cliente}"))
    assert mundo.ana("GET", "/me").json()["escritorio_id"] == mundo.a

    _semear_registros(mundo.ana, "Novo")
    assert "Novo" in mundo.so_a("GET", "/clientes").text
    assert "Novo" not in mundo.so_b("GET", "/clientes").text


def test_rota_de_ativacao_nao_existe_mais(mundo):
    r = mundo.ana("POST", f"/escritorios/{mundo.b}/ativar")

    assert r.status_code == 404
    assert r.json() == {"detail": "Not Found"}


# --- `escritorio_id` sem Vínculo, desconhecido ou malformado --------------------

RECUSADOS = {
    "sem-vinculo": lambda m: m.c,
    "desconhecido": lambda m: str(uuid4()),
    "malformado": lambda m: "nao-e-uuid",
    "vazio": lambda m: "",
}


@pytest.fixture(params=RECUSADOS.values(), ids=RECUSADOS.keys())
def recusado(request, mundo):
    return request.param(mundo)


def _rotas_de_negocio(de):
    """(método, caminho) de toda rota de negócio, com os ids dos registros `de`."""
    prefixos = {"clientes": de.cliente, "reclamados": de.reclamado,
                "processos": de.processo, "movimentos": de.movimento}
    rotas = []
    for rota in app.routes:
        raiz = rota.path.split("/")[1]
        if raiz not in prefixos and raiz != "reports":
            continue
        ids = {"id": prefixos.get(raiz), "id_cliente": de.cliente,
               "id_reclamado": de.reclamado, "id_processo": de.processo}
        caminho = re.sub(r"\{(\w+)\}", lambda m: ids[m[1]], rota.path)
        rotas += [(metodo, caminho) for metodo in sorted(rota.methods - {"HEAD", "OPTIONS"})]
    return rotas


def test_toda_rota_de_negocio_responde_o_mesmo_403(mundo, recusado):
    rotas = _rotas_de_negocio(mundo.de_a)
    assert len(rotas) >= 25  # 17 de cadastro + relatórios

    for metodo, caminho in rotas:
        r = mundo.ana(metodo, caminho, recusado)
        assert (r.status_code, r.json()) == (403, SEM_VINCULO), f"{metodo} {caminho}"


def test_recusa_nao_grava_nada(mundo, recusado):
    antes = [api("GET", f"/{lista}").json() for api in (mundo.so_a, mundo.so_b) for lista in LISTAS]

    respostas = [
        mundo.ana("POST", "/clientes", recusado, json=_cliente("Novo")),
        mundo.ana("POST", "/reclamados", recusado, json=_reclamado("Novo")),
        mundo.ana("POST", "/processos", recusado, json=_processo(mundo.de_a, "Novo")),
        mundo.ana("POST", "/movimentos", recusado, json=_movimento(mundo.de_a.processo, "Novo")),
    ]
    for cadastro in CADASTROS:
        path = f"/{cadastro}s/{getattr(mundo.de_a, cadastro)}"
        respostas.append(mundo.ana("PUT", path, recusado, json=_corpo_alterado(cadastro, mundo.de_a)))
        respostas.append(mundo.ana("DELETE", path, recusado))

    assert {r.status_code for r in respostas} == {403}
    depois = [api("GET", f"/{lista}").json() for api in (mundo.so_a, mundo.so_b) for lista in LISTAS]
    assert depois == antes


def test_me_segue_o_parametro(mundo):
    assert mundo.ana("GET", "/me", mundo.b).json()["escritorio_id"] == mundo.b


def test_me_sem_escritorio_ativo_na_recusa(mundo, recusado):
    r = mundo.ana("GET", "/me", recusado)

    assert r.status_code == 200
    assert r.json()["escritorio_id"] is None


def test_admin_so_responsavel_nao_ativa_o_escritorio(mundo):
    admin = Api("admin@test")  # responsável por A, B e C, sem Vínculo

    r = admin("GET", "/clientes", mundo.a)

    assert (r.status_code, r.json()) == (403, SEM_VINCULO)


def test_rotas_globais_de_admin_nao_dependem_do_parametro(mundo, recusado):
    admin = Api("admin@test")

    for path in ("/users", "/escritorios", f"/escritorios/{mundo.a}",
                 f"/vinculos/escritorio/{mundo.a}", "/vinculos/me", "/admin/logs_acesso"):
        assert admin("GET", path, recusado).status_code == 200, path


# --- Papel no Escritório ativo: Ana é `advogado` em A e `assistente` em B -------


@pytest.mark.parametrize("documento", ["procuracao", "contrato"])
def test_procuracao_e_contrato_seguem_o_papel_no_escritorio_do_parametro(mundo, documento):
    def gerar(de, escritorio):
        return mundo.ana("GET", f"/reports/{documento}/{de.cliente}", escritorio,
                         params={"id_processo": de.processo})

    assert "Cliente Alfa" in _texto_pdf(gerar(mundo.de_a, mundo.a))
    recusa = gerar(mundo.de_b, mundo.b)
    assert recusa.status_code == 403
    assert recusa.json()["detail"].startswith("apenas advogados vinculados ao escritório")


# --- Auditoria -----------------------------------------------------------------


def _auditoria(path):
    with Session(database.engine) as s:
        rows = s.exec(select(LogsAcesso).where(LogsAcesso.path == path)).all()
        return [(row.escritorio_id, row.status_code) for row in rows]


def test_auditoria_registra_o_escritorio_usado(mundo):
    path_a, path_b = f"/processos/{mundo.de_a.processo}", f"/processos/{mundo.de_b.processo}"

    mundo.ana("GET", path_a)
    mundo.ana("GET", path_b, mundo.b)

    assert _auditoria(path_a) == [(mundo.a, 200)]
    assert _auditoria(path_b) == [(mundo.b, 200)]


def test_auditoria_de_recusa_fica_sem_escritorio(mundo, recusado):
    path = f"/processos/{mundo.de_a.processo}"

    mundo.ana("GET", path, recusado)

    assert _auditoria(path) == [(None, 403)]


def test_auditoria_de_valor_da_causa_registra_o_escritorio_usado(mundo):
    path = f"/processos/{mundo.de_b.processo}"

    r = mundo.ana("PUT", path, mundo.b, json=_corpo_alterado("processo", mundo.de_b))

    assert r.status_code == 200
    assert _auditoria(path) == [(mundo.b, 200), (mundo.b, 200)]  # PUT_VALOR_CAUSA e o middleware
