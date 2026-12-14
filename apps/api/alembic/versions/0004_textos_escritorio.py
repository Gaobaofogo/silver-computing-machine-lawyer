"""0004 — textos do Escritório que os relatórios imprimem.

Adiciona nove colunas TEXT anuláveis, sem limite e sem cifra (texto padrão do
escritório não é dado pessoal — ADR-0009) em `escritorios`:
declaracao_hipossuficiencia, outorgado, contratado, atividade, das_despesas,
atos_processuais, honorarios, duracao_e_rescisao, foro.

Backfill: toda linha existente recebe, palavra por palavra (erros do Access
incluídos), os textos que os relatórios imprimiam fixos até aqui, para que os
documentos dos escritórios existentes não mudem no deploy. `outorgado` e
`contratado` ficam nulos: eram gerados por advogado, não há texto do escritório
para copiar. Escritórios novos começam com tudo nulo.

Estes textos vivem só aqui: os módulos de relatório deixam de tê-los.

Downgrade(): remove as colunas.

Idempotente e independente da ordem do deploy: só cria as colunas que não
existirem (o `create_all` de `init_db()` pode tê-las criado antes) e preenche
toda linha em que os nove textos estão nulos, quem quer que tenha criado as
colunas. Linha com algum texto já preenchido não é tocada.
"""
from typing import Optional, Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0004"
down_revision: Optional[str] = "0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


_DECLARACAO_HIPOSSUFICIENCIA = (
    "Declaro para os fins de direito, que devido ao estado de hipossuficiência que me "
    "encontro, não tenho recursos financeiros para litigar ou peticionar em juízo, sem "
    "prejuízo próprio e/ou da família."
)

_ATIVIDADE = (
    "O advogado realizará todas as ações relacionadas a profissão, que são obrigações "
    "de meio, e não de fim, de acordo com as normas da OAB e procuração concedida pelo "
    "cliente.",
)
_DAS_DESPESAS = (
    "O (A) contratante arcará com o pagamento de todas as despesas processuais, além "
    "pagamento de eventuais ônus sucumbenciais em caso de indeferimento do pedido de "
    "gratuidade bem com, em caso de improcedência de cada pedido.",
)
_ATOS_PROCESSUAIS = (
    "O advogado será responsável pela gestão do processo e poderá repassar os poderes, "
    "aqui conferidos, a outro advogado, se necessário.",
)
_HONORARIOS_INTRO = "Disposição das obrigações a respeito dos honorários:"
# (célula esquerda, célula direita) da tabela de honorários do Contrato.
_HONORARIOS_TABELA = (
    ("Valor do serviço da consultoria", "R$"),
    ("Valor do Serviço de Advocacia", "R$"),
    ("Valor do Serviço da advocacia no êxito", "Percentual sobre o valor da condenação:"),
    ("Valor mínimo a título de prolabore", "Fixado da tabela da OAB – 30 URV"),
    ("Formas de Pagamento", "Cartão de crédito no ato da contratação"),
    ("Morte ou incapacidade do advogado",
     "Seus sucessores honorários proporcionais ao trabalho realizados"),
    ("Em caso de desistência da ação",
     "Multa de 10%, acrescidos de juros de mora de 5% ao mês, calculadas sobre o valor da "
     "causa e atualizados pelo Indice IGPM"),
    ("Atraso superior à 30 (trinta) dias",
     "Possibilidade de rescisão contratual, e cobrança das obrigações pendentes."),
    ("Se necessário ação judicial para cobrança de honorários",
     "Acrescimento de juros, multas e honorários advocatícios (20% do valor cobrado)"),
    ("Negócio jurídico processual",
     "Com base no art. 190 do Código de Processo Civil, a parte contratante concorda e "
     "autoriza, a realização arresto cautelar e penhora de 30% do salário vencimento que "
     "estiver recebendo, aí incluso o próprio provento do BPC/LOAS. Portanto, a partir do "
     "ajustado, o contratante, renuncia a impenhorabilidade de seu salário/vencimento até o "
     "limite de 30%."),
    ("Da faculdade de retenção de honorários",
     "Os honorários pactuados, poderá ficar retido nos autos do processo, mediante simples "
     "requerimento das partes acordantes"),
    ("Do Título Executivo Extrajudicial",
     "O contrato assim formalizado valerá como título extrajudicial e dará direito à "
     "execução por quantia certa."),
)
_DURACAO_E_RESCISAO = (
    "O contrato é valido até o cumprimento das obrigações e pode ser rescindido por "
    "ambas as partes com aviso prévio de 30 dias.",
    "Se o advogado rescindir antecipadamente, cobrará honorários proporcionais aos "
    "serviços prestados.",
    "O cliente, autoriza o advogado a tratar e armazenar seus dados digitais, conforme a "
    "lei 13.709/2018, podendo ser revogada a qualquer momento.",
)
_FORO = (
    "Em caso de disputa, as partes resolverão no foro da Comarca de Mossoró – Estado do "
    "Rio Grande do Norte",
    "As partes assinam este contrato em duas vias de igual teor.",
)

# Coluna → texto de hoje (None: sem texto a copiar). Ordem = ordem das colunas.
_BACKFILL: dict[str, Optional[str]] = {
    "declaracao_hipossuficiencia": _DECLARACAO_HIPOSSUFICIENCIA,
    "outorgado": None,
    "contratado": None,
    "atividade": "\n".join(_ATIVIDADE),
    "das_despesas": "\n".join(_DAS_DESPESAS),
    "atos_processuais": "\n".join(_ATOS_PROCESSUAIS),
    "honorarios": "\n".join(
        (_HONORARIOS_INTRO, *(f"{esquerda}: {direita}" for esquerda, direita in _HONORARIOS_TABELA))
    ),
    "duracao_e_rescisao": "\n".join(_DURACAO_E_RESCISAO),
    "foro": "\n".join(_FORO),
}


def _existing_columns() -> set[str]:
    inspector = sa.inspect(op.get_bind())
    return {c["name"] for c in inspector.get_columns("escritorios")}


def upgrade() -> None:
    existing = _existing_columns()
    for name in _BACKFILL:
        if name not in existing:
            op.add_column("escritorios", sa.Column(name, sa.Text(), nullable=True))

    # Independe de quem criou as colunas: `init_db()` (create_all) pode tê-las criado
    # antes do `alembic upgrade`. Só recebem o backfill as linhas sem nenhum texto.
    escritorios = sa.table("escritorios", *(sa.column(name, sa.Text()) for name in _BACKFILL))
    sem_textos = sa.and_(*(escritorios.c[name].is_(None) for name in _BACKFILL))
    valores = {name: texto for name, texto in _BACKFILL.items() if texto is not None}
    op.execute(escritorios.update().where(sem_textos).values(**valores))


def downgrade() -> None:
    existing = _existing_columns()
    for name in reversed(list(_BACKFILL)):
        if name in existing:
            op.drop_column("escritorios", name)
