"""Exercise exact data across Hub versions using only a disposable test DB."""
import json
import os
from pathlib import Path
import sys

from fastapi.testclient import TestClient
from app.main import HubConfig, create_app
from app.modules.assessment_lifecycle import ServiceError
from app.modules.refurb_curriculum import import_refurb_curriculum
from refurb_test_support import LEARNER, NOW, SECTION, TEACHER, build_hub

DCO_SECTION = "digital-confidence-campus-test"
DCO_PACKAGE = "digital-confidence-campus-package"


def main():
    mode, db_path = sys.argv[1:]
    db = Path(db_path).resolve()
    if os.environ.get("WAIKE_ENV") != "test" or not db.parent.name.startswith("mlv-waike-compat-"):
        raise RuntimeError("Disposable test DB required")
    if mode in ("bootstrap", "dco") and not db.exists():
        app, headers, _, _ = build_hub(db)
        if mode == "dco":
            provision_digital_confidence(app)
    elif mode == "resume" and db.is_file():
        os.environ["WAIKE_REFURB_CURRICULUM_COMMIT"] = os.environ["WAIKE_REFURB_TEST_SOURCE_COMMIT"]
        os.environ["WAIKE_REFURB_CASE_KEY"] = "disposable-combined-test-key-never-for-deployment"
        app = create_app(HubConfig(fixture_auth_enabled=False, production_auth_enabled=True), db_path=db, seed=False)
        headers = None
    else:
        raise RuntimeError("Expected fresh bootstrap or existing test DB")
    with TestClient(app) as client:
        print(json.dumps({"id": 0, "headers": headers, "section": SECTION,
                          **({"dco_section": DCO_SECTION, "dco_package": DCO_PACKAGE} if mode == "dco" else {})}), flush=True)
        for line in sys.stdin:
            message = json.loads(line)
            if message["kind"] == "stop":
                break
            try:
                if message["kind"] == "probe_repin":
                    result = probe_repin(app.state.db, message)
                else:
                    response = client.request(message["method"], message["path"],
                                              headers=message["headers"], json=message.get("body"))
                    result = {"status": response.status_code, "body": response.json()}
                record = {"id": message["id"], "result": result}
            except Exception as error:
                record = {"id": message["id"], "error": str(error)}
            print(json.dumps(record), flush=True)


def provision_digital_confidence(app):
    from app.modules.refurb_curriculum import (
        ATTACHMENT_ASSIGNMENT, ATTACHMENT_CURRICULUM_REVISION, DIGITAL_CONFIDENCE_TRACK,
        import_digital_confidence_attachment,
    )
    conn = app.state.db
    conn.execute("""INSERT INTO packages(package_id,module_id,title,source_commit,created_at)
                    VALUES (?,?,'Digital Confidence',?,?)""",
                 (DCO_PACKAGE, DIGITAL_CONFIDENCE_TRACK, ATTACHMENT_CURRICULUM_REVISION, NOW))
    conn.execute("""INSERT INTO sections(section_id,site_id,package_id,code,title,published,created_at)
                    VALUES (?,'combined-test-site',?,'DCO-W07','Digital Confidence',1,?)""",
                 (DCO_SECTION, DCO_PACKAGE, NOW))
    conn.execute("""INSERT INTO enrollments(enrollment_id,section_id,user_id,status,enrolled_at)
                    VALUES ('digital-confidence-enrollment',?,?,'active',?)""", (DCO_SECTION, LEARNER, NOW))
    conn.execute("INSERT INTO section_instructors VALUES (?,?,?)", (DCO_SECTION, TEACHER, NOW))
    imported = import_digital_confidence_attachment(
        conn, Path(os.environ["WAIKE_DCO_TEST_SOURCE_ROOT"]), ATTACHMENT_CURRICULUM_REVISION,
        section_id=DCO_SECTION, mastery_threshold=1.0,
    )
    if imported["assignment_ids"] != [ATTACHMENT_ASSIGNMENT]:
        raise RuntimeError("Exact Digital Confidence work order required")
    conn.commit()


def probe_repin(conn, message):
    """Only test the conflict path. Roll back even the changed package binding."""
    source = Path(message["source"])
    pin = message["pin"]

    def import_error():
        try:
            import_refurb_curriculum(conn, source, pin, section_id=SECTION, mastery_threshold=1.0)
        except ServiceError as error:
            return error.code
        raise RuntimeError("Expected the importer to reject changing a pre-existing cohort")

    missing_binding = import_error()
    conn.execute("SAVEPOINT fixture_repin")
    try:
        conn.execute("UPDATE packages SET source_commit=?", (pin,))
        binding_conflict = import_error()
    finally:
        conn.execute("ROLLBACK TO SAVEPOINT fixture_repin")
        conn.execute("RELEASE SAVEPOINT fixture_repin")
    return {"unchanged_package": missing_binding, "rebound_package": binding_conflict}


if __name__ == "__main__":
    main()
