// 00. Trang chủ: lịch thi và hạn đăng ký → hôm nay cần làm gì → lộ trình 4 chặng → kỹ năng thực hành
import { QUESTION_BY_ID, openQuizReview } from './quizModule.js';
import { ROADMAP, isPro, nextItem } from '../core/roadmap.js';
import { stageProgress, computeOverallProgress, itemDone, doneCounts, TOTALS } from '../core/progress.js';
import { dueIds, todayStats, examLeftMs, EXAM_PRESETS } from '../core/quizEngine.js';
import { appState, saveState, dayIndex, t } from '../core/state.js';
import { examCalendarHtml, bindExamCalendar } from './examCalendarUI.js';

const isStandalone = () => typeof window !== 'undefined'
  && (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true);

// Số ngày tới hôm thi (ngày người học tự nhập); null nếu chưa đặt
function daysToExam() {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(appState.examDate || '')) return null;
  const [y, m, d] = appState.examDate.split('-').map(Number);
  return dayIndex(new Date(y, m - 1, d, 12).getTime()) - dayIndex();
}

// Một việc duy nhất nên làm ngay, theo thứ tự: bài thi dở → câu đến hạn ôn → bài kế tiếp của lộ trình
function todayTask() {
  const run = appState.examRun;
  if (run && EXAM_PRESETS[run.p]) {
    const left = Math.max(0, Math.ceil(examLeftMs(run) / 60000));
    return {
      kind: 'exam',
      title: t('試験の途中です', 'Bài thi đang làm dở', 'Exam in progress'),
      text: t(`残り約${left}分・${Object.keys(run.ans).length}/${run.ids.length}問 回答済み`, `Còn khoảng ${left} phút, đã làm ${Object.keys(run.ans).length}/${run.ids.length} câu.`, `About ${left} min left, ${Object.keys(run.ans).length}/${run.ids.length} answered.`),
      cta: t('試験に戻る', 'Quay lại bài thi', 'Back to the exam')
    };
  }
  const due = dueIds().filter(id => QUESTION_BY_ID[id]).length;
  if (due) {
    return {
      kind: 'review',
      title: t(`今日の復習 ${due}問`, `Ôn lại ${due} câu đến hạn`, `${due} question(s) to review`),
      text: t(`約${Math.max(1, Math.round(due * 0.6))}分。前に間違えた問題が、忘れる前に戻ってきました。`, `Khoảng ${Math.max(1, Math.round(due * 0.6))} phút. Những câu từng sai, tới lúc gặp lại trước khi quên.`, `About ${Math.max(1, Math.round(due * 0.6))} min. Questions you missed, back before you forget them.`),
      cta: t('復習を始める', 'Bắt đầu ôn', 'Start review')
    };
  }
  const nx = nextItem();
  if (nx) {
    return {
      kind: 'next', item: nx.it,
      title: t(nx.it.ja, nx.it.vi, nx.it.en),
      text: t(`${nx.st.ja}の次の学習です。`, `Bài kế tiếp của chặng ${nx.st.vi}.`, `Next step in ${nx.st.en}.`),
      cta: t('始める', 'Bắt đầu', 'Start')
    };
  }
  return {
    kind: 'all',
    title: t('全課程を達成しました', 'Đã đạt toàn bộ lộ trình', 'Roadmap complete'),
    text: t('模擬試験で力を保ちましょう。', 'Làm thêm đề thi thử để giữ phong độ.', 'Keep sharp with another mock exam.'),
    cta: t('模擬試験へ', 'Làm đề thi thử', 'Take a mock exam')
  };
}

export function renderDashboard(actions) {
  const mount = document.getElementById('dashboard-mount');
  if (!mount) return;

  const overall = computeOverallProgress();
  const task = todayTask();
  const day = todayStats();
  const left = daysToExam();
  const d = doneCounts();
  const goalPct = Math.min(100, Math.round((day.n / day.goal) * 100));

  const skills = [
    { go: { mod: 'ops', sub: 'marshal' }, n: t('手信号', 'Tín hiệu tay', 'Marshalling signals'), v: d.marshal, max: TOTALS.marshal },
    { go: { mod: 'ops', sub: 'lightgun' }, n: t('ライトガン', 'Light Gun', 'Light gun'), v: d.lightGun, max: TOTALS.lightGun },
    { go: { mod: 'airport3d', sub: 'drive' }, n: t('構内運転', 'Lái xe NGO', 'NGO driving'), v: d.drive, max: TOTALS.drive },
    { go: { mod: 'cargo', sub: 'buildup' }, n: t('ULD積付け', 'Xếp ULD 3D', 'ULD build-up'), v: d.uld, max: TOTALS.uld },
    { go: { mod: 'cargo', sub: 'dgr' }, n: t('危険物', 'Hàng nguy hiểm', 'Dangerous goods'), v: d.dgr, max: TOTALS.dgr },
    { go: { mod: 'wb' }, n: t('重量重心', 'Cân bằng tải', 'Weight & Balance'), v: d.wb, max: TOTALS.wb },
    { go: { mod: 'pax' }, n: t('旅客対応', 'Hành khách', 'Passengers'), v: d.pax, max: TOTALS.pax },
    { go: { mod: 'safety' }, n: t('安全チェック', 'Checklist an toàn', 'Safety checklist'), v: d.safety, max: TOTALS.safety }
  ];
  const shifts = (appState.shiftHistory || []).slice(0, 3);

  mount.innerHTML = `
    ${examCalendarHtml(left)}
    <section class="card home-today">
      <div class="home-main">
        <span class="home-kicker">${t('今日やること', 'Việc nên làm hôm nay', 'Today')}</span>
        <h2 class="ja">${task.title}</h2>
        <p class="ja">${task.text}</p>
        <div class="home-goal">
          <div class="qz-progress" style="margin:0;"><div class="qz-progress-bar"><i class="ok" style="width:${goalPct}%"></i></div><span>${t(`${day.n} / ${day.goal}問`, `${day.n} / ${day.goal} câu`, `${day.n} / ${day.goal} Q`)}</span></div>
        </div>
        <button class="btn btn-primary" id="home-cta">${task.cta}</button>
      </div>
      <div class="home-facts">
        <label class="home-fact">
          <span>${t('試験日', 'Ngày thi', 'Exam date')}<small>${left === null ? t('入力するか、上の日程で選択', 'Nhập hoặc chọn ở lịch trên', 'Type it or select above') : left < 0 ? t('終了', 'đã qua', 'passed') : left === 0 ? t('今日です', 'là hôm nay', 'today') : t(`あと${left}日`, `còn ${left} ngày`, `${left} day(s) left`)}</small></span>
          <input type="date" id="home-exam-date" value="${/^\d{4}-\d{2}-\d{2}$/.test(appState.examDate || '') ? appState.examDate : ''}" aria-label="${t('試験日', 'Ngày thi', 'Exam date')}" />
        </label>
        <div class="home-fact"><span>${t('連続学習', 'Học liên tục', 'Study streak')}</span><strong>${t(`${day.streak}日`, `${day.streak} ngày`, `${day.streak} day(s)`)}</strong></div>
        <div class="home-fact"><span>${t('総合習熟度', 'Mức độ sẵn sàng', 'Overall readiness')}<small>${t('4コースの平均', 'trung bình 4 chặng', 'average of 4 stages')}</small></span><strong>${overall}%</strong></div>
      </div>
    </section>

    <div class="roadmap-head">
      <h3 class="ja">${t('受験ロードマップ', 'Lộ trình thi', 'Certification path')}</h3>
      <span class="badge badge-neutral" style="font-family:var(--font-sans);">${isPro() ? 'Pro' : t('初心者モード', 'Chế độ Người mới', 'Beginner mode')}</span>
    </div>
    <div class="roadmap-grid">
      ${ROADMAP.map(st => {
        const pct = stageProgress(st.id);
        const isCur = (appState.activeStage || 'tg1') === st.id;
        const items = st.items.filter(it => isPro() || !it.pro);
        const resume = items.find(it => it.id === appState.navItem && itemDone(it.id) !== true) || items.find(it => itemDone(it.id) === false) || items[0];
        return `
          <div class="roadmap-card ${isCur ? 'current' : ''} ${pct >= 100 ? 'done' : ''}" data-rm-card="${st.id}">
            <div class="roadmap-card-top">
              <span class="stage-no">${pct >= 100 ? '✓' : st.no}</span>
              <div style="min-width:0;">
                <div class="ja roadmap-card-title" style="font-weight:800;font-size:14px;">${t(st.ja, st.vi, st.en)}</div>
                <div class="ja roadmap-card-sub" style="font-size:12px;color:var(--text-muted);">${t(st.subJa, st.subVi, st.subEn)}</div>
              </div>
            </div>
            <div class="qz-progress" style="margin:10px 0;"><div class="qz-progress-bar"><i class="ok" style="width:${pct}%"></i></div><span>${pct}%</span></div>
            <button class="btn btn-primary rm-mobile-cta" data-rm="${resume.id}">${t(resume.ja, resume.vi, resume.en)} ▶</button>
            <button class="btn rm-mobile-toggle" data-rm-toggle="${st.id}" aria-expanded="false">
              <span>${t(`全${items.length}項目を表示`, `Xem ${items.length} mục học`, `View ${items.length} items`)}</span><span>▾</span>
            </button>
            <div class="roadmap-items">
              ${items.map(it => {
                const done = itemDone(it.id);
                return `<button class="roadmap-item ${it.exam ? 'exam' : ''} ${done ? 'done' : ''}" data-rm="${it.id}"><span aria-hidden="true">${it.icon}</span><span style="flex:1;min-width:0;">${t(it.ja, it.vi, it.en)}</span>${done ? '<b class="rm-tick" aria-label="OK">✓</b>' : ''}</button>`;
              }).join('')}
            </div>
          </div>`;
      }).join('')}
    </div>

    <div class="pro-only">
      <h3 class="ja home-section">${t('実技の達成状況', 'Kỹ năng thực hành', 'Practical skills')}</h3>
      <section class="card">
        <div class="home-skills">
          ${skills.map((s, i) => `<button class="home-skill ${s.v >= s.max ? 'ok' : ''}" data-skill="${i}"><span class="ja">${s.n}</span><strong>${s.v}/${s.max}</strong></button>`).join('')}
        </div>
      </section>
      <h3 class="ja home-section">${t('最近のシフト実習', 'Ca thực tập gần đây', 'Recent shifts')}</h3>
      <section class="card">
        ${shifts.length ? `<div class="home-skills">${shifts.map(h => `<button class="home-skill ${h.passed ? 'ok' : ''}" data-nav="shift"><span class="ja">${h.roleId && actions.shiftRoleName ? actions.shiftRoleName(h.roleId) : h.roleName}</span><strong>${h.overall}%</strong></button>`).join('')}</div>`
          : `<button class="home-skill" data-nav="shift" style="width:100%;border:0;"><span>${t('まだありません。1シフトを体験してみましょう。', 'Chưa có ca nào. Làm thử một ca để biết một ngày ở sân đỗ ra sao.', 'None yet. Try one shift to see a day on the ramp.')}</span><strong>▶</strong></button>`}
      </section>
    </div>

    ${!isStandalone() && !appState.hideInstallTip ? `<section class="card home-install">
      <span class="ja">${t('ホーム画面に追加すると、電波のない場所でも使えます。Safariでは共有ボタンから「ホーム画面に追加」を選びます。',
        'Thêm app ra màn hình chính để dùng được cả khi mất mạng. Trên Safari: nút Chia sẻ, rồi chọn “Thêm vào MH chính”.',
        'Add this app to your home screen to use it offline. In Safari: Share, then “Add to Home Screen”.')}</span>
      <button class="btn btn-sm" id="home-install-hide">${t('閉じる', 'Ẩn', 'Hide')}</button>
    </section>` : ''}
  `;

  bindExamCalendar(document.getElementById('exam-cal'), () => renderDashboard(actions));
  const cta = document.getElementById('home-cta');
  cta.onclick = () => {
    if (task.kind === 'next') openItem(task.item.id);
    else if (task.kind === 'review') { actions.go('quiz'); openQuizReview(); }
    else actions.openExam();
  };
  const openItem = id => {
    for (const st of ROADMAP) {
      const it = st.items.find(x => x.id === id);
      if (it) { appState.navItem = it.id; appState.activeStage = st.id; saveState(); actions.goRoadmap(it); return; }
    }
  };
  mount.querySelectorAll('[data-rm]').forEach(el => { el.onclick = () => openItem(el.dataset.rm); });
  mount.querySelectorAll('[data-nav]').forEach(el => { el.onclick = () => actions.go(el.dataset.nav); });
  mount.querySelectorAll('[data-skill]').forEach(el => { el.onclick = () => actions.goRoadmap(skills[Number(el.dataset.skill)].go); });
  mount.querySelectorAll('[data-rm-toggle]').forEach(btn => {
    btn.onclick = () => {
      const card = mount.querySelector(`[data-rm-card="${btn.dataset.rmToggle}"]`);
      const open = card.classList.toggle('rm-expanded');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
  });
  const date = document.getElementById('home-exam-date');
  date.onchange = () => { appState.examDate = date.value || ''; saveState(); renderDashboard(actions); };
  const hide = document.getElementById('home-install-hide');
  if (hide) hide.onclick = () => { appState.hideInstallTip = true; saveState(); renderDashboard(actions); };
}
