# SPDX-License-Identifier: AGPL-3.0-or-later

"""Own files and university documents come back as one kind of tile."""

from datetime import UTC, datetime

from fastapi.testclient import TestClient

from app.db.models import Course, InboxClip, Resource, ResourceVersion
from app.library import service
from app.main import create_app
from tests.test_drop import _course

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


def client_for(settings, factory, coordinator) -> TestClient:
    return TestClient(create_app(settings, connectors=[], start_scheduler=False, coordinator=coordinator))


def own(client) -> list[dict]:
    response = client.get("/api/library/own")
    assert response.status_code == 200, response.text
    return response.json()["files"]


def stored(session, resource: Resource, name: str, *, size: int = 12, mime: str = "application/pdf",
           day: int = 1) -> ResourceVersion:
    session.add(resource)
    session.flush()
    version = ResourceVersion(resource_id=resource.id, version=1, sha256="0" * 64, relative_path=f"uni/x/{name}",
                              size=size, mime_type=mime, downloaded_at=datetime(2026, 10, day, tzinfo=UTC))
    session.add(version)
    session.flush()
    return version


def test_own_files_join_the_drop_folder_imported_materials_and_links(settings, factory, coordinator):
    course_id, section_id = _course(factory)
    folder = settings.data_dir / "drop"
    folder.mkdir(parents=True)
    (folder / "Fragen.txt").write_text("Warum gilt die Formel?", encoding="utf-8")
    (folder / "Skizze.png").write_bytes(PNG)
    (folder / ".versteckt").write_text("nein", encoding="utf-8")
    with factory() as session:
        gone = Resource(source="manual", source_key="Alt.pdf", course_id=course_id, kind="file", name="Alt.pdf", url="")
        version = stored(session, gone, "Alt.pdf")
        session.add(InboxClip(id="b6a2b0f4-57a6-4d0a-8a15-2f1f3f9d8a11", kind="web", title="Formelsammlung",
                              url="https://example.invalid/formeln", revision=3))
        session.add(InboxClip(id="c6a2b0f4-57a6-4d0a-8a15-2f1f3f9d8a11", kind="text", title="Nur Text", body="x"))
        session.commit()
        gone_id, version_id = gone.id, version.id
    with client_for(settings, factory, coordinator) as client:
        files = {item["name"]: item for item in own(client)}
        assert set(files) == {"Fragen.txt", "Skizze.png", "Alt.pdf", "Formelsammlung"}
        waiting = files["Fragen.txt"]
        assert waiting["type"] == "file" and waiting["drop_name"] == "Fragen.txt"
        assert not waiting["imported"] and waiting["course_id"] is None and waiting["open_url"] is None
        assert files["Skizze.png"]["preview"] == {"kind": "image", "url": "/api/drop/Skizze.png/preview"}
        old = files["Alt.pdf"]
        assert old["drop_name"] is None and old["imported"] and old["resource_id"] == gone_id
        assert old["open_url"] == f"/material/{version_id}" and old["course_name"] == "Algebra"
        assert old["preview"] == {"kind": "pdf", "url": f"/files/{version_id}/inline"}
        link = files["Formelsammlung"]
        assert link["type"] == "link" and link["url"] == "https://example.invalid/formeln"
        assert link["clip_id"] and link["clip_revision"] == 3

        assigned = client.post("/api/drop/Fragen.txt/assign",
                               json={"course_id": course_id, "section_id": section_id}).json()
        merged = [item for item in own(client) if item["name"] == "Fragen.txt"]
        assert len(merged) == 1
        assert merged[0]["imported"] and merged[0]["resource_id"] == assigned["resource_id"]
        assert merged[0]["download_url"] == f"/files/{assigned['version_id']}"
        (folder / "Fragen.txt").write_text("Neu gefragt, länger als vorher?", encoding="utf-8")
        changed = next(item for item in own(client) if item["name"] == "Fragen.txt")
        assert not changed["imported"] and changed["resource_id"] == assigned["resource_id"]


def test_own_files_are_newest_first_and_work_without_a_folder(settings, factory, coordinator):
    with factory() as session:
        session.add_all([
            InboxClip(id="b6a2b0f4-57a6-4d0a-8a15-2f1f3f9d8a11", kind="web", title="Alt",
                      url="https://example.invalid/a", created_at=datetime(2026, 1, 1, tzinfo=UTC)),
            InboxClip(id="c6a2b0f4-57a6-4d0a-8a15-2f1f3f9d8a11", kind="web", title="Neu",
                      url="https://example.invalid/b", created_at=datetime(2026, 2, 1, tzinfo=UTC)),
        ])
        session.commit()
    with client_for(settings, factory, coordinator) as client:
        assert [item["name"] for item in own(client)] == ["Neu", "Alt"]
        assert client.get("/api/library/own").json()["folder"].endswith("drop")


def test_drop_preview_serves_only_images_inside_the_folder(settings, factory, coordinator):
    folder = settings.data_dir / "drop"
    folder.mkdir(parents=True)
    (folder / "Skizze.png").write_bytes(PNG)
    (folder / "seite.html").write_text("<script>alert(1)</script>", encoding="utf-8")
    (folder / "bild.svg").write_text("<svg xmlns='http://www.w3.org/2000/svg'/>", encoding="utf-8")
    with client_for(settings, factory, coordinator) as client:
        shown = client.get("/api/drop/Skizze.png/preview")
        assert shown.status_code == 200 and shown.headers["content-type"] == "image/png"
        assert shown.content == PNG and "sandbox" in shown.headers["content-security-policy"]
        assert client.get("/api/drop/seite.html/preview").status_code == 415
        assert client.get("/api/drop/bild.svg/preview").status_code == 415
        assert client.get("/api/drop/fehlt.png/preview").status_code == 404


def upload(client, name: str, data: bytes):
    return client.post("/api/drop/upload", files={"file": (name, data, "application/octet-stream")})


def test_upload_keeps_the_name_and_never_overwrites(settings, factory, coordinator):
    folder = settings.data_dir / "drop"
    with client_for(settings, factory, coordinator) as client:
        first = upload(client, "Übungsblatt 3.pdf", b"eins")
        assert first.status_code == 201, first.text
        assert first.json()["name"] == "Übungsblatt 3.pdf" and first.json()["size"] == 4
        second = upload(client, "Übungsblatt 3.pdf", b"zwei!")
        assert second.json()["name"] == "Übungsblatt 3 (2).pdf"
        assert (folder / "Übungsblatt 3.pdf").read_bytes() == b"eins"
        assert (folder / "Übungsblatt 3 (2).pdf").read_bytes() == b"zwei!"


def test_upload_makes_unsafe_names_safe(settings, factory, coordinator):
    folder = settings.data_dir / "drop"
    with client_for(settings, factory, coordinator) as client:
        for sent, saved in (("../../weg.txt", "weg.txt"), ("a:b?.txt", "a_b_.txt"), (".env", "env"),
                            ("CON.txt", "_CON.txt"), ("ende. ", "ende")):
            response = upload(client, sent, b"x")
            assert response.status_code == 201, f"{sent}: {response.text}"
            assert response.json()["name"] == saved
        assert sorted(path.name for path in folder.iterdir()) == ["_CON.txt", "a_b_.txt", "ende", "env", "weg.txt"]


def test_upload_rejects_too_large_files_and_leaves_nothing_behind(settings, factory, coordinator, monkeypatch):
    monkeypatch.setattr("app.drop.service.MAX_DROP_SIZE", 3)
    with client_for(settings, factory, coordinator) as client:
        assert upload(client, "gross.bin", b"vier").status_code == 413
        assert list((settings.data_dir / "drop").iterdir()) == []


def test_standby_devices_cannot_upload(settings, factory, coordinator):
    with client_for(settings, factory, coordinator) as client:
        coordinator.close()
        assert upload(client, "a.txt", b"x").status_code == 423


def documents(client, **params) -> dict:
    response = client.get("/api/library/documents", params=params)
    assert response.status_code == 200, response.text
    return response.json()


def portal(factory) -> tuple[int, int]:
    with factory() as session:
        study = Course(source="mycampus", source_id="m", name="Studienverwaltung")
        exams = Course(source="primuss_portal", source_id="p", name="Prüfungsamt")
        teaching = Course(source="moodle", source_id="t", name="Algebra")
        session.add_all([study, exams, teaching])
        session.flush()
        for number in range(1, 4):
            stored(session, Resource(source="mycampus", source_key=f"doc{number}", course_id=study.id, kind="file",
                                     name=f"Bescheid {number}", url=""), f"Bescheid_{number}.pdf", day=number)
        session.add_all([
            Resource(source="mycampus", source_key="link", course_id=study.id, kind="link", name="Portal",
                     url="https://example.invalid/portal", last_seen_at=datetime(2026, 9, 1, tzinfo=UTC)),
            Resource(source="mycampus", source_key="other", course_id=study.id, kind="file", name="Andere Gruppe",
                     url="", group_category="other_group"),
            Resource(source="moodle", source_key="skript", course_id=teaching.id, kind="file", name="Skript", url=""),
        ])
        session.commit()
        return study.id, exams.id


def test_documents_list_portal_collections_only_with_their_counts(settings, factory, coordinator):
    study_id, exams_id = portal(factory)
    with client_for(settings, factory, coordinator) as client:
        body = documents(client)
        assert [(item["id"], item["name"], item["count"]) for item in body["collections"]] == [
            (exams_id, "Prüfungsamt", 0), (study_id, "Studienverwaltung", 4)]
        chosen = documents(client, collection=study_id)
        assert chosen["collection_id"] == study_id
        assert [item["name"] for item in chosen["files"]] == ["Bescheid 3", "Bescheid 2", "Bescheid 1", "Portal"]
        link = chosen["files"][-1]
        assert link["type"] == "link" and link["url"] == "https://example.invalid/portal"
        first = chosen["files"][0]
        assert first["filename"] == "Bescheid_3.pdf" and first["open_url"].startswith("/material/")
        assert first["key"] == f"resource:{first['resource_id']}"


def test_documents_search_sort_and_page(settings, factory, coordinator):
    study_id, _ = portal(factory)
    with client_for(settings, factory, coordinator) as client:
        found = documents(client, collection=study_id, q="bescheid 2")
        assert [item["name"] for item in found["files"]] == ["Bescheid 2"] and found["page"]["total"] == 1
        by_name = documents(client, collection=study_id, sort="name", limit=2, offset=2)
        assert [item["name"] for item in by_name["files"]] == ["Bescheid 3", "Portal"]
        assert by_name["page"] == {"offset": 2, "limit": 2, "total": 4}
        assert client.get("/api/library/documents", params={"collection": 999}).status_code == 404
        assert client.get("/api/library/documents", params={"limit": 101}).status_code == 422


def test_documents_search_and_sorting_ignore_case_for_umlauts(settings, factory, coordinator):
    with factory() as session:
        area = Course(source="mycampus", source_id="m", name="Studienverwaltung")
        session.add(area)
        session.flush()
        session.add_all([Resource(source="mycampus", source_key=name, course_id=area.id, kind="file", name=name,
                                  url="") for name in ("Zeugnis", "Übersicht", "Antrag")])
        session.commit()
    with client_for(settings, factory, coordinator) as client:
        assert [item["name"] for item in documents(client, q="übersicht")["files"]] == ["Übersicht"]
        assert [item["name"] for item in documents(client, q="ÜBER")["files"]] == ["Übersicht"]
        ordered = documents(client, sort="name")["files"]
        assert [item["name"] for item in ordered] == ["Antrag", "Übersicht", "Zeugnis"]


def test_an_unsafe_drop_folder_is_reported_not_crashed(settings, factory, coordinator):
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    (settings.data_dir / "drop").write_text("kein Ordner", encoding="utf-8")
    with client_for(settings, factory, coordinator) as client:
        assert client.get("/api/library/own").status_code == 409
        assert upload(client, "a.txt", b"x").status_code == 409


def test_documents_without_a_portal_are_empty(settings, factory, coordinator):
    with client_for(settings, factory, coordinator) as client:
        assert documents(client) == {"collections": [], "collection_id": None, "files": [],
                                     "page": {"offset": 0, "limit": 60, "total": 0}}


def test_large_files_get_no_preview():
    assert service.preview_for("pdf.pdf", "application/pdf", service.PREVIEW_LIMIT + 1, 5) is None
    assert service.preview_for("a.png", "image/png", 10, 5) == {"kind": "image", "url": "/files/5"}
