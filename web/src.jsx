import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { axisTicks, emptyFilters, filterError, historyUrl, pageLinks } from './history.mjs';
import './style.css';

const games = {
  ssq: { name: '双色球', source: '中国福利彩票' },
  dlt: { name: '大乐透', source: '中国体育彩票' }
};
const smallScreen = window.matchMedia('(max-width: 540px)');
function subscribeToWidth(callback) {
  smallScreen.addEventListener('change', callback);
  return () => smallScreen.removeEventListener('change', callback);
}
const formatCount = n => n.toLocaleString('zh-CN');
const icons = {
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.3"/></>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M8 15h2m4 0h2"/></>,
  search: <><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></>,
  reset: <path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/>,
  history: <path d="M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l3 2"/>,
  chart: <path d="M4 20V10m8 10V4m8 16v-7"/>,
  left: <path d="m15 6-6 6 6 6"/>,
  right: <path d="m9 6 6 6-6 6"/>,
  archive: <><rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v10q0 1 1 1h12q1 0 1-1V9m-9 4h4"/></>,
  hash: <path d="M5 9h15M4 15h15M11 4l-4 16M18 4l-4 16"/>
};

function Icon({ name, size = 18 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"
    fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    {icons[name]}
  </svg>;
}

function Header({ type, onSelect }) {
  const dialog = useRef(null);
  return <header>
    <div className="wrap masthead">
      <h1><span className="logo" aria-hidden="true"><i/><i/><i/><i/></span>开奖档案</h1>
      <nav aria-label="选择彩种">
        {Object.entries(games).map(([key, game]) =>
          <button key={key} aria-pressed={type === key} onClick={() => onSelect(key)}>{game.name}</button>
        )}
      </nav>
      <button className="about" onClick={() => dialog.current.showModal()}><Icon name="info" size={16}/>数据说明</button>
    </div>
    <dialog ref={dialog} aria-labelledby="about-title" onClick={event => {
      if (event.target === dialog.current) dialog.current.close();
    }}>
      <article>
        <div className="section-title">
          <h2 id="about-title">数据说明</h2>
          <button onClick={() => dialog.current.close()} aria-label="关闭"><Icon name="close"/></button>
        </div>
        <h3>收录范围</h3>
        <p>双色球和大乐透分别来自中国福利彩票和中国体育彩票的历史开奖数据。页面读取本地档案，仅展示已收录的期次，需手动更新。最新收录日期始终对应本地档案中最近一期，不受筛选条件影响。</p>
        <h3>查询与统计</h3>
        <p>期号从首位开始匹配。日期范围包含开始和结束当天，也可以只填写一端。每个号码的次数按所有匹配期次统计，翻页不影响结果。</p>
        <p>历史频次仅供查阅，不能预测未来的开奖结果。</p>
      </article>
    </dialog>
  </header>;
}

function Balls({ row, stats, large = false }) {
  return <div className={large ? 'balls large' : 'balls'}>
    {['front', 'back'].map(zone =>
      <div key={zone} className={zone}>
        <span className="zone-label">{stats[zone].label}</span>
        <div className="numbers">
          {row[zone].map(ball => <span className="ball" key={ball}>{ball}</span>)}
          {!row[zone].length && <span aria-label="暂无号码">—</span>}
        </div>
      </div>
    )}
  </div>;
}

function Latest({ data, type }) {
  const { latest, stats, total, earliest } = data;
  if (!latest) return <div className="panel feedback">暂无收录记录</div>;
  const weekday = '日一二三四五六'[new Date(latest.date).getUTCDay()];
  return <section className="ticket panel" aria-label={games[type].name + '最新收录'}>
    <div className="draw">
      <h2>最新收录</h2>
      <strong>第 {latest.issue} 期</strong>
      <time dateTime={latest.date}><Icon name="calendar" size={15}/>{latest.date}　周{weekday}</time>
    </div>
    <Balls row={latest} stats={stats} large/>
    <div className="coverage">
      <div><Icon name="archive" size={16}/>本地收录 <strong>{formatCount(total)}</strong> 期</div>
      <span>{earliest} 至 {latest.date}</span>
    </div>
  </section>;
}

function Filters({ onApply }) {
  const [filters, setFilters] = useState(emptyFilters);
  const [error, setError] = useState('');
  const bind = name => ({
    name,
    value: filters[name],
    onChange(event) {
      setFilters({ ...filters, [name]: event.target.value });
      setError('');
    }
  });
  function submit(event) {
    event.preventDefault();
    const message = filterError(filters);
    setError(message);
    if (!message) onApply({ ...filters, issue: filters.issue.trim() });
  }
  return <form className="panel filters" onSubmit={submit} onReset={() => {
    setFilters(emptyFilters);
    setError('');
    onApply(emptyFilters);
  }} aria-label="筛选开奖记录">
    <label className="issue">
      <span>期号</span>
      <span className="field"><Icon name="hash" size={16}/>
        <input aria-label="期号" type="text" inputMode="numeric" placeholder="完整期号或前缀" {...bind('issue')}/>
      </span>
    </label>
    <div className="dates">
      <span>开奖日期</span>
      <label className="date">
        <input type="date" aria-label="开始日期" {...bind('start')}/>
        {!filters.start && <span aria-hidden="true">开始日期</span>}
      </label>
      <span className="until">至</span>
      <label className="date">
        <input type="date" aria-label="结束日期" {...bind('end')}/>
        {!filters.end && <span aria-hidden="true">结束日期</span>}
      </label>
    </div>
    <div className="actions">
      <button type="submit" className="primary"><Icon name="search" size={16}/>查询</button>
      <button type="reset"><Icon name="reset" size={16}/>清空</button>
    </div>
    {error && <div role="alert">{error}</div>}
  </form>;
}

function Pagination({ page, pages, onChange }) {
  if (pages < 2) return null;
  return <nav className="pagination" aria-label="历史分页">
    <button aria-label="上一页" disabled={page <= 1} onClick={() => onChange(page - 1)}>
      <Icon name="left" size={16}/>
    </button>
    {pageLinks(page, pages).map((n, i) => n
      ? <button aria-label={'第 ' + n + ' 页'} aria-current={page === n ? 'page' : undefined}
          key={n} onClick={() => onChange(n)}>{n}</button>
      : <span key={'gap' + i}>…</span>
    )}
    <button aria-label="下一页" disabled={page >= pages} onClick={() => onChange(page + 1)}>
      <Icon name="right" size={16}/>
    </button>
  </nav>;
}

function Records({ data, onChange }) {
  const { rows, stats, matched, page, pages } = data;
  return <section id="history" className="panel records" tabIndex={-1}>
    <div className="section-title">
      <h2><Icon name="history"/>历史开奖</h2>
      {matched > 0 && <a className="jump" href="#frequency">看频次 ↓</a>}
      <span className="muted" role="status">共 {formatCount(matched)} 期{page > 0 && ' · 第 ' + page + ' / ' + pages + ' 页'}</span>
    </div>
    {matched ? <>
      <div className="table-head" aria-hidden="true">
        <span>期号</span><span>开奖日期</span>
        <span className="legend">{['front', 'back'].map(zone =>
          <span key={zone} className={zone}>{stats[zone].label}</span>
        )}</span>
      </div>
      <ol>
        {rows.map(row => <li key={row.issue}>
          <strong>{row.issue}</strong>
          <time dateTime={row.date}>{row.date || '日期缺失'}</time>
          <Balls row={row} stats={stats}/>
        </li>)}
      </ol>
      <Pagination page={page} pages={pages} onChange={onChange}/>
    </> : <div className="feedback">
      <Icon name="search" size={28}/><h3>没有匹配的开奖记录</h3>
      <p>请调整期号或日期范围，或点击「清空」查看全部收录记录。</p>
    </div>}
  </section>;
}

function Chart({ zone, values, sorted, maxColumns }) {
  const { label, frequencies, count } = values;
  const ticks = axisTicks(Math.max(...frequencies));
  const items = frequencies.map((value, index) => ({ value, number: String(index + 1).padStart(2, '0') }));
  if (sorted) items.sort((a, b) => b.value - a.value);
  const groupCount = Math.ceil(items.length / maxColumns);
  const columns = Math.ceil(items.length / groupCount);
  const groups = Array.from({ length: groupCount }, (_, i) => items.slice(i * columns, (i + 1) * columns));
  return <section className={'chart ' + zone} aria-label={label + '出现次数'}>
    <div className="chart-title">
      <h3>{label}</h3><span>每期 {count} 个</span>
      <span className="unit">单位：次</span>
    </div>
    {groups.map((group, index) =>
      <div className="plot" key={index} style={{ '--columns': columns }}>
        {ticks.map(tick =>
          <span className="guide" key={tick} aria-hidden="true" style={{ bottom: tick / ticks.at(-1) * 100 + '%' }}>
            <span>{tick}</span>
          </span>
        )}
        {group.map(({ number, value }) =>
          <div className="column" key={number} role="img" aria-label={label + ' ' + number + ' 出现 ' + value + ' 次'}>
            <div className="bar" style={{ height: value / ticks.at(-1) * 100 + '%' }}>
              <span>{value}</span>
            </div>
            <span className="number">{number}</span>
          </div>
        )}
      </div>
    )}
  </section>;
}

function Frequency({ data }) {
  const [sorted, setSorted] = useState(false);
  const compact = useSyncExternalStore(subscribeToWidth, () => smallScreen.matches);
  return <section className="panel frequency" id="frequency" tabIndex={-1}>
    <div className="section-title">
      <h2><Icon name="chart"/>号码频次</h2>
      {data.matched > 0 && <div role="group" aria-label="频次排序">
        {['按号码', '按次数'].map((text, i) =>
          <button key={text} aria-pressed={sorted === Boolean(i)} onClick={() => setSorted(Boolean(i))}>{text}</button>
        )}
      </div>}
    </div>
    {data.matched > 0 ? <>
      <p className="muted">按符合条件的 {formatCount(data.matched)} 期统计
        <a className="jump" href="#history">看历史 ↑</a>
      </p>
      {['front', 'back'].map(zone => <Chart key={zone} zone={zone} values={data.stats[zone]} sorted={sorted} maxColumns={compact ? 12 : 18}/>)}
    </> : <div className="feedback">暂无匹配记录，无法统计号码频次。</div>}
  </section>;
}

function Archive({ type }) {
  const [query, setQuery] = useState({ filters: emptyFilters, page: 1 });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const results = useRef(null);
  const moveToResults = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      controller.abort();
      setError('请求超时，请稍后重试。');
      setBusy(false);
    }, 15000);
    async function load() {
      setBusy(true);
      setError('');
      try {
        const response = await fetch(historyUrl(type, query.filters, query.page), { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (!response.ok) {
          setError(response.status === 400 ? '请检查期号和日期范围后重新查询。' : '暂时无法读取开奖档案。');
          return;
        }
        const result = await response.json();
        if (!controller.signal.aborted) setData(result);
      } catch {
        if (!controller.signal.aborted) setError('连接失败，请检查本地服务后重试。');
      } finally {
        clearTimeout(timeout);
        if (!controller.signal.aborted) setBusy(false);
      }
    }
    load();
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [type, query]);

  useEffect(() => {
    if (!busy && moveToResults.current) {
      moveToResults.current = false;
      if (results.current.getBoundingClientRect().top < 0) results.current.scrollIntoView();
    }
  }, [data, busy]);
  return <main className="wrap">
    {data && <Latest data={data} type={type}/>}
    <Filters onApply={filters => setQuery({ filters, page: 1 })}/>
    <div ref={results} className="results" aria-busy={busy}>
      {busy && <div role="status" className={'feedback loading' + (data ? ' overlay' : ' panel')}>正在读取开奖记录…</div>}
      {error ? <div role="alert" className="panel feedback">
        <h3>{error}</h3>
        <button className="primary" onClick={() => setQuery({ ...query })}>重试</button>
      </div> : data && <div className="columns" inert={busy}>
        <Records data={data} onChange={page => {
          if (page === data.page) return;
          moveToResults.current = true;
          setQuery({ ...query, page });
        }}/>
        <Frequency data={data}/>
      </div>}
    </div>
    <footer>数据来源：{games[type].source} · 本地历史档案，非实时更新</footer>
  </main>;
}

function App() {
  const [type, setType] = useState('ssq');
  return <>
    <Header type={type} onSelect={setType}/>
    <Archive key={type} type={type}/>
  </>;
}

createRoot(document.getElementById('root')).render(<App/>);
