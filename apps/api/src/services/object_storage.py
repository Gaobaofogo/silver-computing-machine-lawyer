"""Armazenamento de objetos (ADR-0013) — porta estreita put/get/delete.

Arquivos binários (começando pelo logo do Escritório) ficam num object storage
S3-compatível (SeaweedFS no Docker Compose), nunca no Postgres nem no disco da
API. O navegador nunca fala com o storage: a API faz o proxy de cada arquivo
depois das próprias checagens de auth e tenant.

As rotas recebem o store por `Depends(get_object_store)`; os testes trocam por
`InMemoryObjectStore` via `app.dependency_overrides`.

Qualquer falha de comunicação com o storage vira `StorageUnavailable` (a rota
responde 503 "armazenamento indisponivel"); objeto ausente é `None` no `get`.
"""
from __future__ import annotations

import logging
import os
import threading
from dataclasses import dataclass
from typing import Protocol

logger = logging.getLogger(__name__)

DEFAULT_BUCKET = "judis-arquivos"


class StorageUnavailable(Exception):
    """O storage não respondeu ou recusou a operação."""


@dataclass(frozen=True)
class StoredObject:
    data: bytes
    content_type: str


class ObjectStore(Protocol):
    def put(self, key: str, data: bytes, content_type: str) -> None: ...

    def get(self, key: str) -> StoredObject | None: ...

    def delete(self, key: str) -> None:
        """Idempotente: apagar um objeto ausente não é erro."""
        ...


def escritorio_logo_key(escritorio_id) -> str:
    """Chave fixa do logo de um Escritório (um logo por Escritório; upload sobrescreve)."""
    return f"escritorios/{escritorio_id}/logo"


class InMemoryObjectStore:
    """Store em memória (testes e desenvolvimento sem storage)."""

    def __init__(self) -> None:
        self.objects: dict[str, StoredObject] = {}

    def put(self, key: str, data: bytes, content_type: str) -> None:
        self.objects[key] = StoredObject(bytes(data), content_type)

    def get(self, key: str) -> StoredObject | None:
        return self.objects.get(key)

    def delete(self, key: str) -> None:
        self.objects.pop(key, None)


class UnavailableObjectStore:
    """Store sem configuração (S3_ENDPOINT_URL ausente): toda operação falha com 503."""

    def put(self, key: str, data: bytes, content_type: str) -> None:
        raise StorageUnavailable("storage nao configurado")

    def get(self, key: str) -> StoredObject | None:
        raise StorageUnavailable("storage nao configurado")

    def delete(self, key: str) -> None:
        raise StorageUnavailable("storage nao configurado")


class S3ObjectStore:
    """Adaptador boto3 para um gateway S3 (SeaweedFS, MinIO, AWS S3).

    O bucket é criado na primeira operação que precisar dele, de forma
    idempotente; a API sobe mesmo com o storage fora do ar.
    """

    def __init__(self, endpoint_url: str, access_key: str | None, secret_key: str | None, bucket: str):
        import boto3
        from botocore.config import Config

        self._bucket = bucket
        self._bucket_ready = False
        self._lock = threading.Lock()
        self._client = boto3.client(
            "s3",
            endpoint_url=endpoint_url,
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key,
            region_name=os.getenv("S3_REGION", "us-east-1"),
            config=Config(
                connect_timeout=2,
                read_timeout=10,
                retries={"max_attempts": 1},
                s3={"addressing_style": "path"},
            ),
        )

    def _ensure_bucket(self) -> None:
        if self._bucket_ready:
            return
        from botocore.exceptions import ClientError

        with self._lock:
            if self._bucket_ready:
                return
            try:
                self._client.head_bucket(Bucket=self._bucket)
            except ClientError as exc:
                if _error_code(exc) not in ("404", "NoSuchBucket", "NotFound"):
                    raise
                try:
                    self._client.create_bucket(Bucket=self._bucket)
                except ClientError as create_exc:
                    if _error_code(create_exc) not in ("BucketAlreadyOwnedByYou", "BucketAlreadyExists"):
                        raise
            self._bucket_ready = True

    def put(self, key: str, data: bytes, content_type: str) -> None:
        with _translate_errors():
            self._ensure_bucket()
            self._client.put_object(Bucket=self._bucket, Key=key, Body=data, ContentType=content_type)

    def get(self, key: str) -> StoredObject | None:
        from botocore.exceptions import ClientError

        with _translate_errors():
            self._ensure_bucket()
            try:
                resp = self._client.get_object(Bucket=self._bucket, Key=key)
            except ClientError as exc:
                if _error_code(exc) in ("NoSuchKey", "404", "NotFound"):
                    return None
                raise
            return StoredObject(resp["Body"].read(), resp.get("ContentType") or "application/octet-stream")

    def delete(self, key: str) -> None:
        with _translate_errors():
            self._ensure_bucket()
            self._client.delete_object(Bucket=self._bucket, Key=key)


def _error_code(exc) -> str:
    return str(exc.response.get("Error", {}).get("Code", ""))


class _translate_errors:
    """Converte qualquer erro do boto3/botocore em `StorageUnavailable`."""

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        if exc is None or isinstance(exc, StorageUnavailable):
            return False
        from botocore.exceptions import BotoCoreError, ClientError

        if isinstance(exc, (BotoCoreError, ClientError)):
            logger.warning("armazenamento de objetos indisponivel: %s", exc)
            raise StorageUnavailable(str(exc)) from exc
        return False


_store: ObjectStore | None = None
_store_lock = threading.Lock()


def _build_store_from_env() -> ObjectStore:
    endpoint = os.getenv("S3_ENDPOINT_URL")
    if not endpoint:
        logger.warning("S3_ENDPOINT_URL ausente: armazenamento de objetos indisponivel")
        return UnavailableObjectStore()
    return S3ObjectStore(
        endpoint_url=endpoint,
        access_key=os.getenv("S3_ACCESS_KEY"),
        secret_key=os.getenv("S3_SECRET_KEY"),
        bucket=os.getenv("S3_BUCKET", DEFAULT_BUCKET),
    )


def get_object_store() -> ObjectStore:
    """Dependency FastAPI: o store do processo, criado do env na primeira chamada."""
    global _store
    if _store is None:
        with _store_lock:
            if _store is None:
                _store = _build_store_from_env()
    return _store
