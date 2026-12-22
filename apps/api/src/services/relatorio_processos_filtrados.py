"""Relatório dos Processos filtrados (`GET /reports/processos`): as decisões de negócio.

Qual variante sai para cada combinação de partes (título, nome do arquivo,
agrupado ou não), a ordem das fichas e o agrupamento por Reclamado. O desenho
fica no layout `processos_por_reclamado`; a rota só valida, checa o tenant e
devolve o anexo.
"""
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from apps.api.src.domain.filtros_processos import FiltrosProcessos
from apps.api.src.models.cliente import Cliente
from apps.api.src.models.processo import Processo
from apps.api.src.models.reclamado import Reclamado
from apps.api.src.services.access_report import TimbreEscritorio, build_processos_por_reclamado
from apps.api.src.services.processos_por_reclamado import (
    TITLE as TITLE_POR_RECLAMADO,
    TITLE_POR_CLIENTE_AGRUPADO,
    TITLE_POR_CLIENTE,
    TITLE_SEM_PARTE,
    GrupoRelatorio,
    ItemRelatorio,
    generate_relatorio_processos,
    generate_relatorio_processos_agrupado,
)
from apps.api.src.services.report_format import format_filtros_processos

__all__ = ["RelatorioGerado", "gerar_relatorio_processos"]


@dataclass(frozen=True)
class _Variante:
    titulo: str
    filename: str  # modelo com {id_cliente} / {id_reclamado}
    agrupado: bool  # fichas agrupadas por Reclamado, com subtítulo por grupo


# (tem Cliente, tem Reclamado) → variante do relatório.
_VARIANTES: Mapping[tuple[bool, bool], _Variante] = {
    (False, True): _Variante(
        TITLE_POR_RECLAMADO, "processos_por_reclamado_{id_reclamado}.pdf", agrupado=False,
    ),
    (True, True): _Variante(
        TITLE_POR_CLIENTE, "processos_por_cliente_{id_cliente}_{id_reclamado}.pdf", agrupado=False,
    ),
    (True, False): _Variante(
        TITLE_POR_CLIENTE_AGRUPADO, "processos_por_cliente_{id_cliente}.pdf", agrupado=True,
    ),
    (False, False): _Variante(TITLE_SEM_PARTE, "relatorio_processos.pdf", agrupado=False),
}


@dataclass(frozen=True)
class RelatorioGerado:
    pdf: bytes
    filename: str


def _ordem_dos_relatorios(processo: Processo):
    """Ordem dos relatórios de Processos: autuação decrescente (sem data por último), criação crescente."""
    data = processo.data_autua
    return (data is None, -data.toordinal() if data else 0, processo.created_at)


def _agrupar_por_reclamado(
    processos: Sequence[Processo], itens: Sequence[ItemRelatorio],
) -> list[GrupoRelatorio]:
    """Fichas agrupadas por Reclamado; grupos em ordem alfabética do nome de exibição.

    Dentro do grupo, as fichas mantêm a ordem recebida (a usual dos relatórios).
    """
    grupos: dict[UUID, tuple] = {}
    for processo, (dados_reclamado, dados_processo) in zip(processos, itens):
        grupo = grupos.setdefault(processo.id_reclamado, (dados_reclamado, []))
        grupo[1].append(dados_processo)
    return sorted(grupos.values(), key=lambda g: g[0].nome.casefold())


def gerar_relatorio_processos(
    timbre: TimbreEscritorio,
    processos: Sequence[Processo],
    clientes: Mapping[UUID, Cliente],
    reclamados: Mapping[UUID, Reclamado],
    filtros: FiltrosProcessos,
    generated_at: datetime,
    *,
    mostrar_valor_causa: bool,
) -> RelatorioGerado:
    """Processos filtrados (com as partes do tenant) → PDF e nome do arquivo.

    A variante (título, arquivo, agrupamento) sai das partes presentes em
    `filtros`; Área, Rito, Status, Sem número CNJ e período viram a linha de
    filtros sob o título.
    Levanta `UnreadablePartyError` se um documento não decifra.
    """
    variante = _VARIANTES[(bool(filtros.id_cliente), bool(filtros.id_reclamado))]
    processos = sorted(processos, key=_ordem_dos_relatorios)
    itens = []
    for processo in processos:
        dados_reclamado, [dados_processo] = build_processos_por_reclamado(
            reclamados.get(processo.id_reclamado),
            [(processo, clientes.get(processo.id_cliente))],
            mostrar_valor_causa=mostrar_valor_causa,
        )
        itens.append((dados_reclamado, dados_processo))
    linha_filtros = format_filtros_processos(filtros)
    if variante.agrupado:
        pdf = generate_relatorio_processos_agrupado(
            timbre, _agrupar_por_reclamado(processos, itens), generated_at,
            titulo=variante.titulo, filtros=linha_filtros, separar_fichas=True,
        )
    else:
        pdf = generate_relatorio_processos(
            timbre, itens, generated_at, titulo=variante.titulo, filtros=linha_filtros,
            separar_fichas=True,
        )
    filename = variante.filename.format(
        id_cliente=filtros.id_cliente, id_reclamado=filtros.id_reclamado,
    )
    return RelatorioGerado(pdf, filename)
