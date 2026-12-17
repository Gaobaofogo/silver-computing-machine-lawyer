"""0006 — Seções dos Documentos do Escritório em texto formatado (ADR-0014).

Cria `secoes_documento` (escritorio_id com cascade, documento, posicao única
por Escritório + documento, titulo ≤ 200, corpo JSON) e `escritorios.contratado_corpo`
(JSON), e **copia** os textos simples de hoje de cada Escritório para elas, para
que os documentos não mudem no deploy (spec escritorio-secoes-dos-documentos,
seção Migration):

- Declaração de Hipossuficiência: uma Seção sem título com o texto, só se ele
  estiver preenchido.
- Procuração por Cliente: sempre uma Seção "OUTORGADO" (corpo nulo se vazio),
  como o "2 - OUTORGADO" que sempre imprimiu.
- Contrato por Cliente: "ATIVIDADE", "DAS DESPESAS", "ATOS PROCESSUAIS",
  "HONORÁRIOS", "DURAÇÃO E RESCISÃO", "FORO", nessa ordem; cláusula vazia vira
  Seção só com título. `contratado` → `contratado_corpo`.

Cada texto vira um parágrafo justificado por linha não vazia, aparada. A
conversão está congelada aqui (`_from_plain_text`): a migração não importa
código da aplicação, para que mudanças futuras no módulo não a alterem.

As nove colunas antigas ficam; sua retirada é outra revisão.

Idempotente: só cria a tabela/coluna que não existir (o `create_all` de
`init_db()` pode tê-las criado antes) e só copia para Escritórios que ainda não
têm nenhuma Seção.

Downgrade(): remove a tabela e a coluna nova (os textos antigos seguem nas
colunas antigas).
"""
import uuid
from typing import Optional, Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0006"
down_revision: Optional[str] = "0005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_DOCUMENTOS = ("declaracao_hipossuficiencia", "procuracao", "contrato")

# (título, coluna antiga) das cláusulas do Contrato, na ordem de hoje.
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


def _from_plain_text(texto: Optional[str]) -> Optional[dict]:
    """Cópia congelada de `texto_formatado.from_plain_text`."""
    linhas = [linha.strip() for linha in (texto or "").splitlines() if linha.strip()]
    if not linhas:
        return None
    return {"type": "doc", "content": [
        {"type": "paragraph", "content": [{"type": "text", "text": linha}]}
        for linha in linhas]}


def _secoes(linha) -> list[dict]:
    """Seções de um Escritório a partir das colunas antigas, sem escritorio_id."""
    secoes = []
    declaracao = _from_plain_text(linha.declaracao_hipossuficiencia)
    if declaracao is not None:
        secoes.append({"documento": "declaracao_hipossuficiencia", "posicao": 0,
                       "titulo": None, "corpo": declaracao})
    secoes.append({"documento": "procuracao", "posicao": 0,
                   "titulo": "OUTORGADO", "corpo": _from_plain_text(linha.outorgado)})
    for posicao, (titulo, coluna) in enumerate(_CLAUSULAS_CONTRATO):
        secoes.append({"documento": "contrato", "posicao": posicao,
                       "titulo": titulo, "corpo": _from_plain_text(getattr(linha, coluna))})
    return secoes


def _inspector():
    return sa.inspect(op.get_bind())


def upgrade() -> None:
    inspector = _inspector()
    if "secoes_documento" not in inspector.get_table_names():
        op.create_table(
            "secoes_documento",
            sa.Column("secao_id", sa.Uuid(), primary_key=True),
            sa.Column("escritorio_id", sa.Uuid(),
                      sa.ForeignKey("escritorios.escritorio_id", ondelete="CASCADE"),
                      nullable=False),
            sa.Column("documento", sa.Enum(*_DOCUMENTOS, name="documento_escritorio",
                                           native_enum=False, length=40), nullable=False),
            sa.Column("posicao", sa.Integer(), nullable=False),
            sa.Column("titulo", sa.String(length=200), nullable=True),
            sa.Column("corpo", sa.JSON(), nullable=True),
            sa.UniqueConstraint("escritorio_id", "documento", "posicao",
                                name="uq_secao_escritorio_documento_posicao"),
        )
        op.create_index("ix_secoes_documento_escritorio_id", "secoes_documento",
                        ["escritorio_id"])
    if "contratado_corpo" not in {c["name"] for c in inspector.get_columns("escritorios")}:
        op.add_column("escritorios", sa.Column("contratado_corpo", sa.JSON(), nullable=True))

    conn = op.get_bind()
    escritorios = sa.table(
        "escritorios", sa.column("escritorio_id", sa.Uuid()),
        sa.column("contratado_corpo", sa.JSON()),
        *(sa.column(nome, sa.Text()) for nome in _TEXTOS),
    )
    secoes = sa.table(
        "secoes_documento", sa.column("secao_id", sa.Uuid()),
        sa.column("escritorio_id", sa.Uuid()), sa.column("documento", sa.String()),
        sa.column("posicao", sa.Integer()), sa.column("titulo", sa.String()),
        sa.column("corpo", sa.JSON()),
    )
    com_secoes = sa.select(secoes.c.escritorio_id).distinct()
    pendentes = conn.execute(
        sa.select(escritorios).where(escritorios.c.escritorio_id.not_in(com_secoes))
    ).all()
    for linha in pendentes:
        conn.execute(secoes.insert(), [
            {"secao_id": uuid.uuid4(), "escritorio_id": linha.escritorio_id, **secao}
            for secao in _secoes(linha)
        ])
        conn.execute(
            escritorios.update()
            .where(escritorios.c.escritorio_id == linha.escritorio_id)
            .values(contratado_corpo=_from_plain_text(linha.contratado))
        )


def downgrade() -> None:
    inspector = _inspector()
    if "secoes_documento" in inspector.get_table_names():
        op.drop_table("secoes_documento")
    if "contratado_corpo" in {c["name"] for c in inspector.get_columns("escritorios")}:
        op.drop_column("escritorios", "contratado_corpo")
