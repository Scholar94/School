# ---------- Part 3: lifecycle, allocation, bulk imports, matching/image CBT, offline, custom roles, fines, report card ----------
PNG = bytes.fromhex('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082')
stu.context.route('https://img.example/**', lambda r: r.fulfill(body=PNG, content_type='image/png'))
adm.context.route('https://img.example/**', lambda r: r.fulfill(body=PNG, content_type='image/png'))
# ---- Matching + image questions through a full exam ----
def new_question_types():
    go(tch, 'cbt'); tch.wait_for_selector('form[data-form=q-add]'); f = 'form[data-form=q-add]'; before = nq()
    tch.select_option(f + ' #f-type', 'matching'); tch.fill(f + ' #f-text', 'Match the animal to its sound'); tch.fill(f + ' #f-pairs', 'Cat = Meow\nDog = Bark'); tch.fill(f + ' #f-marks', '2'); tch.click(f + ' button[type=submit]')
    for _ in range(40):
        if nq() == before + 1: break
        time.sleep(0.1)
    assert nq() == before + 1; time.sleep(1); tch.wait_for_selector(f + ' #f-text')
    tch.select_option(f + ' #f-type', 'mcq'); tch.fill(f + ' #f-text', 'Identify the shape in the diagram'); tch.fill(f + ' #f-imageUrl', 'https://img.example/shape.png'); tch.fill(f + ' #f-optA', 'Circle'); tch.fill(f + ' #f-optB', 'Square'); tch.fill(f + ' #f-answer', 'A'); tch.fill(f + ' #f-marks', '1'); tch.click(f + ' button[type=submit]')
    for _ in range(40):
        if nq() == before + 2: break
        time.sleep(0.1)
    assert nq() == before + 2
check('AA1 matching and image questions created', new_question_types)
def reject_http_image():
    time.sleep(1); f = 'form[data-form=q-add]'; tch.wait_for_selector(f + ' #f-text'); tch.fill(f + ' #f-text', 'x'); tch.fill(f + ' #f-imageUrl', 'http://insecure/x.png'); tch.click(f + ' button[type=submit]'); toast_has(tch, 'https://')
check('AA2 insecure image URL rejected', reject_http_image)
def approve_two():
    go(adm, 'cbt'); adm.wait_for_selector('[data-act=q-approve]')
    for n in (2, 1): expect(adm.locator('[data-act=q-approve]')).to_have_count(n); adm.locator('[data-act=q-approve]').first.click(); expect(adm.locator('[data-act=q-approve]')).to_have_count(n - 1)
check('AA3 reviewer approves new questions', approve_two)
def build_mixed():
    now = datetime.datetime.now(); o = (now - datetime.timedelta(minutes=5)).strftime('%Y-%m-%dT%H:%M'); c = (now + datetime.timedelta(hours=3)).strftime('%Y-%m-%dT%H:%M')
    go(tch, 'cbt'); f = 'form[data-form=exam-add]'; tch.wait_for_selector(f); tch.fill(f + ' #f-title', 'Mixed Quiz'); tch.select_option(f + ' #f-classId', 'jss-1'); tch.fill(f + ' #f-questionCount', '5'); tch.fill(f + ' #f-opensAt', o); tch.fill(f + ' #f-closesAt', c); tch.click(f + ' button[type=submit]'); toast_has(tch, 'Exam built')
    tch.locator('tr', has_text='Mixed Quiz').locator('[data-act=exam-toggle]').click(); toast_has(tch, 'published')
    paper = [v for k, v in dump().items() if k.endswith('/paper/main') and any(q.get('type') == 'matching' for q in v['questions'])][0]; m = [q for q in paper['questions'] if q['type'] == 'matching'][0]
    assert sorted(m['left']) == ['Cat', 'Dog'] and sorted(m['rights']) == ['Bark', 'Meow'] and 'pairs' not in m, m
check('AA4 exam built; student paper shows matching sides but not the correct pairing', build_mixed)
def take_mixed():
    go(stu, 'exams'); stu.locator('tr', has_text='Mixed Quiz').locator('[data-act=exam-start]').click(); stu.wait_for_selector('#exam-room'); saw_img = False
    for _ in range(5):
        txt = stu.locator('#exam-room').inner_text()
        if 'Match the animal' in txt: stu.select_option('select[data-match="Cat"]', 'Meow'); stu.select_option('select[data-match="Dog"]', 'Bark')
        elif 'shape in the diagram' in txt: expect(stu.locator('#exam-room img[alt^="Diagram"]')).to_have_count(1); saw_img = True; stu.locator('input[value=Circle]').check()
        elif '2 + 2' in txt: stu.locator('input[value=Four]').check()
        elif 'flat' in txt: stu.locator('input[value=False]').check()
        else: stu.fill('[data-ans]', 'Adding combines numbers')
        time.sleep(0.2)
        if stu.locator('[data-act=exam-next]:not([disabled])').count(): stu.click('[data-act=exam-next]')
    assert saw_img, 'image question never displayed'; time.sleep(1.5); n = stu.locator('[data-act=exam-go][aria-label*=answered]').count(); labels = stu.locator('[data-act=exam-go]').evaluate_all('els => els.map(e => e.getAttribute("aria-label"))'); assert n == 5, f'{n} answered: {labels}'
    stu.click('[data-act=exam-submit]'); expect(stu.locator('.okmsg')).to_contain_text('submitted')
check('AA5 student answers matching (dropdowns), image, MCQ, true/false and essay; all counted as answered', take_mixed)
def mark_mixed():
    go(tch, 'cbt'); tch.locator('tr', has_text='Mixed Quiz').locator('[data-act=exam-marking]').click(); tch.wait_for_selector('[data-act=mark-all]'); tch.click('[data-act=mark-all]'); toast_has(tch, '1 attempt(s) marked')
    for _ in range(40):
        cells = tch.locator('#mark-sheet tbody tr').first.locator('td').all_inner_texts()
        if cells[3] == '5': break
        time.sleep(0.25)
    assert cells[3] == '5', cells
    tch.fill('[data-manual]', '4'); tch.click('[data-act=manual-save]'); toast_has(tch, 'Manual marks saved'); tch.click('[data-act=publish-results]'); toast_has(tch, 'published')
    go(stu, 'exams'); expect(stu.locator('tr', has_text='Mixed Quiz')).to_contain_text('Score 9/10')
check('AA6 matching and image auto-marked (5), essay 4 manual, final 9/10 published', mark_mixed)
# ---- Departments, allocation, subject scoping ----
def setup_english():
    go(adm, 'setup'); adm.fill('form[data-form=subject-add] #f-name', 'English'); adm.click('form[data-form=subject-add] button[type=submit]'); toast_has(adm, 'Subject added')
    adm.fill('form[data-form=class-add] #f-name', 'JSS 2'); adm.click('form[data-form=class-add] button[type=submit]'); toast_has(adm, 'Class added')
check('AB0 extra subject and class', setup_english)
def dept():
    go(adm, 'academics'); adm.fill('form[data-form=dept-add] #f-name', 'Sciences'); adm.select_option('form[data-form=dept-add] #f-head', label='teacher@green.edu'); adm.click('form[data-form=dept-add] button[type=submit]'); toast_has(adm, 'Department added'); expect(adm.locator('td', has_text='Sciences')).to_be_visible()
check('AB1 department with head', dept)
def class_teacher():
    adm.select_option('form[data-form=class-teacher] #f-classId', 'jss-1'); adm.select_option('form[data-form=class-teacher] #f-teacher', label='teacher@green.edu'); adm.click('form[data-form=class-teacher] button[type=submit]'); toast_has(adm, 'Class teacher assigned'); expect(adm.locator('td', has_text='teacher@green.edu').first).to_be_visible()
check('AB2 class teacher assigned', class_teacher)
def alloc():
    time.sleep(0.8)
    f = 'form[data-form=alloc-add]'; adm.select_option(f + ' #f-classId', 'jss-1'); adm.select_option(f + ' #f-subjectId', 'mathematics'); adm.select_option(f + ' #f-teacher', label='teacher@green.edu'); clear_toast(adm); adm.click(f + ' button[type=submit]'); toast_has(adm, 'Subject allocated'); time.sleep(1.5); adm.wait_for_selector(f + ' #f-classId')
    adm.select_option(f + ' #f-classId', 'jss-1'); adm.select_option(f + ' #f-subjectId', 'mathematics'); adm.select_option(f + ' #f-teacher', label='teacher@green.edu'); clear_toast(adm); adm.click(f + ' button[type=submit]'); toast_has(adm, 'already has a teacher')
check('AB3 subject allocated; duplicate allocation rejected', alloc)
def alloc_csv():
    open('/tmp/alloc.csv', 'w').write('classId,subjectId,teacherEmail\njss-1,english,teacher@green.edu\njss-9,nope,ghost@x.com\njss-1,mathematics,teacher@green.edu\n')
    adm.set_input_files('[data-allocimport]', '/tmp/alloc.csv'); expect(adm.locator('#alloc-summary')).to_contain_text('1 valid, 2 with errors'); adm.click('[data-act=alloc-import-commit]'); toast_has(adm, '1 allocation(s) saved'); assert 'schools/greenfield-academy/assignments/jss-1__english' in dump()
check('AB4 bulk allocation CSV validated and imported', alloc_csv)
def scope_blocked():
    go(tch, 'scores'); tch.wait_for_selector('form[data-form=scores-load]'); f = 'form[data-form=scores-load]'; tch.select_option(f + ' #f-classId', 'jss-1'); tch.select_option(f + ' #f-subjectId', 'mathematics'); tch.click(f + ' button[type=submit]'); tch.wait_for_selector('#score-sheet tbody tr')
    adm_sub = [o for o in tch.locator(f + ' #f-subjectId option').all_inner_texts()]; assert 'English' in adm_sub
check('AB5 allocated subject loads for its teacher', scope_blocked)
def scope_denied():
    adm_alloc_del = None; go(adm, 'academics'); adm.locator('tr', has_text='English').locator('[data-act=alloc-del]').click(); toast_has(adm, 'Allocation removed')
    go(tch, 'scores'); f = 'form[data-form=scores-load]'; tch.wait_for_selector(f); tch.select_option(f + ' #f-classId', 'jss-1'); tch.select_option(f + ' #f-subjectId', 'english'); tch.click(f + ' button[type=submit]'); toast_has(tch, 'not assigned to teach this subject')
check('AB6 teacher cannot score a subject not allocated to them', scope_denied)
def realloc():
    go(adm, 'academics'); f = 'form[data-form=alloc-add]'; adm.select_option(f + ' #f-classId', 'jss-1'); adm.select_option(f + ' #f-subjectId', 'english'); adm.select_option(f + ' #f-teacher', label='teacher@green.edu'); adm.click(f + ' button[type=submit]'); toast_has(adm, 'Subject allocated')
check('AB7 allocation restored', realloc)
# ---- Bulk score upload ----
def bulk_scores():
    go(tch, 'scores'); f = 'form[data-form=scores-load]'; tch.wait_for_selector(f); tch.select_option(f + ' #f-classId', 'jss-1'); tch.select_option(f + ' #f-subjectId', 'english'); tch.click(f + ' button[type=submit]'); tch.wait_for_selector('#score-sheet tbody tr')
    with tch.expect_download() as d: tch.click('[data-act=score-template]')
    d.value.save_as('/tmp/scores-template.csv'); head = open('/tmp/scores-template.csv').read().splitlines()[0].split(','); assert head[0] == 'admissionNo' and len(head) == 6, head
    rows = [','.join(head), 'STU-1,5,5,5,5,40', 'STU-2,5,5,5,5,99', 'NOPE,1,1,1,1,1']; open('/tmp/scores.csv', 'w').write('\n'.join(rows))
    tch.set_input_files('[data-scoreimport]', '/tmp/scores.csv'); expect(tch.locator('#score-import-summary')).to_contain_text('1 row(s) filled'); expect(tch.locator('#score-import-out li')).to_have_count(2)
    tch.click('form[data-form=scores-save] button[type=submit]'); toast_has(tch, 'score sheet(s) saved')
    d2 = [v for k, v in dump().items() if '/scores/' in k and v.get('subjectId') == 'english' and v.get('studentId') == 'STU-1']; assert d2 and d2[0]['total'] == 60, d2
check('AC1 bulk score CSV fills the sheet (out-of-range and unknown rows skipped), then saved', bulk_scores)
def bulk_invites():
    go(adm, 'people'); open('/tmp/inv.csv', 'w').write('email,role,classes,students\nt2@green.edu,subjectTeacher,jss-1,\nt3@green.edu,classTeacher,jss-2,\nbad@green.edu,wizard,,\n')
    adm.set_input_files('[data-inviteimport]', '/tmp/inv.csv'); expect(adm.locator('#invite-summary')).to_contain_text('2 valid, 1 with errors')
    with adm.expect_download() as d: adm.click('[data-act=invite-import-commit]')
    d.value.save_as('/tmp/invitations.csv'); lines = open('/tmp/invitations.csv').read().strip().splitlines(); assert len(lines) == 3 and lines[1].startswith('t2@green.edu,subjectTeacher,greenfield-academy,'), lines
    assert sum(1 for k in dump() if '/invites/' in k) >= 5
check('AC2 bulk invitations validated; code list downloaded', bulk_invites)
# ---- Offline drafts ----
def offline():
    go(tch, 'notes'); tch.wait_for_selector('form[data-form=note-save]'); tch.fill('form[data-form=note-save] #f-topic', 'Offline topic')
    tch.context.set_offline(True); tch.click('form[data-form=note-save] button[value=draft]'); toast_has(tch, 'offline')
    assert not any(v.get('content', {}).get('topic') == 'Offline topic' for k, v in dump().items() if '/lessonNotes/' in k)
    tch.context.set_offline(False); tch.evaluate("window.dispatchEvent(new Event('online'))")
    for _ in range(60):
        if any(v.get('content', {}).get('topic') == 'Offline topic' for k, v in dump().items() if '/lessonNotes/' in k): break
        time.sleep(0.25)
    else: raise AssertionError('offline draft never synced')
check('AD1 lesson draft saved offline, synced automatically when back online', offline)
# ---- Custom roles ----
def custom_role():
    go(adm, 'roles'); f = 'form[data-form=role-add]'; adm.fill(f + ' #f-name', 'Read-only teacher'); adm.select_option(f + ' #f-base', 'subjectTeacher')
    for b in adm.locator('[name=perm]').all():
        if b.get_attribute('value') != 'students.read': b.uncheck()
    adm.click(f + ' button[type=submit]'); toast_has(adm, 'Role saved'); assert dump()['schools/greenfield-academy/roles/read-only-teacher']['permissions'] == ['students.read']
    adm.select_option('form[data-form=role-assign] #f-member', label='teacher@green.edu (subjectTeacher)'); adm.select_option('form[data-form=role-assign] #f-role', 'read-only-teacher'); adm.click('form[data-form=role-assign] button[type=submit]'); toast_has(adm, 'Role assigned')
check('AE1 custom role (narrowed subject teacher) created and assigned', custom_role)
def custom_role_effect():
    t2 = session('teacher@green.edu'); t2.wait_for_selector('.app-shell'); names = [t.strip() for t in t2.locator('nav a').all_inner_texts()]; assert 'Students' in names and 'Score entry' not in names and 'CBT & questions' not in names, names; expect(t2.locator('.role-tag')).to_have_text('read-only-teacher')
check('AE2 custom role removes permissions in the UI', custom_role_effect)
def custom_role_limits():
    go(adm, 'roles'); f = 'form[data-form=role-add]'; adm.fill(f + ' #f-name', 'Read-only teacher'); adm.click(f + ' button[type=submit]'); toast_has(adm, 'already exists')
    adm.select_option('form[data-form=role-assign] #f-member', label='teacher@green.edu (subjectTeacher)'); adm.select_option('form[data-form=role-assign] #f-role', ''); adm.click('form[data-form=role-assign] button[type=submit]'); toast_has(adm, 'removed')
check('AE3 duplicate role name rejected; role can be removed', custom_role_limits)
# ---- Library fine -> finance bill ----
def fine_bill():
    go(adm, 'library'); adm.fill('form[data-form=borrow] #f-borrower', 'STU-1'); adm.click('form[data-form=borrow] button[type=submit]'); toast_has(adm, 'Book issued')
    k, v = [(k, v) for k, v in dump().items() if '/loans/' in k and not v.get('returnedAt')][0]; v['dueAt'] = int((time.time() - 2.5 * 86400) * 1000); post('/__seed', {'path': k, 'data': v})
    go(adm, 'library'); adm.locator('[data-act=return-book]').first.click(); toast_has(adm, 'added to the student')
    bill = [v for kk, v in dump().items() if '/bills/fine_' in kk][0]; assert bill['netMinor'] == 15000 and bill['structureName'] == 'Library fine', bill
    go(adm, 'finance'); expect(adm.locator('td', has_text='Library fine').first).to_be_visible()
check('AF1 overdue return charges 3 days x 50.00 and posts a Library fine bill', fine_bill)
# ---- Full report card ----
def profile_photo():
    go(adm, 'lifecycle'); f = 'form[data-form=student-profile]'; adm.fill(f + ' #f-adm', 'STU-2'); adm.fill(f + ' #f-photoUrl', 'http://insecure/p.png'); adm.click(f + ' button[type=submit]'); toast_has(adm, 'https://')
    adm.fill(f + ' #f-photoUrl', 'https://img.example/p.png'); adm.fill(f + ' #f-guardianName', 'Mrs Ade'); adm.click(f + ' button[type=submit]'); toast_has(adm, 'Profile saved')
check('AG1 student photo (https only) and profile saved', profile_photo)
def ratings():
    t3 = session('teacher@green.edu'); t3.on('dialog', lambda d: d.accept()); go(t3, 'remarks'); t3.select_option('form[data-form=remarks-load] #f-classId', 'jss-1'); t3.click('form[data-form=remarks-load] button[type=submit]'); t3.wait_for_selector('[data-rsid]'); box = t3.locator('[data-rsid]', has_text='Bola')
    box.locator('summary').click(); box.locator('[name=text]').fill('Steady improvement'); box.locator('[name=rt_punctuality]').select_option('4'); box.locator('[name=rt_honesty]').select_option('5'); t3.click('form[data-form=remarks-save] button[type=submit]'); toast_has(t3, 'remark(s) saved')
    go(adm, 'remarks'); adm.select_option('form[data-form=remarks-load] #f-classId', 'jss-1'); adm.click('form[data-form=remarks-load] button[type=submit]'); adm.wait_for_selector('[data-act=remark-approve]'); adm.locator('[data-rsid]', has_text='Bola').locator('[name=principal]').fill('Keep going'); adm.locator('[data-rsid]', has_text='Bola').locator('[data-act=remark-approve]').click(); toast_has(adm, 'Remark approved')
check('AG2 class teacher records behavioural ratings; principal approves', ratings)
def full_card():
    go(adm, 'results'); adm.select_option('form[data-form=results-load] #f-classId', 'jss-1'); adm.click('form[data-form=results-load] button[type=submit]'); adm.wait_for_selector('[data-act=print-card]'); stub_print(adm); adm.locator('tr', has_text='Bola').locator('[data-act=print-card]').click(); adm.wait_for_function('window.__printed === true || document.querySelector("#printArea .report-card")')
    time.sleep(0.5); pa = adm.locator('#printArea'); expect(pa).to_contain_text('Attendance:'); expect(pa).to_contain_text('Grade key'); expect(pa).to_contain_text('Behavioural and skills'); expect(pa).to_contain_text('punctuality'); expect(pa).to_contain_text('Promotion status'); expect(pa).to_contain_text('Principal signature'); expect(pa).to_contain_text('Keep going'); expect(pa).to_contain_text('Mathematics')
    expect(adm.locator('#printArea img.photo')).to_have_count(1)
check('AG3 report card has photo, attendance, ratings, grade key, promotion status, comments and signature areas', full_card)
# ---- Promotion / transfer / graduation / withdrawal / history / admission form (last: these move students) ----
def promo():
    go(adm, 'lifecycle'); f = 'form[data-form=promo-load]'; adm.select_option(f + ' #f-from', 'jss-1'); adm.select_option(f + ' #f-to', 'jss-2'); adm.click(f + ' button[type=submit]'); adm.wait_for_selector('[data-pick]'); assert adm.locator('[data-pick]:checked').count() == 2
    adm.locator('tr', has_text='Bola').locator('[data-pick]').uncheck(); adm.click('[data-act=promo-apply]'); toast_has(adm, '1 student(s) promoted')
    d = dump(); a = d['schools/greenfield-academy/students/STU-1']; b = d['schools/greenfield-academy/students/STU-2']; assert a['classId'] == 'jss-2' and a['history'][0]['action'] == 'promoted' and b['classId'] == 'jss-1', (a, b)
check('AH1 promotion preview from published results; only ticked students move; history recorded', promo)
def no_results_banner():
    f = 'form[data-form=promo-load]'; adm.select_option(f + ' #f-from', 'jss-2'); adm.select_option(f + ' #f-to', '__graduate'); adm.click(f + ' button[type=submit]'); expect(adm.locator('#promo-out .banner')).to_contain_text('No published results'); adm.locator('[data-pick]').first.check(); adm.click('[data-act=promo-apply]'); toast_has(adm, '1 student(s) graduated')
    assert dump()['schools/greenfield-academy/students/STU-1']['status'] == 'graduated'
check('AH2 graduation (manual selection when no results)', no_results_banner)
def student_actions():
    f = 'form[data-form=student-action]'; adm.fill(f + ' #f-adm', 'STU-2'); adm.select_option(f + ' #f-action', 'transfer-class'); adm.select_option(f + ' #f-target', 'jss-2'); adm.fill(f + ' #f-reason', 'Timetable'); clear_toast(adm); adm.click(f + ' button[type=submit]'); toast_has(adm, 'Student record updated')
    adm.fill(f + ' #f-adm', 'STU-2'); adm.select_option(f + ' #f-action', 'withdraw'); adm.fill(f + ' #f-reason', 'Relocated'); clear_toast(adm); adm.click(f + ' button[type=submit]'); toast_has(adm, 'Student record updated')
    adm.fill(f + ' #f-adm', 'STU-2'); adm.select_option(f + ' #f-action', 'withdraw'); clear_toast(adm); adm.click(f + ' button[type=submit]'); toast_has(adm, 'is withdrawn')
    adm.fill(f + ' #f-adm', 'STU-2'); adm.select_option(f + ' #f-action', 'reinstate'); clear_toast(adm); adm.click(f + ' button[type=submit]'); toast_has(adm, 'Student record updated')
    assert dump()['schools/greenfield-academy/students/STU-2']['status'] == 'active'
check('AH3 class move, withdrawal, repeat-withdraw blocked, reinstatement', student_actions)
def history():
    f = 'form[data-form=student-history]'; adm.fill(f + ' #f-adm', 'STU-2'); adm.click(f + ' button[type=submit]'); expect(adm.locator('#hist-out tbody tr')).to_have_count(3); expect(adm.locator('#hist-out')).to_contain_text('Relocated')
check('AH4 full student history shown', history)
def admission():
    f = 'form[data-form=admission-print]'; stub_print(adm); adm.fill(f + ' #f-adm', 'STU-2'); adm.click(f + ' button[type=submit]'); expect(adm.locator('#printArea')).to_contain_text('Admission form'); expect(adm.locator('#printArea')).to_contain_text('Bola'); expect(adm.locator('#printArea')).to_contain_text('Mrs Ade')
    adm.fill(f + ' #f-adm', ''); adm.click(f + ' button[type=submit]'); expect(adm.locator('#printArea')).to_contain_text('Previous school')
check('AH5 printable admission form (filled and blank)', admission)
def kept():
    assert 'schools/greenfield-academy/students/STU-1' in dump() and 'schools/greenfield-academy/students/STU-2' in dump()
check('AH6 students are archived, never deleted', kept)
