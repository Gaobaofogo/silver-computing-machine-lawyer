"""Agenda da busca diária (spec hora-da-busca-djen): só horas, sem banco nem HTTP."""
from datetime import datetime, time, timedelta, timezone
from random import Random

import pytest

from apps.api.src.domain.agenda_da_busca import Agenda, HoraForaDoLimite, prazo_da_primeira
from apps.api.src.domain.calendario import FUSO


def instante(quando: str) -> datetime:
    return datetime.fromisoformat(quando).replace(tzinfo=FUSO)


@pytest.mark.parametrize("hora, agora, ultima, proxima", [
    ("03:00", "2026-12-28 02:59", "2026-12-27 03:00", "2026-12-28 03:00"),
    ("03:00", "2026-12-28 03:00", "2026-12-28 03:00", "2026-12-29 03:00"),
    ("03:00", "2026-12-28 03:01", "2026-12-28 03:00", "2026-12-29 03:00"),
    ("05:00", "2026-12-28 00:00", "2026-12-27 05:00", "2026-12-28 05:00"),
    ("05:00", "2026-12-28 04:59", "2026-12-27 05:00", "2026-12-28 05:00"),
    ("05:00", "2026-12-28 05:00", "2026-12-28 05:00", "2026-12-29 05:00"),
    ("05:00", "2026-12-28 05:01", "2026-12-28 05:00", "2026-12-29 05:00"),
    ("23:50", "2026-12-28 23:49", "2026-12-27 23:50", "2026-12-28 23:50"),
    ("23:50", "2026-12-28 23:50", "2026-12-28 23:50", "2026-12-29 23:50"),
    ("23:50", "2026-12-28 23:51", "2026-12-28 23:50", "2026-12-29 23:50"),
    ("23:50", "2026-12-29 00:10", "2026-12-28 23:50", "2026-12-29 23:50"),
    ("23:59", "2026-12-31 23:58", "2026-12-30 23:59", "2026-12-31 23:59"),
    ("23:59", "2026-12-31 23:59", "2026-12-31 23:59", "2027-01-01 23:59"),
    ("23:59", "2027-01-01 00:00", "2026-12-31 23:59", "2027-01-01 23:59"),
])
def test_quando_foi_a_ultima_e_quando_e_a_proxima(hora, agora, ultima, proxima):
    agenda, agora = Agenda(time.fromisoformat(hora)), instante(agora)

    for momento in (agora, agora.astimezone(timezone.utc)):  # o dia é sempre o de São Paulo
        assert agenda.ultima_devida(momento) == instante(ultima)
        assert agenda.proxima(momento) == instante(proxima)


@pytest.mark.parametrize("hora, agora, desde", [
    ("03:00", "2026-12-28 05:59", "2026-12-27 03:00"),
    ("03:00", "2026-12-28 06:00", "2026-12-28 03:00"),
    ("03:00", "2026-12-28 06:01", "2026-12-28 03:00"),
    ("05:00", "2026-12-28 04:59", "2026-12-27 05:00"),
    ("05:00", "2026-12-28 07:59", "2026-12-27 05:00"),
    ("05:00", "2026-12-28 08:00", "2026-12-28 05:00"),
    ("05:00", "2026-12-28 08:01", "2026-12-28 05:00"),
    # O prazo destas termina no dia seguinte.
    ("23:50", "2026-12-28 23:55", "2026-12-27 23:50"),
    ("23:50", "2026-12-29 02:49", "2026-12-27 23:50"),
    ("23:50", "2026-12-29 02:50", "2026-12-28 23:50"),
    ("23:50", "2026-12-29 02:51", "2026-12-28 23:50"),
    ("23:59", "2026-12-29 02:58", "2026-12-27 23:59"),
    ("23:59", "2026-12-29 02:59", "2026-12-28 23:59"),
    ("23:59", "2026-12-29 03:00", "2026-12-28 23:59"),
])
def test_desde_quando_a_ultima_busca_precisa_ter_dado_certo(hora, agora, desde):
    assert Agenda(time.fromisoformat(hora)).concluida_desde(instante(agora)) == instante(desde)


def test_a_primeira_busca_tem_3_horas_a_qualquer_hora():
    assert prazo_da_primeira(instante("2026-12-28 22:30")) == instante("2026-12-29 01:30")


def test_quem_nunca_escolheu_fica_com_as_5():
    assert Agenda().hora == time(5, 0)


# --- Mudar a hora ------------------------------------------------------------------

def muda(agenda: Agenda, hora: str, agora: str, ultima_busca: str | None) -> Agenda:
    """`ultima_busca`: quando a última busca do dia entrou na fila."""
    return muda_depois_de(agenda, time.fromisoformat(hora), instante(agora),
                          ultima_busca and instante(ultima_busca))


def muda_depois_de(agenda: Agenda, hora: time, agora: datetime, ultima_busca: datetime | None) -> Agenda:
    return agenda.muda(hora, agora, ultima_busca is not None and ultima_busca >= agenda.devida_ate(agora))


@pytest.mark.parametrize("de, para, agora, ultima_busca, proxima", [
    # A de hoje ainda não foi feita, e a hora nova ainda vem.
    ("16:00", "14:00", "2026-12-28 10:00", "2026-12-27 16:00", "2026-12-28 14:00"),
    ("23:50", "05:00", "2026-12-28 00:10", "2026-12-27 23:50", "2026-12-28 05:00"),
    # A de hoje já foi feita.
    ("05:00", "04:00", "2026-12-28 10:00", "2026-12-28 05:00", "2026-12-29 04:00"),
    # Até 24 horas em ponto depois da última, ou sem 05:00 antes da hora nova: sem busca extra.
    ("14:00", "13:59", "2026-12-28 15:00", "2026-12-28 14:00", "2026-12-29 13:59"),
    ("03:00", "05:00", "2026-12-28 10:00", "2026-12-28 03:00", "2026-12-29 05:00"),
    ("03:00", "05:00", "2026-12-28 04:00", "2026-12-28 03:00", "2026-12-29 05:00"),
    ("03:00", "04:00", "2026-12-28 04:30", "2026-12-28 03:00", "2026-12-29 04:00"),
])
def test_quando_comeca_a_hora_nova(de, para, agora, ultima_busca, proxima):
    nova = muda(Agenda(time.fromisoformat(de)), para, agora, ultima_busca)

    assert (nova.hora, nova.extra_em) == (time.fromisoformat(para), None)
    assert nova.desde == nova.proxima(instante(agora)) == instante(proxima)
    um_minuto = timedelta(minutes=1)
    assert nova.ultima_devida(instante(proxima) - um_minuto) is None
    assert nova.ultima_devida(instante(proxima)) == instante(proxima)
    assert nova.proxima(instante(proxima)) == instante(proxima) + timedelta(days=1)


@pytest.mark.parametrize("de, para, agora, ultima_busca, proxima", [
    ("14:00", "05:00", "2026-12-28 10:00", "2026-12-27 14:00", "2026-12-29 05:00"),
    ("14:00", "10:00", "2026-12-28 10:00", "2026-12-27 14:00", "2026-12-29 10:00"),
    ("14:00", "09:59", "2026-12-28 10:00", "2026-12-27 14:00", "2026-12-29 09:59"),
    ("05:00", "04:00", "2026-12-28 10:00", "2026-12-27 05:00", "2026-12-29 04:00"),  # worker parado
    ("23:50", "05:00", "2026-12-28 10:00", "2026-12-28 00:10", "2026-12-29 05:00"),  # a de ontem, atrasada
    ("05:00", "04:00", "2026-12-28 10:00", None, "2026-12-29 04:00"),
])
def test_se_a_de_hoje_falta_e_a_hora_nova_ja_passou_a_busca_e_agora(de, para, agora, ultima_busca, proxima):
    agora, proxima = instante(agora), instante(proxima)
    um_minuto = timedelta(minutes=1)

    nova = muda(Agenda(time.fromisoformat(de)), para, f"{agora:%Y-%m-%d %H:%M}", ultima_busca)

    assert nova.ultima_devida(agora - um_minuto) is None
    assert nova.ultima_devida(agora) == nova.ultima_devida(proxima - um_minuto) == agora
    assert nova.proxima(agora) == proxima
    assert nova.ultima_devida(proxima) == proxima
    # Vale como a de hoje: outra mudança só começa amanhã, já passada a hora ou não.
    for outra in ("08:00", "22:00"):
        depois = muda_depois_de(nova, time.fromisoformat(outra), agora + um_minuto, agora)
        assert depois.ultima_devida(agora + um_minuto) is None
        assert depois.desde == instante(f"2026-12-29 {outra}")


@pytest.mark.parametrize("de, para, agora, ultima_busca, extra, primeira", [
    # Os exemplos da spec.
    ("14:00", "23:59", "2026-12-28 10:00", "2026-12-27 14:00", "2026-12-28 10:00", "2026-12-28 23:59"),
    ("05:00", "14:00", "2026-12-28 10:00", "2026-12-28 05:00", "2026-12-29 05:00", "2026-12-29 14:00"),
    ("05:00", "23:59", "2026-12-28 10:00", "2026-12-28 05:00", "2026-12-29 05:00", "2026-12-29 23:59"),
    ("07:00", "23:59", "2026-12-28 06:00", "2026-12-27 07:00", "2026-12-28 06:00", "2026-12-28 23:59"),
    ("05:00", "23:59", "2026-12-28 04:00", "2026-12-27 05:00", "2026-12-28 05:00", "2026-12-28 23:59"),
    ("03:00", "23:59", "2026-12-28 04:00", "2026-12-28 03:00", "2026-12-29 05:00", "2026-12-29 23:59"),
    # Um minuto a mais do que 24 horas.
    ("14:00", "14:01", "2026-12-28 15:00", "2026-12-28 14:00", "2026-12-29 05:00", "2026-12-29 14:01"),
    ("14:00", "14:01", "2026-12-28 10:00", "2026-12-27 14:00", "2026-12-28 10:00", "2026-12-28 14:01"),
    # Em volta das 05:00, sem a de hoje e com ela.
    ("06:00", "14:00", "2026-12-28 04:59", "2026-12-27 06:00", "2026-12-28 05:00", "2026-12-28 14:00"),
    ("06:00", "14:00", "2026-12-28 05:00", "2026-12-27 06:00", "2026-12-28 05:00", "2026-12-28 14:00"),
    ("06:00", "14:00", "2026-12-28 05:01", "2026-12-27 06:00", "2026-12-28 05:01", "2026-12-28 14:00"),
    ("04:00", "14:00", "2026-12-28 04:59", "2026-12-28 04:00", "2026-12-29 05:00", "2026-12-29 14:00"),
    ("04:00", "14:00", "2026-12-28 05:01", "2026-12-28 04:00", "2026-12-29 05:00", "2026-12-29 14:00"),
    # A hora nova vem antes das 05:00 de hoje, e a de hoje falta.
    ("03:00", "04:00", "2026-12-28 00:10", "2026-12-27 03:00", "2026-12-28 00:10", "2026-12-28 04:00"),
    # A de hoje venceu e não foi feita: as 24 horas contam da anterior a ela.
    ("05:00", "14:00", "2026-12-28 05:00", "2026-12-27 05:00", "2026-12-28 05:00", "2026-12-28 14:00"),
    ("05:00", "14:00", "2026-12-28 10:00", "2026-12-27 05:00", "2026-12-28 10:00", "2026-12-28 14:00"),
    ("05:00", "14:00", "2026-12-28 10:00", None, "2026-12-28 10:00", "2026-12-28 14:00"),
])
def test_mais_de_24_horas_sem_busca_pede_uma_extra(de, para, agora, ultima_busca, extra, primeira):
    nova = muda(Agenda(time.fromisoformat(de)), para, agora, ultima_busca)

    agora, extra, primeira = instante(agora), instante(extra), instante(primeira)
    um_minuto, um_dia = timedelta(minutes=1), timedelta(days=1)
    assert nova.ultima_devida(extra - um_minuto) is None
    assert nova.ultima_devida(extra) == nova.ultima_devida(primeira - um_minuto) == extra
    assert nova.proxima(agora) == (extra if extra > agora else primeira)
    assert nova.proxima(extra) == primeira
    assert nova.extra_a_vir(agora) == (extra if extra > agora else None)
    assert nova.extra_a_vir(extra) is None
    # Uma vez só: depois, a hora de sempre.
    assert nova.ultima_devida(primeira) == nova.ultima_devida(primeira + um_dia - um_minuto) == primeira
    assert nova.proxima(primeira) == primeira + um_dia
    assert nova.proxima(primeira + um_dia) == primeira + 2 * um_dia
    # As 3 horas contam da extra.
    prazo = timedelta(hours=3)
    assert nova.concluida_desde(extra + prazo - um_minuto) < extra
    assert nova.concluida_desde(extra + prazo) == extra


def test_mudar_de_novo_refaz_a_conta_da_busca_extra():
    """O exemplo 14:00 → 05:00 → 16:00, e mais mudanças antes e depois de a extra chegar."""
    agenda = muda(Agenda(time(14)), "05:00", "2026-12-28 10:00", "2026-12-27 14:00")
    agenda = muda(agenda, "16:00", "2026-12-28 10:30", "2026-12-28 10:00")
    assert (agenda.extra_em, agenda.desde) == (instante("2026-12-29 05:00"), instante("2026-12-29 16:00"))

    # Ainda não chegou: a conta segue a partir da busca das 10:00.
    sem = muda(agenda, "10:00", "2026-12-28 11:00", "2026-12-28 10:00")
    assert (sem.extra_em, sem.desde) == (None, instante("2026-12-29 10:00"))
    um_minuto_a_mais = muda(sem, "10:01", "2026-12-28 12:00", "2026-12-28 10:00")
    assert um_minuto_a_mais.extra_em == instante("2026-12-29 05:00")

    # Já entrou na fila: é a do dia, e a conta passa a ser a partir dela.
    depois = muda(agenda, "05:00", "2026-12-29 05:01", "2026-12-29 05:00")
    assert (depois.extra_em, depois.desde) == (None, instante("2026-12-30 05:00"))
    depois = muda(agenda, "20:00", "2026-12-29 05:01", "2026-12-29 05:00")
    assert (depois.extra_em, depois.desde) == (instante("2026-12-30 05:00"), instante("2026-12-30 20:00"))


def test_guarda_a_ultima_devida_ate_a_primeira_na_hora_nova_chegar():
    agenda = muda(Agenda(), "14:00", "2026-12-28 10:00", "2026-12-28 05:00")
    assert agenda.anterior_em == instante("2026-12-28 05:00")
    agenda = muda(agenda, "23:00", "2026-12-28 11:00", "2026-12-28 05:00")
    assert (agenda.anterior_em, agenda.desde) == (
        instante("2026-12-28 05:00"), instante("2026-12-29 23:00"))
    # A extra chegou: conta como a última.
    assert muda(agenda, "22:00", "2026-12-29 05:30", "2026-12-29 05:00").anterior_em == instante(
        "2026-12-29 05:00")
    agenda = muda(agenda, "08:00", "2026-12-29 23:30", "2026-12-29 23:00")
    assert (agenda.anterior_em, agenda.desde) == (
        instante("2026-12-29 23:00"), instante("2026-12-30 08:00"))


@pytest.mark.parametrize("agenda", [Agenda(), muda(Agenda(), "14:00", "2026-12-28 10:00", None)])
def test_a_mesma_hora_nao_muda_nada(agenda):
    assert agenda.muda(agenda.hora, instante("2026-12-28 15:00"), feita=False) == agenda


@pytest.mark.parametrize("hora, aceita", [
    ("00:00", False), ("02:59", False), ("03:00", True), ("23:59", True)])
def test_a_hora_vai_das_3_as_23h59(hora, aceita):
    if aceita:
        assert Agenda().muda(time.fromisoformat(hora), instante("2026-12-28 15:00"), feita=False)
    else:
        with pytest.raises(HoraForaDoLimite, match="entre 03:00 e 23:59"):
            Agenda().muda(time.fromisoformat(hora), instante("2026-12-28 15:00"), feita=False)


@pytest.mark.parametrize("de, para, mudanca, agora, desde", [
    # Até 3 horas depois da primeira na hora nova, vale a última antes da mudança.
    ("14:00", "05:00", "2026-12-28 10:00", "2026-12-28 10:00", "2026-12-27 14:00"),
    ("05:00", "14:00", "2026-12-28 10:00", "2026-12-29 07:59", "2026-12-28 05:00"),
    ("05:00", "14:00", "2026-12-28 10:00", "2026-12-29 08:00", "2026-12-29 05:00"),
    ("05:00", "14:00", "2026-12-28 10:00", "2026-12-29 16:59", "2026-12-29 05:00"),
    ("05:00", "14:00", "2026-12-28 10:00", "2026-12-29 17:00", "2026-12-29 14:00"),
    # A busca feita na mudança também tem 3 horas.
    ("14:00", "05:00", "2026-12-28 10:00", "2026-12-28 12:59", "2026-12-27 14:00"),
    ("14:00", "05:00", "2026-12-28 10:00", "2026-12-28 13:00", "2026-12-28 10:00"),
    ("14:00", "05:00", "2026-12-28 10:00", "2026-12-29 07:59", "2026-12-28 10:00"),
    ("14:00", "05:00", "2026-12-28 10:00", "2026-12-29 08:00", "2026-12-29 05:00"),
    # As 3 horas dela mesma ainda não acabaram.
    ("05:00", "14:00", "2026-12-28 06:00", "2026-12-28 07:59", "2026-12-27 05:00"),
    ("05:00", "14:00", "2026-12-28 06:00", "2026-12-28 08:00", "2026-12-28 05:00"),
])
def test_o_atraso_em_volta_da_mudanca(de, para, mudanca, agora, desde):
    antes = Agenda(time.fromisoformat(de))
    ultima = antes.ultima_devida(instante(mudanca))

    nova = muda_depois_de(antes, time.fromisoformat(para), instante(mudanca), ultima)

    assert nova.concluida_desde(instante(agora)) == instante(desde)


def test_mudar_de_novo_logo_depois_da_primeira_na_hora_nova_nao_da_aviso_falso():
    """Às 14:30 do dia 29, a das 14:00 ainda tem prazo e a anterior foi a extra, às 05:00."""
    agenda = muda(Agenda(), "14:00", "2026-12-28 10:00", "2026-12-28 05:00")
    agenda = muda(agenda, "20:00", "2026-12-29 14:30", "2026-12-29 14:00")

    assert agenda.concluida_desde(instante("2026-12-29 14:30")) == instante("2026-12-29 05:00")
    assert agenda.concluida_desde(instante("2026-12-29 17:00")) == instante("2026-12-29 14:00")


def test_a_extra_e_a_primeira_na_hora_nova_ainda_no_prazo_nao_dao_aviso_falso():
    """Às 07:30 do dia 29, a extra das 05:00 e a das 07:00 têm prazo: vale a das 03:00 do dia 28."""
    agenda = muda(Agenda(time(3)), "07:00", "2026-12-28 10:00", "2026-12-28 03:00")
    agenda = muda(agenda, "20:00", "2026-12-29 07:30", "2026-12-29 07:00")

    for agora, desde in (("07:30", "2026-12-28 03:00"), ("08:00", "2026-12-29 05:00"),
                         ("10:00", "2026-12-29 07:00")):
        assert agenda.concluida_desde(instante(f"2026-12-29 {agora}")) == instante(desde)


def test_a_busca_que_a_mudanca_cancelou_nao_conta_como_atrasada():
    """Às 05:00 em ponto, antes de o worker criar a busca: a do dia passou para agora, como extra.
    Vale também para a extra que uma mudança cancela."""
    agenda = muda(Agenda(), "14:00", "2026-12-28 05:00", "2026-12-27 05:00")
    assert agenda.concluida_desde(instante("2026-12-28 07:59")) == instante("2026-12-27 05:00")

    agenda = muda(Agenda(), "14:00", "2026-12-28 10:00", "2026-12-28 05:00")
    agenda = muda(agenda, "05:10", "2026-12-29 05:00", "2026-12-28 05:00")
    assert agenda.anterior_em == instante("2026-12-28 05:00")


# --- Os limites, em qualquer mudança -------------------------------------------------

def minutos(de: int, passo: int) -> list[int]:
    return list(range(de, 24 * 60, passo))


def test_uma_mudanca_nunca_deixa_mais_de_26_horas_sem_busca():
    """Cada par de horas, de 10 em 10 minutos. Para cada par, sempre os minutos em volta da
    meia-noite, das 03:00 e das 05:00, onde a regra muda, e um em cada 20 dos outros momentos do
    dia, alternados para que cada hora encontre todos. Todos os momentos levariam 1 minuto."""
    dia, um_dia, limite = instante("2026-12-28 00:00"), timedelta(days=1), timedelta(hours=26)
    horas = minutos(3 * 60, 10) + [299, 301, 23 * 60 + 59]
    sempre = [0, 1, 179, 180, 181, 299, 300, 301, 23 * 60 + 59]
    outros = [momento for momento in minutos(0, 10) if momento not in sempre]
    maior = timedelta()
    for i, de in enumerate(horas):
        antes = Agenda(time(*divmod(de, 60)))
        for j, para in enumerate(horas):
            for momento in sempre + outros[(i + j) % 20::20]:
                agora = dia + timedelta(minutes=momento)
                # O worker já pôs na fila a que venceu até agora.
                buscas = [antes.ultima_devida(agora)]
                nova = antes.muda(time(*divmod(para, 60)), agora, feita=True)
                if nova != antes and nova.ultima_devida(agora) is not None:
                    buscas.append(agora)
                for _ in range(3):
                    buscas.append(nova.proxima(buscas[-1] if buscas[-1] > agora else agora))
                vao = max(b - a for a, b in zip(buscas, buscas[1:]))
                assert vao <= limite, (de, para, momento)
                maior = max(maior, vao)
                assert buscas[-1] - buscas[-2] == um_dia
                do_dia = [busca.date() for busca in buscas]
                assert dia.date() in do_dia and max(map(do_dia.count, do_dia)) <= 2, (de, para, momento)
    assert maior > timedelta(hours=25)


@pytest.mark.parametrize("semente", range(24))
def test_mudancas_ao_acaso(semente):
    """Com o worker parado a partir de certo dia: antes, uma ou duas buscas por dia, com até 29
    horas entre elas, e nunca atrasada; depois, uma vez atrasada, nenhuma mudança tira o aviso,
    mesmo com a busca que ela põe na fila, que ninguém faz.

    Se a mudança vem no mesmo instante em que a hora chega, ora o worker, ora ela é a primeira."""
    acaso = Random(semente)
    frequencia = (0.005, 0.02, 0.1, 0.4)[semente % 4]
    agenda, buscas, atrasada = Agenda(), [instante("2026-12-01 05:00")], False
    ultima = buscas[-1]  # a última na fila, feita ou não
    agora, para = instante("2026-12-01 05:05"), instante("2026-12-20 00:00")

    def worker():
        nonlocal ultima
        devida = agenda.ultima_devida(agora)
        if agora < para and devida is not None and ultima < devida:
            buscas.append(ultima := agora)

    while agora < instante("2026-12-25 00:00"):
        if acaso.random() < 0.5:
            worker()
        if acaso.random() < frequencia and agora < instante("2026-12-22 00:00"):
            nova = time(acaso.choice((3, 4, 5, 6, 23, *range(3, 24))), acaso.randrange(0, 60, 5))
            antes = agenda.concluida_desde(agora)
            depois = muda_depois_de(agenda, nova, agora, ultima)
            assert depois.concluida_desde(agora) == antes
            if depois != agenda and depois.ultima_devida(agora) is not None:  # a que a rota põe na fila
                ultima = agora
                if agora < para:
                    buscas.append(agora)
            agenda = depois
        worker()
        assert not atrasada or buscas[-1] < agenda.concluida_desde(agora)
        atrasada = buscas[-1] < agenda.concluida_desde(agora)
        assert not (atrasada and agora < para)
        agora += timedelta(minutes=5)

    dias = [busca.day for busca in buscas]
    assert set(dias) == set(range(1, 20))
    assert max(map(dias.count, dias)) <= 2
    assert max(b - a for a, b in zip(buscas, buscas[1:])) <= timedelta(hours=29)
    assert atrasada
