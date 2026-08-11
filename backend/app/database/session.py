from typing import Dict, Optional

# Lightweight in-memory store for Phase 1.
# This can be replaced later with SQLAlchemy/PostgreSQL.
ARCHITECTURE_STORE: Dict[int, Dict[str, object]] = {}
_NEXT_ID = 1


def create_record(name: str, architecture_json: dict) -> dict:
    global _NEXT_ID
    record = {"id": _NEXT_ID, "name": name, "architecture_json": architecture_json}
    ARCHITECTURE_STORE[_NEXT_ID] = record
    _NEXT_ID += 1
    return record


def get_record(record_id: int) -> Optional[dict]:
    return ARCHITECTURE_STORE.get(record_id)


def list_records() -> list[dict]:
    return list(ARCHITECTURE_STORE.values())
