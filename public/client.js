import { Coordinator } from '/core/Coordinator.js';
import { fnv1a } from '/core/HashRing.js';

// ==========================================================================
// Global Variables & Configuration
// ==========================================================================
let coordinator = null;
let activeConfig = {
  vnodes: 10,
  replicas: 2,
  cacheCapacity: 3
};

// Track all known keys to show in the consistent hashing allocation table
const knownKeys = new Set([
  'user:101',
  'user:102',
  'user:103',
  'user:104',
  'user:105',
  'user:106'
]);

let lastOperation = null; // { type: 'GET'|'PUT', key: string, hash: number, result: any, trace: string[], success: boolean, source: string, primary: string, replicas: string[] }

// Dynamic node colors map
const nodeColors = {
  'Node-1': { main: '#06b6d4', dark: '#0891b2', glow: 'rgba(6, 182, 212, 0.4)' },
  'Node-2': { main: '#a855f7', dark: '#7e22ce', glow: 'rgba(168, 85, 247, 0.4)' },
  'Node-3': { main: '#10b981', dark: '#059669', glow: 'rgba(16, 185, 129, 0.4)' },
  'Node-4': { main: '#fb7185', dark: '#e11d48', glow: 'rgba(251, 113, 133, 0.4)' },
  'Node-5': { main: '#f59e0b', dark: '#d97706', glow: 'rgba(245, 158, 11, 0.4)' },
  'Node-6': { main: '#ec4899', dark: '#db2777', glow: 'rgba(236, 72, 153, 0.4)' }
};

function getNodeColor(nodeName) {
  if (nodeColors[nodeName]) return nodeColors[nodeName];
  // Deterministic color generation for custom nodes
  const hash = fnv1a(nodeName);
  const hue = hash % 360;
  return {
    main: `hsl(${hue}, 85%, 60%)`,
    dark: `hsl(${hue}, 85%, 45%)`,
    glow: `hsla(${hue}, 85%, 60%, 0.3)`
  };
}

// ==========================================================================
// Terminal & Log Utility
// ==========================================================================
const terminal = document.getElementById('terminal-log');

function logEvent(type, message) {
  const entry = document.createElement('div');
  entry.className = `log-entry ${type.toLowerCase()}`;
  
  const timestamp = new Date().toLocaleTimeString();
  entry.innerText = `[${timestamp}] [${type.toUpperCase()}] ${message}`;
  
  terminal.appendChild(entry);
  terminal.scrollTop = terminal.scrollHeight;
}

// ==========================================================================
// Core UI Update Helpers
// ==========================================================================
function updateUI() {
  const nodesState = coordinator.getNodesState();
  const cacheStats = coordinator.cache.getStats();

  // 1. Header counts
  document.getElementById('stat-active-nodes').innerText = nodesState.filter(n => n.status === 'healthy').length;
  
  // Total unique keys actually stored in nodes
  const storedKeys = new Set();
  nodesState.forEach(node => {
    node.keys.forEach(k => storedKeys.add(k));
  });
  document.getElementById('stat-total-keys').innerText = storedKeys.size;

  // 2. Cache Panel Updates
  document.getElementById('cache-hit-rate').innerText = `${cacheStats.hitRate}%`;
  document.getElementById('cache-hits-misses').innerText = `${cacheStats.hits} / ${cacheStats.misses}`;
  document.getElementById('cache-capacity-val').innerText = `${cacheStats.size} / ${cacheStats.capacity}`;

  const cacheList = document.getElementById('cache-entries-list');
  cacheList.innerHTML = '';
  if (cacheStats.entries.length === 0) {
    cacheList.innerHTML = '<p class="empty-msg">Cache is currently empty.</p>';
  } else {
    // Render cache entries MRU (Most Recently Used) first
    const reversed = [...cacheStats.entries].reverse();
    reversed.forEach(([key, val]) => {
      const badge = document.createElement('span');
      badge.className = 'cache-entry-badge';
      badge.innerText = `${key}: ${JSON.stringify(val)}`;
      cacheList.appendChild(badge);
    });
  }

  // 3. Node Storage Details Update (Center/Right Panel)
  const storageContainer = document.getElementById('nodes-storage-container');
  storageContainer.innerHTML = '';
  if (nodesState.length === 0) {
    storageContainer.innerHTML = '<p class="empty-msg">No active nodes.</p>';
  } else {
    nodesState.forEach(node => {
      const card = document.createElement('div');
      card.className = `node-storage-card`;
      
      const nodeColor = getNodeColor(node.name);
      card.style.borderLeft = `4px solid ${node.status === 'healthy' ? nodeColor.main : '#f43f5e'}`;

      const keyBadges = node.keys.map(k => `<span class="storage-key-badge">${k}</span>`).join('');

      card.innerHTML = `
        <div class="storage-card-header">
          <span style="color: ${node.status === 'healthy' ? nodeColor.main : '#f43f5e'}; font-weight: 600;">
            ${node.name} (${node.status.toUpperCase()})
          </span>
          <span>${node.keys.length} keys</span>
        </div>
        <div class="storage-keys-list">
          ${node.keys.length === 0 ? '<span class="empty-msg" style="font-size: 0.75rem;">Empty storage</span>' : keyBadges}
        </div>
      `;
      storageContainer.appendChild(card);
    });
  }

  // 4. Node Status Checkboxes/Toggles Panel
  const togglesContainer = document.getElementById('nodes-list-toggles');
  togglesContainer.innerHTML = '';
  nodesState.forEach(node => {
    const item = document.createElement('div');
    item.className = 'node-toggle-item';

    const color = getNodeColor(node.name);

    item.innerHTML = `
      <div class="node-name-badge">
        <span class="node-status-dot ${node.status}" style="background-color: ${node.status === 'healthy' ? color.main : '#f43f5e'}"></span>
        <span>${node.name}</span>
      </div>
      <div>
        <button class="btn ${node.status === 'healthy' ? 'btn-danger' : 'btn-secondary'} btn-xs btn-toggle-health" data-node="${node.name}">
          ${node.status === 'healthy' ? 'Simulate Fail' : 'Recover'}
        </button>
      </div>
    `;
    togglesContainer.appendChild(item);
  });

  // Attach click handlers to toggles
  document.querySelectorAll('.btn-toggle-health').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const nodeName = e.currentTarget.getAttribute('data-node');
      const node = coordinator.nodes.get(nodeName);
      if (node.status === 'healthy') {
        coordinator.failNode(nodeName);
        logEvent('SYSTEM', `Simulated failure on node "${nodeName}".`);
      } else {
        coordinator.recoverNode(nodeName);
        logEvent('SYSTEM', `Recovered node "${nodeName}". Storage is online.`);
      }
      updateUI();
    });
  });

  // 5. Render Key Allocation Map (Consistent Hashing Table)
  const mappingBody = document.getElementById('keys-mapping-body');
  mappingBody.innerHTML = '';
  
  // Sort known keys
  const sortedKeys = Array.from(knownKeys).sort();
  sortedKeys.forEach(key => {
    const hash = fnv1a(key);
    
    // Resolve location mapping dynamically from coordinator ring
    const targetNodes = coordinator.ring.getNodesForKey(key, activeConfig.replicas);
    const primaryNode = targetNodes[0] || 'None';
    const replicas = targetNodes.slice(1);
    
    // Check if key is actually stored in primary/replicas
    const locations = [];
    nodesState.forEach(node => {
      if (node.keys.includes(key)) {
        locations.push(`${node.name} (${node.status === 'healthy' ? 'online' : 'offline'})`);
      }
    });

    const isCached = coordinator.cache.cache.has(key);
    
    // Location status cell text
    let statusText = '';
    if (isCached) {
      statusText += '<span class="status-tag cached">In Cache</span> ';
    }
    if (locations.length > 0) {
      statusText += `<span class="status-tag stored">Stored (${locations.length} nodes)</span>`;
    } else {
      statusText += '<span class="status-tag unwritten">Not Written</span>';
    }

    const tr = document.createElement('tr');
    
    // Create badges for replica list
    const replicasBadges = replicas.length > 0 
      ? replicas.map(r => `<span class="replica-badge">${r}</span>`).join(' ')
      : '<span class="text-muted">None</span>';

    const pColor = getNodeColor(primaryNode).main;

    tr.innerHTML = `
      <td class="font-mono"><strong>${key}</strong></td>
      <td class="font-mono text-muted" style="font-size: 0.75rem;">${hash}</td>
      <td><span class="primary-node-badge" style="border-left: 3px solid ${pColor}; padding-left: 6px;">${primaryNode}</span></td>
      <td>${replicasBadges}</td>
      <td>${statusText}</td>
    `;
    
    mappingBody.appendChild(tr);
  });

  // 6. Render Live Request Route Visualizer
  renderRouteVisualizer();
}

function renderRouteVisualizer() {
  const container = document.getElementById('route-visualizer');
  container.innerHTML = '';

  if (!lastOperation) {
    container.innerHTML = '<p class="empty-msg">Perform a GET or PUT operation to view real-time request routing step-by-step.</p>';
    return;
  }

  const wrapper = document.createElement('div');
  wrapper.className = 'route-wrapper';

  // Head Title of trace
  const timeStr = new Date(lastOperation.timestamp).toLocaleTimeString();
  const title = document.createElement('div');
  title.className = 'route-header-title';
  title.innerHTML = `Operation: <span class="op-type-badge ${lastOperation.type.toLowerCase()}">${lastOperation.type}</span> <strong>${lastOperation.key}</strong> at ${timeStr}`;
  wrapper.appendChild(title);

  // Steps array
  const steps = [];

  // Step 1: Client Request
  steps.push({
    title: 'Client Request',
    desc: lastOperation.type === 'PUT' 
      ? `PUT: Assign "${lastOperation.key}" ➔ ${JSON.stringify(lastOperation.value)}`
      : `GET: Query "${lastOperation.key}"`,
    status: 'active'
  });

  // Step 2: Client-side LRU Cache Lookup (Transparency Shield)
  const isGet = lastOperation.type === 'GET';
  const isCacheHit = lastOperation.cacheHit;
  
  if (isGet) {
    steps.push({
      title: 'Edge Cache Lookup',
      desc: isCacheHit 
        ? `Cache HIT! Value retrieved instantly: ${JSON.stringify(lastOperation.result)}`
        : 'Cache MISS. Querying consistent hashing ring...',
      status: isCacheHit ? 'success' : 'neutral'
    });
  } else {
    // PUT writes to Cache + Replicates to storage nodes
    steps.push({
      title: 'Write-Through Cache',
      desc: `Cache updated with value: ${JSON.stringify(lastOperation.value)}`,
      status: 'neutral'
    });
  }

  // Step 3: Consistent Hashing Ring Resolution (Only on cache miss or PUT)
  if (!isGet || !isCacheHit) {
    const keyHash = fnv1a(lastOperation.key);
    const targetNodes = coordinator.ring.getNodesForKey(lastOperation.key, activeConfig.replicas);
    steps.push({
      title: 'Consistent Hashing Ring',
      desc: `Hash(key) = ${keyHash}. Dynamically resolved targets: ${targetNodes.join(', ')}`,
      status: 'neutral'
    });

    // Step 4: Storage Nodes Replicated Writes / Fallback Reads
    if (lastOperation.type === 'PUT') {
      const successNodes = lastOperation.writtenTo || [];
      const failedNodes = lastOperation.failedTo || [];
      
      let desc = `Replicating to targets. `;
      if (successNodes.length > 0) {
        desc += `Successfully written to: [${successNodes.join(', ')}]. `;
      }
      if (failedNodes.length > 0) {
        desc += `Failed to write to (Offline): [${failedNodes.join(', ')}].`;
      }
      
      steps.push({
        title: 'Cluster Replicated Write',
        desc: desc,
        status: successNodes.length > 0 ? 'success' : 'error'
      });
    } else {
      // GET request mapping
      const traceSteps = lastOperation.trace || [];
      // Parse trace steps to describe primary and replica fallback
      const fallbacks = traceSteps.filter(s => s.includes('Querying Node') || s.includes('offline'));
      
      let desc = '';
      if (lastOperation.result !== null) {
        desc = `Retrieved from <strong>${lastOperation.source}</strong>. Trace: ${fallbacks.join(' ➔ ')}`;
      } else {
        desc = `Key not found on any active node. Trace: ${fallbacks.join(' ➔ ')}`;
      }

      steps.push({
        title: 'Distributed Read Lookup',
        desc: desc,
        status: lastOperation.result !== null ? 'success' : 'error'
      });
    }
  }

  // Render HTML steps
  steps.forEach((step, idx) => {
    const stepDiv = document.createElement('div');
    stepDiv.className = `route-step ${step.status}`;

    stepDiv.innerHTML = `
      <div class="step-num">${idx + 1}</div>
      <div class="step-content">
        <div class="step-title">${step.title}</div>
        <div class="step-desc">${step.desc}</div>
      </div>
    `;

    wrapper.appendChild(stepDiv);

    // Add connect arrow if not last step
    if (idx < steps.length - 1) {
      const arrow = document.createElement('div');
      arrow.className = 'step-arrow';
      arrow.innerHTML = '↓';
      wrapper.appendChild(arrow);
    }
  });

  container.appendChild(wrapper);
}

// ==========================================================================
// Initialization
// ==========================================================================
function initializeCluster() {
  const vnodesInput = parseInt(document.getElementById('input-vnodes').value) || 10;
  const replicasInput = parseInt(document.getElementById('input-replicas').value) || 2;

  activeConfig.vnodes = vnodesInput;
  activeConfig.replicas = replicasInput;

  coordinator = new Coordinator(
    activeConfig.vnodes,
    activeConfig.replicas,
    activeConfig.cacheCapacity
  );

  // Initialize with 3 default physical nodes
  coordinator.addNode('Node-1');
  coordinator.addNode('Node-2');
  coordinator.addNode('Node-3');

  // Clear last operation
  lastOperation = null;

  logEvent('SYSTEM', `Cluster re-initialized. Config: Virtual Nodes/Node = ${vnodesInput}, Replication Factor (R) = ${replicasInput}.`);
  logEvent('SYSTEM', `Joined Node-1, Node-2, Node-3 default nodes.`);
  
  updateUI();
}

// ==========================================================================
// Button Action Triggers & Client logic
// ==========================================================================

// Config Apply
document.getElementById('btn-apply-config').addEventListener('click', () => {
  initializeCluster();
});

// Write PUT operation
document.getElementById('btn-put').addEventListener('click', () => {
  const key = document.getElementById('input-key').value.trim();
  const valString = document.getElementById('input-val').value.trim();

  if (!key) {
    alert('Please enter a key.');
    return;
  }

  knownKeys.add(key);

  let valObj;
  try {
    valObj = JSON.parse(valString);
  } catch (e) {
    // If not valid JSON, treat as string
    valObj = valString ? { value: valString } : { value: 'null' };
  }

  try {
    const res = coordinator.put(key, valObj);
    logEvent('PUT', `Key: "${key}" -> Primary: ${res.primary} | Replicas: [${res.replicas.join(', ')}] | Stored successfully.`);
    if (res.failedTo.length > 0) {
      logEvent('ERROR', `Replica write failed for nodes: [${res.failedTo.join(', ')}] (Node offline)`);
    }

    // Save for routing visualization
    lastOperation = {
      type: 'PUT',
      key,
      value: valObj,
      timestamp: Date.now(),
      cacheHit: false,
      primary: res.primary,
      replicas: res.replicas,
      writtenTo: res.writtenTo,
      failedTo: res.failedTo
    };

    updateUI();
  } catch (err) {
    logEvent('ERROR', `PUT failed: ${err.message}`);
  }
});

// Read GET operation
document.getElementById('btn-get').addEventListener('click', () => {
  const key = document.getElementById('input-key').value.trim();
  if (!key) {
    alert('Please enter a key.');
    return;
  }

  knownKeys.add(key);

  try {
    const res = coordinator.get(key);
    
    // Log traces to terminal
    res.trace.forEach(step => {
      if (step.includes('HIT')) {
        logEvent('HIT', `GET "${key}" -> ${step}`);
      } else if (step.includes('MISS')) {
        logEvent('MISS', `GET "${key}" -> ${step}`);
      } else if (step.includes('offline') || step.includes('failed')) {
        logEvent('ERROR', `GET "${key}" -> ${step}`);
      } else {
        logEvent('GET', `GET "${key}" -> ${step}`);
      }
    });

    const isHit = res.trace.some(s => s.includes('HIT'));

    if (res.value !== null) {
      logEvent('GET', `Result retrieved: ${JSON.stringify(res.value)} (source: ${res.source})`);
    } else {
      logEvent('ERROR', `Key "${key}" not found in cluster.`);
    }

    const resolvedTargets = coordinator.ring.getNodesForKey(key, activeConfig.replicas);

    // Save for routing visualization
    lastOperation = {
      type: 'GET',
      key,
      value: null,
      timestamp: Date.now(),
      cacheHit: isHit,
      result: res.value,
      source: res.source,
      trace: res.trace,
      primary: resolvedTargets[0],
      replicas: resolvedTargets.slice(1)
    };

    updateUI();
  } catch (err) {
    logEvent('ERROR', `GET failed: ${err.message}`);
  }
});

// Add custom physical node
document.getElementById('btn-add-node').addEventListener('click', () => {
  const nodeName = document.getElementById('input-node-name').value.trim();
  if (!nodeName) {
    alert('Please enter a node name.');
    return;
  }

  if (coordinator.nodes.has(nodeName)) {
    alert(`Node ${nodeName} is already part of the cluster.`);
    return;
  }

  const migrations = coordinator.addNode(nodeName);
  logEvent('SYSTEM', `Node "${nodeName}" joined cluster successfully.`);
  
  if (migrations.length > 0) {
    logEvent('MIGRATION', `Consistent hashing trigger: rebalancing complete.`);
    migrations.forEach(m => {
      logEvent('MIGRATION', `Moved key "${m.key}" from primary node ${m.from} to new node ${m.to}`);
    });
  } else {
    logEvent('MIGRATION', 'No data keys needed to be migrated (consistent hash ring property: minimal data movement!).');
  }

  updateUI();
  document.getElementById('input-node-name').value = '';
});

// Remove physical node
document.getElementById('btn-remove-node').addEventListener('click', () => {
  const nodeName = document.getElementById('input-node-name').value.trim();
  if (!nodeName) {
    alert('Please enter the node name to remove.');
    return;
  }

  if (!coordinator.nodes.has(nodeName)) {
    alert(`Node "${nodeName}" is not in the cluster.`);
    return;
  }

  const migrations = coordinator.removeNode(nodeName);
  logEvent('SYSTEM', `Node "${nodeName}" left the cluster.`);

  if (migrations.length > 0) {
    logEvent('MIGRATION', `Consistent hashing rebalanced. keys reallocated.`);
    migrations.forEach(m => {
      logEvent('MIGRATION', `Moved key "${m.key}" from leaving node ${m.from} to ${m.to}`);
    });
  } else {
    logEvent('MIGRATION', 'No keys migrated.');
  }

  updateUI();
  document.getElementById('input-node-name').value = '';
});

// Seed data button click listeners
document.querySelectorAll('.seed-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    const key = e.target.getAttribute('data-key');
    const val = e.target.getAttribute('data-val');

    document.getElementById('input-key').value = key;
    document.getElementById('input-val').value = val;

    logEvent('SYSTEM', `Seeding single key parameters: PUT "${key}"`);
    // Programmatically fire put button click
    document.getElementById('btn-put').click();
  });
});

// Seed all 6 experimental data keys
document.getElementById('btn-seed-all').addEventListener('click', () => {
  const seeds = [
    { key: 'user:101', val: { name: 'Alice' } },
    { key: 'user:102', val: { name: 'Bob' } },
    { key: 'user:103', val: { name: 'Charlie' } },
    { key: 'user:104', val: { name: 'Diana' } },
    { key: 'user:105', val: { name: 'Eve' } },
    { key: 'user:106', val: { name: 'Frank' } }
  ];

  logEvent('SYSTEM', 'Seeding all 6 experimental key-value pairs into cluster...');
  
  seeds.forEach(s => {
    try {
      const res = coordinator.put(s.key, s.val);
      logEvent('PUT', `[SEED-ALL] Key: "${s.key}" -> Primary: ${res.primary} | Replicas: [${res.replicas.join(', ')}]`);
    } catch (err) {
      logEvent('ERROR', `Seed error for "${s.key}": ${err.message}`);
    }
  });

  updateUI();
});

// Clear console logger
document.getElementById('btn-clear-logs').addEventListener('click', () => {
  terminal.innerHTML = '';
  logEvent('SYSTEM', 'Terminal console cleared.');
});

// ==========================================================================
// Start Lifecycle
// ==========================================================================
initializeCluster();
