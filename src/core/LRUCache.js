export class LRUCache {
  constructor(capacity = 3) {
    this.capacity = capacity;
    this.cache = new Map();
    this.hits = 0;
    this.misses = 0;
  }

  /**
   * Fetches the value for a key from the cache and updates its recency.
   * @param {string} key 
   * @returns {any|null} The cached value, or null if miss.
   */
  get(key) {
    if (!this.cache.has(key)) {
      this.misses++;
      return null;
    }
    this.hits++;
    const value = this.cache.get(key);
    
    // Refresh position: delete and append back as most recently used
    this.cache.delete(key);
    this.cache.set(key, value);
    return value;
  }

  /**
   * Puts a key-value pair in the cache, evicting the LRU element if at capacity.
   * @param {string} key 
   * @param {any} value 
   * @returns {{evicted: string|null}} Object indicating if eviction occurred
   */
  put(key, value) {
    let evictedKey = null;

    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.capacity) {
      // The first element of Map.keys() is the oldest (Least Recently Used)
      evictedKey = this.cache.keys().next().value;
      this.cache.delete(evictedKey);
    }
    
    this.cache.set(key, value);
    return { evicted: evictedKey };
  }

  /**
   * Remove a specific key from cache (e.g. if key is deleted or moved)
   * @param {string} key 
   */
  delete(key) {
    this.cache.delete(key);
  }

  clear() {
    this.cache.clear();
    this.hits = 0;
    this.misses = 0;
  }

  getStats() {
    const totalRequests = this.hits + this.misses;
    const hitRate = totalRequests > 0 ? (this.hits / totalRequests) * 100 : 0;
    
    return {
      hits: this.hits,
      misses: this.misses,
      hitRate: parseFloat(hitRate.toFixed(1)),
      size: this.cache.size,
      capacity: this.capacity,
      entries: Array.from(this.cache.entries())
    };
  }
}
