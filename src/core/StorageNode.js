export class StorageNode {
  constructor(name) {
    this.name = name;
    this.storage = new Map();
    this.status = 'healthy'; // 'healthy' or 'failed'
  }

  /**
   * Puts a key-value pair in storage if node is healthy.
   * @param {string} key 
   * @param {any} value 
   */
  put(key, value) {
    this.checkHealth();
    this.storage.set(key, value);
  }

  /**
   * Retrieves a key's value from storage if node is healthy.
   * @param {string} key 
   * @returns {any}
   */
  get(key) {
    this.checkHealth();
    return this.storage.get(key);
  }

  /**
   * Deletes a key from storage if node is healthy.
   * @param {string} key 
   */
  delete(key) {
    this.checkHealth();
    this.storage.delete(key);
  }

  /**
   * Sets node state to failed.
   */
  fail() {
    this.status = 'failed';
  }

  /**
   * Sets node state to healthy.
   */
  recover() {
    this.status = 'healthy';
  }

  /**
   * Helper to throw network/node offline error if failed.
   */
  checkHealth() {
    if (this.status === 'failed') {
      throw new Error(`Node [${this.name}] is offline/failed.`);
    }
  }

  /**
   * Retrieve all stored entries.
   * @returns {Array<[string, any]>}
   */
  getEntries() {
    return Array.from(this.storage.entries());
  }

  /**
   * Clear storage
   */
  clear() {
    this.storage.clear();
  }
}
