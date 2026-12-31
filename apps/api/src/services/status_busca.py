"""Status da busca no DJEN para quem consulta (specs publicacoes-djen e hora-da-busca-djen,
"Search status").

Quem é `advogado` no Escritório vê só as próprias OABs; o `assistente` vê as de todos.

Calculado de `buscas_djen` e do relógio, nunca de um aviso do worker: um worker parado
também aparece. Cada OAB é julgada pela hora do seu dono. Nada aqui revela outro
Escritório: a busca pedida nele só conta se foi o dono da OAB, entre os que a visão mostra,
quem a pediu, e a feita na hora escolhida por alguém de lá não conta.
"""
from collections.abc import Iterable
from dataclasses import dataclass, field, replace
from datetime import datetime, time
from typing import Literal
from uuid import UUID

from sqlalchemy import Row, and_, or_
from sqlmodel import Session, select

from apps.api.src.domain import calendario
from apps.api.src.domain.agenda_da_busca import prazo_da_primeira
from apps.api.src.infra.database import get_vinculo_by_user_escritorio
from apps.api.src.models.auth import User
from apps.api.src.models.publicacao import BuscaDjen, OrigemBusca, StatusBusca, TipoBusca
from apps.api.src.models.vinculo import PapelVinculo
from apps.api.src.services.buscar_agora import disponivel_em
from apps.api.src.services.djen import busca_ligada
from apps.api.src.services.publicacao import OabDeAdvogado, agenda_de, oabs_dos_advogados


@dataclass(frozen=True)
class StatusDaBusca:
    estado: Literal["em_dia", "buscando", "atrasada", "sem_oab", "desligada"]
    visao: Literal["propria", "escritorio"] = "escritorio"
    # A mais antiga das últimas buscas concluídas; None se falta a de alguma OAB.
    atualizado_em: datetime | None = None
    desde: datetime | None = None  # atrasada: desde quando não funciona
    advogados_afetados: list[OabDeAdvogado] = field(default_factory=list)  # vazia se forem todos
    oabs_invalidas: list[OabDeAdvogado] = field(default_factory=list)
    # Em qualquer estado com OAB: uma busca espera a vez ou está rodando. A que falhou e
    # espera a nova tentativa não conta aqui, e sim em `falhou`.
    busca_em_curso: bool = False
    falhou: bool = False  # a busca mais nova de alguma OAB
    # Quando a pessoa pode pedir outra; None: já pode, ou é assistente e não pede.
    buscar_agora_em: datetime | None = None
    # Só na visão própria: ninguém vê a hora de outra pessoa.
    hora_busca: time | None = None
    proxima_busca_em: datetime | None = None  # None também sem busca a fazer
    busca_extra_em: datetime | None = None  # a mesma `proxima_busca_em`, se ela for a extra


def status_da_busca(session: Session, escritorio_id: UUID, user_id: UUID) -> StatusDaBusca:
    """O papel que decide a visão é o do Vínculo neste Escritório, não o global."""
    vinculo = get_vinculo_by_user_escritorio(session, user_id, escritorio_id)
    propria = vinculo is not None and vinculo.role == PapelVinculo.ADVOGADO
    visao = "propria" if propria else "escritorio"
    if busca_ligada():
        status = _estado(session, escritorio_id, user_id if propria else None)
    else:
        status = StatusDaBusca("desligada")
    status = replace(status, visao=visao)
    if not propria:
        return status
    agenda = agenda_de(session.get(User, user_id))
    status = replace(status, hora_busca=agenda.hora)
    if status.estado == "desligada":
        return status
    status = replace(status, buscar_agora_em=disponivel_em(session, user_id))
    if status.estado == "sem_oab":
        return status
    agora = calendario.agora()
    return replace(status, proxima_busca_em=agenda.proxima(agora), busca_extra_em=agenda.extra_a_vir(agora))


def _estado(session: Session, escritorio_id: UUID, so_de: UUID | None) -> StatusDaBusca:
    """Das OABs do User `so_de` ou, sem ele, das de todo o Escritório."""
    do_escritorio = oabs_dos_advogados(session, escritorio_id)
    cadastradas = [item for item in do_escritorio if so_de is None or item.user_id == so_de]
    invalidas = [item for item in cadastradas if item.oab is None]
    validas = [item for item in cadastradas if item.oab is not None]
    if not validas:
        return StatusDaBusca("sem_oab", oabs_invalidas=invalidas)

    agora = calendario.agora()
    # Todos os donos da OAB no Escritório, mesmo os que a visão não mostra: o worker não a
    # busca de novo para um Vínculo novo quando um colega já a tinha.
    donos = {item.oab: [outro for outro in do_escritorio if outro.oab == item.oab] for item in validas}
    desde = {oab: min(dono.desde for dono in donos[oab]) for oab in donos}
    contam = {oab: _buscas_que_contam(
        session, escritorio_id, donos[oab], {item.user_id for item in validas if item.oab == oab},
        desde[oab]) for oab in donos}
    ultimas = {oab: _ultima_concluida(contam[oab], desde[oab]) for oab in donos}
    atrasados = [item for item in validas
                 if _atrasada(item, donos[item.oab], ultimas[item.oab], desde[item.oab], agora)]
    em_curso = any(busca.status in (StatusBusca.PENDENTE, StatusBusca.EM_ANDAMENTO)
                   for buscas in contam.values() for busca in buscas)
    # A mais nova falhou e espera a nova tentativa. As mais antigas foram substituídas.
    falhou = any(buscas and buscas[-1].status == StatusBusca.FALHOU for buscas in contam.values())
    if atrasados:
        return StatusDaBusca(
            "atrasada", desde=min(ultimas[item.oab] or desde[item.oab] for item in atrasados),
            oabs_invalidas=invalidas, busca_em_curso=em_curso, falhou=falhou,
            advogados_afetados=atrasados if len(atrasados) < len(validas) else [])
    falta_alguma = None in ultimas.values()
    return StatusDaBusca(
        "buscando" if falta_alguma or em_curso or falhou else "em_dia",
        oabs_invalidas=invalidas, busca_em_curso=em_curso, falhou=falhou,
        atualizado_em=None if falta_alguma else min(ultimas.values()))


def _atrasada(item: OabDeAdvogado, donos: list[OabDeAdvogado], ultima: datetime | None,
              desde: datetime, agora: datetime) -> bool:
    """Se a última busca concluída da OAB é antiga demais para a hora do dono `item`. Quem
    passou a ter a OAB depois da sua hora é julgado pela dos colegas que já a tinham."""
    if ultima is None:
        return agora >= prazo_da_primeira(desde)

    def concluida_desde(dono: OabDeAdvogado) -> datetime | None:
        limite = dono.agenda.concluida_desde(agora)
        return limite if dono.desde <= limite else None

    limites = [concluida_desde(item)]
    if limites == [None]:
        limites = [concluida_desde(dono) for dono in donos]
    return any(limite is not None and ultima < limite for limite in limites)


def _buscas_que_contam(session: Session, escritorio_id: UUID, donos: list[OabDeAdvogado],
                       da_visao: set[UUID], desde: datetime) -> list[Row]:
    """As buscas da OAB que contam, da mais antiga à mais nova: as pedidas neste Escritório,
    as que um dono `da_visao` pediu em qualquer um, e as do dia dos `donos`, que são todos os
    deste Escritório: as automáticas que o worker fez por causa deles e as que uma mudança de
    hora deles pediu, onde quer que tenha sido feita.

    A automática não diz de quem é a hora, e a da hora escolhida em outro Escritório não pode
    aparecer aqui. Ela é nossa se a hora de um dono chegou depois da automática anterior e da
    que ele mesmo pediu ao mudar de hora, ou se nenhuma ainda olhou os Processos do Escritório. Se a nossa última falhou, a seguinte
    também conta: ela a substituiu, e a que falhou não roda mais.
    """
    buscas = session.exec(
        select(BuscaDjen.origem, BuscaDjen.user_id, BuscaDjen.status, BuscaDjen.created_at,
               BuscaDjen.iniciada_em, BuscaDjen.terminada_em)
        .where(BuscaDjen.tipo == TipoBusca.OAB, BuscaDjen.alvo == str(donos[0].oab),
               or_(BuscaDjen.escritorio_id.is_(None), BuscaDjen.escritorio_id == escritorio_id,
                   BuscaDjen.user_id.in_(da_visao),
                   and_(BuscaDjen.origem == OrigemBusca.HORA_ALTERADA,
                        BuscaDjen.user_id.in_({dono.user_id for dono in donos}))))
        .order_by(BuscaDjen.created_at)).all()
    contam: list[Row] = []
    olhou = False
    anterior: datetime | None = None  # a automática anterior, de quem quer que seja
    da_mudanca: dict[UUID, datetime] = {}  # a última que cada um pediu ao mudar de hora
    for busca in buscas:
        if busca.origem == OrigemBusca.HORA_ALTERADA:
            da_mudanca[busca.user_id] = busca.created_at
        elif busca.origem == OrigemBusca.AUTOMATICA:
            devidas = [(dono, dono.agenda.devida_ate(busca.created_at)) for dono in donos]
            na_nossa_hora = any(
                dono.desde <= devida and all(feita is None or feita < devida
                                             for feita in (anterior, da_mudanca.get(dono.user_id)))
                for dono, devida in devidas)
            anterior = busca.created_at
            if olhou and not na_nossa_hora and contam[-1].status != StatusBusca.FALHOU:
                continue
        contam.append(busca)
        olhou = (olhou or busca.status == StatusBusca.PENDENTE
                 or (busca.iniciada_em is not None and busca.iniciada_em >= desde))
    return contam


def _ultima_concluida(buscas: list[Row], desde: datetime) -> datetime | None:
    """A que começou antes de `desde` não olhou os Processos deste Escritório."""
    return max((busca.terminada_em for busca in buscas
                if busca.status == StatusBusca.CONCLUIDA and busca.iniciada_em >= desde), default=None)


def status_da_busca_to_dict(status: StatusDaBusca) -> dict:
    return {
        "visao": status.visao,
        "estado": status.estado,
        "atualizado_em": status.atualizado_em.isoformat() if status.atualizado_em else None,
        "desde": status.desde.isoformat() if status.desde else None,
        "advogados_afetados": _nomeadas(status.advogados_afetados),
        "oabs_invalidas": _nomeadas(status.oabs_invalidas),
        "busca_em_curso": status.busca_em_curso,
        "falhou": status.falhou,
        "buscar_agora_em": status.buscar_agora_em.isoformat() if status.buscar_agora_em else None,
        "hora_busca": status.hora_busca.strftime("%H:%M") if status.hora_busca else None,
        "proxima_busca_em": status.proxima_busca_em.isoformat() if status.proxima_busca_em else None,
        "busca_extra_em": status.busca_extra_em.isoformat() if status.busca_extra_em else None,
    }


def _nomeadas(oabs: Iterable[OabDeAdvogado]) -> list[dict]:
    return [{"nome": item.nome, "oab": str(item.oab or item.informada)} for item in oabs]
