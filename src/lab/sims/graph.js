function compareIds(a, b) {
  return String(a).localeCompare(String(b), undefined, { numeric: true });
}

function normalizeEdge(raw, index) {
  if (Array.isArray(raw)) {
    const [u, v, w = 1] = raw;
    const weight = Number(w);
    if (Number.isNaN(weight)) throw new Error(`Invalid weight on edge ${index}`);
    return { id: `e${index}`, u: String(u), v: String(v), w: weight };
  }
  const u = raw.u ?? raw.from ?? raw.source;
  const v = raw.v ?? raw.to ?? raw.target;
  const rawWeight = raw.w ?? raw.weight ?? 1;
  const weight = Number(rawWeight);
  if (u === undefined || v === undefined) {
    throw new Error(`Edge ${index} is missing endpoints`);
  }
  if (Number.isNaN(weight)) {
    throw new Error(`Invalid weight on edge ${u}-${v}`);
  }
  return { id: raw.id ?? `e${index}`, u: String(u), v: String(v), w: weight };
}

function parseGraph(input, options = {}) {
  const isObj = input && !Array.isArray(input);
  const rawEdges = isObj ? (input.edges ?? []) : (input ?? []);
  const explicitNodes = isObj && Array.isArray(input.nodes) ? input.nodes.map(String) : [];
  const directed = Boolean(options.directed ?? (isObj ? input.directed : false));
  const forceUndirected = Boolean(options.forceUndirected);
  const effectiveDirected = forceUndirected ? false : directed;

  const edges = rawEdges.map((e, i) => ({
    ...normalizeEdge(e, i),
    directed: effectiveDirected
  }));

  const nodeSet = new Set(explicitNodes);
  for (const e of edges) {
    nodeSet.add(e.u);
    nodeSet.add(e.v);
  }
  if (options.startNode !== undefined && options.startNode !== null && options.startNode !== '') {
    nodeSet.add(String(options.startNode));
  }

  const nodes = [...nodeSet].sort(compareIds);
  const adj = new Map(nodes.map((n) => [n, []]));

  for (const e of edges) {
    adj.get(e.u).push({ to: e.v, w: e.w, edge: e });
    if (!effectiveDirected && e.u !== e.v) {
      adj.get(e.v).push({ to: e.u, w: e.w, edge: e });
    }
  }

  for (const list of adj.values()) {
    list.sort((a, b) => compareIds(a.to, b.to) || a.w - b.w);
  }

  return { nodes, edges, adj, directed: effectiveDirected };
}

function makeGraphState(algorithm, graph, overrides = {}) {
  return {
    algorithm,
    nodes: graph.nodes,
    edges: graph.edges,
    directed: graph.directed,
    currentNode: null,
    activeEdge: null,
    visited: [],
    order: [],
    frontier: [],
    distances: {},
    parent: {},
    treeEdges: [],
    rejectedEdges: [],
    totalWeight: 0,
    note: '',
    done: false,
    ...overrides
  };
}

function resolveStart(graph, startNode) {
  if (startNode !== undefined && startNode !== null && startNode !== '') {
    return String(startNode);
  }
  return graph.nodes[0] ?? null;
}

export function bfs(input, startNode, options = {}) {
  const graph = parseGraph(input, { ...options, startNode });
  const start = resolveStart(graph, startNode);
  if (!start) {
    return [makeGraphState('bfs', graph, { note: 'Empty graph', done: true })];
  }

  const states = [];
  const seen = new Set([start]);
  const queue = [start];
  const order = [];
  const treeEdges = [];
  const distances = Object.fromEntries(graph.nodes.map((n) => [n, Infinity]));
  const parent = Object.fromEntries(graph.nodes.map((n) => [n, null]));
  distances[start] = 0;

  const snap = (overrides) =>
    makeGraphState('bfs', graph, {
      visited: [...order],
      order: [...order],
      frontier: [...queue],
      distances: { ...distances },
      parent: { ...parent },
      treeEdges: [...treeEdges],
      ...overrides
    });

  states.push(snap({ note: `Initialize BFS queue with start node ${start}` }));

  while (queue.length > 0) {
    const u = queue.shift();
    order.push(u);

    states.push(
      snap({
        currentNode: u,
        note: `Dequeue ${u} (distance ${distances[u]})`
      })
    );

    for (const { to: v, edge } of graph.adj.get(u) ?? []) {
      if (!seen.has(v)) {
        seen.add(v);
        distances[v] = distances[u] + 1;
        parent[v] = u;
        treeEdges.push(edge);
        queue.push(v);

        states.push(
          snap({
            currentNode: u,
            activeEdge: edge,
            note: `Discover ${v} from ${u} -> enqueue ${v} (dist ${distances[v]})`
          })
        );
      }
    }
  }

  states.push(
    snap({
      currentNode: null,
      activeEdge: null,
      note: `BFS complete: ${order.join(' -> ')}`,
      done: true
    })
  );
  return states;
}

export function dfs(input, startNode, options = {}) {
  const graph = parseGraph(input, { ...options, startNode });
  const start = resolveStart(graph, startNode);
  if (!start) {
    return [makeGraphState('dfs', graph, { note: 'Empty graph', done: true })];
  }

  const states = [];
  const visited = new Set();
  const order = [];
  const treeEdges = [];
  const parent = Object.fromEntries(graph.nodes.map((n) => [n, null]));
  const stack = [{ node: start, from: null, edge: null }];

  const snap = (overrides) =>
    makeGraphState('dfs', graph, {
      visited: [...order],
      order: [...order],
      frontier: stack.map((item) => item.node),
      parent: { ...parent },
      treeEdges: [...treeEdges],
      ...overrides
    });

  states.push(snap({ note: `Initialize DFS stack with start node ${start}` }));

  while (stack.length > 0) {
    const { node: u, from, edge } = stack.pop();
    if (visited.has(u)) {
      states.push(
        snap({
          currentNode: u,
          activeEdge: edge,
          note: `Pop ${u}: already visited, skip`
        })
      );
      continue;
    }

    visited.add(u);
    order.push(u);
    if (from !== null && edge) {
      parent[u] = from;
      treeEdges.push(edge);
    }

    const neighbors = (graph.adj.get(u) ?? []).filter((n) => !visited.has(n.to));
    for (let i = neighbors.length - 1; i >= 0; i -= 1) {
      stack.push({ node: neighbors[i].to, from: u, edge: neighbors[i].edge });
    }

    states.push(
      snap({
        currentNode: u,
        activeEdge: edge,
        note:
          from !== null
            ? `Visit ${u} from ${from}; push unvisited neighbors`
            : `Visit start node ${u}; push neighbors`
      })
    );
  }

  states.push(
    snap({
      currentNode: null,
      activeEdge: null,
      note: `DFS complete: ${order.join(' -> ')}`,
      done: true
    })
  );
  return states;
}

export function dijkstra(input, startNode, options = {}) {
  const graph = parseGraph(input, { ...options, startNode });
  for (const e of graph.edges) {
    if (e.w < 0) {
      throw new Error(`Dijkstra requires non-negative edge weights (found ${e.w} on ${e.u}-${e.v})`);
    }
  }

  const start = resolveStart(graph, startNode);
  if (!start) {
    return [makeGraphState('dijkstra', graph, { note: 'Empty graph', done: true })];
  }

  const states = [];
  const settled = new Set();
  const order = [];
  const distances = Object.fromEntries(graph.nodes.map((n) => [n, Infinity]));
  const parent = Object.fromEntries(graph.nodes.map((n) => [n, null]));
  const parentEdge = {};
  const treeEdges = [];
  let totalWeight = 0;

  distances[start] = 0;

  const snap = (overrides) =>
    makeGraphState('dijkstra', graph, {
      visited: [...order],
      order: [...order],
      frontier: graph.nodes.filter((n) => !settled.has(n) && distances[n] < Infinity),
      distances: { ...distances },
      parent: { ...parent },
      treeEdges: [...treeEdges],
      totalWeight,
      ...overrides
    });

  states.push(snap({ note: `Initialize distances: dist[${start}] = 0, others = ∞` }));

  while (settled.size < graph.nodes.length) {
    let u = null;
    let bestDist = Infinity;

    for (const node of graph.nodes) {
      if (!settled.has(node) && distances[node] < bestDist) {
        bestDist = distances[node];
        u = node;
      }
    }

    if (u === null) break;

    settled.add(u);
    order.push(u);
    if (parent[u] !== null && parentEdge[u]) {
      treeEdges.push(parentEdge[u]);
      totalWeight += parentEdge[u].w;
    }

    states.push(
      snap({
        currentNode: u,
        activeEdge: parentEdge[u] ?? null,
        note: `Settle ${u} with shortest distance ${distances[u]}`
      })
    );

    for (const { to: v, w, edge } of graph.adj.get(u) ?? []) {
      if (settled.has(v)) continue;
      const alt = distances[u] + w;
      if (alt < distances[v]) {
        distances[v] = alt;
        parent[v] = u;
        parentEdge[v] = edge;
        states.push(
          snap({
            currentNode: u,
            activeEdge: edge,
            note: `Relax (${u}, ${v}) w=${w}: update dist[${v}] = ${alt}`
          })
        );
      } else {
        states.push(
          snap({
            currentNode: u,
            activeEdge: edge,
            note: `Check (${u}, ${v}) w=${w}: ${alt} >= dist[${v}] (${distances[v] === Infinity ? '∞' : distances[v]})`
          })
        );
      }
    }
  }

  states.push(
    snap({
      currentNode: null,
      activeEdge: null,
      note: `Dijkstra complete from ${start}`,
      done: true
    })
  );
  return states;
}

export function prim(input, startNode, options = {}) {
  const graph = parseGraph(input, { ...options, startNode, forceUndirected: true });
  const start = resolveStart(graph, startNode);
  if (!start) {
    return [makeGraphState('prim', graph, { note: 'Empty graph', done: true })];
  }

  const states = [];
  const inMST = new Set();
  const order = [];
  const key = Object.fromEntries(graph.nodes.map((n) => [n, Infinity]));
  const parent = Object.fromEntries(graph.nodes.map((n) => [n, null]));
  const parentEdge = {};
  const treeEdges = [];
  let totalWeight = 0;

  key[start] = 0;

  const snap = (overrides) =>
    makeGraphState('prim', graph, {
      visited: [...order],
      order: [...order],
      frontier: graph.nodes.filter((n) => !inMST.has(n) && key[n] < Infinity),
      distances: { ...key },
      parent: { ...parent },
      treeEdges: [...treeEdges],
      totalWeight,
      ...overrides
    });

  states.push(snap({ note: `Start Prim's MST from vertex ${start}` }));

  while (inMST.size < graph.nodes.length) {
    let u = null;
    let bestKey = Infinity;

    for (const node of graph.nodes) {
      if (!inMST.has(node) && key[node] < bestKey) {
        bestKey = key[node];
        u = node;
      }
    }

    if (u === null) break;

    inMST.add(u);
    order.push(u);
    if (parent[u] !== null && parentEdge[u]) {
      treeEdges.push(parentEdge[u]);
      totalWeight += parentEdge[u].w;
    }

    states.push(
      snap({
        currentNode: u,
        activeEdge: parentEdge[u] ?? null,
        note:
          parent[u] !== null
            ? `Add edge (${parent[u]}, ${u}) w=${parentEdge[u].w} to MST (total ${totalWeight})`
            : `Include start vertex ${u} in MST`
      })
    );

    for (const { to: v, w, edge } of graph.adj.get(u) ?? []) {
      if (!inMST.has(v) && w < key[v]) {
        key[v] = w;
        parent[v] = u;
        parentEdge[v] = edge;
        states.push(
          snap({
            currentNode: u,
            activeEdge: edge,
            note: `Update candidate edge for ${v}: (${u}, ${v}) w=${w}`
          })
        );
      }
    }
  }

  const completeNote =
    inMST.size === graph.nodes.length
      ? `Prim's MST complete: ${treeEdges.length} edges, total weight ${totalWeight}`
      : `Prim's complete for reachable component: ${treeEdges.length} edges, total weight ${totalWeight}`;

  states.push(
    snap({
      currentNode: null,
      activeEdge: null,
      note: completeNote,
      done: true
    })
  );
  return states;
}

export function kruskal(input, options = {}) {
  const graph = parseGraph(input, { ...options, forceUndirected: true });
  if (graph.nodes.length === 0) {
    return [makeGraphState('kruskal', graph, { note: 'Empty graph', done: true })];
  }

  const states = [];
  const parentUF = Object.fromEntries(graph.nodes.map((n) => [n, n]));
  const rank = Object.fromEntries(graph.nodes.map((n) => [n, 0]));

  function find(x) {
    let root = x;
    while (parentUF[root] !== root) root = parentUF[root];
    let curr = x;
    while (curr !== root) {
      const next = parentUF[curr];
      parentUF[curr] = root;
      curr = next;
    }
    return root;
  }

  function union(a, b) {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return false;
    if (rank[ra] < rank[rb]) parentUF[ra] = rb;
    else if (rank[ra] > rank[rb]) parentUF[rb] = ra;
    else {
      parentUF[rb] = ra;
      rank[ra] += 1;
    }
    return true;
  }

  const sortedEdges = [...graph.edges].sort(
    (a, b) => a.w - b.w || compareIds(a.u, b.u) || compareIds(a.v, b.v)
  );

  const treeEdges = [];
  const rejectedEdges = [];
  const touched = new Set();
  const order = [];
  let totalWeight = 0;

  const snap = (overrides) =>
    makeGraphState('kruskal', graph, {
      visited: [...order],
      order: [...order],
      treeEdges: [...treeEdges],
      rejectedEdges: [...rejectedEdges],
      totalWeight,
      ...overrides
    });

  states.push(
    snap({
      note: `Sort ${sortedEdges.length} edges by weight ascending`
    })
  );

  for (const edge of sortedEdges) {
    if (edge.u !== edge.v && union(edge.u, edge.v)) {
      treeEdges.push(edge);
      totalWeight += edge.w;
      if (!touched.has(edge.u)) {
        touched.add(edge.u);
        order.push(edge.u);
      }
      if (!touched.has(edge.v)) {
        touched.add(edge.v);
        order.push(edge.v);
      }
      states.push(
        snap({
          activeEdge: edge,
          note: `Accept (${edge.u}, ${edge.v}) w=${edge.w} (total ${totalWeight})`
        })
      );
      if (treeEdges.length === graph.nodes.length - 1) break;
    } else {
      rejectedEdges.push(edge);
      states.push(
        snap({
          activeEdge: edge,
          note: `Reject (${edge.u}, ${edge.v}) w=${edge.w} — forms a cycle`
        })
      );
    }
  }

  states.push(
    snap({
      activeEdge: null,
      note: `Kruskal's MST complete: ${treeEdges.length} edges, total weight ${totalWeight}`,
      done: true
    })
  );
  return states;
}
