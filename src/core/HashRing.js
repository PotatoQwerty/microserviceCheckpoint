export function fnv1a(str) {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0; // Return unsigned 32-bit integer
}

export class HashRing {
  constructor(virtualNodes = 3) {
    this.virtualNodes = virtualNodes;
    this.ring = new Map(); // hash -> physicalNodeName
    this.sortedKeys = [];  // sorted array of hashes (numeric)
  }

  /**
   * Adds a physical node to the ring by creating its virtual nodes
   * @param {string} nodeName 
   */
  addNode(nodeName) {
    for (let i = 0; i < this.virtualNodes; i++) {
      const vNodeName = `${i}-${nodeName}`;
      const hash = fnv1a(vNodeName);
      this.ring.set(hash, nodeName);
      this.sortedKeys.push(hash);
    }
    this.sortedKeys.sort((a, b) => a - b);
  }

  /**
   * Removes a physical node and its virtual nodes from the ring
   * @param {string} nodeName 
   */
  removeNode(nodeName) {
    for (let i = 0; i < this.virtualNodes; i++) {
      const vNodeName = `${i}-${nodeName}`;
      const hash = fnv1a(vNodeName);
      this.ring.delete(hash);
      const index = this.sortedKeys.indexOf(hash);
      if (index !== -1) {
        this.sortedKeys.splice(index, 1);
      }
    }
  }

  /**
   * Returns the primary node and successor replica nodes for a key
   * @param {string} key 
   * @param {number} count Number of nodes to retrieve (replicas included)
   * @returns {string[]} List of unique physical node names
   */
  getNodesForKey(key, count = 2) {
    if (this.sortedKeys.length === 0) return [];
    
    const hash = fnv1a(key);
    const startIdx = this.findClosestNodeIndex(hash);
    const selectedNodes = [];
    
    let idx = startIdx;
    const visitedHashes = new Set();
    
    // Walk clockwise to pick unique physical nodes
    while (selectedNodes.length < count && visitedHashes.size < this.sortedKeys.length) {
      const nodeHash = this.sortedKeys[idx];
      if (visitedHashes.has(nodeHash)) {
        break; // Checked everything
      }
      visitedHashes.add(nodeHash);
      
      const nodeName = this.ring.get(nodeHash);
      if (!selectedNodes.includes(nodeName)) {
        selectedNodes.push(nodeName);
      }
      
      idx = (idx + 1) % this.sortedKeys.length;
    }
    
    return selectedNodes;
  }

  /**
   * Binary search helper to find the clockwise index of the closest virtual node hash
   * @param {number} hash 
   * @returns {number} Index in sortedKeys
   */
  findClosestNodeIndex(hash) {
    let low = 0;
    let high = this.sortedKeys.length - 1;
    
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      if (this.sortedKeys[mid] === hash) {
        return mid;
      } else if (this.sortedKeys[mid] < hash) {
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    
    // Wrap around to the start of the ring
    if (low >= this.sortedKeys.length) {
      return 0;
    }
    return low;
  }

  /**
   * Get all positions on the ring for visual rendering
   * @returns {Array<{hash: number, node: string, name: string}>}
   */
  getRingPositions() {
    const list = [];
    for (const hash of this.sortedKeys) {
      list.push({
        hash,
        node: this.ring.get(hash),
        name: `${this.ring.get(hash)} (v)`
      });
    }
    return list;
  }
}
