(() => {
  const DATA_URL = "resources/master_merged.json";
  const AUTHORITY_URL = "resources/authority_persons.json";
  const AUTHORITY_RECORD_URL = "https://github.com/arabicmanuscript001-bit/authorityfiles-v1/blob/main/persons/";
  const TEACHER_ROLES = ["musmi"];
  const HEARER_ROLES = ["sami", "reader"];
  const MAX_TIMELINE_LIBRARIES = 5;
  const libraryPalette = ["#3f6fb5", "#c06c3e", "#2f8f83", "#b84a62", "#7b6d2f"];
  const otherLibraryColor = "#9a9386";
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
    authority: null,
    coverage: {resolved: 0, total: 0},
    libraries: [],
    certificates: [],
    entityIndex: new Map(),
    filteredBySearch: [],
    filteredCertificates: [],
    graph: {nodes: [], links: []},
    positions: new Map(),
    filters: {
      search: "",
      identityMode: "names",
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
    activeView: "network",
    viewOptions: {
      transmissionWork: "",
      transmissionLimit: 80,
      transmissionSanad: true,
      peopleScope: "all",
      matrixSort: "count",
      circlesMin: 3,
      circlesScope: "hearers",
    },
    certLists: new Map(),
    lineage: null,
    hoverLineage: null,
  };

  const els = {
    summary: document.getElementById("summaryStrip"),
    search: document.getElementById("searchInput"),
    identityMode: document.getElementById("identityModeSelect"),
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
    timelineLegend: document.getElementById("timelineLegend"),
    clearTimeline: document.getElementById("clearTimelineButton"),
    viewArea: document.getElementById("viewArea"),
    viewTabs: document.getElementById("viewTabs"),
    graphPane: document.getElementById("graphPane"),
    viewPane: document.getElementById("viewPane"),
    tooltip: document.getElementById("vizTooltip"),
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
      const [response, authority] = await Promise.all([fetch(DATA_URL), loadAuthority()]);
      if (!response.ok) {
        throw new Error(`Dataset request failed: ${response.status}`);
      }

      state.raw = await response.json();
      state.authority = authority;
      if (!authority) {
        els.identityMode.value = "names";
        els.identityMode.disabled = true;
        els.identityMode.title = "Authority file could not be loaded.";
      }
      prepareData();
      applyFilters();
      setActiveView(state.activeView);
    } catch (error) {
      setStatus("Could not load dataset.");
      els.detail.innerHTML = `<div class="empty-detail"><h2>Dataset error</h2><p>${escapeHtml(error.message)}</p></div>`;
    }
  }

  async function loadAuthority() {
    try {
      const response = await fetch(AUTHORITY_URL);
      if (!response.ok) {
        throw new Error(`Authority request failed: ${response.status}`);
      }
      return await response.json();
    } catch (error) {
      console.warn("Authority persons unavailable; identity mode limited to name strings.", error);
      return null;
    }
  }

  function setIdentityMode(mode) {
    if (state.filters.identityMode === mode) {
      return false;
    }
    state.filters.identityMode = mode;
    els.identityMode.value = mode;
    state.positions.clear();
    prepareData();
    return true;
  }

  function bindEvents() {
    els.search.addEventListener("input", debounce(() => {
      state.filters.search = normalizeSearch(els.search.value);
      applyFilters();
    }, 180));

    els.identityMode.addEventListener("change", () => {
      setIdentityMode(els.identityMode.value);
      applyFilters();
    });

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
      setIdentityMode("names");
      state.filters = {
        search: "",
        identityMode: "names",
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

    els.viewTabs.addEventListener("click", (event) => {
      const tab = event.target.closest("[data-view]");
      if (tab) {
        setActiveView(tab.getAttribute("data-view"));
      }
    });
    bindViewEvents();

    window.addEventListener("hashchange", renderDetailFromHash);
    window.addEventListener("resize", debounce(() => {
      sizeCanvas();
      if (state.filters.layoutMode === "bipartite") {
        initializeBipartitePositions(state.graph.nodes, state.graph.links);
        markPositionsDirty();
      }
      renderGraph();
      renderTimeline();
      renderActiveView();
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
    const authority = state.authority;
    const useAuthority = Boolean(authority) && state.filters.identityMode === "authority";
    const libraryCounts = new Map();
    state.entityIndex = new Map();
    state.coverage = {resolved: 0, total: 0};

    state.certificates = state.raw.map((record, index) => {
      const properties = Array.isArray(record.properties) ? record.properties : [];
      const metadata = record.metadata || {};
      const object = metadata.object || {};
      const context = metadata.context || {};
      const edit = metadata.edit || {};
      const people = [];
      const places = [];
      const dates = [];
      const mentions = [];
      const entityIds = new Set();
      const years = new Set();

      for (const property of properties) {
        if (property.type === "person" && typeof property.text === "string" && property.text.trim()) {
          const personId = authority ? authority.mentions[property.guid] : null;
          state.coverage.total += 1;
          if (personId) {
            state.coverage.resolved += 1;
          }

          const text = normalizeLabel(property.text);
          const roles = arrayValues(property.attributes && property.attributes.role);
          mentions.push({
            text,
            norm: normalizeArabicName(text),
            acp: personId || null,
            roles,
            start: Number.isInteger(property.startIndex) ? property.startIndex : Number.MAX_SAFE_INTEGER,
          });

          const entity = useAuthority
            ? (personId ? makeAuthorityEntity(personId) : null)
            : makeEntity("person", property.text);
          if (entity) {
            people.push({...entity, text, roles});
            entityIds.add(entity.id);
          }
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
        mentions,
        entityIds,
        years,
        primaryYear: years.size ? Math.min(...years) : null,
        library: normalizeLabel(firstValue(object.library)) || "Unknown library",
        classmark: firstValue(object.classmark) || "",
        folio: firstValue(object.folio_number) || "",
        manuscriptLink: firstValue(object.manuscript_link) || firstValue(object.link_to_manuscript) || "",
        auditionNumber: firstValue(object.audition_certificate_number) || "",
        title: normalizeLabel(firstValue(context.work_title)) || "Untitled work",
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
        people.map((item) => item.searchLabel || "").join(" "),
        places.map((item) => item.label).join(" "),
      ].join(" "));

      certificate.personRoles = new Map();
      for (const person of people) {
        if (!certificate.personRoles.has(person.id)) {
          certificate.personRoles.set(person.id, new Set());
        }
        for (const role of person.roles) {
          certificate.personRoles.get(person.id).add(role);
        }
      }
      certificate.acpRoles = new Map();
      for (const mention of mentions) {
        if (!mention.acp) {
          continue;
        }
        if (!certificate.acpRoles.has(mention.acp)) {
          certificate.acpRoles.set(mention.acp, new Set());
        }
        for (const role of mention.roles) {
          certificate.acpRoles.get(mention.acp).add(role);
        }
      }
      libraryCounts.set(certificate.library, (libraryCounts.get(certificate.library) || 0) + 1);

      for (const person of people) {
        addEntityOccurrence(person, certificate, person.roles);
      }

      for (const place of places) {
        addEntityOccurrence(place, certificate, []);
      }

      return certificate;
    });

    state.libraries = Array.from(libraryCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, MAX_TIMELINE_LIBRARIES)
      .map(([name], index) => ({name, color: libraryPalette[index % libraryPalette.length]}));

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
        acp: entity.acp || null,
        certIds: new Set(),
        roles: new Map(),
        years: new Set(),
        nameForms: new Map(),
      });
    }

    const indexed = state.entityIndex.get(entity.id);
    if (entity.text) {
      indexed.nameForms.set(entity.text, (indexed.nameForms.get(entity.text) || 0) + 1);
    }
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
    renderActiveView();
  }

  function buildGraph() {
    const nodeStats = new Map();
    const bipartite = state.filters.layoutMode === "bipartite";
    const includePeople = bipartite || state.filters.nodeType === "both" || state.filters.nodeType === "person";
    const teacherHearer = !bipartite && state.filters.linkType === "teacher-hearer";
    const includePlaces = bipartite || (!teacherHearer && (state.filters.nodeType === "both" || state.filters.nodeType === "place"));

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

      if (!bipartite && state.filters.linkType === "teacher-hearer") {
        const {teachers, hearers} = splitTeachersAndHearers(certificate);
        for (const teacherId of teachers) {
          if (!selectedIds.has(teacherId)) {
            continue;
          }
          for (const hearerId of hearers) {
            if (selectedIds.has(hearerId)) {
              addLink(linkStats, teacherId, hearerId, "teacher-hearer", certificate.id, true);
            }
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
    setStatus("");
  }

  function splitTeachersAndHearers(certificate) {
    const teachers = [];
    const hearers = [];
    for (const [id, roles] of certificate.personRoles) {
      if (TEACHER_ROLES.some((role) => roles.has(role))) {
        teachers.push(id);
      }
      if (HEARER_ROLES.some((role) => roles.has(role))) {
        hearers.push(id);
      }
    }
    return {teachers, hearers};
  }

  function addLink(linkStats, sourceId, targetId, type, certificateId, directed = false) {
    if (sourceId === targetId) {
      return;
    }

    const ordered = directed || sourceId < targetId ? [sourceId, targetId] : [targetId, sourceId];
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

    const items = [
      `${state.certificates.length.toLocaleString()} certificates`,
      `${state.entityIndex.size.toLocaleString()} entities`,
      `${(state.graph.communities || []).length.toLocaleString()} communities`,
      `${state.filteredCertificates.length.toLocaleString()} visible certificates`,
      yearLabel,
    ].map((item) => `<span>${escapeHtml(item)}</span>`);

    if (state.authority && state.coverage.total) {
      const {resolved, total} = state.coverage;
      const share = Math.round((resolved / total) * 100);
      items.push(`<span class="coverage" title="Person annotations linked to an identified person in the ACP authority file">${resolved.toLocaleString()} of ${total.toLocaleString()} person mentions identified (${share}%)</span>`);
    }

    els.summary.innerHTML = items.join("");
  }

  function renderTimeline() {
    const svg = els.timeline;
    svg.innerHTML = "";
    const width = svg.clientWidth || 900;
    const height = svg.clientHeight || 132;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);

    const libraryIndex = new Map(state.libraries.map((library, index) => [library.name, index]));
    const otherIndex = state.libraries.length;
    const counts = new Map();
    const countsByLibrary = new Map();
    for (const certificate of state.filteredBySearch) {
      const index = libraryIndex.has(certificate.library) ? libraryIndex.get(certificate.library) : otherIndex;
      for (const year of certificate.years) {
        counts.set(year, (counts.get(year) || 0) + 1);
        if (!countsByLibrary.has(year)) {
          countsByLibrary.set(year, new Array(otherIndex + 1).fill(0));
        }
        countsByLibrary.get(year)[index] += 1;
      }
    }
    renderTimelineLegend();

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
      const byLibrary = new Array(otherIndex + 1).fill(0);
      for (let year = start; year <= end; year += 1) {
        count += counts.get(year) || 0;
        const yearCounts = countsByLibrary.get(year);
        if (yearCounts) {
          yearCounts.forEach((value, index) => {
            byLibrary[index] += value;
          });
        }
      }
      bins.push({start, end, count, byLibrary});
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

    const libraryNames = [...state.libraries.map((library) => library.name), "Other"];
    const libraryColors = [...state.libraries.map((library) => library.color), otherLibraryColor];

    bins.forEach((bin, index) => {
      const x = padding.left + index * (plotWidth / bins.length);
      const inRange = selected && bin.end >= selected[0] && bin.start <= selected[1];
      const opacity = selected ? (inRange ? 1 : 0.3) : 0.9;
      const breakdown = bin.byLibrary
        .map((value, libraryIndexValue) => value ? `${libraryNames[libraryIndexValue]} ${value}` : "")
        .filter(Boolean)
        .join(", ");
      const group = svgEl("g", {"data-index": index, style: "cursor: pointer", opacity});
      group.appendChild(svgEl("title", {}, `${bin.start}-${bin.end}: ${bin.count} certificate dates${breakdown ? ` (${breakdown})` : ""}`));

      let baseline = height - padding.bottom;
      bin.byLibrary.forEach((value, libraryIndexValue) => {
        if (!value) {
          return;
        }
        const segmentHeight = (value / maxCount) * plotHeight;
        baseline -= segmentHeight;
        group.appendChild(svgEl("rect", {
          x,
          y: baseline,
          width: barWidth,
          height: Math.max(0.5, segmentHeight),
          fill: libraryColors[libraryIndexValue],
        }));
      });

      if (!bin.count) {
        group.appendChild(svgEl("rect", {
          x,
          y: height - padding.bottom - 1,
          width: barWidth,
          height: 1,
          fill: otherLibraryColor,
        }));
      }
      svg.appendChild(group);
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

    const rangeText = selected ? `Showing ${selected[0]}-${selected[1]} AH.` : "Drag or click bars to filter all views.";
    els.timelineCaption.textContent = `${rangeText} ${years.length.toLocaleString()} dated years are available.`;
  }

  function renderTimelineLegend() {
    const entries = [
      ...state.libraries,
      {name: "Other", color: otherLibraryColor},
    ];
    els.timelineLegend.innerHTML = entries
      .map((entry) => `<span><i style="background:${escapeAttr(entry.color)}"></i>${escapeHtml(entry.name)}</span>`)
      .join("");
  }

  function renderDetailFromHash() {
    const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
    const nodeId = hash.get("node");
    const certId = hash.get("certificate");

    if (nodeId) {
      if (!state.entityIndex.has(nodeId) && state.authority && /^person:ACP-/.test(nodeId)
        && state.filters.identityMode !== "authority") {
        // Authority views link to ACP persons; those only exist in the authority identity mode.
        setIdentityMode("authority");
        applyFilters();
        return;
      }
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

    const record = entity.acp && state.authority ? state.authority.persons[entity.acp] : null;
    const {teachers, hearers} = entity.type === "person"
      ? getTeachersAndHearers(entity, certificates)
      : {teachers: [], hearers: []};
    const nameForms = Array.from(entity.nameForms.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 8);

    els.detail.innerHTML = `
      <div class="detail-title">
        <h2>${escapeHtml(entity.label)}</h2>
        <span class="badge ${entity.type}">${escapeHtml(record ? entity.acp : entity.type)}</span>
      </div>
      ${record ? renderAuthorityHeader(entity.acp, record) : ""}
      <div class="metric-grid">
        <div class="metric"><strong>${certificateIds.length.toLocaleString()}</strong><span>Certificates</span></div>
        <div class="metric"><strong>${years.length ? `${years[0]}-${years[years.length - 1]}` : "None"}</strong><span>Dated range</span></div>
        ${record ? `
          <div class="metric"><strong>${formatRange(record.birth, record.death)}</strong><span>Born-died AH</span></div>
          <div class="metric"><strong>${formatRange(record.attestedFrom, record.attestedTo)}</strong><span>Attested AH (authority)</span></div>
        ` : ""}
      </div>
      <h3>Roles</h3>
      <p>${roleRows}</p>
      ${entity.type === "person" ? `
        <h3>Career</h3>
        ${renderCareerChart(entity, certificates, record)}
      ` : ""}
      ${entity.type === "person" ? `
        <h3>Teachers (musmi)</h3>
        ${renderNeighborList(teachers, "No teacher annotated in the same certificates.")}
        <h3>Hearers (sami, reader)</h3>
        ${renderNeighborList(hearers, "No hearer annotated in the same certificates.")}
      ` : ""}
      ${record && nameForms.length ? `
        <h3>Attested Name Forms</h3>
        <ul class="link-list">
          ${nameForms.map(([form, count]) => `<li><p class="arabic-name">${escapeHtml(form)} <small>(${count})</small></p></li>`).join("")}
        </ul>
      ` : ""}
      <h3>Connected Datapoints</h3>
      ${renderNeighborList(neighbors)}
      <h3>Certificates</h3>
      ${renderCertificateList(certificates.slice(0, MAX_CERTS_IN_DETAIL))}
    `;
  }

  function renderAuthorityHeader(personId, record) {
    return `
      ${record.translit ? `<p class="translit">${escapeHtml(record.translit)}</p>` : ""}
      ${record.ar ? `<p class="arabic-name">${escapeHtml(record.ar)}</p>` : ""}
      <p><a href="${escapeAttr(AUTHORITY_RECORD_URL + encodeURIComponent(personId) + ".json")}" target="_blank" rel="noreferrer">Open authority record ${escapeHtml(personId)}</a></p>
    `;
  }

  function formatRange(start, end) {
    if (!start && !end) {
      return "Unknown";
    }
    return `${start || "?"}-${end || "?"}`;
  }

  function getTeachersAndHearers(entity, certificates) {
    const teacherCounts = new Map();
    const hearerCounts = new Map();

    for (const certificate of certificates) {
      const ownRoles = certificate.personRoles.get(entity.id);
      if (!ownRoles) {
        continue;
      }
      const {teachers, hearers} = splitTeachersAndHearers(certificate);
      if (HEARER_ROLES.some((role) => ownRoles.has(role))) {
        for (const id of teachers) {
          if (id !== entity.id) {
            teacherCounts.set(id, (teacherCounts.get(id) || 0) + 1);
          }
        }
      }
      if (TEACHER_ROLES.some((role) => ownRoles.has(role))) {
        for (const id of hearers) {
          if (id !== entity.id) {
            hearerCounts.set(id, (hearerCounts.get(id) || 0) + 1);
          }
        }
      }
    }

    const toList = (counts) => Array.from(counts.entries())
      .map(([id, count]) => {
        const item = state.entityIndex.get(id);
        return item ? {id, count, label: item.label, type: item.type} : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

    return {teachers: toList(teacherCounts), hearers: toList(hearerCounts)};
  }

  function renderNeighborList(neighbors, emptyText = "No connected entities found.") {
    if (!neighbors.length) {
      return `<p>${escapeHtml(emptyText)}</p>`;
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

  // ---------------------------------------------------------------------------
  // Authority-based views (transmission, people, teachers x works, study
  // circles, coverage) and the career chart in the person detail.
  // These views always work on ACP persons, independent of the identity mode,
  // and follow the search and the timeline year filter.
  // ---------------------------------------------------------------------------

  const VIEWS = ["network", "transmission", "people", "matrix", "circles", "coverage"];
  const ROLE_GROUPS = ["teacher", "hearer", "other"];
  const ROLE_GROUP_COLORS = {teacher: "#257de0", hearer: "#f47230", other: "#00b894"};
  const ROLE_GROUP_LABELS = {
    teacher: "Teacher (musmi)",
    hearer: "Hearer (sami, reader)",
    other: "Other (isnad, scribe, owner)",
  };
  const CAREER_LANES = [
    {key: "teacher", label: "Teacher", roles: ["musmi"], group: "teacher"},
    {key: "reader", label: "Reader", roles: ["reader"], group: "hearer"},
    {key: "hearer", label: "Hearer", roles: ["sami"], group: "hearer"},
    {key: "isnad", label: "In isnad", roles: ["sanad_al_musmi"], group: "other"},
    {key: "other", label: "Other", roles: null, group: "other"},
  ];
  const KNOWN_CAREER_ROLES = new Set(CAREER_LANES.flatMap((lane) => lane.roles || []));
  const HEAT_RAMP = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"];
  const GENERATION_GAP = 30;
  const UNTITLED_WORK = "Untitled work";
  const SURFACE = "#fffdf8";
  const acpShortNames = new Map();

  function bindViewEvents() {
    els.viewPane.addEventListener("click", (event) => {
      const person = event.target.closest("[data-acp]");
      if (person) {
        openAcpPerson(person.getAttribute("data-acp"));
        return;
      }
      const list = event.target.closest("[data-cert-list]");
      if (list) {
        showCertList(list.getAttribute("data-cert-list"));
        return;
      }
      const search = event.target.closest("[data-search]");
      if (search) {
        applySearch(search.getAttribute("data-search"));
        return;
      }
      const certificate = event.target.closest("[data-certificate-id]");
      if (certificate) {
        setHash("certificate", certificate.getAttribute("data-certificate-id"));
      }
    });

    els.viewPane.addEventListener("change", (event) => {
      const key = event.target.getAttribute("data-option");
      if (!key) {
        return;
      }
      const raw = event.target.type === "checkbox" ? event.target.checked : event.target.value;
      state.viewOptions[key] = typeof state.viewOptions[key] === "number" ? Number(raw) : raw;
      renderActiveView();
    });

    els.viewPane.addEventListener("pointermove", onViewPointerMove);
    els.viewPane.addEventListener("pointerleave", () => {
      hideTooltip();
      highlightLineage(null);
      showRange(null);
    });
    els.viewPane.addEventListener("scroll", hideTooltip, {passive: true});
  }

  function setActiveView(view) {
    state.activeView = VIEWS.includes(view) ? view : "network";
    for (const tab of els.viewTabs.querySelectorAll("[data-view]")) {
      const active = tab.getAttribute("data-view") === state.activeView;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    }

    const network = state.activeView === "network";
    // Keep the canvas laid out (only visually covered) so the force layout keeps its real size.
    els.graphPane.classList.toggle("is-covered", !network);
    els.viewPane.hidden = network;
    document.body.classList.toggle("network-view", network);
    hideTooltip();

    if (network) {
      markGraphDirty();
      renderGraph();
      return;
    }
    renderActiveView();
    els.viewPane.scrollTop = 0;
  }

  function renderActiveView() {
    if (state.activeView === "network" || !state.certificates.length) {
      return;
    }

    hideTooltip();
    state.certLists = new Map();
    state.lineage = null;
    state.hoverLineage = null;

    if (!state.authority) {
      els.viewPane.innerHTML = emptyView("The ACP authority file could not be loaded, so authority-based views are unavailable.");
      return;
    }

    const renderers = {
      transmission: renderTransmissionView,
      people: renderPeopleView,
      matrix: renderMatrixView,
      circles: renderCirclesView,
      coverage: renderCoverageView,
    };
    renderers[state.activeView]();
  }

  // ----- shared helpers -------------------------------------------------------

  function viewHead(title, text, controls = []) {
    return `
      <div class="view-head">
        <div>
          <h2>${escapeHtml(title)}</h2>
          <p>${escapeHtml(text)}</p>
        </div>
        ${controls.length ? `<div class="view-controls">${controls.join("")}</div>` : ""}
      </div>
    `;
  }

  function optionSelect(key, label, options) {
    const current = String(state.viewOptions[key]);
    return `
      <label class="view-control">
        <span>${escapeHtml(label)}</span>
        <select data-option="${escapeAttr(key)}">
          ${options.map(([value, text]) => `<option value="${escapeAttr(value)}"${String(value) === current ? " selected" : ""}>${escapeHtml(text)}</option>`).join("")}
        </select>
      </label>
    `;
  }

  function optionCheck(key, label) {
    return `
      <label class="view-check">
        <input type="checkbox" data-option="${escapeAttr(key)}"${state.viewOptions[key] ? " checked" : ""}>
        ${escapeHtml(label)}
      </label>
    `;
  }

  function emptyView(text) {
    return `<div class="view-empty"><p>${escapeHtml(text)}</p></div>`;
  }

  function coverageFoot() {
    const {resolved, total} = state.coverage;
    return `<p class="view-foot">Only persons identified in the ACP authority file are included: ${resolved.toLocaleString()} of ${total.toLocaleString()} person mentions (${percent(resolved, total)}%). Search and the timeline year filter apply.</p>`;
  }

  function legendHtml(entries) {
    return `
      <div class="viz-legend">
        ${entries.map((entry) => `<span><i class="${entry.shape || "dot"}" style="${entry.color ? `background:${escapeAttr(entry.color)};` : ""}"></i>${escapeHtml(entry.label)}</span>`).join("")}
      </div>
    `;
  }

  function registerCertList(title, certIds, subtitle = "") {
    const key = `l${state.certLists.size}`;
    state.certLists.set(key, {title, subtitle, certIds: Array.from(certIds)});
    return key;
  }

  function showCertList(key) {
    const entry = state.certLists.get(key);
    if (!entry) {
      return;
    }
    const certificates = entry.certIds
      .map(certificateById)
      .filter(Boolean)
      .sort((a, b) => (a.primaryYear || 99999) - (b.primaryYear || 99999));
    const shown = certificates.slice(0, 150);

    els.detail.innerHTML = `
      <div class="detail-title">
        <h2 dir="auto">${escapeHtml(entry.title)}</h2>
        <span class="badge certificate">${certificates.length.toLocaleString()} certificates</span>
      </div>
      ${entry.subtitle ? `<p>${escapeHtml(entry.subtitle)}</p>` : ""}
      ${renderCertificateList(shown)}
      ${certificates.length > shown.length ? `<p>${(certificates.length - shown.length).toLocaleString()} more not shown.</p>` : ""}
    `;
    els.detail.scrollTop = 0;
  }

  function certificateById(id) {
    return state.certificates[Number(String(id).slice(1))] || null;
  }

  function openAcpPerson(personId) {
    const value = `person:${personId}`;
    const current = new URLSearchParams(location.hash.replace(/^#/, "")).get("node");
    if (current === value) {
      renderDetailFromHash();
    } else {
      setHash("node", value);
    }
  }

  function applySearch(text) {
    els.search.value = text;
    state.filters.search = normalizeSearch(text);
    applyFilters();
  }

  function acpRecord(personId) {
    return (state.authority && state.authority.persons[personId]) || null;
  }

  function acpShortName(personId) {
    if (!acpShortNames.has(personId)) {
      const record = acpRecord(personId);
      const name = record
        ? (record.translit ? shortenTranslit(record.translit) : truncateLabel(normalizeLabel(record.label), 34))
        : "";
      acpShortNames.set(personId, name || personId);
    }
    return acpShortNames.get(personId);
  }

  function shortenTranslit(name) {
    // "ʿAlam al-Dīn Abū Muḥammad al-Qāsim b. Muḥammad b. Yūsuf ... al-Birzālī al-Ishbīlī"
    // -> "al-Qāsim b. Muḥammad al-Birzālī": drop laqab and kunya, keep ism, father and first nisba.
    const full = normalizeLabel(name);
    const tokens = full.split(" ");
    const compound = ["ʿAbd", "Abū", "Abī", "Ibn", "Umm", "Amat"];
    const kunya = ["Abū", "Abī", "Umm"];
    const patronym = ["b.", "bt."];
    const laqab = /^al-(Dīn|Dawla|Islām)$/;
    const width = (index) => {
      const next = tokens[index + 1];
      return next && (compound.includes(tokens[index]) || next === "Allāh" || laqab.test(next)) ? 2 : 1;
    };
    const take = (index) => tokens.slice(index, index + width(index)).join(" ");

    let i = 0;
    while (i < tokens.length - 1) {
      if (laqab.test(tokens[i + 1])) {
        i += 2;
        continue;
      }
      if (tokens[i].startsWith("al-") && kunya.includes(tokens[i + 1])) {
        i += 1;
        continue;
      }
      if (kunya.includes(tokens[i])) {
        const next = i + 1 + width(i + 1);
        if (next < tokens.length && !patronym.includes(tokens[next])) {
          i = next;
          continue;
        }
      }
      break;
    }
    if (i >= tokens.length) {
      return full;
    }

    let short = take(i);
    const afterIsm = i + width(i);
    if (patronym.includes(tokens[afterIsm]) && tokens[afterIsm + 1]) {
      short += ` ${tokens[afterIsm]} ${take(afterIsm + 1)}`;
    }
    const lastPatronym = Math.max(tokens.lastIndexOf("b."), tokens.lastIndexOf("bt."));
    const nisbaStart = lastPatronym >= i ? lastPatronym + 1 + width(lastPatronym + 1) : afterIsm;
    const nisba = tokens.find((token, index) => index >= nisbaStart && token.startsWith("al-")
      && !laqab.test(token) && !compound.includes(tokens[index - 1]));
    if (nisba && !short.includes(nisba)) {
      short += ` ${nisba}`;
    }
    return short || full;
  }

  function acpTooltip(personId, lines = []) {
    const record = acpRecord(personId) || {};
    return [
      acpShortName(personId),
      `${personId}${record.attestedFrom ? ` · attested ${formatRange(record.attestedFrom, record.attestedTo)} AH` : ""}`,
      record.ar || record.label || "",
      ...lines,
    ].filter(Boolean).join("\n");
  }

  function acpTeachersHearers(certificate) {
    const teachers = [];
    const hearers = [];
    for (const [personId, roles] of certificate.acpRoles) {
      if (TEACHER_ROLES.some((role) => roles.has(role))) {
        teachers.push(personId);
      }
      if (HEARER_ROLES.some((role) => roles.has(role))) {
        hearers.push(personId);
      }
    }
    return {teachers, hearers};
  }

  function roleGroup(role) {
    if (TEACHER_ROLES.includes(role)) {
      return "teacher";
    }
    if (HEARER_ROLES.includes(role)) {
      return "hearer";
    }
    return "other";
  }

  function collectAcpStats(certificates) {
    const stats = new Map();
    for (const certificate of certificates) {
      for (const [personId, roles] of certificate.acpRoles) {
        if (!stats.has(personId)) {
          stats.set(personId, {id: personId, certIds: [], years: [], groups: {teacher: 0, hearer: 0, other: 0}});
        }
        const entry = stats.get(personId);
        entry.certIds.push(certificate.id);
        if (certificate.primaryYear) {
          entry.years.push(certificate.primaryYear);
        }
        const groups = new Set(roles.size ? Array.from(roles, roleGroup) : ["other"]);
        for (const group of groups) {
          entry.groups[group] += 1;
        }
      }
    }
    return stats;
  }

  function dominantGroup(groups) {
    return ROLE_GROUPS.reduce((best, group) => (groups[group] > groups[best] ? group : best), "teacher");
  }

  function median(values) {
    if (!values.length) {
      return null;
    }
    const sorted = values.slice().sort((a, b) => a - b);
    return sorted[Math.floor((sorted.length - 1) / 2)];
  }

  function percent(part, whole) {
    return whole ? Math.round((part / whole) * 100) : 0;
  }

  function yearStep(span, pixels, minGap = 80) {
    return [5, 10, 20, 25, 50, 100, 200, 500].find((step) => span / step <= pixels / minGap) || 500;
  }

  function viewWidth() {
    return Math.max(480, els.viewPane.clientWidth - 34);
  }

  function svgText(value) {
    return escapeHtml(value);
  }

  function onViewPointerMove(event) {
    const lineage = event.target.closest("[data-lineage]");
    highlightLineage(lineage ? lineage.getAttribute("data-lineage") : null);
    showRange(event.target.closest("[data-range]"));

    const target = event.target.closest("[data-tip]");
    if (!target) {
      hideTooltip();
      return;
    }
    els.tooltip.textContent = target.getAttribute("data-tip");
    els.tooltip.hidden = false;
    const area = els.viewArea.getBoundingClientRect();
    const tipWidth = els.tooltip.offsetWidth;
    const tipHeight = els.tooltip.offsetHeight;
    let x = event.clientX - area.left + 14;
    let y = event.clientY - area.top + 14;
    if (x + tipWidth > area.width - 6) {
      x = event.clientX - area.left - tipWidth - 14;
    }
    if (y + tipHeight > area.height - 6) {
      y = event.clientY - area.top - tipHeight - 14;
    }
    els.tooltip.style.transform = `translate(${Math.max(0, x)}px, ${Math.max(0, y)}px)`;
  }

  function hideTooltip() {
    if (els.tooltip) {
      els.tooltip.hidden = true;
    }
  }

  // ----- 1. Transmission over time ----------------------------------------------

  function renderTransmissionView() {
    const options = state.viewOptions;
    const certificates = state.filteredCertificates;
    const workCounts = new Map();
    for (const certificate of certificates) {
      const {teachers, hearers} = acpTeachersHearers(certificate);
      if (teachers.length && hearers.length) {
        workCounts.set(certificate.title, (workCounts.get(certificate.title) || 0) + 1);
      }
    }
    if (options.transmissionWork && !workCounts.has(options.transmissionWork)) {
      options.transmissionWork = "";
    }

    const works = Array.from(workCounts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const listed = works.slice(0, 250);
    if (options.transmissionWork && !listed.some(([title]) => title === options.transmissionWork)) {
      listed.push([options.transmissionWork, workCounts.get(options.transmissionWork)]);
    }
    const workOptions = [
      ["", `All works (${works.length.toLocaleString()})`],
      ...listed.map(([title, count]) => [title, `${truncateLabel(title, 46)} (${count})`]),
    ];

    const head = viewHead(
      "Transmission over time",
      `Teacher → hearer links between identified persons, each placed at the median year of the certificates in which they teach or hear.${options.transmissionSanad ? " Dashed links follow the annotated isnad (sanad_al_musmi) in text order; persons known only from an isnad sit one generation before their successor." : ""} Hover a person to trace teachers and students; click a link for its certificates.`,
      [
        optionSelect("transmissionWork", "Work", workOptions),
        optionSelect("transmissionLimit", "Persons", [[40, "40 persons"], [80, "80 persons"], [150, "150 persons"], [300, "300 persons"]]),
        optionCheck("transmissionSanad", "Isnad chains"),
      ],
    );

    const data = computeTransmission(certificates, options.transmissionWork, options.transmissionSanad, options.transmissionLimit);
    if (!data.nodes.length) {
      els.viewPane.innerHTML = head + emptyView("No teacher-hearer links between identified persons in the current selection.") + coverageFoot();
      return;
    }

    state.lineage = data;
    const legend = legendHtml([
      {label: "Teaches in this view", color: ROLE_GROUP_COLORS.teacher},
      {label: "Hears only", color: ROLE_GROUP_COLORS.hearer},
      {label: "Isnad only", color: ROLE_GROUP_COLORS.other},
      {label: "Teacher → hearer", shape: "line-solid"},
      ...(options.transmissionSanad ? [{label: "Isnad link", shape: "line-dashed"}] : []),
    ]);
    const caption = `<p class="view-caption">${data.nodes.length.toLocaleString()} persons · ${data.edges.length.toLocaleString()} links${data.dropped ? ` · ${data.dropped.toLocaleString()} less connected persons hidden by the limit` : ""}</p>`;

    els.viewPane.innerHTML = `${head}${legend}${caption}<div class="viz-scroll">${transmissionSvg(data, viewWidth())}</div>${coverageFoot()}`;
  }

  function computeTransmission(certificates, work, includeSanad, limit) {
    const edges = new Map();
    const actorYears = new Map();
    const addEdge = (from, to, type, certificate) => {
      if (from === to) {
        return;
      }
      const key = `${from}|${to}|${type}`;
      if (!edges.has(key)) {
        edges.set(key, {from, to, type, certIds: new Set()});
      }
      edges.get(key).certIds.add(certificate.id);
    };

    for (const certificate of certificates) {
      if (work && certificate.title !== work) {
        continue;
      }
      const {teachers, hearers} = acpTeachersHearers(certificate);
      if (!teachers.length) {
        continue;
      }
      for (const teacher of teachers) {
        for (const hearer of hearers) {
          addEdge(teacher, hearer, "teach", certificate);
        }
      }

      if (includeSanad) {
        // The isnad is read in text order: teacher <- first sanad <- second sanad ...
        // An unidentified link breaks the chain instead of bridging it.
        const chain = certificate.mentions
          .filter((mention) => mention.roles.includes("sanad_al_musmi"))
          .sort((a, b) => a.start - b.start);
        let previous = teachers;
        for (const link of chain) {
          if (!link.acp) {
            previous = [];
            continue;
          }
          if (previous.length === 1 && previous[0] === link.acp) {
            continue;
          }
          for (const successor of previous) {
            addEdge(link.acp, successor, "sanad", certificate);
          }
          previous = [link.acp];
        }
      }

      if (certificate.primaryYear) {
        for (const personId of new Set([...teachers, ...hearers])) {
          if (!actorYears.has(personId)) {
            actorYears.set(personId, []);
          }
          actorYears.get(personId).push(certificate.primaryYear);
        }
      }
    }

    const weight = new Map();
    for (const edge of edges.values()) {
      const count = edge.certIds.size;
      weight.set(edge.from, (weight.get(edge.from) || 0) + count);
      weight.set(edge.to, (weight.get(edge.to) || 0) + count);
    }
    const ranked = Array.from(weight.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const kept = new Set(ranked.slice(0, limit).map(([personId]) => personId));
    const keptEdges = Array.from(edges.values()).filter((edge) => kept.has(edge.from) && kept.has(edge.to));

    const nodeMap = new Map();
    const forward = new Map();
    const backward = new Map();
    for (const edge of keptEdges) {
      for (const personId of [edge.from, edge.to]) {
        if (!nodeMap.has(personId)) {
          nodeMap.set(personId, {
            id: personId,
            label: acpShortName(personId),
            weight: weight.get(personId),
            teachOut: 0,
            teachIn: 0,
            sanadOut: 0,
            year: null,
            dated: "",
          });
          forward.set(personId, new Set());
          backward.set(personId, new Set());
        }
      }
      const count = edge.certIds.size;
      if (edge.type === "teach") {
        nodeMap.get(edge.from).teachOut += count;
        nodeMap.get(edge.to).teachIn += count;
      } else {
        nodeMap.get(edge.from).sanadOut += count;
      }
      forward.get(edge.from).add(edge.to);
      backward.get(edge.to).add(edge.from);
    }

    const nodes = Array.from(nodeMap.values());
    for (const node of nodes) {
      const years = actorYears.get(node.id);
      if (years && years.length) {
        node.year = median(years);
        node.dated = "median year of certificates as teacher or hearer";
      }
    }
    for (let pass = 0; pass < 12; pass += 1) {
      for (const node of nodes) {
        if (node.dated.startsWith("median")) {
          continue;
        }
        const record = acpRecord(node.id);
        if (record && record.death) {
          node.year = record.death - 10;
          node.dated = "ten years before death (authority)";
          continue;
        }
        const next = Array.from(forward.get(node.id))
          .map((personId) => nodeMap.get(personId).year)
          .filter(Number.isFinite);
        if (next.length) {
          node.year = Math.min(...next) - GENERATION_GAP;
          node.dated = "estimated: one generation before successor";
        }
      }
    }
    const datedYears = nodes.map((node) => node.year).filter(Number.isFinite);
    const fallback = datedYears.length ? Math.min(...datedYears) : 500;
    for (const node of nodes) {
      if (!Number.isFinite(node.year)) {
        const record = acpRecord(node.id);
        node.year = record && record.attestedFrom
          ? Math.round((record.attestedFrom + (record.attestedTo || record.attestedFrom)) / 2)
          : fallback;
        node.dated = record && record.attestedFrom ? "attested period (authority)" : "undated";
      }
    }

    const years = nodes.map((node) => node.year);
    return {
      nodes,
      edges: keptEdges,
      forward,
      backward,
      minYear: years.length ? Math.min(...years) : 0,
      maxYear: years.length ? Math.max(...years) : 0,
      dropped: Math.max(0, ranked.length - kept.size),
    };
  }

  function transmissionSvg(data, width) {
    const margin = {top: 34, right: 210, bottom: 14, left: 28};
    const laneHeight = 24;
    const plotWidth = Math.max(220, width - margin.left - margin.right);
    const minYear = data.minYear - 2;
    const maxYear = data.maxYear + 2;
    const span = Math.max(1, maxYear - minYear);
    const xOf = (year) => margin.left + ((year - minYear) / span) * plotWidth;

    const nodes = data.nodes.slice().sort((a, b) => a.year - b.year || b.weight - a.weight);
    const laneEnds = [];
    for (const node of nodes) {
      node.r = Math.min(11, 3.5 + Math.sqrt(node.teachOut));
      node.px = xOf(node.year);
      const labelWidth = Math.min(200, node.label.length * 6.1) + node.r + 10;
      let lane = laneEnds.findIndex((end) => end < node.px - node.r - 6);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(0);
      }
      laneEnds[lane] = node.px + labelWidth;
      node.py = margin.top + lane * laneHeight + laneHeight / 2;
    }
    const height = margin.top + laneEnds.length * laneHeight + margin.bottom;
    const nodeMap = new Map(nodes.map((node) => [node.id, node]));

    let grid = "";
    const step = yearStep(span, plotWidth);
    for (let year = Math.ceil(minYear / step) * step; year <= maxYear; year += step) {
      const x = xOf(year);
      grid += `<line x1="${x}" x2="${x}" y1="${margin.top - 8}" y2="${height - margin.bottom}" stroke="#ebe7dd"/>`;
      grid += `<text class="axis-label" x="${x}" y="${margin.top - 14}" text-anchor="middle">${year}</text>`;
    }
    grid += `<text class="axis-label" x="0" y="${margin.top - 14}">AH</text>`;

    const edgesSvg = data.edges.map((edge) => {
      const from = nodeMap.get(edge.from);
      const to = nodeMap.get(edge.to);
      const x1 = from.px + from.r;
      const y1 = from.py;
      const x2 = to.px - to.r - 2;
      const y2 = to.py;
      const dx = Math.max(30, Math.abs(x2 - x1) / 2);
      const count = edge.certIds.size;
      const sanad = edge.type === "sanad";
      const label = `${from.label} → ${to.label}`;
      const key = registerCertList(label, edge.certIds, sanad ? "Isnad link, read in text order." : "Teacher → hearer in the same certificate.");
      const tip = `${label}\n${sanad ? "Isnad link" : "Taught"} · ${count.toLocaleString()} certificate${count === 1 ? "" : "s"}\nClick to list them`;
      return `<path class="tx-edge${sanad ? " sanad" : ""}" data-from="${escapeAttr(from.id)}" data-to="${escapeAttr(to.id)}" d="M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}" stroke-width="${Math.min(4, 1 + Math.log2(count)).toFixed(2)}" marker-end="url(#tx-arrow${sanad ? "-sanad" : ""})" data-cert-list="${key}" data-tip="${escapeAttr(tip)}"/>`;
    }).join("");

    const nodesSvg = nodes.map((node) => {
      const kind = node.teachOut > 0 ? "teacher" : node.teachIn > 0 ? "hearer" : "other";
      const tip = acpTooltip(node.id, [
        node.teachOut ? `Taught: ${node.teachOut.toLocaleString()} teacher-hearer links` : "",
        node.teachIn ? `Heard: ${node.teachIn.toLocaleString()} teacher-hearer links` : "",
        node.sanadOut ? `In isnad: ${node.sanadOut.toLocaleString()} links` : "",
        `Placed at ${node.year} AH (${node.dated})`,
      ]);
      return `
        <g class="tx-node" data-acp="${escapeAttr(node.id)}" data-lineage="${escapeAttr(node.id)}" data-tip="${escapeAttr(tip)}" transform="translate(${node.px.toFixed(1)},${node.py})">
          <circle r="${node.r.toFixed(1)}" fill="${ROLE_GROUP_COLORS[kind]}" stroke="${SURFACE}" stroke-width="2"/>
          <text x="${(node.r + 4).toFixed(1)}" y="4">${svgText(node.label)}</text>
        </g>
      `;
    }).join("");

    return `
      <svg class="viz-svg tx-svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Transmission graph over time">
        <defs>
          <marker id="tx-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#5f5a50"/></marker>
          <marker id="tx-arrow-sanad" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#9a9386"/></marker>
        </defs>
        ${grid}
        <g>${edgesSvg}</g>
        <g>${nodesSvg}</g>
      </svg>
    `;
  }

  function highlightLineage(personId) {
    if (state.hoverLineage === personId) {
      return;
    }
    state.hoverLineage = personId;
    const svg = els.viewPane.querySelector(".tx-svg");
    if (!svg) {
      return;
    }
    if (!personId || !state.lineage) {
      svg.classList.remove("tx-focus");
      return;
    }

    const walk = (adjacency) => {
      const seen = new Set([personId]);
      const queue = [personId];
      while (queue.length) {
        const current = queue.shift();
        for (const next of adjacency.get(current) || []) {
          if (!seen.has(next)) {
            seen.add(next);
            queue.push(next);
          }
        }
      }
      return seen;
    };
    const down = walk(state.lineage.forward);
    const up = walk(state.lineage.backward);

    svg.classList.add("tx-focus");
    for (const node of svg.querySelectorAll(".tx-node")) {
      const id = node.getAttribute("data-acp");
      node.classList.toggle("on", down.has(id) || up.has(id));
    }
    for (const edge of svg.querySelectorAll(".tx-edge")) {
      const from = edge.getAttribute("data-from");
      const to = edge.getAttribute("data-to");
      edge.classList.toggle("on", (down.has(from) && down.has(to)) || (up.has(from) && up.has(to)));
    }
  }

  // ----- 3. People overview -----------------------------------------------------

  function renderPeopleView() {
    const scope = state.viewOptions.peopleScope;
    const stats = collectAcpStats(state.filteredCertificates);
    const people = [];
    let undated = 0;
    for (const entry of stats.values()) {
      const group = dominantGroup(entry.groups);
      if (scope !== "all" && group !== scope) {
        continue;
      }
      const record = acpRecord(entry.id);
      let from = null;
      let to = null;
      if (record && record.attestedFrom) {
        from = record.attestedFrom;
        to = record.attestedTo || from;
      } else if (entry.years.length) {
        from = Math.min(...entry.years);
        to = Math.max(...entry.years);
      }
      if (from === null) {
        undated += 1;
        continue;
      }
      people.push({
        id: entry.id,
        label: acpShortName(entry.id),
        from,
        to,
        x: (from + to) / 2,
        count: entry.certIds.length,
        groups: entry.groups,
        group,
      });
    }

    const head = viewHead(
      "Identified persons",
      "Each dot is an ACP person: placed at the middle of the period the authority file attests, raised by the number of certificates in the current selection (log scale), coloured by the role they hold most often. Hover for the attested period; click to open the person.",
      [optionSelect("peopleScope", "Role", [["all", "All roles"], ["teacher", "Mostly teacher"], ["hearer", "Mostly hearer"], ["other", "Mostly other roles"]])],
    );
    if (!people.length) {
      els.viewPane.innerHTML = head + emptyView("No identified persons in the current selection.") + coverageFoot();
      return;
    }

    const counts = {teacher: 0, hearer: 0, other: 0};
    people.forEach((person) => {
      counts[person.group] += 1;
    });
    const legend = legendHtml(ROLE_GROUPS
      .filter((group) => counts[group])
      .map((group) => ({label: `${ROLE_GROUP_LABELS[group]} · ${counts[group].toLocaleString()}`, color: ROLE_GROUP_COLORS[group]})));
    const caption = `<p class="view-caption">${people.length.toLocaleString()} persons${undated ? ` · ${undated.toLocaleString()} without any dating not shown` : ""}</p>`;

    const top = people.slice().sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, 40);
    const table = `
      <h3 class="view-subhead">Most frequent persons</h3>
      <div class="table-wrap">
        <table class="viz-table">
          <thead><tr><th>Person</th><th>ACP</th><th>Attested AH</th><th class="num">Certificates</th><th class="num">Teacher</th><th class="num">Hearer</th><th class="num">Other</th></tr></thead>
          <tbody>
            ${top.map((person) => `
              <tr>
                <td><button type="button" class="text-button" data-acp="${escapeAttr(person.id)}">${escapeHtml(person.label)}</button></td>
                <td>${escapeHtml(person.id)}</td>
                <td>${escapeHtml(formatRange(person.from, person.to))}</td>
                <td class="num">${person.count.toLocaleString()}</td>
                <td class="num">${person.groups.teacher.toLocaleString()}</td>
                <td class="num">${person.groups.hearer.toLocaleString()}</td>
                <td class="num">${person.groups.other.toLocaleString()}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;

    els.viewPane.innerHTML = `${head}${legend}${caption}<div class="viz-scroll">${peopleSvg(people, viewWidth())}</div>${table}${coverageFoot()}`;
  }

  function peopleSvg(people, width) {
    const height = 430;
    const margin = {top: 16, right: 28, bottom: 44, left: 58};
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;
    const minYear = Math.min(...people.map((person) => person.from)) - 5;
    const maxYear = Math.max(...people.map((person) => person.to)) + 5;
    const span = Math.max(1, maxYear - minYear);
    const maxCount = Math.max(2, ...people.map((person) => person.count));
    const xOf = (year) => margin.left + ((year - minYear) / span) * plotWidth;
    const yOf = (count) => margin.top + plotHeight - (Math.log(count) / Math.log(maxCount)) * (plotHeight - 8);
    const jitter = (id) => {
      let hash = 0;
      for (const char of id) {
        hash = (hash * 31 + char.charCodeAt(0)) % 997;
      }
      return (hash / 997 - 0.5) * 10;
    };

    let grid = "";
    for (const tick of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000]) {
      if (tick > maxCount) {
        break;
      }
      const y = yOf(tick);
      grid += `<line x1="${margin.left}" x2="${width - margin.right}" y1="${y}" y2="${y}" stroke="#ebe7dd"/>`;
      grid += `<text class="axis-label" x="${margin.left - 8}" y="${y + 4}" text-anchor="end">${tick}</text>`;
    }
    const step = yearStep(span, plotWidth);
    for (let year = Math.ceil(minYear / step) * step; year <= maxYear; year += step) {
      const x = xOf(year);
      grid += `<line x1="${x}" x2="${x}" y1="${margin.top}" y2="${height - margin.bottom}" stroke="#f1eee6"/>`;
      grid += `<text class="axis-label" x="${x}" y="${height - margin.bottom + 16}" text-anchor="middle">${year}</text>`;
    }
    grid += `<line x1="${margin.left}" x2="${width - margin.right}" y1="${height - margin.bottom}" y2="${height - margin.bottom}" stroke="#bdb7aa"/>`;
    grid += `<text class="axis-title" x="${margin.left + plotWidth / 2}" y="${height - 6}" text-anchor="middle">Middle of attested period (AH)</text>`;
    grid += `<text class="axis-title" transform="translate(14 ${margin.top + plotHeight / 2}) rotate(-90)" text-anchor="middle">Certificates (log scale)</text>`;

    const ordered = people.slice().sort((a, b) => a.count - b.count);
    const points = ordered.map((person) => {
      const cx = xOf(person.x);
      const cy = yOf(person.count) + (person.count === 1 ? jitter(person.id) : 0);
      person.cx = cx;
      person.cy = cy;
      const tip = acpTooltip(person.id, [
        `${person.count.toLocaleString()} certificates · teacher ${person.groups.teacher}, hearer ${person.groups.hearer}, other ${person.groups.other}`,
      ]);
      return `
        <g class="pp-point" data-acp="${escapeAttr(person.id)}" data-tip="${escapeAttr(tip)}" data-range="${xOf(person.from).toFixed(1)},${xOf(person.to).toFixed(1)},${cy.toFixed(1)}">
          <circle r="9" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" fill="transparent"/>
          <circle r="4.5" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" fill="${ROLE_GROUP_COLORS[person.group]}" stroke="${SURFACE}" stroke-width="1.5"/>
        </g>
      `;
    }).join("");

    const placed = [];
    const labels = people
      .slice()
      .sort((a, b) => b.count - a.count)
      .slice(0, 12)
      .map((person) => {
        const box = {x: person.cx + 7, y: person.cy - 10, w: person.label.length * 6.1, h: 14};
        if (box.x + box.w > width) {
          box.x = person.cx - 7 - box.w;
        }
        if (placed.some((other) => box.x < other.x + other.w && box.x + box.w > other.x && box.y < other.y + other.h && box.y + box.h > other.y)) {
          return "";
        }
        placed.push(box);
        return `<text class="pp-label" x="${box.x.toFixed(1)}" y="${(person.cy + 4).toFixed(1)}">${svgText(person.label)}</text>`;
      })
      .join("");

    return `
      <svg class="viz-svg pp-svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Identified persons by attested period and number of certificates">
        ${grid}
        <line id="ppRange" x1="0" x2="0" y1="0" y2="0" stroke="#202124" stroke-width="2" stroke-linecap="round" opacity="0"/>
        ${points}
        <g pointer-events="none">${labels}</g>
      </svg>
    `;
  }

  function showRange(element) {
    const line = els.viewPane.querySelector("#ppRange");
    if (!line) {
      return;
    }
    if (!element) {
      line.setAttribute("opacity", "0");
      return;
    }
    const [x1, x2, y] = element.getAttribute("data-range").split(",");
    line.setAttribute("x1", x1);
    line.setAttribute("x2", x2);
    line.setAttribute("y1", y);
    line.setAttribute("y2", y);
    line.setAttribute("opacity", "0.7");
  }

  // ----- 4. Teachers x works ----------------------------------------------------

  function renderMatrixView() {
    const cells = new Map();
    const teacherTotals = new Map();
    const workTotals = new Map();
    const workAuthors = new Map();
    for (const certificate of state.filteredCertificates) {
      const {teachers} = acpTeachersHearers(certificate);
      if (!teachers.length) {
        continue;
      }
      workTotals.set(certificate.title, (workTotals.get(certificate.title) || 0) + 1);
      if (certificate.author && !workAuthors.has(certificate.title)) {
        workAuthors.set(certificate.title, certificate.author);
      }
      for (const teacher of teachers) {
        teacherTotals.set(teacher, (teacherTotals.get(teacher) || 0) + 1);
        const key = `${certificate.title}|${teacher}`;
        if (!cells.has(key)) {
          cells.set(key, []);
        }
        cells.get(key).push(certificate.id);
      }
    }

    const head = viewHead(
      "Teachers × works",
      "Certificates in which an identified teacher (musmi) transmits a work. Rows are the works with the most identified teachers, columns the most active teachers. Click a cell for its certificates, a work to filter all views by it, a teacher to open the person.",
      [optionSelect("matrixSort", "Teacher order", [["count", "By number of certificates"], ["period", "By attested period"]])],
    );
    if (!teacherTotals.size) {
      els.viewPane.innerHTML = head + emptyView("No certificates with an identified teacher in the current selection.") + coverageFoot();
      return;
    }

    let teachers = Array.from(teacherTotals.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 30)
      .map(([personId]) => personId);
    if (state.viewOptions.matrixSort === "period") {
      const middle = (personId) => {
        const record = acpRecord(personId);
        return record && record.attestedFrom ? (record.attestedFrom + (record.attestedTo || record.attestedFrom)) / 2 : 99999;
      };
      teachers = teachers.sort((a, b) => middle(a) - middle(b));
    }
    const works = Array.from(workTotals.entries())
      .filter(([title]) => title !== UNTITLED_WORK)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 25)
      .map(([title]) => title);

    let maxCell = 1;
    for (const title of works) {
      for (const teacher of teachers) {
        maxCell = Math.max(maxCell, (cells.get(`${title}|${teacher}`) || []).length);
      }
    }
    const colorFor = (count) => {
      const level = Math.floor((Math.log(count) / Math.log(maxCell + 1)) * HEAT_RAMP.length);
      return HEAT_RAMP[Math.min(HEAT_RAMP.length - 1, level)];
    };

    const headerCells = teachers.map((teacher) => {
      const record = acpRecord(teacher);
      const tip = acpTooltip(teacher, [`Teaches in ${teacherTotals.get(teacher).toLocaleString()} certificates`]);
      return `<th class="col-head" scope="col"><button type="button" data-acp="${escapeAttr(teacher)}" data-tip="${escapeAttr(tip)}">${escapeHtml(acpShortName(teacher))}${record && record.attestedFrom && state.viewOptions.matrixSort === "period" ? ` · ${record.attestedFrom}` : ""}</button></th>`;
    }).join("");

    const rows = works.map((title) => {
      const author = workAuthors.get(title) || "";
      const rowCells = teachers.map((teacher) => {
        const certIds = cells.get(`${title}|${teacher}`);
        if (!certIds) {
          return `<td class="heat-empty"></td>`;
        }
        const key = registerCertList(`${acpShortName(teacher)} · ${title}`, certIds, "Certificates in which this teacher transmits this work.");
        const tip = `${title}\n${acpShortName(teacher)}\n${certIds.length.toLocaleString()} certificate${certIds.length === 1 ? "" : "s"}`;
        return `<td><button type="button" class="heat-cell" style="background:${colorFor(certIds.length)}" data-cert-list="${key}" data-tip="${escapeAttr(tip)}" aria-label="${escapeAttr(tip)}"></button></td>`;
      }).join("");
      return `
        <tr>
          <th class="row-head" scope="row"><button type="button" dir="rtl" data-search="${escapeAttr(title)}" data-tip="${escapeAttr(`${title}${author ? `\n${author}` : ""}\nClick to filter all views by this work`)}">${escapeHtml(title)}</button></th>
          ${rowCells}
          <td class="total">${workTotals.get(title).toLocaleString()}</td>
        </tr>
      `;
    }).join("");

    const ramp = `
      <div class="viz-legend ramp-legend">
        <span>Certificates per cell</span>
        <span class="ramp">1 ${HEAT_RAMP.map((color) => `<i style="background:${color}"></i>`).join("")} ${maxCell.toLocaleString()}</span>
        <span>Last column: certificates with any identified teacher</span>
      </div>
    `;

    els.viewPane.innerHTML = `
      ${head}
      ${ramp}
      <div class="heatmap-wrap">
        <table class="heatmap">
          <thead><tr><th class="corner"></th>${headerCells}<th class="total-head">Total</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      ${coverageFoot()}
    `;
  }

  // ----- 5. Study circles -------------------------------------------------------

  function renderCirclesView() {
    const minShared = state.viewOptions.circlesMin;
    const scopeRoles = state.viewOptions.circlesScope === "hearers" ? HEARER_ROLES : null;
    const personCerts = new Map();
    const pairs = new Map();

    for (const certificate of state.filteredCertificates) {
      const members = [];
      for (const [personId, roles] of certificate.acpRoles) {
        if (!scopeRoles || scopeRoles.some((role) => roles.has(role))) {
          members.push(personId);
        }
      }
      members.sort();
      for (const personId of members) {
        if (!personCerts.has(personId)) {
          personCerts.set(personId, new Set());
        }
        personCerts.get(personId).add(certificate.id);
      }
      for (let i = 0; i < members.length; i += 1) {
        for (let j = i + 1; j < members.length; j += 1) {
          const key = `${members[i]}|${members[j]}`;
          if (!pairs.has(key)) {
            pairs.set(key, {a: members[i], b: members[j], certIds: []});
          }
          pairs.get(key).certIds.push(certificate.id);
        }
      }
    }

    const strongPairs = Array.from(pairs.values()).filter((pair) => pair.certIds.length >= minShared);
    const adjacency = new Map();
    for (const pair of strongPairs) {
      if (!adjacency.has(pair.a)) {
        adjacency.set(pair.a, new Set());
      }
      if (!adjacency.has(pair.b)) {
        adjacency.set(pair.b, new Set());
      }
      adjacency.get(pair.a).add(pair.b);
      adjacency.get(pair.b).add(pair.a);
    }

    const circles = maximalCliques(adjacency, 3, 4000)
      .map((members) => {
        let together = null;
        for (const personId of members) {
          const certs = personCerts.get(personId);
          together = together ? new Set(Array.from(together).filter((id) => certs.has(id))) : new Set(certs);
        }
        return {members, certIds: Array.from(together || [])};
      })
      .filter((circle) => circle.certIds.length >= minShared)
      .sort((a, b) => b.members.length - a.members.length || b.certIds.length - a.certIds.length);

    const head = viewHead(
      "Study circles",
      `Identified persons who appear together again and again. A circle is a group in which every member shares at least ${minShared} certificates with every other and all of them appear together in at least ${minShared}. Recurring groups point to stable study circles or families.`,
      [
        optionSelect("circlesMin", "Together in at least", [[2, "2 certificates"], [3, "3 certificates"], [5, "5 certificates"], [10, "10 certificates"]]),
        optionSelect("circlesScope", "Count as present", [["hearers", "Hearers and readers"], ["any", "Any role"]]),
      ],
    );

    const describe = (certIds) => {
      const certificates = certIds.map(certificateById).filter(Boolean);
      const years = certificates.map((certificate) => certificate.primaryYear).filter(Boolean);
      const workCounts = new Map();
      for (const certificate of certificates) {
        workCounts.set(certificate.title, (workCounts.get(certificate.title) || 0) + 1);
      }
      const works = Array.from(workCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([title]) => title);
      return {
        years: years.length ? `${Math.min(...years)}–${Math.max(...years)} AH` : "undated",
        works,
        moreWorks: Math.max(0, workCounts.size - works.length),
      };
    };

    const shownCircles = circles.slice(0, 40);
    const circleCards = shownCircles.map((circle, index) => {
      const info = describe(circle.certIds);
      const key = registerCertList(`Study circle ${index + 1}`, circle.certIds, `${circle.members.map(acpShortName).join(", ")} — certificates in which all of them appear.`);
      return `
        <article class="circle-card">
          <header>
            <strong>${circle.members.length} persons</strong>
            <span>together in ${circle.certIds.length.toLocaleString()} certificates · ${escapeHtml(info.years)}</span>
          </header>
          <div class="chip-list">
            ${circle.members.map((personId) => `<button type="button" class="chip" data-acp="${escapeAttr(personId)}" data-tip="${escapeAttr(acpTooltip(personId))}">${escapeHtml(acpShortName(personId))}</button>`).join("")}
          </div>
          <p class="circle-works" dir="auto">${info.works.map(escapeHtml).join(" · ")}${info.moreWorks ? ` · +${info.moreWorks} more` : ""}</p>
          <button type="button" class="text-button" data-cert-list="${key}">Show certificates</button>
        </article>
      `;
    }).join("");

    const topPairs = strongPairs.sort((a, b) => b.certIds.length - a.certIds.length).slice(0, 40);
    const pairRows = topPairs.map((pair) => {
      const info = describe(pair.certIds);
      const key = registerCertList(`${acpShortName(pair.a)} & ${acpShortName(pair.b)}`, pair.certIds, "Certificates in which both appear.");
      return `
        <tr>
          <td><button type="button" class="text-button" data-acp="${escapeAttr(pair.a)}">${escapeHtml(acpShortName(pair.a))}</button></td>
          <td><button type="button" class="text-button" data-acp="${escapeAttr(pair.b)}">${escapeHtml(acpShortName(pair.b))}</button></td>
          <td class="num"><button type="button" class="text-button" data-cert-list="${key}">${pair.certIds.length.toLocaleString()}</button></td>
          <td>${escapeHtml(info.years)}</td>
          <td dir="auto">${escapeHtml(info.works[0] || "")}</td>
        </tr>
      `;
    }).join("");

    els.viewPane.innerHTML = `
      ${head}
      <p class="view-caption">${circles.length.toLocaleString()} circles of three or more · ${strongPairs.length.toLocaleString()} pairs together in at least ${minShared} certificates${circles.length > shownCircles.length ? ` · showing the ${shownCircles.length} largest circles` : ""}</p>
      ${circleCards ? `<div class="circle-grid">${circleCards}</div>` : emptyView("No circles of three or more persons at this threshold. Lower the threshold or include any role.")}
      <h3 class="view-subhead">Strongest pairs</h3>
      ${pairRows ? `
        <div class="table-wrap">
          <table class="viz-table">
            <thead><tr><th>Person</th><th>Person</th><th class="num">Together</th><th>Period</th><th>Most frequent work</th></tr></thead>
            <tbody>${pairRows}</tbody>
          </table>
        </div>
      ` : emptyView("No pairs at this threshold.")}
      ${coverageFoot()}
    `;
  }

  function maximalCliques(adjacency, minSize, cap) {
    const result = [];
    const intersect = (set, neighbors) => new Set(Array.from(set).filter((value) => neighbors.has(value)));
    const extend = (clique, candidates, excluded) => {
      if (result.length >= cap) {
        return;
      }
      if (!candidates.size && !excluded.size) {
        if (clique.length >= minSize) {
          result.push(clique);
        }
        return;
      }
      let pivot = null;
      let best = -1;
      for (const vertex of [...candidates, ...excluded]) {
        const neighbors = adjacency.get(vertex);
        let count = 0;
        for (const candidate of candidates) {
          if (neighbors.has(candidate)) {
            count += 1;
          }
        }
        if (count > best) {
          best = count;
          pivot = vertex;
        }
      }
      const pivotNeighbors = adjacency.get(pivot);
      for (const vertex of Array.from(candidates)) {
        if (pivotNeighbors.has(vertex)) {
          continue;
        }
        const neighbors = adjacency.get(vertex);
        extend([...clique, vertex], intersect(candidates, neighbors), intersect(excluded, neighbors));
        candidates.delete(vertex);
        excluded.add(vertex);
      }
    };
    extend([], new Set(adjacency.keys()), new Set());
    return result;
  }

  // ----- 6. Authority coverage --------------------------------------------------

  function renderCoverageView() {
    const byLibrary = new Map();
    const byWork = new Map();
    const byPeriod = new Map();
    const nameToAcp = new Map();
    const acpForms = new Map();
    const unresolved = new Map();
    let total = 0;
    let resolved = 0;

    const bump = (map, key, isResolved) => {
      if (!map.has(key)) {
        map.set(key, {key, total: 0, resolved: 0});
      }
      const row = map.get(key);
      row.total += 1;
      if (isResolved) {
        row.resolved += 1;
      }
    };

    for (const certificate of state.filteredCertificates) {
      const period = certificate.primaryYear ? Math.floor(certificate.primaryYear / 50) * 50 : null;
      for (const mention of certificate.mentions) {
        const isResolved = Boolean(mention.acp);
        total += 1;
        if (isResolved) {
          resolved += 1;
        }
        bump(byLibrary, certificate.library, isResolved);
        bump(byWork, certificate.title, isResolved);
        bump(byPeriod, period, isResolved);
        if (!mention.norm) {
          continue;
        }

        if (isResolved) {
          if (!nameToAcp.has(mention.norm)) {
            nameToAcp.set(mention.norm, {text: mention.text, acps: new Map()});
          }
          const entry = nameToAcp.get(mention.norm);
          entry.acps.set(mention.acp, (entry.acps.get(mention.acp) || 0) + 1);
          if (!acpForms.has(mention.acp)) {
            acpForms.set(mention.acp, new Map());
          }
          const forms = acpForms.get(mention.acp);
          if (!forms.has(mention.norm)) {
            forms.set(mention.norm, {text: mention.text, count: 0});
          }
          forms.get(mention.norm).count += 1;
        } else {
          if (!unresolved.has(mention.norm)) {
            unresolved.set(mention.norm, {norm: mention.norm, text: mention.text, count: 0, roles: new Map(), certIds: new Set()});
          }
          const entry = unresolved.get(mention.norm);
          entry.count += 1;
          entry.certIds.add(certificate.id);
          for (const role of mention.roles) {
            entry.roles.set(role, (entry.roles.get(role) || 0) + 1);
          }
        }
      }
    }

    const head = viewHead(
      "Authority coverage",
      "How much of the annotated person data is already linked to the ACP authority file, where the gaps are, and which names are the most promising candidates for the next identification round. Click a work to filter all views by it, a name to search for it.",
    );
    if (!total) {
      els.viewPane.innerHTML = head + emptyView("No person mentions in the current selection.");
      return;
    }

    let resolvable = 0;
    let resolvableNames = 0;
    for (const entry of unresolved.values()) {
      const linked = nameToAcp.get(entry.norm);
      if (linked && linked.acps.size === 1) {
        resolvable += entry.count;
        resolvableNames += 1;
      }
    }
    const homonyms = Array.from(nameToAcp.values())
      .filter((entry) => entry.acps.size > 1)
      .map((entry) => ({...entry, total: Array.from(entry.acps.values()).reduce((sum, value) => sum + value, 0)}))
      .sort((a, b) => b.acps.size - a.acps.size || b.total - a.total);
    const identifiedPersons = acpForms.size;

    const tiles = `
      <div class="stat-tiles">
        <div class="stat-tile"><strong>${percent(resolved, total)}%</strong><span>${resolved.toLocaleString()} of ${total.toLocaleString()} person mentions identified</span></div>
        <div class="stat-tile"><strong>${identifiedPersons.toLocaleString()}</strong><span>ACP persons in the selection</span></div>
        <div class="stat-tile"><strong>${resolvable.toLocaleString()}</strong><span>unidentified mentions whose exact name form is linked to exactly one person elsewhere (${resolvableNames.toLocaleString()} name forms)</span></div>
        <div class="stat-tile"><strong>${homonyms.length.toLocaleString()}</strong><span>name forms that refer to more than one ACP person</span></div>
      </div>
    `;

    const barRows = (rows, labelFor, searchFor) => rows.map((row) => {
      const share = percent(row.resolved, row.total);
      const label = labelFor(row.key);
      const tip = `${label}\n${row.resolved.toLocaleString()} of ${row.total.toLocaleString()} person mentions identified (${share}%)`;
      const search = searchFor ? searchFor(row.key) : "";
      return `
        <div class="cov-row" data-tip="${escapeAttr(tip)}">
          ${search
            ? `<button type="button" class="cov-label text-button" dir="auto" data-search="${escapeAttr(search)}">${escapeHtml(label)}</button>`
            : `<span class="cov-label" dir="auto">${escapeHtml(label)}</span>`}
          <span class="cov-bar"><i style="width:${share}%"></i></span>
          <span class="cov-value">${share}% <small>of ${row.total.toLocaleString()}</small></span>
        </div>
      `;
    }).join("");
    const topRows = (map) => Array.from(map.values()).sort((a, b) => b.total - a.total || String(a.key).localeCompare(String(b.key))).slice(0, 12);
    const periodRows = Array.from(byPeriod.values()).sort((a, b) => (a.key === null ? 1 : b.key === null ? -1 : a.key - b.key));

    const unresolvedRows = Array.from(unresolved.values())
      .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text))
      .slice(0, 40)
      .map((entry) => {
        const linked = nameToAcp.get(entry.norm);
        const roles = Array.from(entry.roles.entries()).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([role, count]) => `${role} ${count}`).join(", ");
        const key = registerCertList(entry.text, entry.certIds, "Certificates with this unidentified name form.");
        return `
          <tr class="${linked && linked.acps.size === 1 ? "resolvable" : ""}">
            <td dir="rtl"><button type="button" class="text-button" data-cert-list="${key}">${escapeHtml(entry.text)}</button></td>
            <td class="num">${entry.count.toLocaleString()}</td>
            <td>${escapeHtml(roles)}</td>
            <td>${linked ? Array.from(linked.acps.keys()).map((personId) => `<button type="button" class="chip" data-acp="${escapeAttr(personId)}" data-tip="${escapeAttr(acpTooltip(personId))}">${escapeHtml(acpShortName(personId))}</button>`).join("") : ""}</td>
          </tr>
        `;
      }).join("");

    const homonymRows = homonyms.slice(0, 30).map((entry) => `
      <tr>
        <td dir="rtl">${escapeHtml(entry.text)}</td>
        <td class="num">${entry.total.toLocaleString()}</td>
        <td>${Array.from(entry.acps.entries()).sort((a, b) => b[1] - a[1]).map(([personId, count]) => `<button type="button" class="chip" data-acp="${escapeAttr(personId)}" data-tip="${escapeAttr(acpTooltip(personId))}">${escapeHtml(acpShortName(personId))} · ${count}</button>`).join("")}</td>
      </tr>
    `).join("");

    const variantRows = Array.from(acpForms.entries())
      .filter(([, forms]) => forms.size > 1)
      .sort((a, b) => b[1].size - a[1].size)
      .slice(0, 25)
      .map(([personId, forms]) => {
        const samples = Array.from(forms.values()).sort((a, b) => b.count - a.count).slice(0, 3);
        return `
          <tr>
            <td><button type="button" class="text-button" data-acp="${escapeAttr(personId)}">${escapeHtml(acpShortName(personId))}</button></td>
            <td class="num">${forms.size.toLocaleString()}</td>
            <td dir="rtl">${samples.map((form) => escapeHtml(form.text)).join(" · ")}</td>
          </tr>
        `;
      }).join("");

    els.viewPane.innerHTML = `
      ${head}
      ${tiles}
      <div class="cov-grid">
        <section>
          <h3 class="view-subhead">By library</h3>
          ${barRows(topRows(byLibrary), (key) => key)}
        </section>
        <section>
          <h3 class="view-subhead">By work</h3>
          ${barRows(topRows(byWork), (key) => key, (key) => key)}
        </section>
        <section>
          <h3 class="view-subhead">By period</h3>
          ${barRows(periodRows, (key) => (key === null ? "Undated" : `${key}–${key + 49} AH`))}
        </section>
      </div>
      <h3 class="view-subhead">Most frequent unidentified names</h3>
      <p class="view-caption">Highlighted rows use a name form that is linked to exactly one ACP person elsewhere: likely quick wins. Names are compared without vowel signs and alif variants.</p>
      <div class="table-wrap">
        <table class="viz-table">
          <thead><tr><th>Name form</th><th class="num">Mentions</th><th>Roles</th><th>Same form identified as</th></tr></thead>
          <tbody>${unresolvedRows}</tbody>
        </table>
      </div>
      <div class="cov-grid two">
        <section>
          <h3 class="view-subhead">Same name, different persons</h3>
          ${homonymRows ? `<div class="table-wrap"><table class="viz-table"><thead><tr><th>Name form</th><th class="num">Mentions</th><th>ACP persons</th></tr></thead><tbody>${homonymRows}</tbody></table></div>` : emptyView("No name form refers to more than one person.")}
        </section>
        <section>
          <h3 class="view-subhead">Persons with the most name forms</h3>
          ${variantRows ? `<div class="table-wrap"><table class="viz-table"><thead><tr><th>Person</th><th class="num">Forms</th><th>Most frequent forms</th></tr></thead><tbody>${variantRows}</tbody></table></div>` : emptyView("No person with several name forms.")}
        </section>
      </div>
    `;
  }

  // ----- 2. Career chart (person detail) ----------------------------------------

  function careerLanes(roles) {
    const lanes = CAREER_LANES.filter((lane) => lane.roles && lane.roles.some((role) => roles.has(role)));
    if (!roles.size || Array.from(roles).some((role) => !KNOWN_CAREER_ROLES.has(role))) {
      lanes.push(CAREER_LANES[CAREER_LANES.length - 1]);
    }
    return lanes;
  }

  function renderCareerChart(entity, certificates, record) {
    const points = new Map();
    let undated = 0;
    for (const certificate of certificates) {
      const roles = certificate.personRoles.get(entity.id);
      if (!roles) {
        continue;
      }
      if (!certificate.primaryYear) {
        undated += 1;
        continue;
      }
      for (const lane of careerLanes(roles)) {
        const key = `${lane.key}|${certificate.primaryYear}`;
        if (!points.has(key)) {
          points.set(key, {lane, year: certificate.primaryYear, certIds: []});
        }
        points.get(key).certIds.push(certificate.id);
      }
    }
    if (!points.size) {
      return `<p>No dated certificates${undated ? ` (${undated} undated)` : ""}.</p>`;
    }

    const allPoints = Array.from(points.values());
    const lanes = CAREER_LANES.filter((lane) => allPoints.some((point) => point.lane === lane));
    const extra = record
      ? [record.attestedFrom, record.attestedTo, record.birth, record.death].filter(Number.isFinite)
      : [];
    const years = allPoints.map((point) => point.year);
    let minYear = Math.min(...years, ...extra);
    let maxYear = Math.max(...years, ...extra);
    const pad = Math.max(3, Math.round((maxYear - minYear) * 0.06));
    minYear -= pad;
    maxYear += pad;

    const width = 320;
    const laneHeight = 26;
    const left = 62;
    const right = 10;
    const top = 8;
    const plotBottom = top + lanes.length * laneHeight;
    const height = plotBottom + 22;
    const xOf = (year) => left + ((year - minYear) / Math.max(1, maxYear - minYear)) * (width - left - right);

    let svg = "";
    if (record && record.attestedFrom) {
      const x1 = xOf(record.attestedFrom);
      const x2 = xOf(record.attestedTo || record.attestedFrom);
      svg += `<rect x="${x1}" y="${top - 4}" width="${Math.max(2, x2 - x1)}" height="${plotBottom - top + 8}" rx="3" fill="#eeece5"><title>Attested period (authority): ${formatRange(record.attestedFrom, record.attestedTo)} AH</title></rect>`;
    }
    lanes.forEach((lane, index) => {
      const y = top + index * laneHeight + laneHeight / 2;
      svg += `<line x1="${left}" x2="${width - right}" y1="${y}" y2="${y}" stroke="#e2ded4"/>`;
      svg += `<text class="axis-label" x="${left - 8}" y="${y + 4}" text-anchor="end">${lane.label}</text>`;
    });
    for (const [value, label] of [[record && record.birth, "b."], [record && record.death, "d."]]) {
      if (Number.isFinite(value)) {
        const x = xOf(value);
        svg += `<line x1="${x}" x2="${x}" y1="${top - 4}" y2="${plotBottom + 4}" stroke="#666861" stroke-dasharray="3 3"/>`;
        svg += `<text class="axis-label" x="${x}" y="${plotBottom + 16}" text-anchor="middle">${label} ${value}</text>`;
      }
    }
    const ticks = [Math.ceil(minYear + pad), Math.floor(maxYear - pad)];
    if (ticks[1] - ticks[0] > 30) {
      ticks.splice(1, 0, Math.round((ticks[0] + ticks[1]) / 2));
    }
    const lifeLabels = [record && record.birth, record && record.death].filter(Number.isFinite).map(xOf);
    for (const tick of ticks) {
      const x = xOf(tick);
      if (lifeLabels.some((lx) => Math.abs(lx - x) < 34)) {
        continue;
      }
      svg += `<text class="axis-label" x="${x}" y="${plotBottom + 16}" text-anchor="middle">${tick}</text>`;
    }

    const flagged = [];
    for (const point of allPoints) {
      const laneIndex = lanes.indexOf(point.lane);
      const cy = top + laneIndex * laneHeight + laneHeight / 2;
      const actor = point.lane.key !== "isnad";
      const outsideAttested = record && record.attestedFrom
        && (point.year < record.attestedFrom || point.year > (record.attestedTo || record.attestedFrom));
      const outsideLife = record && ((record.death && point.year > record.death) || (record.birth && point.year < record.birth));
      const flag = actor && (outsideAttested || outsideLife);
      if (flag) {
        flagged.push(...point.certIds);
      }
      const r = 3.5 + Math.min(4, Math.sqrt(point.certIds.length) - 1);
      const title = `${point.lane.label} · ${point.year} AH · ${point.certIds.length} certificate${point.certIds.length === 1 ? "" : "s"}${flag ? " · outside attested period" : ""}`;
      svg += `<circle class="career-dot" cx="${xOf(point.year).toFixed(1)}" cy="${cy}" r="${r.toFixed(1)}" fill="${ROLE_GROUP_COLORS[point.lane.group]}" stroke="${flag ? "#202124" : SURFACE}" stroke-width="${flag ? 2 : 1.5}" data-certificate-id="${point.certIds[0]}"><title>${escapeHtml(title)}</title></circle>`;
    }

    const flaggedCertificates = Array.from(new Set(flagged)).map(certificateById).filter(Boolean);
    return `
      <svg class="career-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Career: roles of this person by year">${svg}</svg>
      <p class="career-note">${record && record.attestedFrom ? "Shaded: attested period in the authority file. " : ""}Dot size grows with the number of certificates; click a dot to open one.${undated ? ` ${undated} undated certificate${undated === 1 ? "" : "s"} not shown.` : ""}</p>
      ${flaggedCertificates.length ? `
        <p class="flag">⚠ ${flaggedCertificates.length} certificate${flaggedCertificates.length === 1 ? "" : "s"} outside the attested period or life dates. Check the identification or the dating.</p>
        ${renderCertificateList(flaggedCertificates.slice(0, 10))}
      ` : ""}
    `;
  }

  function normalizeArabicName(value) {
    return String(value || "")
      .replace(/\[\.\.\.\]/g, " ")
      .replace(/[ً-ٰٟـ]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function makeEntity(type, text) {
    const label = normalizeLabel(text);
    return {
      id: `${type}:${label}`,
      type,
      label,
    };
  }

  function makeAuthorityEntity(personId) {
    const record = state.authority.persons[personId] || {};
    return {
      id: `person:${personId}`,
      type: "person",
      label: normalizeLabel(record.label) || personId,
      acp: personId,
      searchLabel: [personId, record.translit, record.ar].filter(Boolean).join(" "),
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
