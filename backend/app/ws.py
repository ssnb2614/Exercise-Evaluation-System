from dataclasses import dataclass
from datetime import datetime, timezone
import uuid
from fastapi import WebSocket


@dataclass
class ConnectedClient:
    connection_id: str
    websocket: WebSocket
    actor_name: str
    actor_role: str
    unit_id: int | None
    unit_name: str
    current_view: str
    connected_at: str

    def to_presence_dict(self) -> dict:
        return {
            "connection_id": self.connection_id,
            "actor_name": self.actor_name,
            "actor_role": self.actor_role,
            "unit_id": self.unit_id,
            "unit_name": self.unit_name,
            "current_view": self.current_view,
            "connected_at": self.connected_at,
        }


class ProjectRoomManager:
    """Manages real-time WebSocket rooms isolated by exercise project_id."""

    def __init__(self) -> None:
        self._rooms: dict[int, dict[str, ConnectedClient]] = {}

    async def connect(
        self,
        project_id: int,
        websocket: WebSocket,
        actor_name: str = "訪客教官",
        actor_role: str = "instructor",
        unit_id: int | None = None,
        unit_name: str = "",
        current_view: str = "command",
    ) -> ConnectedClient:
        await websocket.accept()
        client = ConnectedClient(
            connection_id=uuid.uuid4().hex[:12],
            websocket=websocket,
            actor_name=actor_name or "訪客教官",
            actor_role=actor_role or "instructor",
            unit_id=unit_id,
            unit_name=unit_name or "",
            current_view=current_view or "command",
            connected_at=datetime.now(timezone.utc).isoformat(),
        )
        self._rooms.setdefault(project_id, {})[client.connection_id] = client
        await self.broadcast_presence(project_id)
        return client

    async def disconnect(self, project_id: int, connection_id: str) -> None:
        room = self._rooms.get(project_id)
        if not room:
            return
        room.pop(connection_id, None)
        if not room:
            self._rooms.pop(project_id, None)
        else:
            await self.broadcast_presence(project_id)

    async def update_client_meta(
        self,
        project_id: int,
        connection_id: str,
        actor_name: str | None = None,
        actor_role: str | None = None,
        unit_id: int | None = None,
        unit_name: str | None = None,
        current_view: str | None = None,
    ) -> None:
        client = self._rooms.get(project_id, {}).get(connection_id)
        if not client:
            return
        if actor_name is not None:
            client.actor_name = actor_name
        if actor_role is not None:
            client.actor_role = actor_role
        if unit_id is not None:
            client.unit_id = unit_id
        if unit_name is not None:
            client.unit_name = unit_name
        if current_view is not None:
            client.current_view = current_view
        await self.broadcast_presence(project_id)

    def get_online_participants(self, project_id: int) -> list[dict]:
        room = self._rooms.get(project_id, {})
        return [c.to_presence_dict() for c in room.values()]

    async def broadcast_presence(self, project_id: int) -> None:
        await self.broadcast(
            project_id,
            "presence.sync",
            {"online_participants": self.get_online_participants(project_id)},
        )

    async def broadcast(self, project_id: int, event_type: str, payload: dict) -> None:
        room = self._rooms.get(project_id)
        if not room:
            return
        message = {
            "type": event_type,
            "project_id": project_id,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "payload": payload,
        }
        stale_ids: list[str] = []
        for cid, client in list(room.items()):
            try:
                await client.websocket.send_json(message)
            except Exception:
                stale_ids.append(cid)
        for cid in stale_ids:
            room.pop(cid, None)
        if stale_ids and room:
            await self.broadcast_presence(project_id)


room_manager = ProjectRoomManager()
