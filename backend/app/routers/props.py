from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from ..database import get_db
from ..models import ExerciseProject, PropCheckout, PropItem
from ..schemas import (
    ActivityLogOut,
    PropCheckoutCreate,
    PropItemCreate,
    PropItemOut,
    PropItemUpdate,
    PropReturnUpdate,
)
from ..services import record_activity, serialize_prop
from ..ws import room_manager

router = APIRouter(prefix="/api", tags=["props"])

PROP_STATUS_LABEL = {
    "checked_out": "已借出",
    "partial_returned": "部分歸還",
    "returned": "已全數繳回",
    "damaged_or_lost": "損壞/遺失",
}


async def _load_prop_out(db: AsyncSession, prop_id: int) -> PropItemOut:
    stmt = (
        select(PropItem)
        .where(PropItem.id == prop_id)
        .options(selectinload(PropItem.checkouts))
        .execution_options(populate_existing=True)
    )
    prop = (await db.execute(stmt)).scalar_one()
    return serialize_prop(prop)


@router.post("/projects/{project_id}/props", response_model=PropItemOut, status_code=201)
async def create_prop(project_id: int, payload: PropItemCreate, db: AsyncSession = Depends(get_db)):
    project = await db.get(ExerciseProject, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="找不到演習專案")

    prop = PropItem(
        project_id=project_id,
        name=payload.name.strip(),
        category=payload.category.strip() or "一般道具",
        total_quantity=payload.total_quantity,
        storage_location=payload.storage_location.strip(),
        notes=payload.notes.strip(),
    )
    db.add(prop)
    await db.flush()
    activity = await record_activity(
        db,
        project_id,
        payload.actor_name,
        payload.actor_role,
        "prop.created",
        f"新增演習道具「{prop.name}」（總數 {prop.total_quantity}）",
    )
    await db.commit()
    out = await _load_prop_out(db, prop.id)
    await room_manager.broadcast(
        project_id,
        "props.updated",
        {
            "action": "created",
            "prop": out.model_dump(mode="json"),
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return out


@router.patch("/props/{prop_id}", response_model=PropItemOut)
async def update_prop(prop_id: int, payload: PropItemUpdate, db: AsyncSession = Depends(get_db)):
    prop = await db.get(PropItem, prop_id)
    if not prop:
        raise HTTPException(status_code=404, detail="找不到道具項目")

    fields = payload.model_dump(exclude_unset=True, exclude={"actor_name", "actor_role"})
    for key, val in fields.items():
        setattr(prop, key, val.strip() if isinstance(val, str) else val)

    activity = await record_activity(
        db,
        prop.project_id,
        payload.actor_name,
        payload.actor_role,
        "prop.updated",
        f"更新道具「{prop.name}」",
    )
    await db.commit()
    out = await _load_prop_out(db, prop.id)
    await room_manager.broadcast(
        prop.project_id,
        "props.updated",
        {
            "action": "updated",
            "prop": out.model_dump(mode="json"),
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return out


@router.delete("/props/{prop_id}", status_code=204)
async def delete_prop(prop_id: int, db: AsyncSession = Depends(get_db)):
    prop = await db.get(PropItem, prop_id)
    if not prop:
        raise HTTPException(status_code=404, detail="找不到道具項目")
    project_id = prop.project_id
    name = prop.name
    await db.delete(prop)
    activity = await record_activity(
        db, project_id, "後勤道具組", "logistics", "prop.deleted", f"刪除道具「{name}」"
    )
    await db.commit()
    await room_manager.broadcast(
        project_id,
        "props.updated",
        {
            "action": "deleted",
            "prop_id": prop_id,
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return Response(status_code=204)


@router.post("/props/{prop_id}/checkouts", response_model=PropItemOut, status_code=201)
async def checkout_prop(
    prop_id: int, payload: PropCheckoutCreate, db: AsyncSession = Depends(get_db)
):
    stmt = select(PropItem).where(PropItem.id == prop_id).options(selectinload(PropItem.checkouts))
    prop = (await db.execute(stmt)).scalar_one_or_none()
    if not prop:
        raise HTTPException(status_code=404, detail="找不到道具項目")

    current_out = serialize_prop(prop)
    if payload.quantity_out > current_out.available_quantity:
        raise HTTPException(
            status_code=400,
            detail=f"可用庫存不足：目前僅剩 {current_out.available_quantity} 件可借出",
        )

    checkout = PropCheckout(
        prop_item_id=prop.id,
        unit_id=payload.unit_id,
        borrower_name=payload.borrower_name.strip(),
        quantity_out=payload.quantity_out,
        quantity_returned=0,
        status="checked_out",
        condition_note=payload.condition_note.strip(),
    )
    db.add(checkout)
    await db.flush()
    activity = await record_activity(
        db,
        prop.project_id,
        payload.actor_name,
        payload.actor_role,
        "prop.checked_out",
        f"借出「{prop.name}」× {payload.quantity_out} 給 {checkout.borrower_name}",
        {"prop_id": prop.id, "checkout_id": checkout.id, "quantity": payload.quantity_out},
    )
    await db.commit()
    out = await _load_prop_out(db, prop.id)
    await room_manager.broadcast(
        prop.project_id,
        "props.updated",
        {
            "action": "checked_out",
            "prop": out.model_dump(mode="json"),
            "actor_name": payload.actor_name,
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return out


@router.patch("/checkouts/{checkout_id}/return", response_model=PropItemOut)
async def return_prop(
    checkout_id: int, payload: PropReturnUpdate, db: AsyncSession = Depends(get_db)
):
    checkout = await db.get(PropCheckout, checkout_id)
    if not checkout:
        raise HTTPException(status_code=404, detail="找不到借出紀錄")
    prop = await db.get(PropItem, checkout.prop_item_id)
    if not prop:
        raise HTTPException(status_code=404, detail="找不到對應道具")

    if payload.quantity_returned > checkout.quantity_out:
        raise HTTPException(
            status_code=400,
            detail=f"歸還數量不可大於借出數量（借出 {checkout.quantity_out} 件）",
        )

    checkout.quantity_returned = payload.quantity_returned
    checkout.condition_note = payload.condition_note.strip()
    checkout.verified_by = payload.actor_name
    checkout.returned_at = datetime.now(timezone.utc) if payload.quantity_returned > 0 or payload.status == "damaged_or_lost" else None

    if payload.status == "damaged_or_lost":
        checkout.status = "damaged_or_lost"
    elif payload.quantity_returned == checkout.quantity_out:
        checkout.status = "returned"
    elif payload.quantity_returned > 0:
        checkout.status = "partial_returned"
    else:
        checkout.status = "checked_out"

    summary = (
        f"清點「{prop.name}」（借用人 {checkout.borrower_name}）："
        f"歸還 {checkout.quantity_returned}/{checkout.quantity_out}，"
        f"狀態【{PROP_STATUS_LABEL.get(checkout.status, checkout.status)}】"
    )
    activity = await record_activity(
        db,
        prop.project_id,
        payload.actor_name,
        payload.actor_role,
        "prop.returned",
        summary,
        {"prop_id": prop.id, "checkout_id": checkout.id, "status": checkout.status},
    )
    await db.commit()
    out = await _load_prop_out(db, prop.id)
    await room_manager.broadcast(
        prop.project_id,
        "props.updated",
        {
            "action": "returned",
            "prop": out.model_dump(mode="json"),
            "actor_name": payload.actor_name,
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return out


@router.delete("/checkouts/{checkout_id}", response_model=PropItemOut)
async def delete_checkout(checkout_id: int, db: AsyncSession = Depends(get_db)):
    checkout = await db.get(PropCheckout, checkout_id)
    if not checkout:
        raise HTTPException(status_code=404, detail="找不到借出紀錄")
    prop = await db.get(PropItem, checkout.prop_item_id)
    if not prop:
        raise HTTPException(status_code=404, detail="找不到對應道具")
    prop_id = prop.id
    project_id = prop.project_id
    borrower = checkout.borrower_name
    await db.delete(checkout)
    activity = await record_activity(
        db,
        project_id,
        "後勤道具組",
        "logistics",
        "prop.checkout_deleted",
        f"移除「{prop.name}」給 {borrower} 的借出紀錄",
    )
    await db.commit()
    out = await _load_prop_out(db, prop_id)
    await room_manager.broadcast(
        project_id,
        "props.updated",
        {
            "action": "checkout_deleted",
            "prop": out.model_dump(mode="json"),
            "activity": ActivityLogOut.model_validate(activity).model_dump(mode="json"),
        },
    )
    return out
