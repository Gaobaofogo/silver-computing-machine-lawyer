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
    `hora_busca*` de `users`. Sem mudança, os outros campos são None e a hora sempre valeu;
    com ela, os três vêm preenchidos."""
    hora: time = HORA_PADRAO
    desde: datetime | None = None  # a primeira busca nesta hora, que pode ser a da própria mudança
    anterior_em: datetime | None = None  # a última devida antes da mudança
    penultima_em: datetime | None = None  # a devida antes de `anterior_em`

    def ultima_devida(self, agora: datetime) -> datetime | None:
        """A última vez que a hora chegou, incluindo agora: a busca que o worker deve. Se ela não
        chegou desde a mudança, é a busca feita no momento da mudança ou, sem ela, None."""
        vez = _ultima_vez(self.hora, agora)
        if self.desde is None:
            return vez
        return None if agora < self.desde else max(vez, self.desde)

    def devida_ate(self, quando: datetime) -> datetime:
        """A última devida até `quando`, mesmo de antes da mudança. Antes de `penultima_em` não
        se sabe mais a hora de então: supõe a dela."""
        devida = self.ultima_devida(quando)
        if devida is not None:
            return devida
        for marco in (self.anterior_em, self.penultima_em):
            if quando >= marco:
                return marco
        return _ultima_vez(self.penultima_em.astimezone(FUSO).time(), quando)

    def proxima(self, agora: datetime) -> datetime:
        """A próxima vez que a hora chega, depois de agora."""
        if self.desde is not None and agora < self.desde:
            return self.desde
        return _ultima_vez(self.hora, agora) + _UM_DIA

    def concluida_desde(self, agora: datetime) -> datetime:
        """A última busca precisa ter terminado a partir daqui: a devida mais recente cujo
        prazo já acabou."""
        return self.devida_ate(agora - PRAZO)

    def muda(self, hora: time, agora: datetime, ultima_busca: datetime | None) -> "Agenda":
        """A agenda depois de escolher `hora`. `ultima_busca` é quando a última busca do dia
        desta pessoa entrou na fila, qualquer que seja o status dela.

        Se a de hoje já foi feita, a hora nova vale a partir de amanhã. Se não, a partir de hoje
        ou, se ela já passou, de agora: `ultima_devida(agora)` passa a ser `agora`, e quem salva a
        mudança põe essa busca na fila."""
        if hora < HORA_MINIMA:
            raise HoraForaDoLimite()
        if hora == self.hora:
            return self
        anterior = self.devida_ate(agora)
        feita = ultima_busca is not None and ultima_busca >= anterior
        de_hoje = _na_hora(hora, agora)
        feita_hoje = feita and anterior.astimezone(FUSO).date() == de_hoje.date()
        if feita_hoje:
            desde = de_hoje + _UM_DIA
        else:
            desde = max(de_hoje, agora)
        if not feita and agora < anterior + PRAZO:
            # A mudança cancela uma busca ainda no prazo: ninguém mais espera por ela.
            anterior = self._antes_de(anterior)
        return Agenda(
            hora=hora,
            desde=desde,
            anterior_em=anterior,
            penultima_em=self._antes_de(anterior),
        )

    def _antes_de(self, devida: datetime) -> datetime:
        return self.devida_ate(devida - _INSTANTE)


def prazo_da_primeira(desde: datetime) -> datetime:
    """Até quando a primeira busca de um Vínculo ou OAB, criado em `desde`, pode terminar."""
    return desde + PRAZO


def _na_hora(hora: time, quando: datetime) -> datetime:
    """A `hora` no dia de `quando`, em São Paulo."""
    return datetime.combine(quando.astimezone(FUSO).date(), hora, FUSO)


def _ultima_vez(hora: time, quando: datetime) -> datetime:
    vez = _na_hora(hora, quando)
    return vez if quando >= vez else vez - _UM_DIA
