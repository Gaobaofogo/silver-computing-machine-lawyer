"""Quais OABs são buscadas, quais Processos casam e como um resultado é gravado
(ADR-0015; spec publicacoes-djen)."""
from collections.abc import Iterable
from uuid import UUID

from sqlalchemy import func
from sqlmodel import Session, select

from apps.api.src.domain import calendario
from apps.api.src.domain.oab import OabNormal
from apps.api.src.models.auth import User
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.processo import Processo
from apps.api.src.models.publicacao import Publicacao
from apps.api.src.models.vinculo import PapelVinculo, VinculoEscritorio
from apps.api.src.services.djen import ResultadoDjen
from apps.api.src.services.texto_publicacao import texto_limpo


def escritorios_por_oab(session: Session) -> tuple[dict[OabNormal, set[UUID]], int]:
    """Cada OAB a buscar com os Escritórios onde um dono dela é `advogado`, e quantos
    usuários têm OAB que não dá para ler.

    Só contam usuários ativos, e o papel que vale é o do Vínculo, não o global.
    """
    linhas = session.exec(
        select(User.user_id, User.oab_numero, User.oab_uf, VinculoEscritorio.escritorio_id)
        .join(VinculoEscritorio, VinculoEscritorio.user_id == User.user_id)
        # Vínculo de Escritório já excluído não conta.
        .join(Escritorio, Escritorio.escritorio_id == VinculoEscritorio.escritorio_id)
        .where(User.ativo, VinculoEscritorio.role == PapelVinculo.ADVOGADO)
    ).all()
    oabs: dict[OabNormal, set[UUID]] = {}
    ilegiveis = set()
    for user_id, numero, uf, escritorio_id in linhas:
        if not (numero or "").strip():
            continue
        oab = OabNormal.ler(numero, uf)
        if oab is None:
            ilegiveis.add(user_id)
        else:
            oabs.setdefault(oab, set()).add(escritorio_id)
    return oabs, len(ilegiveis)


def processos_da_oab(session: Session, oab: OabNormal, numeros: Iterable[str]) -> list[Processo]:
    """Processos, de qualquer status, com um dos números (20 dígitos) nos Escritórios
    onde um dono da OAB é `advogado`.

    As linhas ficam travadas até o commit: ninguém exclui o Processo nem troca seu
    número entre a comparação e a gravação.
    """
    escritorios = escritorios_por_oab(session)[0].get(oab, set())
    if not escritorios:
        return []
    return list(session.exec(
        select(Processo)
        .where(Processo.id_escritorio.in_(escritorios), _digitos_do_numero().in_(set(numeros)))
        .with_for_update(read=True)
    ).all())


def _digitos_do_numero():
    """Expressão SQL do número CNJ do Processo sem a pontuação."""
    expressao = Processo.numero_processo
    for sinal in ("-", ".", " "):
        expressao = func.replace(expressao, sinal, "")
    return expressao


def salva_resultados(session: Session, resultados: list[ResultadoDjen],
                     processos: list[Processo]) -> int:
    """Grava, num só commit, uma Publicação por Processo com o número do resultado.
    O que já está gravado fica como está. Devolve quantas são novas."""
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
    novas = 0
    for resultado in resultados:
        for processo_id in por_numero.get(resultado.numero, []):
            if (processo_id, resultado.djen_id) in gravadas:
                continue
            gravadas.add((processo_id, resultado.djen_id))
            session.add(_nova(processo_id, resultado))
            novas += 1
    session.commit()
    return novas


def _nova(processo_id: UUID, r: ResultadoDjen) -> Publicacao:
    lidas = (OabNormal.ler(a["numero"], a["uf"]) for a in r.advogados)
    oabs = dict.fromkeys(str(oab) for oab in lidas if oab)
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
        cancelada_em=(r.cancelada_em or calendario.agora_utc()) if r.cancelada else None,
        motivo_cancelamento=r.motivo_cancelamento if r.cancelada else None,
    )
