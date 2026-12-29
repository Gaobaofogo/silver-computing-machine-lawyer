"""Acesso HTTP ao DJEN (Diário de Justiça Eletrônico Nacional, do CNJ).

Só o worker de busca e o comando manual `manage.py search-djen` usam este módulo;
a API nunca fala com o DJEN (ADR-0016).

`DjenClient.paginas_da_oab(...)` e `paginas_do_processo(...)` leem página por página até vir uma com menos de 100
itens. O `count` da resposta é ignorado: ele nem sempre é o total. Antes de **todo**
pedido há uma pausa de 3 segundos, inclusive do primeiro, para que nem reiniciar o
worker passe do ritmo; depois de um 429 a pausa é de 1 minuto. Cada pedido tem até 3
tentativas. Se nenhuma dá certo, sai `FalhaDjen`, cuja mensagem é técnica e curta, sem
nada da resposta nem do que foi buscado.
"""
from __future__ import annotations

from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
import logging
import os
import re
import time

import httpx

from apps.api.src.domain.calendario import FUSO

URL_PADRAO = "https://comunicaapi.pje.jus.br/api/v1"
ITENS_POR_PAGINA = 100
# O DJEN corta qualquer busca em 10.000 resultados.
MAX_PAGINAS = 100
PAUSA_ENTRE_PEDIDOS = 3.0
PAUSA_APOS_429 = 60.0
TENTATIVAS_POR_PEDIDO = 3
TIMEOUT = 90.0

logger = logging.getLogger(__name__)

# Em INFO o httpx registra a URL inteira, com a OAB ou o número do processo.
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)


def busca_ligada() -> bool:
    """A chave `DJEN_BUSCA_LIGADA` da instalação; desligada se ausente."""
    return os.getenv("DJEN_BUSCA_LIGADA", "").strip().lower() == "true"


class FalhaDjen(Exception):
    """O DJEN não respondeu direito. `status` é o HTTP recebido, se houve."""

    def __init__(self, mensagem: str, status: int | None = None):
        super().__init__(mensagem)
        self.status = status


@dataclass(frozen=True)
class ResultadoDjen:
    """Um item da resposta que tem número de processo, com os nomes do nosso domínio."""

    numero: str  # 20 dígitos
    djen_id: int
    djen_hash: str | None
    data_disponibilizacao: date
    tribunal: str | None
    orgao: str | None
    tipo: str | None
    tipo_documento: str | None
    classe: str | None
    meio: str | None
    link: str | None
    texto: str
    destinatarios: list[dict] = field(default_factory=list)
    advogados: list[dict] = field(default_factory=list)
    cancelada: bool = False
    cancelada_em: datetime | None = None
    motivo_cancelamento: str | None = None


@dataclass(frozen=True)
class PaginaDjen:
    itens: int  # quantos vieram, com ou sem número de processo
    resultados: list[ResultadoDjen]
    duracao: float  # segundos da resposta


class DjenClient:
    def __init__(self, url: str | None = None, transport: httpx.BaseTransport | None = None,
                 esperar: Callable[[float], None] = time.sleep):
        self._http = httpx.Client(
            base_url=url or os.getenv("DJEN_URL") or URL_PADRAO,
            transport=transport, timeout=TIMEOUT,
            # Nome genérico: nada do escritório, do usuário ou de contato.
            headers={"User-Agent": "cliente-djen/1.0", "Accept": "application/json"},
        )
        self._esperar = esperar
        self._pausa = PAUSA_ENTRE_PEDIDOS  # antes do próximo pedido, seja de que busca for

    def paginas_da_oab(self, numero: str, uf: str, de: date, ate: date) -> Iterator[PaginaDjen]:
        """Tudo que cita a OAB, na grafia dada, disponibilizado no período."""
        return self._paginas({
            "numeroOab": numero, "ufOab": uf,
            "dataDisponibilizacaoInicio": de.isoformat(),
            "dataDisponibilizacaoFim": ate.isoformat(),
        })

    def paginas_do_processo(self, numero: str) -> Iterator[PaginaDjen]:
        """Tudo do caso com estes 20 dígitos, de qualquer data."""
        return self._paginas({"numeroProcesso": numero})

    def _paginas(self, filtros: dict) -> Iterator[PaginaDjen]:
        for numero in range(1, MAX_PAGINAS + 1):
            pagina = self._pagina({**filtros, "pagina": numero, "itensPorPagina": ITENS_POR_PAGINA})
            yield pagina
            if pagina.itens < ITENS_POR_PAGINA:
                return
        raise FalhaDjen("busca passou do limite de resultados")

    def _pagina(self, params: dict) -> PaginaDjen:
        for tentativa in range(1, TENTATIVAS_POR_PEDIDO + 1):
            try:
                return self._pede(params)
            except FalhaDjen as falha:
                logger.warning("pedido ao DJEN falhou (tentativa %d de %d): %s",
                               tentativa, TENTATIVAS_POR_PEDIDO, falha)
                if tentativa == TENTATIVAS_POR_PEDIDO:
                    raise

    def _pede(self, params: dict) -> PaginaDjen:
        self._esperar(self._pausa)
        self._pausa = PAUSA_ENTRE_PEDIDOS
        comeco = time.monotonic()
        try:
            resposta = self._http.get("/comunicacao", params=params)
        except httpx.TimeoutException:
            raise FalhaDjen("tempo esgotado") from None
        except httpx.HTTPError:
            raise FalhaDjen("erro de rede") from None
        duracao = time.monotonic() - comeco
        if resposta.status_code == 429:
            self._pausa = PAUSA_APOS_429
        if resposta.status_code != 200:
            raise FalhaDjen(f"HTTP {resposta.status_code}", resposta.status_code)
        try:
            itens = resposta.json()["items"]
            if not isinstance(itens, list):
                raise TypeError
            resultados = [r for r in map(_ler_item, itens) if r is not None]
        except (ValueError, TypeError, KeyError, AttributeError):
            raise FalhaDjen("resposta ilegivel") from None
        return PaginaDjen(len(itens), resultados, duracao)


def _texto(valor) -> str | None:
    """Texto como veio, menos o que o Postgres não grava (NUL e surrogates soltos)."""
    if valor is None:
        return None
    return str(valor).replace("\x00", "").encode("utf-8", "replace").decode("utf-8")


def _instante(valor) -> datetime | None:
    """Data ou data e hora do DJEN em UTC; sem fuso, vale o de São Paulo."""
    try:
        lido = datetime.fromisoformat(str(valor))
    except ValueError:
        return None
    return (lido if lido.tzinfo else lido.replace(tzinfo=FUSO)).astimezone(timezone.utc)


def _ler_item(item: dict) -> ResultadoDjen | None:
    """None se o item não tem número de processo: não casa com Processo nenhum."""
    numero = re.sub(r"[^0-9]", "", str(
        item.get("numero_processo") or item.get("numeroprocessocommascara") or ""))
    if len(numero) != 20:
        return None
    destinatarios = [{"nome": _texto(d.get("nome")), "polo": _texto(d.get("polo"))}
                     for d in item.get("destinatarios") or []]
    advogados = [{"nome": _texto(a.get("nome")), "numero": _texto(a.get("numero_oab")),
                  "uf": _texto(a.get("uf_oab"))}
                 for a in ((d.get("advogado") or {}) for d in item.get("destinatarioadvogados") or [])]
    return ResultadoDjen(
        numero=numero,
        djen_id=int(item["id"]),
        djen_hash=_texto(item.get("hash")),
        data_disponibilizacao=date.fromisoformat(str(item["data_disponibilizacao"])[:10]),
        tribunal=_texto(item.get("siglaTribunal")),
        orgao=_texto(item.get("nomeOrgao")),
        tipo=_texto(item.get("tipoComunicacao")),
        tipo_documento=_texto(item.get("tipoDocumento")),
        classe=_texto(item.get("nomeClasse")),
        meio=_texto(item.get("meio")),
        link=_texto(item.get("link")),
        texto=_texto(item.get("texto")) or "",
        destinatarios=destinatarios,
        advogados=advogados,
        cancelada=item.get("ativo") is False or bool(item.get("data_cancelamento")),
        cancelada_em=_instante(item.get("data_cancelamento")),
        motivo_cancelamento=_texto(item.get("motivo_cancelamento")),
    )
