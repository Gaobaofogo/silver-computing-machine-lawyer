"""Texto formatado (spec escritorio-secoes-dos-documentos; ADR-0014; glossário §6.1).

Módulo puro: `validate`, `render(corpo, estilo)` e `from_plain_text`. Primeira
fatia da allowlist: `doc`, `paragraph` (justificado), `text`, `hardBreak`.
"""
import pytest

from apps.api.src.services.texto_formatado import (
    TextoFormatadoInvalido,
    from_plain_text,
    validate,
)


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
