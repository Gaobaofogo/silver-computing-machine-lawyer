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
    return agenda.muda(time.fromisoformat(hora), instante(agora),
                       ultima_busca and instante(ultima_busca))


@pytest.mark.parametrize("de, para, agora, ultima_busca, proxima", [
    # A de hoje ainda não foi feita, e a hora nova ainda vem.
    ("16:00", "14:00", "2026-12-28 10:00", "2026-12-27 16:00", "2026-12-28 14:00"),
    ("14:00", "23:59", "2026-12-28 10:00", "2026-12-27 14:00", "2026-12-28 23:59"),
    ("05:00", "14:00", "2026-12-28 10:00", "2026-12-27 05:00", "2026-12-28 14:00"),  # worker parado
    ("23:50", "05:00", "2026-12-28 00:10", "2026-12-27 23:50", "2026-12-28 05:00"),
    # A de hoje já foi feita.
    ("05:00", "04:00", "2026-12-28 10:00", "2026-12-28 05:00", "2026-12-29 04:00"),
    ("05:00", "14:00", "2026-12-28 10:00", "2026-12-28 05:00", "2026-12-29 14:00"),
    ("05:00", "14:00", "2026-12-28 05:00", "2026-12-28 05:00", "2026-12-29 14:00"),
    ("05:00", "23:59", "2026-12-28 10:00", "2026-12-28 05:00", "2026-12-29 23:59"),
    # Sem nenhuma busca (desligada, ou sem OAB válida).
    ("05:00", "14:00", "2026-12-28 10:00", None, "2026-12-28 14:00"),
])
def test_quando_comeca_a_hora_nova(de, para, agora, ultima_busca, proxima):
    nova = muda(Agenda(time.fromisoformat(de)), para, agora, ultima_busca)

    assert nova.hora == time.fromisoformat(para)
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
        depois = nova.muda(time.fromisoformat(outra), agora + um_minuto, agora)
        assert depois.ultima_devida(agora + um_minuto) is None
        assert depois.proxima(agora + um_minuto) == instante(f"2026-12-29 {outra}")


def test_guarda_a_ultima_devida_ate_a_primeira_na_hora_nova_chegar():
    agenda = muda(Agenda(), "14:00", "2026-12-28 10:00", "2026-12-28 05:00")
    assert agenda.anterior_em == instante("2026-12-28 05:00")
    agenda = muda(agenda, "23:00", "2026-12-28 11:00", "2026-12-28 05:00")
    assert (agenda.anterior_em, agenda.desde) == (
        instante("2026-12-28 05:00"), instante("2026-12-29 23:00"))
    agenda = muda(agenda, "08:00", "2026-12-29 23:30", "2026-12-29 23:00")
    assert (agenda.anterior_em, agenda.desde) == (
        instante("2026-12-29 23:00"), instante("2026-12-30 08:00"))


@pytest.mark.parametrize("agenda", [Agenda(), muda(Agenda(), "14:00", "2026-12-28 10:00", None)])
def test_a_mesma_hora_nao_muda_nada(agenda):
    assert agenda.muda(agenda.hora, instante("2026-12-28 15:00"), None) == agenda


@pytest.mark.parametrize("hora, aceita", [
    ("00:00", False), ("02:59", False), ("03:00", True), ("23:59", True)])
def test_a_hora_vai_das_3_as_23h59(hora, aceita):
    if aceita:
        assert Agenda().muda(time.fromisoformat(hora), instante("2026-12-28 15:00"), None)
    else:
        with pytest.raises(HoraForaDoLimite, match="entre 03:00 e 23:59"):
            Agenda().muda(time.fromisoformat(hora), instante("2026-12-28 15:00"), None)


@pytest.mark.parametrize("de, para, mudanca, agora, desde", [
    # Até 3 horas depois da primeira na hora nova, vale a última antes da mudança.
    ("14:00", "05:00", "2026-12-28 10:00", "2026-12-28 10:00", "2026-12-27 14:00"),
    ("05:00", "14:00", "2026-12-28 10:00", "2026-12-29 16:59", "2026-12-28 05:00"),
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

    nova = antes.muda(time.fromisoformat(para), instante(mudanca), ultima)

    assert nova.concluida_desde(instante(agora)) == instante(desde)


def test_mudar_de_novo_logo_depois_da_primeira_na_hora_nova_nao_da_aviso_falso():
    """Às 14:30 do dia 29, a das 14:00 ainda tem prazo e a anterior foi às 05:00 do dia 28, e
    não às 14:00."""
    agenda = muda(Agenda(), "14:00", "2026-12-28 10:00", "2026-12-28 05:00")
    agenda = muda(agenda, "20:00", "2026-12-29 14:30", "2026-12-29 14:00")

    assert agenda.concluida_desde(instante("2026-12-29 14:30")) == instante("2026-12-28 05:00")
    assert agenda.concluida_desde(instante("2026-12-29 17:00")) == instante("2026-12-29 14:00")


def test_a_busca_que_a_mudanca_cancelou_nao_conta_como_atrasada():
    """Às 05:00 em ponto, antes de o worker criar a busca: ela passou para as 14:00."""
    agenda = muda(Agenda(), "14:00", "2026-12-28 05:00", "2026-12-27 05:00")

    assert agenda.proxima(instante("2026-12-28 05:00")) == instante("2026-12-28 14:00")
    assert agenda.concluida_desde(instante("2026-12-28 13:00")) == instante("2026-12-27 05:00")


@pytest.mark.parametrize("semente", range(20))
def test_mudancas_ao_acaso(semente):
    """Com o worker parado a partir de certo dia: antes, exatamente uma busca por dia e nunca
    atrasada; depois, uma vez atrasada, nenhuma mudança tira o aviso, mesmo com a busca que ela
    põe na fila, que ninguém faz."""
    acaso = Random(semente)
    agenda, buscas, atrasada = Agenda(), [instante("2026-12-01 05:00")], False
    ultima = buscas[-1]  # a última na fila, feita ou não
    agora, para = instante("2026-12-01 05:05"), instante("2026-12-20 00:00")
    while agora < instante("2026-12-25 00:00"):
        devida = agenda.ultima_devida(agora)
        if agora < para and devida is not None and buscas[-1] < devida:
            buscas.append(ultima := agora)
        antes = agenda.concluida_desde(agora)
        if acaso.random() < 0.02 and agora < instante("2026-12-22 00:00"):
            nova = time(acaso.randrange(3, 24), acaso.randrange(0, 60, 5))
            depois = agenda.muda(nova, agora, ultima)
            assert depois.concluida_desde(agora) == antes
            if depois != agenda and depois.ultima_devida(agora) is not None:  # a que a rota põe na fila
                ultima = agora
                if agora < para:
                    buscas.append(agora)
            agenda = depois
        assert not atrasada or buscas[-1] < agenda.concluida_desde(agora)
        atrasada = buscas[-1] < agenda.concluida_desde(agora)
        assert not (atrasada and agora < para)
        agora += timedelta(minutes=5)

    dias = [busca.date() for busca in buscas]
    assert dias == [instante(f"2026-12-{dia:02}").date() for dia in range(1, 20)]
    assert atrasada
