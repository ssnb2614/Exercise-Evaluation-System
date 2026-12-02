from datetime import datetime, timezone
import json
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from ..database import get_db
from ..models import (
    ChecklistItem,
    ExerciseProject,
    ParticipatingUnit,
    Scene,
    SceneGroupReadiness,
    StaffMember,
)
from ..schemas import (
    ActivityLogOut,
    ChecklistBatchCreate,
    ChecklistCreate,
    ChecklistOut,
    ChecklistUpdate,
    ReadinessOut,
    ReadinessUpdate,
    SceneCreate,
    SceneOut,
    SceneStatusAction,
    SceneUpdate,
    StaffCreate,
    StaffOut,
    StaffUpdate,
    UnitCreate,
    UnitOut,
    UnitUpdate,
)
from ..services import (
    ensure_readiness_for_scene,
    ensure_readiness_for_unit,
    record_activity,
)
from ..ws import room_manager

router = APIRouter(prefix="/api", tags=["setup"])

READINESS_LABEL = {
    "not_ready": "未就緒",
    "preparing": "準備中",
    "ready": "已就緒",
    "issue": "異常狀況",
}
CHECKLIST_LABEL = {
    "pending": "未完成",
    "in_progress": "進行中",
    "completed": "已完成",
    "issue": "異常",
}
SCENE_LABEL = {
    "pending": "待命",
    "in_progress": "進行中",
    "completed": "已完成",
}


# --- Participating Units ---
@router.post("/projects/{project_id}/units", response_model=UnitOut, status_code=201)
async def create_unit(project_id: int, payload: UnitCreate, db: AsyncSession = Depends(get_db)):
    project = await db.get(ExerciseProject, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="找不到演習專案")

    max_order = (
        await db.execute(
            select(func.coalesce(func.max(ParticipatingUnit.sort_order), 0)).where(
                ParticipatingUnit.project_id == project_id
            )
        )
    ).scalar() or 0

    is_ctrl = bool(payload.group_type == "white" and payload.is_control_group)
    unit = ParticipatingUnit(
        project_id=project_id,
        name=payload.name.strip(),
        code=payload.code.strip().upper(),
        group_type=payload.group_type,
        is_control_group=is_ctrl,
        contact_name=payload.contact_name.strip(),
        controller_ids_json=json.dumps([] if is_ctrl else (payload.controller_ids or [])),
        color_tag=payload.color_tag.strip() or "#1e40af",
        notes=payload.notes.strip(),
        sort_order=payload.sort_order if payload.sort_order > 0 else max_order + 1,
    )
    db.add(unit)
    await db.flush()
    await ensure_readiness_for_unit(db, project_id, unit.id)
    activity = await record_activity(
        db,
        project_id,
        payload.actor_name,
        payload.actor_role,
        "unit.created",
        f"新增演習編組「{unit.name}」",
    )
    await db.commit()
    await db.refresh(unit)

    out = UnitOut.model_validate(unit)
    out.controller_ids = [] if is_ctrl else list(payload.controller_ids or [])
    await room_manager.broadcast(
        project_id,
        "setup.updated",
        {
            "entity": "unit",
            "action": "created",
            "unit": out.model_dump(mode="json"),
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return out


@router.patch("/units/{unit_id}", response_model=UnitOut)
async def update_unit(unit_id: int, payload: UnitUpdate, db: AsyncSession = Depends(get_db)):
    unit = await db.get(ParticipatingUnit, unit_id)
    if not unit:
        raise HTTPException(status_code=404, detail="找不到演習編組")

    fields = payload.model_dump(exclude_unset=True, exclude={"actor_name", "actor_role"})
    for key, val in fields.items():
        if key == "controller_ids":
            unit.controller_ids_json = json.dumps(val or [])
        elif key == "code" and isinstance(val, str):
            setattr(unit, key, val.strip().upper())
        elif isinstance(val, str):
            setattr(unit, key, val.strip())
        else:
            setattr(unit, key, val)
    if unit.group_type != "white":
        unit.is_control_group = False
    if unit.group_type == "white" and unit.is_control_group:
        unit.controller_ids_json = "[]"

    activity = await record_activity(
        db,
        unit.project_id,
        payload.actor_name,
        payload.actor_role,
        "unit.updated",
        f"更新參演單位「{unit.name}」",
    )
    await db.commit()
    await db.refresh(unit)
    out = UnitOut.model_validate(unit)
    try:
        out.controller_ids = json.loads(unit.controller_ids_json or "[]")
    except Exception:
        out.controller_ids = []
    await room_manager.broadcast(
        unit.project_id,
        "setup.updated",
        {
            "entity": "unit",
            "action": "updated",
            "unit": out.model_dump(mode="json"),
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return out


@router.delete("/units/{unit_id}", status_code=204)
async def delete_unit(unit_id: int, db: AsyncSession = Depends(get_db)):
    unit = await db.get(ParticipatingUnit, unit_id)
    if not unit:
        raise HTTPException(status_code=404, detail="找不到參演單位")
    project_id = unit.project_id
    name = unit.name
    await db.delete(unit)
    activity = await record_activity(
        db, project_id, "總場控", "chief_controller", "unit.deleted", f"刪除參演單位「{name}」"
    )
    await db.commit()
    await room_manager.broadcast(
        project_id,
        "setup.updated",
        {
            "entity": "unit",
            "action": "deleted",
            "unit_id": unit_id,
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return Response(status_code=204)


# --- Staff Members ---
@router.post("/projects/{project_id}/staff", response_model=StaffOut, status_code=201)
async def create_staff(project_id: int, payload: StaffCreate, db: AsyncSession = Depends(get_db)):
    project = await db.get(ExerciseProject, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="找不到演習專案")

    member = StaffMember(
        project_id=project_id,
        unit_id=payload.unit_id,
        name=payload.name.strip(),
        role=payload.role,
        phone=payload.phone.strip(),
        radio_channel=payload.radio_channel.strip(),
        notes=payload.notes.strip(),
    )
    db.add(member)
    await db.flush()
    activity = await record_activity(
        db,
        project_id,
        payload.actor_name,
        payload.actor_role,
        "staff.created",
        f"新增工作人員「{member.name}」",
    )
    await db.commit()
    await db.refresh(member)
    out = StaffOut.model_validate(member)
    await room_manager.broadcast(
        project_id,
        "setup.updated",
        {
            "entity": "staff",
            "action": "created",
            "staff": out.model_dump(mode="json"),
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return out


@router.patch("/staff/{staff_id}", response_model=StaffOut)
async def update_staff(staff_id: int, payload: StaffUpdate, db: AsyncSession = Depends(get_db)):
    member = await db.get(StaffMember, staff_id)
    if not member:
        raise HTTPException(status_code=404, detail="找不到工作人員")

    fields = payload.model_dump(exclude_unset=True, exclude={"actor_name", "actor_role"})
    for key, val in fields.items():
        setattr(member, key, val.strip() if isinstance(val, str) else val)

    activity = await record_activity(
        db,
        member.project_id,
        payload.actor_name,
        payload.actor_role,
        "staff.updated",
        f"更新工作人員「{member.name}」",
    )
    await db.commit()
    await db.refresh(member)
    out = StaffOut.model_validate(member)
    await room_manager.broadcast(
        member.project_id,
        "setup.updated",
        {
            "entity": "staff",
            "action": "updated",
            "staff": out.model_dump(mode="json"),
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return out


@router.delete("/staff/{staff_id}", status_code=204)
async def delete_staff(staff_id: int, db: AsyncSession = Depends(get_db)):
    member = await db.get(StaffMember, staff_id)
    if not member:
        raise HTTPException(status_code=404, detail="找不到工作人員")
    project_id = member.project_id
    name = member.name
    await db.delete(member)
    activity = await record_activity(
        db, project_id, "總場控", "chief_controller", "staff.deleted", f"移除工作人員「{name}」"
    )
    await db.commit()
    await room_manager.broadcast(
        project_id,
        "setup.updated",
        {
            "entity": "staff",
            "action": "deleted",
            "staff_id": staff_id,
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return Response(status_code=204)


# --- Scenes ---
async def _load_scene_out(db: AsyncSession, scene_id: int) -> SceneOut:
    stmt = (
        select(Scene)
        .where(Scene.id == scene_id)
        .options(
            selectinload(Scene.readiness_records),
            selectinload(Scene.checklist_items),
        )
        .execution_options(populate_existing=True)
    )
    sc = (await db.execute(stmt)).scalar_one()
    try:
        p_unit_ids = json.loads(sc.participating_unit_ids_json or "[]")
    except Exception:
        p_unit_ids = []
    return SceneOut(
        id=sc.id,
        project_id=sc.project_id,
        sort_order=sc.sort_order,
        title=sc.title,
        planned_start=sc.planned_start,
        planned_end=sc.planned_end,
        actual_start=sc.actual_start,
        actual_end=sc.actual_end,
        status=sc.status,
        participating_unit_ids=p_unit_ids,
        description=sc.description,
        readiness_records=[ReadinessOut.model_validate(r) for r in sc.readiness_records],
        checklist_items=[ChecklistOut.model_validate(c) for c in sc.checklist_items],
    )


@router.post("/projects/{project_id}/scenes", response_model=SceneOut, status_code=201)
async def create_scene(project_id: int, payload: SceneCreate, db: AsyncSession = Depends(get_db)):
    project = await db.get(ExerciseProject, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="找不到演習專案")

    max_order = (
        await db.execute(
            select(func.coalesce(func.max(Scene.sort_order), 0)).where(Scene.project_id == project_id)
        )
    ).scalar() or 0

    scene = Scene(
        project_id=project_id,
        sort_order=payload.sort_order if payload.sort_order is not None else max_order + 1,
        title=payload.title.strip(),
        planned_start=payload.planned_start.strip(),
        planned_end=payload.planned_end.strip(),
        participating_unit_ids_json=json.dumps(payload.participating_unit_ids or []),
        description=payload.description.strip(),
        status="pending",
    )
    db.add(scene)
    await db.flush()
    await ensure_readiness_for_scene(db, project_id, scene.id)
    activity = await record_activity(
        db,
        project_id,
        payload.actor_name,
        payload.actor_role,
        "scene.created",
        f"新增演習場景「{scene.title}」",
    )
    await db.commit()
    out = await _load_scene_out(db, scene.id)
    await room_manager.broadcast(
        project_id,
        "scene.updated",
        {
            "action": "created",
            "scene": out.model_dump(mode="json"),
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return out


@router.patch("/scenes/{scene_id}", response_model=SceneOut)
async def update_scene(scene_id: int, payload: SceneUpdate, db: AsyncSession = Depends(get_db)):
    scene = await db.get(Scene, scene_id)
    if not scene:
        raise HTTPException(status_code=404, detail="找不到場景")

    fields = payload.model_dump(exclude_unset=True, exclude={"actor_name", "actor_role"})
    for key, val in fields.items():
        if key == "participating_unit_ids":
            scene.participating_unit_ids_json = json.dumps(val or [])
        elif isinstance(val, str):
            setattr(scene, key, val.strip())
        else:
            setattr(scene, key, val)

    activity = await record_activity(
        db,
        scene.project_id,
        payload.actor_name,
        payload.actor_role,
        "scene.updated",
        f"更新場景設定「{scene.title}」",
    )
    await db.commit()
    out = await _load_scene_out(db, scene.id)
    await room_manager.broadcast(
        scene.project_id,
        "scene.updated",
        {
            "action": "updated",
            "scene": out.model_dump(mode="json"),
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return out


@router.post("/scenes/{scene_id}/status", response_model=SceneOut)
async def change_scene_status(
    scene_id: int, payload: SceneStatusAction, db: AsyncSession = Depends(get_db)
):
    scene = await db.get(Scene, scene_id)
    if not scene:
        raise HTTPException(status_code=404, detail="找不到場景")

    now = datetime.now(timezone.utc)
    scene.status = payload.status
    if payload.status == "in_progress":
        if not scene.actual_start:
            scene.actual_start = now
        scene.actual_end = None
        project = await db.get(ExerciseProject, scene.project_id)
        if project and project.status == "draft":
            project.status = "active"
    elif payload.status == "completed":
        if not scene.actual_start:
            scene.actual_start = now
        scene.actual_end = now
    elif payload.status == "pending":
        scene.actual_start = None
        scene.actual_end = None

    activity = await record_activity(
        db,
        scene.project_id,
        payload.actor_name,
        payload.actor_role,
        f"scene.{payload.status}",
        f"將場景「{scene.title}」切換為【{SCENE_LABEL.get(payload.status, payload.status)}】",
        {"scene_id": scene.id, "status": payload.status},
    )
    await db.commit()
    out = await _load_scene_out(db, scene.id)
    await room_manager.broadcast(
        scene.project_id,
        "scene.updated",
        {
            "action": "status_changed",
            "scene": out.model_dump(mode="json"),
            "actor_name": payload.actor_name,
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return out


@router.delete("/scenes/{scene_id}", status_code=204)
async def delete_scene(scene_id: int, db: AsyncSession = Depends(get_db)):
    scene = await db.get(Scene, scene_id)
    if not scene:
        raise HTTPException(status_code=404, detail="找不到場景")
    project_id = scene.project_id
    title = scene.title
    await db.delete(scene)
    activity = await record_activity(
        db, project_id, "總場控", "chief_controller", "scene.deleted", f"刪除場景「{title}」"
    )
    await db.commit()
    await room_manager.broadcast(
        project_id,
        "scene.updated",
        {
            "action": "deleted",
            "scene_id": scene_id,
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return Response(status_code=204)


# --- Scene Group Readiness ---
@router.put("/scenes/{scene_id}/readiness/{unit_id}", response_model=ReadinessOut)
async def upsert_readiness(
    scene_id: int,
    unit_id: int,
    payload: ReadinessUpdate,
    db: AsyncSession = Depends(get_db),
):
    scene = await db.get(Scene, scene_id)
    unit = await db.get(ParticipatingUnit, unit_id)
    if not scene or not unit or scene.project_id != unit.project_id:
        raise HTTPException(status_code=404, detail="找不到對應的場景或參演單位")

    stmt = select(SceneGroupReadiness).where(
        SceneGroupReadiness.scene_id == scene_id,
        SceneGroupReadiness.unit_id == unit_id,
    )
    record = (await db.execute(stmt)).scalar_one_or_none()
    now = datetime.now(timezone.utc)
    if not record:
        record = SceneGroupReadiness(
            scene_id=scene_id,
            unit_id=unit_id,
            status=payload.status,
            note=(payload.note or "").strip(),
            updated_by=payload.actor_name,
            updated_at=now,
        )
        db.add(record)
    else:
        record.status = payload.status
        if payload.note is not None:
            record.note = payload.note.strip()
        record.updated_by = payload.actor_name
        record.updated_at = now

    await db.flush()
    action_type = "readiness.issue" if payload.status == "issue" else "readiness.updated"
    summary = f"回報【{unit.name}】在「{scene.title}」為【{READINESS_LABEL.get(payload.status, payload.status)}】"
    if record.note:
        summary += f"（{record.note[:40]}）"

    activity = await record_activity(
        db,
        scene.project_id,
        payload.actor_name,
        payload.actor_role,
        action_type,
        summary,
        {"scene_id": scene_id, "unit_id": unit_id, "status": payload.status, "note": record.note},
    )
    await db.commit()
    await db.refresh(record)

    out = ReadinessOut.model_validate(record)
    await room_manager.broadcast(
        scene.project_id,
        "readiness.updated",
        {
            "scene_id": scene_id,
            "unit_id": unit_id,
            "readiness": out.model_dump(mode="json"),
            "actor_name": payload.actor_name,
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return out


# --- Checklist Items ---
@router.post("/scenes/{scene_id}/checklists", response_model=ChecklistOut, status_code=201)
async def create_checklist_item(
    scene_id: int, payload: ChecklistCreate, db: AsyncSession = Depends(get_db)
):
    scene = await db.get(Scene, scene_id)
    if not scene:
        raise HTTPException(status_code=404, detail="找不到場景")

    max_order = (
        await db.execute(
            select(func.coalesce(func.max(ChecklistItem.sort_order), 0)).where(
                ChecklistItem.scene_id == scene_id
            )
        )
    ).scalar() or 0

    item = ChecklistItem(
        scene_id=scene_id,
        unit_id=payload.unit_id,
        sort_order=payload.sort_order if payload.sort_order is not None else max_order + 1,
        title=payload.title.strip(),
        is_critical=payload.is_critical,
        note=payload.note.strip(),
        status="pending",
    )
    db.add(item)
    await db.flush()
    activity = await record_activity(
        db,
        scene.project_id,
        payload.actor_name,
        payload.actor_role,
        "checklist.created",
        f"新增檢核項目「{item.title}」",
        {"scene_id": scene_id, "item_id": item.id},
    )
    await db.commit()
    await db.refresh(item)
    out = ChecklistOut.model_validate(item)
    await room_manager.broadcast(
        scene.project_id,
        "checklist.updated",
        {
            "action": "created",
            "scene_id": scene_id,
            "item": out.model_dump(mode="json"),
            "actor_name": payload.actor_name,
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return out


@router.post("/scenes/{scene_id}/checklists/batch", response_model=list[ChecklistOut], status_code=201)
async def batch_create_checklist_items(
    scene_id: int, payload: ChecklistBatchCreate, db: AsyncSession = Depends(get_db)
):
    scene = await db.get(Scene, scene_id)
    if not scene:
        raise HTTPException(status_code=404, detail="找不到場景")

    clean_titles = [t.strip() for t in payload.titles if t.strip()]
    if not clean_titles:
        raise HTTPException(status_code=400, detail="請至少輸入一筆有效的檢核項目")

    max_order = (
        await db.execute(
            select(func.coalesce(func.max(ChecklistItem.sort_order), 0)).where(
                ChecklistItem.scene_id == scene_id
            )
        )
    ).scalar() or 0

    created: list[ChecklistItem] = []
    for idx, title in enumerate(clean_titles):
        item = ChecklistItem(
            scene_id=scene_id,
            unit_id=payload.unit_id,
            sort_order=max_order + idx + 1,
            title=title[:300],
            is_critical=payload.is_critical,
            status="pending",
        )
        db.add(item)
        created.append(item)
    await db.flush()

    activity = await record_activity(
        db,
        scene.project_id,
        payload.actor_name,
        payload.actor_role,
        "checklist.batch_created",
        f"批次新增 {len(created)} 項檢核至「{scene.title}」",
        {"scene_id": scene_id, "count": len(created)},
    )
    await db.commit()
    outs = [ChecklistOut.model_validate(i) for i in created]
    await room_manager.broadcast(
        scene.project_id,
        "checklist.updated",
        {
            "action": "batch_created",
            "scene_id": scene_id,
            "items": [o.model_dump(mode="json") for o in outs],
            "actor_name": payload.actor_name,
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return outs


@router.patch("/checklists/{item_id}", response_model=ChecklistOut)
async def update_checklist_item(
    item_id: int, payload: ChecklistUpdate, db: AsyncSession = Depends(get_db)
):
    item = await db.get(ChecklistItem, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="找不到檢核項目")
    scene = await db.get(Scene, item.scene_id)
    if not scene:
        raise HTTPException(status_code=404, detail="找不到對應場景")

    fields = payload.model_dump(exclude_unset=True, exclude={"actor_name", "actor_role"})
    status_changed = "status" in fields and fields["status"] != item.status

    for key, val in fields.items():
        if isinstance(val, str):
            setattr(item, key, val.strip())
        else:
            setattr(item, key, val)

    if status_changed or "status" in fields:
        if item.status == "pending":
            item.checked_by = ""
            item.checked_at = None
        else:
            item.checked_by = payload.actor_name
            item.checked_at = datetime.now(timezone.utc)

    item.version += 1

    action_type = "checklist.issue" if item.status == "issue" else "checklist.updated"
    summary = f"將「{item.title}」設為【{CHECKLIST_LABEL.get(item.status, item.status)}】"
    if item.note:
        summary += f"（{item.note[:40]}）"

    activity = await record_activity(
        db,
        scene.project_id,
        payload.actor_name,
        payload.actor_role,
        action_type,
        summary,
        {"scene_id": scene.id, "item_id": item.id, "status": item.status, "note": item.note},
    )
    await db.commit()
    await db.refresh(item)
    out = ChecklistOut.model_validate(item)
    await room_manager.broadcast(
        scene.project_id,
        "checklist.updated",
        {
            "action": "updated",
            "scene_id": scene.id,
            "item": out.model_dump(mode="json"),
            "actor_name": payload.actor_name,
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return out


@router.delete("/checklists/{item_id}", status_code=204)
async def delete_checklist_item(item_id: int, db: AsyncSession = Depends(get_db)):
    item = await db.get(ChecklistItem, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="找不到檢核項目")
    scene = await db.get(Scene, item.scene_id)
    project_id = scene.project_id if scene else 0
    scene_id = item.scene_id
    title = item.title
    await db.delete(item)
    activity = None
    if project_id:
        activity = await record_activity(
            db, project_id, "總場控", "chief_controller", "checklist.deleted", f"刪除檢核項目「{title}」"
        )
    await db.commit()
    if project_id and activity:
        await room_manager.broadcast(
            project_id,
            "checklist.updated",
            {
                "action": "deleted",
                "scene_id": scene_id,
                "item_id": item_id,
                "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
            },
        )
    return Response(status_code=204)
