const el = (tag, className, content) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = String(content);
  return node;
};
const dateLabel = value => {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? '' : date.toLocaleString(undefined, { timeZone: 'Europe/London', dateStyle: 'medium', timeStyle: 'short' });
};

function table(headers, rows) {
  const wrapper = el('div', 'tournament-table-wrap');
  const grid = el('table', 'tournament-table');
  const head = el('thead'); const heading = el('tr');
  for (const label of headers) { const cell = el('th', '', label); cell.scope = 'col'; heading.append(cell); }
  head.append(heading); grid.append(head);
  const body = el('tbody');
  rows.forEach((row, index) => {
    const line = el('tr', index === 0 ? 'tournament-leader' : '');
    row.forEach((value, column) => {
      const isHeader = column === (headers[0] === '#' ? 1 : 0);
      const cell = el(isHeader ? 'th' : 'td', '', value);
      if (isHeader) cell.scope = 'row';
      line.append(cell);
    });
    body.append(line);
  });
  grid.append(body); wrapper.append(grid); return wrapper;
}

export function renderTournament(report) {
  const content = document.getElementById('tournament-content');
  const status = document.getElementById('tournament-status');
  status.textContent = ({ running: 'In progress', complete: 'Complete', failed: 'Stopped · error', interrupted: 'Interrupted' })[report.status] || report.status;
  status.dataset.status = report.status;
  const names = new Map(report.bots.map(bot => [bot.id, bot.name]));
  const name = id => names.get(id) || id;
  const fragment = document.createDocumentFragment();
  fragment.append(el('h3', 'tournament-title', report.name || 'Round robin'));
  fragment.append(el('p', 'tournament-muted', dateLabel(report.startedAt)));
  fragment.append(el('p', 'tournament-config', `${report.config.rounds} round${report.config.rounds === 1 ? '' : 's'} · ${report.config.duration}s · First to ${report.config.scoreLimit} · ${report.config.gridSize} map`));
  const complete = report.matches.length, total = report.schedule.length;
  const progress = el('progress', 'tournament-progress'); progress.max = Math.max(total, 1); progress.value = complete;
  progress.setAttribute('aria-label', `${complete} of ${total} matches complete`); fragment.append(progress);
  fragment.append(el('p', 'tournament-muted', `${complete} of ${total} matches complete`));
  if (report.currentMatch && report.status === 'running') {
    const current = report.currentMatch;
    fragment.append(el('p', 'tournament-current', `Match ${current.number}: ${current.botIds.map(name).join(' vs ')}${current.stage === 'free-for-all' ? ' · Final' : ''}`));
  }
  if (report.error) fragment.append(el('p', 'tournament-error', report.error));
  fragment.append(el('h3', 'tournament-section-title', 'Round-robin standings'));
  fragment.append(table(['#', 'Bot', 'Pts', 'W–D–L', 'Score'], report.standings.map((row, index) => [index + 1, row.name, row.points, `${row.wins}–${row.draws}–${row.losses}`, `${row.scoreFor}–${row.scoreAgainst}`])));
  fragment.append(el('p', 'tournament-muted', 'Win 3 pts · Draw 1 pt · Both spawn sides played'));

  const final = el('section', 'tournament-final');
  final.append(el('h3', 'tournament-section-title', report.config.finalFfa ? 'Final free-for-all' : 'Round-robin result'));
  if (report.config.finalFfa) {
    if (report.final) {
      final.append(el('p', 'tournament-winner', report.final.winnerId ? `${name(report.final.winnerId)} wins the tournament` : 'Final drawn — no single champion'));
      for (const player of report.final.players) final.append(el('p', 'tournament-final-score', `${player.name}: ${player.score}`));
      final.append(el('p', 'tournament-muted', 'Final result is separate from round-robin points.'));
    } else final.append(el('p', 'tournament-muted', `Pending · All ${report.bots.length} bots will compete`));
  } else if (report.status === 'complete') {
    const leaders = report.roundRobinLeaderIds.map(name);
    final.append(el('p', 'tournament-winner', `${leaders.length > 1 ? 'Joint winners' : 'Winner'}: ${leaders.join(', ')}`));
  } else final.append(el('p', 'tournament-muted', 'Winner decided after all fixtures finish.'));
  fragment.append(final);

  const stats = el('details', 'tournament-stats'); stats.append(el('summary', '', 'Performance statistics'));
  stats.append(table(['Bot', 'Accuracy', 'Damage', 'Pickups'], report.standings.map(row => [row.name, row.accuracy === null ? '—' : `${row.accuracy}%`, row.damage, row.powerUps])));
  fragment.append(stats);
  fragment.append(el('h3', 'tournament-section-title', 'Matches'));
  const results = new Map(report.matches.map(match => [match.number, match]));
  const fixtures = el('ol', 'tournament-fixtures');
  for (const fixture of report.schedule) {
    const result = results.get(fixture.number);
    const active = !result && report.currentMatch?.number === fixture.number && report.status === 'running';
    const line = el('li', active ? 'tournament-fixture active' : 'tournament-fixture');
    line.append(el('span', 'tournament-fixture-label', fixture.stage === 'free-for-all' ? 'FINAL · ALL BOTS' : `ROUND ${fixture.round} · LEG ${fixture.leg}`));
    line.append(el('p', '', result ? result.players.map(player => `${player.name} ${player.score}`).join(' — ') : fixture.botIds.map(name).join(' vs ')));
    line.append(el('span', 'tournament-muted', result ? `${result.winnerId ? name(result.winnerId) + ' won' : 'Draw'} · ${Math.round(result.durationSeconds)}s` : active ? 'Playing now' : report.status === 'complete' ? 'Not played' : 'Scheduled'));
    fixtures.append(line);
  }
  fragment.append(fixtures);
  if (report.server) fragment.append(el('p', 'tournament-source', `Recorded on ${report.server}`));
  content.replaceChildren(fragment);
}

export function initTournamentPanel() {
  const selector = document.getElementById('tournament-select');
  const refreshLabel = document.getElementById('tournament-refresh');
  const status = document.getElementById('tournament-status');
  let timer, busy = false, previousList = '', previousReport = '';
  async function request(url) {
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('Tournament results unavailable');
    return response.json();
  }
  async function refresh() {
    if (busy) return;
    busy = true; const selection = selector.value;
    try {
      const { tournaments } = await request('/tournaments');
      if (selector.value !== selection) return;
      const listKey = JSON.stringify(tournaments);
      if (listKey !== previousList) {
        const choices = [el('option', '', 'Latest tournament')]; choices[0].value = '';
        for (const tournament of tournaments) {
          const choice = el('option', '', `${tournament.name || dateLabel(tournament.startedAt) || tournament.id} · ${tournament.status}`);
          choice.value = tournament.id; choices.push(choice);
        }
        selector.replaceChildren(...choices);
        selector.value = tournaments.some(tournament => tournament.id === selection) ? selection : '';
        previousList = listKey;
      }
      const id = selector.value || tournaments[0]?.id;
      if (!id) {
        status.textContent = 'No tournaments'; delete status.dataset.status;
        document.getElementById('tournament-content').replaceChildren(el('p', 'tournament-empty', 'Results will appear automatically when a tournament starts.'));
        previousReport = '';
      } else {
        const report = await request(`/tournaments/${encodeURIComponent(id)}`);
        if (selector.value !== selection) return;
        const key = JSON.stringify(report);
        if (key !== previousReport) { renderTournament(report); previousReport = key; }
      }
      refreshLabel.textContent = 'Updates every 5 seconds'; refreshLabel.classList.remove('tournament-error');
    } catch {
      refreshLabel.textContent = 'Could not refresh results. Retrying shortly.'; refreshLabel.classList.add('tournament-error');
      if (!previousReport) status.textContent = 'Unavailable';
    } finally { busy = false; timer = setTimeout(refresh, 5000); }
  }
  selector.addEventListener('change', () => { clearTimeout(timer); previousReport = ''; refresh(); });
  refresh();
}
