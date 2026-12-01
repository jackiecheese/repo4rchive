"""Compatibility adapter for the app's existing Mongo-shaped route queries.

Each logical collection maps to an existing, typed Supabase Postgres table.
This keeps the HTTP/API surface stable while Supabase Auth and Postgres replace
the former self-managed account and MongoDB layers.
"""

import asyncio
import json
from datetime import datetime
from types import SimpleNamespace
from typing import Any, Optional

import asyncpg
from pymongo.errors import DuplicateKeyError


TABLES = {
    "users": ("users", "user_id"),
    "profiles": ("profiles", "user_id"),
    "classes": ("classes", "class_id"),
    "class_memberships": ("class_memberships", "membership_id"),
    "time_capsule_items": ("capsule_items", "item_id"),
    "postits": ("board_postits", "postit_id"),
    "board_photos": ("board_photos", "photo_id"),
    "senior_quotes": ("senior_quotes", "quote_id"),
    "reports": ("reports", "report_id"),
    "user_sessions": ("user_sessions", "id"),
}

COLUMNS = {
    "users": {"user_id", "email", "name", "password_hash", "picture", "google_id", "created_at"},
    "profiles": {
        "user_id", "spotify_url", "favorite_movie", "ten_year_vision", "future_self_message",
        "favorite_memory", "dream_job", "life_motto", "biggest_achievement", "advice_to_freshmen",
        "bucket_list_item", "song_of_my_life", "instagram", "twitter", "tiktok", "snapchat", "linkedin",
        "theme_preset", "bg_color_1", "bg_color_2", "bg_color_3", "accent_color", "accent_color_2",
        "text_color", "section_bg", "profile_photo_path", "voice_memo_path", "voice_updated_at",
        "photo_updated_at", "updated_at",
    },
    "classes": {"class_id", "name", "graduation_year", "school_name", "description", "join_code", "created_by", "created_at"},
    "class_memberships": {"membership_id", "class_id", "user_id", "joined_at"},
    "time_capsule_items": {"item_id", "class_id", "uploaded_by", "uploader_name", "file_type", "original_filename", "storage_path", "content_type", "caption", "is_deleted", "deleted_reason", "created_at", "deleted_at"},
    "postits": {"postit_id", "board_owner_id", "author_id", "author_name", "message", "color", "is_deleted", "deleted_reason", "created_at"},
    "board_photos": {"photo_id", "board_owner_id", "author_id", "author_name", "storage_path", "content_type", "back_note", "is_deleted", "deleted_reason", "created_at"},
    "senior_quotes": {"quote_id", "class_id", "user_id", "user_name", "quote", "photo_path", "is_deleted", "deleted_reason", "created_at", "updated_at"},
    "reports": {"report_id", "item_type", "item_id", "reporter_id", "reporter_name", "reason", "created_at"},
    "user_sessions": {"id", "user_id", "session_token", "expires_at", "created_at"},
}

_MISSING = object()


def _get(document: dict, key: str) -> Any:
    value: Any = document
    for part in key.split("."):
        if not isinstance(value, dict) or part not in value:
            return _MISSING
        value = value[part]
    return value


def _date_value(value: Any) -> Any:
    if isinstance(value, str):
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            pass
    return value


def _matches(document: dict, query: dict) -> bool:
    for key, expected in query.items():
        if key == "$or":
            if not any(_matches(document, clause) for clause in expected):
                return False
            continue
        if key == "$and":
            if not all(_matches(document, clause) for clause in expected):
                return False
            continue
        actual = _get(document, key)
        if isinstance(expected, dict) and any(op.startswith("$") for op in expected):
            for op, operand in expected.items():
                left, right = _date_value(actual), _date_value(operand)
                if op == "$exists" and ((actual is not _MISSING) != bool(operand)):
                    return False
                if op == "$in" and (actual is _MISSING or actual not in operand):
                    return False
                if op == "$ne" and actual == operand:
                    return False
                if op == "$gt" and (actual is _MISSING or left <= right):
                    return False
                if op == "$gte" and (actual is _MISSING or left < right):
                    return False
                if op == "$lt" and (actual is _MISSING or left >= right):
                    return False
                if op == "$lte" and (actual is _MISSING or left > right):
                    return False
        elif actual is _MISSING or actual != expected:
            return False
    return True


def _project(document: dict, projection: Optional[dict]) -> dict:
    if not projection:
        return document
    includes = [key for key, include in projection.items() if include and key != "_id"]
    if includes:
        return {key: document[key] for key in includes if key in document}
    return {key: value for key, value in document.items() if projection.get(key, 1)}


class DocumentCursor:
    def __init__(self, collection: "DocumentCollection", query: dict, projection: Optional[dict]):
        self.collection, self.query, self.projection = collection, query, projection
        self.sort_field, self.sort_order = None, 1

    def sort(self, field: str, order: int = 1):
        self.sort_field, self.sort_order = field, order
        return self

    async def to_list(self, length: Optional[int] = None):
        rows = await self.collection._all(self.query)
        if self.sort_field:
            rows.sort(key=lambda row: _get(row, self.sort_field) if _get(row, self.sort_field) is not _MISSING else "", reverse=self.sort_order < 0)
        if length is not None:
            rows = rows[:length]
        return [_project(row, self.projection) for row in rows]

    def __aiter__(self):
        async def iterator():
            for row in await self.to_list():
                yield row
        return iterator()


class DocumentCollection:
    def __init__(self, database: "SupabaseDatabase", collection: str):
        self.database, self.collection = database, collection
        try:
            self.table, self.primary_key = TABLES[collection]
        except KeyError as exc:
            raise AttributeError(f"No Supabase table mapping for {collection}") from exc

    async def _all(self, query: Optional[dict] = None) -> list[dict]:
        where, params = self.database.where_clause(self.collection, query or {})
        rows = await self.database.pool.fetch(
            f"SELECT to_jsonb(t) AS data FROM public.{self.table} t{where}", *params
        )
        result = []
        for row in rows:
            data = row["data"]
            if isinstance(data, str):
                data = json.loads(data)
            result.append(data)
        return result

    async def find_one(self, query: Optional[dict] = None, projection: Optional[dict] = None):
        rows = await self._all(query)
        if rows:
            return _project(rows[0], projection)
        return None

    def find(self, query: Optional[dict] = None, projection: Optional[dict] = None):
        return DocumentCursor(self, query or {}, projection)

    async def count_documents(self, query: Optional[dict] = None):
        where, params = self.database.where_clause(self.collection, query or {})
        return await self.database.pool.fetchval(
            f"SELECT count(*) FROM public.{self.table}{where}", *params
        )

    async def insert_one(self, document: dict):
        return await self._insert(document)

    async def insert_many(self, documents: list[dict]):
        for document in documents:
            await self._insert(document)

    async def _insert(self, document: dict):
        allowed = COLUMNS[self.collection]
        invalid = set(document) - allowed - {"_id"}
        if invalid:
            raise ValueError(f"Unsupported columns for {self.table}: {', '.join(sorted(invalid))}")
        values = {key: value for key, value in document.items() if key != "_id"}
        if self.primary_key == "id" and self.primary_key not in values:
            values.pop(self.primary_key, None)
        columns = list(values)
        if not columns:
            raise ValueError("Cannot insert an empty document")
        names = ", ".join(columns)
        placeholders = ", ".join(f"${index}" for index in range(1, len(columns) + 1))
        try:
            await self.database.pool.execute(
                f"INSERT INTO public.{self.table} ({names}) VALUES ({placeholders})",
                *[self.database.db_value(key, values[key]) for key in columns],
            )
        except asyncpg.UniqueViolationError as exc:
            raise DuplicateKeyError(str(exc)) from exc

    async def update_one(self, query: dict, update: dict, upsert: bool = False):
        async with self.database.lock:
            rows = await self._all(query)
            target = rows[0] if rows else None
            changes = {}
            for operator, fields in update.items():
                if operator == "$set" or (operator == "$setOnInsert" and target is None):
                    changes.update(fields)
                elif operator == "$unset":
                    changes.update({field: None for field in fields})
            if target:
                assignments = []
                args = []
                for key, value in changes.items():
                    if "." in key:
                        raise ValueError("Nested updates are not supported by the relational adapter")
                    if key not in COLUMNS[self.collection]:
                        raise ValueError(f"Unsupported column for {self.table}: {key}")
                    assignments.append(f"{key} = ${len(args) + 1}")
                    args.append(self.database.db_value(key, value))
                if assignments:
                    args.append(target[self.primary_key])
                    status = await self.database.pool.execute(
                        f"UPDATE public.{self.table} SET {', '.join(assignments)} WHERE {self.primary_key} = ${len(args)}",
                        *args,
                    )
                    modified = int(status.rsplit(" ", 1)[-1])
                else:
                    modified = 0
                return SimpleNamespace(matched_count=1, modified_count=modified, upserted_id=None)
            if upsert:
                seed = {key: value for key, value in query.items() if not key.startswith("$") and not isinstance(value, dict)}
                seed.update({key: value for key, value in changes.items() if key != self.primary_key or key not in seed})
                await self._insert(seed)
                return SimpleNamespace(matched_count=0, modified_count=0, upserted_id=seed.get(self.primary_key))
            return SimpleNamespace(matched_count=0, modified_count=0, upserted_id=None)

    async def delete_one(self, query: dict):
        await self._delete(query, one=True)

    async def delete_many(self, query: dict):
        await self._delete(query, one=False)

    async def _delete(self, query: dict, one: bool):
        async with self.database.lock:
            where, params = self.database.where_clause(self.collection, query)
            if one:
                await self.database.pool.execute(
                    f"DELETE FROM public.{self.table} WHERE {self.primary_key} = "
                    f"(SELECT {self.primary_key} FROM public.{self.table}{where} LIMIT 1)",
                    *params,
                )
            else:
                await self.database.pool.execute(f"DELETE FROM public.{self.table}{where}", *params)

    async def find_one_and_delete(self, query: dict, **_kwargs):
        async with self.database.lock:
            row = await self.find_one(query)
            if row:
                await self.database.pool.execute(
                    f"DELETE FROM public.{self.table} WHERE {self.primary_key} = $1",
                    row[self.primary_key],
                )
            return row

    async def create_index(self, *_args, **_kwargs):
        return None


class SupabaseDatabase:
    _timestamp_columns = {"created_at", "updated_at", "joined_at", "expires_at", "voice_updated_at", "photo_updated_at"}

    def __init__(self, pool: asyncpg.Pool):
        self.pool = pool
        self.lock = asyncio.Lock()

    @classmethod
    def where_clause(cls, collection: str, query: dict):
        """Build a parameterized WHERE clause from the supported Mongo-like filters."""
        allowed = COLUMNS[collection]
        params = []

        def bind(column, value):
            params.append(cls.db_value(column, value))
            return f"${len(params)}"

        def compile_query(filters):
            parts = []
            for key, expected in filters.items():
                if key in ("$or", "$and"):
                    if not isinstance(expected, list) or not expected:
                        parts.append("FALSE" if key == "$or" else "TRUE")
                        continue
                    joiner = " OR " if key == "$or" else " AND "
                    parts.append("(" + joiner.join(compile_query(clause) for clause in expected) + ")")
                    continue
                if key not in allowed:
                    raise ValueError(f"Unsupported query column for {collection}: {key}")
                column = f'"{key}"'
                if isinstance(expected, dict) and any(op.startswith("$") for op in expected):
                    for operator, value in expected.items():
                        if operator == "$exists":
                            # Relational rows have every declared column; null is still present.
                            if not value:
                                parts.append("FALSE")
                        elif operator == "$in":
                            values = list(value)
                            if values:
                                placeholders = ", ".join(bind(key, item) for item in values)
                                parts.append(f"{column} IN ({placeholders})")
                            else:
                                parts.append("FALSE")
                        elif operator == "$ne":
                            parts.append(f"{column} IS DISTINCT FROM {bind(key, value)}")
                        elif operator in {"$gt", "$gte", "$lt", "$lte"}:
                            sql_operator = {"$gt": ">", "$gte": ">=", "$lt": "<", "$lte": "<="}[operator]
                            parts.append(f"{column} {sql_operator} {bind(key, value)}")
                        else:
                            raise ValueError(f"Unsupported query operator: {operator}")
                elif expected is None:
                    parts.append(f"{column} IS NULL")
                else:
                    parts.append(f"{column} = {bind(key, expected)}")
            return " AND ".join(parts) if parts else "TRUE"

        compiled = compile_query(query)
        return (f" WHERE {compiled}" if compiled != "TRUE" else ""), params

    def __getattr__(self, name: str) -> DocumentCollection:
        if name.startswith("_"):
            raise AttributeError(name)
        return DocumentCollection(self, name)

    @classmethod
    def db_value(cls, column: str, value: Any) -> Any:
        if column in cls._timestamp_columns and isinstance(value, str):
            try:
                return datetime.fromisoformat(value.replace("Z", "+00:00"))
            except ValueError:
                return value
        return value
