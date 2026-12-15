"""Layout do Processos por Reclamado — réplica do `RptProcessosPorReclamadoIndividual` do Access.

Só os textos fixos, a geometria (spec `docs/specs/processos-por-reclamado.md`;
y medido a partir do TOPO da página, linhas base) e as funções públicas. As peças
comuns (timbre, rodapé, paginação, fontes, DTOs) vêm de `access_report`.

`generate_relatorio_processos*` recebem dados já formatados e decifrados:
nunca veem o modelo ORM nem texto cifrado.
"""
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import datetime
from functools import partial

from reportlab.lib.utils import simpleSplit

from apps.api.src.services.access_report import (
    CARLITO_FONT_DIR,
    CENTER_X,
    LABEL_GREY,
    LABEL_SIZE,
    RIGHT_MARGIN,
    THIN_RULE_WIDTH,
    VALUE_GREY,
    VALUE_SIZE,
    DadosProcessoReclamado,
    DadosReclamadoRelatorio,
    Flow,
    Page,
    TimbreEscritorio,
    draw_footer,
    draw_letterhead,
    fit_text,
    render_pdf,
    select_fonts,
)
from apps.api.src.services.report_format import format_data_extenso

__all__ = [
    "CARLITO_FONT_DIR", "TITLE", "TITLE_POR_CLIENTE_AGRUPADO", "TITLE_POR_CLIENTE", "TITLE_SEM_PARTE",
    "generate_relatorio_processos",
    "generate_relatorio_processos_agrupado",
]

# --- Textos fixos (como no Access) ---------------------------------------------
TITLE = "Processo por Reclamado"
TITLE_POR_CLIENTE = "Processo por Cliente"
TITLE_SEM_PARTE = "Relatório de Processos"
TITLE_POR_CLIENTE_AGRUPADO = "Processos por Cliente"
LABEL_NUMERO = "Identificação do Processo"
LABEL_RITO_DESCRICAO = "Rito"
LABEL_RECLAMADO = "Informações do Réu (Reclamado)"
LABEL_RECLAMADO_DOCUMENTO = "CPF ou CNPJ"
LABEL_AUTOR = "Informações do Autor"
LABEL_AUTOR_CPF = "CPF"
LABEL_AREA = "Área de autuação"
LABEL_DATA = "Data da autuação"
LABEL_VALOR = "Valor da causa"
LABEL_RITO = "Nome do rito"
LABEL_OBSERVACOES = "Observações"

# --- Geometria (pontos, y = linha base a partir do topo) -----------------------
_TITLE_SIZE = 14
_TITLE_Y = 157
_FIRST_LABEL_Y = 180.8
_FILTER_SIZE = 9
_FILTER_LINE = 16  # altura da linha de filtros: fica logo abaixo do título e empurra a 1ª ficha
_FILTER_Y = _TITLE_Y + _FILTER_LINE

# Colunas da ficha de cada Processo.
_COL_1, _COL_2, _COL_3, _COL_4, _COL_5 = 54.6, 219.1, 267.8, 355.2, 437.4
_COLUMN_GAP = 5
_NUMERO_WIDTH = _COL_2 - _COL_1 - _COLUMN_GAP
_RITO_DESCRICAO_WIDTH = 305
_NAME_WIDTH = 252
_DOCUMENTO_WIDTH = RIGHT_MARGIN - _COL_4
_AREA_WIDTH = _COL_3 - _COL_1 - _COLUMN_GAP
_DATA_WIDTH = _COL_4 - _COL_3 - _COLUMN_GAP
_VALOR_WIDTH = _COL_5 - _COL_4 - _COLUMN_GAP
_RITO_WIDTH = RIGHT_MARGIN - _COL_5

_LABEL_TO_VALUE = 15.2
_ROW_OFFSETS = (0, 33.8, 67.6, 101.4, 135.3)  # linhas de rótulo, a partir do 1º rótulo
_OBS_LABEL_TO_VALUE = 14.8
_OBS_X, _OBS_WIDTH = 54, 405
_OBS_LEADING = 12.1
_BLOCK_GAP = 29.9  # última linha das Observações → 1º rótulo do próximo bloco
_GROUP_SIZE = 11  # subtítulo de Reclamado (relatório agrupado)
_GROUP_TO_BLOCK = 22  # linha base do subtítulo → 1º rótulo da 1ª ficha do grupo

# Rodapé e paginação.
_FOOTER_RULE_Y = 804.7
_FOOTER_RULE_RIGHT = 553
_FOOTER_TEXT_Y = 817.2
_FOOTER_DATE_X = 46
_PAGE_NUMBER_RIGHT = 551.7
_CONTENT_LIMIT_Y = 792  # última linha base utilizável acima do rodapé
_CONTINUATION_TITLE_Y = 40
_CONTINUATION_TOP_Y = _CONTINUATION_TITLE_Y + 24


class _Block:
    """Ficha de um Processo; `draw(y)` recebe a linha base do 1º rótulo."""

    def __init__(self, p: Page, reclamado: DadosReclamadoRelatorio, d: DadosProcessoReclamado):
        self._p = p
        r1, r2, r3, r4, _ = _ROW_OFFSETS
        self._fields = (
            (r1, _COL_1, _NUMERO_WIDTH, LABEL_NUMERO, d.numero),
            (r1, _COL_2, _RITO_DESCRICAO_WIDTH, LABEL_RITO_DESCRICAO, d.rito_descricao),
            (r2, _COL_1, _NAME_WIDTH, LABEL_RECLAMADO, reclamado.nome),
            (r2, _COL_4, _DOCUMENTO_WIDTH, LABEL_RECLAMADO_DOCUMENTO, reclamado.documento),
            (r3, _COL_1, _NAME_WIDTH, LABEL_AUTOR, d.autor_nome),
            (r3, _COL_4, _DOCUMENTO_WIDTH, LABEL_AUTOR_CPF, d.autor_cpf),
            (r4, _COL_1, _AREA_WIDTH, LABEL_AREA, d.area),
            (r4, _COL_3, _DATA_WIDTH, LABEL_DATA, d.data_autuacao),
            (r4, _COL_4, _VALOR_WIDTH, LABEL_VALOR, d.valor_causa),
            (r4, _COL_5, _RITO_WIDTH, LABEL_RITO, d.rito),
        )
        self._observacoes = d.observacoes
        lines = len(simpleSplit(d.observacoes, p.bold, VALUE_SIZE, _OBS_WIDTH))
        # Observações vazias contam como uma linha, como no Access.
        self.height = _ROW_OFFSETS[-1] + _OBS_LABEL_TO_VALUE + (max(lines, 1) - 1) * _OBS_LEADING

    def draw(self, y: float) -> None:
        p = self._p
        for offset, x, width, label, value in self._fields:
            p.text(x, y + offset, label, p.regular, LABEL_SIZE, LABEL_GREY)
            p.text(x, y + offset + _LABEL_TO_VALUE, fit_text(value, p.bold, VALUE_SIZE, width),
                   p.bold, VALUE_SIZE, VALUE_GREY)
        obs_y = y + _ROW_OFFSETS[-1]
        p.text(_COL_1, obs_y, LABEL_OBSERVACOES, p.regular, LABEL_SIZE, LABEL_GREY)
        p.paragraph(_OBS_X, obs_y + _OBS_LABEL_TO_VALUE, _OBS_WIDTH, self._observacoes,
                    p.bold, VALUE_SIZE, _OBS_LEADING, VALUE_GREY)


def _title(p: Page, y: float, titulo: str) -> None:
    p.text(CENTER_X, y, titulo, p.bold, _TITLE_SIZE, LABEL_GREY, "center")


ItemRelatorio = tuple[DadosReclamadoRelatorio, DadosProcessoReclamado]
GrupoRelatorio = tuple[DadosReclamadoRelatorio, Sequence[DadosProcessoReclamado]]


def _group_heading(reclamado: DadosReclamadoRelatorio) -> str:
    return " — ".join(t for t in (reclamado.nome, reclamado.documento) if t)


@dataclass(frozen=True)
class _Opcoes:
    """O que varia entre as variantes do relatório."""

    titulo: str
    filtros: str  # linha sob o título; vazia = sem linha
    subtitulos: bool  # subtítulo de Reclamado no início de cada grupo
    separar_fichas: bool  # régua fina entre fichas consecutivas


def _draw(
    p: Page, timbre: TimbreEscritorio, grupos: Sequence[GrupoRelatorio],
    generated_at: datetime, total: int, opcoes: _Opcoes,
) -> int:
    """Desenha o documento inteiro; devolve o número de páginas usadas."""
    titulo, filtros = opcoes.titulo, opcoes.filtros
    draw_letterhead(p, timbre)
    _title(p, _TITLE_Y, titulo)
    first_label_y = _FIRST_LABEL_Y
    if filtros:
        p.text(CENTER_X, _FILTER_Y, fit_text(filtros, p.regular, _FILTER_SIZE, RIGHT_MARGIN - _COL_1),
               p.regular, _FILTER_SIZE, LABEL_GREY, "center")
        first_label_y += _FILTER_LINE
    footer = partial(
        draw_footer, rule_y=_FOOTER_RULE_Y, rule_right=_FOOTER_RULE_RIGHT,
        number_y=_FOOTER_TEXT_Y, number_right=_PAGE_NUMBER_RIGHT,
        left_text=format_data_extenso(generated_at.date()), left_x=_FOOTER_DATE_X,
    )
    flow = Flow(
        p, first_label_y - _BLOCK_GAP, total,
        content_limit_y=_CONTENT_LIMIT_Y, continuation_top_y=_CONTINUATION_TOP_Y,
        draw_title=lambda page: _title(page, _CONTINUATION_TITLE_Y, titulo), draw_footer=footer,
    )
    primeira_ficha = True

    def colocar_ficha(height: float, draw: Callable[[float], None]) -> None:
        """Ficha (com ou sem subtítulo) no `Flow`; com `separar_fichas`, régua no
        meio do vão acima dela, exceto na 1ª do documento e na que abre página."""
        nonlocal primeira_ficha
        separar = opcoes.separar_fichas and not primeira_ficha
        primeira_ficha = False

        def draw_with_rule(y: float) -> None:
            if separar and not flow.opened_page:
                p.rule(_COL_1, RIGHT_MARGIN, y - _BLOCK_GAP / 2, THIN_RULE_WIDTH, LABEL_GREY)
            draw(y)

        flow.block(_BLOCK_GAP, height, draw_with_rule)

    for reclamado, processos in grupos:
        blocks = [_Block(p, reclamado, d) for d in processos]
        if opcoes.subtitulos and blocks:
            first, blocks = blocks[0], blocks[1:]
            heading = fit_text(_group_heading(reclamado), p.bold, _GROUP_SIZE, RIGHT_MARGIN - _COL_1)

            def draw_heading(y: float, first=first, heading=heading) -> None:
                p.text(_COL_1, y, heading, p.bold, _GROUP_SIZE, LABEL_GREY)
                first.draw(y + _GROUP_TO_BLOCK)

            # Subtítulo + 1ª ficha formam um só bloco: o subtítulo nunca fica
            # sozinho no pé da página (keep-with-next).
            colocar_ficha(_GROUP_TO_BLOCK + first.height, draw_heading)
        for ficha in blocks:
            colocar_ficha(ficha.height, ficha.draw)
    flow.close_page()
    return flow.page


def generate_relatorio_processos(
    timbre: TimbreEscritorio, itens: Sequence[ItemRelatorio], generated_at: datetime,
    *, titulo: str, filtros: str = "", separar_fichas: bool = False,
) -> bytes:
    """Timbre + [(Reclamado, Processo)] + data/hora → bytes do PDF.

    Uma ficha por item, cada uma com o próprio Reclamado (o relatório sem parte
    mistura Reclamados). `filtros`, quando não vazio, sai numa linha sob o título.
    `separar_fichas` traça uma régua fina entre fichas consecutivas.
    """
    grupos = [(reclamado, [processo]) for reclamado, processo in itens]
    return _render(timbre, grupos, generated_at, _Opcoes(
        titulo=titulo, filtros=filtros, subtitulos=False, separar_fichas=separar_fichas,
    ))


def generate_relatorio_processos_agrupado(
    timbre: TimbreEscritorio, grupos: Sequence[GrupoRelatorio], generated_at: datetime,
    *, titulo: str = TITLE_POR_CLIENTE_AGRUPADO, filtros: str = "", separar_fichas: bool = False,
) -> bytes:
    """Timbre + [(Reclamado, [Processos])] + data/hora → bytes do PDF.

    Cada grupo abre com um subtítulo (nome e documento do Reclamado) seguido das
    fichas dos seus Processos. Grupos e fichas saem na ordem recebida.
    `separar_fichas` traça uma régua fina entre fichas consecutivas, inclusive
    acima do subtítulo de cada grupo após o primeiro.
    """
    return _render(timbre, grupos, generated_at, _Opcoes(
        titulo=titulo, filtros=filtros, subtitulos=True, separar_fichas=separar_fichas,
    ))


def _render(
    timbre: TimbreEscritorio, grupos: Sequence[GrupoRelatorio], generated_at: datetime,
    opcoes: _Opcoes,
) -> bytes:
    # CARLITO_FONT_DIR lido aqui (e não no import) para poder ser trocado em teste.
    fonts = select_fonts(CARLITO_FONT_DIR)
    return render_pdf(
        opcoes.titulo, fonts,
        lambda p, total: _draw(p, timbre, grupos, generated_at, total, opcoes),
    )
