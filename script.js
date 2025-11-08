const COLORS = ["#6366f1", "#f97316", "#22c55e", "#06b6d4", "#e11d48", "#a855f7", "#facc15", "#0ea5e9"];
const STATE = { graph: null };

document.addEventListener("DOMContentLoaded", () => {
	bindUI();
	updateLegend(3);
	buildConnections(5);
	STATE.graph = generateGraphFromMatrix(5);
	drawGraph(STATE.graph, []);
});

function bindUI() {
	nodeCount.onchange = () => {
		const n = +nodeCount.value;
		buildConnections(n);
		STATE.graph = generateGraphFromMatrix(n);
		drawGraph(STATE.graph, []);
		showAlert(""); setTimeSummary([]);
	};

	generateBtn.onclick = () => refreshGraph();
	randomBtn.onclick = () => { randomizeEdges(); refreshGraph(); };
	runBtn.onclick = () => runAllAsync();
	resetBtn.onclick = () => { drawGraph(STATE.graph, []); showAlert(""); setTimeSummary([]); };
	colorCount.onchange = e => updateLegend(+e.target.value);
}

function refreshGraph() {
	const n = +nodeCount.value;
	STATE.graph = generateGraphFromMatrix(n);
	drawGraph(STATE.graph, []);
	showAlert(""); setTimeSummary([]);
}

/* ---------- Connectivity Grid ---------- */
function buildConnections(n) {
	const c = document.getElementById("connectionsContainer"); c.innerHTML = "";
	for (let i = 0; i < n; i++) {
		const row = document.createElement("div"); row.className = "connection-row"; row.textContent = `Node ${i + 1}: `;
		for (let j = i + 1; j < n; j++) {
			const label = document.createElement("label");
			const cb = document.createElement("input");
			cb.type = "checkbox"; cb.checked = true; cb.dataset.pair = `${i}-${j}`;
			cb.onchange = () => { STATE.graph = generateGraphFromMatrix(n); drawGraph(STATE.graph, []); };
			label.append(cb, document.createTextNode(j + 1));
			row.append(label);
		}
		c.append(row);
	}
}

function randomizeEdges() {
	document.querySelectorAll("#connectionsContainer input[type=checkbox]")
		.forEach(cb => { cb.checked = Math.random() > 0.3; });
}

function getConnections(n) {
	const links = [];
	document.querySelectorAll("#connectionsContainer input[type=checkbox]").forEach(cb => {
		if (cb.checked) {
			const [a, b] = cb.dataset.pair.split("-").map(Number);
			links.push({ source: a, target: b });
		}
	});
	return { nodes: Array.from({ length: n }, (_, i) => ({ id: i })), links };
}

function generateGraphFromMatrix(n) { return getConnections(n); }

/* ---------- D3 Graph ---------- */
let sim;
function drawGraph(g, coloring) {
	const svg = d3.select("#graph"); svg.selectAll("*").remove();
	const w = svg.node().clientWidth, h = svg.node().clientHeight;

	sim = d3.forceSimulation(g.nodes)
		.force("link", d3.forceLink(g.links).id(d => d.id).distance(160))
		.force("charge", d3.forceManyBody().strength(-320))
		.force("center", d3.forceCenter(w / 2, h / 2))
		.force("collide", d3.forceCollide(28));

	const link = svg.append("g")
		.attr("stroke", "#999").attr("stroke-opacity", 0.5).attr("stroke-width", 1.2)
		.selectAll("line").data(g.links).enter().append("line");

	const node = svg.append("g").attr("stroke", "#fff").attr("stroke-width", 1.4)
		.selectAll("circle").data(g.nodes).enter().append("circle")
		.attr("r", 20)
		.attr("fill", d => {
			const c = coloring.find(x => x.node === d.id);
			return c ? COLORS[c.color % COLORS.length] : "#ddd";
		});

	const label = svg.append("g").selectAll("text").data(g.nodes).enter().append("text")
		.text(d => d.id + 1).attr("font-size", 11).attr("font-weight", "600")
		.attr("text-anchor", "middle").attr("dy", 3);

	sim.on("tick", () => {
		link.attr("x1", d => d.source.x).attr("y1", d => d.source.y)
			.attr("x2", d => d.target.x).attr("y2", d => d.target.y);
		node.attr("cx", d => d.x).attr("cy", d => d.y);
		label.attr("x", d => d.x).attr("y", d => d.y);
	});
}

/* ---------- Algorithms (async-friendly) ---------- */
function ids(l) { return [typeof l.source === "object" ? l.source.id : l.source, typeof l.target === "object" ? l.target.id : l.target]; }
function canColor(n, c, col, g) { for (const l of g.links) { const [s, t] = ids(l); if ((s === n && col[t] === c) || (t === n && col[s] === c)) return false; } return true; }

async function runBacktrackingAsync(g, k) {
	const start = performance.now();
	const col = Array(g.nodes.length).fill(-1);
	let steps = 0;

	async function dfs(i) {
		if (i === g.nodes.length) return true;
		for (let c = 0; c < k; c++) {
			if (canColor(i, c, col, g)) {
				col[i] = c;
				if (++steps % 2500 === 0) await microYield();
				if (await dfs(i + 1)) return true;
				col[i] = -1;
			}
		}
		return false;
	}

	const ok = await dfs(0);
	return { algo: "Backtracking", success: ok, coloring: col, timeMs: +(performance.now() - start).toFixed(3) };
}

async function runBruteForceAsync(g, k) {
	const start = performance.now();
	const n = g.nodes.length;
	const total = Math.pow(k, n);
	const YIELD_EVERY = 50000;
	for (let mask = 0; mask < total; mask++) {
		if (mask % YIELD_EVERY === 0) await microYield();
		const col = new Array(n); let tmp = mask;
		for (let i = 0; i < n; i++) { col[i] = tmp % k; tmp = Math.floor(tmp / k); }
		let ok = true;
		for (const l of g.links) { const [s, t] = ids(l); if (col[s] === col[t]) { ok = false; break; } }
		if (ok) return { algo: "Brute Force", success: true, coloring: col, timeMs: +(performance.now() - start).toFixed(3) };
	}
	return { algo: "Brute Force", success: false, coloring: [], timeMs: +(performance.now() - start).toFixed(3) };
}

function runGreedy(g, k) {
	const start = performance.now();
	const n = g.nodes.length;
	const col = Array(n).fill(-1);
	for (let u = 0; u < n; u++) {
		const used = new Set();
		for (const l of g.links) {
			const [s, t] = ids(l);
			if (s === u && col[t] !== -1) used.add(col[t]);
			if (t === u && col[s] !== -1) used.add(col[s]);
		}
		let c = 0; while (c < k && used.has(c)) c++;
		if (c >= k) return { algo: "Greedy", success: false, coloring: col, timeMs: +(performance.now() - start).toFixed(3) };
		col[u] = c;
	}
	return { algo: "Greedy", success: true, coloring: col, timeMs: +(performance.now() - start).toFixed(3) };
}

/* micro yield */
function microYield() { return new Promise(r => setTimeout(r, 0)); }

/* ---------- Runner with overlay + large-graph confirm ---------- */
async function runAllAsync() {
	const g = STATE.graph; const k = +colorCount.value;
	let includeBrute = true;
	if (g.nodes.length > 9) {
		includeBrute = confirm("⚠️ Brute Force on graphs with 10+ nodes can take a very long time.\n\nPress OK to run it anyway, or Cancel to skip Brute Force.");
	}

	showOverlay(true);
	await microYield();

	const greedyRes = runGreedy(g, k);
	const btRes = await runBacktrackingAsync(g, k);
	let bfRes = null;
	if (includeBrute) bfRes = await runBruteForceAsync(g, k);

	const results = [btRes, greedyRes];
	if (bfRes) results.splice(1, 0, bfRes);

	const anyFail = results.some(r => !r.success);
	if (anyFail) {
		showAlert("No solution for given k on this graph.");
		drawGraph(g, []);
		setTimeSummary([]);
	} else {
		showAlert("");
		const coloring = btRes.coloring.map((c, i) => ({ node: i, color: c }));
		drawGraph(g, coloring);
		setTimeSummary(results);
	}

	showOverlay(false);
}

/* ---------- UI helpers ---------- */
function setTimeSummary(results) {
	const box = document.getElementById("timeSummary");
	box.innerHTML = "";
	if (!results || !results.length) return;
	results.forEach((r, i) => {
		const row = document.createElement("div");
		row.className = "row";
		const label = document.createElement("div");
		const value = document.createElement("div");
		label.className = "label"; value.className = "value";
		label.textContent = r.algo;
		value.textContent = r.timeMs.toFixed(1) + " ms";
		row.append(label, value);
		box.append(row);
		if (i < results.length - 1) box.append(document.createElement("hr"));
	});
}

function showAlert(msg) {
	alertBox.classList.toggle("hidden", !msg);
	alertBox.textContent = msg || "";
}

function updateLegend(k) {
	colorLegend.innerHTML = "";
	for (let i = 0; i < k; i++) {
		const item = document.createElement("div"); item.className = "legend-item";
		const col = document.createElement("div"); col.className = "legend-color";
		col.style.background = COLORS[i % COLORS.length];
		item.append(col, document.createTextNode("Color " + (i + 1)));
		colorLegend.append(item);
	}
}

function showOverlay(on) {
	const el = document.getElementById("overlay");
	if (on) { el.classList.remove("hidden"); el.classList.add("show"); }
	else { el.classList.remove("show"); el.classList.add("hidden"); }
}
