import os
import tempfile
from fastapi.testclient import TestClient

# Point tests to an isolated temp SQLite database before importing app
_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp_db.close()
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{_tmp_db.name}"
os.environ["SEED_DEMO_DATA"] = "true"

from app.main import app  # noqa: E402


def test_health_and_demo_seed():
    with TestClient(app) as client:
        r = client.get("/api/health")
        assert r.status_code == 200
        assert r.json() == {"status": "ok"}

        projects = client.get("/api/projects").json()
        assert len(projects) >= 1
        demo = projects[0]
        assert "範例" in demo["name"]
        assert demo["scene_count"] == 4
        assert demo["unit_count"] == 4


def test_full_exercise_lifecycle_and_realtime_ws():
    with TestClient(app) as client:
        # 1. Create a new project with PIN code
        create_res = client.post(
            "/api/projects",
            json={
                "name": "年度災害防救實兵演習",
                "start_time": "2026-07-01T09:00",
                "end_time": "2026-07-01T12:00",
                "location": "市民廣場",
                "director": "趙總教官",
                "access_code": "8899",
                "visitor_access_code": "1234",
                "description": "多組聯合演練測試",
            },
        )
        assert create_res.status_code == 201
        project = create_res.json()
        pid = project["id"]
        assert project["requires_access_code"] is True

        # Verify wrong PIN vs editor PIN vs visitor PIN
        assert client.post(f"/api/projects/{pid}/verify-code", json={"access_code": "0000"}).status_code == 403
        ed_v = client.post(f"/api/projects/{pid}/verify-code", json={"access_code": "8899"})
        assert ed_v.status_code == 200 and ed_v.json()["access_mode"] == "editor"
        vis_v = client.post(f"/api/projects/{pid}/verify-code", json={"access_code": "1234"})
        assert vis_v.status_code == 200 and vis_v.json()["access_mode"] == "visitor"

        # 2. Add units & staff & scene
        u1 = client.post(
            f"/api/projects/{pid}/units",
            json={"name": "醫療組", "code": "MED", "contact_name": "林醫師", "color_tag": "#0f766e"},
        ).json()
        u2 = client.post(
            f"/api/projects/{pid}/units",
            json={"name": "維安組", "code": "SEC", "contact_name": "陳組長", "color_tag": "#1d4ed8"},
        ).json()

        s_res = client.post(
            f"/api/projects/{pid}/staff",
            json={"unit_id": u1["id"], "name": "林醫師", "role": "instructor", "radio_channel": "CH-3"},
        )
        assert s_res.status_code == 201

        sc = client.post(
            f"/api/projects/{pid}/scenes",
            json={
                "title": "第一場景：人員集結",
                "planned_start": "2026-07-01T09:00",
                "planned_end": "2026-07-01T09:30",
            },
        ).json()
        assert len(sc["readiness_records"]) == 2

        # Batch create checklist items
        items = client.post(
            f"/api/scenes/{sc['id']}/checklists/batch",
            json={
                "unit_id": u1["id"],
                "titles": ["醫療站帳篷搭設完成", "無線電通聯測試正常"],
                "is_critical": True,
            },
        ).json()
        assert len(items) == 2

        # 3. Real-time WebSocket test: Command Center + Field Instructor both connected
        with client.websocket_connect(
            f"/ws/projects/{pid}?actor_name=趙總教官&actor_role=chief_controller&view=command"
        ) as ws_cmd:
            first_msg = ws_cmd.receive_json()
            assert first_msg["type"] == "presence.sync"
            assert len(first_msg["payload"]["online_participants"]) == 1

            with client.websocket_connect(
                f"/ws/projects/{pid}?actor_name=林醫師&actor_role=instructor&unit_id={u1['id']}&unit_name=醫療組&view=field"
            ) as ws_field:
                p_cmd = ws_cmd.receive_json()
                p_field = ws_field.receive_json()
                assert p_cmd["type"] == "presence.sync"
                assert len(p_cmd["payload"]["online_participants"]) == 2
                assert len(p_field["payload"]["online_participants"]) == 2

                # Field instructor updates readiness -> Command Center receives broadcast immediately
                r_res = client.put(
                    f"/api/scenes/{sc['id']}/readiness/{u1['id']}",
                    json={"status": "ready", "note": "全員定位完成", "actor_name": "林醫師", "actor_role": "instructor"},
                )
                assert r_res.status_code == 200
                ev_cmd = ws_cmd.receive_json()
                ev_field = ws_field.receive_json()
                assert ev_cmd["type"] == "readiness.updated"
                assert ev_cmd["payload"]["readiness"]["status"] == "ready"
                assert ev_cmd["payload"]["actor_name"] == "林醫師"
                assert ev_field["type"] == "readiness.updated"

                # Field instructor checks off a checklist item -> Command Center receives broadcast immediately
                c_res = client.patch(
                    f"/api/checklists/{items[0]['id']}",
                    json={"status": "completed", "actor_name": "林醫師", "actor_role": "instructor"},
                )
                assert c_res.status_code == 200
                chk_ev = ws_cmd.receive_json()
                _ = ws_field.receive_json()
                assert chk_ev["type"] == "checklist.updated"
                assert chk_ev["payload"]["item"]["status"] == "completed"
                assert chk_ev["payload"]["item"]["checked_by"] == "林醫師"

                # Chief controller starts the scene -> Field Instructor receives broadcast
                st_res = client.post(
                    f"/api/scenes/{sc['id']}/status",
                    json={"status": "in_progress", "actor_name": "趙總教官", "actor_role": "chief_controller"},
                )
                assert st_res.status_code == 200
                sc_ev = ws_field.receive_json()
                _ = ws_cmd.receive_json()
                assert sc_ev["type"] == "scene.updated"
                assert sc_ev["payload"]["scene"]["status"] == "in_progress"
                assert sc_ev["payload"]["scene"]["actual_start"] is not None

        # 4. Props checkout & return verification
        prop = client.post(
            f"/api/projects/{pid}/props",
            json={"name": "無線電對講機", "category": "通訊", "total_quantity": 5, "storage_location": "A櫃"},
        ).json()
        assert prop["available_quantity"] == 5

        # Prevent over-borrowing
        over_res = client.post(
            f"/api/props/{prop['id']}/checkouts",
            json={"unit_id": u2["id"], "borrower_name": "陳組長", "quantity_out": 6},
        )
        assert over_res.status_code == 400

        # Valid checkout of 3 units
        co_prop = client.post(
            f"/api/props/{prop['id']}/checkouts",
            json={"unit_id": u2["id"], "borrower_name": "陳組長", "quantity_out": 3},
        ).json()
        assert co_prop["available_quantity"] == 2
        assert co_prop["outstanding_quantity"] == 3
        co_id = co_prop["checkouts"][0]["id"]

        # Partial return of 2 units
        part_prop = client.patch(
            f"/api/checkouts/{co_id}/return",
            json={"quantity_returned": 2, "condition_note": "尚有 1 支在哨點", "actor_name": "後勤人員"},
        ).json()
        assert part_prop["available_quantity"] == 4
        assert part_prop["outstanding_quantity"] == 1
        assert part_prop["checkouts"][0]["status"] == "partial_returned"

        # Full return of all 3 units
        full_prop = client.patch(
            f"/api/checkouts/{co_id}/return",
            json={"quantity_returned": 3, "condition_note": "全數清點無損", "actor_name": "後勤人員"},
        ).json()
        assert full_prop["available_quantity"] == 5
        assert full_prop["outstanding_quantity"] == 0
        assert full_prop["checkouts"][0]["status"] == "returned"

        # 5. Template cloning resets checklist & readiness statuses
        cloned = client.post(
            f"/api/projects/{pid}/clone",
            json={"name": "年度災害防救實兵演習（第二次）"},
        ).json()
        cloned_snap = client.get(f"/api/projects/{cloned['id']}").json()
        assert cloned_snap["metrics"]["checklist_total"] == 2
        assert cloned_snap["metrics"]["checklist_completed"] == 0
        assert cloned_snap["scenes"][0]["status"] == "pending"

        # 6. CSV Export works with UTF-8 BOM
        csv_res = client.get(f"/api/projects/{pid}/export.csv")
        assert csv_res.status_code == 200
        assert csv_res.content.startswith(b"\xef\xbb\xbf")
        assert "年度災害防救實兵演習" in csv_res.content.decode("utf-8-sig")
