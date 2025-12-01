import React, { useState, useRef, useEffect } from "react";
import WAVES from "vanta/dist/vanta.waves.min";
import * as THREE from "three";

const uid = (prefix = "P") => `${prefix}${Math.floor(Math.random() * 100000)}`;

class FCFS {
  constructor() { this.q = []; }
  add(proc, now) { proc.lastReady = now; this.q.push(proc); }
  pick(now, current) { return this.q.shift() || null; }
}
class SJF {
  constructor() { this.heap = []; }
  add(proc, now) { proc.lastReady = now; this.heap.push(proc); this.heap.sort((a,b)=>a.burst-b.burst); }
  pick(now, current) { return this.heap.shift() || null; }
}
class SRTF {
  constructor() { this.heap = []; }
  add(proc, now) { proc.lastReady = now; this.heap.push(proc); this.heap.sort((a,b)=>a.remaining-b.remaining); }
  pick(now, current) {
    if (this.heap.length === 0) return null;
    const candidate = this.heap[0];
    if (!current) return this.heap.shift();
    if (candidate.remaining < current.remaining) return this.heap.shift();
    return current;
  }
}
class PrioritySched {
  constructor(preemptive = true) { this.heap = []; this.preemptive = preemptive; }
  add(proc, now) { proc.lastReady = now; this.heap.push(proc); this.heap.sort((a,b)=>a.priority-b.priority); }
  pick(now, current) {
    if (this.heap.length === 0) return null;
    const candidate = this.heap[0];
    if (!current) return this.heap.shift();
    if (this.preemptive && candidate.priority < current.priority) return this.heap.shift();
    return current;
  }
}
class RR {
  constructor(quantum) { this.q = []; this.quantum = quantum; }
  add(proc, now) { proc.lastReady = now; this.q.push(proc); }
  pick(now, current) { if (!current) return this.q.shift() || null; return current; }
}

function simulate(processesIn, schedulerType, options = {}) {
  const processes = processesIn.map((p) => ({ ...p, remaining: Number(p.burst), start: null, completion: null, waiting: 0, lastReady: null }));

  let scheduler;
  switch (schedulerType.type) {
    case "FCFS": scheduler = new FCFS(); break;
    case "SJF": scheduler = new SJF(); break;
    case "SRTF": scheduler = new SRTF(); break;
    case "PRIORITY": scheduler = new PrioritySched(schedulerType.preemptive); break;
    case "RR": scheduler = new RR(schedulerType.quantum); break;
    default: scheduler = new FCFS();
  }

  const CONTEXT = Number(options.context || 0);
  const QUANTUM = schedulerType.type === "RR" ? Number(schedulerType.quantum) : null;

  const events = [];
  const pushEvent = (ev) => { events.push(ev); events.sort((a,b) => a.time - b.time || a.seq - b.seq); };
  let seq = 0;
  for (const p of processes) { pushEvent({ time: Number(p.arrival), type: "ARRIVAL", pid: p.pid, seq: seq++ }); }

  let now = 0;
  let current = null;
  const gantt = [];
  const lookup = Object.fromEntries(processes.map((p) => [p.pid, p]));
  pushEvent({ time: 1e9, type: "DONE", pid: null, seq: seq++ });

  while (events.length > 0) {
    const ev = events.shift();
    now = ev.time;
    if (ev.type === "ARRIVAL") {
      const p = lookup[ev.pid];
      scheduler.add(p, now);
      if (!current) {
        const pick = scheduler.pick(now, null);
        if (pick) {
          current = pick;
          if (current.lastReady != null) current.waiting += now - current.lastReady;
          if (CONTEXT > 0) {
            gantt.push({ start: now, end: now + CONTEXT, pid: "cs" });
            pushEvent({ time: now + CONTEXT, type: "DISPATCH", pid: current.pid, seq: seq++ });
          } else {
            pushEvent({ time: now, type: "DISPATCH", pid: current.pid, seq: seq++ });
          }
        }
      } else {
        const pick = scheduler.pick(now, current);
        if (pick && pick !== current) {
          const elapsed = now - (current.start || now);
          current.remaining -= elapsed;
          if (current.remaining < 1e-9) current.remaining = 0;
          if (gantt.length && gantt[gantt.length - 1].pid === current.pid && gantt[gantt.length - 1].end == null) {
            gantt[gantt.length - 1].end = now;
          }
          current.lastReady = now;
          scheduler.add(current, now);
          current = pick;
          if (current.lastReady != null) current.waiting += now - current.lastReady;
          if (CONTEXT > 0) {
            gantt.push({ start: now, end: now + CONTEXT, pid: "cs" });
            pushEvent({ time: now + CONTEXT, type: "DISPATCH", pid: current.pid, seq: seq++ });
          } else {
            pushEvent({ time: now, type: "DISPATCH", pid: current.pid, seq: seq++ });
          }
        }
      }
    } else if (ev.type === "DISPATCH") {
      const p = lookup[ev.pid];
      if (p.start == null) p.start = now;
      gantt.push({ start: now, end: null, pid: p.pid });
      if (QUANTUM != null) {
        const run = Math.min(p.remaining, QUANTUM);
        pushEvent({ time: now + run, type: p.remaining <= QUANTUM ? "COMPLETE" : "TIMESLICE", pid: p.pid, seq: seq++ });
        p.start = p.start || now;
      } else {
        pushEvent({ time: now + p.remaining, type: "COMPLETE", pid: p.pid, seq: seq++ });
      }
      p.start = p.start || now;
    } else if (ev.type === "TIMESLICE") {
      const p = lookup[ev.pid];
      const elapsed = ev.time - (p.start || ev.time);
      p.remaining -= elapsed;
      if (p.remaining < 1e-9) p.remaining = 0;
      if (gantt.length && gantt[gantt.length - 1].pid === p.pid && gantt[gantt.length - 1].end == null) {
        gantt[gantt.length - 1].end = ev.time;
      }
      p.lastReady = ev.time;
      scheduler.add(p, ev.time);
      current = null;
      const pick = scheduler.pick(ev.time, null);
      if (pick) {
        current = pick;
        if (current.lastReady != null) current.waiting += ev.time - current.lastReady;
        if (CONTEXT > 0) {
          gantt.push({ start: ev.time, end: ev.time + CONTEXT, pid: "cs" });
          pushEvent({ time: ev.time + CONTEXT, type: "DISPATCH", pid: current.pid, seq: seq++ });
        } else {
          pushEvent({ time: ev.time, type: "DISPATCH", pid: current.pid, seq: seq++ });
        }
      }
    } else if (ev.type === "COMPLETE") {
      const p = lookup[ev.pid];
      const elapsed = ev.time - (p.start || ev.time);
      p.remaining -= elapsed;
      if (p.remaining < 1e-9) p.remaining = 0;
      p.completion = ev.time;
      if (gantt.length && gantt[gantt.length - 1].pid === p.pid && gantt[gantt.length - 1].end == null) {
        gantt[gantt.length - 1].end = ev.time;
      }
      current = null;
      const pick = scheduler.pick(ev.time, null);
      if (pick) {
        current = pick;
        if (current.lastReady != null) current.waiting += ev.time - current.lastReady;
        if (CONTEXT > 0) {
          gantt.push({ start: ev.time, end: ev.time + CONTEXT, pid: "cs" });
          pushEvent({ time: ev.time + CONTEXT, type: "DISPATCH", pid: current.pid, seq: seq++ });
        } else {
          pushEvent({ time: ev.time, type: "DISPATCH", pid: current.pid, seq: seq++ });
        }
      }
    } else if (ev.type === "DONE") {
      break;
    }
  }

  const totalTime = Math.max(...processes.map((p) => (p.completion || 0)));
  const cpuBusy = gantt.reduce((acc, seg) => (seg.pid !== "cs" ? acc + ((seg.end || 0) - seg.start) : acc), 0);
  const stats = processes.map((p) => ({
    pid: p.pid,
    arrival: Number(p.arrival),
    burst: Number(p.burst),
    priority: p.priority,
    start: p.start,
    completion: p.completion,
    turnaround: p.completion != null ? p.completion - p.arrival : null,
    waiting: p.waiting,
    response: p.start != null ? p.start - p.arrival : null,
  }));

  return { gantt, stats, summary: { totalTime, cpuUtil: totalTime > 0 ? (cpuBusy / totalTime) * 100 : 0, throughput: totalTime > 0 ? processes.length / totalTime : 0 } };
}

function downloadCSV(gantt, stats, summary) {
  const rows = [];
  rows.push(["Gantt segments"]);
  rows.push(["start", "end", "pid"]);
  for (const s of gantt) rows.push([s.start, s.end, s.pid]);
  rows.push([]);
  rows.push(["Stats"]);
  rows.push(["pid", "arrival", "burst", "priority", "start", "completion", "turnaround", "waiting", "response"]);
  for (const r of stats) rows.push([r.pid, r.arrival, r.burst, r.priority, r.start, r.completion, r.turnaround, r.waiting, r.response]);
  rows.push([]);
  rows.push(["Summary"]);
  rows.push(["totalTime", "cpuUtil", "throughput"]);
  rows.push([summary.totalTime, summary.cpuUtil, summary.throughput]);

  const csv = rows.map((r) => r.map((c) => (c == null ? "" : String(c))).map((v) => (v.includes(",") ? `"${v}"` : v)).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "scheduler_output.csv";
  a.click();
  URL.revokeObjectURL(url);
}

function GanttSVG({ segments, height = 160 }) {
  if (!segments || segments.length === 0) return <div className="text-sm text-gray-500">No Gantt data</div>;
  const start = Math.min(...segments.map((s) => s.start));
  const end = Math.max(...segments.map((s) => s.end || s.start));
  const width = 900;
  const scale = (t) => ((t - start) / (end - start || 1)) * (width - 80) + 40;
  const pidColors = {};
  const colorFor = (pid) => {
    if (pid === "cs") return "#444444";
    if (!pidColors[pid]) {
      const h = (pid.split("").reduce((s, ch) => s + ch.charCodeAt(0), 0) * 37) % 360;
      pidColors[pid] = `hsl(${h} 80% 55%)`;
    }
    return pidColors[pid];
  };

  return (
    <svg className="w-full" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet">
      <rect x="0" y="0" width={width} height={height} fill="#fbfbfb" rx="6" />
      <line x1="40" x2={width - 40} y1={height - 30} y2={height - 30} stroke="#d1d5db" />
      {Array.from({ length: 6 }).map((_, i) => {
        const t = start + (i / 5) * (end - start || 1);
        const x = scale(t);
        return (
          <g key={i}>
            <line x1={x} x2={x} y1={height - 36} y2={height - 24} stroke="#e5e7eb" />
            <text x={x} y={height - 8} fontSize="10" textAnchor="middle" fill="#374151">{t.toFixed(2)}</text>
          </g>
        );
      })}
      {segments.map((s, idx) => {
        const x = scale(s.start);
        const w = Math.max(2, scale(s.end) - scale(s.start));
        const y = 20 + (idx % 6) * 18;
        const color = colorFor(s.pid);
        return (
          <g key={idx}>
            <rect x={x} y={y} width={w} height={12} rx={3} fill={color} opacity={s.pid === "cs" ? 0.9 : 0.95} />
            <text x={x + 6} y={y + 9} fontSize="10" fill="#fff">{s.pid}</text>
          </g>
        );
      })}
    </svg>
  );
}

export default function CpuScheduler() {
  const [processText, setProcessText] = useState(`P1 0 8 2\nP2 1 4 1\nP3 2 9 3\nP4 3 5 2`);
  const [processes, setProcesses] = useState([]);
  const [schedulerChoice, setSchedulerChoice] = useState("FCFS");
  const [preemptive, setPreemptive] = useState(true);
  const [quantum, setQuantum] = useState(2.0);
  const [contextSwitch, setContextSwitch] = useState(0.0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const fileRef = useRef();
const vantaRef = useRef(null);

useEffect(() => {
  let mounted = true;
  let attempts = 0;
  let vantaInstance = null;

  const create = () => {
    if (!mounted) return;
    if (window.VANTA && window.VANTA.WAVES && window.THREE && vantaRef.current) {
      if (vantaRef.current._vanta && typeof vantaRef.current._vanta.destroy === "function") {
        try { vantaRef.current._vanta.destroy(); } catch (e) { /* ignore */ }
      }
      vantaInstance = window.VANTA.WAVES({
        el: vantaRef.current,
        THREE: window.THREE,
        mouseControls: true,
        touchControls: true,
        gyroControls: false,
        minHeight: 200.00,
        minWidth: 200.00,
        scale: 1.00,
        scaleMobile: 1.00,
      });
      vantaRef.current._vanta = vantaInstance;
      return;
    }

    attempts++;
    if (attempts > 60) return; 
    setTimeout(create, 100);
  };

  create();

  return () => {
    mounted = false;
    try {
      const v = vantaRef.current && vantaRef.current._vanta;
      if (v && typeof v.destroy === "function") v.destroy();
    } catch (e) { /* ignore */ }
  };
}, []);


  const parseProcesses = () => {
    const lines = processText.split("\n").map((l) => l.trim()).filter((l) => l.length > 0);
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const parts = lines[i].split(/\s+/);
      if (parts.length < 3) {
        setError(`Line ${i + 1}: need at least pid arrival burst`);
        return null;
      }
      const pid = parts[0];
      const arrival = Number(parts[1]);
      const burst = Number(parts[2]);
      const priority = parts.length >= 4 ? Number(parts[3]) : 0;
      if (Number.isNaN(arrival) || Number.isNaN(burst)) {
        setError(`Line ${i + 1}: arrival/burst must be numbers`);
        return null;
      }
      out.push({ pid, arrival, burst, priority });
    }
    setError(null);
    return out;
  };

  const loadSample = () => setProcessText(`P1 0 8 2\nP2 1 4 1\nP3 2 9 3\nP4 3 5 2`);
  const genRandom = () => {
    const arr = [];
    for (let i = 1; i <= 6; i++) arr.push(`P${i} ${Number((Math.random() * 6).toFixed(2))} ${Number((1 + Math.random() * 9).toFixed(2))} ${Math.floor(Math.random() * 4)}`);
    setProcessText(arr.join("\n"));
  };

  const runSim = () => {
    const parsed = parseProcesses();
    if (!parsed) return;
    setProcesses(parsed);
    const schedulerType = (() => {
      if (schedulerChoice === "FCFS") return { type: "FCFS" };
      if (schedulerChoice === "SJF") return { type: "SJF" };
      if (schedulerChoice === "SRTF") return { type: "SRTF" };
      if (schedulerChoice === "PRIORITY") return { type: "PRIORITY", preemptive };
      if (schedulerChoice === "RR") return { type: "RR", quantum: Number(quantum) };
      return { type: "FCFS" };
    })();
    const out = simulate(parsed, schedulerType, { context: Number(contextSwitch) });
    setResult(out);
  };

  return (
       <div ref={vantaRef} className="min-h-screen p-6">
      <div className="max-w-6xl mx-auto bg-white shadow-lg rounded-2xl p-6 grid gap-6">

        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold">CPU Scheduling Simulator</h1>
            <p className="text-sm text-gray-600">Interactive visual simulator for FCFS, SJF, SRTF, Priority and Round-Robin.</p>
          </div>
          <div className="text-sm text-gray-500">Single-burst model • Context switch supported</div>
        </header>

        <section className="grid grid-cols-12 gap-4">
          <div className="col-span-5">
            <label className="block text-sm font-medium text-gray-700">Processes (one per line)</label>
            <textarea ref={fileRef} value={processText} onChange={(e) => setProcessText(e.target.value)} rows={10} className="mt-2 w-full p-3 border rounded-lg text-sm font-mono bg-gray-50"></textarea>
            <div className="flex items-center gap-2 mt-2">
              <button onClick={loadSample} className="px-3 py-1 rounded bg-indigo-600 text-white text-sm">Load sample</button>
              <button onClick={genRandom} className="px-3 py-1 rounded bg-rose-500 text-white text-sm">Random</button>
              <button onClick={() => { setProcessText(processText + `\nP${Math.floor(Math.random()*999) } 0 1 0`); }} className="px-3 py-1 rounded bg-gray-200 text-sm">Add random line</button>
            </div>
            <p className="text-xs text-gray-500 mt-2">Format: <code>PID arrival burst [priority]</code>. Example: <code>P1 0 8 2</code></p>
            {error && <div className="mt-2 text-sm text-red-600">{error}</div>}
          </div>

          <div className="col-span-7">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700">Scheduler</label>
                <select value={schedulerChoice} onChange={(e) => setSchedulerChoice(e.target.value)} className="mt-2 w-full p-2 border rounded">
                  <option value="FCFS">FCFS</option>
                  <option value="SJF">SJF (non-preemptive)</option>
                  <option value="SRTF">SRTF (preemptive)</option>
                  <option value="PRIORITY">Priority</option>
                  <option value="RR">Round-Robin</option>
                </select>
                {schedulerChoice === "PRIORITY" && (
                  <div className="mt-2 flex items-center gap-2">
                    <label className="text-sm text-gray-600">Preemptive</label>
                    <input type="checkbox" checked={preemptive} onChange={(e) => setPreemptive(e.target.checked)} />
                  </div>
                )}
                {schedulerChoice === "RR" && (
                  <div className="mt-2">
                    <label className="text-sm text-gray-600">Quantum</label>
                    <input type="number" value={quantum} onChange={(e) => setQuantum(e.target.value)} step="0.1" className="mt-1 p-2 border rounded w-full" />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700">Context switch time</label>
                <input type="number" step="0.1" value={contextSwitch} onChange={(e) => setContextSwitch(e.target.value)} className="mt-2 p-2 border rounded w-full" />

                <div className="mt-4">
                  <button onClick={runSim} className="px-4 py-2 rounded bg-green-600 text-white font-medium">Run Simulation</button>
                  <button onClick={() => { setResult(null); setProcesses([]); }} className="ml-2 px-3 py-2 rounded bg-gray-200">Reset</button>
                </div>
              </div>
            </div>

            <div className="mt-4">
              <h3 className="text-sm font-medium text-gray-700">Output</h3>
              <div className="mt-2 bg-gray-50 p-3 rounded">
                {result ? (
                  <>
                    <div className="mb-4">
                      <GanttSVG segments={result.gantt} />
                    </div>
                    <div className="flex items-center gap-2">
                      <button onClick={() => downloadCSV(result.gantt, result.stats, result.summary)} className="px-3 py-1 rounded bg-blue-600 text-white text-sm">Download CSV</button>
                    </div>
                    <div className="mt-4 overflow-auto">
                      <table className="w-full text-sm border-collapse">
                        <thead>
                          <tr className="text-left">
                            <th className="p-2">PID</th>
                            <th className="p-2">Arrival</th>
                            <th className="p-2">Burst</th>
                            <th className="p-2">Priority</th>
                            <th className="p-2">Start</th>
                            <th className="p-2">Completion</th>
                            <th className="p-2">Turnaround</th>
                            <th className="p-2">Waiting</th>
                            <th className="p-2">Response</th>
                          </tr>
                        </thead>
                        <tbody>
                          {result.stats.map((r) => (
                            <tr key={r.pid} className="border-t">
                              <td className="p-2">{r.pid}</td>
                              <td className="p-2">{Number(r.arrival).toFixed(2)}</td>
                              <td className="p-2">{Number(r.burst).toFixed(2)}</td>
                              <td className="p-2">{r.priority}</td>
                              <td className="p-2">{r.start != null ? r.start.toFixed(2) : "-"}</td>
                              <td className="p-2">{r.completion != null ? r.completion.toFixed(2) : "-"}</td>
                              <td className="p-2">{r.turnaround != null ? r.turnaround.toFixed(2) : "-"}</td>
                              <td className="p-2">{Number(r.waiting).toFixed(2)}</td>
                              <td className="p-2">{r.response != null ? r.response.toFixed(2) : "-"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <div className="mt-4 p-3 bg-white rounded shadow-sm">
                        <div>Total time: <strong>{result.summary.totalTime?.toFixed(2)}</strong></div>
                        <div>CPU utilization: <strong>{result.summary.cpuUtil?.toFixed(2)}%</strong></div>
                        <div>Throughput: <strong>{result.summary.throughput?.toFixed(4)} proc/unit</strong></div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="text-sm text-gray-500">Run the simulation to see Gantt and stats.</div>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
