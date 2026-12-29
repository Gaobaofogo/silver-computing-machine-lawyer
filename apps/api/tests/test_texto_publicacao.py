"""Texto limpo das Publicações (spec publicacoes-djen, "Clean text"), pelo que a
busca grava. Os teores são inventados."""
import pytest

from apps.api.tests._djen import (
    NUMERO, esvazia_fila, publicacoes, resultado, semeia_escritorio, semeia_processo, semeia_usuario,
)


@pytest.fixture
def limpa(worker, djen):
    def _limpa(original: str) -> str:
        escritorio = semeia_escritorio()
        semeia_usuario(escritorio)
        semeia_processo(escritorio)
        djen.publica("12345/CE", resultado(NUMERO, texto=original))
        esvazia_fila(worker)
        [p] = publicacoes()
        assert p.texto_original == original
        return p.texto
    return _limpa


def test_html_da_justica_do_trabalho(limpa):
    assert limpa(
        '<html><head><meta charset="utf-8"><style>p { margin: 0 }</style></head><body>\n'
        '<div class="cabecalho">PODER JUDICI&Aacute;RIO</div>\n<div>1&ordf; VARA&nbsp;&nbsp;DE TESTE</div>\n'
        '<p style="text-align:justify">Fica V. Sa.\n   <b>intimada</b> para,<br/>em 5 dias,\n manifestar-se.</p>\n'
        '<p>&nbsp;</p><p>Cumpra-se.</p></body></html>'
    ) == ("PODER JUDICIÁRIO\n1ª VARA DE TESTE\n\nFica V. Sa. intimada para,\nem 5 dias, manifestar-se."
          "\n\nCumpra-se.")


def test_texto_puro_mantem_linhas_e_paragrafos(limpa):
    assert limpa("DESPACHO\r\n\r\nVistos,   etc.\r\nIntime-se.\r\n\r\n\r\n\r\n  Juíza de Teste ") == (
        "DESPACHO\n\nVistos, etc.\nIntime-se.\n\nJuíza de Teste")


def test_texto_puro_com_negrito_mantem_as_linhas(limpa):
    assert limpa("Linha <b>um</b>\nLinha dois") == "Linha um\nLinha dois"


def test_texto_de_45_mil_caracteres_chega_inteiro(limpa):
    paragrafo = "Palavra repetida de teste. " * 10
    original = "".join(f"<p>{i} {paragrafo}</p>" for i in range(165))
    assert len(original) > 45_000

    limpo = limpa(original)

    assert limpo.split("\n\n") == [f"{i} {paragrafo}".strip() for i in range(165)]


def test_scripts_e_estilos_saem_com_o_conteudo(limpa):
    assert limpa(
        'Antes<script type="text/javascript">if (1 < 2) { alert("<p>oi</p>") }</script>'
        "<STYLE>.a > b { color: red }</STYLE><!-- comentário --> depois"
    ) == "Antes depois"


def test_entidades_sao_decodificadas_uma_vez(limpa):
    assert limpa("<p>A &amp; B &lt;p&gt; &quot;R&#36; 10&quot; &#x2013; &eacute; &amp;lt;</p>") == (
        'A & B <p> "R$ 10" – é &lt;')


def test_celulas_de_tabela_nao_se_juntam(limpa):
    assert limpa(
        "<p>Partes</p><table><tr><th>Autor</th><th>Réu</th></tr>\n"
        "<tr>\n<td>Fulano</td>\n<td></td>\n<td><b>Bel</b>trano</td></tr></table>Fim"
    ) == "Partes\n\nAutor | Réu\nFulano | Beltrano\n\nFim"


@pytest.mark.parametrize("original, limpo", [
    ("Valor <100 reais e prazo de 5 dias", "Valor <100 reais e prazo de 5 dias"),
    ("Escreva a <vara@tribunal.invalid> hoje", "Escreva a <vara@tribunal.invalid> hoje"),
    ("<p>Se a<b então pague em 5 dias</p>", "Se a<b então pague em 5 dias"),
    ("Prazo <cinco dias para recorrer", "Prazo <cinco dias para recorrer"),
    ("<p>Do Word<o:p></o:p></p>", "Do Word"),
])
def test_menor_que_que_nao_e_tag_nao_engole_o_texto(limpa, original, limpo):
    assert limpa(original) == limpo


def test_teor_vazio(limpa):
    assert limpa("") == ""
