"""0007 — retira os nove textos simples do Escritório (ADR-0014).

Passo de contração da spec escritorio-secoes-dos-documentos (seção Migration):
os textos dos Documentos do Escritório já vivem nas Seções (`secoes_documento`)
e no CONTRATADO em JSON (`contratado_corpo`, criados e copiados pela 0006).

Upgrade(): remove `declaracao_hipossuficiencia`, `outorgado`, o `contratado` em
texto simples, `atividade`, `das_despesas`, `atos_processuais`, `honorarios`,
`duracao_e_rescisao` e `foro`; renomeia `contratado_corpo` → `contratado`.

Idempotente: só remove a coluna que existir. Se o `create_all` de `init_db()`
já criou `contratado` em JSON (modelo novo) antes de a 0006 acrescentar
`contratado_corpo`, o `contratado` em JSON é mantido (preenchido com o
`contratado_corpo` onde estiver nulo) e `contratado_corpo` é removido.

Downgrade(): renomeia `contratado` → `contratado_corpo`, recria as nove colunas
TEXT e escreve nelas o texto simples das Seções correspondentes — Declaração: a
primeira Seção sem título; OUTORGADO: a primeira Seção "OUTORGADO" da
Procuração; cláusulas: a primeira Seção do Contrato com o título da cláusula
(títulos comparados aparados e em maiúsculas, como o PDF os imprime);
`contratado`: o CONTRATADO. Uma linha por parágrafo; formatação e Seções extras
se perdem. A conversão está congelada aqui (`_to_plain_text`): a migração não
importa código da aplicação.
"""
from typing import Optional, Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0007"
down_revision: Optional[str] = "0006"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# (título da Seção do Contrato, coluna antiga), na ordem de antes.
_CLAUSULAS_CONTRATO = (
    ("ATIVIDADE", "atividade"),
    ("DAS DESPESAS", "das_despesas"),
    ("ATOS PROCESSUAIS", "atos_processuais"),
    ("HONORÁRIOS", "honorarios"),
    ("DURAÇÃO E RESCISÃO", "duracao_e_rescisao"),
    ("FORO", "foro"),
)
_TEXTOS = ("declaracao_hipossuficiencia", "outorgado", "contratado",
           *(coluna for _, coluna in _CLAUSULAS_CONTRATO))


def _colunas() -> dict:
    return {c["name"]: c for c in sa.inspect(op.get_bind()).get_columns("escritorios")}


def _escritorios(*colunas):
    return sa.table("escritorios", sa.column("escritorio_id", sa.Uuid()), *colunas)


def upgrade() -> None:
    colunas = _colunas()
    if "contratado_corpo" in colunas:
        contratado = colunas.get("contratado")
        if contratado is not None and isinstance(contratado["type"], sa.JSON):
            tabela = _escritorios(sa.column("contratado", sa.JSON()),
                                  sa.column("contratado_corpo", sa.JSON()))
            op.get_bind().execute(
                tabela.update()
                .where(tabela.c.contratado.is_(None))
                .values(contratado=tabela.c.contratado_corpo)
            )
            op.drop_column("escritorios", "contratado_corpo")
        else:
            if contratado is not None:
                op.drop_column("escritorios", "contratado")
            op.alter_column("escritorios", "contratado_corpo", new_column_name="contratado")
    for nome in _TEXTOS:
        if nome != "contratado" and nome in colunas:
            op.drop_column("escritorios", nome)


def _paragraphs(node: dict) -> list[str]:
    """Texto de cada parágrafo do nó, em ordem de leitura (listas e tabelas incluídas)."""
    if node.get("type") == "paragraph":
        return ["".join(
            "\n" if filho.get("type") == "hardBreak" else filho.get("text", "")
            for filho in node.get("content") or []
        )]
    return [p for filho in node.get("content") or [] for p in _paragraphs(filho)]


def _to_plain_text(corpo: Optional[dict]) -> Optional[str]:
    """Texto formatado → texto simples, uma linha por parágrafo; vazio → None."""
    if not corpo:
        return None
    texto = "\n".join(_paragraphs(corpo)).strip()
    return texto or None


def _normalized(titulo: Optional[str]) -> Optional[str]:
    """Título comparável: aparado e em maiúsculas ("Honorários" ↔ "HONORÁRIOS"); vazio → None."""
    return (titulo or "").strip().upper() or None


def downgrade() -> None:
    colunas = _colunas()
    if "contratado" in colunas and "contratado_corpo" not in colunas:
        op.alter_column("escritorios", "contratado", new_column_name="contratado_corpo")
        colunas = _colunas()
    for nome in _TEXTOS:
        if nome not in colunas:
            op.add_column("escritorios", sa.Column(nome, sa.Text(), nullable=True))

    conn = op.get_bind()
    escritorios = _escritorios(sa.column("contratado_corpo", sa.JSON()),
                               *(sa.column(nome, sa.Text()) for nome in _TEXTOS))
    secoes = sa.table(
        "secoes_documento", sa.column("escritorio_id", sa.Uuid()),
        sa.column("documento", sa.String()), sa.column("posicao", sa.Integer()),
        sa.column("titulo", sa.String()), sa.column("corpo", sa.JSON()),
    )
    for escritorio_id, contratado in conn.execute(
        sa.select(escritorios.c.escritorio_id, escritorios.c.contratado_corpo)
    ).all():
        primeira: dict = {}
        for documento, titulo, corpo in conn.execute(
            sa.select(secoes.c.documento, secoes.c.titulo, secoes.c.corpo)
            .where(secoes.c.escritorio_id == escritorio_id)
            .order_by(secoes.c.documento, secoes.c.posicao)
        ).all():
            primeira.setdefault((documento, _normalized(titulo)), corpo)
        textos = {
            "declaracao_hipossuficiencia": primeira.get(("declaracao_hipossuficiencia", None)),
            "outorgado": primeira.get(("procuracao", "OUTORGADO")),
            "contratado": contratado,
            **{coluna: primeira.get(("contrato", titulo))
               for titulo, coluna in _CLAUSULAS_CONTRATO},
        }
        conn.execute(
            escritorios.update()
            .where(escritorios.c.escritorio_id == escritorio_id)
            .values({nome: _to_plain_text(corpo) for nome, corpo in textos.items()})
        )
