(() => {
  const DATA_URL = "resources/master_merged.json";
  const MAX_CERTS_IN_DETAIL = 28;
  const MAX_NEIGHBORS_IN_DETAIL = 28;

  const colors = {
    person: "#1d70a2",
    place: "#9a4d2f",
    link: "rgba(77, 72, 65, 0.24)",
    selected: "#202124",
    text: "#202124",
    muted: "#666861",
  };

  const communityPalette = [
    "#6b5b95",
    "#2f8f83",
    "#c06c3e",
    "#7b6d2f",
    "#b84a62",
    "#3f6fb5",
    "#8b5a9f",
    "#4f8f3a",
    "#b35b2f",
    "#527a7a",
    "#a6427a",
    "#6c7f2f",
  ];

  const state = {
    raw: [],
    certificates: [],
    entityIndex: new Map(),
    filteredBySearch: [],
    filteredCertificates: [],
    graph: {nodes: [], links: []},
    positions: new Map(),
    filters: {
      search: "",
      layoutMode: "clustered",
      nodeType: "both",
      linkType: "mixed",
      nodeLimit: 140,
      clusterDensity: 1,
      communityDistance: 1,
      yearRange: null,
    },
    simulation: {
      frame: null,
      ticks: 0,
      alpha: 1,
      maxTicks: 260,
      decay: 0.982,
      running: false,
    },
    timelineBins: [],
    timelineLayout: {
      left: 0,
      right: 0,
      width: 1,
    },
    timelineDrag: null,
    view: {
      x: 0,
      y: 0,
      scale: 1,
      isPanning: false,
      lastX: 0,
      lastY: 0,
    },
    renderDirty: {
      graph: true,
      positions: true,
      hover: true,
    },
    renderFrame: null,
    hoverNode: null,
    dragNode: null,
    dragMoved: false,
  };

  const els = {
    summary: document.getElementById("summaryStrip"),
    search: document.getElementById("searchInput"),
    layoutMode: document.getElementById("layoutModeSelect"),
    nodeType: document.getElementById("nodeTypeSelect"),
    linkType: document.getElementById("linkTypeSelect"),
    nodeLimit: document.getElementById("nodeLimitSelect"),
    clusterDensity: document.getElementById("clusterDensitySelect"),
    communityDistance: document.getElementById("communityDistanceSelect"),
    reset: document.getElementById("resetButton"),
    canvas: document.getElementById("graphCanvas"),
    detail: document.getElementById("detailPane"),
    rendererBadge: document.getElementById("rendererBadge"),
    status: document.getElementById("statusText"),
    hover: document.getElementById("hoverText"),
    timeline: document.getElementById("timelineSvg"),
    timelineCaption: document.getElementById("timelineCaption"),
    clearTimeline: document.getElementById("clearTimelineButton"),
  };

  let renderer;
  try {
    renderer = createGraphRenderer(els.canvas, handleWebglContextLost);
  } catch (error) {
    console.warn("WebGL graph renderer unavailable; falling back to 2D canvas.", error);
    renderer = createCanvasRenderer(els.canvas);
  }

  init();

  async function init() {
    bindEvents();
    renderRendererBadge();
    setStatus("Loading dataset...");

    try {
      const response = await fetch(DATA_URL);
      if (!response.ok) {
        throw new Error(`Dataset request failed: ${response.status}`);
      }

      state.raw = await response.json();
      prepareData();
      applyFilters();
      renderDetailFromHash();
    } catch (error) {
      setStatus("Could not load dataset.");
      els.detail.innerHTML = `<div class="empty-detail"><h2>Dataset error</h2><p>${escapeHtml(error.message)}</p></div>`;
    }
  }

  function bindEvents() {
    els.search.addEventListener("input", debounce(() => {
      state.filters.search = normalizeSearch(els.search.value);
      applyFilters();
    }, 180));

    els.layoutMode.addEventListener("change", () => {
      state.filters.layoutMode = els.layoutMode.value;
      applyLayoutModeUi();
      applyFilters();
    });

    els.nodeType.addEventListener("change", () => {
      state.filters.nodeType = els.nodeType.value;
      applyFilters();
    });

    els.linkType.addEventListener("change", () => {
      state.filters.linkType = els.linkType.value;
      applyFilters();
    });

    els.nodeLimit.addEventListener("change", () => {
      state.filters.nodeLimit = Number(els.nodeLimit.value);
      applyFilters();
    });

    els.clusterDensity.addEventListener("change", () => {
      state.filters.clusterDensity = Number(els.clusterDensity.value);
      applyFilters();
    });

    els.communityDistance.addEventListener("change", () => {
      state.filters.communityDistance = Number(els.communityDistance.value);
      applyFilters();
    });

    els.reset.addEventListener("click", () => {
      els.search.value = "";
      els.layoutMode.value = "clustered";
      els.nodeType.value = "both";
      els.linkType.value = "mixed";
      els.nodeLimit.value = "140";
      els.clusterDensity.value = "1";
      els.communityDistance.value = "1";
      state.filters = {
        search: "",
        layoutMode: "clustered",
        nodeType: "both",
        linkType: "mixed",
        nodeLimit: 140,
        clusterDensity: 1,
        communityDistance: 1,
        yearRange: null,
      };
      applyLayoutModeUi();
      resetViewport();
      history.replaceState(null, "", location.pathname);
      applyFilters();
      renderEmptyDetail();
    });

    els.clearTimeline.addEventListener("click", () => {
      state.filters.yearRange = null;
      applyFilters();
    });

    window.addEventListener("hashchange", renderDetailFromHash);
    window.addEventListener("resize", debounce(() => {
      sizeCanvas();
      if (state.filters.layoutMode === "bipartite") {
        initializeBipartitePositions(state.graph.nodes, state.graph.links);
        markPositionsDirty();
      }
      renderGraph();
      renderTimeline();
    }, 120));

    bindCanvasEvents(els.canvas);

    els.timeline.addEventListener("pointerdown", onTimelinePointerDown);
    els.timeline.addEventListener("pointermove", onTimelinePointerMove);
    els.timeline.addEventListener("pointerup", onTimelinePointerUp);
    els.timeline.addEventListener("pointerleave", onTimelinePointerUp);
  }

  function applyLayoutModeUi() {
    const bipartite = state.filters.layoutMode === "bipartite";
    els.nodeType.disabled = bipartite;
    els.linkType.disabled = bipartite;

    if (bipartite) {
      els.nodeType.value = "both";
      els.linkType.value = "person-place";
      return;
    }

    els.nodeType.value = state.filters.nodeType;
    els.linkType.value = state.filters.linkType;
  }

  function bindCanvasEvents(canvas) {
    canvas.addEventListener("pointerdown", onCanvasPointerDown);
    canvas.addEventListener("pointermove", onCanvasPointerMove);
    canvas.addEventListener("pointerup", onCanvasPointerUp);
    canvas.addEventListener("wheel", onCanvasWheel, {passive: false});
    canvas.addEventListener("pointerleave", () => {
      state.view.isPanning = false;
      state.hoverNode = null;
      els.hover.textContent = "";
      markHoverDirty();
      requestGraphRender();
    });
  }

  function prepareData() {
    state.certificates = state.raw.map((record, index) => {
      const properties = Array.isArray(record.properties) ? record.properties : [];
      const metadata = record.metadata || {};
      const object = metadata.object || {};
      const context = metadata.context || {};
      const edit = metadata.edit || {};
      const people = [];
      const places = [];
      const dates = [];
      const entityIds = new Set();
      const years = new Set();

      for (const property of properties) {
        if (property.type === "person" && typeof property.text === "string" && property.text.trim()) {
          const entity = makeEntity("person", property.text);
          people.push({...entity, roles: arrayValues(property.attributes && property.attributes.role)});
          entityIds.add(entity.id);
        }

        if (property.type === "place" && typeof property.text === "string" && property.text.trim()) {
          const entity = makeEntity("place", property.text);
          places.push({
            ...entity,
            location: arrayValues(property.attributes && property.attributes.location),
          });
          entityIds.add(entity.id);
        }

        if (property.type === "date") {
          dates.push(property);
          const year = parseYear(property.attributes && property.attributes.year);
          if (year) {
            years.add(year);
          }
        }
      }

      const certificate = {
        id: `c${index}`,
        index,
        record,
        properties,
        text: record.text || "",
        people,
        places,
        dates,
        entityIds,
        years,
        primaryYear: years.size ? Math.min(...years) : null,
        library: firstValue(object.library) || "Unknown library",
        classmark: firstValue(object.classmark) || "",
        folio: firstValue(object.folio_number) || "",
        manuscriptLink: firstValue(object.manuscript_link) || firstValue(object.link_to_manuscript) || "",
        auditionNumber: firstValue(object.audition_certificate_number) || "",
        title: firstValue(context.work_title) || "Untitled work",
        author: firstValue(context.author_name) || "",
        status: firstValue(edit.status) || "",
      };

      certificate.searchText = normalizeSearch([
        certificate.text,
        certificate.library,
        certificate.classmark,
        certificate.folio,
        certificate.title,
        certificate.author,
        certificate.status,
        people.map((item) => item.label).join(" "),
        places.map((item) => item.label).join(" "),
      ].join(" "));

      for (const person of people) {
        addEntityOccurrence(person, certificate, person.roles);
      }

      for (const place of places) {
        addEntityOccurrence(place, certificate, []);
      }

      return certificate;
    });

    state.filteredBySearch = state.certificates;
    state.filteredCertificates = state.certificates;
    sizeCanvas();
  }

  function addEntityOccurrence(entity, certificate, roles) {
    if (!state.entityIndex.has(entity.id)) {
      state.entityIndex.set(entity.id, {
        id: entity.id,
        type: entity.type,
        label: entity.label,
        certIds: new Set(),
        roles: new Map(),
        years: new Set(),
      });
    }

    const indexed = state.entityIndex.get(entity.id);
    indexed.certIds.add(certificate.id);
    for (const role of roles || []) {
      indexed.roles.set(role, (indexed.roles.get(role) || 0) + 1);
    }
    for (const year of certificate.years) {
      indexed.years.add(year);
    }
  }

  function applyFilters() {
    setStatus("Filtering certificates...");

    const term = state.filters.search;
    state.filteredBySearch = term
      ? state.certificates.filter((certificate) => certificate.searchText.includes(term))
      : state.certificates;

    state.filteredCertificates = state.filteredBySearch.filter((certificate) => {
      if (!state.filters.yearRange) {
        return true;
      }
      const [start, end] = state.filters.yearRange;
      for (const year of certificate.years) {
        if (year >= start && year <= end) {
          return true;
        }
      }
      return false;
    });

    buildGraph();
    renderSummary();
    renderTimeline();
    startSimulation();
    renderDetailFromHash();
  }

  function buildGraph() {
    const nodeStats = new Map();
    const bipartite = state.filters.layoutMode === "bipartite";
    const includePeople = bipartite || state.filters.nodeType === "both" || state.filters.nodeType === "person";
    const includePlaces = bipartite || state.filters.nodeType === "both" || state.filters.nodeType === "place";

    for (const certificate of state.filteredCertificates) {
      const seen = new Set();
      const entities = [
        ...(includePeople ? certificate.people : []),
        ...(includePlaces ? certificate.places : []),
      ];

      for (const entity of entities) {
        if (seen.has(entity.id)) {
          continue;
        }
        seen.add(entity.id);

        if (!nodeStats.has(entity.id)) {
          const previous = state.positions.get(entity.id);
          nodeStats.set(entity.id, {
            id: entity.id,
            type: entity.type,
            label: entity.label,
            count: 0,
            certIds: new Set(),
            x: previous ? previous.x : 0,
            y: previous ? previous.y : 0,
            vx: 0,
            vy: 0,
            radius: 6,
            mass: 1,
            weightedDegree: 0,
            community: 0,
            communityColor: communityPalette[0],
          });
        }

        const stat = nodeStats.get(entity.id);
        stat.count += 1;
        stat.certIds.add(certificate.id);
      }
    }

    const sortedNodes = Array.from(nodeStats.values())
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    const nodes = bipartite
      ? selectBipartiteNodes(sortedNodes)
      : (state.filters.nodeLimit === 0 ? sortedNodes : sortedNodes.slice(0, state.filters.nodeLimit));

    const selectedIds = new Set(nodes.map((node) => node.id));
    const linkStats = new Map();

    for (const certificate of state.filteredCertificates) {
      const people = uniqueEntities(certificate.people)
        .filter((entity) => selectedIds.has(entity.id))
        .slice(0, 60);
      const places = uniqueEntities(certificate.places)
        .filter((entity) => selectedIds.has(entity.id))
        .slice(0, 35);

      if (bipartite || state.filters.linkType === "mixed" || state.filters.linkType === "person-place") {
        for (const person of people) {
          for (const place of places) {
            addLink(linkStats, person.id, place.id, "person-place", certificate.id);
          }
        }
      }

      if (!bipartite && (state.filters.linkType === "mixed" || state.filters.linkType === "person-person")) {
        for (let i = 0; i < people.length; i += 1) {
          for (let j = i + 1; j < people.length; j += 1) {
            addLink(linkStats, people[i].id, people[j].id, "person-person", certificate.id);
          }
        }
      }
    }

    const nodeMap = new Map(nodes.map((node) => [node.id, node]));
    const linkLimit = state.filters.nodeLimit === 0
      ? 8000
      : Math.max(900, Math.min(8000, state.filters.nodeLimit * 4));
    const links = Array.from(linkStats.values())
      .filter((link) => nodeMap.has(link.sourceId) && nodeMap.has(link.targetId))
      .sort((a, b) => b.weight - a.weight)
      .slice(0, linkLimit)
      .map((link) => ({
        ...link,
        source: nodeMap.get(link.sourceId),
        target: nodeMap.get(link.targetId),
      }));

    const communities = bipartite ? [] : detectCommunities(nodes, links);
    if (bipartite) {
      initializeBipartitePositions(nodes, links);
    } else {
      initializeNodePositions(nodes, communities);
    }
    state.graph = {nodes, links, communities, layoutMode: state.filters.layoutMode};
    markGraphDirty();
    const limitText = state.filters.nodeLimit === 0 ? "no node limit" : `${state.filters.nodeLimit} node cap`;
    if (bipartite) {
      const placeCount = nodes.filter((node) => node.type === "place").length;
      const personCount = nodes.length - placeCount;
      setStatus(`${nodes.length.toLocaleString()} nodes, ${links.length.toLocaleString()} person-place links, ${placeCount.toLocaleString()} places top, ${personCount.toLocaleString()} people bottom · bipartite · ${limitText}`);
    } else {
      const densityLabel = els.clusterDensity.selectedOptions[0].textContent.toLowerCase();
      const distanceLabel = els.communityDistance.selectedOptions[0].textContent.toLowerCase();
      setStatus(`${nodes.length.toLocaleString()} nodes, ${links.length.toLocaleString()} links, ${communities.length.toLocaleString()} communities · ${densityLabel} clusters · ${distanceLabel} distance · ${limitText}`);
    }
  }

  function addLink(linkStats, sourceId, targetId, type, certificateId) {
    if (sourceId === targetId) {
      return;
    }

    const ordered = sourceId < targetId ? [sourceId, targetId] : [targetId, sourceId];
    const key = `${ordered[0]}|${ordered[1]}|${type}`;

    if (!linkStats.has(key)) {
      linkStats.set(key, {
        key,
        sourceId: ordered[0],
        targetId: ordered[1],
        type,
        weight: 0,
        certIds: new Set(),
      });
    }

    const link = linkStats.get(key);
    link.weight += 1;
    link.certIds.add(certificateId);
  }

  function selectBipartiteNodes(sortedNodes) {
    if (state.filters.nodeLimit === 0) {
      return sortedNodes;
    }

    const limit = state.filters.nodeLimit;
    const places = sortedNodes.filter((node) => node.type === "place");
    const people = sortedNodes.filter((node) => node.type === "person");
    const placeTarget = Math.max(1, Math.min(places.length, Math.round(limit * 0.3)));
    const personTarget = Math.max(1, Math.min(people.length, limit - placeTarget));
    const selected = [...places.slice(0, placeTarget), ...people.slice(0, personTarget)];

    if (selected.length < limit) {
      const selectedIds = new Set(selected.map((node) => node.id));
      for (const node of sortedNodes) {
        if (selected.length >= limit) {
          break;
        }
        if (!selectedIds.has(node.id)) {
          selected.push(node);
          selectedIds.add(node.id);
        }
      }
    }

    return selected;
  }

  function detectCommunities(nodes, links) {
    const adjacency = new Map(nodes.map((node) => [node.id, new Map()]));
    const nodeMap = new Map(nodes.map((node) => [node.id, node]));

    for (const node of nodes) {
      node.weightedDegree = 0;
      node.mass = 1;
    }

    for (const link of links) {
      const weight = Math.max(1, Math.sqrt(link.weight));
      adjacency.get(link.source.id).set(link.target.id, (adjacency.get(link.source.id).get(link.target.id) || 0) + weight);
      adjacency.get(link.target.id).set(link.source.id, (adjacency.get(link.target.id).get(link.source.id) || 0) + weight);
      link.source.weightedDegree += weight;
      link.target.weightedDegree += weight;
    }

    for (const node of nodes) {
      node.mass = 1 + Math.min(12, Math.sqrt(node.weightedDegree));
    }

    const labels = new Map(nodes.map((node) => [node.id, node.id]));
    const orderedNodes = nodes.slice().sort((a, b) => b.weightedDegree - a.weightedDegree || a.label.localeCompare(b.label));

    for (let iteration = 0; iteration < 10; iteration += 1) {
      let changed = 0;
      for (const node of orderedNodes) {
        const scores = new Map();
        const current = labels.get(node.id);
        scores.set(current, node.weightedDegree * 0.08);

        for (const [neighborId, weight] of adjacency.get(node.id)) {
          const label = labels.get(neighborId);
          scores.set(label, (scores.get(label) || 0) + weight);
        }

        let bestLabel = current;
        let bestScore = scores.get(current) || 0;
        for (const [label, score] of scores) {
          if (score > bestScore || (score === bestScore && label < bestLabel)) {
            bestLabel = label;
            bestScore = score;
          }
        }

        if (bestLabel !== current) {
          labels.set(node.id, bestLabel);
          changed += 1;
        }
      }
      if (!changed) {
        break;
      }
    }

    const rawGroups = new Map();
    for (const node of nodes) {
      const label = labels.get(node.id);
      if (!rawGroups.has(label)) {
        rawGroups.set(label, []);
      }
      rawGroups.get(label).push(node);
    }

    for (const node of nodes) {
      const currentLabel = labels.get(node.id);
      const currentGroup = rawGroups.get(currentLabel) || [];
      if (currentGroup.length >= 3) {
        continue;
      }

      const scores = new Map();
      for (const [neighborId, weight] of adjacency.get(node.id)) {
        const label = labels.get(neighborId);
        const group = rawGroups.get(label) || [];
        if (group.length >= 3) {
          scores.set(label, (scores.get(label) || 0) + weight);
        }
      }

      let bestLabel = null;
      let bestScore = 0;
      for (const [label, score] of scores) {
        if (score > bestScore) {
          bestLabel = label;
          bestScore = score;
        }
      }

      labels.set(node.id, bestLabel || "__peripheral__");
    }

    const groups = new Map();
    for (const node of nodes) {
      const label = labels.get(node.id);
      if (!groups.has(label)) {
        groups.set(label, []);
      }
      groups.get(label).push(node);
    }

    const width = els.canvas.clientWidth || 800;
    const height = els.canvas.clientHeight || 500;
    const centerX = width / 2;
    const centerY = height / 2;
    const radius = Math.min(width, height) * 0.46 * state.filters.communityDistance;
    const communities = Array.from(groups.values())
      .sort((a, b) => b.length - a.length || a[0].label.localeCompare(b[0].label))
      .map((members, index, all) => {
        const angle = index * 2.3999632297;
        const distance = radius * Math.sqrt((index + 1) / Math.max(all.length, 1));
        const community = {
          id: index,
          size: members.length,
          color: communityPalette[index % communityPalette.length],
          x: centerX + Math.cos(angle) * distance,
          y: centerY + Math.sin(angle) * distance,
        };
        for (const node of members) {
          node.community = community.id;
          node.communityColor = community.color;
        }
        return community;
      });

    return communities;
  }

  function initializeNodePositions(nodes, communities = []) {
    const width = els.canvas.clientWidth || 800;
    const height = els.canvas.clientHeight || 500;
    const centerX = width / 2;
    const centerY = height / 2;
    const spread = Math.min(width, height) * 0.36;
    const communityMap = new Map(communities.map((community) => [community.id, community]));

    nodes.forEach((node, index) => {
      const previous = state.positions.get(node.id);
      node.radius = Math.max(5, Math.min(18, 4 + Math.sqrt(node.count) * 1.35));

      if (previous) {
        node.x = clamp(previous.x, 24, width - 24);
        node.y = clamp(previous.y, 24, height - 24);
      } else {
        const community = communityMap.get(node.community);
        const angle = index * 2.3999632297;
        const distance = spread * 0.18 * Math.sqrt((index + 1) / Math.max(nodes.length, 1));
        node.x = (community ? community.x : centerX) + Math.cos(angle) * distance;
        node.y = (community ? community.y : centerY) + Math.sin(angle) * distance;
      }
    });
  }

  function initializeBipartitePositions(nodes, links) {
    const width = els.canvas.clientWidth || 800;
    const height = els.canvas.clientHeight || 500;
    const marginX = Math.max(36, Math.min(88, width * 0.07));
    const places = nodes
      .filter((node) => node.type === "place")
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    const people = nodes
      .filter((node) => node.type === "person")
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

    const placeBandHeight = Math.max(70, Math.min(height * 0.2, 150));
    const personBandHeight = Math.max(180, height * 0.43);
    assignBipartiteBand(places, marginX, width - marginX, height * 0.16, placeBandHeight);
    assignBipartiteBand(people, marginX, width - marginX, height * 0.68, personBandHeight);

    for (const node of nodes) {
      node.vx = 0;
      node.vy = 0;
      node.mass = 1;
      node.weightedDegree = 0;
      node.community = node.type === "place" ? 1 : 0;
      node.communityColor = node.type === "place" ? colors.place : colors.person;
    }

    for (const link of links) {
      const weight = Math.max(1, Math.sqrt(link.weight));
      link.source.weightedDegree += weight;
      link.target.weightedDegree += weight;
    }
  }

  function assignBipartiteBand(group, left, right, centerY, bandHeight) {
    if (!group.length) {
      return;
    }

    const canvasHeight = els.canvas.clientHeight || 500;
    const width = Math.max(1, right - left);
    const columns = Math.max(1, Math.ceil(Math.sqrt(group.length * width / Math.max(1, bandHeight))));
    const rows = Math.max(1, Math.ceil(group.length / columns));
    const xStep = columns > 1 ? width / (columns - 1) : 0;
    const yStep = rows > 1 ? bandHeight / (rows - 1) : 0;
    const top = centerY - bandHeight / 2;

    group.forEach((node, index) => {
      const col = index % columns;
      const row = Math.floor(index / columns);
      const rowOffset = rows > 1 && row % 2 ? xStep * 0.34 : 0;
      node.radius = Math.max(5, Math.min(18, 4 + Math.sqrt(node.count) * 1.35));
      node.x = clamp(left + col * xStep + rowOffset, node.radius + 8, right - node.radius - 8);
      node.y = clamp(top + row * yStep, node.radius + 8, canvasHeight - node.radius - 8);
      state.positions.set(node.id, {x: node.x, y: node.y});
    });
  }

  function startSimulation() {
    if (state.simulation.frame) {
      cancelAnimationFrame(state.simulation.frame);
    }
    if (state.filters.layoutMode === "bipartite") {
      state.simulation.running = false;
      state.simulation.frame = null;
      markPositionsDirty();
      renderGraph();
      return;
    }
    state.simulation.ticks = 0;
    state.simulation.alpha = 1;
    state.simulation.maxTicks = getSimulationTickBudget(state.graph.nodes.length);
    state.simulation.decay = getSimulationDecay(state.graph.nodes.length);
    state.simulation.running = true;
    tickSimulation();
  }

  function getSimulationTickBudget(nodeCount) {
    if (nodeCount >= 2500) {
      return 72;
    }
    if (nodeCount >= 1000) {
      return 96;
    }
    if (nodeCount >= 500) {
      return 165;
    }
    return 250;
  }

  function getSimulationDecay(nodeCount) {
    if (nodeCount >= 2500) {
      return 0.948;
    }
    if (nodeCount >= 1000) {
      return 0.958;
    }
    if (nodeCount >= 500) {
      return 0.968;
    }
    return 0.982;
  }

  function tickSimulation() {
    const nodes = state.graph.nodes;
    const links = state.graph.links;
    const communities = state.graph.communities || [];
    const width = els.canvas.clientWidth || 800;
    const height = els.canvas.clientHeight || 500;
    const alpha = state.simulation.alpha;
    const density = state.filters.clusterDensity;
    const separation = state.filters.communityDistance;

    applyForceAtlasRepulsion(nodes, alpha, density, separation);

    for (const link of links) {
      const source = link.source;
      const target = link.target;
      const dx = target.x - source.x;
      const dy = target.y - source.y;
      const distance = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const attraction = 0.0019 * Math.log1p(link.weight) * alpha;
      const clusterBoost = source.community === target.community
        ? 1.35 * density
        : 0.24 / separation;
      const force = distance * attraction * clusterBoost;
      const fx = (dx / distance) * force;
      const fy = (dy / distance) * force;
      source.vx += fx;
      source.vy += fy;
      target.vx -= fx;
      target.vy -= fy;
    }

    const communityMap = new Map(communities.map((community) => [community.id, community]));
    for (const node of nodes) {
      const centerPull = 0.0018 * node.mass * alpha;
      node.vx += (width / 2 - node.x) * centerPull;
      node.vy += (height / 2 - node.y) * centerPull;

      const community = communityMap.get(node.community);
      if (community) {
        const clusterPull = 0.011 * density * alpha / Math.sqrt(Math.max(1, community.size));
        node.vx += (community.x - node.x) * clusterPull;
        node.vy += (community.y - node.y) * clusterPull;
      }

      if (state.dragNode !== node) {
        node.x += node.vx * 0.95;
        node.y += node.vy * 0.95;
      }

      node.vx *= 0.58;
      node.vy *= 0.58;
      node.x = clamp(node.x, node.radius + 8, width - node.radius - 8);
      node.y = clamp(node.y, node.radius + 8, height - node.radius - 8);
      state.positions.set(node.id, {x: node.x, y: node.y});
    }

    markPositionsDirty();
    renderGraph();
    state.simulation.ticks += 1;
    state.simulation.alpha *= state.simulation.decay;

    if (state.simulation.ticks < state.simulation.maxTicks && state.simulation.alpha > 0.02) {
      state.simulation.frame = requestAnimationFrame(tickSimulation);
    } else {
      state.simulation.running = false;
      state.simulation.frame = null;
      renderGraph();
    }
  }

  function applyForceAtlasRepulsion(nodes, alpha, density, separation) {
    if (nodes.length <= 450) {
      applyExactForceAtlasRepulsion(nodes, alpha, density, separation);
      return;
    }

    const cellSize = 150;
    const maxDistanceSq = cellSize * cellSize * 5;
    const cells = new Map();

    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      const cellX = Math.floor(node.x / cellSize);
      const cellY = Math.floor(node.y / cellSize);
      const key = `${cellX},${cellY}`;
      if (!cells.has(key)) {
        cells.set(key, []);
      }
      cells.get(key).push(i);
    }

    for (let i = 0; i < nodes.length; i += 1) {
      const a = nodes[i];
      const cellX = Math.floor(a.x / cellSize);
      const cellY = Math.floor(a.y / cellSize);

      for (let ox = -1; ox <= 1; ox += 1) {
        for (let oy = -1; oy <= 1; oy += 1) {
          const bucket = cells.get(`${cellX + ox},${cellY + oy}`);
          if (!bucket) {
            continue;
          }

          for (const j of bucket) {
            if (j <= i) {
              continue;
            }
            applyForceAtlasRepulsionPair(a, nodes[j], alpha, maxDistanceSq, density, separation);
          }
        }
      }
    }
  }

  function applyExactForceAtlasRepulsion(nodes, alpha, density, separation) {
    for (let i = 0; i < nodes.length; i += 1) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j += 1) {
        applyForceAtlasRepulsionPair(a, nodes[j], alpha, Infinity, density, separation);
      }
    }
  }

  function applyForceAtlasRepulsionPair(a, b, alpha, maxDistanceSq, density, separation) {
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    let distanceSq = dx * dx + dy * dy;
    if (distanceSq > maxDistanceSq) {
      return;
    }
    if (distanceSq < 0.01) {
      dx = 0.1;
      dy = 0.1;
      distanceSq = 0.02;
    }
    const distance = Math.sqrt(distanceSq);
    const sameCommunity = a.community === b.community;
    const coefficient = sameCommunity
      ? 18 / density
      : 128 * separation;
    const force = ((coefficient * a.mass * b.mass) / distanceSq) * alpha;
    const fx = (dx / distance) * force;
    const fy = (dy / distance) * force;
    a.vx -= fx;
    a.vy -= fy;
    b.vx += fx;
    b.vy += fy;
  }

  function renderGraph() {
    sizeCanvas();
    const dirty = {
      graph: state.renderDirty.graph,
      positions: state.renderDirty.positions,
      hover: state.renderDirty.hover,
    };
    state.renderDirty.graph = false;
    state.renderDirty.positions = false;
    state.renderDirty.hover = false;
    renderer.render(state.graph, state.view, state.hoverNode, dirty);
  }

  function requestGraphRender() {
    if (state.renderFrame !== null) {
      return;
    }

    state.renderFrame = requestAnimationFrame(() => {
      state.renderFrame = null;
      renderGraph();
    });
  }

  function markGraphDirty() {
    state.renderDirty.graph = true;
    state.renderDirty.positions = true;
    state.renderDirty.hover = true;
  }

  function markPositionsDirty() {
    state.renderDirty.positions = true;
  }

  function markHoverDirty() {
    state.renderDirty.hover = true;
  }

  function renderSummary() {
    const yearLabel = state.filters.yearRange
      ? `${state.filters.yearRange[0]}-${state.filters.yearRange[1]} AH`
      : "All dated years";

    els.summary.innerHTML = [
      `${state.certificates.length.toLocaleString()} certificates`,
      `${state.entityIndex.size.toLocaleString()} entities`,
      `${(state.graph.communities || []).length.toLocaleString()} communities`,
      `${state.filteredCertificates.length.toLocaleString()} visible certificates`,
      yearLabel,
    ].map((item) => `<span>${escapeHtml(item)}</span>`).join("");
  }

  function renderTimeline() {
    const svg = els.timeline;
    svg.innerHTML = "";
    const width = svg.clientWidth || 900;
    const height = svg.clientHeight || 132;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);

    const counts = new Map();
    for (const certificate of state.filteredBySearch) {
      for (const year of certificate.years) {
        counts.set(year, (counts.get(year) || 0) + 1);
      }
    }

    const years = Array.from(counts.keys()).sort((a, b) => a - b);
    if (!years.length) {
      els.timelineCaption.textContent = "No dated annotations match the current search.";
      return;
    }

    const minYear = years[0];
    const maxYear = years[years.length - 1];
    const maxBins = Math.max(20, Math.floor(width / 11));
    const binSize = Math.max(1, Math.ceil((maxYear - minYear + 1) / maxBins));
    const bins = [];

    for (let start = minYear; start <= maxYear; start += binSize) {
      const end = Math.min(maxYear, start + binSize - 1);
      let count = 0;
      for (let year = start; year <= end; year += 1) {
        count += counts.get(year) || 0;
      }
      bins.push({start, end, count});
    }

    state.timelineBins = bins;
    const maxCount = Math.max(...bins.map((bin) => bin.count), 1);
    const padding = {left: 34, right: 12, top: 12, bottom: 24};
    const plotWidth = width - padding.left - padding.right;
    const plotHeight = height - padding.top - padding.bottom;
    state.timelineLayout = {
      left: padding.left,
      right: width - padding.right,
      width: plotWidth,
    };
    const barGap = 2;
    const barWidth = Math.max(2, plotWidth / bins.length - barGap);
    const selected = state.filters.yearRange;

    const axis = svgEl("line", {
      x1: padding.left,
      x2: width - padding.right,
      y1: height - padding.bottom,
      y2: height - padding.bottom,
      stroke: "#bdb7aa",
      "stroke-width": 1,
    });
    svg.appendChild(axis);

    bins.forEach((bin, index) => {
      const x = padding.left + index * (plotWidth / bins.length);
      const barHeight = Math.max(1, (bin.count / maxCount) * plotHeight);
      const y = height - padding.bottom - barHeight;
      const inRange = selected && bin.end >= selected[0] && bin.start <= selected[1];
      const rect = svgEl("rect", {
        x,
        y,
        width: barWidth,
        height: barHeight,
        rx: 2,
        fill: inRange ? "#6b5b95" : "#9a9386",
        opacity: inRange ? 1 : 0.78,
        "data-index": index,
        style: "cursor: pointer",
      });
      rect.appendChild(svgEl("title", {}, `${bin.start}-${bin.end}: ${bin.count} certificate dates`));
      svg.appendChild(rect);
    });

    for (const year of [minYear, Math.round((minYear + maxYear) / 2), maxYear]) {
      const x = padding.left + ((year - minYear) / Math.max(1, maxYear - minYear)) * plotWidth;
      const text = svgEl("text", {
        x,
        y: height - 6,
        fill: "#666861",
        "font-size": 11,
        "text-anchor": year === minYear ? "start" : year === maxYear ? "end" : "middle",
      }, String(year));
      svg.appendChild(text);
    }

    const rangeText = selected ? `Showing ${selected[0]}-${selected[1]} AH.` : "Drag or click bars to filter the graph.";
    els.timelineCaption.textContent = `${rangeText} ${years.length.toLocaleString()} dated years are available.`;
  }

  function renderDetailFromHash() {
    const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
    const nodeId = hash.get("node");
    const certId = hash.get("certificate");

    if (nodeId) {
      renderNodeDetail(nodeId);
      return;
    }

    if (certId) {
      renderCertificateDetail(certId);
      return;
    }

    renderEmptyDetail();
  }

  function renderEmptyDetail() {
    els.detail.innerHTML = `
      <div class="empty-detail">
        <h2>Select a datapoint</h2>
        <p>Choose a graph node, then open a linked certificate from its detail view.</p>
      </div>
    `;
  }

  function renderNodeDetail(nodeId) {
    const entity = state.entityIndex.get(nodeId);
    if (!entity) {
      renderEmptyDetail();
      return;
    }

    const certificateIds = Array.from(entity.certIds);
    const certificates = certificateIds
      .map((id) => state.certificates[Number(id.slice(1))])
      .filter(Boolean)
      .sort((a, b) => (a.primaryYear || 99999) - (b.primaryYear || 99999));

    const neighbors = getNeighbors(entity, certificates);
    const years = Array.from(entity.years).sort((a, b) => a - b);
    const roleRows = Array.from(entity.roles.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([role, count]) => `${escapeHtml(role)} (${count})`)
      .join(", ") || "No role annotations";

    els.detail.innerHTML = `
      <div class="detail-title">
        <h2>${escapeHtml(entity.label)}</h2>
        <span class="badge ${entity.type}">${escapeHtml(entity.type)}</span>
      </div>
      <div class="metric-grid">
        <div class="metric"><strong>${certificateIds.length.toLocaleString()}</strong><span>Certificates</span></div>
        <div class="metric"><strong>${years.length ? `${years[0]}-${years[years.length - 1]}` : "None"}</strong><span>Dated range</span></div>
      </div>
      <h3>Roles</h3>
      <p>${roleRows}</p>
      <h3>Connected Datapoints</h3>
      ${renderNeighborList(neighbors)}
      <h3>Certificates</h3>
      ${renderCertificateList(certificates.slice(0, MAX_CERTS_IN_DETAIL))}
    `;
  }

  function renderNeighborList(neighbors) {
    if (!neighbors.length) {
      return "<p>No connected entities found.</p>";
    }

    return `
      <ul class="link-list">
        ${neighbors.slice(0, MAX_NEIGHBORS_IN_DETAIL).map((neighbor) => `
          <li>
            <button type="button" data-node-id="${escapeAttr(neighbor.id)}">
              ${escapeHtml(neighbor.label)}
              <small>${escapeHtml(neighbor.type)} · ${neighbor.count.toLocaleString()} shared certificates</small>
            </button>
          </li>
        `).join("")}
      </ul>
    `;
  }

  function renderCertificateList(certificates) {
    if (!certificates.length) {
      return "<p>No certificates found.</p>";
    }

    return `
      <ul class="link-list">
        ${certificates.map((certificate) => `
          <li>
            <button type="button" data-certificate-id="${certificate.id}">
              ${escapeHtml(certificate.title)}
              <small>${escapeHtml(certificate.library)} ${escapeHtml(certificate.classmark)} · ${certificate.primaryYear || "undated"} AH · ${certificate.people.length} people</small>
            </button>
          </li>
        `).join("")}
      </ul>
    `;
  }

  function renderCertificateDetail(certId) {
    const certificate = state.certificates[Number(certId.slice(1))];
    if (!certificate) {
      renderEmptyDetail();
      return;
    }

    const dateTexts = certificate.dates
      .map((date) => date.text)
      .filter(Boolean)
      .slice(0, 4)
      .join("; ");

    els.detail.innerHTML = `
      <div class="detail-title">
        <h2>${escapeHtml(certificate.title)}</h2>
        <span class="badge certificate">certificate</span>
      </div>
      <dl class="kv">
        <dt>Library</dt><dd>${escapeHtml(certificate.library)}</dd>
        <dt>Classmark</dt><dd>${escapeHtml(certificate.classmark || "None")}</dd>
        <dt>Folio</dt><dd>${escapeHtml(certificate.folio || "None")}</dd>
        <dt>Year</dt><dd>${escapeHtml(certificate.primaryYear || "Undated")}</dd>
        <dt>Author</dt><dd>${escapeHtml(certificate.author || "Unknown")}</dd>
        <dt>Status</dt><dd>${escapeHtml(certificate.status || "Unknown")}</dd>
      </dl>
      ${certificate.manuscriptLink ? `<p><a href="${escapeAttr(certificate.manuscriptLink)}" target="_blank" rel="noreferrer">Open manuscript record</a></p>` : ""}
      <h3>Date Text</h3>
      <p>${escapeHtml(dateTexts || "No date text annotated.")}</p>
      <h3>People</h3>
      ${renderInlineEntityButtons(uniqueEntities(certificate.people).slice(0, 26))}
      <h3>Places</h3>
      ${renderInlineEntityButtons(uniqueEntities(certificate.places).slice(0, 16))}
      <h3>Annotated Text</h3>
      <div class="arabic-text">${renderHighlightedText(certificate)}</div>
    `;
  }

  function renderInlineEntityButtons(entities) {
    if (!entities.length) {
      return "<p>None annotated.</p>";
    }

    return `
      <ul class="link-list">
        ${entities.map((entity) => `
          <li>
            <button type="button" data-node-id="${escapeAttr(entity.id)}">
              ${escapeHtml(entity.label)}
              <small>${escapeHtml(entity.type)}</small>
            </button>
          </li>
        `).join("")}
      </ul>
    `;
  }

  function getNeighbors(entity, certificates) {
    const counts = new Map();
    for (const certificate of certificates) {
      for (const id of certificate.entityIds) {
        if (id === entity.id) {
          continue;
        }
        counts.set(id, (counts.get(id) || 0) + 1);
      }
    }

    return Array.from(counts.entries())
      .map(([id, count]) => {
        const item = state.entityIndex.get(id);
        return item ? {id, count, label: item.label, type: item.type} : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }

  function renderHighlightedText(certificate) {
    const text = certificate.text || "";
    const spans = certificate.properties
      .filter((property) => {
        return Number.isInteger(property.startIndex)
          && Number.isInteger(property.endIndex)
          && property.endIndex > property.startIndex
          && property.endIndex <= text.length
          && ["person", "place", "date"].includes(property.type);
      })
      .sort((a, b) => a.startIndex - b.startIndex);

    const parts = [];
    let cursor = 0;
    let lastEnd = 0;

    for (const span of spans) {
      if (span.startIndex < lastEnd) {
        continue;
      }
      parts.push(escapeHtml(text.slice(cursor, span.startIndex)));
      parts.push(`<span class="mark-${span.type}">${escapeHtml(text.slice(span.startIndex, span.endIndex))}</span>`);
      cursor = span.endIndex;
      lastEnd = span.endIndex;
    }

    parts.push(escapeHtml(text.slice(cursor)));
    return parts.join("");
  }

  els.detail.addEventListener("click", (event) => {
    const nodeButton = event.target.closest("[data-node-id]");
    if (nodeButton) {
      setHash("node", nodeButton.getAttribute("data-node-id"));
      return;
    }

    const certificateButton = event.target.closest("[data-certificate-id]");
    if (certificateButton) {
      setHash("certificate", certificateButton.getAttribute("data-certificate-id"));
    }
  });

  function onCanvasPointerDown(event) {
    const point = canvasPoint(event);
    const node = hitTestNode(point.x, point.y);
    state.dragMoved = false;
    state.view.lastX = point.screenX;
    state.view.lastY = point.screenY;

    if (node) {
      state.dragNode = node;
    } else {
      state.view.isPanning = true;
    }

    els.canvas.setPointerCapture(event.pointerId);
  }

  function onCanvasPointerMove(event) {
    const point = canvasPoint(event);

    if (state.dragNode) {
      state.dragNode.x = point.x;
      state.dragNode.y = point.y;
      state.dragNode.vx = 0;
      state.dragNode.vy = 0;
      state.dragMoved = true;
      state.positions.set(state.dragNode.id, {x: state.dragNode.x, y: state.dragNode.y});
      markPositionsDirty();
      requestGraphRender();
      return;
    }

    if (state.view.isPanning) {
      const dx = point.screenX - state.view.lastX;
      const dy = point.screenY - state.view.lastY;
      state.view.x += dx;
      state.view.y += dy;
      state.view.lastX = point.screenX;
      state.view.lastY = point.screenY;
      state.dragMoved = state.dragMoved || Math.abs(dx) + Math.abs(dy) > 1;
      requestGraphRender();
      return;
    }

    const node = hitTestNode(point.x, point.y);
    if (node !== state.hoverNode) {
      state.hoverNode = node;
      els.hover.textContent = node ? `${node.label} · ${node.count} certificates` : "";
      markHoverDirty();
      requestGraphRender();
    }
  }

  function onCanvasPointerUp(event) {
    if (!state.dragNode && !state.view.isPanning) {
      return;
    }

    const node = state.dragNode;
    state.dragNode = null;
    state.view.isPanning = false;
    try {
      els.canvas.releasePointerCapture(event.pointerId);
    } catch (_) {
      // Pointer capture may already be released by the browser.
    }

    if (node && !state.dragMoved) {
      setHash("node", node.id);
    }
  }

  function onCanvasWheel(event) {
    event.preventDefault();
    const rect = els.canvas.getBoundingClientRect();
    const screenX = event.clientX - rect.left;
    const screenY = event.clientY - rect.top;
    const before = screenToWorld(screenX, screenY);
    const zoomFactor = Math.exp(-event.deltaY * 0.001);
    const nextScale = clamp(state.view.scale * zoomFactor, 0.25, 4);

    state.view.scale = nextScale;
    state.view.x = screenX - before.x * nextScale;
    state.view.y = screenY - before.y * nextScale;
    requestGraphRender();
  }

  function onTimelinePointerDown(event) {
    const index = timelineIndexFromEvent(event);
    if (index === null) {
      return;
    }

    state.timelineDrag = {start: index, end: index};
    els.timeline.setPointerCapture(event.pointerId);
    updateTimelineRangeFromDrag();
  }

  function onTimelinePointerMove(event) {
    if (!state.timelineDrag) {
      return;
    }

    const index = timelineIndexFromEvent(event);
    if (index === null) {
      return;
    }

    state.timelineDrag.end = index;
    updateTimelineRangeFromDrag();
  }

  function onTimelinePointerUp(event) {
    if (!state.timelineDrag) {
      return;
    }

    state.timelineDrag = null;
    try {
      els.timeline.releasePointerCapture(event.pointerId);
    } catch (_) {
      // Pointer capture may already be released by the browser.
    }
  }

  function updateTimelineRangeFromDrag() {
    const drag = state.timelineDrag;
    const startIndex = Math.min(drag.start, drag.end);
    const endIndex = Math.max(drag.start, drag.end);
    const startBin = state.timelineBins[startIndex];
    const endBin = state.timelineBins[endIndex];
    if (!startBin || !endBin) {
      return;
    }

    state.filters.yearRange = [startBin.start, endBin.end];
    applyFilters();
  }

  function timelineIndexFromEvent(event) {
    const indexedTarget = event.target && event.target.closest && event.target.closest("[data-index]");
    if (indexedTarget && els.timeline.contains(indexedTarget)) {
      const index = Number(indexedTarget.getAttribute("data-index"));
      if (Number.isInteger(index)) {
        return clamp(index, 0, state.timelineBins.length - 1);
      }
    }

    const rect = els.timeline.getBoundingClientRect();
    const viewBoxWidth = els.timeline.viewBox.baseVal && els.timeline.viewBox.baseVal.width
      ? els.timeline.viewBox.baseVal.width
      : rect.width || 1;
    const x = ((event.clientX - rect.left) / (rect.width || 1)) * viewBoxWidth;
    const layout = state.timelineLayout;
    if (!state.timelineBins.length || x < layout.left || x > layout.right) {
      return null;
    }
    return clamp(
      Math.floor(((x - layout.left) / layout.width) * state.timelineBins.length),
      0,
      state.timelineBins.length - 1,
    );
  }

  function canvasPoint(event) {
    const rect = els.canvas.getBoundingClientRect();
    const screenX = event.clientX - rect.left;
    const screenY = event.clientY - rect.top;
    const world = screenToWorld(screenX, screenY);
    return {
      x: world.x,
      y: world.y,
      screenX,
      screenY,
    };
  }

  function screenToWorld(screenX, screenY) {
    return {
      x: (screenX - state.view.x) / state.view.scale,
      y: (screenY - state.view.y) / state.view.scale,
    };
  }

  function worldToScreen(x, y) {
    return {
      x: x * state.view.scale + state.view.x,
      y: y * state.view.scale + state.view.y,
    };
  }

  function hitTestNode(x, y) {
    for (let i = state.graph.nodes.length - 1; i >= 0; i -= 1) {
      const node = state.graph.nodes[i];
      const dx = x - node.x;
      const dy = y - node.y;
      const radius = node.radius + 7 / state.view.scale;
      if (dx * dx + dy * dy <= radius * radius) {
        return node;
      }
    }
    return null;
  }

  function sizeCanvas() {
    const rect = els.canvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    renderer.resize(width, height, window.devicePixelRatio || 1);
  }

  function makeEntity(type, text) {
    const label = normalizeLabel(text);
    return {
      id: `${type}:${label}`,
      type,
      label,
    };
  }

  function normalizeLabel(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function normalizeSearch(value) {
    return normalizeLabel(value).toLocaleLowerCase();
  }

  function uniqueEntities(entities) {
    const seen = new Set();
    const unique = [];
    for (const entity of entities) {
      if (!seen.has(entity.id)) {
        seen.add(entity.id);
        unique.push(entity);
      }
    }
    return unique;
  }

  function parseYear(value) {
    const raw = firstValue(value);
    if (!raw) {
      return null;
    }

    const match = String(raw).match(/\d{2,4}/);
    if (!match) {
      return null;
    }

    const year = Number(match[0]);
    return Number.isFinite(year) && year > 0 ? year : null;
  }

  function firstValue(value) {
    if (Array.isArray(value)) {
      return value.find((item) => item !== null && item !== undefined && item !== "") || "";
    }
    return value || "";
  }

  function arrayValues(value) {
    if (!Array.isArray(value)) {
      return value ? [value] : [];
    }
    return value.flat(Infinity).filter((item) => item !== null && item !== undefined && item !== "");
  }

  function svgEl(name, attrs = {}, text = "") {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [key, value] of Object.entries(attrs)) {
      element.setAttribute(key, value);
    }
    if (text) {
      element.textContent = text;
    }
    return element;
  }

  function setHash(key, value) {
    const params = new URLSearchParams();
    params.set(key, value);
    location.hash = params.toString();
  }

  function setStatus(text) {
    els.status.textContent = text;
  }

  function renderRendererBadge() {
    const isGpu = renderer.type === "webgl";
    els.rendererBadge.textContent = isGpu ? "GPU renderer" : "CPU renderer";
    els.rendererBadge.className = `renderer-badge ${isGpu ? "gpu" : "cpu"}`;
    els.rendererBadge.title = isGpu
      ? "The network is rendered with WebGL; zoom and pan update GPU transform uniforms."
      : "WebGL is unavailable; the network is rendered with the 2D canvas fallback.";
  }

  function handleWebglContextLost() {
    if (renderer.type !== "webgl") {
      return;
    }

    const oldCanvas = els.canvas;
    const replacement = oldCanvas.cloneNode(false);
    oldCanvas.replaceWith(replacement);
    els.canvas = replacement;
    bindCanvasEvents(replacement);
    renderer = createCanvasRenderer(replacement);
    renderRendererBadge();
    markGraphDirty();
    setStatus(`${state.graph.nodes.length.toLocaleString()} nodes and ${state.graph.links.length.toLocaleString()} links · WebGL lost, CPU fallback active`);
    requestGraphRender();
  }

  function resetViewport() {
    state.view.x = 0;
    state.view.y = 0;
    state.view.scale = 1;
    state.view.isPanning = false;
    state.view.lastX = 0;
    state.view.lastY = 0;
  }

  function truncateLabel(label, length) {
    return label.length > length ? `${label.slice(0, length - 1)}...` : label;
  }

  function hexToRgb(hex) {
    const value = String(hex || "#000000").replace("#", "");
    const bigint = Number.parseInt(value.length === 3
      ? value.split("").map((char) => char + char).join("")
      : value, 16);
    if (!Number.isFinite(bigint)) {
      return [0, 0, 0];
    }
    return [
      ((bigint >> 16) & 255) / 255,
      ((bigint >> 8) & 255) / 255,
      (bigint & 255) / 255,
    ];
  }

  function createGraphRenderer(canvas, onContextLost) {
    const gl = canvas.getContext("webgl2", {antialias: true, alpha: true})
      || canvas.getContext("webgl", {antialias: true, alpha: true});

    if (!gl) {
      return createCanvasRenderer(canvas);
    }

    const linkProgram = createProgram(gl, `
      attribute vec2 a_start;
      attribute vec2 a_end;
      attribute float a_side;
      attribute float a_along;
      attribute float a_width;
      uniform vec2 u_resolution;
      uniform vec2 u_translate;
      uniform float u_scale;
      void main() {
        vec2 start = a_start * u_scale + u_translate;
        vec2 end = a_end * u_scale + u_translate;
        vec2 direction = normalize(end - start);
        vec2 normal = vec2(-direction.y, direction.x);
        vec2 position = mix(start, end, a_along) + normal * a_side * a_width * u_scale * 0.5;
        vec2 clip = (position / u_resolution) * 2.0 - 1.0;
        gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
      }
    `, `
      precision mediump float;
      uniform vec4 u_color;
      void main() {
        gl_FragColor = u_color;
      }
    `);

    const lineProgram = createProgram(gl, `
      attribute vec2 a_position;
      uniform vec2 u_resolution;
      uniform vec2 u_translate;
      uniform float u_scale;
      void main() {
        vec2 screen = a_position * u_scale + u_translate;
        vec2 clip = (screen / u_resolution) * 2.0 - 1.0;
        gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
      }
    `, `
      precision mediump float;
      uniform vec4 u_color;
      void main() {
        gl_FragColor = u_color;
      }
    `);

    const nodeProgram = createProgram(gl, `
      attribute vec2 a_position;
      attribute vec2 a_unit;
      attribute float a_radius;
      attribute float a_type;
      attribute vec3 a_community;
      uniform vec2 u_resolution;
      uniform vec2 u_translate;
      uniform float u_scale;
      varying vec2 v_unit;
      varying float v_type;
      varying vec3 v_community;
      void main() {
        vec2 screen = a_position * u_scale + u_translate + a_unit * a_radius * u_scale;
        vec2 clip = (screen / u_resolution) * 2.0 - 1.0;
        gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
        v_unit = a_unit;
        v_type = a_type;
        v_community = a_community;
      }
    `, `
      precision mediump float;
      varying vec2 v_unit;
      varying float v_type;
      varying vec3 v_community;
      uniform vec4 u_person;
      uniform vec4 u_place;
      uniform vec4 u_hover;
      void main() {
        float distance = length(v_unit);
        if (distance > 1.0) {
          discard;
        }
        vec4 color = v_type > 1.5 ? u_hover : (v_type > 0.5 ? u_place : u_person);
        float edge = smoothstep(1.0, 0.88, distance);
        float ring = smoothstep(0.94, 0.98, distance);
        vec3 mixed = mix(color.rgb, v_community, ring * 0.82);
        gl_FragColor = vec4(mixed, color.a * edge);
      }
    `);

    const linkBuffer = gl.createBuffer();
    const lineBuffer = gl.createBuffer();
    const nodeBuffer = gl.createBuffer();
    const hoverBuffer = gl.createBuffer();
    const linkColor = [52 / 255, 48 / 255, 42 / 255, 0.46];
    const lineColor = [52 / 255, 48 / 255, 42 / 255, 0.42];
    const personColor = [29 / 255, 112 / 255, 162 / 255, 1];
    const placeColor = [154 / 255, 77 / 255, 47 / 255, 1];
    const hoverColor = [32 / 255, 33 / 255, 36 / 255, 1];
    let width = 1;
    let height = 1;
    let ratio = 1;
    let linkVertexCount = 0;
    let lineVertexCount = 0;
    let nodeVertexCount = 0;
    let hoverVertexCount = 0;
    let edgeValidationPending = true;
    let edgeValidationFailures = 0;

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      console.warn("WebGL context lost; switching to CPU canvas renderer.");
      onContextLost();
    }, false);

    return {
      type: "webgl",
      resize(nextWidth, nextHeight, nextRatio) {
        width = nextWidth;
        height = nextHeight;
        ratio = nextRatio;
        const pixelWidth = Math.floor(width * ratio);
        const pixelHeight = Math.floor(height * ratio);
        if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
          canvas.width = pixelWidth;
          canvas.height = pixelHeight;
        }
        gl.viewport(0, 0, canvas.width, canvas.height);
      },
      render(graph, view, hoverNode, dirty = {graph: true, positions: true, hover: true}) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        if (dirty.graph) {
          edgeValidationPending = true;
        }

        if (dirty.graph || dirty.positions) {
          uploadLinkData(graph.links);
          uploadNodeData(graph.nodes);
        }

        if (dirty.graph || dirty.positions || dirty.hover) {
          uploadHoverData(hoverNode);
        }

        drawHairlineLinks(view);
        drawLinks(view);
        drawNodes(view);
        drawHoverNode(view);

        if (edgeValidationPending && graph.links.length) {
          edgeValidationPending = false;
          requestAnimationFrame(() => validateEdgesVisible(graph, view));
        }
      },
    };

    function uploadLinkData(links) {
      const data = new Float32Array(links.length * 6 * 7);
      const lineData = new Float32Array(links.length * 2 * 2);
      let offset = 0;
      let lineOffset = 0;
      let validLinks = 0;
      for (const link of links) {
        const dx = link.target.x - link.source.x;
        const dy = link.target.y - link.source.y;
        if ((dx * dx + dy * dy) < 0.01) {
          continue;
        }

        const baseWidth = Math.max(0.35, Math.min(18, 0.75 + Math.sqrt(link.weight) * 0.55));
        const vertices = [
          [link.source.x, link.source.y, link.target.x, link.target.y, -1, 0, baseWidth],
          [link.source.x, link.source.y, link.target.x, link.target.y, 1, 0, baseWidth],
          [link.source.x, link.source.y, link.target.x, link.target.y, -1, 1, baseWidth],
          [link.source.x, link.source.y, link.target.x, link.target.y, -1, 1, baseWidth],
          [link.source.x, link.source.y, link.target.x, link.target.y, 1, 0, baseWidth],
          [link.source.x, link.source.y, link.target.x, link.target.y, 1, 1, baseWidth],
        ];
        for (const vertex of vertices) {
          for (const value of vertex) {
            data[offset] = value;
            offset += 1;
          }
        }
        lineData[lineOffset] = link.source.x;
        lineData[lineOffset + 1] = link.source.y;
        lineData[lineOffset + 2] = link.target.x;
        lineData[lineOffset + 3] = link.target.y;
        lineOffset += 4;
        validLinks += 1;
      }
      linkVertexCount = validLinks * 6;
      lineVertexCount = validLinks * 2;
      gl.bindBuffer(gl.ARRAY_BUFFER, linkBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, offset), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, lineData.subarray(0, lineOffset), gl.DYNAMIC_DRAW);
    }

    function uploadNodeData(nodes) {
      const data = new Float32Array(nodes.length * 6 * 9);
      let offset = 0;
      for (const node of nodes) {
        offset = writeNodeQuad(data, offset, node.x, node.y, node.radius, node.type === "person" ? 0 : 1, node.communityColor);
      }
      nodeVertexCount = nodes.length * 6;
      gl.bindBuffer(gl.ARRAY_BUFFER, nodeBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    }

    function uploadHoverData(hoverNode) {
      hoverVertexCount = hoverNode ? 6 : 0;
      const data = hoverNode ? new Float32Array(6 * 9) : new Float32Array(0);
      if (hoverNode) {
        writeNodeQuad(data, 0, hoverNode.x, hoverNode.y, hoverNode.radius + 3, 2, hoverNode.communityColor);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, hoverBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    }

    function writeNodeQuad(data, offset, x, y, radius, type, communityColor) {
      const color = hexToRgb(communityColor || communityPalette[0]);
      const vertices = [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ];
      for (const [unitX, unitY] of vertices) {
        data[offset] = x;
        data[offset + 1] = y;
        data[offset + 2] = unitX;
        data[offset + 3] = unitY;
        data[offset + 4] = radius;
        data[offset + 5] = type;
        data[offset + 6] = color[0];
        data[offset + 7] = color[1];
        data[offset + 8] = color[2];
        offset += 9;
      }
      return offset;
    }

    function drawLinks(view) {
      if (!linkVertexCount) {
        return;
      }
      gl.useProgram(linkProgram);
      gl.bindBuffer(gl.ARRAY_BUFFER, linkBuffer);
      setUniforms(linkProgram, view);
      gl.uniform4fv(gl.getUniformLocation(linkProgram, "u_color"), linkColor);
      enableAttribute(linkProgram, "a_start", 2, 7, 0);
      enableAttribute(linkProgram, "a_end", 2, 7, 2);
      enableAttribute(linkProgram, "a_side", 1, 7, 4);
      enableAttribute(linkProgram, "a_along", 1, 7, 5);
      enableAttribute(linkProgram, "a_width", 1, 7, 6);
      gl.drawArrays(gl.TRIANGLES, 0, linkVertexCount);
    }

    function drawHairlineLinks(view) {
      if (!lineVertexCount) {
        return;
      }
      gl.useProgram(lineProgram);
      gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
      setUniforms(lineProgram, view);
      gl.uniform4fv(gl.getUniformLocation(lineProgram, "u_color"), lineColor);
      enableAttribute(lineProgram, "a_position", 2, 2, 0);
      gl.drawArrays(gl.LINES, 0, lineVertexCount);
    }

    function drawNodes(view) {
      if (!nodeVertexCount) {
        return;
      }
      gl.useProgram(nodeProgram);
      gl.bindBuffer(gl.ARRAY_BUFFER, nodeBuffer);
      setUniforms(nodeProgram, view);
      gl.uniform4fv(gl.getUniformLocation(nodeProgram, "u_person"), personColor);
      gl.uniform4fv(gl.getUniformLocation(nodeProgram, "u_place"), placeColor);
      gl.uniform4fv(gl.getUniformLocation(nodeProgram, "u_hover"), hoverColor);
      enableAttribute(nodeProgram, "a_position", 2, 9, 0);
      enableAttribute(nodeProgram, "a_unit", 2, 9, 2);
      enableAttribute(nodeProgram, "a_radius", 1, 9, 4);
      enableAttribute(nodeProgram, "a_type", 1, 9, 5);
      enableAttribute(nodeProgram, "a_community", 3, 9, 6);
      gl.drawArrays(gl.TRIANGLES, 0, nodeVertexCount);
    }

    function drawHoverNode(view) {
      if (!hoverVertexCount) {
        return;
      }
      gl.useProgram(nodeProgram);
      gl.bindBuffer(gl.ARRAY_BUFFER, hoverBuffer);
      setUniforms(nodeProgram, view);
      gl.uniform4fv(gl.getUniformLocation(nodeProgram, "u_person"), personColor);
      gl.uniform4fv(gl.getUniformLocation(nodeProgram, "u_place"), placeColor);
      gl.uniform4fv(gl.getUniformLocation(nodeProgram, "u_hover"), hoverColor);
      enableAttribute(nodeProgram, "a_position", 2, 9, 0);
      enableAttribute(nodeProgram, "a_unit", 2, 9, 2);
      enableAttribute(nodeProgram, "a_radius", 1, 9, 4);
      enableAttribute(nodeProgram, "a_type", 1, 9, 5);
      enableAttribute(nodeProgram, "a_community", 3, 9, 6);
      gl.drawArrays(gl.TRIANGLES, 0, hoverVertexCount);
    }

    function validateEdgesVisible(graph, view) {
      if (renderer.type !== "webgl" || gl.isContextLost()) {
        return;
      }

      const candidates = [];
      const step = Math.max(1, Math.floor(graph.links.length / 80));
      for (let i = 0; i < graph.links.length && candidates.length < 80; i += step) {
        const link = graph.links[i];
        const midX = ((link.source.x + link.target.x) / 2) * view.scale + view.x;
        const midY = ((link.source.y + link.target.y) / 2) * view.scale + view.y;
        if (midX >= 0 && midX < width && midY >= 0 && midY < height) {
          candidates.push([Math.floor(midX * ratio), Math.floor((height - midY) * ratio)]);
        }
      }

      if (!candidates.length) {
        return;
      }

      const pixel = new Uint8Array(4);
      let visibleSamples = 0;
      for (const [x, y] of candidates) {
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        if (pixel[3] > 12 && pixel[0] < 180 && pixel[1] < 180 && pixel[2] < 180) {
          visibleSamples += 1;
        }
      }

      if (visibleSamples === 0) {
        edgeValidationFailures += 1;
        console.warn("WebGL edge validation found no visible edge pixels.");
        if (edgeValidationFailures >= 1) {
          onContextLost();
        }
      }
    }

    function setUniforms(program, view) {
      gl.uniform2f(gl.getUniformLocation(program, "u_resolution"), width, height);
      gl.uniform2f(gl.getUniformLocation(program, "u_translate"), view.x, view.y);
      gl.uniform1f(gl.getUniformLocation(program, "u_scale"), view.scale);
    }

    function enableAttribute(program, name, size, stride, offset) {
      const location = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
    }
  }

  function createCanvasRenderer(canvas) {
    const context = canvas.getContext("2d");
    let ratio = 1;

    return {
      type: "canvas",
      resize(width, height, nextRatio) {
        ratio = nextRatio;
        const pixelWidth = Math.floor(width * ratio);
        const pixelHeight = Math.floor(height * ratio);
        if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
          canvas.width = pixelWidth;
          canvas.height = pixelHeight;
          context.setTransform(ratio, 0, 0, ratio, 0, 0);
        }
      },
      render(graph, view, hoverNode) {
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        context.clearRect(0, 0, width, height);
        context.save();
        context.lineCap = "round";

        for (const link of graph.links) {
          const isHot = hoverNode && (link.source === hoverNode || link.target === hoverNode);
          const source = worldToScreen(link.source.x, link.source.y);
          const target = worldToScreen(link.target.x, link.target.y);
          context.beginPath();
          context.moveTo(source.x, source.y);
          context.lineTo(target.x, target.y);
          context.strokeStyle = isHot ? "rgba(32, 33, 36, 0.42)" : colors.link;
          context.lineWidth = Math.max(0.35, Math.min(18, (0.75 + Math.sqrt(link.weight) * 0.55) * view.scale));
          context.stroke();
        }

        for (const node of graph.nodes) {
          const isHover = node === hoverNode;
          const point = worldToScreen(node.x, node.y);
          const radius = Math.max(1.5, (node.radius + (isHover ? 3 : 0)) * view.scale);
          context.beginPath();
          context.arc(point.x, point.y, radius, 0, Math.PI * 2);
          context.fillStyle = node.type === "person" ? colors.person : colors.place;
          context.fill();
          context.lineWidth = Math.max(1.5, (isHover ? 3 : 2.2) * view.scale);
          context.strokeStyle = isHover ? colors.selected : node.communityColor;
          context.stroke();
        }

        const isBipartite = graph.layoutMode === "bipartite";
        const labelFloor = isBipartite ? 12 : 3;
        const labelLimit = isBipartite ? 12 : 28;
        const labelNodes = graph.nodes
          .filter((node) => node.count >= labelFloor || node === hoverNode)
          .sort((a, b) => b.count - a.count)
          .slice(0, labelLimit);
        const labelScale = clamp(view.scale, 0.65, 2.2);
        context.font = `${12 * labelScale}px Inter, system-ui, sans-serif`;
        context.textBaseline = "middle";
        for (const node of labelNodes) {
          const label = truncateLabel(node.label, node === hoverNode ? 42 : 24);
          const point = worldToScreen(node.x, node.y);
          const x = point.x + node.radius * view.scale + 7 * labelScale;
          const y = point.y;
          const widthText = context.measureText(label).width;
          context.fillStyle = "rgba(255, 253, 248, 0.86)";
          roundRect(context, x - 4 * labelScale, y - 10 * labelScale, widthText + 8 * labelScale, 20 * labelScale, 4 * labelScale);
          context.fill();
          context.fillStyle = colors.text;
          context.fillText(label, x, y);
        }

        context.restore();
      },
    };
  }

  function createProgram(gl, vertexSource, fragmentSource) {
    const vertexShader = createShader(gl, gl.VERTEX_SHADER, vertexSource);
    const fragmentShader = createShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
    const program = gl.createProgram();
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || "Unable to link WebGL program.");
    }
    return program;
  }

  function createShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) || "Unable to compile WebGL shader.");
    }
    return shader;
  }

  function roundRect(context, x, y, width, height, radius) {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.arcTo(x + width, y, x + width, y + height, radius);
    context.arcTo(x + width, y + height, x, y + height, radius);
    context.arcTo(x, y + height, x, y, radius);
    context.arcTo(x, y, x + width, y, radius);
    context.closePath();
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function debounce(fn, delay) {
    let timer = null;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function escapeAttr(value) {
    return escapeHtml(value);
  }
})();
