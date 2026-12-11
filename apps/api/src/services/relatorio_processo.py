"""Layout do Relatório do Processo — réplica do `RptProcessoPorCliente` do Access.

Uma página A4 com a ficha de um único Processo. Só os textos fixos, a
geometria (spec `docs/specs/relatorio-processo.md`; y medido a partir do TOPO
da página, linhas base) e a função pública. As peças comuns (timbre, rodapé,
fontes, DTOs) vêm de `access_report`.

`generate_relatorio_processo` recebe dados já formatados e decifrados: nunca
vê o modelo ORM nem texto cifrado.
"""
from datetime import datetime

from reportlab.lib.utils import simpleSplit

from apps.api.src.services.access_report import (
    CARLITO_FONT_DIR,
    LABEL_GREY,
    LABEL_SIZE,
    RIGHT_MARGIN,
    VALUE_GREY,
    DadosProcessoReclamado,
    DadosReclamadoRelatorio,
    Page,
    TimbreEscritorio,
    draw_footer,
    draw_letterhead,
    fit_text,
    render_pdf,
    select_fonts,
)
from apps.api.src.services.report_format import format_data_extenso

__all__ = ["TITLE", "generate_relatorio_processo"]

# --- Textos fixos (como no Access) ---------------------------------------------
TITLE = "Processo"
LABEL_NUMERO = "Identificação do número do Processo"
LABEL_AUTOR = "Informações do Autor"
LABEL_AUTOR_CPF = "CPF"
LABEL_RECLAMADO = "Informações do Réu"
LABEL_RECLAMADO_DOCUMENTO = "CPF ou CNPJ"
LABEL_AREA = "Área de autuação"
LABEL_DATA = "Data da autuação"
LABEL_VALOR = "Valor da causa"
LABEL_RITO = "Nome do rito"
LABEL_OBSERVACOES = "Observações"

# --- Geometria (pontos, y = linha base a partir do topo) -----------------------
_HEADING_SIZE = 14
# No Access, as caixas do cabeçalho não estão centradas no eixo comum da
# página (CENTER_X ≈ 300,5): eixos medidos no PDF de referência.
_RITO_DESCRICAO_CENTER_X = 293.2
_LABEL_NUMERO_CENTER_X = 299.3
_NUMERO_CENTER_X = 297.7
_RITO_DESCRICAO_Y = 172.4
_LABEL_NUMERO_Y = 195.9
_NUMERO_Y = 215.2
_NUMERO_RULE_Y = 220.9
_NUMERO_RULE_LEFT, _NUMERO_RULE_RIGHT = 170.2, 428.4
_NUMERO_RULE_WIDTH = 0.12

_VALUE_SIZE = 11  # maior que os 10 pt da ficha do Processos por Reclamado
_COL_1, _COL_2, _COL_3, _COL_4 = 54.6, 267.8, 355.2, 437.4
_COLUMN_GAP = 5
_ROW_1_LABEL_Y, _ROW_1_VALUE_Y = 277.5, 293.0
_ROW_2_LABEL_Y, _ROW_2_VALUE_Y = 316.6, 332.6
_ROW_3_LABEL_Y, _ROW_3_VALUE_Y = 356.8, 372.5
_OBS_LABEL_Y, _OBS_FIRST_Y = 396.0, 411.8
# A caixa do Access tem ≈ 491,7 pt, mas com a Carlito o texto de referência só
# quebra como no Access ("conhecido como" | "numeração automática") entre
# 457,2 e 487,6 pt: usa-se o meio do intervalo.
_OBS_WIDTH = 472
_OBS_LEADING = 13.45

# Rodapé (mais alto que o do Processos por Reclamado).
_FOOTER_RULE_Y = 786.7
_FOOTER_RULE_RIGHT = 558.9
_FOOTER_TEXT_Y = 799.2
_FOOTER_DATE_X = 46
_PAGE_NUMBER_RIGHT = 551.7
_CONTENT_LIMIT_Y = 776  # última linha base das Observações acima do rodapé


def _width(x: float, next_x: float | None) -> float:
    """Largura da coluna em `x`: até a próxima menos o espaço, ou até a margem."""
    return (next_x - _COLUMN_GAP if next_x is not None else RIGHT_MARGIN) - x


def _draw(p: Page, timbre: TimbreEscritorio, reclamado: DadosReclamadoRelatorio,
          d: DadosProcessoReclamado, generated_at: datetime, total: int) -> int:
    draw_letterhead(p, timbre)

    p.text(_RITO_DESCRICAO_CENTER_X, _RITO_DESCRICAO_Y, d.rito_descricao, p.regular, _HEADING_SIZE,
           LABEL_GREY, "center")
    p.text(_LABEL_NUMERO_CENTER_X, _LABEL_NUMERO_Y, LABEL_NUMERO, p.regular, LABEL_SIZE, LABEL_GREY, "center")
    p.text(_NUMERO_CENTER_X, _NUMERO_Y, d.numero, p.bold, _HEADING_SIZE, VALUE_GREY, "center")
    p.rule(_NUMERO_RULE_LEFT, _NUMERO_RULE_RIGHT, _NUMERO_RULE_Y, _NUMERO_RULE_WIDTH)

    rows = (
        (_ROW_1_LABEL_Y, _ROW_1_VALUE_Y, [
            (_COL_1, _COL_3, LABEL_AUTOR, d.autor_nome),
            (_COL_3, None, LABEL_AUTOR_CPF, d.autor_cpf),
        ]),
        (_ROW_2_LABEL_Y, _ROW_2_VALUE_Y, [
            (_COL_1, _COL_3, LABEL_RECLAMADO, reclamado.nome),
            (_COL_3, None, LABEL_RECLAMADO_DOCUMENTO, reclamado.documento),
        ]),
        (_ROW_3_LABEL_Y, _ROW_3_VALUE_Y, [
            (_COL_1, _COL_2, LABEL_AREA, d.area),
            (_COL_2, _COL_3, LABEL_DATA, d.data_autuacao),
            (_COL_3, _COL_4, LABEL_VALOR, d.valor_causa),
            (_COL_4, None, LABEL_RITO, d.rito),
        ]),
    )
    for label_y, value_y, fields in rows:
        for x, next_x, label, value in fields:
            p.text(x, label_y, label, p.regular, LABEL_SIZE, LABEL_GREY)
            p.text(x, value_y, fit_text(value, p.bold, _VALUE_SIZE, _width(x, next_x)),
                   p.bold, _VALUE_SIZE, VALUE_GREY)

    p.text(_COL_1, _OBS_LABEL_Y, LABEL_OBSERVACOES, p.regular, LABEL_SIZE, LABEL_GREY)
    # Página única: linhas que cruzariam o rodapé são descartadas.
    max_lines = int((_CONTENT_LIMIT_Y - _OBS_FIRST_Y) // _OBS_LEADING) + 1
    lines = simpleSplit(d.observacoes, p.bold, _VALUE_SIZE, _OBS_WIDTH)[:max_lines]
    for i, line in enumerate(lines):
        p.text(_COL_1, _OBS_FIRST_Y + i * _OBS_LEADING, line, p.bold, _VALUE_SIZE, VALUE_GREY)

    draw_footer(
        p, 1, total, rule_y=_FOOTER_RULE_Y, rule_right=_FOOTER_RULE_RIGHT,
        number_y=_FOOTER_TEXT_Y, number_right=_PAGE_NUMBER_RIGHT,
        left_text=format_data_extenso(generated_at.date()), left_x=_FOOTER_DATE_X,
    )
    p.c.showPage()
    return 1


def generate_relatorio_processo(
    timbre: TimbreEscritorio, reclamado: DadosReclamadoRelatorio,
    processo: DadosProcessoReclamado, generated_at: datetime,
) -> bytes:
    """Timbre + Reclamado + Processo + data/hora (com fuso) → bytes do PDF (uma página)."""
    # CARLITO_FONT_DIR lido aqui (e não no import) para poder ser trocado em teste.
    fonts = select_fonts(CARLITO_FONT_DIR)
    return render_pdf(
        TITLE, fonts,
        lambda p, total: _draw(p, timbre, reclamado, processo, generated_at, total),
    )
