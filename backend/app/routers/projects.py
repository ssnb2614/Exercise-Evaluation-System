import csv
import io
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from ..database import get_db
from ..models import (
    ChecklistItem,
    ExerciseProject,
    ParticipatingUnit,
    PropItem,
    Scene,
    SceneGroupReadiness,
    StaffMember,
)
from ..schemas import (
    AccessCodeVerifyRequest,
    ActivityLogOut,
    ProjectCloneRequest,
    ProjectCreate,
    ProjectListItem,
    ProjectOut,
    ProjectSnapshot,
    ProjectUpdate,
)
from ..services import build_project_snapshot, record_activity, serialize_prop
from ..ws import room_manager

router = APIRouter(prefix="/api/projects", tags=["projects"])


@router.get("", response_model=list[ProjectListItem])
async def list_projects(db: AsyncSession = Depends(get_db)):
    stmt = (
        select(ExerciseProject)
        .options(
            selectinload(ExerciseProject.units),
            selectinload(ExerciseProject.scenes).selectinload(Scene.checklist_items),
            selectinload(ExerciseProject.scenes).selectinload(Scene.readiness_records),
            selectinload(ExerciseProject.props).selectinload(PropItem.checkouts),
        )
        .order_by(ExerciseProject.created_at.desc(), ExerciseProject.id.desc())
    )
    projects = (await db.execute(stmt)).scalars().all()
    items: list[ProjectListItem] = []
    for p in projects:
        all_checks = [c for s in p.scenes for c in s.checklist_items]
        all_ready = [r for s in p.scenes for r in s.readiness_records]
        props_out = [serialize_prop(pr) for pr in p.props]
        items.append(
            ProjectListItem(
                id=p.id,
                name=p.name,
                start_time=p.start_time,
                end_time=p.end_time,
                location=p.location,
                director=p.director,
                status=p.status,
                requires_access_code=bool(p.access_code.strip() or p.visitor_access_code.strip()),
                description=p.description,
                created_at=p.created_at,
                scene_count=len(p.scenes),
                unit_count=len(p.units),
                checklist_total=len(all_checks),
                checklist_completed=sum(1 for c in all_checks if c.status == "completed"),
                issue_count=sum(1 for c in all_checks if c.status == "issue")
                + sum(1 for r in all_ready if r.status == "issue"),
                props_outstanding=sum(pr.outstanding_quantity for pr in props_out),
            )
        )
    return items


@router.post("", response_model=ProjectOut, status_code=201)
async def create_project(payload: ProjectCreate, db: AsyncSession = Depends(get_db)):
    project = ExerciseProject(
        name=payload.name.strip(),
        start_time=payload.start_time.strip(),
        end_time=payload.end_time.strip(),
        location=payload.location.strip(),
        director=payload.director.strip(),
        status=payload.status,
        access_code=payload.access_code.strip(),
        visitor_access_code=payload.visitor_access_code.strip(),
        description=payload.description.strip(),
    )
    db.add(project)
    await db.flush()
    await record_activity(
        db,
        project.id,
        payload.director.strip() or "總場控",
        "chief_controller",
        "project.created",
        f"建立演習專案「{project.name}」",
    )
    await db.commit()
    await db.refresh(project)
    out = ProjectOut.model_validate(project)
    out.requires_access_code = bool(
        project.access_code.strip() or project.visitor_access_code.strip()
    )
    return out


@router.get("/{project_id}", response_model=ProjectSnapshot)
async def get_project(project_id: int, db: AsyncSession = Depends(get_db)):
    snapshot = await build_project_snapshot(db, project_id)
    if not snapshot:
        raise HTTPException(status_code=404, detail="找不到此演習專案")
    return snapshot


@router.post("/{project_id}/verify-code")
async def verify_access_code(
    project_id: int,
    payload: AccessCodeVerifyRequest,
    db: AsyncSession = Depends(get_db),
):
    project = await db.get(ExerciseProject, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="找不到此演習專案")
    editor_code = project.access_code.strip()
    visitor_code = project.visitor_access_code.strip()
    entered = payload.access_code.strip()
    if not editor_code and not visitor_code:
        return {"verified": True, "access_mode": "editor"}
    if editor_code and entered == editor_code:
        return {"verified": True, "access_mode": "editor"}
    if visitor_code and entered == visitor_code:
        return {"verified": True, "access_mode": "visitor"}
    raise HTTPException(status_code=403, detail="通關密碼不正確，請重新確認")


@router.patch("/{project_id}", response_model=ProjectOut)
async def update_project(
    project_id: int,
    payload: ProjectUpdate,
    db: AsyncSession = Depends(get_db),
):
    project = await db.get(ExerciseProject, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="找不到此演習專案")

    update_fields = payload.model_dump(exclude_unset=True, exclude={"actor_name", "actor_role"})
    for key, val in update_fields.items():
        setattr(project, key, val.strip() if isinstance(val, str) else val)

    activity = await record_activity(
        db,
        project.id,
        payload.actor_name,
        payload.actor_role,
        "project.updated",
        f"更新專案設定「{project.name}」",
        {"fields": list(update_fields.keys())},
    )
    await db.commit()
    await db.refresh(project)
    out = ProjectOut.model_validate(project)
    out.requires_access_code = bool(
        project.access_code.strip() or project.visitor_access_code.strip()
    )

    await room_manager.broadcast(
        project_id,
        "project.updated",
        {
            "project": out.model_dump(mode="json"),
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return out


@router.delete("/{project_id}", status_code=204)
async def delete_project(project_id: int, db: AsyncSession = Depends(get_db)):
    project = await db.get(ExerciseProject, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="找不到此演習專案")
    await db.delete(project)
    await db.commit()
    return Response(status_code=204)


@router.post("/{project_id}/clone", response_model=ProjectOut, status_code=201)
async def clone_project(
    project_id: int,
    payload: ProjectCloneRequest,
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(ExerciseProject)
        .where(ExerciseProject.id == project_id)
        .options(
            selectinload(ExerciseProject.units),
            selectinload(ExerciseProject.staff),
            selectinload(ExerciseProject.scenes).selectinload(Scene.checklist_items),
            selectinload(ExerciseProject.props),
        )
    )
    src = (await db.execute(stmt)).scalar_one_or_none()
    if not src:
        raise HTTPException(status_code=404, detail="找不到來源演習專案")

    new_proj = ExerciseProject(
        name=payload.name.strip(),
        start_time=payload.start_time.strip() or src.start_time,
        end_time=payload.end_time.strip() or src.end_time,
        location=src.location,
        director=payload.director.strip() or src.director,
        status="draft",
        access_code=src.access_code,
        visitor_access_code=src.visitor_access_code,
        description=src.description,
    )
    db.add(new_proj)
    await db.flush()

    unit_id_map: dict[int, int] = {}
    for u in src.units:
        nu = ParticipatingUnit(
            project_id=new_proj.id,
            name=u.name,
            code=u.code,
            contact_name=u.contact_name,
            color_tag=u.color_tag,
            notes=u.notes,
            sort_order=u.sort_order,
        )
        db.add(nu)
        await db.flush()
        unit_id_map[u.id] = nu.id

    for st in src.staff:
        db.add(
            StaffMember(
                project_id=new_proj.id,
                unit_id=unit_id_map.get(st.unit_id) if st.unit_id else None,
                name=st.name,
                role=st.role,
                phone=st.phone,
                radio_channel=st.radio_channel,
                notes=st.notes,
            )
        )

    for sc in src.scenes:
        nsc = Scene(
            project_id=new_proj.id,
            sort_order=sc.sort_order,
            title=sc.title,
            planned_start=sc.planned_start,
            planned_end=sc.planned_end,
            status="pending",
            description=sc.description,
        )
        db.add(nsc)
        await db.flush()

        for new_uid in unit_id_map.values():
            db.add(SceneGroupReadiness(scene_id=nsc.id, unit_id=new_uid, status="not_ready"))

        for ci in sc.checklist_items:
            db.add(
                ChecklistItem(
                    scene_id=nsc.id,
                    unit_id=unit_id_map.get(ci.unit_id) if ci.unit_id else None,
                    sort_order=ci.sort_order,
                    title=ci.title,
                    is_critical=ci.is_critical,
                    status="pending",
                    note="",
                )
            )

    for pr in src.props:
        db.add(
            PropItem(
                project_id=new_proj.id,
                name=pr.name,
                category=pr.category,
                total_quantity=pr.total_quantity,
                storage_location=pr.storage_location,
                notes=pr.notes,
            )
        )

    await record_activity(
        db,
        new_proj.id,
        new_proj.director or "總場控",
        "chief_controller",
        "project.cloned",
        f"從「{src.name}」複製建立新演習專案",
    )
    await db.commit()
    await db.refresh(new_proj)
    out = ProjectOut.model_validate(new_proj)
    out.requires_access_code = bool(new_proj.access_code.strip())
    return out


@router.get("/{project_id}/export.csv")
async def export_project_csv(project_id: int, db: AsyncSession = Depends(get_db)):
    snapshot = await build_project_snapshot(db, project_id)
    if not snapshot:
        raise HTTPException(status_code=404, detail="找不到此演習專案")

    unit_map = {u.id: u.name for u in snapshot.units}
    status_zh = {
        "pending": "未完成",
        "in_progress": "進行中",
        "completed": "已完成",
        "issue": "異常",
        "not_ready": "未就緒",
        "preparing": "準備中",
        "ready": "已就緒",
        "checked_out": "已借出",
        "partial_returned": "部分歸還",
        "returned": "已繳回清點",
        "damaged_or_lost": "損壞/遺失",
    }

    buf = io.StringIO()
    writer = csv.writer(buf)

    writer.writerow(["=== 演習專案基本資訊 ==="])
    writer.writerow(["專案名稱", snapshot.project.name])
    writer.writerow(["演習時間", f"{snapshot.project.start_time} ~ {snapshot.project.end_time}"])
    writer.writerow(["演習地點", snapshot.project.location])
    writer.writerow(["負責人", snapshot.project.director])
    writer.writerow(["檢核完成率", f"{snapshot.metrics.completion_rate}% ({snapshot.metrics.checklist_completed}/{snapshot.metrics.checklist_total})"])
    writer.writerow([])

    writer.writerow(["=== 場景與檢核項目清單 ==="])
    writer.writerow(["場景順序", "場景名稱", "預計開始", "預計結束", "實際開始", "實際結束", "場景狀態", "負責單位", "檢核項目", "關鍵項目", "檢核狀態", "勾選者", "勾選時間", "備註"])
    for sc in snapshot.scenes:
        if not sc.checklist_items:
            writer.writerow([
                sc.sort_order,
                sc.title,
                sc.planned_start,
                sc.planned_end,
                sc.actual_start.isoformat() if sc.actual_start else "",
                sc.actual_end.isoformat() if sc.actual_end else "",
                status_zh.get(sc.status, sc.status),
                "",
                "(無檢核項目)",
                "",
                "",
                "",
                "",
                "",
            ])
        for item in sc.checklist_items:
            writer.writerow([
                sc.sort_order,
                sc.title,
                sc.planned_start,
                sc.planned_end,
                sc.actual_start.isoformat() if sc.actual_start else "",
                sc.actual_end.isoformat() if sc.actual_end else "",
                status_zh.get(sc.status, sc.status),
                unit_map.get(item.unit_id, "全體/未指定") if item.unit_id else "全體/未指定",
                item.title,
                "是" if item.is_critical else "否",
                status_zh.get(item.status, item.status),
                item.checked_by,
                item.checked_at.isoformat() if item.checked_at else "",
                item.note,
            ])
    writer.writerow([])

    writer.writerow(["=== 演習道具借出與繳回清點紀錄 ==="])
    writer.writerow(["道具名稱", "分類", "總數", "剩餘庫存", "借用單位", "借用人", "借出數量", "已歸還數量", "清點狀態", "清點人員", "備註"])
    for prop in snapshot.props:
        if not prop.checkouts:
            writer.writerow([prop.name, prop.category, prop.total_quantity, prop.available_quantity, "", "", 0, 0, "未借出", "", prop.notes])
        for co in prop.checkouts:
            writer.writerow([
                prop.name,
                prop.category,
                prop.total_quantity,
                prop.available_quantity,
                unit_map.get(co.unit_id, "") if co.unit_id else "",
                co.borrower_name,
                co.quantity_out,
                co.quantity_returned,
                status_zh.get(co.status, co.status),
                co.verified_by,
                co.condition_note,
            ])

    # UTF-8 BOM ensures Microsoft Excel opens Traditional Chinese characters cleanly
    csv_bytes = ("\ufeff" + buf.getvalue()).encode("utf-8")
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="exercise-report-{project_id}.csv"'
        },
    )
