"""Quais OABs são buscadas, quais Processos casam e como um resultado é gravado
(ADR-0015; spec publicacoes-djen)."""
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import Row, delete, func, tuple_, update
from sqlmodel import Session, select

from apps.api.src.domain import calendario
from apps.api.src.domain.agenda_da_busca import HORA_PADRAO, Agenda
from apps.api.src.domain.oab import OabNormal
from apps.api.src.infra.publicacoes import digitos_do_numero
from apps.api.src.models.auth import OabSuplementar, User
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.processo import MovimentoProcessual, Processo
from apps.api.src.models.publicacao import (
    BuscaDjen, OrigemBusca, Publicacao, PublicacaoLeitura, TipoBusca,
)
from apps.api.src.models.vinculo import PapelVinculo, VinculoEscritorio
from apps.api.src.services.djen import ResultadoDjen
from apps.api.src.services.texto_publicacao import texto_limpo

# A busca por OAB cobre estes dias; o que é mais antigo chega como Histórico.
JANELA = timedelta(days=30)


@dataclass(frozen=True)
class OabDeAdvogado:
    """Uma OAB cadastrada de quem é `advogado` num Escritório."""
    user_id: UUID
    nome: str
    escritorio_id: UUID
    informada: str  # como foi cadastrada
    oab: OabNormal | None  # None: não dá para ler, e não é buscada
    desde: datetime  # quando passou a ser buscada para este Escritório
    agenda: Agenda  # a Hora da busca do dono

    def vale_como_a_do_dia(self, busca: BuscaDjen | Row) -> bool:
        """Se a busca desta OAB é a do dia deste dono: qualquer automática, ou a que ele mesmo
        pediu ao mudar de hora."""
        return busca.origem == OrigemBusca.AUTOMATICA or (
            busca.origem == OrigemBusca.HORA_ALTERADA and busca.user_id == self.user_id)


def agenda_de(user: User) -> Agenda:
    return Agenda(hora=user.hora_busca or HORA_PADRAO, desde=user.hora_busca_desde,
                  extra_em=user.busca_extra_em, anterior_em=user.hora_busca_anterior_em,
                  penultima_em=user.hora_busca_penultima_em,
                  antepenultima_em=user.hora_busca_antepenultima_em)


def grava_agenda(user: User, agenda: Agenda) -> None:
    """O inverso de `agenda_de`, sem commit."""
    user.hora_busca = agenda.hora
    user.hora_busca_desde = agenda.desde
    user.busca_extra_em = agenda.extra_em
    user.hora_busca_anterior_em = agenda.anterior_em
    user.hora_busca_penultima_em = agenda.penultima_em
    user.hora_busca_antepenultima_em = agenda.antepenultima_em


def oabs_dos_advogados(session: Session, escritorio_id: UUID | None = None) -> list[OabDeAdvogado]:
    """As OABs a buscar, de um Escritório ou de todos: a única lista delas, usada pelo
    worker e pelo status da busca.

    São a principal e as suplementares. Só contam usuários ativos, e o papel que vale é o do
    Vínculo, não o global. `desde` é o mais recente entre a criação do Vínculo e a busca que o
    Escritório pediu pela OAB nova; `users.updated_at` não serve, porque muda por outros motivos.
    """
    stmt = (
        select(User, VinculoEscritorio.escritorio_id, VinculoEscritorio.created_at)
        .join(VinculoEscritorio, VinculoEscritorio.user_id == User.user_id)
        # Vínculo de Escritório já excluído não conta.
        .join(Escritorio, Escritorio.escritorio_id == VinculoEscritorio.escritorio_id)
        .where(User.ativo, VinculoEscritorio.role == PapelVinculo.ADVOGADO)
        .order_by(User.nome, User.user_id)
    )
    novas = (
        select(BuscaDjen.escritorio_id, BuscaDjen.alvo, func.max(BuscaDjen.created_at))
        .where(BuscaDjen.tipo == TipoBusca.OAB, BuscaDjen.origem == OrigemBusca.OAB_NOVA,
               BuscaDjen.escritorio_id.is_not(None))
        .group_by(BuscaDjen.escritorio_id, BuscaDjen.alvo)
    )
    if escritorio_id is not None:
        stmt = stmt.where(VinculoEscritorio.escritorio_id == escritorio_id)
        novas = novas.where(BuscaDjen.escritorio_id == escritorio_id)
    pedidas = {(quem, alvo): quando for quem, alvo, quando in session.exec(novas).all()}
    oabs = []
    linhas = session.exec(stmt).all()
    suplementares = oabs_suplementares(session, {user.user_id for user, *_ in linhas})
    for user, id_escritorio, vinculada_em in linhas:
        do_usuario = [(user.oab_numero, user.oab_uf)]
        do_usuario += [(extra.numero, extra.uf) for extra in suplementares.get(user.user_id, [])]
        for numero, uf in do_usuario:
            if not (numero or "").strip():
                continue
            oab = OabNormal.ler(numero, uf)
            oabs.append(OabDeAdvogado(
                user_id=user.user_id, nome=user.nome, escritorio_id=id_escritorio, oab=oab,
                informada="/".join(parte.strip() for parte in (numero, uf) if parte),
                desde=max(vinculada_em, pedidas.get((id_escritorio, str(oab)), vinculada_em)),
                agenda=agenda_de(user),
            ))
    return oabs


def oabs_validas_de(session: Session, user_id: UUID,
                    escritorio_id: UUID | None = None) -> list[OabDeAdvogado]:
    """As OABs a buscar de uma pessoa, uma vez por Escritório: neste ou em todos."""
    return [item for item in oabs_dos_advogados(session, escritorio_id)
            if item.user_id == user_id and item.oab is not None]


def pede_buscas(session: Session, oabs: Iterable[OabDeAdvogado], origem: OrigemBusca,
                escritorio_id: UUID, user_id: UUID, quando: datetime) -> None:
    """Põe na fila, sem commit, uma busca por OAB, pedida pela pessoa no Escritório."""
    em_utc = quando.astimezone(timezone.utc)
    session.add_all(
        BuscaDjen(tipo=TipoBusca.OAB, alvo=alvo, origem=origem, escritorio_id=escritorio_id,
                  user_id=user_id, created_at=em_utc, proxima_tentativa_em=em_utc)
        for alvo in sorted({str(item.oab) for item in oabs}))


def oabs_suplementares(session: Session, user_ids: Iterable[UUID]) -> dict[UUID, list[OabSuplementar]]:
    """As OABs suplementares de cada User, por número e UF. Quem não tem fica de fora."""
    por_user: dict[UUID, list[OabSuplementar]] = {}
    for oab in session.exec(
        select(OabSuplementar).where(OabSuplementar.user_id.in_(list(user_ids)))
        .order_by(OabSuplementar.numero, OabSuplementar.uf)
    ):
        por_user.setdefault(oab.user_id, []).append(oab)
    return por_user


def oab_ainda_buscada(session: Session, busca: BuscaDjen) -> bool:
    """Se a busca ainda serve a alguém que se qualifica para a OAB: no Escritório onde foi
    pedida, a pessoa que a pediu, em qualquer um, ou, se ninguém pediu, todos."""
    oab = OabNormal.da_chave(busca.alvo)
    return any(
        item.oab == oab and (busca.escritorio_id in (None, item.escritorio_id)
                             or item.user_id == busca.user_id)
        for item in oabs_dos_advogados(session))


def desde_por_oab(oabs: Iterable[OabDeAdvogado]) -> dict[OabNormal, dict[UUID, datetime]]:
    """Cada OAB legível com os Escritórios onde um dono dela é `advogado`, e desde quando.
    Com mais de um dono no Escritório, vale o mais antigo."""
    por_oab: dict[OabNormal, dict[UUID, datetime]] = {}
    for item in oabs:
        if item.oab is None:
            continue
        escritorios = por_oab.setdefault(item.oab, {})
        escritorios[item.escritorio_id] = min(
            item.desde, escritorios.get(item.escritorio_id, item.desde))
    return por_oab


def processos_da_oab(session: Session, oab: OabNormal, numeros: Iterable[str]) -> list[Processo]:
    """Processos, de qualquer status, com um dos números (20 dígitos) nos Escritórios
    onde um dono da OAB é `advogado`.

    As linhas ficam travadas até o commit: ninguém exclui o Processo nem troca seu
    número entre a comparação e a gravação.
    """
    escritorios = desde_por_oab(oabs_dos_advogados(session)).get(oab)
    if not escritorios:
        return []
    return list(session.exec(
        select(Processo)
        .where(Processo.id_escritorio.in_(escritorios), digitos_do_numero().in_(set(numeros)))
        .with_for_update(read=True)
    ).all())


def processo_do_historico(session: Session, processo_id: UUID, numero: str) -> Processo | None:
    """O Processo que pediu a busca pelo número (20 dígitos), travado até o commit. None
    se foi excluído, se o número já é outro ou se o Escritório não existe mais."""
    return session.exec(
        select(Processo)
        .where(Processo.processo_id == processo_id, digitos_do_numero() == numero,
               Processo.id_escritorio.in_(select(Escritorio.escritorio_id)))
        .with_for_update(read=True)
    ).first()


def salva_resultados(session: Session, resultados: list[ResultadoDjen],
                     processos: list[Processo], dia: date) -> int:
    """Grava, num só commit, uma Publicação por Processo com o número do resultado, cada
    uma com a sua Movimentação. O que já está gravado fica como está, sem ganhar
    Movimentação, a não ser que agora venha cancelado (`_cancela`). `dia` é o da busca: o
    que saiu mais de 30 dias antes é Histórico. Devolve quantas Publicações são novas."""
    por_numero: dict[str, list[UUID]] = {}
    for processo in processos:
        numero = "".join(c for c in processo.numero_processo if c.isdigit())
        por_numero.setdefault(numero, []).append(processo.processo_id)
    gravadas = {tuple(linha) for linha in session.exec(
        select(Publicacao.processo_id, Publicacao.djen_id).where(
            Publicacao.processo_id.in_([p.processo_id for p in processos]),
            Publicacao.djen_id.in_([r.djen_id for r in resultados]),
        )
    ).all()}
    _cancela(session, {
        (processo_id, r.djen_id): r for r in resultados if r.cancelada
        for processo_id in por_numero.get(r.numero, []) if (processo_id, r.djen_id) in gravadas
    })
    novas: list[Publicacao] = []
    for resultado in resultados:
        for processo_id in por_numero.get(resultado.numero, []):
            if (processo_id, resultado.djen_id) in gravadas:
                continue
            gravadas.add((processo_id, resultado.djen_id))
            novas.append(_nova(processo_id, resultado, dia))
    session.add_all(novas)
    session.flush()  # a chave estrangeira da Movimentação exige a Publicação antes
    session.add_all(
        # Histórico e a que já chega cancelada não geram Movimentação.
        _movimentacao(p) for p in novas if not p.historico and p.cancelada_em is None
    )
    session.commit()
    return len(novas)


def _cancela(session: Session, canceladas: dict[tuple[UUID, int], ResultadoDjen]) -> None:
    """Registra o cancelamento das já gravadas, por (Processo, id do DJEN), sem commit: o
    teor fica, a tratada é desfeita e as leituras são apagadas. Só na primeira vez que o
    cancelamento é visto.

    As linhas são travadas antes, sempre na mesma ordem. Quem estiver marcando ou abrindo
    uma delas termina primeiro, e a sua marca é desfeita aqui, ou espera e já a vê cancelada.
    """
    if not canceladas:
        return
    travadas = session.exec(
        select(Publicacao.publicacao_id, Publicacao.processo_id, Publicacao.djen_id)
        .where(tuple_(Publicacao.processo_id, Publicacao.djen_id).in_(list(canceladas)),
               Publicacao.cancelada_em.is_(None))
        .order_by(Publicacao.publicacao_id)
        .with_for_update()
    ).all()
    for publicacao_id, processo_id, djen_id in travadas:
        session.exec(
            update(Publicacao).where(Publicacao.publicacao_id == publicacao_id)
            .values(**_cancelamento(canceladas[processo_id, djen_id]),
                    tratada_em=None, tratada_por=None, nota=None)
        )
        session.exec(delete(PublicacaoLeitura).where(PublicacaoLeitura.publicacao_id == publicacao_id))


def _cancelamento(r: ResultadoDjen) -> dict:
    """Quando e por quê. Sem a data do DJEN, vale a hora em que a busca notou."""
    return {"cancelada_em": r.cancelada_em or calendario.agora_utc(),
            "motivo_cancelamento": r.motivo_cancelamento}


def _movimentacao(p: Publicacao) -> MovimentoProcessual:
    """Movimentação do DJEN: sem status, que só pessoas mudam, e sem o teor (ADR-0017)."""
    descricao = " · ".join(parte for parte in (p.orgao, p.tipo_documento) if parte)
    return MovimentoProcessual(
        processo_id=p.processo_id,
        publicacao_id=p.publicacao_id,
        data_movimento=p.data_disponibilizacao,
        tipo=(p.tipo or "Publicação")[:50],
        descricao=descricao[:2000] or None,
    )


def _nova(processo_id: UUID, r: ResultadoDjen, dia: date) -> Publicacao:
    lidas = (OabNormal.ler(a["numero"], a["uf"]) for a in r.advogados)
    oabs = dict.fromkeys(str(oab) for oab in lidas if oab)
    historico = r.data_disponibilizacao < dia - JANELA
    return Publicacao(
        processo_id=processo_id,
        djen_id=r.djen_id,
        djen_hash=r.djen_hash,
        data_disponibilizacao=r.data_disponibilizacao,
        tribunal=r.tribunal,
        orgao=r.orgao,
        tipo=r.tipo,
        tipo_documento=r.tipo_documento,
        classe=r.classe,
        meio=r.meio,
        link=r.link,
        texto_original=r.texto,
        texto=texto_limpo(r.texto),
        destinatarios=r.destinatarios,
        advogados=r.advogados,
        oabs="".join(f"|{oab}" for oab in oabs) + "|",
        historico=historico,
        # O Histórico e a que já chega cancelada não têm prazo a cumprir: entram tratados, sem autor.
        tratada_em=calendario.agora_utc() if historico or r.cancelada else None,
        **(_cancelamento(r) if r.cancelada else {}),
    )
