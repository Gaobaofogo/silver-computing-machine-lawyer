"""Apoio dos testes HTTP de `/publicacoes`: Publicações semeadas direto no banco e o
usuário simulado. Escritório, usuário e Processo vêm de `_djen.py`."""
from datetime import date
from itertools import count
from uuid import UUID

from fastapi.testclient import TestClient
from sqlmodel import Session

from apps.api.src.auth.dependencies import current_user
from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.models.publicacao import Publicacao

_djen_ids = count(1)


def semeia_publicacao(processo_id: UUID, *, data: str = "2026-12-28", texto: str = "Teor de teste.",
                      **campos) -> str:
    """Publicação pendente; cada nova tem id do DJEN maior que o da anterior. `campos`
    sobrepõe qualquer coluna. Devolve o id."""
    with Session(database.engine) as s:
        row = Publicacao(**{
            "processo_id": processo_id, "djen_id": next(_djen_ids),
            "data_disponibilizacao": date.fromisoformat(data),
            "tribunal": "TRT7", "orgao": "1ª Vara do Trabalho de Teste", "tipo": "Intimação",
            "texto_original": f"<p>{texto}</p>", "texto": texto, **campos,
        })
        s.add(row)
        s.commit()
        return str(row.publicacao_id)


def entra_como(user_id: UUID, escritorio_id: UUID | None, role: str = "advogado") -> TestClient:
    """Cliente HTTP com este usuário e este Escritório ativo; o último chamado vale."""
    app.dependency_overrides[current_user] = lambda: {
        "user_id": str(user_id), "login": "user@test", "nome": "Usuário de Teste", "role": role,
        "escritorio_id": str(escritorio_id) if escritorio_id else None,
    }
    return TestClient(app)
