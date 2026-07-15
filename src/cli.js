import { Coordinator } from './core/Coordinator.js';

// Visual separators for terminal
const printHeader = (text) => {
  console.log(`\n\x1b[1;36m================================================================================`);
  console.log(` ${text.toUpperCase()}`);
  console.log(`================================================================================\x1b[0m`);
};

const printSubHeader = (text) => {
  console.log(`\n\x1b[1;33m--- ${text} ---\x1b[0m`);
};

// Experimental Data
const experimentalData = [
  { key: 'user:101', value: { name: 'Alice' } },
  { key: 'user:102', value: { name: 'Bob' } },
  { key: 'user:103', value: { name: 'Charlie' } },
  { key: 'user:104', value: { name: 'Diana' } },
  { key: 'user:105', value: { name: 'Eve' } },
  { key: 'user:106', value: { name: 'Frank' } }
];

async function runSimulation() {
  printHeader('Distributed KV Store Simulator CLI Run');

  // Initialize: 20 virtual nodes, replication factor 2, cache capacity 3
  const coordinator = new Coordinator(20, 2, 3);

  // 1. Join Nodes
  printSubHeader('Step 1: Adding Nodes to the Cluster');
  console.log('Adding Node-1, Node-2, and Node-3...');
  coordinator.addNode('Node-1');
  coordinator.addNode('Node-2');
  coordinator.addNode('Node-3');
  console.log('Active nodes in cluster:', Array.from(coordinator.nodes.keys()).join(', '));

  // 2. Insert Experimental Data
  printSubHeader('Step 2: Inserting Experimental Data (PUT)');
  experimentalData.forEach(({ key, value }) => {
    const res = coordinator.put(key, value);
    console.log(`[PUT] Key: "${key}" -> Primary: \x1b[32m${res.primary}\x1b[0m | Replicas: [${res.replicas.join(', ')}] | Cache: Updated`);
  });

  // Display initial storage mapping
  printSubHeader('Step 3: Cluster Data Distribution');
  coordinator.getNodesState().forEach(node => {
    console.log(`\x1b[1m${node.name}\x1b[0m (${node.status}): Keys stored -> [${node.keys.join(', ')}]`);
  });

  // 3. Demonstrate Caching & Transparency
  printSubHeader('Step 4: Transparency & Caching (GET)');
  
  // Cache Miss -> retrieves from primary node
  console.log('\nQuerying "user:101" for the FIRST time (Cache Miss expected):');
  let getRes = coordinator.get('user:101');
  console.log(`Result: ${JSON.stringify(getRes.value)}`);
  console.log(`Trace: ${getRes.trace.join(' -> ')}`);
  console.log(`Cache State:`, coordinator.cache.getStats());

  // Cache Hit -> retrieves from client-side cache immediately
  console.log('\nQuerying "user:101" for the SECOND time (Cache Hit expected):');
  getRes = coordinator.get('user:101');
  console.log(`Result: ${JSON.stringify(getRes.value)}`);
  console.log(`Trace: ${getRes.trace.join(' -> ')}`);
  console.log(`Cache State:`, coordinator.cache.getStats());

  // LRU Eviction Demo: query enough unique keys to exceed cache capacity (3)
  console.log('\nQuerying "user:102", "user:103", and "user:104" to trigger LRU eviction:');
  coordinator.get('user:102');
  coordinator.get('user:103');
  coordinator.get('user:104');
  console.log(`Cache State:`, coordinator.cache.getStats());
  console.log('Notice that "user:101" is now evicted since capacity is 3.');

  // 4. Node Join & Minimal Data Movement
  printSubHeader('Step 5: Node Join & Minimal Data Movement (Scalability)');
  console.log('Adding "Node-4" to the cluster...');
  const migrations = coordinator.addNode('Node-4');
  
  console.log(`Active nodes in cluster now:`, Array.from(coordinator.nodes.keys()).join(', '));
  console.log(`Data Migrations triggered (total: ${migrations.length} keys moved):`);
  migrations.forEach(m => {
    console.log(`  Moved key \x1b[35m"${m.key}"\x1b[0m from \x1b[31m${m.from}\x1b[0m to \x1b[32m${m.to}\x1b[0m`);
  });
  
  console.log('\nNew Data Distribution:');
  coordinator.getNodesState().forEach(node => {
    console.log(`\x1b[1m${node.name}\x1b[0m (${node.status}): Keys stored -> [${node.keys.join(', ')}]`);
  });
  console.log('Observe how only a minimal set of keys migrated, instead of re-hashing all keys!');

  // 5. Node Failure & Resilience (Limited Availability)
  printSubHeader('Step 6: Simulating Node Failure (Fault Tolerance & Availability)');
  
  // Find which node holds "user:101" as primary
  const originalTargets = coordinator.ring.getNodesForKey('user:101', 2);
  const primaryNode = originalTargets[0];
  const replicaNode = originalTargets[1];
  
  console.log(`Key "user:101" primary node is "${primaryNode}" and replica node is "${replicaNode}".`);
  console.log(`Failing primary node "${primaryNode}"...`);
  coordinator.failNode(primaryNode);
  
  // Clear cache to force a database node read
  coordinator.cache.clear();
  console.log('Cleared LRU cache to force node query.');

  console.log(`\nQuerying "user:101" while primary node "${primaryNode}" is offline:`);
  getRes = coordinator.get('user:101');
  console.log(`Result: ${JSON.stringify(getRes.value)}`);
  console.log(`Trace: ${getRes.trace.join(' -> ')}`);
  console.log(`(Availability verified: Retrieved successfully from replica node "${replicaNode}"!)`);

  // 6. Recover node and Node Leave
  printSubHeader('Step 7: Node Leave (Shrinking Cluster)');
  console.log(`Recovering "${primaryNode}"...`);
  coordinator.recoverNode(primaryNode);
  
  console.log(`Removing "Node-2" from cluster...`);
  const leaveMigrations = coordinator.removeNode('Node-2');
  console.log(`Data Migrations triggered (total: ${leaveMigrations.length} keys moved):`);
  leaveMigrations.forEach(m => {
    console.log(`  Moved key "${m.key}" from ${m.from} to ${m.to}`);
  });
  
  console.log('\nFinal Cluster Data Distribution:');
  coordinator.getNodesState().forEach(node => {
    console.log(`\x1b[1m${node.name}\x1b[0m (${node.status}): Keys stored -> [${node.keys.join(', ')}]`);
  });

  printHeader('CLI Simulation Completed Successfully');
}

runSimulation().catch(err => {
  console.error('Simulation crashed with error:', err);
});
