"""Agenda da busca diária no DJEN (ADR-0016, emenda; spec hora-da-busca-djen).

O único lugar que faz contas com a Hora da busca: o worker, o status e a rota que muda a
hora perguntam aqui, ou um buscaria numa hora e o outro avisaria do atraso em outra. Não usa
o banco nem o DJEN.

A unidade não é o dia, e sim a última vez que a hora chegou, que pode ter sido ontem.
"""
from dataclasses import dataclass
from datetime import datetime, time, timedelta

from apps.api.src.domain.calendario import FUSO

HORA_PADRAO = time(5, 0)
HORA_MINIMA = time(3, 0)
HORA_DA_EXTRA = time(5, 0)
PRAZO = timedelta(hours=3)  # para terminar a busca do dia, ou a primeira de uma OAB nova
_UM_DIA = timedelta(days=1)
_INSTANTE = timedelta(microseconds=1)


class HoraForaDoLimite(ValueError):
    """A hora pedida vem antes de `HORA_MINIMA`."""

    def __init__(self) -> None:
        super().__init__("Escolha uma hora entre 03:00 e 23:59. Antes das 03:00, as publicações "
                         "do dia podem ainda não estar no DJEN.")


@dataclass(frozen=True)
class Agenda:
    """A Hora da busca de uma pessoa e o que sobrou da última mudança: as colunas
    `hora_busca*` e `busca_extra_em` de `users`. Sem mudança, os outros campos são None e a hora
    sempre valeu; com ela, só `extra_em` pode faltar."""
    hora: time = HORA_PADRAO
    desde: datetime | None = None  # a primeira busca nesta hora, que pode ser a da própria mudança
    extra_em: datetime | None = None  # a busca extra, sempre antes de `desde`
    # As três últimas devidas antes da mudança, da mais nova à mais antiga. Duas delas (a extra e
    # a primeira na hora nova) podem estar ainda no prazo; a terceira diz se já havia atraso.
    anterior_em: datetime | None = None
    penultima_em: datetime | None = None
    antepenultima_em: datetime | None = None

    def ultima_devida(self, agora: datetime) -> datetime | None:
        """A última vez que uma busca venceu, incluindo agora: a que o worker deve. Conta a extra
        e a feita no momento da mudança. None se nada venceu desde a mudança."""
        if self.desde is None:
            return _ultima_vez(self.hora, agora)
        if agora >= self.desde:
            return max(_ultima_vez(self.hora, agora), self.desde)
        return self.extra_em if self.extra_em is not None and agora >= self.extra_em else None

    def devida_ate(self, quando: datetime) -> datetime:
        """A última devida até `quando`, mesmo de antes da mudança. Antes das guardadas não se
        sabe mais a hora de então: supõe a da mais antiga delas."""
        devida = self.ultima_devida(quando)
        if devida is not None:
            return devida
        guardadas = [marco for marco in (self.anterior_em, self.penultima_em, self.antepenultima_em)
                     if marco is not None]
        for marco in guardadas:
            if quando >= marco:
                return marco
        return _ultima_vez(guardadas[-1].astimezone(FUSO).time(), quando)

    def proxima(self, agora: datetime) -> datetime:
        """A próxima busca depois de agora, que pode ser a extra."""
        extra = self.extra_a_vir(agora)
        if extra is not None:
            return extra
        if self.desde is not None and agora < self.desde:
            return self.desde
        return _ultima_vez(self.hora, agora) + _UM_DIA

    def extra_a_vir(self, agora: datetime) -> datetime | None:
        """A busca extra, enquanto ela não chega."""
        return self.extra_em if self.extra_em is not None and agora < self.extra_em else None

    def concluida_desde(self, agora: datetime) -> datetime:
        """A última busca precisa ter terminado a partir daqui: a devida mais recente cujo
        prazo já acabou."""
        return self.devida_ate(agora - PRAZO)

    def muda(self, hora: time, agora: datetime, ultima_busca: datetime | None) -> "Agenda":
        """A agenda depois de escolher `hora`. `ultima_busca` é quando a última busca do dia
        desta pessoa entrou na fila, qualquer que seja o status dela; a extra também é uma.

        Se a de hoje já foi feita, a hora nova vale a partir de amanhã. Se não, a partir de hoje
        ou, se ela já passou, de agora. Se até lá passarem mais de 24 horas sem busca, há uma
        extra, que também pode ser agora. Nos dois casos de "agora", `ultima_devida(agora)` passa
        a ser `agora`, e quem salva a mudança põe essa busca na fila."""
        if hora < HORA_MINIMA:
            raise HoraForaDoLimite()
        if hora == self.hora:
            return self
        devida = self.devida_ate(agora)
        feita = ultima_busca is not None and ultima_busca >= devida
        de_hoje = _na_hora(hora, agora)
        feita_hoje = feita and devida.astimezone(FUSO).date() == de_hoje.date()
        desde = de_hoje + _UM_DIA if feita_hoje else max(de_hoje, agora)
        # A que não foi feita não encurta o intervalo: a mudança a cancela.
        com_busca = devida if feita else self._antes_de(devida)
        # Cancelada ainda no prazo, ninguém mais espera por ela; depois dele, o atraso continua.
        anterior = devida if agora >= devida + PRAZO else com_busca
        penultima = self._antes_de(anterior)
        return Agenda(
            hora=hora,
            desde=desde,
            extra_em=_extra(com_busca, agora, desde, feita_hoje),
            anterior_em=anterior,
            penultima_em=penultima,
            antepenultima_em=self._antes_de(penultima),
        )

    def _antes_de(self, devida: datetime) -> datetime:
        return self.devida_ate(devida - _INSTANTE)


def prazo_da_primeira(desde: datetime) -> datetime:
    """Até quando a primeira busca de um Vínculo ou OAB, criado em `desde`, pode terminar."""
    return desde + PRAZO


def _extra(ultima: datetime, agora: datetime, desde: datetime, feita_hoje: bool) -> datetime | None:
    """Quando é a busca extra entre a `ultima` e a primeira na hora nova, `desde`, se precisa: às
    05:00 do dia desta, se ainda vêm antes dela, ou agora, se a de hoje falta."""
    if desde - ultima <= _UM_DIA or desde == agora:
        return None
    as_5 = _na_hora(HORA_DA_EXTRA, desde)
    if agora < as_5 < desde:
        return as_5
    return None if feita_hoje else agora


def _na_hora(hora: time, quando: datetime) -> datetime:
    """A `hora` no dia de `quando`, em São Paulo."""
    return datetime.combine(quando.astimezone(FUSO).date(), hora, FUSO)


def _ultima_vez(hora: time, quando: datetime) -> datetime:
    vez = _na_hora(hora, quando)
    return vez if quando >= vez else vez - _UM_DIA
