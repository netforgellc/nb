/**
 * Uniform-grid broad phase, rebuilt every step.
 *
 * Buckets are singly-linked through typed arrays, so inserting and clearing never allocate.
 * Queries write item indices into `results` rather than taking a callback — no closure per
 * query on the collision path. Hash collisions are filtered by comparing the stored cell id,
 * so an item is never visited twice for one query.
 */
export class SpatialHash {
  readonly cellSize: number;
  readonly capacity: number;
  /** Item indices from the most recent `query`, valid for `resultCount` entries. */
  readonly results: Int32Array;

  private readonly tableMask: number;
  private readonly cellHead: Int32Array;
  private readonly itemNext: Int32Array;
  private readonly itemCell: Int32Array;
  private readonly itemOwnerId: Int32Array;
  private readonly itemTagId: Int32Array;
  private readonly itemXs: Float32Array;
  private readonly itemYs: Float32Array;

  private count = 0;
  private resultCount = 0;

  constructor(cellSize: number, capacity: number, tableSize: number) {
    if (cellSize <= 0) throw new Error(`SpatialHash needs a positive cellSize, got ${cellSize}`);
    if ((tableSize & (tableSize - 1)) !== 0) {
      throw new Error(`SpatialHash tableSize must be a power of two, got ${tableSize}`);
    }
    this.cellSize = cellSize;
    this.capacity = capacity;
    this.tableMask = tableSize - 1;
    this.cellHead = new Int32Array(tableSize).fill(-1);
    this.itemNext = new Int32Array(capacity);
    this.itemCell = new Int32Array(capacity);
    this.itemOwnerId = new Int32Array(capacity);
    this.itemTagId = new Int32Array(capacity);
    this.itemXs = new Float32Array(capacity);
    this.itemYs = new Float32Array(capacity);
    this.results = new Int32Array(capacity);
  }

  get itemCount(): number {
    return this.count;
  }

  get hitCount(): number {
    return this.resultCount;
  }

  clear(): void {
    this.cellHead.fill(-1);
    this.count = 0;
    this.resultCount = 0;
  }

  /** Cell id for a world position. Distinct cells never share an id. */
  private cellId(gx: number, gy: number): number {
    // Interleave into a single signed integer; the grid is far smaller than 2^15 cells wide.
    return ((gx + 16384) << 15) | (gy + 16384);
  }

  private bucket(cell: number): number {
    return (Math.imul(cell, 0x9e3779b1) >>> 17) & this.tableMask;
  }

  /**
   * Add an item. `owner` identifies the dog (or -1 for world items), `tag` the segment index
   * or pickup id. Returns false when the hash is full.
   */
  insert(x: number, y: number, owner: number, tag: number): boolean {
    if (this.count >= this.capacity) return false;
    const index = this.count;
    const cell = this.cellId(Math.floor(x / this.cellSize), Math.floor(y / this.cellSize));
    const bucket = this.bucket(cell);

    this.itemXs[index] = x;
    this.itemYs[index] = y;
    this.itemOwnerId[index] = owner;
    this.itemTagId[index] = tag;
    this.itemCell[index] = cell;
    this.itemNext[index] = this.cellHead[bucket] ?? -1;
    this.cellHead[bucket] = index;
    this.count += 1;
    return true;
  }

  /** Collect items within `radius` of a point into `results`. Returns the hit count. */
  query(x: number, y: number, radius: number): number {
    this.resultCount = 0;
    const minGx = Math.floor((x - radius) / this.cellSize);
    const maxGx = Math.floor((x + radius) / this.cellSize);
    const minGy = Math.floor((y - radius) / this.cellSize);
    const maxGy = Math.floor((y + radius) / this.cellSize);
    const reachSquared = radius * radius;

    for (let gx = minGx; gx <= maxGx; gx += 1) {
      for (let gy = minGy; gy <= maxGy; gy += 1) {
        const cell = this.cellId(gx, gy);
        let index = this.cellHead[this.bucket(cell)] ?? -1;
        while (index !== -1) {
          // Different cells can share a bucket; only accept items from this cell.
          if (this.itemCell[index] === cell) {
            const dx = (this.itemXs[index] ?? 0) - x;
            const dy = (this.itemYs[index] ?? 0) - y;
            if (dx * dx + dy * dy <= reachSquared) {
              this.results[this.resultCount] = index;
              this.resultCount += 1;
            }
          }
          index = this.itemNext[index] ?? -1;
        }
      }
    }
    return this.resultCount;
  }

  owner(index: number): number {
    return this.itemOwnerId[index] ?? -1;
  }

  tag(index: number): number {
    return this.itemTagId[index] ?? -1;
  }

  x(index: number): number {
    return this.itemXs[index] ?? 0;
  }

  y(index: number): number {
    return this.itemYs[index] ?? 0;
  }
}
