"""Número trocado e Processo excluído (spec publicacoes-djen, ticket 13): as Publicações do
número antigo saem com suas leituras, Movimentações e buscas; a exclusão leva também as
Movimentações digitadas; e nada de outro Processo muda."""
from datetime import date
from uuid import UUID, uuid4

import httpx
import pytest
from sqlalchemy import event
from sqlmodel import Session, select

from apps.api.src.infra import database
from apps.api.src.models.processo import MovimentoProcessual
from apps.api.src.models.publicacao import BuscaDjen, OrigemBusca, PublicacaoLeitura, StatusBusca, TipoBusca
from apps.api.src.worker import Worker
from apps.api.tests._djen import (
    NUMERO, OUTRO_NUMERO, buscas, esvazia_fila, publicacoes, resultado, semeia_escritorio,
    semeia_processo, semeia_usuario,
)
from apps.api.tests._publicacoes import entra_como

DIGITOS = "00012345620265070001"
OUTROS_DIGITOS = "00098765420265070002"


@pytest.fixture
def escritorio(relogio):  # o relógio falso primeiro: Vínculo com data futura é sempre buscado de novo
    return semeia_escritorio()


@pytest.fixture
def client(escritorio):
    return entra_como(semeia_usuario(escritorio), escritorio)


@pytest.fixture
def processo(client, escritorio, worker, djen) -> UUID:
    """Processo com uma Publicação recente e lida, uma do Histórico e uma Movimentação digitada."""
    processo_id = semeia_processo(escritorio, None)
    _salva(client, processo_id, NUMERO)
    djen.publica("12345/CE", resultado(NUMERO), resultado(NUMERO, data="2020-01-15"))
    esvazia_fila(worker)
    _movimenta(client, processo_id)
    for publicacao in publicacoes():
        assert client.get(f"/publicacoes/{publicacao.publicacao_id}").status_code == 200
    assert _restam(processo_id) == {"publicacoes": 2, "leituras": 2, "do_djen": 1, "digitadas": 1}
    return processo_id


def _movimenta(client, processo_id) -> None:
    r = client.post("/movimentos", json={"processo_id": str(processo_id), "data_movimento": "2026-12-01",
                                         "tipo": "Petição", "descricao": "Digitada por alguém"})
    assert r.status_code == 201, r.text


def _salva(client, processo_id, numero: str | None, **campos) -> dict:
    r = client.put(f"/processos/{processo_id}", json={
        "id_cliente": str(uuid4()), "id_reclamado": str(uuid4()), "id_area": "Trabalhista",
        "id_rito": "Ordinario", "status": "Em Andamento", "valor_causa": "0.00",
        "numero_processo": numero, **campos})
    assert r.status_code == 200, r.text
    return r.json()["processo"]


def _exclui(client, processo_id) -> None:
    assert client.delete(f"/processos/{processo_id}").status_code == 200


def _restam(processo_id) -> dict:
    """O que há nas tabelas; as leituras são todas, para uma órfã também aparecer."""
    with Session(database.engine) as s:
        movimentos = s.exec(select(MovimentoProcessual).where(
            MovimentoProcessual.processo_id == processo_id)).all()
        leituras = s.exec(select(PublicacaoLeitura)).all()
    return {"publicacoes": sum(p.processo_id == processo_id for p in publicacoes()),
            "leituras": len(leituras),
            "do_djen": sum(m.publicacao_id is not None for m in movimentos),
            "digitadas": sum(m.publicacao_id is None for m in movimentos)}


SO_A_DIGITADA = {"publicacoes": 0, "leituras": 0, "do_djen": 0, "digitadas": 1}
NADA = {"publicacoes": 0, "leituras": 0, "do_djen": 0, "digitadas": 0}
TUDO = {"publicacoes": 2, "leituras": 2, "do_djen": 1, "digitadas": 1}


def _nao_concluidas() -> list[tuple]:
    return [(b.alvo, b.status) for b in buscas()
            if b.tipo == TipoBusca.PROCESSO and b.status != StatusBusca.CONCLUIDA]


# --- número trocado -----------------------------------------------------------------

def test_trocar_o_numero_remove_as_publicacoes_do_antigo_e_busca_o_novo(client, worker, djen, processo):
    djen.publica("12345/CE", resultado(OUTRO_NUMERO, id=77))

    salvo = _salva(client, processo, OUTRO_NUMERO)

    assert _restam(processo) == SO_A_DIGITADA
    assert _nao_concluidas() == [(OUTROS_DIGITOS, StatusBusca.PENDENTE)]
    assert salvo["busca_historico"] == "aguardando"
    esvazia_fila(worker)
    assert [p.djen_id for p in publicacoes()] == [77]


@pytest.mark.parametrize("vazio", [None, "", "  "])
def test_apagar_o_numero_remove_sem_pedir_outra_busca(client, worker, djen, processo, vazio):
    antes = len(buscas())

    salvo = _salva(client, processo, vazio)

    assert _restam(processo) == SO_A_DIGITADA
    assert (len(buscas()), _nao_concluidas()) == (antes, [])
    assert salvo["busca_historico"] is None


@pytest.mark.parametrize("numero, campos", [
    (DIGITOS, {}),
    (NUMERO, {"observacao": "outra observação", "id_area": "Civel"}),
    (NUMERO, {"status": "Arquivado"}),
])
def test_mudar_o_formato_ou_outro_campo_nao_remove_nem_busca(client, worker, djen, processo, numero, campos):
    antes = len(buscas())
    with Session(database.engine) as s:  # o número pode estar gravado sem pontuação
        database.get_processo(s, str(processo)).numero_processo = numero
        s.commit()

    _salva(client, processo, NUMERO, **campos)

    assert _restam(processo) == TUDO
    assert len(buscas()) == antes


def test_trocar_o_numero_cancela_as_buscas_do_antigo_que_nao_terminaram(client, escritorio, worker, djen, relogio):
    processo_id = semeia_processo(escritorio, None)
    _salva(client, processo_id, NUMERO)
    djen.responde_com(*[httpx.Response(500)] * 3)
    worker.ciclo()  # as pedidas vão antes das automáticas
    assert _nao_concluidas() == [(DIGITOS, StatusBusca.FALHOU)]

    _salva(client, processo_id, OUTRO_NUMERO)
    assert _nao_concluidas() == [(OUTROS_DIGITOS, StatusBusca.PENDENTE)]
    _salva(client, processo_id, None)
    assert _nao_concluidas() == []


def test_a_troca_e_um_commit_so(client, processo, monkeypatch):
    """Se o pedido da busca nova falha, nada é removido e o número antigo fica."""
    def falha(mapper, connection, target):
        raise RuntimeError("falha de teste")

    event.listen(BuscaDjen, "before_insert", falha)
    try:
        with pytest.raises(RuntimeError, match="falha de teste"):
            _salva(client, processo, OUTRO_NUMERO)
    finally:
        event.remove(BuscaDjen, "before_insert", falha)

    assert _restam(processo) == TUDO
    assert client.get(f"/processos/{processo}").json()["processo"]["numero_processo"] == NUMERO


# --- Processo excluído ----------------------------------------------------------------

def test_excluir_leva_publicacoes_leituras_todas_as_movimentacoes_e_buscas(client, escritorio, processo):
    with Session(database.engine) as s:
        s.add(BuscaDjen(tipo=TipoBusca.PROCESSO, alvo=DIGITOS, processo_id=processo,
                        origem=OrigemBusca.NUMERO_NOVO, escritorio_id=escritorio))
        s.commit()

    _exclui(client, processo)

    assert _restam(processo) == NADA
    assert [b for b in buscas() if b.tipo == TipoBusca.PROCESSO] == []
    assert client.get("/publicacoes", params={"situacao": "todas"}).json()["total"] == 0


def test_excluir_processo_sem_numero_leva_as_movimentacoes_digitadas(client, escritorio):
    processo_id = semeia_processo(escritorio, None)
    _movimenta(client, processo_id)

    _exclui(client, processo_id)

    assert _restam(processo_id) == NADA


# --- nada de outro Processo muda ------------------------------------------------------

@pytest.mark.parametrize("acao", [
    lambda client, processo_id: _salva(client, processo_id, OUTRO_NUMERO),
    lambda client, processo_id: _salva(client, processo_id, None),
    _exclui,
])
def test_outro_processo_com_o_mesmo_numero_fica_como_esta(client, escritorio, worker, djen, acao):
    alterado, vizinho = (semeia_processo(escritorio, None) for _ in range(2))
    for processo_id in (alterado, vizinho):
        _salva(client, processo_id, NUMERO)
        _movimenta(client, processo_id)
    djen.publica("12345/CE", resultado(NUMERO))
    esvazia_fila(worker)
    for publicacao in publicacoes():
        client.get(f"/publicacoes/{publicacao.publicacao_id}")
    with Session(database.engine) as s:  # e uma busca do vizinho espera a vez
        s.add(BuscaDjen(tipo=TipoBusca.PROCESSO, alvo=DIGITOS, processo_id=vizinho,
                        origem=OrigemBusca.NUMERO_NOVO, escritorio_id=escritorio))
        s.commit()

    acao(client, alterado)

    digitadas = 0 if acao is _exclui else 1  # a troca de número não mexe nas digitadas
    assert _restam(alterado) == {"publicacoes": 0, "leituras": 1, "do_djen": 0, "digitadas": digitadas}
    assert _restam(vizinho) == {"publicacoes": 1, "leituras": 1, "do_djen": 1, "digitadas": 1}
    assert (DIGITOS, StatusBusca.PENDENTE) in _nao_concluidas()


def test_outro_escritorio_nao_troca_nem_exclui(client, processo):
    outro = semeia_escritorio("Outro Teste")
    intruso = entra_como(semeia_usuario(outro), outro)

    corpo = {"id_cliente": str(uuid4()), "id_reclamado": str(uuid4()), "id_area": "Trabalhista",
             "id_rito": "Ordinario", "status": "Em Andamento", "valor_causa": "0.00", "numero_processo": None}
    assert intruso.put(f"/processos/{processo}", json=corpo).status_code == 404
    assert intruso.delete(f"/processos/{processo}").status_code == 404
    assert _restam(processo) == TUDO


# --- busca que já está rodando --------------------------------------------------------

@pytest.mark.parametrize("acao", [
    lambda client, processo_id: _salva(client, processo_id, OUTRO_NUMERO),
    lambda client, processo_id: _salva(client, processo_id, None),
    _exclui,
])
@pytest.mark.parametrize("pela_oab", [False, True])
def test_busca_em_andamento_nao_grava_mais_nada(
        client, escritorio, relogio, djen, monkeypatch, acao, pela_oab):
    """A mudança chega entre a página 1, já gravada, e a página 2."""
    processo_id = semeia_processo(escritorio, NUMERO if pela_oab else None)
    if not pela_oab:
        _salva(client, processo_id, NUMERO)
    djen.publica("12345/CE", *(resultado(NUMERO) for _ in range(150)))
    esperar = relogio.esperar
    gravadas = []

    def muda_e_espera(segundos):
        if len(djen.pedidos) == 1 and not gravadas:
            gravadas.append(len(publicacoes()))
            acao(client, processo_id)
        esperar(segundos)

    monkeypatch.setattr(relogio, "esperar", muda_e_espera)
    Worker(djen.cliente(), esperar=esperar).ciclo()

    assert gravadas == [100]  # o teste pegou mesmo o meio da busca
    assert publicacoes() == []
    with Session(database.engine) as s:
        assert s.exec(select(MovimentoProcessual)).all() == []
    assert [b for b in buscas() if b.status in (StatusBusca.EM_ANDAMENTO, StatusBusca.FALHOU)] == []
