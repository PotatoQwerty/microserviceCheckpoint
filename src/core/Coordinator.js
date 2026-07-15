import { HashRing } from './HashRing.js';
import { LRUCache } from './LRUCache.js';
import { StorageNode } from './StorageNode.js';

export class Coordinator {
  /**
   * @param {number} virtualNodes Number of virtual nodes per physical node
   * @param {number} replicationFactor Number of nodes to store each key (N)
   * @param {number} cacheCapacity Maximum items in LRU Cache
   */
  constructor(virtualNodes = 3, replicationFactor = 2, cacheCapacity = 3) {
    this.ring = new HashRing(virtualNodes);
    this.nodes = new Map(); // nodeName -> StorageNode
    this.cache = new LRUCache(cacheCapacity);
    this.replicationFactor = replicationFactor;
  }

  /**
   * Adds a new storage node to the cluster and rebalances keys.
   * @param {string} nodeName 
   * @returns {Array<{key: string, from: string, to: string}>} Migration logs
   */
  addNode(nodeName) {
    if (this.nodes.has(nodeName)) return [];
    
    const node = new StorageNode(nodeName);
    this.nodes.set(nodeName, node);
    this.ring.addNode(nodeName);
    
    // Redistribute keys to reflect the new ring topology
    return this.rebalance();
  }

  /**
   * Removes a node from the cluster and rebalances keys.
   * @param {string} nodeName 
   * @returns {Array<{key: string, from: string, to: string}>} Migration logs
   */
  removeNode(nodeName) {
    if (!this.nodes.has(nodeName)) return [];
    
    this.ring.removeNode(nodeName);
    this.nodes.delete(nodeName);
    
    // Clear coordinator cache as the topology has changed
    this.cache.clear();

    // Redistribute keys
    return this.rebalance();
  }

  /**
   * Simulates node crashing/offline.
   * @param {string} nodeName 
   */
  failNode(nodeName) {
    const node = this.nodes.get(nodeName);
    if (node) {
      node.fail();
      // Keep it in the ring but make it throw errors on access
    }
  }

  /**
   * Recovers a node from failed state.
   * @param {string} nodeName 
   */
  recoverNode(nodeName) {
    const node = this.nodes.get(nodeName);
    if (node) {
      node.recover();
    }
  }

  /**
   * Writes a key-value pair to the cluster.
   * Hides complexity (transparency) - checks cache and replicates writes.
   * @param {string} key 
   * @param {any} value 
   */
  put(key, value) {
    // 1. Write to Client-side LRU Cache
    this.cache.put(key, value);

    // 2. Identify target nodes from the consistent hashing ring
    const targets = this.ring.getNodesForKey(key, this.replicationFactor);
    if (targets.length === 0) {
      throw new Error('Write failed: No nodes available in the cluster.');
    }

    const successNodes = [];
    const failedNodes = [];

    // 3. Write to primary node and replicas
    for (const targetName of targets) {
      const node = this.nodes.get(targetName);
      if (node) {
        try {
          node.put(key, value);
          successNodes.push(targetName);
        } catch (e) {
          failedNodes.push(targetName);
        }
      }
    }

    // Write fails only if all replicas and primary are offline
    if (successNodes.length === 0) {
      throw new Error(`Write failed: All replica nodes [${targets.join(', ')}] are offline.`);
    }

    return {
      key,
      value,
      primary: targets[0],
      replicas: targets.slice(1),
      writtenTo: successNodes,
      failedTo: failedNodes,
      cached: true
    };
  }

  /**
   * Retrieves a key's value from the cluster.
   * Hides complexity (transparency) - checks cache first, then falls back to replicas on node failure.
   * @param {string} key 
   */
  get(key) {
    // 1. Check cache first (Transparency layer)
    const cachedValue = this.cache.get(key);
    if (cachedValue !== null) {
      return {
        key,
        value: cachedValue,
        source: 'cache',
        trace: ['Cache HIT']
      };
    }

    // 2. Cache miss -> retrieve from the cluster
    const targets = this.ring.getNodesForKey(key, this.replicationFactor);
    if (targets.length === 0) {
      throw new Error('Read failed: No nodes available in the cluster.');
    }

    const trace = ['Cache MISS'];
    let value = null;
    let foundSource = null;

    // Try primary, then fall back to replicas clockwise
    for (const targetName of targets) {
      const node = this.nodes.get(targetName);
      if (node) {
        try {
          trace.push(`Querying Node [${targetName}]`);
          const val = node.get(key);
          if (val !== undefined) {
            value = val;
            foundSource = targetName;
            trace.push(`Key found on Node [${targetName}]`);
            
            // Populate cache for subsequent requests
            this.cache.put(key, value);
            break;
          } else {
            trace.push(`Key not found on Node [${targetName}]`);
          }
        } catch (e) {
          trace.push(`Node [${targetName}] offline: ${e.message}`);
        }
      }
    }

    return {
      key,
      value: value,
      source: foundSource || 'none',
      trace
    };
  }

  /**
   * Rebalances and redistributes all keys currently stored in the cluster.
   * Compares the original mapping to the new mapping and returns migrations list.
   * @returns {Array<{key: string, from: string, to: string}>}
   */
  rebalance() {
    const migrations = [];
    
    // 1. Collect all stored data keys & values in the cluster
    const allData = new Map();
    for (const [nodeName, node] of this.nodes.entries()) {
      for (const [k, v] of node.getEntries()) {
        allData.set(k, v);
      }
    }

    // 2. Record where keys are currently located
    const originalLocations = new Map();
    for (const [nodeName, node] of this.nodes.entries()) {
      for (const k of node.storage.keys()) {
        if (!originalLocations.has(k)) {
          originalLocations.set(k, []);
        }
        originalLocations.get(k).push(nodeName);
      }
    }

    // 3. Clear all node storages
    for (const node of this.nodes.values()) {
      node.clear();
    }

    // 4. Re-assign keys based on current active ring
    for (const [k, v] of allData.entries()) {
      const targets = this.ring.getNodesForKey(k, this.replicationFactor);
      const oldLocs = originalLocations.get(k) || [];

      for (const targetName of targets) {
        const targetNode = this.nodes.get(targetName);
        if (targetNode) {
          // Write directly to internal map to avoid checking failure states during system rebalance
          targetNode.storage.set(k, v);
        }
      }

      // Track migration if the primary storage node changed
      if (targets.length > 0 && oldLocs.length > 0 && oldLocs[0] !== targets[0]) {
        migrations.push({
          key: k,
          from: oldLocs[0],
          to: targets[0]
        });
      }
    }

    return migrations;
  }

  /**
   * Debug helper to fetch state of all nodes
   * @returns {Array<{name: string, status: string, keys: string[]}>}
   */
  getNodesState() {
    const list = [];
    for (const [name, node] of this.nodes.entries()) {
      list.push({
        name,
        status: node.status,
        keys: Array.from(node.storage.keys())
      });
    }
    return list;
  }
}
