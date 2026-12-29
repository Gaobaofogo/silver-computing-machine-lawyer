"""Worker de busca no DJEN (ADR-0016): `python -m apps.api.src.worker`.

O único processo que fala com o DJEN. A cada ciclo, depois das 05:00
(America/Sao_Paulo), cria a busca automática de cada OAB que ainda não tem a de hoje,
e executa a próxima busca de `buscas_djen` cuja hora chegou.

Os logs têm só contagens, durações e tipos de erro: nunca teor, nomes, OABs ou números
de processo. Resultados de casos não cadastrados não são gravados, contados nem
registrados.
"""
from collections.abc import Callable, Iterator
from datetime import date, datetime, time, timedelta, timezone
import logging
import signal
import sys
from time import sleep
from traceback import extract_tb
from uuid import UUID

from sqlmodel import Session, select

from apps.api.src.domain import calendario
from apps.api.src.domain.oab import OabNormal
from apps.api.src.infra import database
from apps.api.src.models.publicacao import BuscaDjen, OrigemBusca, StatusBusca, TipoBusca
from apps.api.src.services.djen import DjenClient, FalhaDjen, busca_ligada
from apps.api.src.services.publicacao import (
    escritorios_por_oab, processos_da_oab, salva_resultados,
)

logger = logging.getLogger(__name__)

HORA_DA_BUSCA = time(5, 0)
JANELA = timedelta(days=30)
PAUSA_ENTRE_CICLOS = 10.0


class Worker:
    def __init__(self, djen: DjenClient, esperar: Callable[[float], None] = sleep):
        self.djen = djen
        self._esperar = esperar
        self._dia_do_aviso: date | None = None

    def run(self) -> None:
        while True:
            if not self.ciclo():
                self._esperar(PAUSA_ENTRE_CICLOS)

    def ciclo(self) -> bool:
        """Executa no máximo uma busca. False se não havia nenhuma a fazer agora."""
        with Session(database.engine) as session:
            self._cria_buscas_do_dia(session)
            busca = self._proxima(session)
            if busca is None:
                return False
            busca_id = busca.busca_id
        self._executa(busca_id)
        return True

    def _cria_buscas_do_dia(self, session: Session) -> None:
        agora = calendario.agora()
        inicio = datetime.combine(agora.date(), HORA_DA_BUSCA, calendario.FUSO)
        if agora < inicio:
            return
        oabs, ilegiveis = escritorios_por_oab(session)
        if ilegiveis and self._dia_do_aviso != agora.date():
            self._dia_do_aviso = agora.date()
            logger.warning("%d usuario(s) com OAB ilegivel ficaram fora da busca", ilegiveis)
        ja_criadas = set(session.exec(select(BuscaDjen.alvo).where(
            BuscaDjen.tipo == TipoBusca.OAB,
            BuscaDjen.origem == OrigemBusca.AUTOMATICA,
            BuscaDjen.created_at >= inicio.astimezone(timezone.utc),
        )).all())
        session.add_all(
            BuscaDjen(tipo=TipoBusca.OAB, alvo=str(oab), origem=OrigemBusca.AUTOMATICA)
            for oab in sorted(oabs) if str(oab) not in ja_criadas)
        session.commit()

    def _proxima(self, session: Session) -> BuscaDjen | None:
        return session.exec(
            select(BuscaDjen)
            .where(BuscaDjen.status == StatusBusca.PENDENTE,
                   BuscaDjen.proxima_tentativa_em <= calendario.agora_utc())
            .order_by(BuscaDjen.proxima_tentativa_em, BuscaDjen.alvo)
            .limit(1)
        ).first()

    def _executa(self, busca_id: UUID) -> None:
        # Nenhuma sessão fica aberta enquanto se espera o DJEN.
        comeco = calendario.agora_utc()
        with Session(database.engine) as session:
            busca = session.get(BuscaDjen, busca_id)
            busca.status = StatusBusca.EM_ANDAMENTO
            busca.iniciada_em = comeco
            busca.tentativas += 1
            busca.erro = None
            oab = OabNormal.da_chave(busca.alvo)
            session.commit()

        erro = None
        novas = 0
        try:
            for novas_da_pagina in self._busca_oab(oab):
                novas += novas_da_pagina
        except FalhaDjen as falha:
            erro = str(falha)
        except Exception as falha:  # um erro nosso não pode parar as outras buscas
            # Só o tipo: a mensagem pode trazer o teor (parâmetros do SQL, por exemplo).
            erro = type(falha).__name__
            local = extract_tb(falha.__traceback__)[-1]
            logger.error("erro inesperado %s em %s:%s", erro, local.filename, local.lineno)

        fim = calendario.agora_utc()
        with Session(database.engine) as session:
            busca = session.get(BuscaDjen, busca_id)
            busca.status = StatusBusca.FALHOU if erro else StatusBusca.CONCLUIDA
            busca.erro = erro
            busca.terminada_em = fim
            session.commit()
        duracao = (fim - comeco).total_seconds()
        if erro:
            logger.error("busca falhou em %.1f s: %s; %d publicacoes novas", duracao, erro, novas)
        else:
            logger.info("busca concluida em %.1f s: %d publicacoes novas", duracao, novas)

    def _busca_oab(self, oab: OabNormal) -> Iterator[int]:
        """Grava cada página assim que chega e diz quantas Publicações são novas nela."""
        hoje = calendario.hoje()
        for grafia in oab.grafias:
            for pagina in self.djen.paginas_da_oab(grafia, oab.uf, hoje - JANELA, hoje):
                with Session(database.engine) as session:
                    processos = processos_da_oab(
                        session, oab, (r.numero for r in pagina.resultados))
                    novas = salva_resultados(session, pagina.resultados, processos)
                yield novas


def main(esperar: Callable[[float], None] = sleep) -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    # Como processo 1 do contêiner, o Python ignoraria o SIGTERM do `docker compose stop`.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    if not busca_ligada():
        logger.warning("busca no DJEN desligada; ligue com DJEN_BUSCA_LIGADA=true e reinicie")
        while True:  # terminar faria o Compose reiniciar o contêiner sem parar
            esperar(3600)
    Worker(DjenClient(), esperar).run()


if __name__ == "__main__":
    main()
