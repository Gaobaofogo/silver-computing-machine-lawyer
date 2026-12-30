"""Agenda da busca diária (spec hora-da-busca-djen): só horas, sem banco nem HTTP."""
from datetime import datetime, time, timezone

import pytest

from apps.api.src.domain import agenda_da_busca as agenda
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
    hora, agora = time.fromisoformat(hora), instante(agora)

    for momento in (agora, agora.astimezone(timezone.utc)):  # o dia é sempre o de São Paulo
        assert agenda.ultima_devida(hora, momento) == instante(ultima)
        assert agenda.proxima(hora, momento) == instante(proxima)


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
    assert agenda.concluida_desde(time.fromisoformat(hora), instante(agora)) == instante(desde)


def test_a_primeira_busca_tem_3_horas_a_qualquer_hora():
    assert agenda.prazo_da_primeira(instante("2026-12-28 22:30")) == instante("2026-12-29 01:30")


def test_quem_nunca_escolheu_fica_com_as_5():
    assert agenda.HORA_PADRAO == time(5, 0)
