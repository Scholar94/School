"""Browser acceptance test against the REAL app code, using tests/fake-firebase.mjs as the backend.
The fake does not enforce Firestore rules, so security-rule behaviour is NOT covered here."""
import re, time, subprocess, threading, http.server, socketserver, os, sys, json, time, urllib.request
from playwright.sync_api import sync_playwright, expect
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); os.chdir(ROOT)
FAKE = 'http://127.0.0.1:9099'; APP = 'http://127.0.0.1:8765'
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header('Cache-Control', 'no-store'); super().end_headers()
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.ThreadingTCPServer(('127.0.0.1', 8765), Q); threading.Thread(target=srv.serve_forever, daemon=True).start()
fake = subprocess.Popen(['node', 'tests/fake-firebase.mjs']); time.sleep(1.2)
CFG = "window.SS_CONFIG={apiKey:'k',projectId:'p',identityBase:'%s/identitytoolkit.googleapis.com/v1',secureTokenBase:'%s/securetoken.googleapis.com/v1',firestoreBase:'%s/v1/projects/p/databases/(default)/documents',driveUploadUrl:'%s/drive'};" % (FAKE, FAKE, FAKE, FAKE)
results = []; fails = []
def diag():
    # Keep every diagnostic independent: auth pages do not contain #view, and a
    # missing locator must never hide the JavaScript/HTTP errors we need.
    out = []
    try:
        pages = [p for c in b.contexts for p in c.pages]
    except Exception as e:
        return 'browser-context-error=' + repr(e)
    for p in pages:
        if 'index.html' not in p.url:
            continue
        details = {'url': p.url, 'js_http_errors': getattr(p, '_errs', [])[-12:]}
        for key, selector in [('toast', '.toast'), ('errors', '.err'), ('root', '#root'), ('view', '#view')]:
            try:
                loc = p.locator(selector)
                details[key] = loc.all_inner_texts()[:3]
            except Exception as e:
                details[key] = 'diagnostic-read-error: ' + repr(e)
        out.append(json.dumps(details, ensure_ascii=False))
    return ' '.join(out)[:5000]
def check(name, fn):
    try: fn(); results.append(('PASS', name)); print('PASS', name, flush=True)
    except Exception as e: results.append(('FAIL', name)); fails.append((name, str(e)[:300])); print('FAIL', name, '->', str(e)[:160].replace('\n', ' '), 'DIAG', diag(), flush=True)
def post(path, body):
    r = urllib.request.Request(FAKE + path, data=json.dumps(body).encode(), method='POST'); return json.load(urllib.request.urlopen(r))
def verify(email): urllib.request.urlopen(FAKE + '/__verify?email=' + email).read()
def dump(): return json.load(urllib.request.urlopen(FAKE + '/__dump'))
PW = 'Strong12345x'
def new_page(b, w=1280, h=800):
    ctx = b.new_context(viewport={'width': w, 'height': h}, service_workers='block', accept_downloads=True); ctx.route('**/firebase-config.js', lambda r: r.fulfill(body=CFG, content_type='application/javascript'))
    pg = ctx.new_page(); errs = []; pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'favicon' not in m.text and 'ERR_FAILED' not in m.text and 'Failed to load resource' not in m.text else None); pg.on('response', lambda r: errs.append('HTTP %s %s' % (r.status, r.url)) if r.status >= 400 and 'platformOwners/' not in r.url else None); pg.on('pageerror', lambda e: errs.append(str(e))); pg._errs = errs; pg.goto(APP + '/index.html'); return pg
def register(pg, email):
    pg.click('[data-act=auth-register]'); pg.fill('#f-email', email); pg.fill('#f-password', PW); pg.click('button[type=submit]'); expect(pg.locator('.okmsg')).to_contain_text('Account created')
def login(pg, email, pw=PW):
    pg.fill('#f-email', email); pg.fill('#f-password', pw); pg.click('button[type=submit]')
with sync_playwright() as p:
    b = p.chromium.launch()
    # ---------- A. Authentication ----------
    pg = new_page(b)
    check('A1 login screen renders', lambda: expect(pg.locator('h1')).to_have_text('ScholarSuite'))
    def weak():
        pg.click('[data-act=auth-register]'); pg.fill('#f-email', 'weak@x.com'); pg.fill('#f-password', 'short'); pg.click('button[type=submit]'); expect(pg.locator('.err')).to_contain_text('Password needs')
    check('A2 weak password rejected', weak)
    pg.click('[data-act=auth-login]')
    check('A3 register admin account', lambda: register(pg, 'admin@green.edu'))
    def unverified():
        login(pg, 'admin@green.edu'); expect(pg.locator('.err')).to_contain_text('Verify your email')
    check('A4 unverified login blocked', unverified)
    verify('admin@green.edu')
    def badlogin():
        login(pg, 'admin@green.edu', 'Wrong12345x'); expect(pg.locator('.err')).to_contain_text('Email or password is incorrect')
    check('A5 invalid password message', badlogin)
    def reset():
        pg.click('[data-act=auth-reset]'); pg.fill('#f-email', 'admin@green.edu'); pg.click('button[type=submit]'); expect(pg.locator('.okmsg')).to_contain_text('reset link')
    check('A6 password reset message (no account enumeration)', reset)
    check('A6b reset email requested from backend', lambda: [o for o in json.load(urllib.request.urlopen(FAKE + '/__oobs')) if o['type'] == 'PASSWORD_RESET'][0])
    # ---------- B. School registration, pending, owner approval ----------
    login(pg, 'admin@green.edu')
    def reg_school():
        expect(pg.locator('h1')).to_have_text('Welcome'); pg.fill('form[data-form=school] #f-name', 'Greenfield Academy'); pg.click('form[data-form=school] button[type=submit]'); expect(pg.locator('.banner')).to_contain_text('Waiting for platform approval')
    check('B1 register school -> pending', reg_school)
    check('B2 school doc has tenantId + pending status', lambda: (lambda d: (d['schools/greenfield-academy']['tenantId'] == 'greenfield-academy' and d['schools/greenfield-academy']['status'] == 'pending') or (_ for _ in ()).throw(AssertionError(d.get('schools/greenfield-academy'))))(dump()))
    pg.click('[data-act=logout]')
    owner = post('/identitytoolkit.googleapis.com/v1/accounts:signUp?key=k', {'email': 'owner@scholarsuite.io', 'password': PW}); verify('owner@scholarsuite.io')
    post('/__seed', {'path': 'platformOwners/' + owner['localId'], 'data': {'ok': True}})
    login(pg, 'owner@scholarsuite.io')
    def owner_nav():
        expect(pg.locator('.role-tag')).to_have_text('Platform owner'); expect(pg.locator('nav a', has_text='Schools')).to_be_visible(); assert pg.locator('nav a', has_text='Students').count() == 0
    check('B3 owner sees owner nav only', owner_nav)
    def approve():
        pg.goto(APP + '/index.html#/schools'); pg.select_option('#f-pkg', 'standard'); pg.click('[data-act=school-active]'); expect(pg.locator('.toast')).to_contain_text('approved'); expect(pg.locator('td .status', has_text='active')).to_be_visible()
    check('B4 owner approves school with package', approve)
    check('B5 trial subscription + audit entry written', lambda: (lambda d: d['schools/greenfield-academy']['subscription']['package'] == 'standard' and any(k.startswith('platformAudit/') for k in d) or (_ for _ in ()).throw(AssertionError('missing')))(dump()))
    pg.click('[data-act=logout]')
    # ---------- C. School admin setup ----------
    login(pg, 'admin@green.edu')
    check('C1 admin dashboard loads', lambda: expect(pg.locator('h1')).to_contain_text('Welcome to Greenfield Academy'))
    def setup():
        pg.goto(APP + '/index.html#/setup'); pg.wait_for_selector('form[data-form=session]')
        pg.fill('form[data-form=session] #f-session', '2026/2027'); pg.click('form[data-form=session] button[type=submit]'); expect(pg.locator('.toast')).to_contain_text('Session saved')
        pg.fill('form[data-form=class-add] #f-name', 'JSS 1'); pg.click('form[data-form=class-add] button[type=submit]'); expect(pg.get_by_role('cell', name='jss-1', exact=True)).to_be_visible()
        pg.fill('form[data-form=subject-add] #f-name', 'Mathematics'); pg.click('form[data-form=subject-add] button[type=submit]'); expect(pg.get_by_role('cell', name='mathematics', exact=True)).to_be_visible()
    check('C2 session, class and subject created', setup)
    def bad_session():
        pg.fill('form[data-form=session] #f-session', '2026/2028'); pg.click('form[data-form=session] button[type=submit]'); expect(pg.locator('.toast')).to_contain_text('consecutive')
    check('C3 invalid session rejected', bad_session)
    def scheme():
        pg.click('[data-act=add-comp]'); rows = pg.locator('#comp-rows tr'); n = rows.count(); rows.nth(n - 1).locator('[name=clabel]').fill('Practical'); rows.nth(n - 1).locator('[name=cmax]').fill('5')
        pg.click('form[data-form=scheme] button[type=submit]'); expect(pg.locator('.toast')).to_contain_text('total 105 marks')
    check('C4 configurable assessment structure (not hard-coded 100)', scheme)
    def reset_scheme():
        pg.locator('#comp-rows tr').last.locator('[name=clabel]').fill(''); pg.click('form[data-form=scheme] button[type=submit]'); expect(pg.locator('.toast')).to_contain_text('total 100 marks')
    check('C5 scheme restored to 100', reset_scheme)
    def add_student():
        pg.goto(APP + '/index.html#/students'); pg.wait_for_selector('form[data-form=student-add]')
        for n, v in [('admissionNo', 'STU-1'), ('firstName', 'Amara'), ('lastName', 'Okafor')]: pg.fill(f'form[data-form=student-add] #f-{n}', v)
        pg.click('form[data-form=student-add] button[type=submit]'); expect(pg.locator('#stu-table td', has_text='Amara')).to_be_visible()
    check('C6 register a student', add_student)
    def dup_student():
        for n, v in [('admissionNo', 'STU-1'), ('firstName', 'Dup'), ('lastName', 'Dup')]: pg.fill(f'form[data-form=student-add] #f-{n}', v)
        pg.click('form[data-form=student-add] button[type=submit]'); expect(pg.locator('.toast')).to_contain_text('already exists')
    check('C7 duplicate admission number prevented atomically', dup_student)
    def csv_import():
        open('/tmp/imp.csv', 'w').write('admissionNo,firstName,lastName,classId,guardianEmail\nSTU-2,Bola,Ade,jss-1,b@x.com\nSTU-1,Dup,Row,jss-1,\nSTU-3,Chi,Eze,nope,\n')
        pg.set_input_files('#csv-file', '/tmp/imp.csv'); expect(pg.locator('#import-summary')).to_contain_text('1 valid row(s), 2 row(s) with errors')
        pg.click('[data-act=import-commit]'); expect(pg.locator('#stu-table td', has_text='Bola')).to_be_visible()
    check('C8 CSV import preview catches duplicate + unknown class, imports valid row', csv_import)
    def search():
        pg.fill('[data-search]', 'bola'); expect(pg.locator('#stu-table tbody tr')).to_have_count(1)
    check('C9 student search filters', search)
    def export_csv():
        with pg.expect_download() as d: pg.click('[data-act=export-students]')
        assert d.value.suggested_filename == 'students.csv'
    check('C10 CSV export downloads', export_csv)
    # ---------- D. Teacher invitation + restricted scope ----------
    def invite():
        pg.goto(APP + '/index.html#/people'); pg.wait_for_selector('form[data-form=invite]')
        pg.fill('form[data-form=invite] #f-email', 'teacher@green.edu'); pg.select_option('form[data-form=invite] #f-role', 'subjectTeacher'); pg.fill('form[data-form=invite] #f-classIds', 'jss-1'); pg.click('form[data-form=invite] button[type=submit]'); expect(pg.locator('#inv-code')).to_be_visible()
    check('D1 admin creates teacher invitation', invite)
    code = pg.locator('#inv-code').inner_text(); school_id = pg.locator('#inv-school').inner_text()
    pg.click('[data-act=logout]')
    tpg = pg
    register(tpg, 'teacher@green.edu'); verify('teacher@green.edu'); login(tpg, 'teacher@green.edu')
    def wrong_invite():
        tpg.fill('form[data-form=join] #f-schoolId', school_id); tpg.fill('form[data-form=join] #f-code', 'WRONGCODE000'); tpg.click('form[data-form=join] button[type=submit]'); expect(tpg.locator('.err')).to_contain_text('invalid')
    check('D2 wrong invitation code rejected', wrong_invite)
    def join():
        tpg.fill('form[data-form=join] #f-schoolId', school_id); tpg.fill('form[data-form=join] #f-code', code); tpg.click('form[data-form=join] button[type=submit]'); expect(tpg.locator('.role-tag')).to_have_text('subjectTeacher')
    check('D3 teacher joins with invitation', join)
    def invite_used():
        d = dump(); assert d[f'schools/{school_id}/invites/{code}']['used'] is True
    check('D4 invitation marked used', invite_used)
    def teacher_nav():
        names = [t.strip() for t in tpg.locator('nav a').all_inner_texts()]; assert 'Score entry' in names and 'Students' in names, names; assert 'School setup' not in names and 'Staff & invitations' not in names and 'Schools' not in names, names
    check('D5 teacher nav hides admin sections', teacher_nav)
    def teacher_direct_url():
        tpg.goto(APP + '/index.html#/setup'); tpg.wait_for_selector('#view'); expect(tpg.locator('h1')).not_to_have_text('School setup')
    check('D6 teacher cannot open /setup by URL (falls back)', teacher_direct_url)
    def teacher_students():
        tpg.goto(APP + '/index.html#/students'); expect(tpg.locator('#stu-table td', has_text='Amara')).to_be_visible(); assert tpg.locator('form[data-form=student-add]').count() == 0
    check('D7 teacher sees assigned-class students, no add form', teacher_students)
    # ---------- E. Score entry, validation, totals, lock ----------
    def load_sheet():
        tpg.goto(APP + '/index.html#/scores'); tpg.wait_for_selector('form[data-form=scores-load]'); tpg.click('form[data-form=scores-load] button[type=submit]'); expect(tpg.locator('#score-sheet tbody tr')).to_have_count(2)
    check('E1 teacher loads assigned class sheet', load_sheet)
    def over_max():
        r = tpg.locator('#score-sheet tbody tr').first; r.locator('input.grid-input').nth(4).fill('75'); tpg.click('form[data-form=scores-save] button[type=submit]'); expect(tpg.locator('.toast')).to_contain_text('between 0 and 60')
    check('E2 score above maximum rejected', over_max)
    def enter():
        rows = tpg.locator('#score-sheet tbody tr')
        for i in range(rows.count()):
            for j, v in enumerate([8, 9, 7, 10, 45 if i == 0 else 30]): rows.nth(i).locator('input.grid-input').nth(j).fill(str(v))
        tpg.click('form[data-form=scores-save] button[type=submit]'); expect(tpg.locator('.toast')).to_contain_text('score sheet(s) saved'); expect(tpg.locator('#score-sheet tbody tr [data-total]').first).to_have_text('79')
    check('E3 enter scores; server-side totals saved and shown', enter)
    def grade():
        grades = tpg.locator('#score-sheet [data-grade]').all_inner_texts(); assert sorted(grades) == ['A', 'B'], grades
    check('E4 grades computed from school scheme', grade)
    def no_lock_for_teacher(): assert tpg.locator('[data-act=lock-all]').count() == 0
    check('E5 teacher has no publish/lock button', no_lock_for_teacher)
    tpg.click('[data-act=logout]')
    login(pg, 'admin@green.edu')
    def lock():
        pg.goto(APP + '/index.html#/scores'); pg.wait_for_selector('form[data-form=scores-load]'); pg.click('form[data-form=scores-load] button[type=submit]'); pg.wait_for_selector('[data-act=lock-all]'); pg.click('[data-act=lock-all]'); expect(pg.locator('.toast')).to_contain_text('2 result(s) published and locked')
    check('E6 admin publishes and locks results', lock)
    def locked_disabled(): expect(pg.locator('#score-sheet input').first).to_be_disabled()
    check('E7 locked scores cannot be edited in the UI', locked_disabled)
    def results_check():
        pg.goto(APP + '/index.html#/results'); pg.wait_for_selector('form[data-form=results-load]'); pg.click('form[data-form=results-load] button[type=submit]'); expect(pg.locator('#result-sheet tbody tr')).to_have_count(2)
        first = pg.locator('#result-sheet tbody tr').first; expect(first).to_contain_text('1/2'); expect(first).to_contain_text('Amara')
    check('E8 results compile positions from locked scores', results_check)
    def printcard():
        pg.evaluate('window.print = () => { window.__printed = true }'); pg.click('[data-act=print-card]'); assert pg.evaluate('window.__printed') is True; expect(pg.locator('#printArea .report-card')).to_contain_text('Amara')
    check('E9 report card renders for printing', printcard)
    def reopen_needs_reason():
        pg.goto(APP + '/index.html#/scores'); pg.wait_for_selector('form[data-form=scores-load]'); pg.click('form[data-form=scores-load] button[type=submit]'); pg.wait_for_selector('[data-act=reopen]')
        pg.once('dialog', lambda d: d.accept('Marking error')); pg.locator('[data-act=reopen]').first.click(); expect(pg.locator('.toast')).to_contain_text('Result reopened')
        h = [v for k, v in dump().items() if '/scores/' in k and v.get('history')]; assert h and h[0]['history'][0]['reason'] == 'Marking error'
    check('E10 reopening records reason in history', reopen_needs_reason)
    # ---------- F. Tenant isolation at the UI level + subscription limits ----------
    def audit_entries(): assert sum(1 for k in dump() if '/auditLogs/' in k) >= 6
    check('F1 audit log entries recorded', audit_entries)
    pg.click('[data-act=logout]')
    exec(open('tests/e2e/part2.py').read())
    exec(open('tests/e2e/part3.py').read())
    # ---------- G. Responsive + console ----------
    for name, (w, h) in {'desktop': (1280, 800), 'tablet': (820, 1180), 'android': (412, 915), 'iphone': (390, 844)}.items():
        def responsive(w=w, h=h, name=name):
            q = new_page(b, w, h); login(q, 'admin@green.edu'); q.wait_for_selector('.app-shell'); q.goto(APP + '/index.html#/students'); q.wait_for_selector('#stu-table')
            overflow = q.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth'); assert overflow <= 1, f'horizontal overflow {overflow}px'
            q.screenshot(path=f'/tmp/shot-{name}.png'); assert not q._errs, q._errs
        check(f'G {name} {w}x{h}: no overflow, no console errors', responsive)
    b.close()
fake.terminate(); srv.shutdown()
for s, n in results: print(s, n)
print(f"\n{sum(1 for s,_ in results if s=='PASS')}/{len(results)} passed")
for n, e in fails: print('FAIL DETAIL', n, '->', e)
sys.exit(1 if fails else 0)
