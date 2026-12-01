import asyncio
import io
import os
import sys
import zipfile
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from PIL import Image as PILImage
from starlette.datastructures import Headers, UploadFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server


class Cursor:
    def __init__(self, values):
        self.values = values

    def sort(self, *_args):
        return self

    async def to_list(self, _limit):
        return self.values


class Collection:
    def __init__(self, one=None, many=None):
        self.one = one
        self.many = many or []
        self.updated = None
        self.inserted = None
        self.deleted = []
        self.deleted_many = []

    async def find_one(self, *_args, **_kwargs):
        return self.one

    async def find_one_and_delete(self, *_args, **_kwargs):
        value = self.one
        self.one = None
        return value

    async def count_documents(self, *_args, **_kwargs):
        return 0

    def find(self, *_args, **_kwargs):
        return Cursor(self.many)

    async def insert_one(self, value):
        self.inserted = value

    async def insert_many(self, values):
        self.inserted = values

    async def update_one(self, query, update):
        self.updated = (query, update)
        return SimpleNamespace(modified_count=1)

    async def delete_one(self, query):
        self.deleted.append(query)

    async def delete_many(self, query):
        self.deleted_many.append(query)


def run(coro):
    return asyncio.run(coro)


def test_capsule_upload_validation_accepts_pdf_and_rejects_bad_or_oversized_files():
    assert server.validate_capsule_file("notes.pdf", "application/pdf", b"%PDF-1.7 test") == "document"
    with pytest.raises(HTTPException) as unsupported:
        server.validate_capsule_file("notes.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", b"doc")
    assert unsupported.value.status_code == 400
    with pytest.raises(HTTPException) as oversized:
        server.validate_capsule_file("notes.pdf", "application/pdf", b"%PDF-" + b"x" * server.MAX_CAPSULE_UPLOAD_BYTES)
    assert oversized.value.status_code == 413

    image_bytes = io.BytesIO()
    PILImage.new("RGB", (1, 1), color="red").save(image_bytes, format="PNG")
    assert server.validate_capsule_file("image.png", "image/png", image_bytes.getvalue()) == "photo"

def test_image_upload_validation_rejects_fake_image_and_mismatched_extension():
    with pytest.raises(HTTPException) as fake:
        server.validate_image_upload("picture.png", "image/png", b"not an image")
    assert fake.value.status_code == 400
    image_bytes = io.BytesIO()
    PILImage.new("RGB", (1, 1), color="red").save(image_bytes, format="PNG")
    with pytest.raises(HTTPException):
        server.validate_image_upload("picture.jpg", "image/jpeg", image_bytes.getvalue())

def test_upload_reader_stops_at_limit():
    class LimitedFile:
        async def read(self, size):
            assert size == 5
            return b"12345"
    with pytest.raises(HTTPException) as oversized:
        run(server.read_upload_limited(LimitedFile(), 4, "Test file"))
    assert oversized.value.status_code == 413

def test_health_check_reports_missing_or_unavailable_database(monkeypatch):
    monkeypatch.setattr(server, "db_pool", None)
    with pytest.raises(HTTPException) as missing:
        run(server.health())
    assert missing.value.status_code == 503

    class BrokenPool:
        async def fetchval(self, _query):
            raise RuntimeError("connection lost")
    monkeypatch.setattr(server, "db_pool", BrokenPool())
    with pytest.raises(HTTPException) as unavailable:
        run(server.health())
    assert unavailable.value.status_code == 503

    class HealthyPool:
        async def fetchval(self, _query):
            return 1
    monkeypatch.setattr(server, "db_pool", HealthyPool())
    assert run(server.health()) == {"status": "healthy", "database": "connected"}


def test_signup_password_policy():
    with pytest.raises(Exception):
        server.UserCreate(email="not-an-email", password="short", name="Alex")
    account = server.UserCreate(email="Alex@Example.com", password="correct horse battery", name=" Alex ")
    assert account.name == "Alex"

def test_supabase_auth_proxy_maps_email_confirmation_errors(monkeypatch):
    class MockResponse:
        is_success = False
        status_code = 400

        @staticmethod
        def json():
            return {"code": "email_not_confirmed", "message": "Email not confirmed"}

    class MockClient:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def request(self, *_args, **_kwargs):
            return MockResponse()

    monkeypatch.setattr(server.httpx, "AsyncClient", lambda **_kwargs: MockClient())
    monkeypatch.setattr(server, "SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setattr(server, "SUPABASE_ANON_KEY", "publishable-test-key")
    with pytest.raises(HTTPException) as denied:
        run(server.supabase_auth_request("token?grant_type=password", body={"email": "a@example.com"}))
    assert denied.value.status_code == 403


def test_supabase_store_query_compiler_uses_allowlisted_parameterized_columns():
    from supabase_store import SupabaseDatabase

    where, params = SupabaseDatabase.where_clause(
        "time_capsule_items", {"class_id": "class-1", "is_deleted": False, "file_type": {"$in": ["photo", "document"]}}
    )
    assert where == ' WHERE "class_id" = $1 AND "is_deleted" = $2 AND "file_type" IN ($3, $4)'
    assert params == ["class-1", False, "photo", "document"]
    with pytest.raises(ValueError):
        SupabaseDatabase.where_clause("users", {"email; DROP TABLE users": "x"})


def test_upload_route_accepts_valid_pdf_at_limit(monkeypatch):
    items = Collection()
    monkeypatch.setattr(server, "db", SimpleNamespace(
        class_memberships=Collection(one={"class_id": "c1", "user_id": "u1"}),
        time_capsule_items=items
    ))
    monkeypatch.setattr(server, "put_object", lambda *_args: {"path": "stored.pdf"})
    file = UploadFile(
        filename="notes.pdf", file=io.BytesIO(b"%PDF-" + b"x" * (server.MAX_CAPSULE_UPLOAD_BYTES - 5)),
        headers=Headers({"content-type": "application/pdf"})
    )
    result = run(server.upload_to_capsule("c1", file, "caption", {"user_id": "u1", "name": "Alex"}))
    assert result.file_type == "document"
    assert items.inserted["storage_path"] == "stored.pdf"


def test_profile_is_not_visible_to_non_classmate(monkeypatch):
    monkeypatch.setattr(server, "db", SimpleNamespace(
        users=Collection(one={"user_id": "target", "name": "Target"}),
        class_memberships=Collection()
    ))
    with pytest.raises(HTTPException) as denied:
        run(server.get_profile("target", {"user_id": "stranger"}))
    assert denied.value.status_code == 403


def test_file_is_not_served_to_nonmember(monkeypatch):
    monkeypatch.setattr(server, "db", SimpleNamespace(
        time_capsule_items=Collection(one={"class_id": "c1"}),
        class_memberships=Collection()
    ))
    with pytest.raises(HTTPException) as denied:
        run(server.serve_file("archive/file.jpg", {"user_id": "stranger"}))
    assert denied.value.status_code == 403


def test_board_is_not_visible_to_non_classmate(monkeypatch):
    monkeypatch.setattr(server, "db", SimpleNamespace(
        users=Collection(one={"user_id": "owner", "name": "Owner"}),
        class_memberships=Collection()
    ))
    with pytest.raises(HTTPException) as denied:
        run(server.get_board("owner", {"user_id": "stranger"}))
    assert denied.value.status_code == 403


def test_capsule_item_delete_is_limited_to_uploader(monkeypatch):
    monkeypatch.setattr(server, "db", SimpleNamespace(
        time_capsule_items=Collection(one={"uploaded_by": "owner", "storage_path": "private/path"})
    ))
    monkeypatch.setattr(server, "delete_object", lambda _path: pytest.fail("must not delete another user's file"))
    with pytest.raises(HTTPException) as denied:
        run(server.delete_capsule_item("c1", "item1", {"user_id": "other"}))
    assert denied.value.status_code == 403


def test_export_contains_original_files_and_metadata(monkeypatch):
    items = [{
        "item_id": "i1", "storage_path": "store/a.jpg", "original_filename": "a.jpg",
        "caption": "The reunion", "uploader_name": "Alex", "created_at": "2026-01-01", "file_type": "photo"
    }]
    monkeypatch.setattr(server, "db", SimpleNamespace(
        class_memberships=Collection(one={"user_id": "u1"}),
        classes=Collection(one={"name": "Class of 2006", "school_name": "Lincoln", "graduation_year": 2006}),
        time_capsule_items=Collection(many=items)
    ))
    monkeypatch.setattr(server, "get_object", lambda _path: (b"image-bytes", "image/jpeg"))
    response = run(server.export_capsule("c1", {"user_id": "u1"}))
    with zipfile.ZipFile(io.BytesIO(response.body)) as archive:
        assert archive.read("memories/i1-a.jpg") == b"image-bytes"
        index = archive.read("archive-index.json").decode("utf-8")
        assert '"caption": "The reunion"' in index
        assert '"contributor": "Alex"' in index
