"""Ticket 04 — Require_vinculo dependency (spec 01-isolamento-tenant)."""
import pytest
from fastapi import HTTPException
from apps.api.src.auth.dependencies import require_vinculo


def test_require_vinculo_no_user():
    """Chamada simples retorna callable."""
    dep = require_vinculo()
    assert callable(dep)


def test_require_vinculo_no_escritorio():
    """Usuário sem vínculo deve receber 403."""
    check = require_vinculo()
    with pytest.raises(HTTPException) as exc:
        check({"user_id": "1", "role": "advogado", "escritorio_id": None})
    assert exc.value.status_code == 403
    assert "sem vínculo com o escritório" in exc.value.detail


def test_require_vinculo_with_role():
    """Com role especificado, verifica papel no vínculo."""
    dep = require_vinculo("advogado")
    assert callable(dep)


def test_require_vinculo_admin_bypass_without_vinculo():
    """Admin sem vínculo ainda recebe 403 em rotas de negócio (ADR-0008 D6 exige auto-vínculo advogado)."""
    check = require_vinculo()
    with pytest.raises(HTTPException) as exc:
        check({"user_id": "00000000-0000-0000-0000-000000000000",
               "role": "admin", "escritorio_id": None})
    assert exc.value.status_code == 403
    assert "sem vínculo com o escritório" in exc.value.detail


def test_require_vinculo_com_vinculo_autoriza():
    """Usuário com vínculo passa e recebe o próprio payload."""
    check = require_vinculo()
    user = {"user_id": "00000000-0000-0000-0000-000000000001",
            "role": "advogado", "escritorio_id": "00000000-0000-0000-0000-000000000099"}
    assert check(user) is user
