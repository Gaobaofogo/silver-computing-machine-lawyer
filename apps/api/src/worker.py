"""Worker de busca no DJEN (ADR-0016): `python -m apps.api.src.worker`.

O único processo que fala com o DJEN. A cada ciclo, cria a busca automática de cada OAB
que não tem nenhuma desde a última vez que a hora de um dono dela chegou
(`domain/agenda_da_busca.py`), e executa a próxima busca de `buscas_djen` cuja hora
chegou; as pedidas por alguém vão antes das automáticas. A que alguém pediu ao mudar de hora
vale como a do dia dessa pessoa, e só dela. Uma busca perdida com o servidor desligado roda
assim que ele volta, a qualquer hora. A que falha volta em 30 minutos, até dar certo ou haver outra
mais nova da mesma OAB, automática ou pedida pela mesma pessoa ou pelo mesmo Escritório.
A busca pelo número traz o histórico só do Processo que a pediu.

Só um worker trabalha por vez: no Postgres, `run()` espera uma trava (advisory lock) que
vale enquanto a conexão dela viver. Outros bancos (SQLite dos testes) não têm a trava.

Os logs têm só contagens, durações e tipos de erro: nunca teor, nomes, OABs ou números
de processo. Resultados de casos não cadastrados não são gravados, contados nem
registrados.
"""
from collections.abc import Callable, Iterator
from datetime import date, datetime, timedelta, timezone
import logging
import signal
import sys
from time import sleep
from traceback import extract_tb
from uuid import UUID

from sqlalchemy import Connection, and_, exists, or_, text
from sqlalchemy.orm import aliased
from sqlmodel import Session, select

from apps.api.src.domain import calendario
from apps.api.src.domain.oab import OabNormal
from apps.api.src.infra import database
from apps.api.src.models.auth import User
from apps.api.src.models.publicacao import BuscaDjen, OrigemBusca, StatusBusca, TipoBusca
from apps.api.src.services.djen import DjenClient, FalhaDjen, busca_ligada
from apps.api.src.services.publicacao import (
    JANELA, OabDeAdvogado, desde_por_oab, oab_ainda_buscada, oabs_dos_advogados, processo_do_historico,
    processos_da_oab, salva_resultados,
)

logger = logging.getLogger(__name__)

PAUSA_ENTRE_CICLOS = 10.0
NOVA_TENTATIVA = timedelta(minutes=30)
# Número arbitrário e fixo: a trava é a mesma para todo worker do mesmo banco.
CHAVE_DA_TRAVA = 7_016_016


def _falta_buscar(donos: list[OabDeAdvogado], recentes: list[BuscaDjen], agora: datetime) -> bool:
    """Se falta a busca automática de uma OAB, para algum dos seus donos. `recentes` são as
    buscas dela, ao menos desde a última devida de cada dono.

    Quem já tinha a OAB na sua hora precisa de uma criada desde então: automática, ou a que
    essa pessoa mesma pediu ao mudar de hora. Se mudou e a nova ainda não chegou, de nenhuma.
    Quem passou a tê-la depois só precisa de uma, automática ou pedida, que olhe os Processos do
    Escritório; a de um colega que já a tinha serve."""
    [escritorios] = desde_por_oab(donos).values()
    for dono in donos:
        if dono.desde <= dono.agenda.devida_ate(agora):
            devida = dono.agenda.ultima_devida(agora)
            if devida is not None and not any(
                    busca.created_at >= devida and _e_a_do_dia(busca, dono) for busca in recentes):
                return True
            continue
        colegas = [outro for outro in donos if outro.escritorio_id == dono.escritorio_id]
        if not any(_olha_o_escritorio(busca, colegas, escritorios[dono.escritorio_id], recentes)
                   for busca in recentes):
            return True
    return False


def _e_a_do_dia(busca: BuscaDjen, dono: OabDeAdvogado) -> bool:
    return busca.origem == OrigemBusca.AUTOMATICA or (
        busca.origem == OrigemBusca.HORA_ALTERADA and busca.user_id == dono.user_id)


def _olha_o_escritorio(busca: BuscaDjen, donos: list[OabDeAdvogado], desde: datetime,
                       recentes: list[BuscaDjen]) -> bool:
    """Se a busca já olhou, ou ainda vai olhar, os Processos do Escritório de `donos`, que tem a
    OAB desde `desde`. A do dia de um deles conta onde quer que tenha sido pedida."""
    if busca.escritorio_id not in (None, donos[0].escritorio_id) and not any(
            _e_a_do_dia(busca, dono) for dono in donos):
        return False
    if busca.status == StatusBusca.FALHOU:  # roda de novo, a não ser que outra a substitua
        return not any(outra.created_at > busca.created_at
                       and (outra.escritorio_id in (None, busca.escritorio_id)
                            or (outra.user_id is not None and outra.user_id == busca.user_id))
                       for outra in recentes)
    return busca.status == StatusBusca.PENDENTE or busca.iniciada_em >= desde


class Worker:
    def __init__(self, djen: DjenClient, esperar: Callable[[float], None] = sleep):
        self.djen = djen
        self._esperar = esperar
        self._dia_do_aviso: date | None = None

    def run(self) -> None:
        trava = self._espera_a_vez()
        self._retoma_interrompidas()
        while True:
            if trava is not None:
                # Se a conexão caiu, a trava se perdeu e outro worker pode ter começado:
                # o erro encerra este processo, e o Compose o reinicia na fila.
                trava.execute(text("SELECT 1"))
            if not self.ciclo():
                self._esperar(PAUSA_ENTRE_CICLOS)

    def _espera_a_vez(self) -> Connection | None:
        """Volta com a conexão que segura a trava, quando nenhum outro worker a tem."""
        if database.engine.dialect.name != "postgresql":
            return None
        # AUTOCOMMIT: a trava é da conexão, e nenhuma transação fica aberta com ela.
        conexao = database.engine.connect().execution_options(isolation_level="AUTOCOMMIT")
        avisou = False
        # Tentar em vez de bloquear no banco: assim o SIGTERM encerra a espera na hora.
        while not conexao.scalar(text("SELECT pg_try_advisory_lock(:chave)"),
                                 {"chave": CHAVE_DA_TRAVA}):
            if not avisou:
                avisou = True
                logger.warning("outro worker esta trabalhando; esperando ele terminar")
            self._esperar(PAUSA_ENTRE_CICLOS)
        return conexao

    def _retoma_interrompidas(self) -> None:
        """Só com a trava na mão: sem outro worker, `em_andamento` é resto de um que parou."""
        with Session(database.engine) as session:
            interrompidas = session.exec(
                select(BuscaDjen).where(BuscaDjen.status == StatusBusca.EM_ANDAMENTO)
                .with_for_update()).all()
            for busca in interrompidas:
                busca.status = StatusBusca.PENDENTE
            session.commit()
        if interrompidas:
            logger.info("%d busca(s) interrompida(s) de volta a fila", len(interrompidas))

    def ciclo(self) -> bool:
        """Executa, ou descarta, no máximo uma busca. False se não havia nenhuma a fazer agora."""
        with Session(database.engine) as session:
            self._cria_buscas_devidas(session)
            busca = self._proxima(session)
            if busca is None:
                return False
            if busca.tipo == TipoBusca.OAB and not oab_ainda_buscada(session, busca):
                # O advogado saiu ou trocou de OAB com a busca na fila: ela não serve a mais ninguém.
                session.delete(busca)
                session.commit()
                return True
            busca_id = busca.busca_id
        self._executa(busca_id)
        return True

    def _cria_buscas_devidas(self, session: Session) -> None:
        devidas = self._devidas(session)
        if not devidas:
            return
        # Mudar a hora trava a linha da pessoa. Com as dos donos na mão, sempre na mesma ordem, a
        # conta é refeita: a mudança salva entre a leitura e a trava já aparece, e a que vier
        # depois espera e já vê a busca criada aqui.
        travados = set(session.exec(
            select(User.user_id)
            .where(User.user_id.in_({dono.user_id for donos in devidas.values() for dono in donos}))
            .order_by(User.user_id).with_for_update(key_share=True)).all())
        session.expire_all()
        session.add_all(
            BuscaDjen(tipo=TipoBusca.OAB, alvo=str(oab), origem=OrigemBusca.AUTOMATICA)
            for oab, donos in self._devidas(session).items()
            # Um dono que apareceu agora não foi travado: a OAB fica para o próximo ciclo.
            if travados.issuperset(dono.user_id for dono in donos))
        session.commit()

    def _devidas(self, session: Session) -> dict[OabNormal, list[OabDeAdvogado]]:
        """As OABs a que falta a busca automática, em ordem, com os seus donos."""
        agora = calendario.agora()
        cadastradas = oabs_dos_advogados(session)
        ilegiveis = len({item.user_id for item in cadastradas if item.oab is None})
        if ilegiveis and self._dia_do_aviso != agora.date():
            self._dia_do_aviso = agora.date()
            logger.warning("%d usuario(s) com OAB ilegivel ficaram fora da busca", ilegiveis)
        donos: dict[OabNormal, list[OabDeAdvogado]] = {}
        for item in cadastradas:
            if item.oab is not None:
                donos.setdefault(item.oab, []).append(item)
        if not donos:
            return {}
        desde = min(item.agenda.devida_ate(agora) for item in cadastradas)
        recentes: dict[str, list[BuscaDjen]] = {}
        for busca in session.exec(select(BuscaDjen).where(
            BuscaDjen.tipo == TipoBusca.OAB,
            BuscaDjen.created_at >= desde.astimezone(timezone.utc),
        )).all():
            recentes.setdefault(busca.alvo, []).append(busca)
        return {oab: donos[oab] for oab in sorted(donos)
                if _falta_buscar(donos[oab], recentes.get(str(oab), []), agora)}

    def _proxima(self, session: Session) -> BuscaDjen | None:
        mais_nova = aliased(BuscaDjen)
        substituida = exists().where(
            mais_nova.tipo == TipoBusca.OAB,
            mais_nova.alvo == BuscaDjen.alvo,
            mais_nova.created_at > BuscaDjen.created_at,
            # A pedida só vale para o Escritório onde foi pedida e para quem a pediu, e não
            # para os outros que têm a mesma OAB.
            or_(mais_nova.escritorio_id.is_(None),
                mais_nova.escritorio_id == BuscaDjen.escritorio_id,
                mais_nova.user_id == BuscaDjen.user_id),
        )
        return session.exec(
            select(BuscaDjen)
            .where(or_(BuscaDjen.status == StatusBusca.PENDENTE,
                       and_(BuscaDjen.status == StatusBusca.FALHOU, ~substituida)),
                   BuscaDjen.proxima_tentativa_em <= calendario.agora_utc())
            # As pedidas por alguém, de qualquer origem, antes das automáticas.
            .order_by(BuscaDjen.origem == OrigemBusca.AUTOMATICA,
                      BuscaDjen.proxima_tentativa_em, BuscaDjen.alvo)
            .limit(1)
        ).first()

    @staticmethod
    def _trava(session: Session, busca_id: UUID) -> BuscaDjen | None:
        """A busca, travada até o commit, ou None se não existe mais: trocar o número ou
        excluir o Processo a apaga, e gravar numa linha que sumiu derrubaria o worker."""
        return session.get(BuscaDjen, busca_id, with_for_update=True)

    def _executa(self, busca_id: UUID) -> None:
        # Nenhuma sessão fica aberta enquanto se espera o DJEN.
        comeco = calendario.agora_utc()
        with Session(database.engine) as session:
            busca = self._trava(session, busca_id)
            if busca is None:  # excluída junto com o Processo
                return
            busca.status = StatusBusca.EM_ANDAMENTO
            busca.iniciada_em = comeco
            busca.terminada_em = None
            busca.tentativas += 1
            busca.erro = None
            if busca.tipo == TipoBusca.PROCESSO:
                paginas = self._busca_historico(busca.processo_id, busca.alvo)
            else:
                paginas = self._busca_oab(OabNormal.da_chave(busca.alvo))
            session.commit()

        erro = None
        nivel = logging.WARNING
        novas = 0
        try:
            for novas_da_pagina in paginas:
                novas += novas_da_pagina
        except FalhaDjen as falha:
            erro = str(falha)
            if falha.status == 422:  # o DJEN não aceitou o pedido: engano nosso
                nivel = logging.ERROR
        except Exception as falha:  # um erro nosso não pode parar as outras buscas
            # Só o tipo: a mensagem pode trazer o teor (parâmetros do SQL, por exemplo).
            erro = type(falha).__name__
            nivel = logging.ERROR
            local = extract_tb(falha.__traceback__)[-1]
            logger.error("erro inesperado %s em %s:%s", erro, local.filename, local.lineno)

        fim = calendario.agora_utc()
        with Session(database.engine) as session:
            busca = self._trava(session, busca_id)
            if busca is None:
                return
            busca.status = StatusBusca.FALHOU if erro else StatusBusca.CONCLUIDA
            busca.erro = erro
            busca.terminada_em = fim
            if erro:
                busca.proxima_tentativa_em = fim + NOVA_TENTATIVA
            session.commit()
        duracao = (fim - comeco).total_seconds()
        if erro:
            logger.log(nivel, "busca falhou em %.1f s: %s; %d publicacoes novas; nova tentativa em %d min",
                       duracao, erro, novas, NOVA_TENTATIVA.total_seconds() // 60)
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
                    novas = salva_resultados(session, pagina.resultados, processos, hoje)
                yield novas

    def _busca_historico(self, processo_id: UUID, numero: str) -> Iterator[int]:
        """Como `_busca_oab`, para o Processo que pediu. Para sem erro quando ele já não
        existe ou tem outro número: não há mais o que buscar."""
        hoje = calendario.hoje()
        with Session(database.engine) as session:
            if processo_do_historico(session, processo_id, numero) is None:
                return
        for pagina in self.djen.paginas_do_processo(numero):
            with Session(database.engine) as session:
                processo = processo_do_historico(session, processo_id, numero)
                if processo is None:
                    return
                novas = salva_resultados(session, pagina.resultados, [processo], hoje)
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
