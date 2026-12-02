from datetime import datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field


ProjectStatus = Literal["draft", "active", "completed"]
SceneStatus = Literal["pending", "in_progress", "completed"]
ReadinessStatus = Literal["not_ready", "preparing", "ready", "issue"]
ChecklistStatus = Literal["pending", "in_progress", "completed", "issue"]
PropCheckoutStatus = Literal["checked_out", "partial_returned", "returned", "damaged_or_lost"]
StaffRole = Literal["chief_controller", "instructor", "logistics", "participant", "observer"]


class ActorMeta(BaseModel):
    actor_name: str = Field(default="場控人員", max_length=100)
    actor_role: str = Field(default="instructor", max_length=40)


# --- Project ---
class ProjectCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    start_time: str = ""
    end_time: str = ""
    location: str = ""
    director: str = ""
    status: ProjectStatus = "draft"
    access_code: str = ""
    visitor_access_code: str = ""
    description: str = ""


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    start_time: str | None = None
    end_time: str | None = None
    location: str | None = None
    director: str | None = None
    status: ProjectStatus | None = None
    access_code: str | None = None
    visitor_access_code: str | None = None
    description: str | None = None
    actor_name: str = "總場控"
    actor_role: str = "chief_controller"


class ProjectCloneRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    start_time: str = ""
    end_time: str = ""
    director: str = ""


class AccessCodeVerifyRequest(BaseModel):
    access_code: str = ""


class ProjectListItem(BaseModel):
    id: int
    name: str
    start_time: str
    end_time: str
    location: str
    director: str
    status: str
    requires_access_code: bool
    description: str
    created_at: datetime
    scene_count: int
    unit_count: int
    checklist_total: int
    checklist_completed: int
    issue_count: int
    props_outstanding: int


class ProjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    start_time: str
    end_time: str
    location: str
    director: str
    status: str
    access_code: str
    visitor_access_code: str = ""
    requires_access_code: bool = False
    description: str
    created_at: datetime
    updated_at: datetime


UnitGroupType = Literal["white", "red", "blue"]


# --- Participating Unit ---
class UnitCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    code: str = ""
    group_type: UnitGroupType = "blue"
    is_control_group: bool = False
    contact_name: str = ""
    controller_ids: list[int] = Field(default_factory=list)
    color_tag: str = "#1e40af"
    notes: str = ""
    sort_order: int = 0
    actor_name: str = "總場控"
    actor_role: str = "chief_controller"


class UnitUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    code: str | None = None
    group_type: UnitGroupType | None = None
    is_control_group: bool | None = None
    contact_name: str | None = None
    controller_ids: list[int] | None = None
    color_tag: str | None = None
    notes: str | None = None
    sort_order: int | None = None
    actor_name: str = "總場控"
    actor_role: str = "chief_controller"


class UnitOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    name: str
    code: str
    group_type: str = "blue"
    is_control_group: bool = False
    contact_name: str
    controller_ids: list[int] = []
    color_tag: str
    notes: str
    sort_order: int


# --- Staff ---
class StaffCreate(BaseModel):
    unit_id: int | None = None
    name: str = Field(..., min_length=1, max_length=100)
    role: StaffRole = "instructor"
    phone: str = ""
    radio_channel: str = ""
    notes: str = ""
    actor_name: str = "總場控"
    actor_role: str = "chief_controller"


class StaffUpdate(BaseModel):
    unit_id: int | None = None
    name: str | None = Field(default=None, min_length=1, max_length=100)
    role: StaffRole | None = None
    phone: str | None = None
    radio_channel: str | None = None
    notes: str | None = None
    actor_name: str = "總場控"
    actor_role: str = "chief_controller"


class StaffOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    unit_id: int | None
    name: str
    role: str
    phone: str
    radio_channel: str
    notes: str


# --- Scene & Readiness & Checklist ---
class ReadinessUpdate(BaseModel):
    status: ReadinessStatus
    note: str | None = None
    actor_name: str = "場控教官"
    actor_role: str = "instructor"


class ReadinessOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    scene_id: int
    unit_id: int
    status: str
    note: str
    updated_by: str
    updated_at: datetime | None


class ChecklistCreate(BaseModel):
    unit_id: int | None = None
    title: str = Field(..., min_length=1, max_length=300)
    is_critical: bool = False
    sort_order: int | None = None
    note: str = ""
    actor_name: str = "總場控"
    actor_role: str = "chief_controller"


class ChecklistBatchCreate(BaseModel):
    unit_id: int | None = None
    titles: list[str] = Field(..., min_length=1)
    is_critical: bool = False
    actor_name: str = "總場控"
    actor_role: str = "chief_controller"


class ChecklistUpdate(BaseModel):
    unit_id: int | None = None
    title: str | None = Field(default=None, min_length=1, max_length=300)
    is_critical: bool | None = None
    sort_order: int | None = None
    status: ChecklistStatus | None = None
    note: str | None = None
    actor_name: str = "場控教官"
    actor_role: str = "instructor"


class ChecklistOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    scene_id: int
    unit_id: int | None
    sort_order: int
    title: str
    is_critical: bool
    status: str
    note: str
    checked_by: str
    checked_at: datetime | None
    version: int


class SceneCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    planned_start: str = ""
    planned_end: str = ""
    participating_unit_ids: list[int] = Field(default_factory=list)
    description: str = ""
    sort_order: int | None = None
    actor_name: str = "總場控"
    actor_role: str = "chief_controller"


class SceneUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    planned_start: str | None = None
    planned_end: str | None = None
    participating_unit_ids: list[int] | None = None
    description: str | None = None
    sort_order: int | None = None
    status: SceneStatus | None = None
    actor_name: str = "總場控"
    actor_role: str = "chief_controller"


class SceneStatusAction(BaseModel):
    status: SceneStatus
    actor_name: str = "總場控"
    actor_role: str = "chief_controller"


class SceneOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    sort_order: int
    title: str
    planned_start: str
    planned_end: str
    actual_start: datetime | None
    actual_end: datetime | None
    status: str
    participating_unit_ids: list[int] = []
    description: str
    readiness_records: list[ReadinessOut] = []
    checklist_items: list[ChecklistOut] = []


# --- Props ---
class PropItemCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    category: str = "一般道具"
    total_quantity: int = Field(default=1, ge=1)
    storage_location: str = ""
    notes: str = ""
    actor_name: str = "後勤道具組"
    actor_role: str = "logistics"


class PropItemUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    category: str | None = None
    total_quantity: int | None = Field(default=None, ge=1)
    storage_location: str | None = None
    notes: str | None = None
    actor_name: str = "後勤道具組"
    actor_role: str = "logistics"


class PropCheckoutCreate(BaseModel):
    unit_id: int | None = None
    borrower_name: str = Field(..., min_length=1, max_length=100)
    quantity_out: int = Field(..., ge=1)
    condition_note: str = ""
    actor_name: str = "後勤道具組"
    actor_role: str = "logistics"


class PropReturnUpdate(BaseModel):
    quantity_returned: int = Field(..., ge=0)
    status: PropCheckoutStatus | None = None
    condition_note: str = ""
    actor_name: str = "後勤道具組"
    actor_role: str = "logistics"


class PropCheckoutOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    prop_item_id: int
    unit_id: int | None
    borrower_name: str
    quantity_out: int
    checked_out_at: datetime
    quantity_returned: int
    returned_at: datetime | None
    status: str
    condition_note: str
    verified_by: str


class PropItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    name: str
    category: str
    total_quantity: int
    storage_location: str
    notes: str
    checked_out_quantity: int = 0
    returned_quantity: int = 0
    outstanding_quantity: int = 0
    available_quantity: int = 0
    checkouts: list[PropCheckoutOut] = []


# --- Activity & Presence ---
class ActivityLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    actor_name: str
    actor_role: str
    action_type: str
    target_summary: str
    detail_json: str
    created_at: datetime


class OnlineParticipant(BaseModel):
    connection_id: str
    actor_name: str
    actor_role: str
    unit_id: int | None = None
    unit_name: str = ""
    current_view: str = "command"
    connected_at: str


class ProjectSummaryMetrics(BaseModel):
    scene_total: int
    scene_completed: int
    active_scene_id: int | None
    active_scene_title: str
    checklist_total: int
    checklist_completed: int
    checklist_in_progress: int
    checklist_issues: int
    readiness_issues: int
    total_issues: int
    completion_rate: float
    props_total_units: int
    props_outstanding_units: int
    props_damaged_records: int


class ProjectSnapshot(BaseModel):
    project: ProjectOut
    units: list[UnitOut]
    staff: list[StaffOut]
    scenes: list[SceneOut]
    props: list[PropItemOut]
    activities: list[ActivityLogOut]
    online_participants: list[OnlineParticipant]
    metrics: ProjectSummaryMetrics
