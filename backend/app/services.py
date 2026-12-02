from datetime import datetime, timedelta, timezone
import json
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from .models import (
    ActivityLog,
    ChecklistItem,
    ExerciseProject,
    ParticipatingUnit,
    PropCheckout,
    PropItem,
    Scene,
    SceneGroupReadiness,
    StaffMember,
)
from .schemas import (
    ActivityLogOut,
    ChecklistOut,
    OnlineParticipant,
    ProjectOut,
    ProjectSnapshot,
    ProjectSummaryMetrics,
    PropCheckoutOut,
    PropItemOut,
    ReadinessOut,
    SceneOut,
    StaffOut,
    UnitOut,
)
from .ws import room_manager


async def record_activity(
    db: AsyncSession,
    project_id: int,
    actor_name: str,
    actor_role: str,
    action_type: str,
    target_summary: str,
    detail: dict | None = None,
) -> ActivityLog:
    entry = ActivityLog(
        project_id=project_id,
        actor_name=actor_name or "系統",
        actor_role=actor_role or "system",
        action_type=action_type,
        target_summary=target_summary,
        detail_json=json.dumps(detail or {}, ensure_ascii=False),
    )
    db.add(entry)
    await db.flush()
    return entry


def serialize_prop(prop: PropItem) -> PropItemOut:
    checkouts_out = [PropCheckoutOut.model_validate(c) for c in prop.checkouts]
    checked_out_qty = sum(c.quantity_out for c in prop.checkouts)
    returned_qty = sum(c.quantity_returned for c in prop.checkouts)
    outstanding_qty = sum(max(0, c.quantity_out - c.quantity_returned) for c in prop.checkouts)
    available_qty = max(0, prop.total_quantity - outstanding_qty)
    return PropItemOut(
        id=prop.id,
        project_id=prop.project_id,
        name=prop.name,
        category=prop.category,
        total_quantity=prop.total_quantity,
        storage_location=prop.storage_location,
        notes=prop.notes,
        checked_out_quantity=checked_out_qty,
        returned_quantity=returned_qty,
        outstanding_quantity=outstanding_qty,
        available_quantity=available_qty,
        checkouts=checkouts_out,
    )


async def ensure_readiness_for_scene(db: AsyncSession, project_id: int, scene_id: int) -> None:
    units_result = await db.execute(
        select(ParticipatingUnit.id).where(ParticipatingUnit.project_id == project_id)
    )
    unit_ids = [row[0] for row in units_result.all()]
    existing_result = await db.execute(
        select(SceneGroupReadiness.unit_id).where(SceneGroupReadiness.scene_id == scene_id)
    )
    existing_unit_ids = {row[0] for row in existing_result.all()}
    for uid in unit_ids:
        if uid not in existing_unit_ids:
            db.add(SceneGroupReadiness(scene_id=scene_id, unit_id=uid, status="not_ready"))
    await db.flush()


async def ensure_readiness_for_unit(db: AsyncSession, project_id: int, unit_id: int) -> None:
    scenes_result = await db.execute(
        select(Scene.id).where(Scene.project_id == project_id)
    )
    scene_ids = [row[0] for row in scenes_result.all()]
    existing_result = await db.execute(
        select(SceneGroupReadiness.scene_id).where(SceneGroupReadiness.unit_id == unit_id)
    )
    existing_scene_ids = {row[0] for row in existing_result.all()}
    for sid in scene_ids:
        if sid not in existing_scene_ids:
            db.add(SceneGroupReadiness(scene_id=sid, unit_id=unit_id, status="not_ready"))
    await db.flush()


async def build_project_snapshot(db: AsyncSession, project_id: int) -> ProjectSnapshot | None:
    stmt = (
        select(ExerciseProject)
        .where(ExerciseProject.id == project_id)
        .options(
            selectinload(ExerciseProject.units),
            selectinload(ExerciseProject.staff),
            selectinload(ExerciseProject.scenes).selectinload(Scene.readiness_records),
            selectinload(ExerciseProject.scenes).selectinload(Scene.checklist_items),
            selectinload(ExerciseProject.props).selectinload(PropItem.checkouts),
        )
    )
    result = await db.execute(stmt)
    project = result.scalar_one_or_none()
    if not project:
        return None

    act_result = await db.execute(
        select(ActivityLog)
        .where(ActivityLog.project_id == project_id)
        .order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc())
        .limit(80)
    )
    activities = act_result.scalars().all()

    project_out = ProjectOut.model_validate(project)
    project_out.requires_access_code = bool(
        project.access_code.strip() or project.visitor_access_code.strip()
    )

    units_out = []
    for u in project.units:
        uo = UnitOut.model_validate(u)
        try:
            uo.controller_ids = json.loads(u.controller_ids_json or "[]")
        except Exception:
            uo.controller_ids = []
        units_out.append(uo)
    staff_out = [StaffOut.model_validate(s) for s in project.staff]
    scenes_out = []
    for sc in project.scenes:
        try:
            p_unit_ids = json.loads(sc.participating_unit_ids_json or "[]")
        except Exception:
            p_unit_ids = []
        scenes_out.append(
            SceneOut(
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
        )
    props_out = [serialize_prop(p) for p in project.props]
    activities_out = [ActivityLogOut.model_validate(a) for a in activities]
    online_out = [
        OnlineParticipant.model_validate(p)
        for p in room_manager.get_online_participants(project_id)
    ]

    all_checklists = [c for sc in project.scenes for c in sc.checklist_items]
    all_readiness = [r for sc in project.scenes for r in sc.readiness_records]
    checklist_total = len(all_checklists)
    checklist_completed = sum(1 for c in all_checklists if c.status == "completed")
    checklist_in_progress = sum(1 for c in all_checklists if c.status == "in_progress")
    checklist_issues = sum(1 for c in all_checklists if c.status == "issue")
    readiness_issues = sum(1 for r in all_readiness if r.status == "issue")

    active_scene = next((sc for sc in project.scenes if sc.status == "in_progress"), None)
    if not active_scene and project.scenes:
        active_scene = next((sc for sc in project.scenes if sc.status == "pending"), project.scenes[0])

    props_total_units = sum(p.total_quantity for p in project.props)
    props_outstanding_units = sum(p.outstanding_quantity for p in props_out)
    props_damaged_records = sum(
        1 for p in project.props for c in p.checkouts if c.status == "damaged_or_lost"
    )

    metrics = ProjectSummaryMetrics(
        scene_total=len(project.scenes),
        scene_completed=sum(1 for sc in project.scenes if sc.status == "completed"),
        active_scene_id=active_scene.id if active_scene else None,
        active_scene_title=active_scene.title if active_scene else "",
        checklist_total=checklist_total,
        checklist_completed=checklist_completed,
        checklist_in_progress=checklist_in_progress,
        checklist_issues=checklist_issues,
        readiness_issues=readiness_issues,
        total_issues=checklist_issues + readiness_issues,
        completion_rate=round((checklist_completed / checklist_total) * 100, 1) if checklist_total else 0.0,
        props_total_units=props_total_units,
        props_outstanding_units=props_outstanding_units,
        props_damaged_records=props_damaged_records,
    )

    return ProjectSnapshot(
        project=project_out,
        units=units_out,
        staff=staff_out,
        scenes=scenes_out,
        props=props_out,
        activities=activities_out,
        online_participants=online_out,
        metrics=metrics,
    )


async def seed_demo_project_if_empty(db: AsyncSession) -> None:
    count_result = await db.execute(select(func.count(ExerciseProject.id)))
    if (count_result.scalar() or 0) > 0:
        return

    now = datetime.now(timezone.utc)
    today_str = now.strftime("%Y-%m-%d")

    project = ExerciseProject(
        name="115年度跨單位複合式防災救護演練（範例）",
        start_time=f"{today_str}T08:30",
        end_time=f"{today_str}T12:00",
        location="多功能防災演練中心 A 區",
        director="陳總教官",
        status="active",
        access_code="",
        description="整合指揮管制、搶救滅火、緊急救護與後勤疏散四組之跨單位實兵演練，供各位場控教官即時回報進度與道具清點。",
    )
    db.add(project)
    await db.flush()

    units_spec = [
        ("指揮管制組", "CMD", "林組長", "#1e3a8a", "統籌通聯、狀況下達與總場控協調"),
        ("搶救滅火組", "FIRE", "王分隊長", "#b91c1c", "火點壓制、破門搜救與煙霧管制"),
        ("緊急救護組", "EMS", "張護理長", "#0f766e", "檢傷分類、急救處置與傷患後送"),
        ("後勤疏散組", "LOG", "吳主任", "#b45309", "人員引導、集結清點與道具補給"),
    ]
    units: list[ParticipatingUnit] = []
    for idx, (name, code, contact, color, notes) in enumerate(units_spec):
        u = ParticipatingUnit(
            project_id=project.id,
            name=name,
            code=code,
            contact_name=contact,
            color_tag=color,
            notes=notes,
            sort_order=idx + 1,
        )
        db.add(u)
        units.append(u)
    await db.flush()

    staff_spec = [
        (units[0].id, "陳總教官", "chief_controller", "0912-100-001", "CH-1", "總場控指揮"),
        (units[0].id, "林組長", "instructor", "0912-100-002", "CH-1", "指揮所場控"),
        (units[1].id, "王分隊長", "instructor", "0912-200-001", "CH-2", "A 區火點場控"),
        (units[2].id, "張護理長", "instructor", "0912-300-001", "CH-3", "救護站檢傷場控"),
        (units[3].id, "吳主任", "logistics", "0912-400-001", "CH-4", "道具借出與繳回清點"),
        (units[3].id, "李助教", "instructor", "0912-400-002", "CH-4", "疏散動線場控"),
    ]
    for uid, name, role, phone, radio, notes in staff_spec:
        db.add(
            StaffMember(
                project_id=project.id,
                unit_id=uid,
                name=name,
                role=role,
                phone=phone,
                radio_channel=radio,
                notes=notes,
            )
        )

    scenes_spec = [
        (
            1,
            "情境一：演前集結與通聯測試",
            f"{today_str}T08:30",
            f"{today_str}T09:00",
            "completed",
            now - timedelta(minutes=65),
            now - timedelta(minutes=32),
            "確認各組人員報到、無線電全頻道測試與安全規範宣導。",
        ),
        (
            2,
            "情境二：地震警報發布與初期避難引導",
            f"{today_str}T09:00",
            f"{today_str}T09:45",
            "in_progress",
            now - timedelta(minutes=30),
            None,
            "模擬強震發生、啟動館內廣播疏散與 A 區煙霧火點處置。",
        ),
        (
            3,
            "情境三：傷患檢傷分類與後送處置",
            f"{today_str}T09:45",
            f"{today_str}T10:45",
            "pending",
            None,
            None,
            "模擬傷患 8 名送抵救護站，進行 START 檢傷與救護車調度。",
        ),
        (
            4,
            "情境四：演後復原與道具繳回清點",
            f"{today_str}T10:45",
            f"{today_str}T11:30",
            "pending",
            None,
            None,
            "解除管制、全體人數回報與道具裝備逐項清點歸庫。",
        ),
    ]
    scenes: list[Scene] = []
    for order, title, ps, pe, status, astart, aend, desc in scenes_spec:
        sc = Scene(
            project_id=project.id,
            sort_order=order,
            title=title,
            planned_start=ps,
            planned_end=pe,
            status=status,
            actual_start=astart,
            actual_end=aend,
            description=desc,
        )
        db.add(sc)
        scenes.append(sc)
    await db.flush()

    # Readiness matrix
    readiness_map = {
        0: ["ready", "ready", "ready", "ready"],
        1: ["ready", "ready", "preparing", "issue"],
        2: ["preparing", "not_ready", "preparing", "not_ready"],
        3: ["not_ready", "not_ready", "not_ready", "not_ready"],
    }
    for s_idx, sc in enumerate(scenes):
        for u_idx, u in enumerate(units):
            st = readiness_map[s_idx][u_idx]
            note = ""
            updated_by = ""
            updated_at = None
            if st == "ready":
                updated_by = staff_spec[min(u_idx + 1, len(staff_spec) - 1)][1]
                updated_at = now - timedelta(minutes=25 - u_idx * 3)
            elif st == "preparing":
                updated_by = staff_spec[min(u_idx + 1, len(staff_spec) - 1)][1]
                updated_at = now - timedelta(minutes=10)
                note = "檢傷區帳篷架設完成，器材定位中"
            elif st == "issue":
                updated_by = "李助教"
                updated_at = now - timedelta(minutes=6)
                note = "東側逃生門感應鎖延遲約 15 秒，已派員手動協助開啟"
            db.add(
                SceneGroupReadiness(
                    scene_id=sc.id,
                    unit_id=u.id,
                    status=st,
                    note=note,
                    updated_by=updated_by,
                    updated_at=updated_at,
                )
            )

    checklist_spec = [
        # Scene 1
        (0, units[0].id, "全頻道無線電通聯清晰度測試完成", True, "completed", "林組長", now - timedelta(minutes=55), ""),
        (0, units[1].id, "消防車與水線部署位置確認無障礙", True, "completed", "王分隊長", now - timedelta(minutes=48), ""),
        (0, units[2].id, "救護站急救箱與 AED 電量檢查完成", True, "completed", "張護理長", now - timedelta(minutes=44), ""),
        (0, units[3].id, "各出入口安全管制角錐擺設完畢", False, "completed", "李助教", now - timedelta(minutes=38), ""),
        # Scene 2
        (1, units[0].id, "發布地震警報廣播並同步啟動應變指揮所", True, "completed", "林組長", now - timedelta(minutes=28), ""),
        (1, units[3].id, "各樓層引導人員就位並開放疏散通道", True, "issue", "李助教", now - timedelta(minutes=6), "東側出口門鎖延遲，已改手動開啟並加派引導員"),
        (1, units[1].id, "A 區模擬煙霧啟動與初期滅火小隊入場", True, "completed", "王分隊長", now - timedelta(minutes=14), ""),
        (1, units[2].id, "確認模擬傷患就位並開啟救護收容動線", False, "in_progress", "張護理長", now - timedelta(minutes=5), "尚有 2 名模擬傷患著裝定位中"),
        # Scene 3
        (2, units[2].id, "完成 8 名模擬傷患檢傷分類掛牌", True, "pending", "", None, ""),
        (2, units[0].id, "指揮所回報傷患總數與後送醫院分配", True, "pending", "", None, ""),
        (2, units[1].id, "搜救組完成建築內二次清查回報無滯留人員", True, "pending", "", None, ""),
        # Scene 4
        (3, units[3].id, "全體參演人員集結清點無遺漏", True, "pending", "", None, ""),
        (3, units[3].id, "無線電與演練道具全數繳回清點入庫", True, "pending", "", None, ""),
    ]
    for idx, (s_idx, uid, title, critical, status, checked_by, checked_at, note) in enumerate(checklist_spec):
        db.add(
            ChecklistItem(
                scene_id=scenes[s_idx].id,
                unit_id=uid,
                sort_order=idx + 1,
                title=title,
                is_critical=critical,
                status=status,
                checked_by=checked_by,
                checked_at=checked_at,
                note=note,
            )
        )

    props_spec = [
        ("無線電手扒機 (含耳麥)", "通訊設備", 12, "器材庫 A-01", "歸還時需確認天線與電池扣完整"),
        ("場控反光背心", "識別裝備", 15, "器材庫 B-02", "分總場控橘色、外場教官黃色"),
        ("模擬傷患檢傷卡組", "醫療道具", 4, "醫護櫃 C-01", "每組含紅黃綠黑掛牌各 10 張"),
        ("折疊式救護擔架", "醫療道具", 4, "器材庫 C-03", ""),
        ("可攜式煙霧產生器", "情境特效", 2, "特效箱 D-01", "使用完畢請待冷卻後裝箱"),
        ("手持擴音大聲公", "疏散引導", 6, "器材庫 B-05", "內附備用電池"),
    ]
    props: list[PropItem] = []
    for name, cat, qty, loc, notes in props_spec:
        p = PropItem(
            project_id=project.id,
            name=name,
            category=cat,
            total_quantity=qty,
            storage_location=loc,
            notes=notes,
        )
        db.add(p)
        props.append(p)
    await db.flush()

    checkouts_spec = [
        (props[0].id, units[0].id, "林組長", 4, 0, "checked_out", "演前領取 4 支", ""),
        (props[0].id, units[1].id, "王分隊長", 4, 0, "checked_out", "A 區搜救小隊使用", ""),
        (props[1].id, units[3].id, "李助教", 10, 0, "checked_out", "發放予外場教官", ""),
        (props[2].id, units[2].id, "張護理長", 2, 0, "checked_out", "救護站領用", ""),
        (props[4].id, units[1].id, "王分隊長", 2, 1, "partial_returned", "1 台已先歸還，另 1 台冷卻中", "吳主任"),
        (props[5].id, units[3].id, "吳主任", 4, 4, "returned", "演前測試後已全數歸回庫存", "吳主任"),
    ]
    for pid, uid, borrower, q_out, q_ret, st, note, verified in checkouts_spec:
        db.add(
            PropCheckout(
                prop_item_id=pid,
                unit_id=uid,
                borrower_name=borrower,
                quantity_out=q_out,
                checked_out_at=now - timedelta(minutes=70),
                quantity_returned=q_ret,
                returned_at=(now - timedelta(minutes=10)) if q_ret > 0 else None,
                status=st,
                condition_note=note,
                verified_by=verified,
            )
        )

    await record_activity(
        db,
        project.id,
        "陳總教官",
        "chief_controller",
        "scene.started",
        "啟動「情境二：地震警報發布與初期避難引導」",
        {"scene_id": scenes[1].id},
    )
    await record_activity(
        db,
        project.id,
        "王分隊長",
        "instructor",
        "checklist.updated",
        "完成檢核「A 區模擬煙霧啟動與初期滅火小隊入場」",
        {"status": "completed"},
    )
    await record_activity(
        db,
        project.id,
        "李助教",
        "instructor",
        "checklist.issue",
        "標記異常「各樓層引導人員就位並開放疏散通道」",
        {"status": "issue", "note": "東側出口門鎖延遲，已改手動開啟並加派引導員"},
    )
    await db.commit()
