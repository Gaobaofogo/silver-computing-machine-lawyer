"""Texto formatado (spec escritorio-secoes-dos-documentos; ADR-0014; glossário §6.1).

Módulo puro: `validate`, `render(corpo, estilo)` e `from_plain_text`. Primeira
fatia da allowlist: `doc`, `paragraph` (justificado), `text`, `hardBreak`.
"""
import pytest
from reportlab.lib.colors import HexColor
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT, TA_RIGHT
from reportlab.platypus import Paragraph

from apps.api.src.services.access_report import select_fonts
from apps.api.src.services.texto_formatado import (
    Estilo,
    QuebraDePagina,
    TextoFormatadoInvalido,
    from_plain_text,
    render,
    validate,
)

CINZA_DO_CORPO = HexColor("#404040")


def _estilo():
    regular, _, _ = select_fonts()
    return Estilo(font_name=regular, font_size=9.7, leading=12, color=CINZA_DO_CORPO, width=505)


def _paragrafo(*conteudo):
    return {"type": "paragraph", "content": list(conteudo)}


def _texto(texto):
    return {"type": "text", "text": texto}


def _doc(*blocos):
    return {"type": "doc", "content": list(blocos)}


def test_from_plain_text_faz_um_paragrafo_por_linha_aparada_sem_linhas_em_branco():
    corpo = from_plain_text("  Primeira linha.  \n\n   \nSegunda linha.\r\nTerceira")

    assert corpo == _doc(
        _paragrafo(_texto("Primeira linha.")),
        _paragrafo(_texto("Segunda linha.")),
        _paragrafo(_texto("Terceira")),
    )


def test_from_plain_text_de_texto_nulo_ou_em_branco_e_nulo():
    assert from_plain_text(None) is None
    assert from_plain_text("") is None
    assert from_plain_text(" \n\t\n ") is None


def test_validate_aceita_paragrafos_com_texto_e_quebra_de_linha():
    corpo = _doc(
        _paragrafo(_texto("Primeira linha"), {"type": "hardBreak"}, _texto("mesma parágrafo")),
        {"type": "paragraph", "attrs": {"textAlign": "justify"}, "content": [_texto("Outro")]},
        _paragrafo(),
    )

    assert validate(corpo) == corpo


@pytest.mark.parametrize(
    ("corpo", "mensagem"),
    [
        (_doc({"type": "heading", "attrs": {"level": 1}, "content": [_texto("Título")]}),
         "nó 'heading' não permitido"),
        (_doc(_paragrafo({"type": "image", "attrs": {"src": "http://x/y.png"}})),
         "nó 'image' não permitido"),
        (_doc({"type": "blocoInventado", "content": []}),
         "nó 'blocoInventado' não permitido"),
        (_doc(_paragrafo({"type": "text", "text": "site",
                          "marks": [{"type": "link", "attrs": {"href": "http://x"}}]})),
         "marca 'link' não permitida"),
        (_doc(_paragrafo({"type": "text", "text": "x", "marks": [{"type": "marcaInventada"}]})),
         "marca 'marcaInventada' não permitida"),
    ],
)
def test_validate_recusa_o_que_esta_fora_da_allowlist_com_mensagem_em_portugues(corpo, mensagem):
    with pytest.raises(TextoFormatadoInvalido, match=mensagem):
        validate(corpo)


@pytest.mark.parametrize(
    ("corpo", "mensagem"),
    [
        ("texto solto", "o corpo deve ser um documento"),
        ({"type": "paragraph", "content": []}, "o corpo deve ser um documento"),
        (_doc(_texto("solto no documento")), "nó 'text' não permitido em 'doc'"),
        (_doc(_paragrafo(_paragrafo(_texto("x")))), "nó 'paragraph' não permitido em 'paragraph'"),
        (_doc({"type": "paragraph", "attrs": {"textAlign": "diagonal"}, "content": []}),
         "atributo 'textAlign' inválido"),
        (_doc(_paragrafo({"type": "text", "text": ""})), "texto vazio"),
    ],
)
def test_validate_recusa_documento_mal_formado(corpo, mensagem):
    with pytest.raises(TextoFormatadoInvalido, match=mensagem):
        validate(corpo)


@pytest.mark.parametrize(
    "corpo",
    [
        None,
        _doc(),
        {"type": "doc"},
        _doc(_paragrafo()),
        _doc(_paragrafo(), _paragrafo({"type": "hardBreak"})),
        _doc(_paragrafo(_texto("   ")), _paragrafo(_texto("\t"))),
    ],
)
def test_validate_normaliza_corpo_sem_conteudo_visivel_para_nulo(corpo):
    assert validate(corpo) is None


def test_validate_recusa_conteudo_que_nao_e_lista():
    with pytest.raises(TextoFormatadoInvalido, match="conteúdo de 'doc' deve ser uma lista"):
        validate({"type": "doc", "content": "abc"})


def test_render_da_um_paragrafo_justificado_por_paragrafo_no_tamanho_e_cor_do_estilo():
    estilo = _estilo()
    corpo = _doc(_paragrafo(_texto("Primeiro & <único>")), _paragrafo(_texto("Segundo")))

    flowables = render(corpo, estilo)

    assert [type(f) for f in flowables] == [Paragraph, Paragraph]
    assert [f.getPlainText() for f in flowables] == ["Primeiro & <único>", "Segundo"]
    for paragrafo in flowables:
        assert paragrafo.style.alignment == TA_JUSTIFY
        assert paragrafo.style.fontName == estilo.font_name
        assert paragrafo.style.fontSize == 9.7
        assert paragrafo.style.leading == 12
        assert paragrafo.style.textColor == CINZA_DO_CORPO


def test_render_quebra_a_linha_no_hard_break():
    corpo = _doc(_paragrafo(_texto("Linha um"), {"type": "hardBreak"}, _texto("Linha dois")))

    (paragrafo,) = render(corpo, _estilo())
    paragrafo.wrap(_estilo().width, 1000)

    assert len(paragrafo.blPara.lines) == 2


def test_render_de_corpo_nulo_nao_da_nada():
    assert render(None, _estilo()) == []


# --- Marcas inline: negrito, itálico, sublinhado, tachado, realce amarelo ----

def _marcado(texto, *marcas):
    return {"type": "text", "text": texto, "marks": list(marcas)}


AMARELO = {"type": "highlight", "attrs": {"color": "#ffff00"}}


@pytest.mark.parametrize("marca", [
    {"type": "bold"}, {"type": "italic"}, {"type": "underline"}, {"type": "strike"},
    {"type": "highlight"}, AMARELO,
])
def test_validate_aceita_as_marcas_inline(marca):
    corpo = _doc(_paragrafo(_marcado("destaque", marca)))

    assert validate(corpo) == corpo


@pytest.mark.parametrize("marca", [
    {"type": "highlight", "attrs": {"color": "#ff0000"}},
    {"type": "highlight", "attrs": {"color": "green"}},
])
def test_validate_recusa_realce_que_nao_e_amarelo(marca):
    with pytest.raises(TextoFormatadoInvalido, match="atributo 'color' inválido em 'highlight'"):
        validate(_doc(_paragrafo(_marcado("x", marca))))


def test_validate_recusa_atributo_em_marca_sem_atributos():
    with pytest.raises(TextoFormatadoInvalido, match="atributo 'level' inválido em 'bold'"):
        validate(_doc(_paragrafo(_marcado("x", {"type": "bold", "attrs": {"level": 2}}))))


def _fragmentos(corpo):
    (paragrafo,) = render(corpo, _estilo())
    return {frag.text: frag for frag in paragrafo.frags}


def test_render_desenha_negrito_e_italico_com_as_faces_da_familia():
    regular, negrito, italico = select_fonts()
    corpo = _doc(_paragrafo(
        _texto("normal "), _marcado("forte", {"type": "bold"}), _marcado(" inclinado", {"type": "italic"}),
    ))

    frags = _fragmentos(corpo)

    assert frags["normal "].fontName == regular
    assert frags["forte"].fontName == negrito
    assert frags[" inclinado"].fontName == italico


def test_render_desenha_sublinhado_tachado_e_realce_amarelo():
    corpo = _doc(_paragrafo(
        _marcado("sub", {"type": "underline"}),
        _marcado("riscado", {"type": "strike"}),
        _marcado("realce", AMARELO),
        _texto("liso"),
    ))

    frags = _fragmentos(corpo)
    linhas = {texto: [linha[1] for linha in frag.us_lines] for texto, frag in frags.items()}

    assert linhas == {"sub": ["underline"], "riscado": ["strike"], "realce": [], "liso": []}
    assert frags["realce"].backColor == HexColor("#FFFF00")
    assert getattr(frags["liso"], "backColor", None) is None


def test_render_escapa_o_texto_marcado():
    (paragrafo,) = render(_doc(_paragrafo(_marcado("A & <B>", {"type": "bold"}))), _estilo())

    assert paragrafo.getPlainText() == "A & <B>"


def test_render_sem_a_carlito_usa_o_negrito_do_fallback(tmp_path):
    regular, negrito, _ = select_fonts(carlito_dir=tmp_path)
    estilo = Estilo(font_name=regular, font_size=9.7, leading=12, color=CINZA_DO_CORPO, width=505)

    (paragrafo,) = render(_doc(_paragrafo(_marcado("forte", {"type": "bold"}))), estilo)

    assert paragrafo.frags[0].fontName == negrito


# --- Alinhamento do parágrafo, tamanhos e cores do texto ---------------------

def _alinhado(alinhamento, texto="Cláusula"):
    return {"type": "paragraph", "attrs": {"textAlign": alinhamento}, "content": [_texto(texto)]}


@pytest.mark.parametrize("alinhamento, esperado", [
    ("left", TA_LEFT), ("center", TA_CENTER), ("right", TA_RIGHT), ("justify", TA_JUSTIFY), (None, TA_JUSTIFY),
])
def test_render_alinha_cada_paragrafo_pelo_seu_text_align(alinhamento, esperado):
    corpo = _doc(_alinhado(alinhamento))

    assert validate(corpo) == corpo
    (paragrafo,) = render(corpo, _estilo())
    assert paragrafo.style.alignment == esperado


@pytest.mark.parametrize("alinhamento", ["middle", "Center", "start", 1])
def test_validate_recusa_alinhamento_desconhecido(alinhamento):
    with pytest.raises(TextoFormatadoInvalido, match="atributo 'textAlign' inválido em 'paragraph'"):
        validate(_doc(_alinhado(alinhamento)))


def _fragmento_com(paragrafo, palavra):
    (frag,) = [frag for frag in paragrafo.frags if palavra in frag.text]
    return frag


def _estilo_do_texto(**attrs):
    return {"type": "textStyle", "attrs": attrs}


@pytest.mark.parametrize("token, pontos", [
    ("pequeno", 8), ("normal", 9.7), ("grande", 12), ("titulo", 14), (None, 9.7),
])
def test_render_desenha_cada_tamanho_em_pontos_com_normal_no_tamanho_do_estilo(token, pontos):
    corpo = _doc(_paragrafo(_texto("corpo "), _marcado("tamanho", _estilo_do_texto(fontSize=token, color=None))))

    assert validate(corpo) == corpo
    (paragrafo,) = render(corpo, _estilo())
    assert _fragmento_com(paragrafo, "tamanho").fontSize == pontos
    assert _fragmento_com(paragrafo, "corpo").fontSize == 9.7


def test_render_normal_acompanha_o_tamanho_do_corpo_de_cada_layout():
    regular, _, _ = select_fonts()
    estilo = Estilo(font_name=regular, font_size=11, leading=13, color=CINZA_DO_CORPO, width=505)
    corpo = _doc(_paragrafo(_marcado("normal", _estilo_do_texto(fontSize="normal"))))

    (paragrafo,) = render(corpo, estilo)

    assert paragrafo.frags[0].fontSize == 11


@pytest.mark.parametrize("token, entrelinha", [(None, 12), ("pequeno", 12), ("titulo", 12 * 14 / 9.7)])
def test_render_paragrafo_com_texto_maior_cresce_a_entrelinha_na_proporcao_do_layout(token, entrelinha):
    corpo = _doc(_paragrafo(_texto("Cláusula "), _marcado("primeira", _estilo_do_texto(fontSize=token))))

    (paragrafo,) = render(corpo, _estilo())

    assert paragrafo.style.leading == pytest.approx(entrelinha)


@pytest.mark.parametrize("tamanho", [10, "10", "12pt", "enorme", "Grande"])
def test_validate_recusa_tamanho_livre(tamanho):
    with pytest.raises(TextoFormatadoInvalido, match="atributo 'fontSize' inválido em 'textStyle'"):
        validate(_doc(_paragrafo(_marcado("x", _estilo_do_texto(fontSize=tamanho)))))


@pytest.mark.parametrize("hex_, cor", [
    ("#000000", HexColor("#000000")),
    ("#8b0000", HexColor("#8B0000")),
    ("#00008b", HexColor("#00008B")),
    ("#006400", HexColor("#006400")),
    (None, CINZA_DO_CORPO),
])
def test_render_pinta_cada_cor_da_paleta_e_sem_cor_usa_a_do_estilo(hex_, cor):
    corpo = _doc(_paragrafo(_texto("corpo "), _marcado("colorido", _estilo_do_texto(fontSize=None, color=hex_))))

    assert validate(corpo) == corpo
    (paragrafo,) = render(corpo, _estilo())
    assert _fragmento_com(paragrafo, "colorido").textColor == cor
    assert _fragmento_com(paragrafo, "corpo").textColor == CINZA_DO_CORPO


def test_render_combina_tamanho_e_cor_na_mesma_marca():
    corpo = _doc(_paragrafo(_marcado("aviso", _estilo_do_texto(fontSize="grande", color="#8b0000"))))

    (paragrafo,) = render(corpo, _estilo())

    assert (paragrafo.frags[0].fontSize, paragrafo.frags[0].textColor) == (12, HexColor("#8B0000"))


@pytest.mark.parametrize("cor", ["#ff0000", "#8B0000", "red", "rgb(139, 0, 0)", "#404040", ["#000000"], {"r": 0}])
def test_validate_recusa_cor_livre(cor):
    with pytest.raises(TextoFormatadoInvalido, match="atributo 'color' inválido em 'textStyle'"):
        validate(_doc(_paragrafo(_marcado("x", _estilo_do_texto(color=cor)))))


# --- Listas com marcadores e numeradas (até 3 níveis) -----------------------

def _item(*blocos):
    return {"type": "listItem", "content": list(blocos)}


def _marcadores(*itens):
    return {"type": "bulletList", "content": list(itens)}


def _numerada(*itens, start=1):
    return {"type": "orderedList", "attrs": {"start": start, "type": None}, "content": list(itens)}


def _item_de_texto(texto, *sublistas):
    return _item(_paragrafo(_texto(texto)), *sublistas)


def _aninhada(niveis):
    """Lista com marcadores aninhada `niveis` níveis, um item por nível."""
    lista = _marcadores(_item_de_texto(f"nível {niveis}"))
    for nivel in range(niveis - 1, 0, -1):
        lista = _marcadores(_item_de_texto(f"nível {nivel}", lista))
    return _doc(lista)


def test_render_lista_com_marcadores_da_um_paragrafo_por_item_com_marcador():
    corpo = _doc(_paragrafo(_texto("Poderes:")), _marcadores(_item_de_texto("receber"), _item_de_texto("dar quitação")))

    assert validate(corpo) == corpo
    flowables = render(corpo, _estilo())

    assert [f.getPlainText() for f in flowables] == ["Poderes:", "receber", "dar quitação"]
    assert [f.bulletText for f in flowables[1:]] == ["•", "•"]
    assert flowables[1].style.leftIndent > flowables[0].style.leftIndent == 0


def test_render_lista_numerada_comeca_no_start():
    corpo = _doc(_numerada(_item_de_texto("terceiro"), _item_de_texto("quarto"), start=3))

    assert validate(corpo) == corpo
    assert [f.bulletText for f in render(corpo, _estilo())] == ["3.", "4."]


def test_render_lista_numerada_sem_start_comeca_em_um():
    corpo = _doc({"type": "orderedList", "content": [_item_de_texto("a"), _item_de_texto("b")]})

    assert [f.bulletText for f in render(validate(corpo), _estilo())] == ["1.", "2."]


def test_render_segundo_paragrafo_do_item_fica_recuado_sem_marcador():
    corpo = _doc(_numerada(_item(_paragrafo(_texto("caput")), _paragrafo(_texto("continuação")))))

    caput, continuacao = render(validate(corpo), _estilo())

    assert caput.bulletText == "1."
    assert continuacao.bulletText is None
    assert continuacao.style.leftIndent == caput.style.leftIndent


def test_render_aninha_tres_niveis_cada_um_mais_recuado():
    flowables = render(validate(_aninhada(3)), _estilo())

    assert [f.getPlainText() for f in flowables] == ["nível 1", "nível 2", "nível 3"]
    recuos = [f.style.leftIndent for f in flowables]
    assert recuos == sorted(recuos) and len(set(recuos)) == 3
    assert all(f.bulletText for f in flowables)


def test_render_numeracao_da_sublista_e_propria():
    corpo = _doc(_numerada(
        _item_de_texto("um", _numerada(_item_de_texto("um.um"), _item_de_texto("um.dois"))),
        _item_de_texto("dois"),
    ))

    assert [f.bulletText for f in render(validate(corpo), _estilo())] == ["1.", "1.", "2.", "2."]


def test_render_item_que_comeca_por_sublista_mantem_o_seu_marcador():
    corpo = _doc(_numerada(
        _item(_marcadores(_item_de_texto("sub"))),
        _item_de_texto("dois"),
    ))

    flowables = render(validate(corpo), _estilo())

    assert [f.bulletText for f in flowables] == ["1.", "•", "2."]
    assert [f.getPlainText().strip() for f in flowables] == ["", "sub", "dois"]
    assert flowables[0].wrap(505, 1000)[1] > 0  # a linha do marcador ocupa altura e é desenhada
    assert flowables[0].style.leftIndent == flowables[2].style.leftIndent < flowables[1].style.leftIndent


def test_render_item_de_lista_mantem_marcas_alinhamento_tamanho_e_cor():
    regular, negrito, _ = select_fonts()
    corpo = _doc(_marcadores(_item(
        {"type": "paragraph", "attrs": {"textAlign": "center"},
         "content": [_marcado("forte", {"type": "bold"}),
                     _marcado(" grande", _estilo_do_texto(fontSize="grande", color="#8b0000"))]},
    )))

    (item,) = render(validate(corpo), _estilo())

    assert item.style.alignment == TA_CENTER
    assert _fragmento_com(item, "forte").fontName == negrito
    grande = _fragmento_com(item, "grande")
    assert (grande.fontSize, grande.textColor) == (12, HexColor("#8B0000"))


def test_render_marcador_usa_a_fonte_e_a_cor_do_estilo():
    (item,) = render(validate(_doc(_marcadores(_item_de_texto("x")))), _estilo())

    assert item.style.bulletFontName == _estilo().font_name
    assert item.style.bulletFontSize == 9.7
    assert item.style.bulletColor == CINZA_DO_CORPO


def test_validate_recusa_lista_com_quatro_niveis():
    with pytest.raises(TextoFormatadoInvalido, match="listas aninhadas em mais de 3 níveis"):
        validate(_aninhada(4))


@pytest.mark.parametrize("start", [0, -1, 1.5, "2", True, None])
def test_validate_recusa_start_que_nao_e_inteiro_positivo(start):
    with pytest.raises(TextoFormatadoInvalido, match="atributo 'start' inválido em 'orderedList'"):
        validate(_doc(_numerada(_item_de_texto("x"), start=start)))


@pytest.mark.parametrize(
    ("corpo", "mensagem"),
    [
        (_doc(_marcadores(_paragrafo(_texto("x")))), "nó 'paragraph' não permitido em 'bulletList'"),
        (_doc(_item_de_texto("solto")), "nó 'listItem' não permitido em 'doc'"),
        (_doc(_paragrafo(_marcadores(_item_de_texto("x")))), "nó 'bulletList' não permitido em 'paragraph'"),
        (_doc(_marcadores(_item(_texto("x")))), "nó 'text' não permitido em 'listItem'"),
        (_doc({"type": "orderedList", "attrs": {"type": "a"}, "content": [_item_de_texto("x")]}),
         "atributo 'type' inválido em 'orderedList'"),
        (_doc({"type": "bulletList", "attrs": {"start": 2}, "content": [_item_de_texto("x")]}),
         "atributo 'start' inválido em 'bulletList'"),
    ],
)
def test_validate_recusa_lista_mal_formada(corpo, mensagem):
    with pytest.raises(TextoFormatadoInvalido, match=mensagem):
        validate(corpo)


def test_validate_lista_sem_texto_visivel_e_nula():
    assert validate(_doc(_marcadores(_item(_paragrafo())))) is None


# --- Ticket esd-10: tabelas simples -----------------------------------------

def _celula(*paragrafos, **attrs):
    celula = {"type": "tableCell", "content": list(paragrafos) or [_paragrafo()]}
    if attrs:
        celula["attrs"] = {"colspan": 1, "rowspan": 1, "colwidth": None, **attrs}
    return celula


def _celula_de_texto(texto, **attrs):
    return _celula(_paragrafo(_texto(texto)), **attrs)


def _linha(*celulas):
    return {"type": "tableRow", "content": list(celulas)}


def _tabela(*linhas):
    return {"type": "table", "content": list(linhas)}


def _textos_das_celulas(linha):
    """Textos de cada célula de uma linha renderizada, parágrafos unidos por " | "."""
    return [" | ".join(p.getPlainText() for p in celula) for celula in linha.celulas]


def test_render_tabela_da_um_bloco_por_linha_com_os_textos_das_celulas():
    corpo = _doc(
        _paragrafo(_texto("Honorários:")),
        _tabela(
            _linha(_celula_de_texto("Fase", colspan=1, rowspan=1), _celula_de_texto("Valor")),
            _linha(_celula_de_texto("Conhecimento"),
                   _celula(_paragrafo(_texto("R$ 1.000,00")), _paragrafo(_texto("à vista")))),
        ),
        _paragrafo(_texto("Depois")),
    )

    assert validate(corpo) == corpo
    antes, cabecalho, linha, depois = render(corpo, _estilo())

    assert antes.getPlainText() == "Honorários:" and depois.getPlainText() == "Depois"
    assert _textos_das_celulas(cabecalho) == ["Fase", "Valor"]
    assert _textos_das_celulas(linha) == ["Conhecimento", "R$ 1.000,00 | à vista"]
    assert not cabecalho.continua_tabela and linha.continua_tabela


def test_render_tabela_ocupa_a_largura_do_corpo_em_colunas_iguais():
    corpo = _doc(_tabela(_linha(_celula_de_texto("a"), _celula_de_texto("b"), _celula_de_texto("c"))))

    (linha,) = render(validate(corpo), _estilo())
    largura, altura = linha.wrap(_estilo().width, 1000)

    assert largura == pytest.approx(505)
    assert altura > 0


def test_render_celula_mantem_marcas_alinhamento_tamanho_e_cor():
    regular, negrito, _ = select_fonts()
    corpo = _doc(_tabela(_linha(_celula(
        {"type": "paragraph", "attrs": {"textAlign": "right"},
         "content": [_marcado("forte", {"type": "bold"}),
                     _marcado(" grande", _estilo_do_texto(fontSize="grande", color="#00008b"))]},
    ))))

    (linha,) = render(validate(corpo), _estilo())
    ((paragrafo,),) = linha.celulas

    assert paragrafo.style.alignment == TA_RIGHT
    assert _fragmento_com(paragrafo, "forte").fontName == negrito
    grande = _fragmento_com(paragrafo, "grande")
    assert (grande.fontSize, grande.textColor) == (12, HexColor("#00008B"))


def test_validate_tabela_sem_texto_e_conteudo_visivel():
    corpo = _doc(_tabela(_linha(_celula(), _celula())))

    assert validate(corpo) == corpo


@pytest.mark.parametrize(
    ("corpo", "mensagem"),
    [
        (_doc(_tabela(_linha(_celula_de_texto("x", colspan=2)))),
         "atributo 'colspan' inválido em 'tableCell'"),
        (_doc(_tabela(_linha(_celula_de_texto("x", rowspan=2)))),
         "atributo 'rowspan' inválido em 'tableCell'"),
        (_doc(_tabela(_linha(_celula_de_texto("x", colwidth=[120])))),
         "atributo 'colwidth' inválido em 'tableCell'"),
        (_doc(_marcadores(_item(_tabela(_linha(_celula_de_texto("x")))))),
         "nó 'table' não permitido em 'listItem'"),
        (_doc(_tabela(_linha(_celula(_tabela(_linha(_celula_de_texto("x"))))))),
         "nó 'table' não permitido em 'tableCell'"),
        (_doc(_tabela(_linha(_celula(_marcadores(_item_de_texto("x")))))),
         "nó 'bulletList' não permitido em 'tableCell'"),
        (_doc(_tabela(_linha({"type": "tableHeader", "content": [_paragrafo(_texto("x"))]}))),
         "nó 'tableHeader' não permitido"),
        (_doc(_tabela()), "tabela sem linhas"),
        (_doc(_tabela(_linha())), "linha da tabela sem células"),
        (_doc(_tabela(_linha(_celula_de_texto("a"), _celula_de_texto("b")), _linha(_celula_de_texto("c")))),
         "linhas da tabela com números de células diferentes"),
        (_doc(_tabela(_linha({"type": "tableCell", "content": []}))), "célula da tabela vazia"),
    ],
)
def test_validate_recusa_tabela_fora_da_allowlist(corpo, mensagem):
    with pytest.raises(TextoFormatadoInvalido, match=mensagem):
        validate(corpo)


# --- Quebra de página (ticket esd-11) ---------------------------------------

QUEBRA = {"type": "pageBreak"}


def test_render_quebra_de_pagina_da_um_bloco_que_fecha_a_pagina_entre_os_paragrafos():
    corpo = _doc(_paragrafo(_texto("Antes")), QUEBRA, _paragrafo(_texto("Depois")))

    assert validate(corpo) == corpo
    antes, quebra, depois = render(corpo, _estilo())

    assert antes.getPlainText() == "Antes" and depois.getPlainText() == "Depois"
    assert isinstance(quebra, QuebraDePagina)


def test_validate_quebra_de_pagina_sozinha_e_conteudo_visivel():
    assert validate(_doc(QUEBRA)) == _doc(QUEBRA)


@pytest.mark.parametrize(
    ("corpo", "mensagem"),
    [
        (_doc(_paragrafo(_texto("x"), QUEBRA)), "nó 'pageBreak' não permitido em 'paragraph'"),
        (_doc(_marcadores(_item(_paragrafo(_texto("x")), QUEBRA))),
         "nó 'pageBreak' não permitido em 'listItem'"),
        (_doc(_tabela(_linha(_celula(QUEBRA)))), "nó 'pageBreak' não permitido em 'tableCell'"),
        (_doc({"type": "pageBreak", "attrs": {"tipo": "secao"}}),
         "atributo 'tipo' inválido em 'pageBreak'"),
        (_doc({"type": "pageBreak", "content": [_paragrafo(_texto("x"))]}),
         "nó 'pageBreak' não pode ter conteúdo"),
        (_doc({"type": "pageBreak", "marks": [{"type": "bold"}]}),
         "marcas não permitidas em 'pageBreak'"),
    ],
)
def test_validate_recusa_quebra_de_pagina_fora_da_allowlist(corpo, mensagem):
    with pytest.raises(TextoFormatadoInvalido, match=mensagem):
        validate(corpo)
