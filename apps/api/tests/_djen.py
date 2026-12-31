"""DJEN de imitação: o seam dos testes do worker de busca (spec publicacoes-djen).

Os testes rodam ciclos do worker de verdade contra um transporte HTTP que imita o
DJEN, com relógio e espera falsos: nada dorme e nada sai da máquina. Use as fixtures
`relogio`, `djen` e `worker` (conftest.py):

    djen.publica("12345/CE", resultado(numero="0001234-56.2026.5.07.0001"))
    relogio.vai_para("2026-12-28 05:00")
    esvazia_fila(worker)
    assert djen.pedidos[0].params["numeroOab"] == "12345"

- `djen.publica(oab, *resultados)`: o que a busca por aquela OAB, na grafia exata, traz.
- Busca por número (`numeroProcesso`): qualquer resultado publicado com aquele número.
- `djen.responde_com(...)`: respostas ou exceções para os próximos pedidos, em ordem,
  antes de voltar a responder pelo que foi publicado; `None` responde normalmente.
- `djen.demora`: segundos que cada resposta leva no relógio falso.

Os resultados são inventados. Nunca copie um caso real para cá.
"""
from dataclasses import dataclass
from datetime import date, datetime, time
from itertools import count
import json
from uuid import UUID, uuid4

import httpx
from sqlmodel import Session, select

from apps.api.src.domain.calendario import FUSO
from apps.api.src.infra import database
from apps.api.src.models.auth import Role, User
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.processo import Area, Processo, Rito, StatusProcesso
from apps.api.src.models.publicacao import BuscaDjen, Publicacao
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.djen import DjenClient

NUMERO = "0001234-56.2026.5.07.0001"
OUTRO_NUMERO = "0009876-54.2026.5.07.0002"

_ids = count(500_000_001)


class Relogio:
    """Relógio falso em America/Sao_Paulo. `esperar` avança a hora em vez de dormir."""

    def __init__(self, quando: str = "2026-12-28 05:00"):
        self.vai_para(quando)
        self.esperas: list[float] = []

    def agora(self) -> datetime:
        return self._agora

    def vai_para(self, quando: str) -> None:
        self._agora = datetime.fromisoformat(quando).replace(tzinfo=FUSO)

    def avanca(self, segundos: float) -> None:
        self._agora = datetime.fromtimestamp(self._agora.timestamp() + segundos, FUSO)

    def esperar(self, segundos: float) -> None:
        self.esperas.append(segundos)
        self.avanca(segundos)


@dataclass(frozen=True)
class Pedido:
    quando: datetime
    path: str
    params: dict
    headers: httpx.Headers
    timeout: dict


class DjenImitado:
    def __init__(self, relogio: Relogio):
        self.relogio = relogio
        self.demora = 0.5
        self.pedidos: list[Pedido] = []
        self._publicados: dict[str, list[dict]] = {}
        self._roteiro: list = []

    def publica(self, oab: str, *resultados: dict) -> None:
        self._publicados.setdefault(oab, []).extend(resultados)

    def responde_com(self, *respostas) -> None:
        """Cada uma é um `httpx.Response`, uma exceção a levantar, ou `None` (normal)."""
        self._roteiro.extend(respostas)

    def cliente(self) -> DjenClient:
        return DjenClient(
            url="https://djen.invalid/api/v1",
            transport=httpx.MockTransport(self._responde),
            esperar=self.relogio.esperar,
        )

    @property
    def oabs_buscadas(self) -> list[str]:
        """OABs dos pedidos, na grafia enviada, um item por pedido."""
        return [f"{p.params['numeroOab']}/{p.params['ufOab']}"
                for p in self.pedidos if "numeroOab" in p.params]

    def _responde(self, request: httpx.Request) -> httpx.Response:
        params = dict(request.url.params)
        self.pedidos.append(Pedido(self.relogio.agora(), request.url.path, params, request.headers,
                                   request.extensions["timeout"]))
        self.relogio.avanca(self.demora)
        roteirizada = self._roteiro.pop(0) if self._roteiro else None
        if isinstance(roteirizada, BaseException):
            raise roteirizada
        if roteirizada is not None:
            return roteirizada
        achados = self._busca(params)
        tamanho = int(params["itensPorPagina"])
        inicio = (int(params["pagina"]) - 1) * tamanho
        # Como o DJEN de verdade, `count` não passa de 100 mesmo havendo mais.
        return httpx.Response(200, content=json.dumps({
            "status": "success", "message": "Sucesso",
            "count": min(len(achados), 100), "items": achados[inicio:inicio + tamanho],
        }))

    def _busca(self, params: dict) -> list[dict]:
        if "numeroProcesso" in params:
            numero = _digitos(params["numeroProcesso"])
            achados = {r["id"]: r for lista in self._publicados.values() for r in lista
                       if r["numero_processo"] == numero}.values()
        else:
            achados = self._publicados.get(f"{params['numeroOab']}/{params['ufOab']}", [])
        de = params.get("dataDisponibilizacaoInicio", "")
        ate = params.get("dataDisponibilizacaoFim", "9999")
        return [r for r in achados if de <= r["data_disponibilizacao"] <= ate]


def _digitos(numero: str) -> str:
    return "".join(c for c in numero if c.isdigit())


def resultado(numero: str = NUMERO, *, texto: str = "Intimação de teste.",
              data: str | date = "2026-12-28", advogados=(("Ana Teste", "12345", "CE"),),
              destinatarios=(("Fulano de Teste", "A"),), **campos) -> dict:
    """Um item da resposta do DJEN, com os nomes de campo dele. `campos` sobrepõe."""
    djen_id = next(_ids)
    return {
        "id": djen_id,
        "hash": f"hash{djen_id}",
        "data_disponibilizacao": str(data),
        "siglaTribunal": "TRT7",
        "tipoComunicacao": "Intimação",
        "tipoDocumento": "Despacho",
        "nomeOrgao": "1ª Vara do Trabalho de Teste",
        "texto": texto,
        "numero_processo": _digitos(numero),
        "numeroprocessocommascara": numero,
        "nomeClasse": "AÇÃO TRABALHISTA",
        "codigoClasse": "985",
        "meio": "D",
        "link": "https://tribunal.invalid/processo",
        "ativo": True,
        "motivo_cancelamento": None,
        "data_cancelamento": None,
        "destinatarios": [{"nome": nome, "polo": polo} for nome, polo in destinatarios],
        "destinatarioadvogados": [
            {"advogado": {"nome": nome, "numero_oab": oab, "uf_oab": uf}}
            for nome, oab, uf in advogados
        ],
        **campos,
    }


def esvazia_fila(worker) -> None:
    """Roda ciclos até não haver busca a fazer agora. Falha, em vez de travar, se a fila não esvazia."""
    for _ in range(200):
        if not worker.ciclo():
            return
    raise AssertionError("a fila de buscas não esvazia")


# --- dados do sistema ---------------------------------------------------------

def _grava(row):
    with Session(database.engine, expire_on_commit=False) as s:
        s.add(row)
        s.commit()
    return row


def semeia_escritorio(nome: str = "Escritório de Teste") -> UUID:
    return _grava(Escritorio(razao_social=nome, nome_fantasia=nome, cnpj="11.111.111/0001-11",
                             endereco="Rua de Teste, 1", responsavel_id=uuid4())).escritorio_id


def semeia_usuario(*escritorios: UUID, oab: str | None = "12345/CE", papel: str = "advogado",
                   role: Role = Role.ADVOGADO, ativo: bool = True, hora: str | None = None) -> UUID:
    """User com Vínculo `papel` em cada Escritório. `oab` no formato "12345-A/CE" e `hora`,
    a Hora da busca, no formato "23:50"; sem ela, vale a padrão."""
    numero, _, uf = (oab or "").rpartition("/")
    user = _grava(User(login=f"user-{uuid4()}", nome="Usuário de Teste", role=role,
                       senha_hash="x" * 60, oab_numero=numero or None, oab_uf=uf or None,
                       ativo=ativo, hora_busca=time.fromisoformat(hora) if hora else None))
    for escritorio_id in escritorios:
        _grava(VinculoEscritorio(user_id=user.user_id, escritorio_id=escritorio_id, role=papel))
    return user.user_id


def semeia_processo(escritorio_id: UUID, numero: str | None = NUMERO,
                    status: StatusProcesso = StatusProcesso.EM_ANDAMENTO) -> UUID:
    return _grava(Processo(id_cliente=uuid4(), id_reclamado=uuid4(), id_escritorio=escritorio_id,
                           numero_processo=numero, id_area=Area.TRABALHISTA,
                           id_rito=Rito.ORDINARIO, status=status)).processo_id


def publicacoes() -> list[Publicacao]:
    with Session(database.engine) as s:
        return list(s.exec(select(Publicacao).order_by(Publicacao.djen_id)).all())


def buscas() -> list[BuscaDjen]:
    with Session(database.engine) as s:
        return list(s.exec(select(BuscaDjen).order_by(BuscaDjen.created_at, BuscaDjen.alvo)).all())
