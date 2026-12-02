from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from ..ws import room_manager

router = APIRouter(tags=["websocket"])


@router.websocket("/ws/projects/{project_id}")
async def project_websocket(
    websocket: WebSocket,
    project_id: int,
    actor_name: str = Query(default="訪客教官"),
    actor_role: str = Query(default="instructor"),
    unit_id: int | None = Query(default=None),
    unit_name: str = Query(default=""),
    view: str = Query(default="command"),
):
    client = await room_manager.connect(
        project_id=project_id,
        websocket=websocket,
        actor_name=actor_name,
        actor_role=actor_role,
        unit_id=unit_id,
        unit_name=unit_name,
        current_view=view,
    )
    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")
            if msg_type == "ping":
                await websocket.send_json({"type": "pong"})
            elif msg_type == "presence.update":
                await room_manager.update_client_meta(
                    project_id=project_id,
                    connection_id=client.connection_id,
                    actor_name=data.get("actor_name"),
                    actor_role=data.get("actor_role"),
                    unit_id=data.get("unit_id"),
                    unit_name=data.get("unit_name"),
                    current_view=data.get("current_view"),
                )
    except WebSocketDisconnect:
        await room_manager.disconnect(project_id, client.connection_id)
    except Exception:
        await room_manager.disconnect(project_id, client.connection_id)
