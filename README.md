# Distributed Key-Value Storage Simulator

A basic distributed key-value storage system simulation demonstrating core distributed systems design principles. It features **Consistent Hashing** for data distribution, **LRU Caching** for edge performance, **Data Replication** for fault tolerance, and **Transparency** to hide cluster topology complexity from client requests.

---

## Features Implemented

1. **Consistent Hashing**: Dynamically assigns keys to active nodes using the FNV-1a hashing function. Supports virtual nodes to achieve a balanced key distribution.
2. **Replication**: Replicates keys across a configurable replication factor ($R$) onto successor nodes clockwise along the consistent hashing space.
3. **Least Recently Used (LRU) Cache**: A client-side/coordinator-side caching layer that optimizes subsequent reads (Cache HITs) and automatically evicts keys using an LRU eviction policy when capacity is reached.
4. **Topology Actions (Scalability & Rebalancing)**: Easily join new nodes or have existing nodes leave the cluster. The system automatically rebalances data with minimal key migration (only migrating keys that belong to the new node's hash segment).
5. **Node Failure Simulation (Availability)**: Fail or recover individual nodes. Read requests transparently fall back clockwise to replica nodes if the primary node is offline.

---

## Installation & Setup

1. Make sure you have [Node.js](https://nodejs.org/) installed.
2. Open a terminal in the project directory and install the necessary web server dependencies:
   ```bash
   npm install
   ```

---

## How to Test

### 1. Terminal CLI Simulation
A fully scripted CLI walkthrough of the cluster operations is available to quickly test and inspect system behavior.

Run the command:
```bash
npm run cli
```

The CLI script executes a sequential test showcasing:
- Node topology join operations.
- Experimental data insertion (`PUT`).
- LRU caching hit/miss behavior and LRU evictions.
- Dynamically joining a new node (`Node-4`) and showing the exact keys that migrate (verifying minimal data movement).
- Simulating a node failure (`Node-2`) and performing a read lookup (`GET`), which successfully falls back to replica `Node-3`.
- Node leave operation and cluster shrinking rebalance.

### 2. Interactive Web Dashboard
You can run the interactive web application to manually test and inspect system states step-by-step.

1. Start the local server:
   ```bash
   npm start
   ```
   *Note: If port 3000 is occupied, you can launch on a different port via environment variables:*
   - **PowerShell**: `$env:PORT=3542; npm start`
   - **Bash/macOS**: `PORT=3542 npm start`

2. Open the URL displayed in the terminal (e.g., `http://localhost:3542`) in your browser.

---

## Web Dashboard Usage Guide

The simplified visualizer is split into three main panels:

### Left Panel: Cluster Controls
- **Cluster Configuration**: Re-initialize the cluster by setting custom Virtual Node counts and Replication factors ($R$).
- **Client Operations**: Type a Key and Value to test `PUT (Write)` or `GET (Read)` requests.
- **Experimental Data Seeds**: Quick seed buttons containing the required experimental keys (`user:101` to `user:106`). You can click **Seed All 6 Keys** to populate the system instantly.
- **Topology Actions**: Join new physical nodes by typing their name and clicking **Join Node**, or remove nodes using **Leave Node**.
- **Active Cluster Nodes**: Toggles to simulate a node failure (Simulate Fail) or bring it back online (Recover).

### Center Panel: Live Routing & Mapping
- **Last Operation Route Path (Transparency)**: Displays a step-by-step trace of how the most recent operation was processed:
  1. *Client Request* (GET or PUT key value).
  2. *Edge Cache Lookup* (Displays Cache HIT/MISS or Cache Update).
  3. *Consistent Hashing Ring* (Displays key hash and dynamic target nodes).
  4. *Distributed Read/Write* (Shows success/failed writes or fallback reads from replicas if the primary node is failed).
- **Key Allocation Map (Consistent Hashing)**: A live directory showing all known keys, their decimal hash values, their resolved primary node, replica nodes, and where they currently reside (Cache/Storage/Not Written).

### Right Panel: Cluster States & Terminal
- **LRU Cache State**: Displays real-time cache hit rate, cache capacity usage, and MRU-to-LRU ordered cache items.
- **Node Storage Details**: Lists each physical node and the exact collection of keys it is currently storing.
- **System Event Logger**: A live terminal log registering all actions, failures, migrations, and caching status logs.
