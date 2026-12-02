from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class ExerciseProject(Base):
    __tablename__ = "exercise_projects"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    start_time: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    end_time: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    location: Mapped[str] = mapped_column(String(200), default="", nullable=False)
    director: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="draft", nullable=False)
    access_code: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    visitor_access_code: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    units: Mapped[list["ParticipatingUnit"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="ParticipatingUnit.sort_order, ParticipatingUnit.id"
    )
    staff: Mapped[list["StaffMember"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="StaffMember.id"
    )
    scenes: Mapped[list["Scene"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="Scene.sort_order, Scene.id"
    )
    props: Mapped[list["PropItem"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="PropItem.id"
    )
    activities: Mapped[list["ActivityLog"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="ActivityLog.created_at.desc(), ActivityLog.id.desc()"
    )


class ParticipatingUnit(Base):
    __tablename__ = "participating_units"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("exercise_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    code: Mapped[str] = mapped_column(String(32), default="", nullable=False)
    group_type: Mapped[str] = mapped_column(String(16), default="blue", nullable=False)
    is_control_group: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    contact_name: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    controller_ids_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    color_tag: Mapped[str] = mapped_column(String(32), default="#1e40af", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    project: Mapped["ExerciseProject"] = relationship(back_populates="units")
    readiness_records: Mapped[list["SceneGroupReadiness"]] = relationship(
        back_populates="unit", cascade="all, delete-orphan"
    )


class StaffMember(Base):
    __tablename__ = "staff_members"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("exercise_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    unit_id: Mapped[int | None] = mapped_column(ForeignKey("participating_units.id", ondelete="SET NULL"), nullable=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    role: Mapped[str] = mapped_column(String(40), default="instructor", nullable=False)
    phone: Mapped[str] = mapped_column(String(50), default="", nullable=False)
    radio_channel: Mapped[str] = mapped_column(String(50), default="", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)

    project: Mapped["ExerciseProject"] = relationship(back_populates="staff")


class Scene(Base):
    __tablename__ = "scenes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("exercise_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    planned_start: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    planned_end: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    actual_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    actual_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)
    participating_unit_ids_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)

    project: Mapped["ExerciseProject"] = relationship(back_populates="scenes")
    readiness_records: Mapped[list["SceneGroupReadiness"]] = relationship(
        back_populates="scene", cascade="all, delete-orphan"
    )
    checklist_items: Mapped[list["ChecklistItem"]] = relationship(
        back_populates="scene", cascade="all, delete-orphan", order_by="ChecklistItem.sort_order, ChecklistItem.id"
    )


class SceneGroupReadiness(Base):
    __tablename__ = "scene_group_readiness"
    __table_args__ = (
        UniqueConstraint("scene_id", "unit_id", name="uq_scene_unit_readiness"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scene_id: Mapped[int] = mapped_column(ForeignKey("scenes.id", ondelete="CASCADE"), nullable=False, index=True)
    unit_id: Mapped[int] = mapped_column(ForeignKey("participating_units.id", ondelete="CASCADE"), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(32), default="not_ready", nullable=False)
    note: Mapped[str] = mapped_column(Text, default="", nullable=False)
    updated_by: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    scene: Mapped["Scene"] = relationship(back_populates="readiness_records")
    unit: Mapped["ParticipatingUnit"] = relationship(back_populates="readiness_records")


class ChecklistItem(Base):
    __tablename__ = "checklist_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scene_id: Mapped[int] = mapped_column(ForeignKey("scenes.id", ondelete="CASCADE"), nullable=False, index=True)
    unit_id: Mapped[int | None] = mapped_column(ForeignKey("participating_units.id", ondelete="SET NULL"), nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    is_critical: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)
    note: Mapped[str] = mapped_column(Text, default="", nullable=False)
    checked_by: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)

    scene: Mapped["Scene"] = relationship(back_populates="checklist_items")


class PropItem(Base):
    __tablename__ = "prop_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("exercise_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str] = mapped_column(String(100), default="一般道具", nullable=False)
    total_quantity: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    storage_location: Mapped[str] = mapped_column(String(200), default="", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)

    project: Mapped["ExerciseProject"] = relationship(back_populates="props")
    checkouts: Mapped[list["PropCheckout"]] = relationship(
        back_populates="prop_item", cascade="all, delete-orphan", order_by="PropCheckout.checked_out_at.desc(), PropCheckout.id.desc()"
    )


class PropCheckout(Base):
    __tablename__ = "prop_checkouts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    prop_item_id: Mapped[int] = mapped_column(ForeignKey("prop_items.id", ondelete="CASCADE"), nullable=False, index=True)
    unit_id: Mapped[int | None] = mapped_column(ForeignKey("participating_units.id", ondelete="SET NULL"), nullable=True)
    borrower_name: Mapped[str] = mapped_column(String(100), nullable=False)
    quantity_out: Mapped[int] = mapped_column(Integer, nullable=False)
    checked_out_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    quantity_returned: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    returned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="checked_out", nullable=False)
    condition_note: Mapped[str] = mapped_column(Text, default="", nullable=False)
    verified_by: Mapped[str] = mapped_column(String(100), default="", nullable=False)

    prop_item: Mapped["PropItem"] = relationship(back_populates="checkouts")


class ActivityLog(Base):
    __tablename__ = "activity_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("exercise_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    actor_name: Mapped[str] = mapped_column(String(100), default="系統", nullable=False)
    actor_role: Mapped[str] = mapped_column(String(40), default="system", nullable=False)
    action_type: Mapped[str] = mapped_column(String(64), nullable=False)
    target_summary: Mapped[str] = mapped_column(String(300), nullable=False)
    detail_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    project: Mapped["ExerciseProject"] = relationship(back_populates="activities")
