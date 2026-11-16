"""Loopback-only disposable integration environment; unchanged production Hub.
No fixture auth, fake provider, completion or real institution data.
"""
import json, os
from pathlib import Path
from datetime import datetime, timezone
from fastapi.testclient import TestClient
from app.main import app
from app.modules.refurb_curriculum import import_refurb_curriculum

configuration_path = Path(os.environ['MLV_INTEGRATION_CONFIG'])
configuration = json.loads(configuration_path.read_text())
assert app.state.seeded_test_fixtures is False
assert app.state.pixel_pilot is False
assert not app.state.config.fixture_auth_enabled if hasattr(app.state,'config') else True
if not configuration.get('provisioned'):
    site = configuration['site']
    app.state.identity.bootstrap_admin(site_id=site, site_name='Disposable MLV integration', username='local-admin', display_name='Software test administrator', password=configuration['adminPassword'])
    with TestClient(app) as client:
        def call(method, path, body=None, token=None):
            response = client.request(method, '/api/v1'+path, json=body, headers={'authorization':'Bearer '+token} if token else {})
            if response.status_code >= 400: raise RuntimeError(f'{method} {path}: {response.status_code} {response.text}')
            return response.json()
        admin = call('POST','/auth/login',{'username':'local-admin','password':configuration['adminPassword'],'site_id':site})['token']
        users = {}
        for username, role in [('learner','learner'),('learner-mobile','learner'),('peer','learner'),('stranger','learner'),('teacher','instructor'),('other-teacher','instructor')]:
            users[username] = call('POST','/admin/users',{'username':username,'display_name':'Local software '+username,'password':configuration['password'],'roles':[role]},admin)['user_id']
        package = 'mlv-local-refurb-source-package'
        now = datetime.now(timezone.utc).isoformat()
        app.state.db.execute('INSERT INTO packages(package_id,module_id,title,source_commit,created_at) VALUES (?,?,?,?,?)',(package,'IT_SUPPORT_HARDWARE','Source-bound Refurb software test',configuration['curriculumCommit'],now))
        app.state.db.commit()
        sections = {}
        for name in ['Refurb Bench','Private Refurb']:
            sections[name] = call('POST','/admin/sections',{'package_id':package,'code':name.replace(' ','-'),'title':name,'published':True},admin)['section_id']
        section = sections['Refurb Bench']; private = sections['Private Refurb']
        call('POST',f'/admin/sections/{section}/instructors',{'user_id':users['teacher']},admin)
        call('POST',f'/admin/sections/{private}/instructors',{'user_id':users['other-teacher']},admin)
        enrollments = {}
        for name in ['learner','learner-mobile','peer']:
            enrollments[name] = call('POST',f'/admin/sections/{section}/enrollments',{'user_id':users[name]},admin)
        call('POST',f'/admin/sections/{private}/enrollments',{'user_id':users['stranger']},admin)
        # Explicit SOFTWARE-TEST threshold only; it asserts no human competency.
        import_refurb_curriculum(app.state.db, Path(configuration['curriculumRoot']), configuration['curriculumCommit'], section_id=section, mastery_threshold=1.0)
        app.state.db.commit()
        configuration.update(provisioned=True, users=users, section=section, privateSection=private, packageId=package, enrollments=enrollments)
        configuration_path.write_text(json.dumps(configuration))
    bindings = {sid:{'packageId':package,'catalogTrackId':'IT_SUPPORT_HARDWARE','courseId':'IT_SUPPORT_HARDWARE'} for sid in sections.values()}
    Path(configuration['bindingsPath']).write_text(json.dumps(bindings))
print('Disposable source-bound Hub ready; normal password auth; fixture seeding disabled.',flush=True)
if __name__ == '__main__':
    import uvicorn
    uvicorn.run(app, host='127.0.0.1', port=configuration['hubPort'], workers=1, access_log=False, log_level='warning')
