import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlow, Handle, Position } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsRight,
  Clapperboard,
  FileSearch,
  FolderOpen,
  GitFork,
  History,
  Maximize,
  MessagesSquare,
  Minus,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Scan,
  SkipBack,
  SkipForward,
  X,
} from "lucide-react";
import {
  clock,
  colors,
  identity,
  duration,
  indexAt,
  type Show,
  type Entry,
  type Scene,
} from "./model";
import { Office } from "./Office";
import { cueKey, stageAt } from "./stage";
import "./style.css";

const speeds = [1, 2, 5, 10, 30, 60];
function chapter(s: Scene) {
  switch (s.cue?.kind) {
    case "owner":
      return "オーナーへ報告";
    case "meeting":
      return "別室で会議";
    case "retrospective":
      return "振り返り · 改善案";
    case "distribute":
      return "並列分担 · " + s.fact.text;
    case "review":
      return "監査 · " + s.fact.text;
    default:
      return s.fact.kind + " · " + s.fact.text;
  }
}
const states = {
  working: "作業中",
  waiting: "確認待ち",
  talking: "会話中",
  idle: "待機中",
};
const get = async (path: string, signal?: AbortSignal) => {
  const r = await fetch("/api/shows" + path, { signal });
  if (!r.ok) throw Error("読み込みに失敗しました");
  return r.json();
};
function Step({ data }: any) {
  return (
    <div className={"step " + data.status}>
      <Handle type="target" position={Position.Top} style={{ left: 22 }} />
      <span>
        {data.status === "done" ? (
          <Check size={12} strokeWidth={3} />
        ) : data.status === "now" ? (
          <i />
        ) : null}
      </span>
      <b>{data.title}</b>
      {data.people.map(
        ({
          name,
          color,
          task,
        }: {
          name: string;
          color: string;
          task?: string;
        }) => (
          <small
            key={color}
            title={task}
            style={{ "--tone": color } as React.CSSProperties}
          >
            {name}
          </small>
        ),
      )}
      <Handle type="source" position={Position.Bottom} style={{ left: 22 }} />
    </div>
  );
}
const nodeTypes = { step: Step };
function Workflow({
  show,
  idx,
  seek,
}: {
  show: Show;
  idx: number;
  seek: (n: number) => void;
}) {
  const [width, setWidth] = useState(310);
  const el = useRef<HTMLDivElement>(null);
  const current = show.scenes[idx].step;
  const nodes = useMemo(
    () =>
      show.steps.map((s, i) => {
        const at = show.scenes.findIndex((x) => x.step === i);
        const cue = show.scenes.find(
          (x) => x.step === i && x.cue?.kind === "distribute",
        )?.cue;
        const people = (
          cue?.kind === "distribute"
            ? cue.assignments
            : [{ actor: s.actor, task: undefined }]
        ).map(({ actor, task }) => {
          const person = show.cast.findIndex((a) => a.id === actor);
          return { name: show.cast[person].name, color: colors[person], task };
        });
        return {
          id: String(i),
          type: "step",
          position: { x: 0, y: i * 46 },
          width: Math.max(182, width),
          height: 38,
          data: {
            title: s.title,
            people,
            at,
            status:
              current === i ? "now" : at >= 0 && at < idx ? "done" : "next",
          },
          ariaLabel: s.title,
          style: { cursor: at < 0 ? "default" : "pointer" },
        };
      }),
    [show, idx, current, width],
  );
  const edges = useMemo(
    () =>
      show.steps.flatMap((s, i) =>
        s.parents.map((from) => ({
          source: String(from),
          target: String(i),
          id: from + "-" + i,
          type: from === i - 1 ? "straight" : "smoothstep",
          style: {
            stroke: from < current ? "#799dec" : "#d7deeb",
            strokeWidth: 1.6,
          },
        })),
      ),
    [show, current],
  );
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el.current!);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (el.current) el.current.scrollTop = Math.max(0, current * 46 - 95);
  }, [current]);
  return (
    <section className="workflow">
      <h2>
        <GitFork />
        ワークフロー
        <em>
          {current + 1} / {show.steps.length}
        </em>
      </h2>
      <div ref={el} className="flow">
        <div style={{ height: nodes.length * 46 - 7 }}>
          <ReactFlow
            nodeTypes={nodeTypes}
            nodes={nodes}
            edges={edges}
            onNodeClick={(_, node) => {
              if (node.data.at >= 0) seek(node.data.at);
            }}
            zoomOnScroll={false}
            preventScrolling={false}
            panOnDrag={false}
            zoomOnDoubleClick={false}
            zoomOnPinch={false}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={false}
            autoPanOnNodeFocus={false}
            proOptions={{ hideAttribution: true }}
          />
        </div>
      </div>
    </section>
  );
}
function App() {
  const [list, setList] = useState<Entry[]>([]);
  const [selected, setSelected] = useState("");
  const [show, setShow] = useState<Show>();
  const [notice, setNotice] = useState("");
  const [connected, setConnected] = useState(false);
  const [time, setTime] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [skip, setSkip] = useState(false);
  const [follow, setFollow] = useState(false);
  const [panel, setPanel] = useState("");
  const [detail, setDetail] = useState(-1);
  const [filter, setFilter] = useState(-1);
  const [labels, setLabels] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [reset, setReset] = useState(0);
  const [wide, setWide] = useState(false);
  const [banner, setBanner] = useState("");
  const [tick, setTick] = useState(0);
  const last = useRef<Show | undefined>(undefined);
  const log = useRef<HTMLDivElement>(null);
  const idx = show ? indexAt(show, time) : 0;
  const end = show ? duration(show) : 1;
  const scene = show?.scenes[idx];
  useEffect(() => {
    let stop = false,
      ws: WebSocket,
      timer: number;
    const open = () => {
      ws = new WebSocket("ws://" + location.host + "/updates");
      ws.onmessage = () => {
        setTick((n) => n + 1);
        setConnected(true);
      };
      ws.onclose = () => {
        if (!stop) {
          setConnected(false);
          timer = window.setTimeout(open, 5000);
        }
      };
    };
    open();
    return () => {
      stop = true;
      ws.close();
      clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    const c = new AbortController();
    get("", c.signal)
      .then((entries: Entry[]) => {
        setList(entries);
        if (!entries.length) {
          setNotice("上演できるシナリオがありません");
          setShow(undefined);
          return;
        }
        setSelected((old) =>
          entries.some((item) => item.id === old) ? old : entries[0].id,
        );
        setNotice("");
      })
      .catch(() => {
        if (!c.signal.aborted) setNotice("サーバーに接続できません");
      });
    return () => c.abort();
  }, [tick]);
  useEffect(() => {
    if (!selected || !list.some((x) => x.id === selected)) return;
    const c = new AbortController();
    get("/" + selected, c.signal)
      .then((next: Show) => {
        const old = last.current;
        const switched = old?.id !== next.id;
        if (switched) {
          const newest = !list.some(
            (other) =>
              identity(other) === identity(next) &&
              other.director === next.director &&
              other.revision > next.revision,
          );
          const atEdge = next.live && (newest || !old);
          setTime((t) =>
            atEdge
              ? next.scenes.at(-1)!.at
              : old && identity(old) === identity(next)
                ? Math.min(t, duration(next))
                : !old && next.sample && next.project === "checkout"
                  ? 79
                  : 0,
          );
          setFollow(atEdge);
          setFilter(-1);
          setDetail(-1);
          setPlaying(false);
          last.current = next;
        }
        setShow(next);
        setNotice("");
      })
      .catch(() => {
        if (!c.signal.aborted) setNotice("シナリオを読み込めません");
      });
    return () => c.abort();
  }, [selected, list]);
  useEffect(() => {
    if (!follow || !show) return;
    const latest = list
      .filter(
        (x) => identity(x) === identity(show) && x.director === show.director,
      )
      .sort((a, b) => b.revision - a.revision)[0];
    if (latest && latest.revision > show.revision) setSelected(latest.id);
    setTime(show.scenes.at(-1)!.at);
  }, [show, follow, list]);
  const seek = useCallback(
    (n: number) => {
      setFollow(false);
      setTime(Math.min(end, Math.max(0, n)));
    },
    [end],
  );
  const jump = useCallback(
    (i: number) => {
      if (show)
        seek(show.scenes[Math.min(Math.max(0, i), show.scenes.length - 1)].at);
    },
    [show, seek],
  );
  const play = useCallback(() => {
    setFollow(false);
    if (time >= end) setTime(0);
    setPlaying((p) => !p);
  }, [time >= end]);
  useEffect(() => {
    if (!playing || !show) return;
    let before = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now(),
        dt = ((now - before) * speed) / 1000;
      before = now;
      setTime((t) => {
        const i = indexAt(show, t),
          next = show.scenes[i + 1]?.at;
        if (
          skip &&
          next &&
          !show.scenes[i].cue &&
          next - t > 4 &&
          t - show.scenes[i].at > 3
        )
          return next;
        return Math.min(end, t + dt);
      });
    }, 40);
    return () => clearInterval(timer);
  }, [playing, speed, skip, show, end]);
  useEffect(() => {
    if (time >= end) setPlaying(false);
  }, [time, end]);
  useEffect(() => {
    if (!playing || !scene?.cut || time - scene.at > 1) return;
    setBanner(scene.cut);
    const timer = window.setTimeout(() => setBanner(""), 1350);
    return () => {
      clearTimeout(timer);
      setBanner("");
    };
  }, [idx, playing]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (panel || detail >= 0) {
          setPanel("");
          setDetail(-1);
        } else setWide(false);
      }
      if (
        panel ||
        detail >= 0 ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement
      )
        return;
      if (e.code === "Space" && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        play();
      }
      if (e.key === "ArrowRight") jump(idx + 1);
      if (e.key === "ArrowLeft") jump(idx - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel, detail, idx, jump, play]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = 0;
  }, [idx, filter]);
  const actorClick = useCallback((i: number) => {
    setFilter((f) => (f === i ? -1 : i));
    setWide(false);
  }, []);
  if (!show || !scene || notice)
    return (
      <main className="loading">
        <img src="/mark.svg" />
        {notice || "agokit Theater"}
      </main>
    );
  const actor = show.cast.find((a) => a.id === scene.actor)!;
  const frame = stageAt(show, idx, time, end, follow);
  const highlights = show.scenes.filter(
    (s, i) => s.cue && (!i || cueKey(s) !== cueKey(show.scenes[i - 1])),
  );
  const projects = Array.from(
    new Set(list.map(identity)),
    (key) =>
      list
        .filter((x) => identity(x) === key)
        .sort(
          (a, b) => Number(b.live) - Number(a.live) || b.revision - a.revision,
        )[0],
  );
  const versions = list.filter((x) => identity(x) === identity(show));
  const evidence = show.scenes[detail];
  const visit = evidence?.cue?.kind === "visit" ? evidence.cue : null;
  const choose = (x: Entry) => {
    setPanel("");
    setSelected(x.id);
    if (selected !== x.id) setFollow(false);
  };
  const toggle = (name: string) => setPanel((v) => (v === name ? "" : name));
  const events = show.scenes
    .map((s, i) => ({ ...s, i }))
    .filter(
      (s) => s.i <= idx && (filter === -1 || s.actor === show.cast[filter]?.id),
    )
    .reverse();
  return (
    <div className={"app" + (wide ? " expanded" : "")}>
      <header>
        <div className="brand">
          <img src="/mark.svg" alt="" />
          agokit <strong>Theater</strong>
        </div>
        <div className="picker project">
          <button onClick={() => toggle("project")}>
            <FolderOpen />
            <b>{show.title}</b>
            <ChevronDown />
          </button>
          {panel === "project" && (
            <div className="menu">
              <h3>案件を選択</h3>
              {projects.map((p) => (
                <button key={identity(p)} onClick={() => choose(p)}>
                  <span>
                    {p.title}
                    <small>
                      {p.sample ? "サンプル" : p.org} {p.live ? "・進行中" : ""}{" "}
                      ・ {p.project} / #{p.job}
                    </small>
                  </span>
                  {identity(p) === identity(show) ? (
                    <Check />
                  ) : (
                    <ChevronRight />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="picker director">
          <button onClick={() => toggle("director")}>
            <Clapperboard />
            <span>演出</span>
            <b>{show.by}</b>
            <ChevronDown />
          </button>
          {panel === "director" && (
            <div className="menu">
              <h3>演出・バージョン</h3>
              {versions.map((v) => (
                <button key={v.id} onClick={() => choose(v)}>
                  <span>
                    {v.by}
                    <small>
                      {v.director} ・ v{v.revision}
                      {v.live &&
                      !versions.some(
                        (x) =>
                          x.director === v.director && x.revision > v.revision,
                      )
                        ? " ・ 進行中"
                        : ""}
                    </small>
                  </span>
                  {v.id === show.id && <Check />}
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          className="info"
          title="案件の概要"
          aria-label="案件の概要"
          onClick={() => {
            setPlaying(false);
            toggle("info");
          }}
        >
          <FileSearch />
        </button>
      </header>
      <main>
        <div className="theater">
          <div className="stage" data-room={frame.room}>
            <div className="grid"></div>
            <div className="shadow"></div>
            <div className="mode">
              <span className={follow ? "live" : ""}>
                <i />
                {follow ? (connected ? "LIVE" : "切断中") : "REPLAY"}
              </span>
              {show.sample && <small>サンプル</small>}
              {highlights.length > 0 && (
                <label className="chapters">
                  見どころ
                  <ChevronDown />
                  <select
                    aria-label="見どころを再生"
                    value=""
                    onChange={(e) => {
                      if (!e.target.value) return;
                      seek(Number(e.target.value));
                      setPlaying(true);
                      setZoom(1);
                      setReset((n) => n + 1);
                    }}
                  >
                    <option value="" disabled>
                      場面を選んで再生
                    </option>
                    {highlights.map((s) => (
                      <option value={s.at} key={s.at}>
                        {clock(s.at)}　{chapter(s)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <div className="tools">
              <button
                title="吹き出しと名前"
                className={labels ? "on" : ""}
                onClick={() => setLabels((x) => !x)}
              >
                <MessagesSquare />
              </button>
              <button
                title="カメラを戻す"
                onClick={() => {
                  setZoom(1);
                  setReset((n) => n + 1);
                }}
              >
                <Scan />
              </button>
              <button title="表示切替" onClick={() => setWide(!wide)}>
                <Maximize />
              </button>
            </div>
            <Office
              show={show}
              idx={idx}
              frame={frame}
              labels={labels}
              select={actorClick}
              reset={reset}
              zoom={zoom}
            />
            {scene.cue?.kind === "retrospective" &&
              frame.room === "retrospective" && (
                <div className="notes">
                  <div>
                    <strong>続ける</strong>
                    {scene.cue.keep}
                  </div>
                  <div>
                    <strong>課題</strong>
                    {scene.cue.problem}
                  </div>
                  <div>
                    <strong>次に試す</strong>
                    {scene.cue.try}
                  </div>
                </div>
              )}
            <div className="zooms">
              <button
                title="拡大"
                onClick={() => setZoom((n) => Math.min(2, n + 0.15))}
              >
                <Plus />
              </button>
              <button
                title="縮小"
                onClick={() => setZoom((n) => Math.max(0.55, n - 0.15))}
              >
                <Minus />
              </button>
            </div>
            <AnimatePresence>
              {banner && (
                <motion.div
                  key={banner}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -14 }}
                  className="cut"
                >
                  {banner}
                </motion.div>
              )}
            </AnimatePresence>
            <button
              className="caption"
              onClick={() => {
                setPlaying(false);
                setDetail(idx);
              }}
            >
              <i style={{ background: colors[show.cast.indexOf(actor)] }} />
              {actor.name}
              <span>{frame.note || states[scene.state]}</span>
              <ChevronRight />
            </button>
          </div>
          <div className="controls">
            <div className="seek">
              <div className="track">
                <div style={{ width: (100 * time) / end + "%" }} />
                {show.scenes.map((s) => (
                  <i
                    key={s.at}
                    style={{ left: (s.at / end) * 100 + "%" }}
                    className={s.at <= time ? "past" : ""}
                  />
                ))}
              </div>
              <input
                type="range"
                aria-label="再生位置"
                min={0}
                max={end}
                step={0.01}
                value={time}
                onChange={(e) => seek(Number(e.target.value))}
              />
            </div>
            <div className="controlsRow">
              <button title="最初から" onClick={() => seek(0)}>
                <RotateCcw />
              </button>
              <button
                title="前のイベント"
                onClick={() => jump(idx - 1)}
                disabled={idx === 0}
              >
                <SkipBack fill="currentColor" />
              </button>
              <button
                className="play"
                title={playing ? "一時停止" : "再生"}
                onClick={play}
              >
                {playing ? (
                  <Pause fill="currentColor" />
                ) : (
                  <Play fill="currentColor" />
                )}
              </button>
              <button
                title="次のイベント"
                onClick={() => jump(idx + 1)}
                disabled={idx === show.scenes.length - 1}
              >
                <SkipForward fill="currentColor" />
              </button>
              <div className="elapsed">
                {clock(time)} <span>/ {clock(end)}</span>
              </div>
              <div className="spacer" />
              {show.live && (
                <button
                  className="toLive"
                  onClick={() => {
                    setPlaying(false);
                    setFollow(true);
                  }}
                >
                  <Radio />
                  LIVE
                </button>
              )}
              <button
                className={"skip " + (skip ? "on" : "")}
                aria-pressed={skip}
                title="空白スキップ"
                onClick={() => setSkip((v) => !v)}
              >
                <ChevronsRight />
                <span>空白スキップ</span>
              </button>
              <label className="speed">
                {speed}×<ChevronDown />
                <select
                  aria-label="再生速度"
                  value={speed}
                  onChange={(e) => setSpeed(+e.target.value)}
                >
                  {speeds.map((s) => (
                    <option key={s} value={s}>
                      {s}×
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </div>
        <aside>
          <Workflow show={show} idx={idx} seek={jump} />
          <section className="history">
            <h2>
              <History />
              イベント履歴
              <label className="filter">
                {filter < 0 ? "全員" : show.cast[filter]?.name}
                <ChevronDown />
                <select
                  aria-label="担当で絞り込み"
                  value={filter}
                  onChange={(e) => setFilter(+e.target.value)}
                >
                  <option value="-1">全員</option>
                  {show.cast.map((a, i) => (
                    <option key={a.id} value={i}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
            </h2>
            <div className="events" ref={log}>
              {events.length === 0 && <p>この時点までの記録はありません</p>}
              {events.map((s) => {
                const a = show.cast.findIndex((x) => x.id === s.actor);
                return (
                  <button
                    key={s.i}
                    className={idx === s.i ? "current" : ""}
                    onClick={() => {
                      jump(s.i);
                      setPlaying(false);
                      setDetail(s.i);
                    }}
                  >
                    <span className="pip" style={{ background: colors[a] }} />
                    <div>
                      <small>
                        {show.cast[a].name}
                        <time>{clock(s.at)}</time>
                      </small>
                      <b>{s.fact.text}</b>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </aside>
      </main>
      {panel && panel !== "info" && (
        <div className="shield" onClick={() => setPanel("")} />
      )}
      {(evidence || panel === "info") && (
        <div
          className="veil"
          onClick={() => {
            setDetail(-1);
            setPanel("");
          }}
        >
          <section
            role="dialog"
            className="dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <h2>
              {evidence ? "イベント詳細" : "案件概要"}
              <button
                title="閉じる"
                onClick={() => {
                  setDetail(-1);
                  setPanel("");
                }}
              >
                <X />
              </button>
            </h2>
            <small>
              {show.org} / {show.project}　親ジョブ #{show.job}
            </small>
            {evidence ? (
              <>
                <h3>{evidence.fact.text}</h3>
                <p>
                  {evidence.fact.kind}　{evidence.fact.agent || "担当記録なし"}
                  　{clock(evidence.at)}
                </p>
                <dl>
                  {Object.entries(evidence.fact)
                    .filter(([k]) => !["text", "kind", "agent"].includes(k))
                    .map(([k, v]) => (
                      <div key={k}>
                        <dt>{k === "actor" ? "記録上の実行者" : k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                </dl>
                {visit?.sourceEvent && (
                  <p>
                    演出上の引き継ぎ　#{visit.sourceEvent}　
                    {show.cast.find((a) => a.id === visit.visitor)?.name} →{" "}
                    {show.cast.find((a) => a.id === visit.target)?.name}
                  </p>
                )}
                <small>演出上のセリフ ・ {show.by}</small>
                <blockquote>{evidence.speech}</blockquote>
              </>
            ) : (
              <>
                <h3>{show.title}</h3>
                <p>{show.summary}</p>
                <p>
                  {show.scenes.length} イベント　{show.by} v{show.revision}
                </p>
                <small>
                  吹き出しは脚色です。記録上の事実は各イベントの詳細で確認できます。
                </small>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
