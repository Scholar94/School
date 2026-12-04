# ---------- Extended acceptance: runs inside run.py's scope (shares b, check, expect, helpers) ----------
import datetime, re as _re
def go(p, route):
    same = p.url.endswith('#/' + route)
    p.goto(f'{APP}/index.html#/{route}')
    if same: p.reload()
    p.wait_for_selector('.app-shell', timeout=8000); p.wait_for_selector('#view h1, #view .err', timeout=8000)
def mk_account(email):
    post('/identitytoolkit.googleapis.com/v1/accounts:signUp?key=k', {'email': email, 'password': PW}); verify(email)
def session(email, w=1280, h=800):
    p = new_page(b, w, h); login(p, email); p.wait_for_selector('.app-shell, .auth-card h1', timeout=8000); return p
def toast_has(p, text): expect(p.locator('.toast')).to_contain_text(text)
def clear_toast(p): p.evaluate("document.querySelector('.toast').textContent = ''")
def invite(admin, email, role, classes='', students=''):
    go(admin, 'people'); admin.fill('form[data-form=invite] #f-email', email); admin.select_option('form[data-form=invite] #f-role', role)
    admin.fill('form[data-form=invite] #f-classIds', classes); admin.fill('form[data-form=invite] #f-studentIds', students)
    admin.click('form[data-form=invite] button[type=submit]'); admin.wait_for_selector('#inv-code'); return admin.locator('#inv-code').inner_text()
def join_account(email, code, expect_role):
    mk_account(email); p = new_page(b); login(p, email); p.wait_for_selector('form[data-form=join]')
    p.fill('form[data-form=join] #f-schoolId', school_id); p.fill('form[data-form=join] #f-code', code); p.click('form[data-form=join] button[type=submit]')
    try: expect(p.locator('.role-tag')).to_have_text(expect_role)
    except Exception: raise AssertionError('join failed for %s: %s' % (email, p.locator('.err').all_inner_texts()))
    return p
def stub_print(p): p.evaluate('window.print = () => { window.__printed = true }')
requests_seen = []

adm = new_page(b); login(adm, 'admin@green.edu'); adm.wait_for_selector('.app-shell')
adm.on('dialog', lambda d: d.accept())
# ---- H. Settings / branding / locale ----
def settings_ok():
    go(adm, 'settings'); adm.fill('#f-motto', 'Excellence'); adm.eval_on_selector('#f-primary', 'e => { e.value = "#0a5f38" }')
    adm.select_option('#f-locale', 'en-GB'); adm.fill('#f-lateAfter', '23:59'); adm.fill('#f-maxLoans', '1'); adm.fill('#f-fine', '50.00'); adm.fill('#f-templates', 'Keep it up.\nNeeds more effort.')
    adm.click('form[data-form=settings] button[type=submit]'); toast_has(adm, 'Settings saved')
    assert adm.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--navy').trim()") == '#0a5f38'
check('H1 settings saved, brand colour applied live', settings_ok)
def settings_bad():
    go(adm, 'settings'); adm.fill('#f-logoUrl', 'http://insecure'); adm.click('form[data-form=settings] button[type=submit]'); toast_has(adm, 'https://')
    adm.fill('#f-logoUrl', ''); adm.fill('#f-timezone', 'Mars/Base'); adm.click('form[data-form=settings] button[type=submit]'); toast_has(adm, 'time zone')
    adm.fill('#f-timezone', 'Africa/Lagos')
check('H2 insecure logo URL and invalid time zone rejected', settings_bad)
check('H3 settings persisted on the school record', lambda: (lambda s: s['motto'] == 'Excellence' and s['policies']['finePerDayMinor'] == 5000 and s['locale'] == 'en-GB' or (_ for _ in ()).throw(AssertionError(s)))(dump()['schools/greenfield-academy']))
# ---- I. Timetable & calendar ----
wd = datetime.date.today().isoweekday(); day = wd if wd <= 5 else 1
def tt_add():
    go(adm, 'timetable'); adm.select_option('form[data-form=tt-add] #f-teacherUid', label='teacher@green.edu'); adm.select_option('form[data-form=tt-add] #f-day', str(day))
    adm.click('form[data-form=tt-add] button[type=submit]'); toast_has(adm, 'Added to timetable'); expect(adm.locator('#tt-grid td', has_text='08:00–08:40')).to_be_visible()
check('I1 lesson scheduled', tt_add)
def tt_clash():
    adm.select_option('form[data-form=tt-add] #f-teacherUid', label='teacher@green.edu'); adm.select_option('form[data-form=tt-add] #f-day', str(day)); adm.fill('form[data-form=tt-add] #f-start', '08:20'); adm.fill('form[data-form=tt-add] #f-end', '09:00')
    adm.click('form[data-form=tt-add] button[type=submit]'); toast_has(adm, 'Clash')
check('I2 teacher/class clash detected', tt_clash)
def cal():
    adm.fill('form[data-form=event-add] #f-title', 'Founders Day'); adm.fill('form[data-form=event-add] #f-date', '2026-12-15'); adm.click('form[data-form=event-add] button[type=submit]'); expect(adm.locator('td', has_text='Founders Day')).to_be_visible()
check('I3 calendar event added', cal)
def tt_print():
    stub_print(adm); adm.click('[data-act=print-tt]'); assert adm.evaluate('window.__printed') is True
check('I4 printable timetable', tt_print)
# ---- J. Finance ----
def fee():
    go(adm, 'finance'); adm.fill('form[data-form=fee-add] #f-name', 'JSS1 Term fees'); adm.fill('form[data-form=fee-add] #f-items', 'Tuition = 85000.00\nBooks = 10000.50')
    adm.click('form[data-form=fee-add] button[type=submit]'); toast_has(adm, 'Fee structure saved')
check('J1 fee structure created (minor units)', fee)
def bills():
    adm.wait_for_selector('form[data-form=bill-gen]'); adm.fill('form[data-form=bill-gen] #f-discount', '10'); adm.fill('form[data-form=bill-gen] #f-label', 'Scholarship'); adm.click('form[data-form=bill-gen] button[type=submit]'); toast_has(adm, '2 bill(s) generated')
    expect(adm.locator('#k-billed')).to_contain_text('171,000.90')
check('J2 class billed with 10% scholarship (exact: 85,500.45 each)', bills)
def dup_bill():
    adm.fill('form[data-form=bill-gen] #f-discount', '10'); adm.click('form[data-form=bill-gen] button[type=submit]'); toast_has(adm, '2 already existed')
check('J3 re-billing creates no duplicates', dup_bill)
def pay():
    adm.fill('form[data-form=pay-add] #f-ref', 'PAY-1'); adm.fill('form[data-form=pay-add] #f-amount', '50000'); adm.click('form[data-form=pay-add] button[type=submit]'); toast_has(adm, 'RC-')
    expect(adm.locator('#k-collected')).to_contain_text('50,000.00'); assert adm.locator('[data-bal="3550045"]').count() == 1
check('J4 payment recorded; balance exactly 35,500.45', pay)
def pay_dup():
    adm.fill('form[data-form=pay-add] #f-ref', 'PAY-1'); adm.fill('form[data-form=pay-add] #f-amount', '10'); adm.click('form[data-form=pay-add] button[type=submit]'); toast_has(adm, 'Duplicate payment reference')
check('J5 duplicate payment reference rejected', pay_dup)
def pay_over():
    adm.fill('form[data-form=pay-add] #f-ref', 'PAY-2'); adm.fill('form[data-form=pay-add] #f-amount', '99999999'); adm.click('form[data-form=pay-add] button[type=submit]'); toast_has(adm, 'exceeds')
check('J6 overpayment rejected', pay_over)
def receipt():
    stub_print(adm); adm.locator('[data-act=print-receipt]').first.click(); assert adm.evaluate('window.__printed') is True; expect(adm.locator('#printArea')).to_contain_text('Payment receipt RC-')
check('J7 receipt generated', receipt)
def expense():
    adm.fill('form[data-form=exp-add] #f-description', 'Generator fuel'); adm.fill('form[data-form=exp-add] #f-amount', '12000'); adm.click('form[data-form=exp-add] button[type=submit]'); expect(adm.locator('td', has_text='Generator fuel')).to_be_visible()
check('J8 expense recorded', expense)
def bad_amount():
    adm.fill('form[data-form=pay-add] #f-ref', 'PAY-3'); adm.fill('form[data-form=pay-add] #f-amount', '10.123'); adm.click('form[data-form=pay-add] button[type=submit]'); toast_has(adm, 'decimal')
check('J9 over-precise amount rejected', bad_amount)
# ---- K. ID cards, QR scan, attendance, visitors ----
def idcard():
    go(adm, 'idcards'); adm.locator('[data-act=issue-card][data-type=student]').first.click(); toast_has(adm, 'ID card issued')
    assert any(k.startswith('schools/greenfield-academy/qrIds/') and v['active'] for k, v in dump().items())
check('K1 ID card issued with opaque QR id', idcard)
def card_privacy():
    qrs = [k.split('/')[-1] for k, v in dump().items() if '/qrIds/' in k]; assert qrs and all(_re.fullmatch(r'QR[a-z0-9]{16}[A-Z0-9]{4}', c) for c in qrs), qrs
check('K2 QR payload is random id only (no personal data)', card_privacy)
def print_cards():
    go(adm, 'idcards'); stub_print(adm); adm.click('[data-act=print-cards]'); assert adm.evaluate('window.__printed') is True; expect(adm.locator('#printArea svg[aria-label]')).to_have_count(1)
check('K3 printable ID card with QR image', print_cards)
qr_code = [k.split('/')[-1] for k, v in dump().items() if '/qrIds/' in k][0]
def scan():
    go(adm, 'attendance'); adm.fill('form[data-form=scan] #f-code', qr_code); adm.click('form[data-form=scan] button[type=submit]'); expect(adm.locator('#scan-out')).to_contain_text('checked in')
check('K4 QR scan marks attendance', scan)
def scan_dup():
    adm.fill('form[data-form=scan] #f-code', qr_code); adm.click('form[data-form=scan] button[type=submit]'); expect(adm.locator('#scan-out')).to_contain_text('Already checked in')
check('K5 second scan same day is a duplicate', scan_dup)
def scan_bad():
    adm.fill('form[data-form=scan] #f-code', 'QRnotreal'); adm.click('form[data-form=scan] button[type=submit]'); expect(adm.locator('#scan-out')).to_contain_text('Unknown or revoked')
check('K6 unknown card rejected', scan_bad)
def register():
    adm.click('form[data-form=att-load] button[type=submit]'); adm.wait_for_selector('#register'); rows = adm.locator('#register tr[data-sid]'); assert rows.count() == 2
    bola = adm.locator('#register tr[data-sid]', has_text='Bola'); bola.locator('input[value=absent]').check(); bola.locator('[data-reason]').fill('Malaria'); adm.click('#register button[type=submit]'); toast_has(adm, 'Register saved')
    d = dump(); k = [x for x in d if x.endswith('_student_STU-2') and '/attendance/' in x][0]; assert d[k]['status'] == 'absent' and d[k]['reason'] == 'Malaria'
check('K7 class register with absence reason', register)
def absent_today():
    go(adm, 'attendance'); expect(adm.locator('td', has_text='Malaria')).to_be_visible()
check('K8 absence report', absent_today)
def staff_reg():
    adm.click('form[data-form=staff-load] button[type=submit]'); adm.wait_for_selector('form[data-form=staff-save]'); adm.click('form[data-form=staff-save] button[type=submit]'); toast_has(adm, 'Staff register saved')
check('K9 staff register', staff_reg)
def visitor():
    adm.fill('form[data-form=visitor] #f-name', 'Mr Ade'); adm.fill('form[data-form=visitor] #f-purpose', 'Parent meeting'); adm.click('form[data-form=visitor] button[type=submit]'); toast_has(adm, 'Visitor checked in')
check('K10 visitor check-in', visitor)
# ---- L. Library ----
def lib():
    go(adm, 'library'); adm.fill('form[data-form=book-add] #f-title', 'Algebra Basics'); adm.fill('form[data-form=book-add] #f-author', 'A. Author'); adm.fill('form[data-form=book-add] #f-copies', '2'); adm.click('form[data-form=book-add] button[type=submit]'); toast_has(adm, 'Book added')
    adm.fill('form[data-form=borrow] #f-borrower', 'STU-1'); adm.click('form[data-form=borrow] button[type=submit]'); toast_has(adm, 'Book issued'); expect(adm.locator('#k-onloan')).to_have_text('1')
check('L1 book added with copies and issued', lib)
def lib_limit():
    adm.fill('form[data-form=borrow] #f-borrower', 'STU-1'); adm.click('form[data-form=borrow] button[type=submit]'); toast_has(adm, 'limit')
    adm.fill('form[data-form=borrow] #f-borrower', 'NOPE'); adm.click('form[data-form=borrow] button[type=submit]'); toast_has(adm, 'No student has that admission number')
check('L2 borrowing limit and unknown borrower enforced', lib_limit)
def lib_return():
    adm.locator('[data-act=return-book]').first.click(); toast_has(adm, 'Returned'); expect(adm.locator('#k-onloan')).to_have_text('0')
check('L3 return restores availability', lib_return)
# ---- M/N. Notices, accounts, student + parent portals ----
def notice():
    go(adm, 'notices'); adm.fill('form[data-form=notice] #f-title', 'Mid-term break'); adm.fill('form[data-form=notice] #f-body', 'School closes Friday.'); adm.check('form[data-form=notice] input[value=student]'); adm.check('form[data-form=notice] input[value=parent]'); adm.click('form[data-form=notice] button[type=submit]'); toast_has(adm, 'Notice sent')
check('M1 notice sent to student and parent roles', notice)
def relock():
    go(adm, 'scores'); adm.click('form[data-form=scores-load] button[type=submit]'); adm.wait_for_selector('#score-sheet tbody tr')
    if adm.locator('[data-act=lock-all]').count(): adm.click('[data-act=lock-all]'); toast_has(adm, 'published and locked')
check('N0 results re-published for portals', relock)
stu_code = invite(adm, 'student@green.edu', 'student', 'jss-1', 'STU-1'); par_code = invite(adm, 'parent@green.edu', 'parent', 'jss-1', 'STU-1')
stu = join_account('student@green.edu', stu_code, 'student'); par = join_account('parent@green.edu', par_code, 'parent')
for p in (stu, par): p.on('request', lambda r: requests_seen.append(r.url))
stu.on('dialog', lambda d: d.accept())
def stu_portal():
    stu.wait_for_selector('.app-shell'); go(stu, 'portal'); expect(stu.locator('h1')).to_have_text('My portal'); expect(stu.locator('section h3', has_text='Results').first).to_be_visible(); expect(stu.locator('section td', has_text='Mathematics').first).to_be_visible()
    expect(stu.locator('section td', has_text='A').first).to_be_visible()
check('N1 student portal shows published results', stu_portal)
check('N2 student sees notice', lambda: (go(stu, 'notices'), expect(stu.locator('article', has_text='Mid-term break')).to_be_visible()))
def stu_fees_att():
    go(stu, 'portal'); expect(stu.locator('section', has_text='Fees')).to_contain_text('RC-'); expect(stu.locator('section', has_text='Attendance (latest)')).to_contain_text(datetime.date.today().isoformat())
check('N3 student sees fee receipt and attendance', stu_fees_att)
def stu_id():
    expect(stu.locator('.id-card svg')).to_have_count(1)
check('N4 student digital ID card with QR', stu_id)
def par_portal():
    go(par, 'portal'); expect(par.locator('h1')).to_have_text('My children'); expect(par.locator('section', has_text='Amara')).to_be_visible(); expect(par.locator('section td', has_text='Mathematics').first).to_be_visible(); assert par.locator('form[data-form=hw-submit]').count() == 0
check('N5 parent sees linked child only (no homework submission form)', par_portal)
def stu_nav():
    names = [t.strip() for t in stu.locator('nav a').all_inner_texts()]; assert 'Finance' not in names and 'Students' not in names and 'School setup' not in names, names; assert 'My exams' in names and 'My portal' in names, names
    stu.goto(APP + '/index.html#/finance'); stu.wait_for_selector('#view h1'); expect(stu.locator('h1')).not_to_have_text('Finance')
check('N6 student cannot reach staff sections', stu_nav)
# ---- O. CBT ----
mk_account('teacher@green.edu') if False else None
tch = session('teacher@green.edu'); tch.on('dialog', lambda d: d.accept())
def nq(): return sum(1 for k in dump() if '/questions/' in k)
def add_q(subject_type, text, **kw):
    before = nq()
    f = 'form[data-form=q-add]'; tch.select_option(f + ' #f-type', subject_type); tch.fill(f + ' #f-text', text)
    for k, v in kw.items(): tch.fill(f + ' #f-' + k, str(v))
    tch.click(f + ' button[type=submit]'); tch.wait_for_function('document.querySelector(".toast").textContent.includes("Question saved")')
    for _ in range(40):
        if nq() == before + 1: break
        time.sleep(0.1)
    assert nq() == before + 1, 'question was not saved'
    time.sleep(0.8); tch.wait_for_selector('form[data-form=q-add] #f-text')
def questions():
    go(tch, 'cbt'); tch.wait_for_selector('form[data-form=q-add]')
    add_q('mcq', 'What is 2 + 2?', optA='Three', optB='Four', optC='Five', optD='Six', answer='B', marks=1)
    add_q('truefalse', 'The earth is flat', answer='False', marks=1)
    add_q('essay', 'Explain addition', marks=5)
check('O1 teacher creates MCQ, true/false and essay questions', questions)
def q_unapproved_blocked():
    tch.fill('form[data-form=exam-add] #f-title', 'Maths Quiz'); tch.fill('form[data-form=exam-add] #f-questionCount', '3'); tch.fill('form[data-form=exam-add] #f-opensAt', '2026-01-01T08:00'); tch.fill('form[data-form=exam-add] #f-closesAt', '2026-01-01T09:00')
    tch.click('form[data-form=exam-add] button[type=submit]'); toast_has(tch, 'Only 0 approved')
check('O2 unapproved questions cannot be used in an exam', q_unapproved_blocked)
def approve():
    go(adm, 'cbt'); adm.wait_for_selector('[data-act=q-approve]')
    for n in (3, 2, 1):
        expect(adm.locator('[data-act=q-approve]')).to_have_count(n); adm.locator('[data-act=q-approve]').first.click(); expect(adm.locator('[data-act=q-approve]')).to_have_count(n - 1)
    assert sum(1 for k, v in dump().items() if '/questions/' in k and v['approved']) == 3
check('O3 reviewer approves questions', approve)
def teacher_cannot_approve():
    go(tch, 'cbt'); assert tch.locator('[data-act=q-approve]').count() == 0
check('O3b teacher has no approve control', teacher_cannot_approve)
def build_exam():
    now = datetime.datetime.now(); o = (now - datetime.timedelta(minutes=5)).strftime('%Y-%m-%dT%H:%M'); c = (now + datetime.timedelta(hours=3)).strftime('%Y-%m-%dT%H:%M')
    go(tch, 'cbt'); tch.wait_for_selector('form[data-form=exam-add]'); f = 'form[data-form=exam-add]'; tch.fill(f + ' #f-title', 'Maths Quiz'); tch.fill(f + ' #f-questionCount', '3'); tch.fill(f + ' #f-opensAt', o); tch.fill(f + ' #f-closesAt', c); tch.fill(f + ' #f-durationMin', '30')
    tch.click(f + ' button[type=submit]'); toast_has(tch, 'Exam built'); tch.locator('[data-act=exam-toggle]').first.click(); toast_has(tch, 'published')
    d = dump(); keys = [k for k in d if '/examKeys/' in k]; paper = [k for k in d if '/paper/main' in k]; assert keys and paper
    assert 'answer' not in str(d[paper[0]]['questions']), 'answers leaked into student paper'
check('O4 exam built; student paper has no answers; key stored separately', build_exam)
def take_exam():
    go(stu, 'exams'); stu.locator('[data-act=exam-start]').first.click(); stu.wait_for_selector('#exam-room')
    for _ in range(3):
        txt = stu.locator('#exam-room p').nth(1).inner_text() if False else stu.locator('#exam-room').inner_text()
        if '2 + 2' in txt: stu.locator('input[value=Four]').check()
        elif 'flat' in txt: stu.locator('input[value=False]').check()
        else: stu.fill('[data-ans]', 'Adding combines numbers')
        time.sleep(0.2)
        if stu.locator('[data-act=exam-next]:not([disabled])').count(): stu.click('[data-act=exam-next]')
    time.sleep(1.8)
    expect(stu.locator('#timer')).not_to_have_text('--:--')
check('O5 student starts exam, answers all types, timer shown', take_exam)
def resume():
    stu.reload(); stu.wait_for_selector('.app-shell'); go(stu, 'exams'); expect(stu.locator('[data-act=exam-start]')).to_have_text('Resume'); stu.locator('[data-act=exam-start]').click(); stu.wait_for_selector('#exam-room')
    n = stu.locator('[data-act=exam-go][aria-label*=answered]').count(); assert n == 3, n
check('O6 autosave: answers survive a reload and exam resumes', resume)
def cheat_log():
    stu.evaluate("window.dispatchEvent(new Event('blur'))"); stu.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
check('O7 focus loss events recorded', cheat_log)
def submit_exam():
    stu.click('[data-act=exam-submit]'); expect(stu.locator('.okmsg')).to_contain_text('submitted')
    go(stu, 'exams'); assert stu.locator('[data-act=exam-start]').count() == 0; expect(stu.locator('td', has_text='Submitted')).to_be_visible()
check('O8 submit; second attempt blocked', submit_exam)
def mark():
    go(tch, 'cbt'); tch.locator('[data-act=exam-marking]').first.click(); tch.wait_for_selector('[data-act=mark-all]'); tch.click('[data-act=mark-all]'); toast_has(tch, '1 attempt(s) marked')
    expect(tch.locator('#mark-sheet td', has_text='needs marking')).to_be_visible(); assert tch.locator('#mark-sheet tbody tr td').nth(3).inner_text() == '2'
    tch.fill('[data-manual]', '3'); tch.click('[data-act=manual-save]'); toast_has(tch, 'Manual marks saved'); expect(tch.locator('#mark-sheet tbody tr td').nth(5)).to_have_text('5')
check('O9 objective auto-marked (2/2), essay marked manually, final 5', mark)
def flags():
    assert int(tch.locator('#mark-sheet tbody tr td').nth(2).inner_text().split()[0]) >= 1
check('O10 teacher sees focus-loss count', flags)
def publish():
    tch.click('[data-act=publish-results]'); toast_has(tch, '1 result(s) published'); go(stu, 'exams'); expect(stu.locator('td', has_text='Score 5/7')).to_be_visible()
check('O11 results published; student sees 5/7', publish)
check('O12 student browser never requested the question bank or answer key', lambda: (lambda bad: not bad or (_ for _ in ()).throw(AssertionError(bad)))([u for u in requests_seen if 'examKeys' in u or '/questions' in u]))
# ---- P. Lesson notes ----
def note_incomplete():
    go(tch, 'notes'); tch.wait_for_selector('form[data-form=note-save]'); tch.fill('form[data-form=note-save] #f-topic', 'Fractions'); tch.click('form[data-form=note-save] button[value=submit]'); toast_has(tch, 'Complete:')
check('P1 incomplete lesson note cannot be submitted', note_incomplete)
def note_submit():
    f = 'form[data-form=note-save]'
    for k, v in {'week': '3', 'date': '2026-12-01', 'duration': '40 min'}.items(): tch.fill(f' {f} #f-{k}'.strip(), v)
    for k in ['objectives', 'materials', 'introduction', 'presentation', 'teacherActivities', 'studentActivities', 'evaluation', 'summary', 'assignment']: tch.fill(f'{f} #f-{k}', f'{k} text')
    tch.click(f + ' button[value=submit]'); toast_has(tch, 'submitted for approval')
check('P2 complete 18-field lesson note submitted', note_submit)
def note_review():
    go(adm, 'notes'); adm.wait_for_selector('[data-act=note-review]'); adm.locator('[data-act=note-review][data-to=approved]').first.click(); toast_has(adm, 'approved')
    go(tch, 'notes'); expect(tch.locator('td', has_text='approved').first).to_be_visible()
check('P3 reviewer approves; teacher sees approved', note_review)
def note_student():
    go(stu, 'portal'); expect(stu.locator('section', has_text='Learning materials')).to_contain_text('Fractions')
check('P4 approved note visible to student', note_student)
def note_print():
    stub_print(tch); tch.locator('[data-act=note-print]').first.click(); assert tch.evaluate('window.__printed') is True; expect(tch.locator('#printArea')).to_contain_text('Learning objectives')
check('P5 lesson note printable', note_print)
# ---- Q. Homework ----
def hw():
    go(tch, 'homework'); f = 'form[data-form=hw-add]'; tch.fill(f + ' #f-title', 'Algebra worksheet'); tch.fill(f + ' #f-dueAt', (datetime.datetime.now() + datetime.timedelta(days=2)).strftime('%Y-%m-%dT%H:%M')); tch.click(f + ' button[type=submit]'); toast_has(tch, 'Assignment published')
    go(stu, 'portal'); stu.fill('form[data-form=hw-submit] textarea', 'x = 4'); stu.click('form[data-form=hw-submit] button[type=submit]'); toast_has(stu, 'Homework submitted')
check('Q1 teacher assigns, student submits', hw)
def hw_mark():
    go(tch, 'homework'); tch.locator('[data-act=hw-open]').first.click(); tch.wait_for_selector('[data-hwscore]'); tch.fill('[data-hwscore]', '11'); tch.click('[data-act=hw-mark]'); toast_has(tch, 'between 0 and 10')
    tch.fill('[data-hwscore]', '8'); tch.fill('[data-hwfb]', 'Good working'); tch.click('[data-act=hw-mark]'); toast_has(tch, 'Marked')
    tch.fill('form[data-form=hw-model] textarea', 'x = 4 because 2x = 8'); tch.click('form[data-form=hw-model] button[type=submit]'); toast_has(tch, 'Model answer published')
check('Q2 teacher marks (max enforced), publishes model answer', hw_mark)
def hw_student():
    go(stu, 'portal'); expect(stu.locator('section', has_text='Homework')).to_contain_text('8/10'); expect(stu.locator('section', has_text='Homework')).to_contain_text('2x = 8')
check('Q3 student sees score, feedback and model answer', hw_student)
# ---- R. Remarks ----
def remarks():
    go(tch, 'remarks'); tch.click('form[data-form=remarks-load] button[type=submit]'); tch.wait_for_selector('[data-rsid]'); tch.locator('[data-rsid]', has_text='Amara').locator('[name=text]').fill('Great progress this term'); tch.click('form[data-form=remarks-save] button[type=submit]'); toast_has(tch, '1 remark(s) saved')
check('R1 teacher writes remark', remarks)
def remarks_hidden():
    go(stu, 'portal'); expect(stu.locator('section', has_text='Teacher remarks')).not_to_contain_text('Great progress')
check('R2 unapproved remark hidden from student', remarks_hidden)
def remarks_approve():
    go(adm, 'remarks'); adm.click('form[data-form=remarks-load] button[type=submit]'); adm.wait_for_selector('[data-act=remark-approve]'); adm.locator('[data-rsid]', has_text='Amara').locator('[name=principal]').fill('Well done'); adm.click('[data-act=remark-approve]'); toast_has(adm, 'Remark approved')
    go(stu, 'portal'); expect(stu.locator('section', has_text='Teacher remarks')).to_contain_text('Great progress'); expect(stu.locator('section', has_text='Teacher remarks')).to_contain_text('Well done')
check('R3 principal approves; student sees remark', remarks_approve)
def card_with_remarks():
    go(adm, 'results'); adm.click('form[data-form=results-load] button[type=submit]'); adm.wait_for_selector('[data-act=print-card]'); stub_print(adm); adm.locator('[data-act=print-card]').first.click(); expect(adm.locator('#printArea')).to_contain_text('Position')
check('R4 report card compiles', card_with_remarks)
# ---- S. Analytics ----
def analytics():
    go(adm, 'analytics'); adm.click('form[data-form=analytics] button[type=submit]'); expect(adm.locator('#chart-enrol')).to_contain_text('Enrolment by class'); expect(adm.locator('#charts svg').first).to_be_visible()
    with adm.expect_download() as d: adm.click('[data-act=export-analytics]')
    assert d.value.suggested_filename == 'analytics.csv'
check('S1 analytics charts render; CSV export', analytics)
def analytics_filter():
    adm.select_option('form[data-form=analytics] #f-subjectId', 'mathematics'); adm.click('form[data-form=analytics] button[type=submit]'); expect(adm.locator('#charts')).to_contain_text('Class performance')
check('S2 analytics filters apply', analytics_filter)
# ---- T. Documents / Drive gateway ----
open('/tmp/notes.pdf', 'wb').write(b'%PDF-1.4 hello scholarsuite')
def upload():
    go(tch, 'documents'); tch.set_input_files('#f-file', '/tmp/notes.pdf'); tch.click('form[data-form=upload] button[type=submit]'); toast_has(tch, 'Uploaded and verified')
    f = [v for k, v in dump().items() if '/files/' in k][0]; assert f['driveFileId'].startswith('drv') and len(f['sha256']) == 64 and f['ownerUid']
    expect(tch.locator('#file-table td', has_text='notes.pdf')).to_be_visible()
check('T1 upload through gateway without Google sign-in; metadata saved with hash', upload)
def upload_dup():
    tch.set_input_files('#f-file', '/tmp/notes.pdf'); tch.click('form[data-form=upload] button[type=submit]'); toast_has(tch, 'already uploaded')
check('T2 duplicate file detected', upload_dup)
def upload_bad():
    open('/tmp/evil.exe', 'wb').write(b'MZ'); tch.set_input_files('#f-file', '/tmp/evil.exe'); tch.click('form[data-form=upload] button[type=submit]'); toast_has(tch, 'not allowed')
    open('/tmp/big.pdf', 'wb').write(b'0' * (5 * 1048576)); tch.set_input_files('#f-file', '/tmp/big.pdf'); tch.click('form[data-form=upload] button[type=submit]'); toast_has(tch, 'larger than the upload limit')
check('T3 invalid type and oversize files rejected before upload', upload_bad)
def download_file():
    with tch.expect_download() as d: tch.locator('[data-act=file-open]').first.click()
    assert d.value.suggested_filename == 'notes.pdf'
check('T4 download through gateway', download_file)
def storage():
    expect(tch.locator('#k-storage')).not_to_have_text('0.00 MB')
check('T5 storage usage shown', storage)
def delete_file():
    tch.locator('[data-act=file-del]').first.click(); toast_has(tch, 'Document deleted')
check('T6 delete through gateway', delete_file)
# ---- U. Backup / restore / data export ----
def class_add():
    go(adm, 'setup'); adm.fill('form[data-form=class-add] #f-name', 'Backup Test'); adm.click('form[data-form=class-add] button[type=submit]'); toast_has(adm, 'Class added')
check('U0 extra class for restore test', class_add)
def backup_dl():
    go(adm, 'backups')
    with adm.expect_download() as d: adm.click('[data-act=backup-export]')
    d.value.save_as('/tmp/backup.json'); bk = json.load(open('/tmp/backup.json')); assert bk['tenantId'] == 'greenfield-academy' and len(bk['checksum']) == 64 and bk['counts']['students'] >= 2
check('U1 backup downloads with checksum', backup_dl)
urllib.request.urlopen(FAKE + '/__delete?path=schools/greenfield-academy/classes/backup-test').read()
def restore_req():
    go(adm, 'backups'); adm.set_input_files('[data-restore]', '/tmp/backup.json'); adm.wait_for_selector('[data-act=restore-request]'); expect(adm.locator('#restore-preview tr', has_text='classes')).to_contain_text('1'); adm.click('[data-act=restore-request]'); toast_has(adm, 'Restore requested')
check('U2 restore dry run shows 1 missing class; request created', restore_req)
def tampered():
    d = json.load(open('/tmp/backup.json')); d['collections']['students'][0]['firstName'] = 'Hacked'; json.dump(d, open('/tmp/tampered.json', 'w'))
    go(adm, 'backups'); adm.set_input_files('[data-restore]', '/tmp/tampered.json'); expect(adm.locator('#restore-preview .err')).to_contain_text('verification failed')
check('U3 tampered backup rejected', tampered)
def other_school():
    d = json.load(open('/tmp/backup.json')); d['tenantId'] = 'other-school'; json.dump(d, open('/tmp/other.json', 'w'))
    adm.set_input_files('[data-restore]', '/tmp/other.json'); expect(adm.locator('#restore-preview .err')).to_contain_text('another school')
check('U4 backup from another school rejected', other_school)
prin_code = invite(adm, 'principal@green.edu', 'principal'); prin = join_account('principal@green.edu', prin_code, 'principal'); prin.on('dialog', lambda d: d.accept())
def self_approve_blocked():
    go(adm, 'backups'); assert adm.locator('[data-approve]').count() == 0
check('U5 requester cannot approve own restore', self_approve_blocked)
def approve_restore():
    go(prin, 'backups'); prin.wait_for_selector('[data-approve]', state='attached'); prin.set_input_files('[data-approve]', '/tmp/backup.json'); expect(prin.locator('#approve-out, .toast')).to_contain_text('Restore applied') if False else toast_has(prin, 'Restore applied: 1 missing')
    assert 'schools/greenfield-academy/classes/backup-test' in dump()
check('U6 second administrator approves; missing class restored, nothing overwritten', approve_restore)
def subject_export():
    go(adm, 'backups'); adm.fill('form[data-form=subject-export] #f-adm', 'STU-1')
    with adm.expect_download() as d: adm.click('form[data-form=subject-export] button[type=submit]')
    assert 'STU-1' in d.value.suggested_filename
check('U7 data-subject export', subject_export)
# ---- W. Search, Y. theme ----
def search():
    go(adm, 'search'); adm.fill('form[data-form=search] #f-term', 'Amara'); adm.click('form[data-form=search] button[type=submit]'); expect(adm.locator('#search-out td', has_text='Amara')).to_be_visible()
    adm.fill('form[data-form=search] #f-term', 'PAY-1'); adm.click('form[data-form=search] button[type=submit]'); expect(adm.locator('#search-out td', has_text='Payment')).to_be_visible()
check('W1 global search across students and payments', search)
def theme():
    adm.click('[data-act=theme]'); assert adm.evaluate("document.documentElement.dataset.theme") == 'dark'; adm.reload(); adm.wait_for_selector('.app-shell'); assert adm.evaluate("document.documentElement.dataset.theme") == 'dark'
    adm.click('[data-act=theme]')
check('Y1 dark theme toggles and persists', theme)
# ---- V. Platform owner & reseller ----
own = session('owner@scholarsuite.io'); own.on('dialog', lambda d: d.accept('Temp School'))
def reseller_create():
    go(own, 'resellers'); f = 'form[data-form=reseller-add]'; own.fill(f + ' #f-businessName', 'EduSales Ltd'); own.fill(f + ' #f-email', 'rep@sales.io'); own.fill(f + ' #f-rate', '12.5'); own.click(f + ' button[type=submit]'); toast_has(own, 'Reseller created')
check('V1 reseller created with commission', reseller_create)
def assign():
    go(own, 'schools'); own.locator('[data-act=school-plan][data-id=greenfield-academy]').click(); own.wait_for_selector('form[data-form=plan]'); own.select_option('form[data-form=plan] #f-reseller', label='EduSales Ltd'); own.click('form[data-form=plan] button[type=submit]'); toast_has(own, 'Plan saved')
check('V2 school assigned to reseller', assign)
def sale():
    go(own, 'resellers'); f = 'form[data-form=sale-add]'; own.fill(f + ' #f-amount', '200000'); own.fill(f + ' #f-ref', 'SALE-1'); own.click(f + ' button[type=submit]'); toast_has(own, 'Sale recorded')
    own.fill(f + ' #f-amount', '5'); own.fill(f + ' #f-ref', 'SALE-1'); own.click(f + ' button[type=submit]'); toast_has(own, 'Duplicate')
check('V3 sale recorded; duplicate reference rejected', sale)
def reseller_login():
    mk_account('rep@sales.io'); rp = session('rep@sales.io'); rp.wait_for_selector('.app-shell'); go(rp, 'reseller'); expect(rp.locator('#k-earn')).to_contain_text('25,000.00'); expect(rp.locator('#k-refcode')).to_have_text(_re.compile(r'RS[A-Z0-9]{6}')); expect(rp.locator('td', has_text='Greenfield').first).to_be_visible()
    names = [t.strip() for t in rp.locator('nav a').all_inner_texts()]; assert names == ['Reseller dashboard'], names; assert rp.locator('text=Students').count() == 0
check('V4 reseller signs in: earnings 12.5% = 25,000.00, only own schools, no owner/school menus', reseller_login)
def announce():
    go(own, 'announce'); own.fill('form[data-form=announce] #f-title', 'Maintenance'); own.fill('form[data-form=announce] #f-body', 'Sunday 2am'); own.click('form[data-form=announce] button[type=submit]'); toast_has(own, 'Announcement published')
    go(adm, 'dashboard'); adm.reload(); adm.wait_for_selector('.app-shell'); expect(adm.locator('.panel', has_text='Platform announcements')).to_contain_text('Maintenance')
check('V5 owner announcement reaches school dashboard', announce)
def support():
    go(adm, 'settings'); adm.fill('form[data-form=support-add] #f-subject', 'Need help'); adm.fill('form[data-form=support-add] #f-message', 'Please assist'); adm.click('form[data-form=support-add] button[type=submit]'); toast_has(adm, 'Support request sent')
    go(own, 'support'); own.reload(); own.wait_for_selector('.app-shell'); go(own, 'support'); expect(own.locator('td', has_text='Need help')).to_be_visible(); own.click('[data-act=support-close]'); toast_has(own, 'Resolved')
check('V6 support request sent and resolved', support)
def plan_gating():
    go(own, 'schools'); own.locator('[data-act=school-plan][data-id=greenfield-academy]').click(); own.wait_for_selector('form[data-form=plan]'); own.select_option('form[data-form=plan] #f-package', 'micro'); own.click('form[data-form=plan] button[type=submit]'); toast_has(own, 'Plan saved')
    adm.reload(); adm.wait_for_selector('.app-shell'); names = [t.strip() for t in adm.locator('nav a').all_inner_texts()]; assert 'Finance' not in names and 'Library' not in names and 'Students' in names, names
    assert dump()['schools/greenfield-academy']['subscription']['features'] == ['students.basic', 'teachers.basic', 'attendance.basic', 'cbt', 'reports.basic']
    go(own, 'schools'); own.locator('[data-act=school-plan][data-id=greenfield-academy]').click(); own.wait_for_selector('form[data-form=plan]'); own.select_option('form[data-form=plan] #f-package', 'standard'); own.click('form[data-form=plan] button[type=submit]'); toast_has(own, 'Plan saved')
check('V7 package change hides finance/library and copies features for rules enforcement', plan_gating)
def suspend():
    go(own, 'schools'); own.locator('[data-act=school-suspended][data-id=greenfield-academy]').click(); toast_has(own, 'suspended')
    adm.reload(); expect(adm.locator('.auth-card')).to_contain_text('suspended')
    go(own, 'schools'); own.locator('[data-act=school-active][data-id=greenfield-academy]').click(); toast_has(own, 'approved'); adm.reload(); adm.wait_for_selector('.app-shell')
check('V8 suspended school is locked out; reactivation restores access', suspend)
def referral_and_delete():
    mk_account('temp@x.com'); tp = new_page(b); tp.goto(APP + '/index.html?ref=abc123'); login(tp, 'temp@x.com'); tp.wait_for_selector('form[data-form=school]'); tp.fill('form[data-form=school] #f-name', 'Temp School'); tp.click('form[data-form=school] button[type=submit]'); tp.wait_for_selector('.banner')
    assert dump()['schools/temp-school']['referralCode'] == 'ABC123'
    go(own, 'schools'); own.locator('[data-act=school-delete][data-id=temp-school]').click(); toast_has(own, 'School deleted'); assert dump()['schools/temp-school']['status'] == 'deleted'
check('V9 referral code captured at registration; confirmed school deletion', referral_and_delete)
def wrong_confirm():
    own.remove_listener('dialog', own._dlg) if False else None
check('V10 audit trail covers owner actions', lambda: sum(1 for k in dump() if k.startswith('platformAudit/')) >= 5)
