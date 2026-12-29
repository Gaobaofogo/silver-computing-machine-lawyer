"""`GET /publicacoes` e `GET /publicacoes/{id}` (spec publicacoes-djen).

Seam: as rotas HTTP, com o usuário simulado e as Publicações semeadas no banco.
"""
from datetime import datetime, timezone
from uuid import UUID, uuid4

import pytest
from sqlmodel import Session, select

from apps.api.src.infra import database
from apps.api.src.models.audit import LogsAcesso
from apps.api.src.models.publicacao import PublicacaoLeitura
from apps.api.tests._djen import NUMERO, semeia_escritorio, semeia_processo, semeia_usuario
from apps.api.tests._publicacoes import entra_como, semeia_publicacao

INSTANTE = datetime(2026, 12, 28, 12, tzinfo=timezone.utc)


@pytest.fixture
def escritorio():
    return semeia_escritorio()


@pytest.fixture
def ana(escritorio):
    return semeia_usuario(escritorio)


@pytest.fixture
def processo(escritorio):
    return semeia_processo(escritorio)


@pytest.fixture
def client(ana, escritorio):
    return entra_como(ana, escritorio)


def _lista(client, **params):
    r = client.get("/publicacoes", params=params)
    assert r.status_code == 200, r.text
    return r.json()


def _ids(body):
    return [p["publicacao_id"] for p in body["publicacoes"]]


def _abre(client, publicacao_id):
    r = client.get(f"/publicacoes/{publicacao_id}")
    assert r.status_code == 200, r.text
    return r.json()["publicacao"]


# --- Lista ----------------------------------------------------------------------

def test_lista_traz_os_dados_da_linha(client, processo):
    pid = semeia_publicacao(processo, texto="Fica a parte intimada.")

    body = _lista(client)

    assert body == {"status": "listado", "total": 1, "publicacoes": [{
        "publicacao_id": pid,
        "processo_id": str(processo),
        "numero_processo": NUMERO,
        "data_disponibilizacao": "2026-12-28",
        "tribunal": "TRT7",
        "orgao": "1ª Vara do Trabalho de Teste",
        "tipo": "Intimação",
        "trecho": "Fica a parte intimada.",
        "lida": False,
        "tratada_em": None,
        "cancelada_em": None,
        "historico": False,
    }]}


def test_lista_so_as_pendentes(client, processo):
    semeia_publicacao(processo, tratada_em=INSTANTE)
    semeia_publicacao(processo, tratada_em=INSTANTE, historico=True)
    pendente = semeia_publicacao(processo)

    body = _lista(client)

    assert (_ids(body), body["total"]) == ([pendente], 1)


def test_ordem_e_data_depois_id_do_djen_depois_id(client, escritorio, processo):
    outro = semeia_processo(escritorio)  # mesmo número: mesma Publicação do DJEN duas vezes
    antiga = semeia_publicacao(processo, data="2026-12-26", djen_id=900)
    menor = semeia_publicacao(processo, djen_id=800)
    maior = semeia_publicacao(processo, djen_id=801)
    iguais = sorted((semeia_publicacao(p, djen_id=802) for p in (processo, outro)),
                    key=lambda i: UUID(i).hex, reverse=True)

    assert _ids(_lista(client)) == [*iguais, maior, menor, antiga]


def test_paginacao_e_so_o_total(client, processo):
    ids = [semeia_publicacao(processo) for _ in range(5)][::-1]

    pagina = _lista(client, limit=2, offset=2)
    so_total = _lista(client, limit=0)

    assert (_ids(pagina), pagina["total"]) == (ids[2:4], 5)
    assert (so_total["publicacoes"], so_total["total"]) == ([], 5)
    assert client.get("/publicacoes", params={"limit": -1}).status_code == 422


def test_linha_traz_so_um_trecho_do_texto(client, processo):
    semeia_publicacao(processo, texto="Primeiro parágrafo.\n\nSegundo\tparágrafo. " + "a" * 5000 + " FIM")

    linha = _lista(client)["publicacoes"][0]

    assert linha["trecho"].startswith("Primeiro parágrafo. Segundo parágrafo. aaa")
    assert linha["trecho"].endswith("…")
    assert len(linha["trecho"]) <= 201
    assert "FIM" not in str(linha)


# --- Página ----------------------------------------------------------------------

def test_consulta_traz_tudo_menos_o_texto_original(client, ana, processo):
    destinatarios = [{"nome": "Fulano de Teste", "polo": "A"}]
    advogados = [{"nome": "Ana Teste", "numero": "12345", "uf": "CE"}]
    pid = semeia_publicacao(
        processo, texto="Um.\n\nDois.", texto_original="<p>ORIGINAL</p>", destinatarios=destinatarios,
        advogados=advogados, tipo_documento="Despacho", classe="AÇÃO TRABALHISTA", meio="D",
        link="https://tribunal.invalid/1", tratada_em=INSTANTE, tratada_por=ana, nota="Feito.",
        cancelada_em=INSTANTE, motivo_cancelamento="Erro material",
    )

    r = client.get(f"/publicacoes/{pid}")

    assert r.json()["status"] == "consultado"
    assert r.json()["publicacao"] == {
        "publicacao_id": pid,
        "processo_id": str(processo),
        "numero_processo": NUMERO,
        "data_disponibilizacao": "2026-12-28",
        "tribunal": "TRT7",
        "orgao": "1ª Vara do Trabalho de Teste",
        "tipo": "Intimação",
        "tipo_documento": "Despacho",
        "classe": "AÇÃO TRABALHISTA",
        "meio": "D",
        "link": "https://tribunal.invalid/1",
        "texto": "Um.\n\nDois.",
        "destinatarios": destinatarios,
        "advogados": advogados,
        "tratada_em": "2026-12-28T12:00:00+00:00",
        "tratada_por": "Usuário de Teste",
        "nota": "Feito.",
        "cancelada_em": "2026-12-28T12:00:00+00:00",
        "motivo_cancelamento": "Erro material",
        "historico": False,
        "proxima_pendente_id": None,
    }


def test_abrir_marca_como_lida_so_para_quem_abriu(client, ana, escritorio, processo):
    pid = semeia_publicacao(processo)
    colega = semeia_usuario(escritorio)

    _abre(client, pid)

    assert [p["lida"] for p in _lista(client)["publicacoes"]] == [True]
    assert [p["lida"] for p in _lista(entra_como(colega, escritorio))["publicacoes"]] == [False]


def test_segunda_leitura_nao_muda_nada(client, processo, relogio):
    pid = semeia_publicacao(processo)
    relogio.vai_para("2026-12-28 09:00")
    primeira = _abre(client, pid)
    relogio.vai_para("2026-12-29 09:00")

    assert _abre(client, pid) == primeira
    with Session(database.engine) as s:
        leitura = s.exec(select(PublicacaoLeitura)).one()
    assert leitura.lida_em == datetime(2026, 12, 28, 12, tzinfo=timezone.utc)


# --- Acesso ----------------------------------------------------------------------

def test_outro_escritorio_nao_ve_nem_marca_como_lida(client, processo):
    pid = semeia_publicacao(processo)
    outro = semeia_escritorio("Outro Escritório")
    client = entra_como(semeia_usuario(outro), outro)

    assert _lista(client)["total"] == 0
    for id_ in (pid, uuid4(), "nao-e-um-id"):
        r = client.get(f"/publicacoes/{id_}")
        assert (r.status_code, r.json()["detail"]) == (404, "publicacao nao encontrada")
    with Session(database.engine) as s:
        assert s.exec(select(PublicacaoLeitura)).all() == []


@pytest.mark.parametrize("role", ["advogado", "admin"])
def test_sem_vinculo_devolve_403(ana, processo, role):
    pid = semeia_publicacao(processo)
    client = entra_como(ana, None, role)

    assert client.get("/publicacoes").status_code == 403
    assert client.get(f"/publicacoes/{pid}").status_code == 403


def test_assistente_ve_o_mesmo_que_advogado_inclusive_cpf(client, escritorio, processo):
    pid = semeia_publicacao(processo, texto="Intime-se Fulano, CPF 529.982.247-25.")
    lista, pagina = _lista(client), _abre(client, pid)

    assistente = semeia_usuario(escritorio, papel="assistente", oab=None)
    client = entra_como(assistente, escritorio, "assistente")

    assert _lista(client) == lista
    assert _abre(client, pid) == pagina
    assert "529.982.247-25" in pagina["texto"]
    assert "529.982.247-25" in lista["publicacoes"][0]["trecho"]


def test_acessos_entram_em_logs_acesso(client, processo):
    pid = semeia_publicacao(processo)
    _lista(client)
    _abre(client, pid)

    with Session(database.engine) as s:
        paths = [log.path for log in s.exec(select(LogsAcesso))]
    assert sorted(paths) == ["/publicacoes", f"/publicacoes/{pid}"]
